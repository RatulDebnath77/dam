<script setup lang="ts">
import 'video.js/dist/video-js.css'
import type videojs from 'video.js'
import { saveUploadedMedia } from '~/utils/mediaInfoStorage'
import type { MediaInfo, MediaType } from '~/utils/mediaInfoStorage'

type VideoJsPlayer = ReturnType<typeof videojs>

const props = defineProps<{
  mediaType: MediaType
  fixedCompanyCode?: string
}>()
const mediaQuality = ref(100)
const mediaResolution = ref(100)
const chunkLengthSeconds = ref('0')
const taskPollIntervalMs = 2000

type UploadResult = MediaInfo | { task_id: string }

type UploadState = 'idle' | 'uploading' | 'processing'

const companyCode = ref(props.fixedCompanyCode ?? '')
const isCompanyCodeFixed = computed(() => Boolean(props.fixedCompanyCode))
const file = ref<File | null>(null)
const filePreview = ref('')
const uploadedMedia = ref<MediaInfo | null>(null)
const uploadedVideoElement = ref<HTMLVideoElement | null>(null)
const uploadedVideoUrl = computed(() => {
  const media = uploadedMedia.value
  if (!media || props.mediaType !== 'video') return ''
  return `/api/cdn/${media.company_code}/${media.file_name}.${media.file_extension}`
})
const uploadedMediaRoute = computed(() => {
  const media = uploadedMedia.value
  if (!media) return ''
  const routeType = props.mediaType === 'image' ? 'images' : 'videos'
  return `/media/${routeType}/${encodeURIComponent(media.company_code)}/${encodeURIComponent(String(media.media_id))}`
})
let uploadedVideoPlayer: VideoJsPlayer | null = null
const dragging = ref(false)
const uploadState = ref<UploadState>('idle')
const uploaded = ref(false)
const uploadedMediaId = ref<number | null>(null)
const mediaIdCopied = ref(false)
const notice = ref('')
const noticeType = ref<'success' | 'error' | 'pending'>('success')
const uploading = computed(() => uploadState.value !== 'idle')

const isValidCompanyCode = computed(() =>
  /^[a-zA-Z0-9_-]+(?: [a-zA-Z0-9_-]+)*$/.test(companyCode.value.trim())
)

watch(file, (selected) => {
  if (filePreview.value) URL.revokeObjectURL(filePreview.value)
  filePreview.value = selected ? URL.createObjectURL(selected) : ''
})

function setFile(selected: FileList | null) {
  if (uploading.value || uploaded.value) return
  const selectedFile = selected?.[0]
  if (!selectedFile) return

  if (!selectedFile.type.startsWith(`${props.mediaType}/`)) {
    noticeType.value = 'error'
    notice.value = `Choose a ${props.mediaType} file.`
    return
  }

  file.value = selectedFile
  uploadedMedia.value = null
  uploaded.value = false
  uploadedMediaId.value = null
  mediaIdCopied.value = false
  notice.value = ''
}

function clearFile() {
  file.value = null
  uploadedMedia.value = null
  uploaded.value = false
  uploadedMediaId.value = null
  mediaIdCopied.value = false
  notice.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (uploading.value || uploaded.value) return
  setFile(event.dataTransfer?.files || null)
}

function onDragEnter() {
  if (!uploading.value && !uploaded.value) dragging.value = true
}

watch([uploadedVideoUrl, uploadedVideoElement], async ([url, element]) => {
  if (!url || !element) {
    uploadedVideoPlayer?.dispose()
    uploadedVideoPlayer = null
    return
  }

  const { default: createVideoPlayer } = await import('video.js')
  if (uploadedVideoElement.value !== element || uploadedVideoUrl.value !== url) return

  uploadedVideoPlayer?.dispose()
  uploadedVideoPlayer = createVideoPlayer(element, {
    controls: true,
    fluid: false,
    playsinline: true,
    preload: 'metadata'
  })

  const extension = uploadedMedia.value?.file_extension.toLowerCase()
  const contentTypes: Record<string, string> = {
    m3u8: 'application/x-mpegURL',
    mp4: 'video/mp4',
    webm: 'video/webm',
    ogv: 'video/ogg'
  }
  const type = extension ? contentTypes[extension] : undefined
  uploadedVideoPlayer.src({ src: url, ...(type ? { type } : {}) })
}, { immediate: true })

async function waitForTask(taskId: string, company: string): Promise<MediaInfo> {
  const taskUrl = `/api/cdn/upload/${encodeURIComponent(company)}/task/${encodeURIComponent(taskId)}`

  while (true) {
    const response = await $fetch.raw<MediaInfo>(taskUrl, { method: 'GET' })
    if (response.status === 200) {
      if (!response._data) throw new Error('The upload task completed without media details.')
      return response._data
    }
    if (response.status !== 202) {
      throw new Error(`Unexpected upload task status: ${response.status}`)
    }

    await new Promise(resolve => setTimeout(resolve, taskPollIntervalMs))
  }
}

async function copyMediaId() {
  if (uploadedMediaId.value === null) return

  try {
    if (!navigator.clipboard) throw new Error('Clipboard access is unavailable in this browser.')
    await navigator.clipboard.writeText(String(uploadedMediaId.value))
    mediaIdCopied.value = true
  } catch (error: unknown) {
    noticeType.value = 'error'
    notice.value = error instanceof Error
      ? `Could not copy media ID: ${error.message}`
      : 'Could not copy media ID.'
  }
}

async function upload() {
  if (!companyCode.value.trim()) {
    noticeType.value = 'error'
    notice.value = 'Enter a company code.'
    return
  }
  if (!file.value) {
    noticeType.value = 'error'
    notice.value = `Choose a ${props.mediaType} file.`
    return
  }

  uploadState.value = 'uploading'
  uploaded.value = false
  uploadedMediaId.value = null
  mediaIdCopied.value = false
  notice.value = ''
  try {
    const form = new FormData()
    form.append('file', file.value)
    const headers: Record<string, string> = {
      'company-code': companyCode.value.trim()
    }
    if (mediaQuality.value < 100) headers.quality = String(mediaQuality.value / 100)
    if (mediaResolution.value < 100) headers.resolution = String(mediaResolution.value / 100)
    if (props.mediaType === 'video' && chunkLengthSeconds.value !== '0') {
      headers['video-chunk-length'] = chunkLengthSeconds.value
    }

    const result = await $fetch<UploadResult>(`/api/cdn/upload/${props.mediaType}`, {
      method: 'POST',
      headers,
      body: form
    })

    let mediaInfo: MediaInfo
    if ('task_id' in result) {
      uploadState.value = 'processing'
      noticeType.value = 'pending'
      notice.value = 'Upload received. Processing…'
      mediaInfo = await waitForTask(result.task_id, companyCode.value.trim())
    } else {
      mediaInfo = result
    }

    uploadedMedia.value = mediaInfo
    uploadedMediaId.value = mediaInfo.media_id

    try {
      saveUploadedMedia(props.mediaType, mediaInfo)
    } catch (error: unknown) {
      uploaded.value = true
      noticeType.value = 'error'
      notice.value = `Upload completed, but its details could not be saved in this browser: ${error instanceof Error ? error.message : 'local storage is unavailable.'}`
      return
    }

    noticeType.value = 'success'
    notice.value = `${props.mediaType === 'image' ? 'Image' : 'Video'} uploaded successfully.`
    uploaded.value = true
  } catch (error: unknown) {
    noticeType.value = 'error'
    if (error && typeof error === 'object' && 'data' in error) {
      const data = error.data
      notice.value = data && typeof data === 'object' && 'detail' in data
        ? String(data.detail)
        : 'Upload failed.'
    } else {
      notice.value = error instanceof Error ? error.message : 'Upload failed.'
    }
  } finally {
    uploadState.value = 'idle'
  }
}

onBeforeUnmount(() => {
  if (filePreview.value) URL.revokeObjectURL(filePreview.value)
  uploadedVideoPlayer?.dispose()
})
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <p class="eyebrow">New asset</p>
        <h1>Upload {{ mediaType }}</h1>
        <p class="subtext">
          {{ isCompanyCodeFixed ? `Add a ${mediaType} to the ${companyCode} library.` : `Add a ${mediaType} to a company library.` }}
        </p>
      </div>
    </header>

    <div class="upload-layout">
      <section
        class="dropzone panel"
        :class="{ dragging, 'has-file': file }"
        @dragenter.prevent="onDragEnter"
        @dragover.prevent="onDragEnter"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <template v-if="file">
          <img
            v-if="mediaType === 'image'"
            :src="uploadedMedia ? `/api/cdn/${uploadedMedia.company_code}/${uploadedMedia.file_name}.${uploadedMedia.file_extension}` : filePreview"
            :alt="uploadedMedia ? uploadedMedia.file_name : 'Selected image preview'"
            class="preview-image image-preview"
          >
          <video
            v-else-if="uploadedMedia"
            ref="uploadedVideoElement"
            class="preview-image video-js vjs-default-skin"
            playsinline
          />
          <video v-else :src="filePreview" muted controls class="preview-image" />
          <div class="preview-toolbar">
            <div v-if="uploadedMedia" class="rendered-media-info">
              <strong>Rendered media</strong>
              <span>Preview of the media returned by the CDN.</span>
            </div>
            <div class="preview-actions">
              <NuxtLink
                v-if="uploadedMedia"
                :to="uploadedMediaRoute"
                class="secondary-button open-uploaded-media"
              >
                Open media
              </NuxtLink>
              <button
                type="button"
                class="secondary-button close-preview-button"
                aria-label="Close preview"
                title="Close preview"
                :disabled="uploading"
                @click="clearFile"
              ><span aria-hidden="true">×</span> Close preview</button>
            </div>
          </div>
        </template>
        <label v-else class="dropzone-empty">
          <input
            type="file"
            :accept="`${mediaType}/*`"
            :disabled="uploading"
            @change="setFile(($event.target as HTMLInputElement).files)"
          >
          <span class="upload-symbol">↑</span>
          <strong>Drop {{ mediaType }} here</strong>
          <span>or choose a file</span>
        </label>
      </section>

      <aside class="upload-panel panel">
        <div>
          <label class="field-label" for="company-code">Company code</label>
          <input
            id="company-code"
            v-model="companyCode"
            class="text-input"
            placeholder="e.g. acme"
            autocomplete="organization"
            :disabled="uploading || uploaded || isCompanyCodeFixed"
            :aria-invalid="!isCompanyCodeFixed && companyCode.length > 0 && !isValidCompanyCode"
          >
        </div>

        <div class="transformation-options">
          <label class="transformation-option" for="media-quality">
            <span class="transformation-option-heading">
              <strong>Media quality</strong>
              <output>{{ mediaQuality }}%</output>
            </span>
            <input
              id="media-quality"
              v-model.number="mediaQuality"
              type="range"
              min="10"
              max="100"
              step="5"
              :disabled="uploading || uploaded"
            >
          </label>
          <label class="transformation-option" for="media-resolution">
            <span class="transformation-option-heading">
              <strong>Resolution scale</strong>
              <output>{{ mediaResolution }}%</output>
            </span>
            <input
              id="media-resolution"
              v-model.number="mediaResolution"
              type="range"
              min="10"
              max="100"
              step="5"
              :disabled="uploading || uploaded"
            >
          </label>
        </div>

        <div v-if="mediaType === 'video'" class="chunk-option">
          <span class="chunk-label">
            <strong>HLS segment duration</strong>
            <small>Choose 0 seconds to keep the original video unsegmented.</small>
          </span>
          <select
            v-model="chunkLengthSeconds"
            class="text-input chunk-select"
            :disabled="uploading || uploaded"
            aria-label="HLS segment duration"
          >
            <option value="0">0 seconds — no HLS</option>
            <option value="2">2 seconds</option>
            <option value="5">5 seconds</option>
            <option value="10">10 seconds</option>
            <option value="15">15 seconds</option>
            <option value="30">30 seconds</option>
          </select>
        </div>

        <div
          v-if="notice"
          class="notice"
          :class="`notice-${noticeType}`"
          :role="noticeType === 'error' ? 'alert' : 'status'"
        >
          {{ notice }}
        </div>
        <div v-if="uploadedMediaId !== null" class="upload-media-id">
          <span>Uploaded media ID: <code>{{ uploadedMediaId }}</code></span>
          <button type="button" class="secondary-button copy-id-button" @click="copyMediaId">
            {{ mediaIdCopied ? 'Copied' : 'Copy ID' }}
          </button>
        </div>

        <div class="upload-actions">
          <button
            type="button"
            class="primary-button upload-button"
            :class="{ 'upload-success': uploaded }"
            :disabled="uploading || uploaded || !isValidCompanyCode || !file"
            @click="upload"
          >
            {{ uploadState === 'uploading' ? 'Uploading...' : uploadState === 'processing' ? 'Processing...' : uploaded ? 'Close preview to select a new file' : `Upload ${mediaType}` }}
          </button>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.page {
  height: calc(100vh - 102px);
  height: calc(100dvh - 102px);
  display: flex;
  flex-direction: column;
}
.page-header { flex: 0 0 auto; }
.upload-layout {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(280px, 0.45fr);
  gap: 18px;
}
.dropzone {
  min-height: 0;
  height: 100%;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-style: dashed;
  transition: border-color 150ms, background 150ms;
}
.dropzone.dragging { border-color: var(--accent); background: var(--accent-soft); }
.dropzone-empty {
  min-height: 300px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--muted);
  font-size: 13px;
}
.dropzone-empty input { display: none; }
.dropzone-empty strong { margin: 13px 0 5px; color: var(--ink); font-size: 16px; }
.upload-symbol {
  width: 58px;
  height: 58px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: var(--ink);
  background: #efefeb;
  font-size: 28px;
}
.has-file { position: relative; border-style: solid; background: #111; }
.preview-image { width: 100%; height: 100%; max-height: 100%; object-fit: contain; }
.preview-image.video-js .vjs-tech { object-fit: contain; }
.preview-toolbar {
  position: absolute;
  top: 14px;
  left: 14px;
  right: 14px;
  z-index: 2;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.rendered-media-info {
  display: grid;
  gap: 3px;
  max-width: 100%;
  border-radius: 8px;
  padding: 8px 10px;
  color: white;
  background: rgba(17, 17, 17, .82);
  font-size: 11px;
}
.rendered-media-info span { color: rgba(255,255,255,.78); }
.preview-actions {
  display: flex;
  margin-left: auto;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}
.open-uploaded-media {
  height: 38px;
  padding: 0 12px;
  font-size: 12px;
}
.image-preview {
  background-color: #222;
  background-image: repeating-conic-gradient(#333 0% 25%, #222 0% 50%);
  background-size: 20px 20px;
}
.close-preview-button {
  min-width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 0 12px;
  color: var(--ink);
  background: white;
  cursor: pointer;
  font-weight: 750;
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
}
.close-preview-button:disabled { cursor: not-allowed; opacity: .58; }
.close-preview-button span { font-size: 24px; }
.upload-panel {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 22px;
  overflow-y: auto;
  padding: 22px;
}
.upload-actions { display: grid; grid-template-columns: 1fr; gap: 8px; margin-top: auto; }
.upload-button { width: 100%; }
.upload-media-id {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: -10px 0 0;
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 10px 12px;
  color: var(--muted);
  font-size: 12px;
}
.upload-media-id code { color: var(--ink); font-weight: 750; }
.copy-id-button { height: 34px; padding: 0 12px; font-size: 12px; }
.upload-button.upload-success {
  height: auto;
  min-height: 48px;
  padding: 8px 12px;
  background: var(--green);
  white-space: normal;
}
.upload-button.upload-success:hover { background: #276b55; }
.transformation-options { display: grid; gap: 16px; }
.transformation-option { display: grid; gap: 8px; }
.transformation-option-heading { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; }
.transformation-option-heading output { color: var(--muted); font-variant-numeric: tabular-nums; }
.transformation-option input[type="range"] { width: 100%; accent-color: var(--green); }
.chunk-option {
  display: grid;
  gap: 10px;
  padding: 13px;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.chunk-label strong, .chunk-label small { display: block; }
.chunk-label strong { font-size: 13px; }
.chunk-label small { margin-top: 4px; color: var(--muted); font-size: 11px; }
.chunk-select { cursor: pointer; }
.chunk-select:disabled { cursor: not-allowed; }
@media (max-width: 820px) {
  .page { height: auto; min-height: calc(100vh - 76px); min-height: calc(100dvh - 76px); }
  .upload-layout { grid-template-columns: 1fr; }
  .dropzone, .preview-image { min-height: 340px; height: 340px; }
  .upload-panel { height: auto; min-height: 0; overflow: visible; }
}
</style>

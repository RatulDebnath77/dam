<script setup lang="ts">
import { saveUploadedMedia } from '~/utils/mediaInfoStorage'
import type { MediaInfo, MediaType } from '~/utils/mediaInfoStorage'

const props = defineProps<{
  mediaType: MediaType
  fixedCompanyCode?: string
}>()
const chunkLengthSeconds = 10
const taskPollIntervalMs = 2000

type UploadResult = MediaInfo | { task_id: string }

type UploadState = 'idle' | 'uploading' | 'processing'

const companyCode = ref(props.fixedCompanyCode ?? '')
const isCompanyCodeFixed = computed(() => Boolean(props.fixedCompanyCode))
const file = ref<File | null>(null)
const filePreview = ref('')
const chunkVideo = ref(false)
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
  if (uploading.value) return
  const selectedFile = selected?.[0]
  if (!selectedFile) return

  if (!selectedFile.type.startsWith(`${props.mediaType}/`)) {
    noticeType.value = 'error'
    notice.value = `Choose a ${props.mediaType} file.`
    return
  }

  file.value = selectedFile
  uploaded.value = false
  uploadedMediaId.value = null
  mediaIdCopied.value = false
  notice.value = ''
}

function clearFile() {
  file.value = null
  uploaded.value = false
  uploadedMediaId.value = null
  mediaIdCopied.value = false
  notice.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (uploading.value) return
  setFile(event.dataTransfer?.files || null)
}

function onDragEnter() {
  if (!uploading.value) dragging.value = true
}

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
    if (props.mediaType === 'video' && chunkVideo.value) {
      headers['video-chunk-length'] = String(chunkLengthSeconds)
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
            :src="filePreview"
            alt="Selected image preview"
            class="preview-image image-preview"
          >
          <video v-else :src="filePreview" muted controls class="preview-image" />
          <button
            type="button"
            class="replace-button"
            aria-label="Remove selected file"
            title="Remove selected file"
            :disabled="uploading"
            @click="clearFile"
          >×</button>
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
            :disabled="uploading || isCompanyCodeFixed"
            :aria-invalid="!isCompanyCodeFixed && companyCode.length > 0 && !isValidCompanyCode"
          >
        </div>

        <label v-if="mediaType === 'video'" class="chunk-option">
          <span class="chunk-label">
            <strong>Split into HLS chunks</strong>
            <small>{{ chunkLengthSeconds }}-second video segments</small>
          </span>
          <input
            v-model="chunkVideo"
            class="switch-input"
            type="checkbox"
            :disabled="uploading"
            aria-label="Enable video chunking"
          >
          <span class="switch-track" aria-hidden="true" />
        </label>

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

        <button
          type="button"
          class="primary-button upload-button"
          :class="{ 'upload-success': uploaded }"
          :disabled="uploading || uploaded || !isValidCompanyCode || !file"
          @click="upload"
        >
          {{ uploadState === 'uploading' ? 'Uploading...' : uploadState === 'processing' ? 'Processing...' : uploaded ? 'Uploaded' : `Upload ${mediaType}` }}
        </button>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.upload-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(280px, 0.45fr);
  gap: 18px;
}
.dropzone {
  min-height: 470px;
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
.preview-image { width: 100%; height: 470px; object-fit: contain; }
.image-preview {
  background-color: #222;
  background-image: repeating-conic-gradient(#333 0% 25%, #222 0% 50%);
  background-size: 20px 20px;
}
.replace-button {
  position: absolute;
  right: 14px;
  top: 14px;
  width: 38px;
  height: 38px;
  border: 0;
  border-radius: 50%;
  padding: 0;
  background: rgba(255,255,255,.92);
  cursor: pointer;
  font-weight: 700;
  font-size: 24px;
  line-height: 1;
}
.replace-button:disabled { cursor: not-allowed; opacity: .58; }
.upload-panel { display: flex; flex-direction: column; gap: 22px; padding: 22px; }
.upload-button { width: 100%; margin-top: auto; }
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
.upload-button.upload-success { background: var(--green); }
.upload-button.upload-success:hover { background: #276b55; }
.chunk-option {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 13px;
  border: 1px solid var(--line);
  border-radius: 10px;
  cursor: pointer;
}
.chunk-label strong, .chunk-label small { display: block; }
.chunk-label strong { font-size: 13px; }
.chunk-label small { margin-top: 4px; color: var(--muted); font-size: 11px; }
.switch-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}
.switch-track {
  position: relative;
  flex: 0 0 42px;
  height: 24px;
  border-radius: 99px;
  background: #d9dad5;
  transition: background 150ms;
}
.switch-track::after {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: white;
  content: '';
  transition: transform 150ms;
}
.switch-input:checked + .switch-track { background: var(--green); }
.switch-input:checked + .switch-track::after { transform: translateX(18px); }
.switch-input:focus-visible + .switch-track { outline: 3px solid rgba(47, 125, 100, .25); outline-offset: 2px; }
@media (max-width: 820px) {
  .upload-layout { grid-template-columns: 1fr; }
  .dropzone, .preview-image { min-height: 340px; height: 340px; }
}
</style>

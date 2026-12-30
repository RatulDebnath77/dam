<script setup lang="ts">
import 'video.js/dist/video-js.css'
import type videojs from 'video.js'
import parseDuration from 'parse-duration'
import { removeUploadedMedia, saveUploadedMedia } from '~/utils/mediaInfoStorage'
import type { MediaInfo, MediaType } from '~/utils/mediaInfoStorage'

type VideoJsPlayer = ReturnType<typeof videojs>

const props = defineProps<{ mediaType: MediaType }>()

const PAGE_SIZE = 20
const route = useRoute()
const companyCode = computed(() => String(route.params.company))
const mediaId = computed(() => String(route.params.id))
const videoElement = ref<HTMLVideoElement | null>(null)
const thumbnailInput = ref<HTMLInputElement | null>(null)
const linkCopied = ref(false)
const timestampCopied = ref(false)
const deleting = ref(false)
const deleteError = ref('')
const thumbnailFile = ref<File | null>(null)
const thumbnailFilePreview = ref('')
const thumbnailUploading = ref(false)
const thumbnailNotice = ref('')
const thumbnailNoticeType = ref<'success' | 'error'>('success')
const playbackNotice = ref('')
const playbackNoticeType = ref<'pending' | 'error'>('pending')
const fallbackFormats = ref<string[]>([])
const startTime = computed(() => parseVideoTimestamp(route.query.t))
let player: VideoJsPlayer | null = null

watch(thumbnailFile, (file) => {
  if (thumbnailFilePreview.value) URL.revokeObjectURL(thumbnailFilePreview.value)
  thumbnailFilePreview.value = file ? URL.createObjectURL(file) : ''
})

function parseVideoTimestamp(value: unknown): number | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || raw.length > 100) return null
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw)

  const milliseconds = parseDuration(raw)
  return milliseconds !== null && Number.isFinite(milliseconds) && milliseconds >= 0
    ? milliseconds / 1000
    : null
}

const { data: media, pending, error, refresh } = await useAsyncData(
  () => `media-preview-${props.mediaType}-${companyCode.value}-${mediaId.value}`,
  async () => {
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const items = await $fetch<MediaInfo[]>(`/api/cdn/list/${props.mediaType}`, {
        headers: { 'company-code': companyCode.value },
        query: { limit: PAGE_SIZE, offset }
      })
      const item = items.find(candidate => String(candidate.media_id) === mediaId.value)
      if (item) return item
      if (items.length < PAGE_SIZE) throw new Error('Media not found')
    }
  }
)

const mediaUrl = computed(() => {
  if (!media.value) return ''
  return `/api/cdn/${media.value.company_code}/${media.value.file_name}.${media.value.file_extension}`
})

const isHls = computed(() => media.value?.file_extension === 'm3u8')
const thumbnailPreviewUrl = computed(() => {
  if (thumbnailFilePreview.value) return thumbnailFilePreview.value
  const thumbnail = media.value?.thumbnail_url || media.value?.thumb_url
  if (!thumbnail) return ''

  const path = new URL(thumbnail, 'http://cdn.local').pathname.replace(/^\/+/, '')
  return `/api/cdn/${path}`
})
const backToLibrary = computed(() => {
  const query: Record<string, string> = {}
  if (route.query.source === 'local' && typeof route.query.company === 'string') {
    if (typeof route.query.offset === 'string') query.offset = route.query.offset
    return {
      path: `/media/${encodeURIComponent(route.query.company)}/${props.mediaType === 'image' ? 'images' : 'videos'}`,
      query
    }
  }
  if (typeof route.query.company === 'string') query.company = route.query.company
  if (typeof route.query.offset === 'string') query.offset = route.query.offset
  return {
    path: `/media/${props.mediaType === 'image' ? 'images' : 'videos'}`,
    query
  }
})

function seekToStartTime() {
  const video = videoElement.value
  if (video && startTime.value !== null) video.currentTime = startTime.value
}

function getFallbackFormats(video: HTMLVideoElement, item: MediaInfo) {
  const formats = video.canPlayType('video/webm')
    ? ['webm', 'mp4']
    : ['mp4', 'webm']
  return formats.filter(format => format !== item.file_extension.toLowerCase())
}

function getVideoSource(item: MediaInfo, format?: string) {
  const sourceFormat = format || item.file_extension.toLowerCase()
  const contentTypes: Record<string, string> = {
    m3u8: 'application/x-mpegURL',
    mp4: 'video/mp4',
    webm: 'video/webm',
    ogv: 'video/ogg'
  }

  return {
    src: `${mediaUrl.value}${format ? `?format=${format}` : ''}`,
    type: contentTypes[sourceFormat]
  }
}

function handleVideoError() {
  const nextFormat = fallbackFormats.value.shift()
  if (player && nextFormat && media.value) {
    playbackNoticeType.value = 'pending'
    playbackNotice.value = 'Trying another playback format...'
    player.src(getVideoSource(media.value, nextFormat))
    return
  }

  playbackNoticeType.value = 'error'
  playbackNotice.value = isHls.value
    ? 'This HLS stream could not be played.'
    : 'This video format is not supported by this browser.'
}

function handleVideoPlaying() {
  playbackNotice.value = ''
}

watch(startTime, seekToStartTime)
watch([mediaUrl, videoElement], async ([url, element]) => {
  const item = media.value
  if (!item || item.type !== 'video' || !element || !url) {
    player?.dispose()
    player = null
    return
  }

  playbackNotice.value = ''
  fallbackFormats.value = isHls.value ? [] : getFallbackFormats(element, item)

  const { default: createVideoPlayer } = await import('video.js')
  if (element !== videoElement.value || media.value !== item) return

  if (!player) {
    player = createVideoPlayer(element, {
      autoplay: true,
      controls: true,
      fluid: false,
      muted: true,
      playsinline: true,
      preload: 'auto'
    })
    player.on('error', handleVideoError)
    player.on('playing', handleVideoPlaying)
  }

  player.src(getVideoSource(item))
}, { immediate: true })

onBeforeUnmount(() => {
  player?.dispose()
  if (thumbnailFilePreview.value) URL.revokeObjectURL(thumbnailFilePreview.value)
})

async function copyUrl() {
  if (!mediaUrl.value) return
  await navigator.clipboard.writeText(new URL(mediaUrl.value, window.location.origin).toString())
  linkCopied.value = true
}

async function copyAtTimestamp() {
  const video = videoElement.value
  if (!video) return

  const url = new URL(window.location.href)
  url.searchParams.set('t', String(Math.floor(video.currentTime)))
  await navigator.clipboard.writeText(url.toString())
  timestampCopied.value = true
}

function selectThumbnail(event: Event) {
  const input = event.target as HTMLInputElement
  const selected = input.files?.[0]
  if (!selected) return

  if (!selected.type.startsWith('image/')) {
    thumbnailNoticeType.value = 'error'
    thumbnailNotice.value = 'Choose an image file for the video thumbnail.'
    input.value = ''
    return
  }

  thumbnailFile.value = selected
  thumbnailNotice.value = ''
}

async function uploadThumbnail() {
  const item = media.value
  const file = thumbnailFile.value
  if (!item || props.mediaType !== 'video' || !file || thumbnailUploading.value) return

  thumbnailUploading.value = true
  thumbnailNotice.value = ''
  try {
    const form = new FormData()
    form.append('file', file)
    const updatedMedia = await $fetch<MediaInfo>('/api/cdn/thumbnail/upload', {
      method: 'POST',
      headers: {
        'company-code': item.company_code,
        'media-id': String(item.media_id)
      },
      body: form
    })

    media.value = updatedMedia
    thumbnailFile.value = null
    if (thumbnailInput.value) thumbnailInput.value.value = ''
    try {
      saveUploadedMedia('video', updatedMedia)
    } catch (error: unknown) {
      const details = error instanceof Error ? error.message : 'local storage is unavailable.'
      thumbnailNoticeType.value = 'error'
      thumbnailNotice.value = `Thumbnail uploaded, but saved media details could not be updated: ${details}`
      return
    }

    thumbnailNoticeType.value = 'success'
    thumbnailNotice.value = 'Video thumbnail uploaded.'
  } catch (error: unknown) {
    thumbnailNoticeType.value = 'error'
    if (error && typeof error === 'object' && 'data' in error) {
      const data = error.data
      thumbnailNotice.value = data && typeof data === 'object' && 'detail' in data
        ? String(data.detail)
        : 'Could not upload the video thumbnail.'
    } else {
      thumbnailNotice.value = error instanceof Error ? error.message : 'Could not upload the video thumbnail.'
    }
  } finally {
    thumbnailUploading.value = false
  }
}

async function deleteMedia() {
  if (!media.value || deleting.value) return
  if (!window.confirm(`Permanently delete "${media.value.file_name}"?`)) return

  deleting.value = true
  deleteError.value = ''
  try {
    await $fetch(`/api/cdn/${media.value.company_code}/${media.value.media_id}`, { method: 'DELETE' })
    try {
      removeUploadedMedia(props.mediaType, media.value.company_code, media.value.media_id)
    } catch (error: unknown) {
      const details = error instanceof Error ? error.message : 'local storage is unavailable.'
      deleteError.value = `Media was deleted from the CDN, but the saved library could not be updated: ${details}`
      return
    }
    await navigateTo(backToLibrary.value)
  } catch (error: unknown) {
    if (error && typeof error === 'object' && 'data' in error) {
      const data = error.data
      deleteError.value = data && typeof data === 'object' && 'detail' in data
        ? String(data.detail)
        : 'Could not delete this media.'
    } else {
      deleteError.value = error instanceof Error ? error.message : 'Could not delete this media.'
    }
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ companyCode }} / Asset {{ mediaId }}</p>
        <h1>{{ mediaType === 'image' ? 'Image preview' : 'Video preview' }}</h1>
      </div>
      <NuxtLink :to="backToLibrary" class="secondary-button">
        ← Back to {{ mediaType }} library
      </NuxtLink>
    </header>

    <div v-if="pending" class="state panel">Loading preview...</div>
    <div v-else-if="error" class="state panel">
      <strong>Could not load this asset.</strong>
      <button type="button" class="secondary-button" @click="refresh()">Try again</button>
    </div>

    <div v-else-if="media" class="viewer-layout">
      <section class="preview-panel panel" :class="{ 'image-preview-panel': mediaType === 'image' }">
        <img v-if="mediaType === 'image'" :src="mediaUrl" :alt="media.file_name">
        <video
          v-else
          ref="videoElement"
          class="video-js vjs-default-skin"
          controls
          autoplay
          muted
          playsinline
          @loadedmetadata="seekToStartTime"
        />
        <p
          v-if="playbackNotice"
          class="notice"
          :class="`notice-${playbackNoticeType}`"
          :role="playbackNoticeType === 'error' ? 'alert' : 'status'"
        >
          {{ playbackNotice }}
        </p>
      </section>

      <aside class="details-panel panel">
        <div>
          <span class="detail-label">File name</span>
          <strong class="detail-value">{{ media.file_name }}</strong>
        </div>
        <div>
          <span class="detail-label">Company</span>
          <strong class="detail-value">{{ media.company_code }}</strong>
        </div>
        <div>
          <span class="detail-label">Media type</span>
          <strong class="detail-value">{{ media.type }}</strong>
        </div>
        <div>
          <span class="detail-label">Format</span>
          <strong class="detail-value">{{ media.file_extension.toUpperCase() }}</strong>
        </div>

        <section v-if="mediaType === 'video'" class="thumbnail-upload">
          <span class="detail-label">Video thumbnail</span>
          <img
            v-if="thumbnailPreviewUrl"
            :src="thumbnailPreviewUrl"
            :alt="thumbnailFile ? 'Selected video thumbnail preview' : 'Current video thumbnail'"
            class="thumbnail-preview"
          >
          <p v-else class="thumbnail-empty">No thumbnail uploaded.</p>

          <input
            id="video-thumbnail-file"
            ref="thumbnailInput"
            class="thumbnail-input"
            type="file"
            accept="image/*"
            :disabled="thumbnailUploading || deleting"
            @change="selectThumbnail"
          >
          <p v-if="thumbnailFile" class="thumbnail-file-name">{{ thumbnailFile.name }}</p>
          <div class="thumbnail-actions">
            <button
              type="button"
              class="secondary-button"
              :disabled="thumbnailUploading || deleting"
              @click="thumbnailInput?.click()"
            >
              {{ thumbnailFile ? 'Choose another' : 'Choose image' }}
            </button>
            <button
              type="button"
              class="primary-button"
              :disabled="!thumbnailFile || thumbnailUploading || deleting"
              @click="uploadThumbnail"
            >
              {{ thumbnailUploading ? 'Uploading...' : 'Upload thumbnail' }}
            </button>
          </div>
          <div
            v-if="thumbnailNotice"
            class="notice"
            :class="`notice-${thumbnailNoticeType}`"
            :role="thumbnailNoticeType === 'error' ? 'alert' : 'status'"
          >
            {{ thumbnailNotice }}
          </div>
        </section>

        <div v-if="deleteError" class="notice notice-error" role="alert">{{ deleteError }}</div>

        <div class="details-actions">
          <a :href="mediaUrl" download class="primary-button">Download</a>
          <button type="button" class="secondary-button" @click="copyUrl">
            {{ linkCopied ? 'Copied' : 'Copy link' }}
          </button>
          <button
            v-if="mediaType === 'video'"
            type="button"
            class="secondary-button copy-timestamp"
            @click="copyAtTimestamp"
          >
            {{ timestampCopied ? 'Copied' : 'Copy at timestamp' }}
          </button>
          <button type="button" class="danger-button" :disabled="deleting || thumbnailUploading" @click="deleteMedia">
            {{ deleting ? 'Deleting...' : 'Delete media' }}
          </button>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.viewer-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  gap: 18px;
}
.preview-panel {
  min-height: 560px;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: #17191b;
}
.image-preview-panel {
  background-color: #222;
  background-image: repeating-conic-gradient(#333 0% 25%, #222 0% 50%);
  background-size: 20px 20px;
}
.preview-panel img,
.preview-panel .video-js {
  width: 100%;
  max-height: 560px;
  height: 560px;
}
.preview-panel img { object-fit: contain; }
.preview-panel .video-js .vjs-tech { object-fit: contain; }
.preview-panel .notice { margin: 12px; }
.details-panel {
  height: fit-content;
  display: grid;
  gap: 20px;
  padding: 22px;
}
.detail-label {
  display: block;
  margin-bottom: 5px;
  color: var(--muted);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.detail-value { font-size: 14px; word-break: break-word; }
.thumbnail-upload { display: grid; gap: 8px; padding-top: 14px; border-top: 1px solid var(--line); }
.thumbnail-preview { width: 100%; max-height: 120px; object-fit: contain; background: #17191b; }
.thumbnail-empty, .thumbnail-file-name { margin: 0; color: var(--muted); font-size: 12px; }
.thumbnail-input { display: none; }
.thumbnail-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.thumbnail-actions .primary-button,
.thumbnail-actions .secondary-button { display: grid; place-items: center; padding: 0 8px; font-size: 12px; }
.details-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 6px; }
.details-actions .primary-button { display: grid; place-items: center; text-decoration: none; }
.details-actions .copy-timestamp { grid-column: 1 / -1; }
.details-actions .danger-button { grid-column: 1 / -1; }
.state { min-height: 220px; display: grid; place-items: center; align-content: center; gap: 12px; color: var(--muted); }
@media (max-width: 820px) {
  .viewer-layout { grid-template-columns: 1fr; }
  .preview-panel, .preview-panel img, .preview-panel .video-js { height: 420px; min-height: 420px; }
}
</style>

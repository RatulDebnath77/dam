<script setup lang="ts">
import type HlsType from 'hls.js'
import parseDuration from 'parse-duration'
import { removeUploadedMedia } from '~/utils/mediaInfoStorage'
import type { MediaInfo, MediaType } from '~/utils/mediaInfoStorage'

type HlsConstructor = typeof import('hls.js').default

const props = defineProps<{ mediaType: MediaType }>()

const PAGE_SIZE = 20
const route = useRoute()
const companyCode = computed(() => String(route.params.company))
const mediaId = computed(() => String(route.params.id))
const videoElement = ref<HTMLVideoElement | null>(null)
const deleting = ref(false)
const deleteError = ref('')
const startTime = computed(() => parseVideoTimestamp(route.query.t))
let hls: HlsType | null = null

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

watch(startTime, seekToStartTime)
watch([media, videoElement], async ([item, element]) => {
  if (!item || item.type !== 'video' || !element) return
  if (hls) {
    hls.destroy()
    hls = null
  }

  if (isHls.value) {
    // @ts-expect-error hls.js does not declare its light subpath.
    const lightModule: { default: HlsConstructor } = await import('hls.js/light')
    const { default: Hls } = lightModule
    if (element !== videoElement.value) return
    if (Hls.isSupported()) {
      hls = new Hls()
      hls.loadSource(mediaUrl.value)
      hls.attachMedia(element)
      return
    }
  }

  element.src = mediaUrl.value
}, { immediate: true })

onBeforeUnmount(() => hls?.destroy())

async function copyUrl() {
  if (!mediaUrl.value) return
  await navigator.clipboard.writeText(new URL(mediaUrl.value, window.location.origin).toString())
}

async function copyAtTimestamp() {
  const video = videoElement.value
  if (!video) return

  const url = new URL(window.location.href)
  url.searchParams.set('t', String(Math.floor(video.currentTime)))
  await navigator.clipboard.writeText(url.toString())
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
      <section class="preview-panel panel">
        <img v-if="mediaType === 'image'" :src="mediaUrl" :alt="media.file_name">
        <video
          v-else
          ref="videoElement"
          controls
          autoplay
          muted
          playsinline
          @loadedmetadata="seekToStartTime"
        />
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

        <div v-if="deleteError" class="notice notice-error" role="alert">{{ deleteError }}</div>

        <div class="details-actions">
          <a :href="mediaUrl" download class="primary-button">Download</a>
          <button type="button" class="secondary-button" @click="copyUrl">Copy link</button>
          <button
            v-if="mediaType === 'video'"
            type="button"
            class="secondary-button copy-timestamp"
            @click="copyAtTimestamp"
          >Copy at timestamp</button>
          <button type="button" class="danger-button" :disabled="deleting" @click="deleteMedia">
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
.preview-panel img,
.preview-panel video {
  width: 100%;
  max-height: 560px;
  height: 560px;
  object-fit: contain;
}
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
.details-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 6px; }
.details-actions .primary-button { display: grid; place-items: center; text-decoration: none; }
.details-actions .copy-timestamp { grid-column: 1 / -1; }
.details-actions .danger-button { grid-column: 1 / -1; }
.state { min-height: 220px; display: grid; place-items: center; align-content: center; gap: 12px; color: var(--muted); }
@media (max-width: 820px) {
  .viewer-layout { grid-template-columns: 1fr; }
  .preview-panel, .preview-panel img, .preview-panel video { height: 420px; min-height: 420px; }
}
</style>

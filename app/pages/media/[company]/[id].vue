<script setup lang="ts">
import type HlsType from 'hls.js/light'

type MediaItem = {
  media_id: number
  company_code: string
  file_name: string
  file_extension: string
  type: 'image' | 'video'
  url?: string
  file_url?: string
  thumbnail_url?: string | null
}

const route = useRoute()
const companyCode = computed(() => String(route.params.company))
const mediaId = computed(() => String(route.params.id))
const videoElement = ref<HTMLVideoElement | null>(null)
const deleting = ref(false)
const deleteError = ref('')
let hls: HlsType | null = null

const { data: media, pending, error, refresh } = await useAsyncData(
  () => `media-${companyCode.value}-${mediaId.value}`,
  async () => {
    const [images, videos] = await Promise.all([
      $fetch<MediaItem[]>('/api/cdn/list/image', {
        headers: { 'company-code': companyCode.value },
        query: { limit: 20, offset: 0 }
      }),
      $fetch<MediaItem[]>('/api/cdn/list/video', {
        headers: { 'company-code': companyCode.value },
        query: { limit: 20, offset: 0 }
      })
    ])
    const item = [...images, ...videos].find(
      candidate => String(candidate.media_id) === mediaId.value
    )
    if (!item) throw new Error('Media not found')
    return item
  }
)

const directUrl = computed(() => {
  if (!media.value) return ''
  return `/api/cdn/${media.value.company_code}/${media.value.file_name}.${media.value.file_extension}`
})

const isHls = computed(() =>
  Boolean(directUrl.value.includes('.m3u8') || media.value?.file_extension === 'm3u8')
)

watch([media, videoElement], async ([item, element]) => {
  if (!item || item.type !== 'video' || !element) return
  const url = directUrl.value
  if (hls) {
    hls.destroy()
    hls = null
  }
  if (isHls.value) {
    const { default: Hls } = await import('hls.js/light')
    if (element !== videoElement.value) return
    if (Hls.isSupported()) {
      hls = new Hls()
      hls.loadSource(url)
      hls.attachMedia(element)
      return
    }
  }

  element.src = url
}, { immediate: true })

onBeforeUnmount(() => hls?.destroy())

async function copyUrl() {
  if (!directUrl.value) return
  await navigator.clipboard.writeText(new URL(directUrl.value, window.location.origin).toString())
}

async function deleteMedia() {
  if (!media.value || deleting.value) return
  if (!window.confirm(`Permanently delete "${media.value.file_name}"?`)) return

  deleting.value = true
  deleteError.value = ''
  try {
    await $fetch(`/api/cdn/${media.value.company_code}/${media.value.media_id}`, { method: 'DELETE' })
    await navigateTo({
      path: `/media/${media.value.type === 'image' ? 'images' : 'videos'}`,
      query: { company: companyCode.value }
    })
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
        <h1>Media preview</h1>
      </div>
      <NuxtLink
        :to="`/media/${media?.type === 'video' ? 'videos' : 'images'}?company=${encodeURIComponent(companyCode)}`"
        class="secondary-button"
      >
        ← Back to library
      </NuxtLink>
    </header>

    <div v-if="pending" class="state panel">Loading preview...</div>
    <div v-else-if="error" class="state panel">
      <strong>Could not load this asset.</strong>
      <button type="button" class="secondary-button" @click="refresh()">Try again</button>
    </div>

    <div v-else-if="media" class="viewer-layout">
      <section class="preview-panel panel">
        <img v-if="media.type === 'image'" :src="directUrl" :alt="media.file_name">
        <video
          v-else
          ref="videoElement"
          controls
          autoplay
          muted
          playsinline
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
          <a :href="directUrl" download class="primary-button">Download</a>
          <button type="button" class="secondary-button" @click="copyUrl">Copy link</button>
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
.details-actions .danger-button { grid-column: 1 / -1; }
.state { min-height: 220px; display: grid; place-items: center; align-content: center; gap: 12px; color: var(--muted); }
@media (max-width: 820px) {
  .viewer-layout { grid-template-columns: 1fr; }
  .preview-panel, .preview-panel img, .preview-panel video { height: 420px; min-height: 420px; }
}
</style>

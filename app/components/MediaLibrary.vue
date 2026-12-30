<script setup lang="ts">
import { readUploadedMedia } from '~/utils/mediaInfoStorage'
import type { MediaInfo, MediaType } from '~/utils/mediaInfoStorage'

const PAGE_SIZE = 20

const props = defineProps<{
  mediaType: MediaType
  fixedCompanyCode?: string
}>()
const localOnly = Boolean(props.fixedCompanyCode)

const route = useRoute()
const companyInput = ref(props.fixedCompanyCode || String(route.query.company || ''))
const companyCode = ref(props.fixedCompanyCode || String(route.query.company || ''))
const pageOffset = ref(normalizeOffset(route.query.offset))
const pageNumber = computed(() => Math.floor(pageOffset.value / PAGE_SIZE) + 1)
const isValidCompanyCode = computed(() =>
  /^[a-zA-Z0-9_-]+(?: [a-zA-Z0-9_-]+)*$/.test(companyInput.value.trim())
)
const savedMedia = ref<MediaInfo[]>([])
const localPending = ref(localOnly)
const localError = ref<Error | null>(null)
const matchingSavedMedia = computed(() => savedMedia.value.filter(item =>
  item.company_code === props.fixedCompanyCode
))
const { data: apiMedia, pending: apiPending, error: apiError, refresh: refreshApi } = await useAsyncData(
  () => `media-${props.mediaType}-${companyCode.value || 'missing-company'}-${pageOffset.value}`,
  () => localOnly
    ? Promise.resolve([])
    : !/^[a-zA-Z0-9_-]+(?: [a-zA-Z0-9_-]+)*$/.test(companyCode.value.trim())
      ? Promise.resolve([])
      : $fetch<MediaInfo[]>(`/api/cdn/list/${props.mediaType}`, {
          headers: { 'company-code': companyCode.value.trim() },
          query: { limit: PAGE_SIZE, offset: pageOffset.value }
        }),
  { watch: [companyCode, pageOffset], immediate: true }
)
const media = computed(() => localOnly
  ? matchingSavedMedia.value.slice(pageOffset.value, pageOffset.value + PAGE_SIZE)
  : apiMedia.value || [])
const pending = computed(() => localOnly ? localPending.value : apiPending.value)
const error = computed(() => localOnly ? localError.value : apiError.value)
const hasNextPage = computed(() => localOnly
  ? pageOffset.value + PAGE_SIZE < matchingSavedMedia.value.length
  : media.value.length >= PAGE_SIZE)

function normalizeOffset(value: unknown) {
  const parsed = Number(Array.isArray(value) ? value[0] : value)
  return Number.isSafeInteger(parsed) && parsed >= 0
    ? Math.floor(parsed / PAGE_SIZE) * PAGE_SIZE
    : 0
}

function refreshLocal() {
  localPending.value = true
  localError.value = null
  try {
    savedMedia.value = readUploadedMedia(props.mediaType)
  } catch (reason: unknown) {
    localError.value = reason instanceof Error ? reason : new Error(`Could not read saved ${props.mediaType} media.`)
  } finally {
    localPending.value = false
  }
}

function refresh() {
  if (localOnly) refreshLocal()
  else void refreshApi()
}

onMounted(() => {
  if (!localOnly) return
  refreshLocal()
  window.addEventListener('storage', refreshLocal)
})

onBeforeUnmount(() => window.removeEventListener('storage', refreshLocal))

watch(() => route.query.company, (value) => {
  if (localOnly) return
  const code = typeof value === 'string' ? value : ''
  companyInput.value = code
  companyCode.value = code
})

watch(() => route.query.offset, (value) => {
  pageOffset.value = normalizeOffset(value)
})

function search() {
  if (localOnly) return
  const code = companyInput.value.trim()
  if (!/^[a-zA-Z0-9_-]+(?: [a-zA-Z0-9_-]+)*$/.test(code)) {
    companyCode.value = ''
    pageOffset.value = 0
    navigateTo({ path: route.path })
    return
  }

  companyCode.value = code
  pageOffset.value = 0
  navigateTo({ path: route.path, query: { company: code } })
}

function goToOffset(offset: number) {
  pageOffset.value = offset
  const query: Record<string, string> = {}
  if (companyCode.value) query.company = companyCode.value
  if (offset > 0) query.offset = String(offset)
  if (localOnly) query.source = 'local'
  navigateTo({ path: route.path, query })
}

function mediaUrl(item: MediaInfo) {
  return `/api/cdn/${item.company_code}/${item.file_name}.${item.file_extension}`
}

function imageThumbnailUrl(item: MediaInfo) {
  return `${mediaUrl(item)}?resolution=0.5`
}

function thumbnailUrl(item: MediaInfo) {
  const thumbnail = item.thumbnail_url || item.thumb_url
  if (!thumbnail) return ''

  const path = new URL(thumbnail, 'http://cdn.local').pathname.replace(/^\/+/, '')
  return `/api/cdn/${path}`
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ fixedCompanyCode ? `Fixed company: ${fixedCompanyCode}` : `${mediaType} library` }}</p>
        <h1>{{ fixedCompanyCode ? `${fixedCompanyCode} ${mediaType === 'image' ? 'images' : 'videos'}` : mediaType === 'image' ? 'Images' : 'Videos' }}</h1>
        <p class="subtext">
          {{ fixedCompanyCode ? `Browse ${mediaType} uploads saved in this browser.` : `Browse ${mediaType} assets for a company.` }}
        </p>
      </div>
      <NuxtLink
        :to="fixedCompanyCode ? `/upload/${fixedCompanyCode}/${mediaType}` : `/upload/${mediaType}`"
        class="secondary-button"
      >
        Upload {{ mediaType }}
      </NuxtLink>
    </header>

    <form v-if="!fixedCompanyCode" class="company-search panel" @submit.prevent="search">
      <div>
        <label class="field-label" for="library-company">Company code (required)</label>
        <input
          id="library-company"
          v-model="companyInput"
          class="text-input"
          placeholder="Enter a company code"
          autocomplete="organization"
          required
          :aria-invalid="companyInput.length > 0 && !isValidCompanyCode"
        >
      </div>
      <button class="primary-button" type="submit" :disabled="!isValidCompanyCode">Browse {{ mediaType }}</button>
      <p v-if="companyInput.length > 0 && !isValidCompanyCode" class="company-code-error">
        Use letters, numbers, spaces, underscores, or hyphens.
      </p>
    </form>
    <div v-else class="company-search fixed-company-display panel">
      <div>
        <label class="field-label" for="fixed-library-company">Company code</label>
        <input
          id="fixed-library-company"
          class="text-input"
          :value="fixedCompanyCode"
          disabled
        >
        <p class="storage-note">The list below comes from uploads saved in this browser.</p>
      </div>
    </div>

    <p v-if="localOnly || companyCode" class="result-count">
      Page {{ pageNumber }} · {{ media?.length || 0 }} {{ mediaType }} assets
      {{ localOnly ? `saved for ${fixedCompanyCode}` : companyCode ? `for ${companyCode}` : 'company code required' }}
    </p>

    <div v-if="pending" class="state panel">Loading {{ mediaType }}...</div>
    <div v-else-if="error" class="state panel">
      <strong>Could not load these {{ mediaType }}.</strong>
      <button type="button" class="secondary-button" @click="refresh()">Try again</button>
    </div>
    <div v-else-if="!localOnly && !companyCode" class="state panel company-required-state">
      <strong>Company code required</strong>
      <p>Enter a company code above to browse {{ mediaType }} assets.</p>
    </div>
    <div v-else-if="!media?.length" class="state panel">
      <strong>No {{ mediaType }} found</strong>
      <p>
        {{ localOnly
          ? `No ${mediaType} uploads for ${fixedCompanyCode} have been saved in this browser yet.`
          : companyCode
            ? `Upload a first ${mediaType} for this company.`
            : `There are no ${mediaType} assets yet.` }}
      </p>
    </div>

    <div v-else class="media-grid">
      <NuxtLink
        v-for="item in media"
        :key="item.media_id"
        :to="{
          path: `/media/${mediaType === 'image' ? 'images' : 'videos'}/${encodeURIComponent(item.company_code)}/${item.media_id}`,
          query: {
            ...(companyCode ? { company: companyCode } : {}),
            ...(pageOffset ? { offset: String(pageOffset) } : {}),
            ...(localOnly ? { source: 'local' } : {})
          }
        }"
        class="media-card panel"
      >
        <div class="media-thumb" :class="{ 'image-thumb': mediaType === 'image' }">
          <img
            v-if="mediaType === 'image'"
            :src="imageThumbnailUrl(item)"
            :alt="item.file_name"
            loading="lazy"
          >
          <img
            v-else-if="thumbnailUrl(item)"
            :src="thumbnailUrl(item)"
            :alt="`${item.file_name} video thumbnail`"
            loading="lazy"
          >
          <div v-else class="video-placeholder">
            <span>▶</span>
          </div>
          <span class="type-badge">{{ mediaType }}</span>
        </div>
        <div class="media-card-meta">
          <div>
            <strong>{{ item.file_name }}</strong>
            <span>{{ item.file_extension.toUpperCase() }}</span>
          </div>
          <span>View →</span>
        </div>
      </NuxtLink>
    </div>

    <nav v-if="media?.length || pageOffset" class="pagination" aria-label="Media pages">
      <button
        type="button"
        class="secondary-button"
        :disabled="pending || pageOffset === 0"
        @click="goToOffset(Math.max(0, pageOffset - PAGE_SIZE))"
      >Previous</button>
      <span>Page {{ pageNumber }}</span>
      <button
        type="button"
        class="secondary-button"
        :disabled="pending || !hasNextPage"
        @click="goToOffset(pageOffset + PAGE_SIZE)"
      >Next</button>
    </nav>
  </div>
</template>

<style scoped>
.company-search {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: end;
  gap: 12px;
  max-width: 720px;
  padding: 22px;
}
.company-search.fixed-company-display { grid-template-columns: 1fr; }
.company-required-state { margin-top: 18px; }
.company-code-error { grid-column: 1 / -1; margin: -4px 0 0; color: #9b2c20; font-size: 12px; }
.storage-note { margin: 8px 0 0; color: var(--muted); font-size: 12px; }
.result-count { margin: 22px 0 14px; color: var(--muted); font-size: 13px; }
.result-count strong { color: var(--ink); }
.pagination { display: flex; align-items: center; justify-content: center; gap: 18px; margin-top: 24px; color: var(--muted); font-size: 13px; }
.pagination .secondary-button { min-width: 100px; }
.pagination .secondary-button:disabled { cursor: not-allowed; opacity: .55; }
.media-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
.media-card { min-width: 0; overflow: hidden; color: inherit; text-decoration: none; transition: transform 150ms, box-shadow 150ms; }
.media-card:hover { transform: translateY(-3px); box-shadow: 0 16px 38px rgba(38,39,35,.09); }
.media-thumb { position: relative; height: 180px; overflow: hidden; background: #191b1d; }
.media-thumb.image-thumb {
  background-color: #fff;
  background-image: conic-gradient(#e2e3df 25%, transparent 0 50%, #e2e3df 0 75%, transparent 0);
  background-size: 18px 18px;
}
.media-thumb img { width: 100%; height: 100%; object-fit: cover; }
.type-badge {
  position: absolute;
  left: 10px;
  top: 10px;
  border-radius: 20px;
  padding: 5px 8px;
  color: white;
  background: rgba(27,29,33,.78);
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  backdrop-filter: blur(8px);
}
.video-placeholder { height: 100%; display: grid; place-items: center; color: white; font-size: 22px; }
.video-placeholder span { width: 48px; height: 48px; display: grid; place-items: center; border: 1px solid rgba(255,255,255,.35); border-radius: 50%; }
.media-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 68px;
  padding: 12px 13px;
  font-size: 12px;
}
.media-card-meta div { min-width: 0; }
.media-card-meta strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.media-card-meta div span { color: var(--muted); }
.media-card-meta > span { color: var(--accent); font-weight: 800; }
.state { min-height: 220px; display: grid; place-items: center; align-content: center; gap: 12px; color: var(--muted); }
.state p { margin: 0; }
@media (max-width: 1100px) { .media-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 820px) { .media-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 600px) {
  .company-search { grid-template-columns: 1fr; }
  .media-grid { grid-template-columns: 1fr; }
}
</style>

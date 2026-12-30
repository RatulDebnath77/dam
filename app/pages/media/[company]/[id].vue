<script setup lang="ts">
import type { MediaInfo } from '~/utils/mediaInfoStorage'

const route = useRoute()
const companyCode = computed(() => String(route.params.company))
const mediaId = computed(() => String(route.params.id))

const { data: media, pending, error, refresh } = await useAsyncData(
  () => `legacy-media-redirect-${companyCode.value}-${mediaId.value}`,
  () => $fetch<MediaInfo>(
    `/api/cdn/${encodeURIComponent(companyCode.value)}/${encodeURIComponent(mediaId.value)}`
  )
)

if (media.value) {
  await navigateTo({
    path: `/media/${media.value.type === 'image' ? 'images' : 'videos'}/${encodeURIComponent(companyCode.value)}/${media.value.media_id}`,
    query: {
      ...route.query,
      company: route.query.company || companyCode.value
    }
  }, { replace: true })
}
</script>

<template>
  <div class="page">
    <div v-if="pending" class="state panel">Opening media...</div>
    <div v-else-if="error" class="state panel">
      <strong>Could not open this media.</strong>
      <button type="button" class="secondary-button" @click="refresh()">Try again</button>
    </div>
  </div>
</template>

<style scoped>
.state { min-height: 220px; display: grid; place-items: center; align-content: center; gap: 12px; color: var(--muted); }
</style>

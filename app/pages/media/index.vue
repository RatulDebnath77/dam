<script setup lang="ts">
const libraries = [
  { type: 'image', title: 'Image library', description: 'Browse company images.', to: '/media/images' },
  { type: 'video', title: 'Video library', description: 'Browse company videos.', to: '/media/videos' }
] as const
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <p class="eyebrow">Media</p>
        <h1>Company libraries</h1>
        <p class="subtext">Choose a media type to browse assets by company.</p>
      </div>
    </header>

    <div class="library-choices">
      <NuxtLink v-for="library in libraries" :key="library.type" :to="library.to" class="choice panel">
        <span class="choice-icon">{{ library.type === 'image' ? '▧' : '▶' }}</span>
        <span>
          <strong>{{ library.title }}</strong>
          <small>{{ library.description }}</small>
        </span>
        <span class="choice-arrow">→</span>
      </NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.library-choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.choice { display: flex; align-items: center; gap: 16px; min-height: 120px; padding: 22px; color: inherit; text-decoration: none; transition: transform 150ms, box-shadow 150ms; }
.choice:hover { transform: translateY(-3px); box-shadow: 0 16px 38px rgba(38,39,35,.09); }
.choice-icon { width: 48px; height: 48px; display: grid; place-items: center; border-radius: 12px; color: var(--accent); background: var(--accent-soft); font-size: 22px; }
.choice strong, .choice small { display: block; }
.choice small { margin-top: 5px; color: var(--muted); }
.choice-arrow { margin-left: auto; color: var(--accent); font-size: 20px; font-weight: 800; }
@media (max-width: 600px) { .library-choices { grid-template-columns: 1fr; } }
</style>

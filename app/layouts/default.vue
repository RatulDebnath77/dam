<template>
  <div class="shell">
    <aside class="sidebar">
      <NuxtLink to="/" class="brand" aria-label="Media CDN home">
        <span class="brand-mark">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="4" width="18" height="16" rx="3"/>
            <path d="m8 14 3-3 3 3 2-2 3 3"/>
          </svg>
        </span>
        <span class="brand-name">Media CDN</span>
      </NuxtLink>

      <nav class="nav" aria-label="Main navigation">
        <NuxtLink to="/upload/image" class="nav-link" aria-label="Upload image">
          <span class="nav-icon">↑</span>
          <span class="nav-text">Upload image</span>
        </NuxtLink>
        <NuxtLink to="/upload/video" class="nav-link" aria-label="Upload video">
          <span class="nav-icon">▶</span>
          <span class="nav-text">Upload video</span>
        </NuxtLink>
        <NuxtLink to="/media/images" class="nav-link" aria-label="Image library">
          <span class="nav-icon">▧</span>
          <span class="nav-text">Images</span>
        </NuxtLink>
        <NuxtLink to="/media/videos" class="nav-link" aria-label="Video library">
          <span class="nav-icon">▦</span>
          <span class="nav-text">Videos</span>
        </NuxtLink>
      </nav>

      <div class="fixed-upload-nav">
        <p class="nav-section-label">Fixed company: acme</p>
        <nav class="nav" aria-label="Fixed-company uploads">
          <NuxtLink to="/upload/acme/image" class="nav-link" aria-label="Upload image for acme">
            <span class="nav-icon">↑</span>
            <span class="nav-text">Upload image</span>
          </NuxtLink>
          <NuxtLink to="/upload/acme/video" class="nav-link" aria-label="Upload video for acme">
            <span class="nav-icon">▶</span>
            <span class="nav-text">Upload video</span>
          </NuxtLink>
<!--          <NuxtLink to="/media/acme/images" class="nav-link" aria-label="Saved images for acme">-->
<!--            <span class="nav-icon">▧</span>-->
<!--            <span class="nav-text">Saved images</span>-->
<!--          </NuxtLink>-->
<!--          <NuxtLink to="/media/acme/videos" class="nav-link" aria-label="Saved videos for acme">-->
<!--            <span class="nav-icon">▦</span>-->
<!--            <span class="nav-text">Saved videos</span>-->
<!--          </NuxtLink>-->
        </nav>
      </div>

      <div class="sidebar-footer">CDN workspace</div>
    </aside>
    <main class="main">
      <slot />
    </main>
  </div>
</template>

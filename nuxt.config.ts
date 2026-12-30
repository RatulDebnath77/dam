// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint', '@nuxt/icon'],
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    cdnApiUrl: process.env.CDN_API_URL || 'http://127.0.0.1:8000',
    cdnApiKey: process.env.CDN_API_KEY || ''
  },
  app: {
    head: {
      title: 'Media CDN',
      meta: [
        { name: 'description', content: 'Upload, browse, and preview company media.' }
      ]
    }
  }
})

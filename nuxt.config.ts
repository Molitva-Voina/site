const nodeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}

export default defineNuxtConfig({
  compatibilityDate: '2026-09-01',
  telemetry: false,
  devtools: { enabled: false },
  experimental: { appManifest: false },
  css: ['~/assets/css/main.css', '~/assets/css/app.css', '~/assets/css/legacy-cabinet.css'],
  components: [{ path: '~/components', pathPrefix: false }],
  modules: ['@nuxtjs/color-mode'],
  runtimeConfig: {
    apiBase: nodeEnv.NUXT_API_BASE || 'https://api.molitvavoina.ru',
    proxyOrigin: nodeEnv.NUXT_API_PROXY_ORIGIN || 'https://molitvavoina.ru',
    public: {
      apiBase: nodeEnv.NUXT_PUBLIC_API_BASE || '',
    },
  },
  colorMode: {
    preference: 'dark',
    fallback: 'dark',
    classSuffix: '',
    dataValue: 'theme',
    storageKey: 'molitva-landing-theme',
  },
  app: {
    head: {
      htmlAttrs: { lang: 'ru' },
      title: 'Молитва воина Христова - онлайн сервис совместных молитв',
      meta: [
        {
          name: 'description',
          content: 'Соборная молитва, прямые трансляции и православные сообщества в едином цифровом пространстве.',
        },
        { name: 'theme-color', content: '#0b0c0e' },
      ],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=EB+Garamond:wght@400;600;700&family=Inter:wght@400;500;600;700&display=swap',
        },
      ],
    },
  },
  typescript: { strict: true, typeCheck: true },
})

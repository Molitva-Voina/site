<script setup lang="ts">
useSeoMeta({ title: 'Вход — Молитва воина Христова', robots: 'noindex,follow' })
const route = useRoute()
const redirect = typeof route.query.redirect === 'string'
  && route.query.redirect.startsWith('/')
  && !route.query.redirect.startsWith('//')
  && !route.query.redirect.includes('\\')
  ? `&redirect=${encodeURIComponent(route.query.redirect)}`
  : ''
await navigateTo(`/?login=1${redirect}`, { redirectCode: 302, replace: true })
</script>

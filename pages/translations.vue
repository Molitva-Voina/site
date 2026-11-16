<script setup lang="ts">
const route = useRoute()
const id = typeof route.query.id === 'string' ? route.query.id : ''
if (id) await navigateTo(`/sessions/${encodeURIComponent(id)}`, { redirectCode: 302, replace: true })
else await navigateTo({ path: '/broadcasts', query: route.query }, { redirectCode: 302, replace: true })
</script>

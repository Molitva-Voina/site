<script setup lang="ts">
const route = useRoute()
const id = typeof route.query.id === 'string' ? route.query.id : ''
const invite = typeof route.query.invite === 'string' ? route.query.invite : ''
if (id) await navigateTo(`/communities/${encodeURIComponent(id)}`, { redirectCode: 302, replace: true })
else if (invite) await navigateTo(`/communities?invite=${encodeURIComponent(invite)}`, { redirectCode: 302, replace: true })
else await navigateTo('/communities', { redirectCode: 302, replace: true })
</script>

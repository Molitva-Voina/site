<script setup lang="ts">
const route = useRoute()
const id = typeof route.query.id === 'string' ? route.query.id : ''
await navigateTo({ path: '/prayer-book', query: id ? { prayer: id } : {} }, { redirectCode: 302, replace: true })
</script>

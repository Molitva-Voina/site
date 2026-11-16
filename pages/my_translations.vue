<script setup lang="ts">
const route = useRoute()
await navigateTo({ path: '/broadcasts', query: { ...route.query, mine: '1' } }, { redirectCode: 302, replace: true })
</script>

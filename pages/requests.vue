<script setup lang="ts">
const route = useRoute()
await navigateTo({ path: '/prayer-approvals', query: route.query }, { redirectCode: 302, replace: true })
</script>

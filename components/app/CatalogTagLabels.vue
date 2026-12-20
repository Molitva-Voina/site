<script setup lang="ts">
const props = defineProps<{ ids?: number[] }>()
const { tags } = useCatalogTags()
const labels = computed(() => tags.value.filter(tag => props.ids?.includes(tag.id)))
</script>

<template>
  <span v-if="labels.length" class="catalog-tag-labels" aria-label="Теги">
    <span v-for="tag in labels" :key="tag.id">{{ tag.name }}</span>
  </span>
</template>

<style scoped>
.catalog-tag-labels { display: flex; flex-wrap: wrap; gap: 5px; margin-block: 6px; min-width: 0; }
.catalog-tag-labels > span { display: inline-block; max-width: 100%; padding: 3px 9px; border-radius: 12px; font-size: 12px; line-height: 1.5; background: #e9edf8; color: #36477e; white-space: normal; overflow-wrap: anywhere; }
</style>

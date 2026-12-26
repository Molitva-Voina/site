<script setup lang="ts">
import type { TagSection } from '~/shared/api/catalog-tags'

const props = defineProps<{ section?: TagSection, filterOnly?: boolean }>()
const selected = defineModel<number>({ required: true })
const sections = computed<TagSection[]>(() => props.section ? [props.section] : ['groups', 'prayers', 'books', 'miracles', 'sessions'])
const { tags, failed, pending, reload } = useCatalogTags()
const options = computed(() => [
  { value: 0, label: props.section ? 'Все теги' : 'Выберите тег' },
  ...tags.value.map(tag => ({ value: tag.id, label: tag.name })),
])
</script>

<template>
  <div class="catalog-tag-search" :class="{ 'catalog-tag-search--filter': filterOnly }">
    <div class="catalog-tag-search__filter">
      <AppSelect v-model="selected" label="Поиск по тегам" search-placeholder="Найти тег" :options="options"
        :disabled="pending && !tags.length" hide-label />
      <AppButton v-if="selected" variant="secondary" @click="selected = 0">Сбросить</AppButton>
    </div>
    <p v-if="failed" role="alert">Не удалось загрузить теги. <AppButton variant="secondary" @click="reload">Повторить</AppButton></p>
    <div v-if="selected && !filterOnly" class="catalog-tag-search__results">
      <TaggedItems v-for="kind in sections" :key="kind" :section="kind" :tag-id="selected" />
    </div>
  </div>
</template>

<style scoped>
.catalog-tag-search { display: grid; gap: 16px; min-width: 0; }
.catalog-tag-search:not(.catalog-tag-search--filter):has(+ *) { margin-bottom: 12px; }
.catalog-tag-search__filter { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.catalog-tag-search__filter :deep(.catalog-select) { flex: 1 1 180px; max-width: min(100%, 420px); }
.catalog-tag-search--filter .catalog-tag-search__filter { flex-wrap: nowrap; }
.catalog-tag-search--filter :deep(.catalog-select) { min-width: 0; max-width: none; }
.catalog-tag-search__results { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 20px; min-width: 0; }
</style>

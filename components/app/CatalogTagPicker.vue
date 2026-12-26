<script setup lang="ts">
const ids = defineModel<number[]>({ required: true })
defineProps<{ disabled?: boolean, hideHint?: boolean }>()
const { tags, failed, pending, reload } = useCatalogTags()
const options = computed(() => [
  { value: 0, label: ids.value.length >= 5 ? 'Выбрано 5 тегов' : 'Добавить тег' },
  ...tags.value.filter(tag => !ids.value.includes(tag.id)).map(tag => ({ value: tag.id, label: tag.name })),
])
const selected = computed(() => ids.value.map(id => ({ id, name: tags.value.find(tag => tag.id === id)?.name })))
function add(id: number) {
  if (id && ids.value.length < 5 && !ids.value.includes(id)) ids.value = [...ids.value, id]
}
</script>

<template>
  <div class="catalog-picker">
    <strong>Теги <span aria-hidden="true">*</span> · {{ ids.length }} из 5</strong>
    <small v-if="!ids.length && !hideHint">Выберите от одного до пяти тегов.</small>
    <div v-if="!pending && !failed && !tags.length" role="alert">Справочник тегов пуст. <AppButton variant="secondary" @click="reload">Обновить</AppButton></div>
    <div v-if="selected.length" class="catalog-picker__tokens" aria-live="polite">
      <button v-for="tag in selected" :key="tag.id" type="button" :disabled="disabled || !tag.name"
        :aria-label="'Убрать тег ' + tag.name" @click="ids = ids.filter(id => id !== tag.id)">
        {{ tag.name || 'Тег' }} <span aria-hidden="true">×</span>
      </button>
    </div>
    <AppSelect v-if="ids.length < 5" :model-value="0" label="Добавить тег" hide-label
      :disabled="disabled || pending || options.length === 1" :options="options"
      search-placeholder="Найти тег" @change="add" />
    <div v-if="failed" role="alert">
      Не удалось загрузить теги. <AppButton variant="secondary" @click="reload">Повторить</AppButton>
    </div>
  </div>
</template>

<style scoped>
.catalog-picker { display: grid; min-width: 0; gap: 8px; }
.catalog-picker small { color: #53617b; font-size: 13px; }
.catalog-picker strong span { color: #a93131; }
.catalog-picker strong { font-size: 14px; font-weight: 500; }
.catalog-picker__tokens { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.catalog-picker__tokens button { cursor: pointer; border: 0; padding: 6px 12px; min-height: 36px; border-radius: 18px; background: #e9edf8; color: #36477e; max-width: 100%; overflow-wrap: anywhere; }
.catalog-picker__tokens button span { font-size: 16px; }
</style>

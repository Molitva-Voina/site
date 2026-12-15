<script setup lang="ts">
const query = defineModel<string>({ required: true })
defineProps<{ label: string, placeholder: string, maxlength?: number }>()
const input = ref<HTMLInputElement | null>(null)
const clear = () => {
  query.value = ''
  input.value?.focus()
}
</script>

<template>
  <div class="section-search" role="search" :aria-label="label">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" />
    </svg>
    <input
      ref="input"
      v-model="query"
      type="search"
      autocomplete="off"
      :aria-label="label"
      :placeholder="placeholder"
      :maxlength="maxlength ?? 150"
      @keydown.esc="clear"
    >
    <button v-if="query" type="button" aria-label="Очистить поиск" @click="clear">×</button>
  </div>
</template>

<style scoped>
.section-search {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding-left: 12px;
  background: #fff;
  border: 1px solid #ced4da;
  border-radius: 4px;
  color: #64748b;
}
.section-search:focus-within { outline: 2px solid #405189; outline-offset: 1px; }
.section-search svg { flex: none; width: 17px; height: 17px; }
.section-search input { min-width: 0; width: 100%; padding: 8px 10px; outline: none; border: 0; background: none; color: #495057; font: 400 14px/1.5 Inter, system-ui, sans-serif; }
.section-search input::placeholder { color: #697586; opacity: 1; }
.section-search input::-webkit-search-cancel-button { display: none; }
.section-search button { flex: none; width: 38px; height: 38px; padding: 0; border: 0; background: none; color: #405189; font-size: 20px; cursor: pointer; }
.section-search button:hover { background: #f3f6f9; }
@media (max-width: 700px) {
  .section-search input { font-size: 16px; }
}
</style>

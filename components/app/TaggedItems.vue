<script setup lang="ts">
import { listTaggedItems, tagSections, type TaggedItem, type TagSection } from '~/shared/api/catalog-tags'

const props = defineProps<{ section: TagSection, tagId: number }>()
const { accessToken } = useAuth()
const catalog = computed(() => tagSections[props.section])
const items = shallowRef<TaggedItem[]>([])
const pending = ref(true)
const more = ref(false)
const failed = ref(false)
let cursor: string | undefined
let page = 1
let request: AbortController | undefined

async function load(reset = false) {
  if (reset) {
    request?.abort()
    cursor = undefined
    page = 1
    items.value = []
    more.value = false
  }
  else if (pending.value) return
  request = new AbortController()
  const { signal } = request
  pending.value = true
  failed.value = false
  try {
    const result = await listTaggedItems(props.section, props.tagId, accessToken.value, page, cursor, signal)
    if (signal.aborted) return
    const seen = new Set(items.value.map(item => item.id))
    items.value = [...items.value, ...result.data.filter(item => !seen.has(item.id))]
    more.value = result.more && result.data.length > 0
    cursor = result.cursor
    page++
  }
  catch {
    if (!signal.aborted) failed.value = true
  }
  finally {
    if (!signal.aborted) pending.value = false
  }
}

onMounted(() => watch([() => props.tagId, () => props.section, accessToken], () => load(true), { immediate: true }))
onBeforeUnmount(() => request?.abort())
</script>

<template>
  <section class="tagged-items" :aria-label="catalog.label" aria-live="polite">
    <h3>{{ catalog.label }}</h3>
    <ul v-if="items.length">
      <li v-for="item in items" :key="item.id">
        <NuxtLink :to="catalog.link + item.id + (section === 'mine' ? '?from=mine' : '')">
          <small v-if="item.category">{{ item.category.name }}</small>
          <strong>{{ item.name }}</strong>
          <CatalogTagLabels :ids="item.tagIds" />
        </NuxtLink>
      </li>
    </ul>
    <span v-if="pending">Ищем…</span>
    <div v-else-if="failed" role="alert">Не удалось загрузить результаты. <AppButton variant="secondary" @click="load()">Повторить</AppButton></div>
    <span v-else-if="!items.length">По этому тегу пока ничего нет.</span>
    <AppButton v-else-if="more" variant="secondary" @click="load()">Показать ещё</AppButton>
  </section>
</template>

<style scoped>
.tagged-items { display: grid; min-width: 0; gap: 10px; align-content: start; font-size: 14px; }
.tagged-items h3 { font-size: 16px; font-weight: 600; }
.tagged-items ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; min-width: 0; }
.tagged-items li { min-width: 0; }
.tagged-items a { display: grid; padding: 12px 14px 6px; gap: 4px; border: 1px solid var(--legacy-border); background: var(--legacy-card); border-radius: 8px; overflow-wrap: anywhere; }
.tagged-items a:hover { border-color: var(--legacy-primary); }
.tagged-items strong { font-weight: 600; color: var(--legacy-primary); }
.tagged-items > span, .tagged-items small { color: #555f73; }
</style>

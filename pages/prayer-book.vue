<script setup lang="ts">
import { getPrayerById, getPrayerCategories, getPrayersByCategory, searchPrayers, type PrayerSearchResult } from '~/shared/api/prayer-catalog'
import type { PrayerCatalogItemDto, PrayerCategoryDto } from '~/shared/api/types'

definePageMeta({ key: route => String(route.query.prayer || 'catalog') })
const route = useRoute()
const selectedTag = ref(0)
const { canManagePrayerCatalog } = useProductAccess()
const { requestPrayerText } = usePrayerRequestDialog()
const categories = ref<PrayerCategoryDto[]>([])
const selectedCategoryId = ref('')
const prayers = ref<PrayerCatalogItemDto[]>([])
const { search, term, items: matches, total, pending, loadingMore, error, refresh, loadMore, hasMore } =
  useSectionSearch<PrayerSearchResult>(
    ({ q, page, signal }) => searchPrayers(q, page, signal, selectedTag.value),
    { minLength: 2, filters: [selectedTag], allowEmpty: () => Boolean(selectedTag.value) },
  )
const filtering = computed(() => Boolean(term.value || selectedTag.value))
const categoriesPending = ref(true)
const prayersPending = ref(false)
const errorMessage = ref('')
const openPrayerId = ref<string | null>(null)
const requestedPrayer = ref<(PrayerCatalogItemDto & { category?: PrayerCategoryDto }) | null>(null)
const adminEditorOpen = ref(false)
const pageTitle = computed(() => requestedPrayer.value?.name || 'Молитвослов')
const pageBreadcrumb = computed(() => requestedPrayer.value ? requestedPrayer.value.name : 'Список молитв')
let prayerRequest: AbortController | undefined
let disposed = false

const byParent = computed(() => {
  const map = new Map<string, PrayerCategoryDto[]>()
  for (const category of categories.value) {
    const key = category.parentId || ''
    map.set(key, [...(map.get(key) || []), category])
  }
  for (const items of map.values()) items.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'))
  return map
})

const orderedCategories = computed(() => {
  const result: PrayerCategoryDto[] = []
  const visited = new Set<string>()
  const walk = (parentId: string) => {
    for (const category of byParent.value.get(parentId) ?? []) {
      if (visited.has(category.id)) continue
      visited.add(category.id)
      result.push(category)
      walk(category.id)
    }
  }
  walk('')
  return result.concat(categories.value.filter(category => !visited.has(category.id)))
})

const sections = computed(() => {
  if (!filtering.value) return orderedCategories.value.map(category => ({
    category,
    expanded: selectedCategoryId.value === category.id,
    items: prayers.value,
  }))
  const groups = new Map<string, { category: PrayerSearchResult['category'], expanded: boolean, items: PrayerCatalogItemDto[] }>()
  for (const prayer of matches.value) {
    const { category } = prayer
    if (!groups.has(category.id)) groups.set(category.id, { category, expanded: true, items: [] })
    groups.get(category.id)!.items.push(prayer)
  }
  return [...groups.values()]
})

const fullPrayerLink = (prayer: PrayerCatalogItemDto) => `/prayer-book?prayer=${encodeURIComponent(prayer.id)}`
const openCategory = async (id: string) => {
  const category = categories.value.find(item => item.id === id)
  if (!category) return
  if (selectedCategoryId.value === category.id) {
    prayerRequest?.abort()
    prayersPending.value = false
    selectedCategoryId.value = ''
    prayers.value = []
    closePrayer()
    return
  }
  await loadPrayers(category)
}

const closePrayer = () => {
  openPrayerId.value = null
}

const togglePrayer = (prayerId: string) => {
  openPrayerId.value = openPrayerId.value === prayerId ? null : prayerId
}

const handleWindowKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || event.defaultPrevented || !openPrayerId.value) return
  if (event.target instanceof Element && event.target.closest('dialog, input, textarea, [role="combobox"]')) return
  closePrayer()
}

const loadPrayers = async (category: PrayerCategoryDto) => {
  prayerRequest?.abort()
  if (selectedCategoryId.value !== category.id) {
    closePrayer()
  }
  selectedCategoryId.value = category.id
  prayersPending.value = true
  errorMessage.value = ''
  prayerRequest = new AbortController()
  const { signal } = prayerRequest
  try {
    const result = await getPrayersByCategory(category.slug, signal)
    if (!signal.aborted) prayers.value = result
  }
  catch (error) {
    if (!signal.aborted) {
      prayers.value = []
      errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить молитвы'
    }
  }
  finally {
    if (!signal.aborted) prayersPending.value = false
  }
}

const loadCatalog = async () => {
  categoriesPending.value = true
  errorMessage.value = ''
  try {
    const requestedPrayerId = typeof route.query.prayer === 'string' ? route.query.prayer : ''
    if (requestedPrayerId) {
      requestedPrayer.value = await getPrayerById(requestedPrayerId)
      return
    }
    categories.value = await getPrayerCategories()
    const first = categories.value.find(category => category.prayersCount > 0) || categories.value[0]
    if (!disposed && first) void loadPrayers(first)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить молитвослов'
  }
  finally {
    categoriesPending.value = false
  }
}

watch([term, selectedTag], closePrayer)
onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown)
  void loadCatalog()
})
onBeforeUnmount(() => {
  disposed = true
  prayerRequest?.abort()
  window.removeEventListener('keydown', handleWindowKeydown)
})

useSeoMeta({
  title: 'Молитвослов — Молитва воина Христова',
  description: 'Православные молитвы по темам и случаям жизни.',
})
</script>

<template>
  <AppShell :title="pageTitle" :breadcrumb="pageBreadcrumb" active="prayerbook">
    <section class="legacy-prayerbook">
      <header v-if="canManagePrayerCatalog" class="legacy-prayerbook-adminbar">
        <p>Вы видите молитвослов так же, как пользователи.</p>
        <AppButton variant="secondary" @click="adminEditorOpen = !adminEditorOpen">{{ adminEditorOpen ? 'Закрыть редактор' : 'Редактировать молитвослов' }}</AppButton>
      </header>
      <section v-if="canManagePrayerCatalog && adminEditorOpen" class="legacy-prayerbook-editor" aria-label="Редактор молитвослова">
        <PrayerCatalogAdmin />
      </section>
      <div v-if="!route.query.prayer" class="section-filters">
        <SectionSearch v-model="search" label="Поиск по всему молитвослову" placeholder="Название или текст молитвы" :maxlength="200" />
        <CatalogTagSearch v-model="selectedTag" section="prayers" filter-only />
      </div>
      <p v-if="errorMessage && !filtering" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <p v-if="error" class="product-message product-message--error" role="alert">
        {{ error }} <AppButton v-if="!hasMore" variant="secondary" @click="refresh">Повторить</AppButton>
      </p>
      <div v-if="term && term.length < 2" class="legacy-empty-row">Введите хотя бы два символа.</div>
      <div v-else-if="filtering ? pending : categoriesPending" class="legacy-loading" role="status">Загрузка…</div>
      <div v-else-if="filtering && !matches.length && !error" class="legacy-empty-row">Молитвы не найдены.</div>
      <article v-else-if="requestedPrayer" class="legacy-prayer-view">
        <CatalogTagLabels :ids="requestedPrayer.tagIds" />
        <div v-if="requestedPrayer.bodyHtml" class="prayer-rich-text" v-html="requestedPrayer.bodyHtml" />
        <p v-else>{{ requestedPrayer.body }}</p>
        <AppButton @click="requestPrayerText(requestedPrayer, requestedPrayer.category)">Запросить молитву</AppButton>
      </article>
      <div v-else-if="!filtering && !categories.length" class="legacy-alert">Категории молитв не найдены</div>
      <div v-else class="legacy-prayer-accordion">
        <small v-if="filtering && matches.length" role="status">Найдено молитв — {{ total }}</small>
        <section v-for="row in sections" :key="row.category.id" class="legacy-prayer-category">
          <h3 v-if="filtering">{{ row.category.name }}</h3>
          <button v-else type="button" :class="{ open: row.expanded }" :aria-expanded="row.expanded" @click="openCategory(row.category.id)">
            <span>{{ row.category.name }}</span><span aria-hidden="true">⌄</span>
          </button>
          <div v-if="row.expanded" class="legacy-prayer-category__body">
            <div v-if="!filtering && prayersPending" class="legacy-loading">Загрузка…</div>
            <p v-else-if="!row.items.length" class="legacy-empty">В этой категории пока нет молитв.</p>
            <article v-for="prayer in row.items" v-else :key="prayer.id" class="legacy-prayer-item">
              <button type="button" :aria-expanded="openPrayerId === prayer.id" :class="{ open: openPrayerId === prayer.id }" @click="togglePrayer(prayer.id)"><span>{{ prayer.name }}</span><span aria-hidden="true">⌄</span></button>
              <div v-if="openPrayerId === prayer.id" class="legacy-prayer-item__body">
                <CatalogTagLabels :ids="prayer.tagIds" />
                <div v-if="prayer.bodyHtml" class="prayer-rich-text" v-html="prayer.bodyHtml" />
                <p v-else>{{ prayer.body }}</p>
                <footer><a class="legacy-btn legacy-btn--secondary" :href="fullPrayerLink(prayer)">Смотреть полностью</a><AppButton @click="requestPrayerText(prayer, row.category)">Запросить молитву</AppButton></footer>
              </div>
            </article>
          </div>
        </section>
        <div v-if="filtering && hasMore" class="section-more">
          <AppButton variant="secondary" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? 'Загрузка…' : 'Показать ещё' }}</AppButton>
        </div>
      </div>
    </section>
  </AppShell>
</template>

<style scoped>
.legacy-prayer-category h3 { margin: 0; padding: 14px 18px 4px; font-size: 15px; color: #405189; }
</style>

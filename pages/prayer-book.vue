<script setup lang="ts">
import { getAllMyCommunities } from '~/shared/api/community'
import { getPrayerById, getPrayerCategories, getPrayersByCategory } from '~/shared/api/prayer-catalog'
import type { CommunityDto, PrayerCatalogItemDto, PrayerCategoryDto } from '~/shared/api/types'

const { accessToken } = useAuth()
const route = useRoute()
const { hasApprovedReligiousAccount, canManagePrayerCatalog } = useProductAccess()
const categories = ref<PrayerCategoryDto[]>([])
const selectedCategoryId = ref('')
const prayers = ref<PrayerCatalogItemDto[]>([])
const managedCommunities = ref<CommunityDto[]>([])
const search = ref('')
const categoriesPending = ref(true)
const prayersPending = ref(false)
const errorMessage = ref('')
const expandedIds = ref(new Set<string>())
const openPrayerId = ref<string | null>(null)
const requestedPrayer = ref<(PrayerCatalogItemDto & { category?: PrayerCategoryDto }) | null>(null)
const adminEditorOpen = ref(false)
const pageTitle = computed(() => requestedPrayer.value?.name || 'Молитвослов')
const pageBreadcrumb = computed(() => requestedPrayer.value ? requestedPrayer.value.name : 'Список молитв')
let prayerRequest = 0

const byParent = computed(() => {
  const map = new Map<string, PrayerCategoryDto[]>()
  for (const category of categories.value) {
    const key = category.parentId || ''
    map.set(key, [...(map.get(key) || []), category])
  }
  for (const items of map.values()) items.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'))
  return map
})

interface TreeRow { category: PrayerCategoryDto, depth: number, hasChildren: boolean }
const allRows = computed<TreeRow[]>(() => {
  const result: TreeRow[] = []
  const visited = new Set<string>()
  const walk = (parentId: string, depth: number) => {
    for (const category of byParent.value.get(parentId) || []) {
      if (visited.has(category.id)) continue
      visited.add(category.id)
      result.push({ category, depth, hasChildren: Boolean(byParent.value.get(category.id)?.length) })
      walk(category.id, depth + 1)
    }
  }
  walk('', 0)
  for (const category of categories.value) {
    if (!visited.has(category.id)) result.push({ category, depth: 0, hasChildren: false })
  }
  return result
})

const visibleRows = computed(() => {
  const hidden = new Set<string>()
  return allRows.value.filter((row) => {
    if (row.category.parentId && hidden.has(row.category.parentId)) hidden.add(row.category.id)
    const visible = !hidden.has(row.category.id)
    if (row.hasChildren && !expandedIds.value.has(row.category.id)) hidden.add(row.category.id)
    return visible
  })
})

const selectedCategory = computed(() => categories.value.find(category => category.id === selectedCategoryId.value) || null)
const visiblePrayers = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('ru')
  if (!query) return prayers.value
  return prayers.value.filter(prayer => `${prayer.name} ${prayer.body}`.toLocaleLowerCase('ru').includes(query))
})
const canCreatePrayer = computed(() => hasApprovedReligiousAccount.value && managedCommunities.value.length > 0)
const createPrayerLink = (prayer: PrayerCatalogItemDto) => {
  if (canCreatePrayer.value && selectedCategory.value) {
    return `/broadcasts?create=1&category=${encodeURIComponent(selectedCategory.value.slug)}&prayer=${encodeURIComponent(prayer.id)}`
  }
  return `/prayer-requests?prayer=${encodeURIComponent(prayer.id)}`
}
const fullPrayerLink = (prayer: PrayerCatalogItemDto) => `/prayer-book?prayer=${encodeURIComponent(prayer.id)}`
const prayerBroadcastsLink = (prayer: PrayerCatalogItemDto, status: 'live' | 'scheduled') => selectedCategory.value
  ? `/broadcasts?prayer=${encodeURIComponent(prayer.id)}&status=${status}&category=${encodeURIComponent(selectedCategory.value.slug)}&prayerName=${encodeURIComponent(prayer.name)}`
  : '/broadcasts'

const toggleCategory = (categoryId: string) => {
  const next = new Set(expandedIds.value)
  if (next.has(categoryId)) next.delete(categoryId)
  else next.add(categoryId)
  expandedIds.value = next
}

const openCategory = async (category: PrayerCategoryDto) => {
  if (selectedCategoryId.value === category.id) {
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
  if (event.key === 'Escape' && openPrayerId.value) closePrayer()
}

const loadPrayers = async (category: PrayerCategoryDto) => {
  const request = ++prayerRequest
  if (selectedCategoryId.value !== category.id) {
    search.value = ''
    closePrayer()
  }
  selectedCategoryId.value = category.id
  prayersPending.value = true
  errorMessage.value = ''
  try {
    const result = await getPrayersByCategory(category.slug)
    if (request === prayerRequest) prayers.value = result
  }
  catch (error) {
    if (request === prayerRequest) {
      prayers.value = []
      errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить молитвы'
    }
  }
  finally {
    if (request === prayerRequest) prayersPending.value = false
  }
}

const loadCatalog = async () => {
  categoriesPending.value = true
  errorMessage.value = ''
  try {
    categories.value = await getPrayerCategories()
    expandedIds.value = new Set()
    const requestedPrayerId = typeof route.query.prayer === 'string' ? route.query.prayer : ''
    if (requestedPrayerId) {
      requestedPrayer.value = await getPrayerById(requestedPrayerId)
      const category = categories.value.find(item => item.id === requestedPrayer.value?.category?.id)
      if (category) {
        await loadPrayers(category)
        openPrayerId.value = requestedPrayerId
      }
    }
    else {
      const first = categories.value.find(category => category.prayersCount > 0) || categories.value[0]
      if (first) await loadPrayers(first)
    }
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить молитвослов'
  }
  finally {
    categoriesPending.value = false
  }
}

const loadManagedCommunities = async () => {
  if (!accessToken.value || !hasApprovedReligiousAccount.value) {
    managedCommunities.value = []
    return
  }
  try {
    const memberships = await getAllMyCommunities(accessToken.value)
    managedCommunities.value = memberships.filter(item => item.membership?.status === 'ACTIVE'
      && (item.membership.role === 'OWNER' || item.membership.canCreatePrayer === true))
  }
  catch {
    managedCommunities.value = []
  }
}

watch([accessToken, hasApprovedReligiousAccount], loadManagedCommunities, { immediate: true })
watch(visiblePrayers, (items) => {
  if (openPrayerId.value && !items.some(prayer => prayer.id === openPrayerId.value)) closePrayer()
})
watch(openPrayerId, (prayerId) => {
  if (import.meta.client) document.documentElement.classList.toggle('prayer-reader-open', Boolean(prayerId))
})
onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown)
  void loadCatalog()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleWindowKeydown)
  document.documentElement.classList.remove('prayer-reader-open')
})

useSeoMeta({
  title: 'Молитвослов — Молитва Воина',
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
      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="categoriesPending" class="legacy-loading">Загрузка…</div>
      <article v-else-if="requestedPrayer" class="legacy-prayer-view">
        <div v-if="requestedPrayer.bodyHtml" class="prayer-rich-text" v-html="requestedPrayer.bodyHtml" />
        <p v-else>{{ requestedPrayer.body }}</p>
        <AppButton :to="createPrayerLink(requestedPrayer)">Запросить молитву</AppButton>
      </article>
      <div v-else-if="!categories.length" class="legacy-alert">Категории молитв не найдены</div>
      <div v-else class="legacy-prayer-accordion">
        <section v-for="row in allRows" :key="row.category.id" class="legacy-prayer-category">
          <button type="button" :class="{ open: selectedCategoryId === row.category.id }" @click="openCategory(row.category)">
            <span>{{ row.category.name }}</span><span>⌄</span>
          </button>
          <div v-if="selectedCategoryId === row.category.id" class="legacy-prayer-category__body">
            <div v-if="prayersPending" class="legacy-loading">Загрузка…</div>
            <p v-else-if="!visiblePrayers.length" class="legacy-empty">В этой категории пока нет молитв.</p>
            <article v-for="prayer in visiblePrayers" v-else :key="prayer.id" class="legacy-prayer-item">
              <button type="button" :class="{ open: openPrayerId === prayer.id }" @click="togglePrayer(prayer.id)"><span>{{ prayer.name }}</span><span>⌄</span></button>
              <div v-if="openPrayerId === prayer.id" class="legacy-prayer-item__body">
                <div v-if="prayer.bodyHtml" class="prayer-rich-text" v-html="prayer.bodyHtml" />
                <p v-else>{{ prayer.body }}</p>
                <footer><a class="legacy-btn legacy-btn--secondary" :href="fullPrayerLink(prayer)">Смотреть полностью</a><AppButton :to="createPrayerLink(prayer)">Запросить молитву</AppButton></footer>
              </div>
            </article>
          </div>
        </section>
      </div>
    </section>
  </AppShell>
</template>

<script setup lang="ts">
import { getAllMyCommunities } from '~/shared/api/community'
import { getPrayerCategories, getPrayersByCategory } from '~/shared/api/prayer-catalog'
import type { CommunityDto, PrayerCatalogItemDto, PrayerCategoryDto } from '~/shared/api/types'

const { accessToken } = useAuth()
const { hasApprovedReligiousAccount } = useProductAccess()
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
const createPrayerLink = (prayerId: string) => selectedCategory.value
  ? `/broadcasts?create=1&category=${encodeURIComponent(selectedCategory.value.slug)}&prayer=${encodeURIComponent(prayerId)}`
  : '/broadcasts'
const prayerBroadcastsLink = (prayer: PrayerCatalogItemDto, status: 'live' | 'scheduled') => selectedCategory.value
  ? `/broadcasts?prayer=${encodeURIComponent(prayer.id)}&status=${status}&category=${encodeURIComponent(selectedCategory.value.slug)}&prayerName=${encodeURIComponent(prayer.name)}`
  : '/broadcasts'

const toggleCategory = (categoryId: string) => {
  const next = new Set(expandedIds.value)
  if (next.has(categoryId)) next.delete(categoryId)
  else next.add(categoryId)
  expandedIds.value = next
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
    expandedIds.value = new Set(categories.value.map(category => category.id))
    const first = categories.value.find(category => category.prayersCount > 0) || categories.value[0]
    if (first) await loadPrayers(first)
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
  <AppShell title="Молитвослов" active="prayerbook">
    <section class="product-page prayerbook-page" aria-labelledby="prayerbook-title">
      <header class="product-page__hero prayerbook-hero">
        <div>
          <p>молитвенное правило</p>
          <h2 id="prayerbook-title">Молитвы на каждый день</h2>
          <span>Выберите раздел и читайте полный текст молитвы. Священнослужители и храмы могут сразу создать по ней трансляцию от лица своего сообщества.</span>
        </div>
      </header>

      <PersonalPrayerLibrary />

      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="categoriesPending" class="product-state"><span class="product-spinner" /> Открываем молитвослов…</div>
      <div v-else-if="!categories.length" class="product-empty-state">
        <span aria-hidden="true">☦</span><p>молитвослов</p><h2>Молитвы скоро появятся</h2><p>Редакция ещё наполняет раздел.</p>
      </div>

      <div v-else class="prayerbook-layout">
        <aside class="prayerbook-tree" aria-label="Разделы молитвослова">
          <header><strong>Разделы</strong><span>{{ categories.length }}</span></header>
          <div class="prayerbook-tree__list">
            <div
              v-for="row in visibleRows"
              :key="row.category.id"
              class="prayerbook-tree-row"
              :class="{ active: selectedCategoryId === row.category.id }"
              :style="{ '--tree-depth': row.depth }"
            >
              <button v-if="row.hasChildren" type="button" class="prayerbook-tree-row__toggle" :aria-label="expandedIds.has(row.category.id) ? 'Свернуть раздел' : 'Развернуть раздел'" @click="toggleCategory(row.category.id)">{{ expandedIds.has(row.category.id) ? '−' : '+' }}</button>
              <span v-else class="prayerbook-tree-row__spacer" />
              <button type="button" class="prayerbook-tree-row__main" @click="loadPrayers(row.category)">
                <strong>{{ row.category.name }}</strong><small>{{ row.category.prayersCount }} молитв</small>
              </button>
            </div>
          </div>
        </aside>

        <section class="prayerbook-content">
          <header v-if="selectedCategory" class="prayerbook-content__header">
            <div><p>раздел молитвослова</p><h3>{{ selectedCategory.name }}</h3><span>{{ selectedCategory.description || 'Собрание православных молитв.' }}</span></div>
            <label class="product-search"><span aria-hidden="true">⌕</span><input v-model="search" type="search" placeholder="Найти в разделе" aria-label="Поиск молитвы в разделе"></label>
          </header>

          <div v-if="prayersPending" class="product-state"><span class="product-spinner" /> Загружаем молитвы…</div>
          <div v-else-if="!visiblePrayers.length" class="prayerbook-empty">
            <span aria-hidden="true">☦</span><strong>{{ search ? 'Ничего не найдено' : 'В этом разделе пока нет молитв' }}</strong>
          </div>
          <div v-else class="prayerbook-list">
            <article
              v-for="prayer in visiblePrayers"
              :key="prayer.id"
              class="prayerbook-prayer"
              :class="{ 'prayerbook-prayer--expanded': openPrayerId === prayer.id }"
            >
              <header class="prayerbook-prayer__header">
                <div><p>молитва</p><h3>{{ prayer.name }}</h3></div>
                <button
                  type="button"
                  class="prayerbook-prayer__toggle"
                  :aria-expanded="openPrayerId === prayer.id"
                  :aria-controls="`prayer-panel-${prayer.id}`"
                  @click="togglePrayer(prayer.id)"
                >
                  <span>{{ openPrayerId === prayer.id ? 'Закрыть' : 'Читать' }}</span>
                  <strong aria-hidden="true">{{ openPrayerId === prayer.id ? '×' : '↓' }}</strong>
                </button>
              </header>
              <Transition name="prayer-expand">
                <section
                  v-if="openPrayerId === prayer.id"
                  :id="`prayer-panel-${prayer.id}`"
                  class="prayerbook-prayer__body"
                  role="region"
                  :aria-label="`Текст молитвы «${prayer.name}»`"
                >
                  <div v-if="prayer.bodyHtml" class="prayerbook-prayer__text prayer-rich-text" v-html="prayer.bodyHtml" />
                  <div v-else class="prayerbook-prayer__text">{{ prayer.body }}</div>
                  <footer v-if="selectedCategory">
                    <AppButton :to="prayerBroadcastsLink(prayer, 'live')">Активные эфиры</AppButton>
                    <AppButton :to="prayerBroadcastsLink(prayer, 'scheduled')" variant="secondary">Запланированные эфиры</AppButton>
                    <AppButton v-if="canCreatePrayer" :to="createPrayerLink(prayer.id)">Создать молитву</AppButton>
                  </footer>
                </section>
              </Transition>
            </article>
          </div>
        </section>
      </div>
    </section>
  </AppShell>
</template>

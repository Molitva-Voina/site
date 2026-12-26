<script setup lang="ts">
import { getBroadcastCommunities } from '~/shared/api/community'
import { getPrayerCategories, getPrayerChoices } from '~/shared/api/prayer-catalog'
import { prayerCategoryOptions } from '~/shared/prayer-categories'
import { searchBroadcasts, setPrayerSessionInterest } from '~/shared/api/prayer'
import type { PrayerSessionDto } from '~/shared/api/types'

const { accessToken, authenticated, bootstrapped } = useAuth()
const { openPrayerRequest: openGeneralRequest, requestPrayerText } = usePrayerRequestDialog()
const { canCreateBroadcasts } = useProductAccess()
const { requireAuth } = useAuthRequired()
const route = useRoute()
const router = useRouter()
const catalogPrayerFilterId = computed(() => typeof route.query.prayer === 'string' ? route.query.prayer : '')
const catalogPrayerFilterName = computed(() => typeof route.query.prayerName === 'string'
  ? route.query.prayerName
  : '')
type BroadcastFilter = 'all' | 'live' | 'scheduled' | 'finished' | 'declined'
type BroadcastFilterOption = {
  value: BroadcastFilter
  label: string
}
const mineOnly = computed(() => route.query.mine === '1')
const filter = computed<BroadcastFilter>(() => {
  const status = typeof route.query.status === 'string' ? route.query.status : ''
  if ('active' in route.query) return 'live'
  if ('future' in route.query) return 'scheduled'
  if ('completed' in route.query) return 'finished'
  if ('declined' in route.query) return 'declined'
  return status === 'live' || status === 'scheduled' || status === 'finished' || status === 'declined' ? status : 'all'
})
const pageTitle = computed(() => {
  if (filter.value === 'live') return mineOnly.value ? 'Мои активные трансляции' : 'Активные трансляции'
  if (filter.value === 'scheduled') return mineOnly.value ? 'Мои запланированные трансляции' : 'Предстоящие трансляции'
  if (filter.value === 'finished') return 'Мои завершенные трансляции'
  if (filter.value === 'declined') return 'Мои отклоненные трансляции'
  return mineOnly.value ? 'Мои трансляции' : 'Трансляции'
})
const pageBreadcrumb = computed(() => mineOnly.value ? 'Список моих трансляций' : 'Список трансляций')
const availableFilters = computed<BroadcastFilterOption[]>(() => mineOnly.value
  ? [
      { value: 'all', label: 'Все' },
      { value: 'live', label: 'Активные' },
      { value: 'scheduled', label: 'Запланированные' },
      { value: 'finished', label: 'Завершенные' },
      { value: 'declined', label: 'Отклоненные' },
    ]
  : [
      { value: 'all', label: 'Все' },
      { value: 'live', label: 'Активные' },
      { value: 'scheduled', label: 'Предстоящие' },
    ])
const nowMs = ref(Date.now())
const interestPendingIds = ref(new Set<string>())
let countdownTimer: ReturnType<typeof setInterval> | undefined

const categories = useAsyncData('broadcast-categories', getPrayerCategories, { server: false, default: () => [] })
const prayers = useAsyncData('broadcast-prayers', (_, { signal }) => getPrayerChoices(signal), {
  server: false, default: () => [],
})
const communities = useAsyncData('broadcast-communities', (_, { signal }) => getBroadcastCommunities(accessToken.value, signal), {
  server: false, default: () => [], watch: [accessToken],
})
const communityId = computed(() => typeof route.query.community === 'string' ? route.query.community : '')
const categoryId = computed(() => {
  if (typeof route.query.categoryId === 'string') return route.query.categoryId
  // Existing links from the prayer book contain a category slug.
  return categories.data.value.find(item => item.slug === route.query.category)?.id ?? ''
})
const categoryNames = computed(() => new Map(categories.data.value.map(item => [item.id, item.name])))
const categoryOptions = computed(() => {
  const ids = new Map(categories.data.value.map(item => [item.slug, item.id]))
  return [
    { value: '', label: 'Все разделы' },
    ...prayerCategoryOptions(categories.data.value).map(item => ({ value: ids.get(item.value)!, label: item.label })),
  ]
})
const prayerOptions = computed(() => [
  { value: '', label: 'Все молитвы' },
  ...prayers.data.value.filter(item => !categoryId.value || item.categoryId === categoryId.value)
    .map(item => ({
      value: item.id, label: item.name, description: categoryId.value ? undefined : categoryNames.value.get(item.categoryId),
    })),
])
const communityOptions = computed(() => [
  { value: '', label: 'Все сообщества' },
  ...communities.data.value.map(item => ({ value: item.id, label: item.name })),
])
const { tags, pending: tagsPending, failed: tagsFailed, reload: reloadTags } = useCatalogTags()
const tagId = computed(() => typeof route.query.tag === 'string' && /^[1-9]\d{0,9}$/.test(route.query.tag) ? Number(route.query.tag) : 0)
const tagOptions = computed(() => [
  { value: 0, label: 'Все теги' },
  ...tags.value.map(tag => ({ value: tag.id, label: tag.name })),
])
const sources = [categories, prayers, communities]
const choicesFailed = computed(() => sources.some(source => source.error.value))
const retryChoices = () => sources.forEach(source => { if (source.error.value) void source.refresh() })

const { search, term, items: visibleSessions, pending, loadingMore, hasMore, error, loadMore, refresh } =
  useSectionSearch<PrayerSessionDto>(({ q, cursor, signal }) => {
    const status = filter.value
    return searchBroadcasts(mineOnly.value, {
      ...(tagId.value ? { tagId: tagId.value } : {}),
      ...(q ? { q } : {}),
      ...(cursor ? { cursor } : {}),
      ...(categoryId.value ? { categoryId: categoryId.value } : {}),
      ...(catalogPrayerFilterId.value ? { prayerTextId: catalogPrayerFilterId.value } : {}),
      ...(communityId.value ? { communityId: communityId.value } : {}),
      ...(status === 'declined' ? { approvalStatus: 'rejected' } : status === 'all' ? {} : { status }),
    }, accessToken.value, signal)
  }, {
    filters: [accessToken, mineOnly, filter, categoryId, catalogPrayerFilterId, communityId, tagId],
    enabled: computed(() => !mineOnly.value || Boolean(accessToken.value)),
  })

const showRequestInResults = computed(() => !mineOnly.value && !pending.value && !error.value
  && !visibleSessions.value.length && ['all', 'scheduled'].includes(filter.value))
const openPrayerRequest = () => {
  const prayer = prayers.data.value.find(item => item.id === catalogPrayerFilterId.value)
  if (!prayer) return openGeneralRequest()
  const category = categories.data.value.find(item => item.id === prayer.categoryId)
  requestPrayerText(prayer, category)
}

const updateFilters = (changes: Record<string, string | undefined>) =>
  router.replace({ query: { ...route.query, ...changes } })

const changeCategory = (id: string) => {
  const selectedPrayer = prayers.data.value.find(item => item.id === catalogPrayerFilterId.value)
  return updateFilters({
    categoryId: id || undefined,
    category: undefined,
    ...(id && selectedPrayer?.categoryId !== id ? { prayer: undefined, prayerName: undefined } : {}),
  })
}

const resetFilters = () => {
  search.value = ''
  return updateFilters({ tag: undefined, prayer: undefined, prayerName: undefined, category: undefined, categoryId: undefined, community: undefined })
}

const setFilter = async (status: BroadcastFilter) => {
  const query = { ...route.query }
  delete query.status
  delete query.active
  delete query.future
  delete query.completed
  delete query.declined
  if (status === 'live') query.active = '1'
  if (status === 'scheduled') query.future = '1'
  if (status === 'finished') query.completed = '1'
  if (status === 'declined') query.declined = '1'
  await router.replace({ query })
}

onMounted(() => {
  countdownTimer = setInterval(() => { nowMs.value = Date.now() }, 1000)
})

onBeforeUnmount(() => {
  if (countdownTimer) clearInterval(countdownTimer)
})

const dateLabel = (session: PrayerSessionDto) => {
  if (session.status === 'draft') return 'Черновик — укажите дату и время'
  const value = session.status === 'live' ? session.startedAt : session.plannedAt
  if (!value) return session.status === 'live' ? 'В эфире сейчас' : 'Время уточняется'
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(new Date(value))
}

const statusLabel = (session: PrayerSessionDto) => {
  if (session.status === 'live') return 'В эфире'
  if (session.status === 'draft') return 'Черновик'
  return 'Запланировано'
}

const approvalLabel = (session: PrayerSessionDto) => {
  if (session.approval?.status === 'pending') return 'На модерации'
  if (session.approval?.status === 'rejected') return 'Отклонена'
  if (session.approval?.status === 'approved') return 'Благословлена'
  if (session.approval?.status === 'waived') return 'Модерация не требуется'
  return 'Статус не указан'
}

const countdownLabel = (session: PrayerSessionDto) => {
  if (!session.plannedAt) return 'Время уточняется'
  const distance = Math.max(0, new Date(session.plannedAt).getTime() - nowMs.value)
  const totalSeconds = Math.floor(distance / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return `${days} дн. ${String(hours).padStart(2, '0')}ч:${String(minutes).padStart(2, '0')}м:${String(seconds).padStart(2, '0')}с`
}

const updateSessionInterest = (id: string, interested: boolean, interestCount: number) => {
  const update = (items: PrayerSessionDto[]) => items.map(session => session.id === id
    ? { ...session, interested, interestCount }
    : session)
  visibleSessions.value = update(visibleSessions.value)
}

const toggleInterest = async (session: PrayerSessionDto) => {
  if (!accessToken.value) {
    requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы отметить участие в трансляции.', action: 'session-interest' })
    return
  }
  if (interestPendingIds.value.has(session.id)) return
  interestPendingIds.value = new Set(interestPendingIds.value).add(session.id)
  try {
    const result = await setPrayerSessionInterest(accessToken.value, session.id, !session.interested)
    updateSessionInterest(session.id, result.interested, result.interestCount)
  }
  finally {
    const next = new Set(interestPendingIds.value)
    next.delete(session.id)
    interestPendingIds.value = next
  }
}

useSeoMeta({ title: 'Трансляции — Молитва воина Христова' })
</script>

<template>
  <AppShell :title="pageTitle" :breadcrumb="pageBreadcrumb" :active="mineOnly ? 'my-broadcasts' : 'broadcasts'">
    <section class="product-page" aria-labelledby="broadcasts-title">
      <nav class="broadcast-mobile-filters" aria-label="Разделы трансляций">
        <button
          v-for="option in availableFilters"
          :key="option.value"
          type="button"
          :class="{ active: filter === option.value }"
          :aria-current="filter === option.value ? 'page' : undefined"
          @click="setFilter(option.value)"
        >
          {{ option.label }}
        </button>
      </nav>

      <div v-if="!mineOnly || authenticated" class="broadcast-tools">
        <div class="broadcast-tools__top">
          <SectionSearch v-model="search" label="Поиск трансляций" placeholder="Название, описание или молитва" />
          <AppButton v-if="canCreateBroadcasts && !showRequestInResults" @click="openPrayerRequest">Запрос на молитву</AppButton>
        </div>
        <div class="broadcast-tools__filters">
          <AppSelect
            label="Раздел молитвослова"
            :model-value="categoryId"
            :options="categoryOptions"
            :disabled="categories.pending.value"
            placeholder="Раздел недоступен"
            search-placeholder="Найти раздел"
            @change="changeCategory"
          />
          <AppSelect
            label="Молитва"
            :model-value="catalogPrayerFilterId"
            :options="prayerOptions"
            :disabled="prayers.pending.value"
            :placeholder="catalogPrayerFilterName || 'Молитва недоступна'"
            search-placeholder="Найти молитву"
            @change="updateFilters({ prayer: $event || undefined, prayerName: undefined })"
          />
          <AppSelect
            label="Сообщество"
            :model-value="communityId"
            :options="communityOptions"
            :disabled="communities.pending.value"
            placeholder="Сообщество недоступно"
            search-placeholder="Найти сообщество"
            @change="updateFilters({ community: $event || undefined })"
          />
          <AppSelect
            label="Тег"
            :model-value="tagId"
            :options="tagOptions"
            :disabled="tagsPending"
            search-placeholder="Найти тег"
            @change="updateFilters({ tag: $event ? String($event) : undefined })"
          />
          <button
            class="broadcast-tools__reset"
            type="button"
            :disabled="!term && !categoryId && !catalogPrayerFilterId && !communityId && !tagId"
            @click="resetFilters"
          >Сбросить</button>
        </div>
        <p v-if="tagsFailed" role="alert">Не удалось загрузить теги. <AppButton variant="secondary" @click="reloadTags">Повторить</AppButton></p>
        <p v-if="choicesFailed" class="product-message product-message--error" role="alert">
          Часть фильтров недоступна. <AppButton variant="secondary" @click="retryChoices">Повторить</AppButton>
        </p>
      </div>

      <AuthRequiredState
        v-if="mineOnly && bootstrapped && !authenticated"
        title="Войдите, чтобы увидеть свои трансляции"
        description="После входа здесь появятся созданные вами, запланированные и завершённые трансляции."
        action="my-sessions"
      />
      <div v-else-if="pending || (mineOnly && !bootstrapped)" class="product-state" aria-live="polite"><span class="product-spinner" /> Загружаем эфиры…</div>
      <div v-else-if="error && !visibleSessions.length" class="product-state product-state--error">
        <strong>Не удалось загрузить эфиры</strong>
        <span>{{ error }}</span>
        <AppButton variant="secondary" @click="refresh">Повторить</AppButton>
      </div>
      <div v-else-if="!visibleSessions.length" class="legacy-empty-row broadcast-empty">
        <span role="status">Трансляции не найдены.</span>
        <AppButton v-if="!mineOnly && filter === 'live'" variant="secondary" @click="setFilter('scheduled')">Посмотреть предстоящие</AppButton>
        <AppButton v-else-if="showRequestInResults && (!authenticated || canCreateBroadcasts)" @click="openPrayerRequest">Запросить молитву</AppButton>
      </div>

      <div v-else class="legacy-translation-grid">
        <article v-for="session in visibleSessions" :key="session.id" class="legacy-translation-card">
          <div class="legacy-translation-card__visual">
            <img v-if="session.coverUrl" :src="session.coverUrl" alt="" loading="lazy">
            <span v-else class="legacy-translation-card__placeholder">☦</span>
            <small :class="`legacy-translation-status legacy-translation-status--${session.approval?.status || 'unknown'}`">{{ approvalLabel(session) }}</small>
          </div>
          <div class="legacy-translation-card__body">
            <h2>{{ session.name }}</h2>
            <CatalogTagLabels :ids="session.tagIds" />
            <div v-if="session.prayer?.name && session.prayer.name !== session.name" class="broadcast-prayer">{{ session.prayer.name }}</div>
            <p v-if="session.description">{{ session.description }}</p>
            <div class="legacy-translation-card__actions">
              <span v-if="session.approval?.status === 'pending'" class="legacy-btn legacy-btn--muted">Ожидает благословления</span>
              <span v-else-if="session.approval?.status === 'rejected'" class="legacy-btn legacy-btn--muted">Заблокирована</span>
              <NuxtLink v-else-if="session.status === 'live'" class="legacy-btn legacy-btn--primary" :to="`/translations?id=${session.id}`">Войти</NuxtLink>
              <NuxtLink v-else-if="session.status === 'scheduled'" class="legacy-btn legacy-btn--secondary" :to="`/sessions/${session.id}`">{{ countdownLabel(session) }}</NuxtLink>
              <span v-else class="legacy-btn legacy-btn--muted">Завершена</span>
            </div>
            <div v-if="session.status === 'live'" class="legacy-translation-card__participants">♙ {{ session.guestOnlineCount || 0 }}</div>
            <button v-else-if="session.status === 'scheduled' && session.approval?.status !== 'rejected'" class="legacy-interest-button" type="button" :disabled="interestPendingIds.has(session.id)" :aria-pressed="session.interested === true" @click="toggleInterest(session)">{{ session.interested ? 'Не ждать' : 'Буду участвовать' }}　🙏 {{ session.interestCount || 0 }}</button>
            <time>◷ Дата: {{ dateLabel(session) }}</time>
          </div>
        </article>
      </div>
      <div v-if="hasMore" class="section-more">
        <span v-if="error" role="alert">{{ error }}</span>
        <AppButton variant="secondary" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? 'Загрузка…' : 'Показать ещё' }}</AppButton>
      </div>
    </section>
  </AppShell>
</template>

<style scoped>
.broadcast-prayer { margin-bottom: 8px; overflow-wrap: anywhere; color: #405189; font-size: 13px; }
.broadcast-empty { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.broadcast-tools { display: grid; gap: 14px; min-width: 0; }
.broadcast-tools__top { display: flex; align-items: center; gap: 12px; }
.broadcast-tools__top .section-search { flex: 1; }
.broadcast-tools__filters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)) auto; align-items: end; gap: 12px; }
.broadcast-tools__reset { min-height: 40px; padding: 0 8px; border: 0; color: #405189; background: transparent; font-size: 13px; font-weight: 600; cursor: pointer; }
.broadcast-tools__reset:disabled { color: #878a99; cursor: default; }
.broadcast-mobile-filters { display: flex; flex-wrap: wrap; gap: 4px; }
.broadcast-mobile-filters button { min-height: 40px; padding: 8px 14px; border: 0; border-radius: 4px; background: transparent; color: #495057; font: 500 13px/1.4 Inter, system-ui, sans-serif; cursor: pointer; }
.broadcast-mobile-filters button.active { background: #405189; color: #fff; }
@media (max-width: 700px) {
  .broadcast-mobile-filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .broadcast-mobile-filters button:first-child { grid-column: 1 / -1; }
  .broadcast-tools__top { flex-direction: column-reverse; align-items: stretch; }
  .broadcast-tools__filters { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .broadcast-tools__filters .catalog-select:first-child { grid-column: 1 / -1; }
  .broadcast-tools__reset { grid-column: 1 / -1; justify-self: end; }
}
</style>

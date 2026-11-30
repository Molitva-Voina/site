<script setup lang="ts">
import { getMyPrayerSessions, getPrayerSessions, setPrayerSessionInterest } from '~/shared/api/prayer'
import type { PrayerSessionDto } from '~/shared/api/types'

const { accessToken, authenticated, bootstrapped } = useAuth()
const { openPrayerRequest } = usePrayerRequestDialog()
const { requireAuth } = useAuthRequired()
const route = useRoute()
const router = useRouter()
const catalogPrayerFilterId = computed(() => typeof route.query.prayer === 'string' ? route.query.prayer : '')
const catalogPrayerFilterName = computed(() => typeof route.query.prayerName === 'string'
  ? route.query.prayerName
  : '')
type BroadcastFilter = 'all' | 'live' | 'scheduled' | 'finished' | 'declined'
type BroadcastFilterOption = {
  value: Exclude<BroadcastFilter, 'all'>
  label: string
}
const mineOnly = computed(() => route.query.mine === '1')
const routeBroadcastFilter = computed<BroadcastFilter>(() => {
  const status = typeof route.query.status === 'string' ? route.query.status : ''
  if ('active' in route.query) return 'live'
  if ('future' in route.query) return 'scheduled'
  if ('completed' in route.query) return 'finished'
  if ('declined' in route.query) return 'declined'
  return status === 'live' || status === 'scheduled' || status === 'finished' || status === 'declined' ? status : 'all'
})
const apiStatusFilter = computed<'live' | 'scheduled' | 'live,scheduled'>(() => {
  const status = routeBroadcastFilter.value
  return status === 'live' || status === 'scheduled' ? status : 'live,scheduled'
})
const pageTitle = computed(() => {
  if (filter.value === 'live') return mineOnly.value ? 'Мои активные трансляции' : 'Активные трансляции'
  if (filter.value === 'scheduled') return mineOnly.value ? 'Мои запланированные трансляции' : 'Предстоящие трансляции'
  if (filter.value === 'finished') return 'Мои завершенные трансляции'
  if (filter.value === 'declined') return 'Мои отклоненные трансляции'
  return mineOnly.value ? 'Мои трансляции' : 'Трансляции'
})
const pageBreadcrumb = computed(() => `Список ${pageTitle.value.toLocaleLowerCase('ru')}`)
const catalogStatusLabel = computed(() => routeBroadcastFilter.value === 'live'
  ? 'Активные эфиры'
  : routeBroadcastFilter.value === 'scheduled' ? 'Запланированные эфиры' : 'Все эфиры')
const filter = ref<BroadcastFilter>(routeBroadcastFilter.value)
const availableFilters = computed<BroadcastFilterOption[]>(() => mineOnly.value
  ? [
      { value: 'live', label: 'Активные' },
      { value: 'scheduled', label: 'Запланированные' },
      { value: 'finished', label: 'Завершенные' },
      { value: 'declined', label: 'Отклоненные' },
    ]
  : [
      { value: 'live', label: 'Активные' },
      { value: 'scheduled', label: 'Предстоящие' },
    ])
const search = ref('')
const managedSessions = ref<PrayerSessionDto[]>([])
const nowMs = ref(Date.now())
const interestPendingIds = ref(new Set<string>())
let countdownTimer: ReturnType<typeof setInterval> | undefined

const sessions = await useAsyncData(
  () => `broadcasts-catalog-${catalogPrayerFilterId.value || 'all'}-${apiStatusFilter.value}`,
  () => getPrayerSessions({
    limit: 50,
    status: apiStatusFilter.value,
    ...(catalogPrayerFilterId.value ? { prayerTextId: catalogPrayerFilterId.value } : {}),
  }, accessToken.value), {
    server: false,
    default: () => [],
    watch: [catalogPrayerFilterId, apiStatusFilter, accessToken],
  },
)

watch(routeBroadcastFilter, (status) => {
  filter.value = status
})

const loadManagedSessions = async () => {
  if (!accessToken.value) {
    managedSessions.value = []
    return
  }
  try {
    managedSessions.value = await getMyPrayerSessions(accessToken.value)
  }
  catch {
    managedSessions.value = []
  }
}

watch(accessToken, loadManagedSessions, { immediate: true })

const visibleSessions = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('ru')
  const source = mineOnly.value ? managedSessions.value : sessions.data.value
  const merged = new Map(source.map(session => [session.id, session]))
  return [...merged.values()].filter((session) => {
    if (catalogPrayerFilterId.value && session.prayerTextId !== catalogPrayerFilterId.value) return false
    if (filter.value === 'declined' && session.approval?.status !== 'rejected') return false
    if (filter.value !== 'all' && filter.value !== 'declined' && session.status !== filter.value) return false
    return !query || `${session.name} ${session.description || ''}`.toLocaleLowerCase('ru').includes(query)
  })
})

const clearPrayerFilter = async () => {
  const query = { ...route.query }
  delete query.prayer
  delete query.prayerName
  delete query.category
  delete query.status
  delete query.active
  delete query.future
  delete query.completed
  delete query.declined
  await router.replace({ query })
}

const setFilter = async (status: BroadcastFilter) => {
  filter.value = status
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
  sessions.data.value = update(sessions.data.value)
  managedSessions.value = update(managedSessions.value)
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

useSeoMeta({ title: 'Трансляции — Молитва Воина' })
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

      <div v-if="authenticated" class="product-page__actions">
        <AppButton @click="openPrayerRequest">Запрос на молитву</AppButton>
      </div>

      <div v-if="catalogPrayerFilterId" class="broadcast-prayer-filter" role="status">
        <div>
          <span>Фильтр молитвослова</span>
          <strong>{{ catalogStatusLabel }} по молитве{{ catalogPrayerFilterName ? ` «${catalogPrayerFilterName}»` : '' }}</strong>
        </div>
        <button type="button" @click="clearPrayerFilter">Показать все эфиры</button>
      </div>

      <AuthRequiredState
        v-if="mineOnly && bootstrapped && !authenticated"
        title="Войдите, чтобы увидеть свои трансляции"
        description="После входа здесь появятся созданные вами, запланированные и завершённые трансляции."
        action="my-sessions"
      />
      <div v-else-if="sessions.pending.value" class="product-state" aria-live="polite"><span class="product-spinner" /> Загружаем эфиры…</div>
      <div v-else-if="sessions.error.value" class="product-state product-state--error">
        <strong>Не удалось загрузить эфиры</strong>
        <span>{{ sessions.error.value.message }}</span>
        <AppButton variant="secondary" @click="sessions.refresh">Повторить</AppButton>
      </div>
      <div v-else-if="!visibleSessions.length" class="legacy-empty-row">Трансляции не найдены.</div>

      <div v-else class="legacy-translation-grid">
        <article v-for="session in visibleSessions" :key="session.id" class="legacy-translation-card">
          <div class="legacy-translation-card__visual">
            <img v-if="session.coverUrl" :src="session.coverUrl" alt="" loading="lazy">
            <span v-else class="legacy-translation-card__placeholder">☦</span>
            <small :class="`legacy-translation-status legacy-translation-status--${session.approval?.status || 'unknown'}`">{{ approvalLabel(session) }}</small>
          </div>
          <div class="legacy-translation-card__body">
            <h2>{{ session.name }}</h2>
            <p>{{ session.description }}</p>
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
    </section>

  </AppShell>
</template>

<style scoped>
.broadcast-mobile-filters {
  display: none;
}

@media (max-width: 700px) {
  .broadcast-mobile-filters {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 4px;
    border: 1px solid #e2e6ef;
    border-radius: 12px;
    background: #fff;
  }

  .broadcast-mobile-filters button {
    min-width: 0;
    min-height: 44px;
    padding: 8px 10px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: #74788d;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
  }

  .broadcast-mobile-filters button.active {
    background: #405189;
    color: #fff;
  }
}
</style>

<script setup lang="ts">
import { getMyCommunities } from '~/shared/api/community'
import { createPrayerSession, getMyPrayerSessions, getPrayerReviewers, getPrayerSessions } from '~/shared/api/prayer'
import { getPrayerCategories, getPrayersByCategory } from '~/shared/api/prayer-catalog'
import type { CommunityDto, PrayerCatalogItemDto, PrayerSessionDto } from '~/shared/api/types'
import type { PrayerCategoryDto } from '~/shared/api/types'
import { uploadPrayerCover } from '~/shared/api/media'

const { accessToken, authenticated, bootstrapped, user } = useAuth()
const route = useRoute()
const router = useRouter()
const catalogPrayerFilterId = computed(() => route.query.create === '1'
  ? ''
  : typeof route.query.prayer === 'string' ? route.query.prayer : '')
const catalogPrayerFilterName = computed(() => typeof route.query.prayerName === 'string'
  ? route.query.prayerName
  : '')
type BroadcastFilter = 'all' | 'live' | 'scheduled' | 'finished' | 'declined'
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
const search = ref('')
const ownedCommunities = ref<CommunityDto[]>([])
const managedSessions = ref<PrayerSessionDto[]>([])
const ownersPending = ref(false)
const ownersError = ref('')
const createDialog = ref<HTMLDialogElement | null>(null)
const createPending = ref(false)
const createError = ref('')
const createdSession = ref<PrayerSessionDto | null>(null)
const createNotice = ref('')
const createCover = ref<File | null>(null)
const createCoverPreview = ref('')
const createMode = ref<'now' | 'schedule'>('now')
const prayerContentMode = ref<'catalog' | 'custom' | 'none'>('catalog')
const catalogPrayers = ref<PrayerCatalogItemDto[]>([])
const catalogPrayersPending = ref(false)
const catalogPrayersError = ref('')
const requestedPrayerTextId = ref('')
const deepLinkHandled = ref(false)
const createForm = reactive({
  communityId: '',
  legacyType: '1' as '1' | '2' | '3' | '4',
  assignedToUserId: '',
  name: '',
  description: '',
  plannedAt: '',
  plannedEndAt: '',
  prayerCategorySlug: '',
  prayerTextId: '',
  customPrayerText: '',
})
const legacyTypeOptions = [
  { value: '1', label: 'Открытая общая молитва' },
  { value: '2', label: 'Закрытая молитва по приглашению' },
  { value: '3', label: 'Семейная молитва по приглашению' },
  { value: '4', label: 'SOS — срочная открытая молитва' },
] as const
const legacyTypeConfig = computed(() => ({
  visibility: createForm.legacyType === '1' || createForm.legacyType === '4' ? 'public' : 'invite_only',
  format: createForm.legacyType === '3' ? 'family' : 'regular',
  urgency: createForm.legacyType === '4' ? 'sos' : 'normal',
} as const))
const reviewers = await useAsyncData('prayer-reviewers', () => accessToken.value
  ? getPrayerReviewers(accessToken.value)
  : Promise.resolve([]), { server: false, default: () => [], watch: [accessToken] })

watch(() => createForm.legacyType, (type, previous) => {
  if (type === '4') prayerContentMode.value = 'none'
  else if (previous === '4' && prayerContentMode.value === 'none') prayerContentMode.value = 'catalog'
})

const toDateTimeLocal = (value: Date) => {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

const ensureScheduleTime = () => {
  if (createForm.plannedAt && createForm.plannedEndAt) return
  const start = new Date(Date.now() + 30 * 60 * 1000)
  start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0)
  const end = new Date(start.getTime() + 60 * 60 * 1000)
  createForm.plannedAt = toDateTimeLocal(start)
  createForm.plannedEndAt = toDateTimeLocal(end)
}

const setCreateMode = (mode: 'now' | 'schedule') => {
  createMode.value = mode
  if (mode === 'schedule') ensureScheduleTime()
}

const scheduleTimeValid = computed(() => {
  if (createMode.value !== 'schedule') return true
  if (!createForm.plannedAt || !createForm.plannedEndAt) return false
  const start = new Date(createForm.plannedAt).getTime()
  const end = new Date(createForm.plannedEndAt).getTime()
  return Number.isFinite(start) && Number.isFinite(end) && end > start
})

const sessions = await useAsyncData(
  () => `broadcasts-catalog-${catalogPrayerFilterId.value || 'all'}-${apiStatusFilter.value}`,
  () => getPrayerSessions({
    limit: 50,
    status: apiStatusFilter.value,
    ...(catalogPrayerFilterId.value ? { prayerTextId: catalogPrayerFilterId.value } : {}),
  }), {
    server: false,
    default: () => [],
    watch: [catalogPrayerFilterId, apiStatusFilter],
  },
)

watch(routeBroadcastFilter, (status) => {
  filter.value = status
})

const prayerCategories = await useAsyncData('prayer-catalog-categories', getPrayerCategories, {
  server: false,
  default: () => [],
})

const prayerCategoryOptions = computed(() => {
  const result: Array<{ category: PrayerCategoryDto, depth: number }> = []
  const children = new Map<string, PrayerCategoryDto[]>()
  for (const category of prayerCategories.data.value) {
    const key = category.parentId || ''
    children.set(key, [...(children.get(key) || []), category])
  }
  const walk = (parentId: string, depth: number, visited: Set<string>) => {
    for (const category of children.get(parentId) || []) {
      if (visited.has(category.id)) continue
      const branch = new Set(visited).add(category.id)
      result.push({ category, depth })
      walk(category.id, depth + 1, branch)
    }
  }
  walk('', 0, new Set())
  for (const category of prayerCategories.data.value) {
    if (!result.some(item => item.category.id === category.id)) result.push({ category, depth: 0 })
  }
  return result
})

const categoryOptionLabel = (category: PrayerCategoryDto, depth: number) =>
  `${depth ? `${'— '.repeat(depth)}` : ''}${category.name}${category.prayersCount ? ` · ${category.prayersCount}` : ''}`

let categoryRequest = 0
const loadCategoryPrayers = async (slug: string) => {
  const request = ++categoryRequest
  createForm.prayerTextId = ''
  catalogPrayers.value = []
  catalogPrayersError.value = ''
  if (!slug) return
  catalogPrayersPending.value = true
  try {
    const prayers = await getPrayersByCategory(slug)
    if (request === categoryRequest) {
      catalogPrayers.value = prayers
      if (requestedPrayerTextId.value && prayers.some(prayer => prayer.id === requestedPrayerTextId.value)) {
        createForm.prayerTextId = requestedPrayerTextId.value
        requestedPrayerTextId.value = ''
      }
    }
  }
  catch (error) {
    if (request === categoryRequest) {
      catalogPrayersError.value = error instanceof Error ? error.message : 'Не удалось загрузить молитвы'
    }
  }
  finally {
    if (request === categoryRequest) catalogPrayersPending.value = false
  }
}

watch(prayerCategoryOptions, (categories) => {
  if (!createForm.prayerCategorySlug && categories[0]) createForm.prayerCategorySlug = categories[0].category.slug
}, { immediate: true })

watch(() => createForm.prayerCategorySlug, slug => { void loadCategoryPrayers(slug) }, { immediate: true })

const selectedPrayer = computed(() => catalogPrayers.value.find(item => item.id === createForm.prayerTextId) ?? null)

watch(selectedPrayer, (prayer) => {
  if (prayer && !createForm.name.trim()) createForm.name = prayer.name
})

const setPrayerContentMode = (mode: 'catalog' | 'custom' | 'none') => {
  prayerContentMode.value = mode
  if (mode !== 'catalog') createForm.prayerTextId = ''
  if (mode !== 'custom') createForm.customPrayerText = ''
}

const prayerContentValid = computed(() => {
  if (createForm.legacyType === '4') return prayerContentMode.value === 'none'
  if (prayerContentMode.value === 'catalog') return Boolean(createForm.prayerTextId)
  if (prayerContentMode.value === 'custom') return Boolean(createForm.customPrayerText.trim())
  return true
})
const createNameValid = computed(() => createForm.legacyType === '4' || Boolean(createForm.name.trim()))

const loadOwnedCommunities = async () => {
  if (!accessToken.value) {
    ownedCommunities.value = []
    return
  }
  ownersPending.value = true
  ownersError.value = ''
  try {
    const [memberships, mine] = await Promise.all([
      getMyCommunities(accessToken.value),
      getMyPrayerSessions(accessToken.value),
    ])
    const eligible = memberships.filter(item => item.membership?.status === 'ACTIVE'
      && (item.membership.role === 'OWNER' || item.membership.canCreatePrayer === true))
    ownedCommunities.value = user.value?.accountKind === 'CHURCH'
      ? [...eligible].sort((left, right) => Number(right.isChurchCommunity) - Number(left.isChurchCommunity))
      : eligible
    managedSessions.value = mine
    if (createForm.communityId && !ownedCommunities.value.some(item => item.id === createForm.communityId)) {
      createForm.communityId = ''
    }
  }
  catch (error) {
    ownedCommunities.value = []
    managedSessions.value = []
    ownersError.value = error instanceof Error ? error.message : 'Не удалось загрузить доступные сообщества'
  }
  finally {
    ownersPending.value = false
  }
}

watch([accessToken, () => user.value?.accountKind], loadOwnedCommunities, { immediate: true })

watch([ownedCommunities, ownersPending, bootstrapped], async () => {
  if (deepLinkHandled.value || !bootstrapped.value || ownersPending.value || route.query.create !== '1') return
  const requestedCommunityId = typeof route.query.community === 'string' ? route.query.community : ''
  const requestedCategorySlug = typeof route.query.category === 'string' ? route.query.category : ''
  const requestedPrayerId = typeof route.query.prayer === 'string' ? route.query.prayer : ''
  const community = ownedCommunities.value.find(item => item.id === requestedCommunityId)
  deepLinkHandled.value = true
  createForm.communityId = community?.id || ''
  if (requestedCategorySlug && requestedPrayerId) {
    prayerContentMode.value = 'catalog'
    requestedPrayerTextId.value = requestedPrayerId
    createForm.prayerCategorySlug = requestedCategorySlug
    await nextTick()
    await loadCategoryPrayers(requestedCategorySlug)
  }
  setCreateMode(route.query.mode === 'schedule' ? 'schedule' : 'now')
  await nextTick()
  openCreate()
  const query = { ...route.query }
  delete query.create
  delete query.mode
  delete query.community
  delete query.category
  delete query.prayer
  void router.replace({ query })
}, { immediate: true })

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
  delete query.active
  delete query.future
  delete query.completed
  delete query.declined
  if (status === 'all') delete query.status
  else query.status = status
  await router.replace({ query })
}

const openCreate = () => {
  createError.value = ''
  if (createMode.value === 'schedule') ensureScheduleTime()
  createDialog.value?.showModal()
}
const closeCreate = () => createDialog.value?.close()

const clearCreateCover = () => {
  if (createCoverPreview.value) URL.revokeObjectURL(createCoverPreview.value)
  createCover.value = null
  createCoverPreview.value = ''
}

const setCreateCover = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  clearCreateCover()
  createCover.value = file
  createCoverPreview.value = URL.createObjectURL(file)
  input.value = ''
}

const clientRequestKey = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const chunk = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0')
  return `${chunk()}${chunk()}-${chunk()}-4${chunk().slice(1)}-a${chunk().slice(1)}-${chunk()}${chunk()}${chunk()}`
}

const submitCreate = async () => {
  if (!accessToken.value || (createForm.communityId
    && !ownedCommunities.value.some(item => item.id === createForm.communityId))) return
  if (!scheduleTimeValid.value) {
    createError.value = 'Время окончания должно быть позже времени начала.'
    return
  }
  if (!prayerContentValid.value) {
    createError.value = prayerContentMode.value === 'custom'
      ? 'Введите текст своей молитвы.'
      : 'Выберите молитву из молитвослова или переключитесь на вариант без текста.'
    return
  }
  createPending.value = true
  createError.value = ''
  createNotice.value = ''
  try {
    let created = await createPrayerSession(accessToken.value, {
      ...(createForm.communityId ? { communityId: createForm.communityId } : {}),
      name: createForm.legacyType === '4' ? 'SOS — срочная молитва' : createForm.name.trim(),
      description: createForm.description.trim() || undefined,
      visibility: legacyTypeConfig.value.visibility,
      format: legacyTypeConfig.value.format,
      urgency: legacyTypeConfig.value.urgency,
      ...(createForm.assignedToUserId ? { assignedToUserId: createForm.assignedToUserId } : {}),
      startImmediately: createMode.value === 'now',
      ...(createMode.value === 'schedule'
        ? {
            plannedAt: new Date(createForm.plannedAt).toISOString(),
            plannedEndAt: new Date(createForm.plannedEndAt).toISOString(),
          }
        : {}),
      ...(prayerContentMode.value === 'catalog'
        ? {
            prayerSource: 'catalog' as const,
            prayerTextId: createForm.prayerTextId,
            prayerCategoryId: prayerCategories.data.value.find(item => item.slug === createForm.prayerCategorySlug)?.id,
          }
        : prayerContentMode.value === 'custom'
          ? {
              prayerSource: 'custom' as const,
              customPrayerName: createForm.name.trim(),
              customPrayerText: createForm.customPrayerText.trim(),
            }
          : { prayerSource: 'unspecified' as const }),
      clientRequestKey: clientRequestKey(),
    })
    let coverWarning = ''
    if (createCover.value && created.contentRevision != null) {
      try {
        const uploaded = await uploadPrayerCover(accessToken.value, created.id, created.contentRevision, createCover.value)
        created = {
          ...created,
          coverAssetId: uploaded.assetId || created.coverAssetId,
          coverUrl: uploaded.url,
          contentRevision: uploaded.contentRevision ?? created.contentRevision,
        }
      }
      catch (error) {
        coverWarning = error instanceof Error ? error.message : 'обложку загрузить не удалось'
      }
    }
    createdSession.value = created
    if (created.initialInvitation?.token) {
      const invitationUrl = `${window.location.origin}/sessions/${created.id}?invite=${encodeURIComponent(created.initialInvitation.token)}`
      createNotice.value = `Ссылка-приглашение: ${invitationUrl}`
    }
    managedSessions.value = [createdSession.value, ...managedSessions.value.filter(item => item.id !== createdSession.value?.id)]
    createForm.name = ''
    createForm.description = ''
    createForm.prayerTextId = ''
    createForm.customPrayerText = ''
    prayerContentMode.value = 'catalog'
    clearCreateCover()
    closeCreate()
    if (createMode.value === 'now') {
      await navigateTo(`/sessions/${created.id}`)
    }
    else {
      createNotice.value = coverWarning ? `Черновик создан, но обложка не сохранилась: ${coverWarning}` : ''
    }
  }
  catch (error) {
    createError.value = error instanceof Error ? error.message : 'Не удалось создать трансляцию'
  }
  finally {
    createPending.value = false
  }
}

onBeforeUnmount(clearCreateCover)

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

useSeoMeta({ title: 'Трансляции — Молитва Воина' })
</script>

<template>
  <AppShell :title="pageTitle" :breadcrumb="pageBreadcrumb" :active="mineOnly ? 'my-broadcasts' : 'broadcasts'">
    <section class="product-page" aria-labelledby="broadcasts-title">
      <div v-if="authenticated" class="product-page__actions">
        <AppButton @click="openCreate">Создать трансляцию</AppButton>
      </div>
      <p v-if="createdSession" class="product-message product-message--success" role="status">
        {{ createdSession.status === 'live' ? 'Эфир' : 'Молитва' }} «{{ createdSession.name }}» {{ createdSession.status === 'live' ? 'запущен' : 'запланирована' }}.
        <NuxtLink :to="`/sessions/${createdSession.id}`">Открыть</NuxtLink>
      </p>
      <p v-if="createNotice" class="product-message product-message--error" role="status">{{ createNotice }}</p>

      <div v-if="catalogPrayerFilterId" class="broadcast-prayer-filter" role="status">
        <div>
          <span>Фильтр молитвослова</span>
          <strong>{{ catalogStatusLabel }} по молитве{{ catalogPrayerFilterName ? ` «${catalogPrayerFilterName}»` : '' }}</strong>
        </div>
        <button type="button" @click="clearPrayerFilter">Показать все эфиры</button>
      </div>

      <div v-if="sessions.pending.value" class="product-state" aria-live="polite"><span class="product-spinner" /> Загружаем эфиры…</div>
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
            <small :class="`legacy-translation-status legacy-translation-status--${session.approval?.status || 'approved'}`">{{ session.approval?.status === 'pending' ? 'На модерации' : session.approval?.status === 'rejected' ? 'Отклонена' : 'Благословлена' }}</small>
          </div>
          <div class="legacy-translation-card__body">
            <h2>{{ session.name }}</h2>
            <p>{{ session.description }}</p>
            <div class="legacy-translation-card__actions">
              <NuxtLink v-if="session.status === 'live' && session.approval?.status !== 'pending' && session.approval?.status !== 'rejected'" class="legacy-btn legacy-btn--primary" :to="`/translations?id=${session.id}`">Войти</NuxtLink>
              <span v-else-if="session.status === 'scheduled'" class="legacy-btn legacy-btn--secondary">0 дн. 00ч:00м:00с</span>
              <span v-else-if="session.approval?.status === 'pending'" class="legacy-btn legacy-btn--muted">Ожидает благословления</span>
              <span v-else-if="session.approval?.status === 'rejected'" class="legacy-btn legacy-btn--muted">Заблокирована</span>
              <span v-else class="legacy-btn legacy-btn--muted">Завершена</span>
            </div>
            <div v-if="session.status === 'live'" class="legacy-translation-card__participants">♙ {{ session.guestOnlineCount || 0 }}</div>
            <button v-else-if="session.status === 'scheduled'" class="legacy-interest-button" type="button">Буду участвовать　🙏 {{ session.interestCount || 0 }}</button>
            <time>◷ Дата: {{ dateLabel(session) }}</time>
          </div>
        </article>
      </div>
    </section>

    <dialog ref="createDialog" class="product-dialog" aria-labelledby="create-broadcast-title">
      <form class="product-form" @submit.prevent="submitCreate">
        <header>
          <div><p>новая молитва</p><h2 id="create-broadcast-title">Создать трансляцию</h2></div>
          <button type="button" aria-label="Закрыть" @click="closeCreate">×</button>
        </header>
        <label>
          <span>Сообщество <small>необязательно</small></span>
          <select v-model="createForm.communityId">
            <option value="">Без сообщества</option>
            <option v-for="community in ownedCommunities" :key="community.id" :value="community.id">{{ community.name }}</option>
          </select>
        </label>
        <label>
          <span>Тип молитвы</span>
          <select v-model="createForm.legacyType">
            <option v-for="item in legacyTypeOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
        </label>
        <label>
          <span>Благословляющий <small>необязательно — система выберет автоматически</small></span>
          <select v-model="createForm.assignedToUserId" :disabled="reviewers.pending.value">
            <option value="">Выбрать автоматически</option>
            <option v-for="reviewer in reviewers.data.value" :key="reviewer.id" :value="reviewer.id">{{ reviewer.displayName }}</option>
          </select>
        </label>
        <fieldset class="product-form__field broadcast-create-mode">
          <legend>Когда начать</legend>
          <div class="broadcast-create-mode__options" role="group" aria-label="Режим запуска трансляции">
            <button type="button" :class="{ active: createMode === 'now' }" :aria-pressed="createMode === 'now'" @click="setCreateMode('now')">Начать сразу</button>
            <button type="button" :class="{ active: createMode === 'schedule' }" :aria-pressed="createMode === 'schedule'" @click="setCreateMode('schedule')">Запланировать</button>
          </div>
        </fieldset>
        <div v-if="createMode === 'schedule'" class="product-form__row broadcast-schedule-fields">
          <label>
            <span>Начало</span>
            <input v-model="createForm.plannedAt" type="datetime-local" required>
          </label>
          <label>
            <span>Окончание</span>
            <input v-model="createForm.plannedEndAt" type="datetime-local" required>
          </label>
        </div>
        <label v-if="createForm.legacyType !== '4'">
          <span>Название молитвы</span>
          <input v-model="createForm.name" required maxlength="150" autofocus placeholder="Молитва о мире и укреплении веры">
        </label>
        <p v-else class="product-form__hint">Название срочной трансляции будет задано автоматически.</p>
        <label>
          <span>Описание</span>
          <textarea v-model="createForm.description" required maxlength="10000" rows="4" placeholder="Коротко расскажите участникам о молитве" />
        </label>
        <fieldset class="product-form__field broadcast-create-mode prayer-content-mode">
          <legend>Текст молитвы</legend>
          <div class="broadcast-create-mode__options prayer-content-mode__options" role="group" aria-label="Источник текста молитвы">
            <button type="button" :class="{ active: prayerContentMode === 'catalog' }" :aria-pressed="prayerContentMode === 'catalog'" @click="setPrayerContentMode('catalog')">Выбрать</button>
            <button type="button" :class="{ active: prayerContentMode === 'custom' }" :aria-pressed="prayerContentMode === 'custom'" @click="setPrayerContentMode('custom')">Написать</button>
            <button v-if="createForm.legacyType === '4'" type="button" :class="{ active: prayerContentMode === 'none' }" :aria-pressed="prayerContentMode === 'none'" @click="setPrayerContentMode('none')">Без текста</button>
          </div>
        </fieldset>
        <template v-if="prayerContentMode === 'catalog'">
          <div class="product-form__row">
            <label>
              <span>Раздел молитвослова</span>
              <select v-model="createForm.prayerCategorySlug" :disabled="prayerCategories.pending.value || !prayerCategories.data.value.length">
                <option v-for="item in prayerCategoryOptions" :key="item.category.id" :value="item.category.slug">
                  {{ categoryOptionLabel(item.category, item.depth) }}
                </option>
              </select>
            </label>
            <label>
              <span>Молитва</span>
              <select v-model="createForm.prayerTextId" :disabled="catalogPrayersPending || !catalogPrayers.length" required>
                <option value="" disabled>{{ catalogPrayersPending ? 'Загружаем…' : 'Выберите молитву' }}</option>
                <option v-for="prayer in catalogPrayers" :key="prayer.id" :value="prayer.id">{{ prayer.name }}</option>
              </select>
            </label>
          </div>
          <p v-if="prayerCategories.error.value || catalogPrayersError" class="product-message product-message--error" role="alert">
            {{ catalogPrayersError || prayerCategories.error.value?.message }}
          </p>
          <div v-if="selectedPrayer" class="prayer-catalog-preview">
            <strong>{{ selectedPrayer.name }}</strong>
            <p>{{ selectedPrayer.body }}</p>
          </div>
        </template>
        <label v-else-if="prayerContentMode === 'custom'">
          <span>Ваш текст молитвы</span>
          <textarea v-model="createForm.customPrayerText" maxlength="100000" rows="8" required placeholder="Введите текст молитвы, который будет показан участникам трансляции" />
        </label>
        <p v-else class="product-form__hint">Трансляция будет создана без закреплённого текста молитвы.</p>
        <div class="product-image-field">
          <span>Обложка трансляции <small>необязательно</small></span>
          <div v-if="createCoverPreview" class="product-image-field__preview">
            <img :src="createCoverPreview" alt="Предпросмотр обложки трансляции">
            <button type="button" aria-label="Убрать обложку" @click="clearCreateCover">×</button>
          </div>
          <label class="image-picker">
            <input class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="createPending" @change="setCreateCover">
            <span aria-hidden="true">＋</span>{{ createCover ? 'Заменить фотографию' : 'Выбрать фотографию' }}
          </label>
          <small>Если фотографии нет, будет показан православный крест.</small>
        </div>
        <p class="product-form__hint">{{ createMode === 'now' ? 'Медиакомната будет подготовлена сразу, и эфир начнётся автоматически.' : 'В назначенное время эфир запустится автоматически.' }}</p>
        <p v-if="createError" class="product-message product-message--error" role="alert">{{ createError }}</p>
        <footer>
          <AppButton variant="secondary" @click="closeCreate">Отмена</AppButton>
          <AppButton type="submit" :disabled="createPending || !createNameValid || !createForm.description.trim() || !scheduleTimeValid || !prayerContentValid">{{ createPending ? 'Создаём…' : createMode === 'now' ? 'Начать молитву' : 'Запланировать молитву' }}</AppButton>
        </footer>
      </form>
    </dialog>
  </AppShell>
</template>

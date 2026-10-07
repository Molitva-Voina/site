<script setup lang="ts">
import { getMyCommunities } from '~/shared/api/community'
import { createPrayerSession, getMyPrayerSessions, getPrayerSessions } from '~/shared/api/prayer'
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
type BroadcastFilter = 'all' | 'live' | 'scheduled'
const routeBroadcastFilter = computed<BroadcastFilter>(() => {
  const status = typeof route.query.status === 'string' ? route.query.status : ''
  return status === 'live' || status === 'scheduled' ? status : 'all'
})
const apiStatusFilter = computed<'live' | 'scheduled' | 'live,scheduled'>(() =>
  routeBroadcastFilter.value === 'all' ? 'live,scheduled' : routeBroadcastFilter.value)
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
  name: '',
  description: '',
  plannedAt: '',
  plannedEndAt: '',
  prayerCategorySlug: '',
  prayerTextId: '',
  customPrayerText: '',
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
  if (prayerContentMode.value === 'catalog') return Boolean(createForm.prayerTextId)
  if (prayerContentMode.value === 'custom') return Boolean(createForm.customPrayerText.trim())
  return true
})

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
    if (!ownedCommunities.value.some(item => item.id === createForm.communityId) && ownedCommunities.value[0]) {
      createForm.communityId = ownedCommunities.value[0].id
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
  const community = ownedCommunities.value.find(item => item.id === requestedCommunityId) ?? ownedCommunities.value[0]
  deepLinkHandled.value = true
  if (community) {
    createForm.communityId = community.id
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
  }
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
  const merged = new Map(sessions.data.value.map(session => [session.id, session]))
  for (const session of managedSessions.value) merged.set(session.id, session)
  return [...merged.values()].filter((session) => {
    if (catalogPrayerFilterId.value && session.prayerTextId !== catalogPrayerFilterId.value) return false
    if (filter.value !== 'all' && session.status !== filter.value) return false
    return !query || `${session.name} ${session.description || ''}`.toLocaleLowerCase('ru').includes(query)
  })
})

const clearPrayerFilter = async () => {
  const query = { ...route.query }
  delete query.prayer
  delete query.prayerName
  delete query.category
  delete query.status
  await router.replace({ query })
}

const setFilter = async (status: BroadcastFilter) => {
  filter.value = status
  const query = { ...route.query }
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
  if (!accessToken.value || !createForm.communityId
    || !ownedCommunities.value.some(item => item.id === createForm.communityId)) return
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
      communityId: createForm.communityId,
      name: createForm.name.trim(),
      description: createForm.description.trim() || undefined,
      visibility: 'public',
      format: 'regular',
      urgency: 'normal',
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
          : { prayerSource: 'catalog' as const }),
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

useSeoMeta({ title: 'Эфиры — Молитва Воина' })
</script>

<template>
  <AppShell title="Эфиры" active="broadcasts">
    <section class="product-page" aria-labelledby="broadcasts-title">
      <header class="product-page__hero">
        <div>
          <p>соборная молитва</p>
          <h2 id="broadcasts-title">Прямые эфиры и расписание</h2>
          <span>Подключайтесь к действующим молитвам или сохраните предстоящее событие в своём расписании.</span>
        </div>
        <AppButton v-if="ownedCommunities.length" @click="openCreate">Создать трансляцию</AppButton>
        <span v-else-if="authenticated && ownersPending" class="product-access-note">Проверяем ваши сообщества…</span>
        <button v-else-if="authenticated && ownersError" class="product-access-link" type="button" @click="loadOwnedCommunities">{{ ownersError }} — повторить</button>
        <NuxtLink v-else-if="!authenticated" class="product-access-link" to="/login">Войдите, чтобы управлять эфирами</NuxtLink>
        <span v-else class="product-access-note">Владелец сообщества может выдать вам право проводить молитвы.</span>
      </header>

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

      <div class="product-toolbar">
        <div class="product-tabs" role="tablist" aria-label="Фильтр трансляций">
          <button type="button" :class="{ active: filter === 'all' }" @click="setFilter('all')">Все</button>
          <button type="button" :class="{ active: filter === 'live' }" @click="setFilter('live')">Сейчас в эфире</button>
          <button type="button" :class="{ active: filter === 'scheduled' }" @click="setFilter('scheduled')">Предстоящие</button>
        </div>
        <label class="product-search">
          <span aria-hidden="true">⌕</span>
          <input v-model="search" type="search" placeholder="Поиск трансляции" aria-label="Поиск трансляции">
        </label>
      </div>

      <div v-if="sessions.pending.value" class="product-state" aria-live="polite"><span class="product-spinner" /> Загружаем эфиры…</div>
      <div v-else-if="sessions.error.value" class="product-state product-state--error">
        <strong>Не удалось загрузить эфиры</strong>
        <span>{{ sessions.error.value.message }}</span>
        <AppButton variant="secondary" @click="sessions.refresh">Повторить</AppButton>
      </div>
      <div v-else-if="!visibleSessions.length" class="product-state">
        <strong>{{ search ? 'По вашему запросу ничего не найдено' : filter === 'live' ? 'Сейчас нет активных эфиров' : 'Трансляций пока нет' }}</strong>
        <span>{{ filter === 'live' ? 'Посмотрите предстоящие молитвы — к ним можно будет подключиться позже.' : 'Новые эфиры появятся здесь после публикации.' }}</span>
      </div>

      <div v-else class="broadcast-catalog">
        <article v-for="session in visibleSessions" :key="session.id" class="broadcast-catalog-card">
          <div class="broadcast-catalog-card__visual">
            <img v-if="session.coverUrl" :src="session.coverUrl" alt="" loading="lazy">
            <img v-else class="broadcast-catalog-card__cross" src="/icons/logo-cross.svg" alt="" width="44" height="58">
            <span class="status-badge" :class="{ 'status-badge--live': session.status === 'live' }">
              <i v-if="session.status === 'live'" /> {{ statusLabel(session) }}
            </span>
          </div>
          <div class="broadcast-catalog-card__body">
            <p>{{ dateLabel(session) }}</p>
            <h3>{{ session.name }}</h3>
            <span>{{ session.description || 'Описание молитвы будет добавлено позже.' }}</span>
            <footer>
              <span>{{ session.status === 'live' ? `${session.guestOnlineCount || 0} слушателей` : `${session.interestCount || 0} ждут начала` }}</span>
              <AppButton :to="session.status === 'live' ? `/live/${session.id}` : `/sessions/${session.id}`" :variant="session.status === 'live' ? 'primary' : 'secondary'">
                {{ session.status === 'live' ? 'Подключиться' : session.status === 'draft' ? 'Настроить' : 'Подробнее' }}
              </AppButton>
            </footer>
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
        <div class="product-form__field">
          <span>Сообщество</span>
          <CommunitySelect v-model="createForm.communityId" :communities="ownedCommunities" />
        </div>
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
        <label>
          <span>Название молитвы</span>
          <input v-model="createForm.name" required maxlength="150" autofocus placeholder="Молитва о мире и укреплении веры">
        </label>
        <label>
          <span>Описание</span>
          <textarea v-model="createForm.description" maxlength="10000" rows="4" placeholder="Коротко расскажите участникам о молитве" />
        </label>
        <fieldset class="product-form__field broadcast-create-mode prayer-content-mode">
          <legend>Текст молитвы</legend>
          <div class="broadcast-create-mode__options prayer-content-mode__options" role="group" aria-label="Источник текста молитвы">
            <button type="button" :class="{ active: prayerContentMode === 'catalog' }" :aria-pressed="prayerContentMode === 'catalog'" @click="setPrayerContentMode('catalog')">Выбрать</button>
            <button type="button" :class="{ active: prayerContentMode === 'custom' }" :aria-pressed="prayerContentMode === 'custom'" @click="setPrayerContentMode('custom')">Написать</button>
            <button type="button" :class="{ active: prayerContentMode === 'none' }" :aria-pressed="prayerContentMode === 'none'" @click="setPrayerContentMode('none')">Без текста</button>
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
          <AppButton type="submit" :disabled="createPending || !createForm.name.trim() || !createForm.communityId || !scheduleTimeValid || !prayerContentValid">{{ createPending ? 'Создаём…' : createMode === 'now' ? 'Начать молитву' : 'Запланировать молитву' }}</AppButton>
        </footer>
      </form>
    </dialog>
  </AppShell>
</template>

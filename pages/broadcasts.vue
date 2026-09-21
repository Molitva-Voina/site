<script setup lang="ts">
import { getMyCommunities } from '~/shared/api/community'
import { createPrayerSession, getMyPrayerSessions, getPrayerSessions } from '~/shared/api/prayer'
import type { CommunityDto, PrayerSessionDto } from '~/shared/api/types'
import { uploadPrayerCover } from '~/shared/api/media'

const { accessToken, authenticated } = useAuth()
const route = useRoute()
const router = useRouter()
const filter = ref<'all' | 'live' | 'scheduled'>('all')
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
const deepLinkHandled = ref(false)
const createForm = reactive({ communityId: '', name: '', description: '' })

const sessions = await useAsyncData('broadcasts-catalog', () => getPrayerSessions({ limit: 50, status: 'live,scheduled' }), {
  server: false,
  default: () => [],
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
    ownedCommunities.value = memberships.filter(item => item.membership?.status === 'ACTIVE'
      && (item.membership.role === 'OWNER' || item.membership.canCreatePrayer === true))
    managedSessions.value = mine
    if (!createForm.communityId && ownedCommunities.value[0]) createForm.communityId = ownedCommunities.value[0].id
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

watch(accessToken, loadOwnedCommunities, { immediate: true })

watch([ownedCommunities, ownersPending], async () => {
  if (deepLinkHandled.value || ownersPending.value || route.query.create !== '1') return
  const requestedCommunityId = typeof route.query.community === 'string' ? route.query.community : ''
  const community = ownedCommunities.value.find(item => item.id === requestedCommunityId) ?? ownedCommunities.value[0]
  deepLinkHandled.value = true
  if (community) {
    createForm.communityId = community.id
    createMode.value = route.query.mode === 'schedule' ? 'schedule' : 'now'
    await nextTick()
    openCreate()
  }
  const query = { ...route.query }
  delete query.create
  delete query.mode
  delete query.community
  void router.replace({ query })
}, { immediate: true })

const visibleSessions = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('ru')
  const merged = new Map(sessions.data.value.map(session => [session.id, session]))
  for (const session of managedSessions.value) merged.set(session.id, session)
  return [...merged.values()].filter((session) => {
    if (filter.value !== 'all' && session.status !== filter.value) return false
    return !query || `${session.name} ${session.description || ''}`.toLocaleLowerCase('ru').includes(query)
  })
})

const openCreate = () => {
  createError.value = ''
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
        Черновик «{{ createdSession.name }}» создан.
        <NuxtLink :to="`/sessions/${createdSession.id}`">Указать расписание</NuxtLink>
      </p>
      <p v-if="createNotice" class="product-message product-message--error" role="status">{{ createNotice }}</p>

      <div class="product-toolbar">
        <div class="product-tabs" role="tablist" aria-label="Фильтр трансляций">
          <button type="button" :class="{ active: filter === 'all' }" @click="filter = 'all'">Все</button>
          <button type="button" :class="{ active: filter === 'live' }" @click="filter = 'live'">Сейчас в эфире</button>
          <button type="button" :class="{ active: filter === 'scheduled' }" @click="filter = 'scheduled'">Предстоящие</button>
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
              <AppButton :to="`/sessions/${session.id}`" :variant="session.status === 'live' ? 'primary' : 'secondary'">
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
          <label><input v-model="createMode" type="radio" value="now"> Начать сразу</label>
          <label><input v-model="createMode" type="radio" value="schedule"> Запланировать</label>
        </fieldset>
        <label>
          <span>Название молитвы</span>
          <input v-model="createForm.name" required maxlength="150" autofocus placeholder="Молитва о мире и укреплении веры">
        </label>
        <label>
          <span>Описание</span>
          <textarea v-model="createForm.description" maxlength="10000" rows="4" placeholder="Коротко расскажите участникам о молитве" />
        </label>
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
        <p class="product-form__hint">{{ createMode === 'now' ? 'Медиакомната будет подготовлена сразу, и эфир начнётся автоматически.' : 'После создания укажите дату начала и окончания. В назначенное время эфир запустится автоматически.' }}</p>
        <p v-if="createError" class="product-message product-message--error" role="alert">{{ createError }}</p>
        <footer>
          <AppButton variant="secondary" @click="closeCreate">Отмена</AppButton>
          <AppButton type="submit" :disabled="createPending || !createForm.name.trim() || !createForm.communityId">{{ createPending ? 'Создаём…' : createMode === 'now' ? 'Начать молитву' : 'Создать и запланировать' }}</AppButton>
        </footer>
      </form>
    </dialog>
  </AppShell>
</template>

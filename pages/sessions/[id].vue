<script setup lang="ts">
import {
  deletePrayerSession,
  finishPrayerSession,
  getMyPrayerSpeakerRequests,
  getPrayerSession,
  getPrayerSessionMembers,
  joinPrayerSession,
  leavePrayerSession,
  requestPrayerSpeakerAccess,
  schedulePrayerSession,
  setPrayerSessionInterest,
  setPrayerMemberVoiceRole,
  startPrayerSession,
} from '~/shared/api/prayer'
import { uploadPrayerCover } from '~/shared/api/media'
import type { PrayerSessionMemberDto } from '~/shared/api/types'

const route = useRoute()
const { accessToken, authenticated, user } = useAuth()
const id = computed(() => String(route.params.id))
const actionPending = ref(false)
const actionError = ref('')
const coverPending = ref(false)
const interested = ref(false)
const joined = ref(false)
const liveVoiceRole = ref<'speaker' | 'listener' | ''>('')
const members = ref<PrayerSessionMemberDto[]>([])
const membersPending = ref(false)
const voicePendingUserId = ref('')
const speakerRequestPending = ref(false)
const speakerRequestStatus = ref('')
const schedule = reactive({ plannedAt: '', plannedEndAt: '' })
const deleteDialog = ref<HTMLDialogElement | null>(null)
const deleteReason = ref('')
const deletePending = ref(false)
let liveStatusTimer: ReturnType<typeof setInterval> | undefined
let liveAccessTimer: ReturnType<typeof setInterval> | undefined
let statusCheckPending = false

const request = await useAsyncData(
  () => `prayer-session-${id.value}-${accessToken.value ? 'member' : 'public'}`,
  () => getPrayerSession(id.value, accessToken.value),
  { server: false, watch: [id, accessToken] },
)

const session = computed(() => request.data.value)
const isHost = computed(() => Boolean(
  session.value
  && user.value
  && (session.value.createdByUserId === user.value.id || session.value.me?.role === 'host'),
))
const canModerate = computed(() => Boolean(session.value?.capabilities?.moderate))
const canDelete = computed(() => Boolean(session.value?.capabilities?.delete))
const isActiveParticipant = computed(() => session.value?.me?.status === 'active')
const canSpeak = computed(() => (liveVoiceRole.value || session.value?.me?.voiceRole) === 'speaker')
const canStartNow = computed(() => {
  if (!session.value?.plannedAt || !session.value.plannedEndAt) return false
  const current = Date.now()
  return new Date(session.value.plannedAt).getTime() <= current
    && current < new Date(session.value.plannedEndAt).getTime()
})

const statusLabel = computed(() => {
  if (session.value?.status === 'draft') return 'Черновик'
  if (session.value?.status === 'scheduled') return 'Запланировано'
  if (session.value?.status === 'live') return 'Идёт сейчас'
  if (session.value?.status === 'finished') return 'Завершено'
  if (session.value?.status === 'cancelled') return 'Отменено'
  return ''
})

const plannedLabel = computed(() => {
  if (!session.value?.plannedAt) return 'Дата и время пока не указаны'
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  }).format(new Date(session.value.plannedAt))
})

const runAction = async (action: () => Promise<unknown>) => {
  actionPending.value = true
  actionError.value = ''
  try {
    await action()
    await request.refresh()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось выполнить действие'
  }
  finally {
    actionPending.value = false
  }
}

const submitSchedule = () => {
  if (!accessToken.value || session.value?.contentRevision == null) return
  return runAction(() => schedulePrayerSession(accessToken.value!, id.value, {
    expectedRevision: session.value!.contentRevision!,
    plannedAt: new Date(schedule.plannedAt).toISOString(),
    plannedEndAt: new Date(schedule.plannedEndAt).toISOString(),
  }))
}

const start = () => {
  if (!accessToken.value || session.value?.contentRevision == null) return
  return runAction(() => startPrayerSession(accessToken.value!, id.value, session.value!.contentRevision!))
}

const finish = () => {
  if (!accessToken.value) return
  return runAction(() => finishPrayerSession(accessToken.value!, id.value))
}

const openDeleteDialog = () => {
  if (!canDelete.value) return
  deleteReason.value = ''
  actionError.value = ''
  deleteDialog.value?.showModal()
}

const closeDeleteDialog = () => {
  if (!deletePending.value) deleteDialog.value?.close()
}

const remove = async () => {
  const reason = deleteReason.value.trim()
  if (!accessToken.value || !canDelete.value || !reason || deletePending.value) return
  deletePending.value = true
  actionError.value = ''
  try {
    await deletePrayerSession(accessToken.value, id.value, reason)
    await navigateTo('/broadcasts')
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось удалить молитву'
  }
  finally {
    deletePending.value = false
  }
}

const setCoverImage = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !accessToken.value || !isHost.value || session.value?.contentRevision == null) return

  coverPending.value = true
  actionError.value = ''
  try {
    await uploadPrayerCover(accessToken.value, id.value, session.value.contentRevision, file)
    await request.refresh()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось загрузить обложку трансляции'
  }
  finally {
    coverPending.value = false
  }
}

const toggleInterest = async () => {
  if (!accessToken.value) return
  const next = !interested.value
  await runAction(async () => {
    const result = await setPrayerSessionInterest(accessToken.value!, id.value, next)
    interested.value = result.interested
  })
}

const toggleJoin = async () => {
  if (!accessToken.value) return
  const next = !joined.value
  await runAction(async () => {
    if (next) await joinPrayerSession(accessToken.value!, id.value)
    else await leavePrayerSession(accessToken.value!, id.value)
    joined.value = next
  })
}

const loadLiveAccess = async () => {
  if (!accessToken.value || session.value?.status !== 'live') {
    members.value = []
    speakerRequestStatus.value = ''
    return
  }
  membersPending.value = true
  try {
    const [activeMembers, myRequests] = await Promise.all([
      canModerate.value ? getPrayerSessionMembers(accessToken.value, id.value) : Promise.resolve([]),
      getMyPrayerSpeakerRequests(accessToken.value, id.value),
    ])
    members.value = activeMembers
    speakerRequestStatus.value = myRequests.find(item => item.status === 'pending')?.status
      || myRequests[0]?.status
      || ''
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось загрузить права участников'
  }
  finally {
    membersPending.value = false
  }
}

const requestToSpeak = async () => {
  if (!accessToken.value || speakerRequestPending.value) return
  speakerRequestPending.value = true
  actionError.value = ''
  try {
    const result = await requestPrayerSpeakerAccess(accessToken.value, id.value)
    speakerRequestStatus.value = result.status
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось запросить право вещания'
  }
  finally {
    speakerRequestPending.value = false
  }
}

const changeVoiceRole = async (member: PrayerSessionMemberDto, voiceRole: 'speaker' | 'listener') => {
  if (!accessToken.value || !canModerate.value || voicePendingUserId.value) return
  voicePendingUserId.value = member.userId
  actionError.value = ''
  try {
    const updated = await setPrayerMemberVoiceRole(accessToken.value, id.value, member.userId, voiceRole)
    member.voiceRole = updated.voiceRole
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить право вещания'
  }
  finally {
    voicePendingUserId.value = ''
  }
}

const refreshWhenStatusChanges = async () => {
  if (statusCheckPending || !session.value) return
  statusCheckPending = true
  try {
    const currentStatus = session.value.status
    const latest = await getPrayerSession(id.value, accessToken.value)
    if (latest.status !== currentStatus) request.data.value = latest
  }
  catch {
    // A background status check must not interrupt moderation or other page actions.
  }
  finally {
    statusCheckPending = false
  }
}

watch(session, (value) => {
  joined.value = value?.me?.status === 'active'
  liveVoiceRole.value = value?.me?.voiceRole === 'speaker' ? 'speaker' : value?.me?.voiceRole === 'listener' ? 'listener' : ''
  if (liveStatusTimer) {
    clearInterval(liveStatusTimer)
    liveStatusTimer = undefined
  }
  if (liveAccessTimer) {
    clearInterval(liveAccessTimer)
    liveAccessTimer = undefined
  }
  if (value?.status === 'scheduled' && value.plannedAt && new Date(value.plannedAt).getTime() <= Date.now()) {
    liveStatusTimer = setInterval(() => { void refreshWhenStatusChanges() }, 2500)
  }
  void loadLiveAccess()
  if (value?.status === 'live' && accessToken.value) {
    liveAccessTimer = setInterval(() => { void loadLiveAccess() }, 10000)
  }
}, { immediate: true })

onBeforeUnmount(() => {
  if (liveStatusTimer) clearInterval(liveStatusTimer)
  if (liveAccessTimer) clearInterval(liveAccessTimer)
})

useSeoMeta({
  title: () => `${session.value?.name || 'Молитвенная трансляция'} — Молитва Воина`,
  description: () => session.value?.description || undefined,
})
</script>

<template>
  <AppShell :title="session?.name || 'Трансляция'" active="broadcasts" mobile-back-to="/broadcasts">
    <div v-if="request.pending.value" class="product-state"><span class="product-spinner" /> Загружаем трансляцию…</div>
    <div v-else-if="request.error.value || !session" class="product-state product-state--error">
      <strong>Не удалось открыть трансляцию</strong>
      <span>{{ request.error.value?.message || 'Трансляция не найдена.' }}</span>
      <div class="product-state__actions">
        <AppButton variant="secondary" to="/broadcasts">К списку</AppButton>
        <AppButton @click="request.refresh">Повторить</AppButton>
      </div>
    </div>

    <section v-else class="session-page">
      <header class="session-hero">
        <div class="session-hero__cover" :class="{ 'session-hero__cover--empty': !session.coverUrl }">
          <img v-if="session.coverUrl" :src="session.coverUrl" :alt="`Обложка трансляции ${session.name}`">
          <img v-else src="/icons/logo-cross.svg" alt="" width="48" height="64">
          <label v-if="isHost && ['draft', 'scheduled'].includes(session.status)" class="session-hero__cover-action">
            <input class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="coverPending" @change="setCoverImage">
            {{ coverPending ? 'Загружаем…' : session.coverUrl ? 'Заменить' : 'Добавить фото' }}
          </label>
        </div>
        <div class="session-hero__content">
          <span class="status-badge" :class="{ 'status-badge--live': session.status === 'live' }"><i v-if="session.status === 'live'" /> {{ statusLabel }}</span>
          <h2>{{ session.name }}</h2>
          <p>{{ session.description || 'Описание трансляции пока не заполнено.' }}</p>
          <strong>{{ plannedLabel }}</strong>
        </div>
        <div class="session-hero__actions">
          <AppButton v-if="!authenticated" to="/login">Войти для участия</AppButton>
          <template v-else-if="!isHost">
            <AppButton v-if="session.status === 'scheduled'" :disabled="actionPending" variant="secondary" @click="toggleInterest">{{ interested ? 'Не ждать' : 'Буду участвовать' }}</AppButton>
            <AppButton v-if="session.status === 'scheduled'" :disabled="actionPending" @click="toggleJoin">{{ joined ? 'Покинуть' : 'Вступить' }}</AppButton>
          </template>
          <AppButton v-if="isHost && session.status === 'scheduled' && canStartNow" :disabled="actionPending || session.integration?.status === 'creating'" @click="start">{{ session.integration?.status === 'creating' ? 'Подготовка эфира…' : 'Начать сейчас' }}</AppButton>
          <span v-else-if="isHost && session.status === 'scheduled'" class="product-access-note">Эфир запустится автоматически в назначенное время</span>
          <AppButton v-if="isHost && session.status === 'live'" :disabled="actionPending" variant="danger" @click="finish">Завершить эфир</AppButton>
          <AppButton v-if="canDelete" :disabled="actionPending || deletePending" variant="danger" @click="openDeleteDialog">Удалить молитву</AppButton>
        </div>
      </header>

      <p v-if="actionError" class="product-message product-message--error" role="alert">{{ actionError }}</p>

      <form v-if="isHost && session.status === 'draft'" class="session-panel product-form" @submit.prevent="submitSchedule">
        <header><p>управление</p><h3>Запланировать трансляцию</h3></header>
        <div class="product-form__row">
          <label><span>Начало</span><input v-model="schedule.plannedAt" type="datetime-local" required></label>
          <label><span>Окончание</span><input v-model="schedule.plannedEndAt" type="datetime-local" required></label>
        </div>
        <div class="product-form__actions"><AppButton type="submit" :disabled="actionPending || !schedule.plannedAt || !schedule.plannedEndAt">{{ actionPending ? 'Сохраняем…' : 'Опубликовать расписание' }}</AppButton></div>
      </form>

      <section class="session-panel">
        <header><p>молитва</p><h3>{{ session.prayer?.name || session.name }}</h3></header>
        <p class="session-prayer-text">{{ session.prayer?.text || 'Текст молитвы не добавлен.' }}</p>
      </section>

      <section v-if="session.status === 'live'" class="session-panel session-on-air">
        <div class="session-on-air__intro">
          <span aria-hidden="true">◉</span>
          <div>
            <h3>Трансляция идёт</h3>
            <p v-if="canSpeak">У вас есть право вещания в этой молитве.</p>
            <p v-else>{{ joined || isHost ? 'Вы участвуете в молитве как слушатель.' : 'Подключитесь, чтобы слушать молитву.' }}</p>
            <AppButton
              v-if="(joined || isHost || isActiveParticipant) && !canSpeak && !canModerate"
              variant="secondary"
              :disabled="speakerRequestPending || speakerRequestStatus === 'pending'"
              @click="requestToSpeak"
            >{{ speakerRequestStatus === 'pending' ? 'Запрос отправлен' : speakerRequestPending ? 'Отправляем…' : 'Попросить слово' }}</AppButton>
          </div>
        </div>
        <PrayerBroadcastPlayer
          v-if="authenticated && accessToken"
          :session-id="id"
          :access-token="accessToken"
          :initial-role="liveVoiceRole || session.me?.voiceRole"
          :initial-media-access-version="session.me?.mediaAccessVersion"
          @joined="joined = true"
          @role-change="liveVoiceRole = $event"
        />
        <AppButton v-else to="/login">Войти и слушать эфир</AppButton>
      </section>

      <section v-if="session.status === 'live' && canModerate" class="session-panel session-speakers">
        <header><p>ведение молитвы</p><h3>Право вещания</h3></header>
        <p>Ведущий может временно дать слово любому подключённому участнику и вернуть его в режим слушателя.</p>
        <div v-if="membersPending" class="product-state"><span class="product-spinner" /> Загружаем участников…</div>
        <div v-else-if="members.length" class="session-speakers__list">
          <article v-for="member in members" :key="member.userId">
            <div>
              <strong>{{ member.profile?.displayName || `Участник ${member.userId}` }}</strong>
              <span>{{ member.voiceRole === 'speaker' ? 'Может вещать' : 'Слушатель' }}{{ member.online ? ' · в эфире' : '' }}</span>
            </div>
            <AppButton
              v-if="member.role !== 'host'"
              :variant="member.voiceRole === 'speaker' ? 'secondary' : 'primary'"
              :disabled="Boolean(voicePendingUserId)"
              @click="changeVoiceRole(member, member.voiceRole === 'speaker' ? 'listener' : 'speaker')"
            >{{ voicePendingUserId === member.userId ? 'Сохраняем…' : member.voiceRole === 'speaker' ? 'Вернуть в слушатели' : 'Дать слово' }}</AppButton>
          </article>
        </div>
        <p v-else class="product-form__hint">Подключённых участников пока нет.</p>
      </section>

      <dialog ref="deleteDialog" class="confirm-dialog" aria-labelledby="delete-prayer-title">
        <form @submit.prevent="remove">
          <h2 id="delete-prayer-title">Удалить молитву?</h2>
          <p>Молитва исчезнет из сообщества и списка трансляций. Укажите причину — она сохранится в журнале модерации.</p>
          <label>
            <span>Причина удаления</span>
            <textarea v-model="deleteReason" required maxlength="2000" rows="4" placeholder="Объясните, почему молитва удаляется" />
          </label>
          <p v-if="actionError" class="product-message product-message--error" role="alert">{{ actionError }}</p>
          <div>
            <AppButton type="button" variant="secondary" :disabled="deletePending" @click="closeDeleteDialog">Отмена</AppButton>
            <AppButton type="submit" variant="danger" :disabled="deletePending || !deleteReason.trim()">{{ deletePending ? 'Удаляем…' : 'Удалить молитву' }}</AppButton>
          </div>
        </form>
      </dialog>
    </section>
  </AppShell>
</template>

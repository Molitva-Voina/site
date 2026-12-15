<script setup lang="ts">
import {
  banPrayerSessionMember,
  finishPrayerSession,
  getMyPrayerSpeakerRequests,
  getPrayerSession,
  getPrayerSessionMembers,
  liveParticipantCount,
  requestPrayerSpeakerAccess,
  setPrayerMemberVoiceRole,
} from '~/shared/api/prayer'
import type { PrayerSessionMemberDto } from '~/shared/api/types'

const route = useRoute()
const id = computed(() => String(route.params.id))
const { accessToken, authenticated, user } = useAuth()
const liveVoiceRole = ref<'speaker' | 'listener' | ''>('')
const joined = ref(false)
const members = ref<PrayerSessionMemberDto[]>([])
const membersPending = ref(false)
const voicePendingUserId = ref('')
const memberPendingUserId = ref('')
const actionPending = ref(false)
const actionError = ref('')
const speakerRequestPending = ref(false)
const speakerRequestStatus = ref('')
const showChat = ref(false)
const inviteCopied = ref(false)
const guestConfirmed = ref(false)
const player = ref<{
  connect: () => Promise<void>
  disconnect: () => Promise<void>
  toggleMicrophone: () => void
  toggleOutput: () => void
  resumeAudio: () => Promise<void>
} | null>(null)
const playerState = reactive({
  status: 'idle',
  statusText: 'Подключение ...',
  active: false,
  connected: false,
  role: 'listener',
  microphoneMuted: true,
  outputMuted: false,
  metronomeMuted: true,
  audioBlocked: false,
  elapsedLabel: '0:00',
})
let accessTimer: ReturnType<typeof setInterval> | undefined
let statusTimer: ReturnType<typeof setInterval> | undefined

const request = await useAsyncData(
  () => `prayer-live-${id.value}`,
  () => getPrayerSession(id.value, accessToken.value),
  { watch: [id, accessToken] },
)

const session = computed(() => request.data.value)
const requestErrorStatus = computed(() => {
  const error = request.error.value as { status?: number, statusCode?: number, code?: string } | null
  return error?.statusCode ?? error?.status ?? 0
})
const requestErrorCode = computed(() => {
  const error = request.error.value as { code?: string, data?: { error?: { code?: string } } } | null
  return error?.code ?? error?.data?.error?.code ?? ''
})
const publicReadLimited = computed(() => requestErrorStatus.value === 429
  || requestErrorCode.value === 'PUBLIC_READ_RATE_LIMIT_EXCEEDED')
const isHost = computed(() => Boolean(
  authenticated.value
  && session.value
  && (session.value.createdByUserId === user.value?.id || session.value.me?.role === 'host'),
))
const canModerate = computed(() => Boolean(session.value?.capabilities?.moderate || isHost.value))
const canSpeak = computed(() => (liveVoiceRole.value || session.value?.me?.voiceRole) === 'speaker')
const isLive = computed(() => session.value?.status === 'live')
const dateLabel = computed(() => {
  const value = session.value?.startedAt || session.value?.plannedAt
  if (!value) return 'Время начала не указано'
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
  }).format(new Date(value))
})
const onlineMembers = computed(() => members.value.filter(member => member.online))
const participantCount = computed(() => liveParticipantCount(session.value, onlineMembers.value.length))
const guestCapacity = computed(() => session.value?.guestCapacity ?? {
  limit: 30,
  used: session.value?.guestOnlineCount || 0,
  remaining: Math.max(0, 30 - (session.value?.guestOnlineCount || 0)),
})
const guestLoginPath = computed(() => `/?login=1&redirect=${encodeURIComponent(`/live/${id.value}`)}`)
const ownerName = computed(() => {
  const host = members.value.find(member => member.role === 'host')
  if (host?.profile?.displayName) return host.profile.displayName
  if (isHost.value && user.value?.profile?.displayName) return user.value.profile.displayName
  return 'Ведущий молитвы'
})
const connectionLabel = computed(() => {
  if (request.pending.value) return 'Открываем эфир…'
  if (publicReadLimited.value) return 'Небольшая пауза'
  if (request.error.value || !session.value) return 'Эфир недоступен'
  if (!isLive.value) return 'Эфир завершён'
  if (playerState.connected) return 'Подключено'
  return playerState.statusText || 'Подключение ...'
})

const loadLiveAccess = async (showPending = false) => {
  if (!accessToken.value || !isLive.value) return
  if (showPending) membersPending.value = true
  try {
    const [activeMembers, myRequests] = await Promise.all([
      getPrayerSessionMembers(accessToken.value, id.value),
      getMyPrayerSpeakerRequests(accessToken.value, id.value),
    ])
    if (JSON.stringify(activeMembers) !== JSON.stringify(members.value)) members.value = activeMembers
    speakerRequestStatus.value = myRequests.find(item => item.status === 'pending')?.status || myRequests[0]?.status || ''
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось загрузить участников эфира'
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
    actionError.value = error instanceof Error ? error.message : 'Не удалось запросить слово'
  }
  finally {
    speakerRequestPending.value = false
  }
}

const changeVoiceRole = async (member: PrayerSessionMemberDto, voiceRole: 'speaker' | 'listener') => {
  if (!accessToken.value || !canModerate.value || voicePendingUserId.value || !member.userId) return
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

const markMemberBanned = (userId: string) => {
  const member = members.value.find(item => item.userId === userId)
  if (member) {
    member.status = 'banned'
    member.online = false
  }
}

const removeMember = async (member: PrayerSessionMemberDto) => {
  if (!accessToken.value || !canModerate.value || memberPendingUserId.value || !member.userId) return
  if (!confirm(`Удалить участника «${member.profile?.displayName || member.userId}» из трансляции?`)) return
  memberPendingUserId.value = member.userId
  actionError.value = ''
  try {
    await banPrayerSessionMember(accessToken.value, id.value, member.userId, 'Удалён модератором эфира')
    markMemberBanned(member.userId)
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось удалить участника'
  }
  finally {
    memberPendingUserId.value = ''
  }
}

const applyChatSettings = (settings: { enabled: boolean, slowModeSeconds: number }) => {
  if (session.value) session.value.chatSettings = settings
}

const finish = async () => {
  if (!accessToken.value || actionPending.value) return
  actionPending.value = true
  actionError.value = ''
  try {
    await finishPrayerSession(accessToken.value, id.value)
    await request.refresh()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось завершить эфир'
  }
  finally {
    actionPending.value = false
  }
}

const exitRoom = async () => {
  await player.value?.disconnect()
  await navigateTo('/broadcasts?active=1')
}

const copyInvite = async () => {
  if (!import.meta.client) return
  await navigator.clipboard.writeText(window.location.href)
  inviteCopied.value = true
  window.setTimeout(() => { inviteCopied.value = false }, 2200)
}

const updatePlayerState = (state: typeof playerState) => {
  Object.assign(playerState, state)
}

const refreshStatus = async () => {
  if (!session.value) return
  try {
    const latest = await getPrayerSession(id.value, accessToken.value)
    request.data.value = latest
  }
  catch {
    // The active audio connection remains usable while a background status check fails.
  }
}

watch(session, value => {
  liveVoiceRole.value = value?.me?.voiceRole === 'speaker' ? 'speaker' : value?.me?.voiceRole === 'listener' ? 'listener' : ''
  joined.value = value?.me?.status === 'active'
  void loadLiveAccess(true)
}, { immediate: true })

onMounted(() => {
  accessTimer = setInterval(() => { void loadLiveAccess() }, 10_000)
  statusTimer = setInterval(() => { void refreshStatus() }, 10_000)
})

onBeforeUnmount(() => {
  if (accessTimer) clearInterval(accessTimer)
  if (statusTimer) clearInterval(statusTimer)
})

useSeoMeta({
  title: () => session.value ? `${session.value.name} — прямой эфир` : 'Прямой эфир',
  description: () => session.value?.description || 'Прямая молитвенная трансляция',
})
</script>

<template>
  <AppShell title="Открытая молитва" :breadcrumb="connectionLabel" active="broadcasts" :mobile-back-to="`/broadcasts?active=1`">
    <div v-if="request.pending.value" class="product-state"><span class="product-spinner" /> Открываем эфир…</div>
    <div v-else-if="publicReadLimited" class="product-state product-state--error">
      <strong>Небольшая пауза</strong>
      <span>Лимит гостевого просмотра исчерпан. Эфир продолжается — подождите до окончания обратного отсчёта и повторите загрузку.</span>
      <AppButton variant="secondary" @click="request.refresh">Повторить</AppButton>
    </div>
    <div v-else-if="request.error.value || !session" class="product-state product-state--error">
      <strong>Не удалось открыть эфир</strong>
      <span>{{ request.error.value?.message || 'Трансляция не найдена.' }}</span>
      <AppButton :to="`/sessions/${id}`" variant="secondary">К молитве</AppButton>
    </div>

    <section v-else class="legacy-live-room">
      <header class="legacy-live-topbar">
        <div class="legacy-live-avatar"><img v-if="session.coverUrl" :src="session.coverUrl" alt=""><span v-else>☦</span></div>
        <div class="legacy-live-title"><h2>{{ session.name }}</h2><p>Участников: {{ participantCount }} · Гостевых мест занято: {{ guestCapacity.used }} из {{ guestCapacity.limit }}</p></div>
        <div v-if="isLive" class="legacy-live-controls">
          <button
            v-if="canSpeak"
            type="button"
            :class="playerState.microphoneMuted ? 'off' : 'on'"
            :title="playerState.microphoneMuted ? 'Включить микрофон' : 'Выключить микрофон'"
            :aria-pressed="!playerState.microphoneMuted"
            @click="player?.toggleMicrophone()"
          >
            <svg v-if="playerState.microphoneMuted" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M9 9v3a3 3 0 0 0 5.1 2.1M15 10V5a3 3 0 0 0-5.8-1M19 10v2a7 7 0 0 1-1.1 3.8M5 10v2a7 7 0 0 0 9.7 6.5M12 19v3M8 22h8" /></svg>
            <svg v-else viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" /></svg>
            <span class="visually-hidden">Микрофон</span>
          </button>
          <button
            type="button"
            :class="playerState.outputMuted ? 'off' : 'on'"
            :title="playerState.outputMuted ? 'Включить звук' : 'Выключить звук'"
            :aria-pressed="!playerState.outputMuted"
            @click="player?.toggleOutput()"
          >
            <svg v-if="playerState.outputMuted" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5ZM22 9l-6 6M16 9l6 6" /></svg>
            <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" /></svg>
            <span class="visually-hidden">Звук</span>
          </button>
          <button type="button" class="on" :aria-pressed="showChat" :title="showChat ? 'Показать молитву' : 'Открыть чат'" @click="showChat = !showChat">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v8Z" /></svg>
            <span class="visually-hidden">Чат</span>
          </button>
          <button type="button" class="off" title="Выйти из трансляции" @click="exitRoom">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /></svg>
            <span class="visually-hidden">Выйти</span>
          </button>
          <button v-if="isHost" type="button" class="off" title="Остановить трансляцию" :disabled="actionPending" @click="finish">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><rect x="8.5" y="8.5" width="7" height="7" rx="1" /></svg>
            <span class="visually-hidden">Остановить трансляцию</span>
          </button>
        </div>
      </header>

      <p v-if="actionError" class="product-message product-message--error" role="alert">{{ actionError }}</p>

      <section v-if="isLive && !authenticated && !guestConfirmed" class="legacy-live-guest-choice" aria-labelledby="guest-choice-title">
        <img src="/icons/logo-cross.svg" alt="" width="34" height="46">
        <p>прямая трансляция</p>
        <h3 id="guest-choice-title">Как вы хотите присоединиться?</h3>
        <template v-if="guestCapacity.remaining > 0">
          <p>Войдите в аккаунт для доступа к чату и просьбам о слове либо продолжите как гость только для прослушивания.</p>
          <strong>Свободных гостевых мест: {{ guestCapacity.remaining }} из {{ guestCapacity.limit }}</strong>
          <div>
            <AppButton :to="guestLoginPath">Авторизоваться</AppButton>
            <AppButton variant="secondary" @click="guestConfirmed = true">Продолжить как гость</AppButton>
          </div>
        </template>
        <template v-else>
          <p>Свободных гостевых мест нет. Чтобы присоединиться к трансляции, необходимо авторизоваться.</p>
          <AppButton :to="guestLoginPath">Авторизоваться</AppButton>
        </template>
      </section>

      <div v-else-if="isLive" class="legacy-live-layout">
        <main class="legacy-live-main">
          <section v-show="!showChat" class="legacy-live-prayer">
            <p class="legacy-live-prayer__meta">
              <span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></svg>{{ dateLabel }}</span>
              <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>{{ ownerName }}</span>
            </p>
            <div class="legacy-live-prayer__text">{{ session.prayer?.text || 'Текст молитвы не добавлен.' }}</div>
            <AppButton
              v-if="authenticated && (joined || isHost) && !canSpeak && !canModerate"
              class="legacy-live-request-word"
              variant="secondary"
              :disabled="speakerRequestPending || speakerRequestStatus === 'pending'"
              @click="requestToSpeak"
            >{{ speakerRequestStatus === 'pending' ? 'Запрос на слово отправлен' : speakerRequestPending ? 'Отправляем…' : 'Попросить слово' }}</AppButton>
          </section>
          <PrayerNameChat
            v-show="showChat"
            legacy
            :session-id="id"
            :access-token="accessToken"
            :authenticated="authenticated"
            :can-send="joined || isHost"
            :members="members"
            :current-user-id="user?.id"
            :free-text="canModerate"
            :can-moderate="canModerate"
            :chat-enabled="session.chatSettings?.enabled !== false"
            :slow-mode-seconds="session.chatSettings?.slowModeSeconds || 0"
            @member-banned="markMemberBanned"
            @chat-settings-changed="applyChatSettings"
          />
          <div v-if="!authenticated" class="legacy-live-login">
            <p>Вы подключаетесь как гость и можете слушать эфир. Войдите, чтобы писать в чат и просить слово.</p>
            <AppButton to="/login" variant="secondary">Войти</AppButton>
          </div>
        </main>
        <aside class="legacy-live-sidebar">
          <PrayerBroadcastPlayer
            v-if="authenticated || guestConfirmed"
            ref="player"
            :session-id="id"
            :access-token="accessToken"
            :initial-role="liveVoiceRole || session.me?.voiceRole"
            :initial-media-access-version="session.me?.mediaAccessVersion"
            legacy
            auto-connect
            @joined="joined = true"
            @role-change="liveVoiceRole = $event"
            @state-change="updatePlayerState"
          />

          <section class="legacy-live-participants">
            <header><h3>Участники</h3><button type="button" @click="copyInvite">{{ inviteCopied ? 'Ссылка скопирована' : 'Пригласить' }}</button></header>
            <div v-if="membersPending"><span class="product-spinner" /> Загружаем…</div>
            <div v-else class="legacy-live-participant-list">
              <article v-for="member in onlineMembers" :key="member.userId">
                <span class="legacy-live-member-avatar"><img v-if="member.profile?.avatarUrl" :src="member.profile.avatarUrl" alt=""><template v-else>{{ (member.profile?.displayName || 'У').slice(0, 1) }}</template></span>
                <div><strong>{{ member.profile?.displayName || `Участник ${member.userId}` }}</strong><span>{{ member.voiceRole === 'speaker' ? 'Вещает' : 'Слушает' }}{{ member.online ? ' · онлайн' : '' }}</span></div>
                <span v-if="canModerate && member.role !== 'host' && member.userId !== user?.id" class="legacy-live-participant-actions">
                  <button
                    type="button"
                    :class="{ active: member.voiceRole === 'speaker' }"
                    :disabled="Boolean(voicePendingUserId || memberPendingUserId)"
                    @click="changeVoiceRole(member, member.voiceRole === 'speaker' ? 'listener' : 'speaker')"
                  >{{ voicePendingUserId === member.userId ? '…' : member.voiceRole === 'speaker' ? 'Забрать слово' : 'Дать слово' }}</button>
                  <button
                    type="button"
                    class="danger"
                    :disabled="Boolean(voicePendingUserId || memberPendingUserId)"
                    @click="removeMember(member)"
                  >{{ memberPendingUserId === member.userId ? '…' : 'Удалить' }}</button>
                </span>
                <span v-else-if="member.role === 'host'" class="legacy-live-host">Ведущий</span>
              </article>
              <p v-if="!onlineMembers.length">Подключённых участников пока нет.</p>
            </div>
          </section>
        </aside>
      </div>

      <div v-else class="legacy-live-ended">
        <img src="/icons/logo-cross.svg" alt="" width="44" height="58">
        <h3>{{ session.status === 'finished' ? 'Эфир завершён' : 'Эфир ещё не начался' }}</h3>
        <p>На странице молитвы можно посмотреть описание и время проведения.</p>
        <AppButton :to="`/sessions/${id}`">Открыть молитву</AppButton>
      </div>
    </section>
  </AppShell>
</template>

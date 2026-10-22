<script setup lang="ts">
import {
  finishPrayerSession,
  getMyPrayerSpeakerRequests,
  getPrayerSession,
  getPrayerSessionMembers,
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
const actionPending = ref(false)
const actionError = ref('')
const speakerRequestPending = ref(false)
const speakerRequestStatus = ref('')
let accessTimer: ReturnType<typeof setInterval> | undefined
let statusTimer: ReturnType<typeof setInterval> | undefined

const request = await useAsyncData(
  () => `prayer-live-${id.value}`,
  () => getPrayerSession(id.value, accessToken.value),
  { watch: [id, accessToken] },
)

const session = computed(() => request.data.value)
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

const loadLiveAccess = async (showPending = false) => {
  if (!accessToken.value || !isLive.value) return
  if (showPending) membersPending.value = true
  try {
    const [activeMembers, myRequests] = await Promise.all([
      canModerate.value ? getPrayerSessionMembers(accessToken.value, id.value) : Promise.resolve([]),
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

const refreshStatus = async () => {
  if (!session.value) return
  try {
    const latest = await getPrayerSession(id.value, accessToken.value)
    if (latest.status !== session.value.status) request.data.value = latest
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
  <AppShell title="Прямой эфир" active="broadcasts" :mobile-back-to="`/sessions/${id}`">
    <div v-if="request.pending.value" class="product-state"><span class="product-spinner" /> Открываем эфир…</div>
    <div v-else-if="request.error.value || !session" class="product-state product-state--error">
      <strong>Не удалось открыть эфир</strong>
      <span>{{ request.error.value?.message || 'Трансляция не найдена.' }}</span>
      <AppButton :to="`/sessions/${id}`" variant="secondary">К молитве</AppButton>
    </div>

    <section v-else class="live-room">
      <header class="live-room__header">
        <div>
          <NuxtLink :to="`/sessions/${id}`">← О молитве</NuxtLink>
          <p><span /> {{ isLive ? 'Сейчас в эфире' : 'Трансляция не активна' }}</p>
          <h2>{{ session.name }}</h2>
          <strong>{{ dateLabel }}</strong>
        </div>
        <AppButton v-if="isHost && isLive" variant="danger" :disabled="actionPending" @click="finish">
          {{ actionPending ? 'Завершаем…' : 'Завершить эфир' }}
        </AppButton>
      </header>

      <p v-if="actionError" class="product-message product-message--error" role="alert">{{ actionError }}</p>

      <div v-if="isLive" class="live-room__layout">
        <main class="live-room__studio">
          <div class="live-room__artwork" :class="{ 'live-room__artwork--empty': !session.coverUrl }">
            <img v-if="session.coverUrl" :src="session.coverUrl" :alt="`Обложка ${session.name}`">
            <img v-else src="/icons/logo-cross.svg" alt="" width="70" height="92">
            <div><span>{{ canSpeak ? 'Ведущий' : 'Слушатель' }}</span><strong>{{ session.name }}</strong></div>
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
          <div v-else class="live-room__login">
            <p>Войдите, чтобы слушать трансляцию и участвовать в молитве.</p>
            <AppButton to="/login">Войти и слушать</AppButton>
          </div>
        </main>

        <aside class="live-room__sidebar">
          <section class="live-room__about">
            <p>О трансляции</p>
            <h3>{{ session.prayer?.name || session.name }}</h3>
            <span>{{ session.description || 'Описание трансляции пока не добавлено.' }}</span>
            <blockquote>{{ session.prayer?.text || 'Текст молитвы не добавлен.' }}</blockquote>
            <AppButton
              v-if="authenticated && (joined || isHost) && !canSpeak && !canModerate"
              variant="secondary"
              :disabled="speakerRequestPending || speakerRequestStatus === 'pending'"
              @click="requestToSpeak"
            >{{ speakerRequestStatus === 'pending' ? 'Запрос на слово отправлен' : speakerRequestPending ? 'Отправляем…' : 'Попросить слово' }}</AppButton>
          </section>

          <PrayerNameChat
            :session-id="id"
            :access-token="accessToken"
            :authenticated="authenticated"
            :can-send="joined || isHost"
          />

          <section v-if="canModerate" class="live-room__participants">
            <header><div><p>Участники</p><h3>Управление эфиром</h3></div><span>{{ members.length }}</span></header>
            <p>Выдавайте слово подключённым участникам и возвращайте их в режим слушателя.</p>
            <div v-if="membersPending" class="live-room__participants-loading"><span class="product-spinner" /> Загружаем…</div>
            <div v-else class="live-room__participant-list">
              <article v-for="member in members" :key="member.userId">
                <span class="live-room__avatar">{{ (member.profile?.displayName || 'У').slice(0, 1) }}</span>
                <div><strong>{{ member.profile?.displayName || `Участник ${member.userId}` }}</strong><span>{{ member.voiceRole === 'speaker' ? 'Вещает' : 'Слушает' }}{{ member.online ? ' · онлайн' : '' }}</span></div>
                <button
                  v-if="member.role !== 'host'"
                  type="button"
                  :class="{ active: member.voiceRole === 'speaker' }"
                  :disabled="Boolean(voicePendingUserId)"
                  @click="changeVoiceRole(member, member.voiceRole === 'speaker' ? 'listener' : 'speaker')"
                >{{ voicePendingUserId === member.userId ? '…' : member.voiceRole === 'speaker' ? 'Забрать слово' : 'Дать слово' }}</button>
                <span v-else class="live-room__host-label">Ведущий</span>
              </article>
              <p v-if="!members.length">Подключённых участников пока нет.</p>
            </div>
          </section>
        </aside>
      </div>

      <div v-else class="live-room__ended">
        <img src="/icons/logo-cross.svg" alt="" width="44" height="58">
        <h3>{{ session.status === 'finished' ? 'Эфир завершён' : 'Эфир ещё не начался' }}</h3>
        <p>На странице молитвы можно посмотреть описание и время проведения.</p>
        <AppButton :to="`/sessions/${id}`">Открыть молитву</AppButton>
      </div>
    </section>
  </AppShell>
</template>

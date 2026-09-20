<script setup lang="ts">
import {
  finishPrayerSession,
  getPrayerSession,
  joinPrayerSession,
  leavePrayerSession,
  schedulePrayerSession,
  setPrayerSessionInterest,
  startPrayerSession,
} from '~/shared/api/prayer'
import { uploadPrayerCover } from '~/shared/api/media'

const route = useRoute()
const { accessToken, authenticated, user } = useAuth()
const id = computed(() => String(route.params.id))
const actionPending = ref(false)
const actionError = ref('')
const coverPending = ref(false)
const interested = ref(false)
const joined = ref(false)
const schedule = reactive({ plannedAt: '', plannedEndAt: '' })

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
            <AppButton v-if="session.status === 'scheduled' || session.status === 'live'" :disabled="actionPending" @click="toggleJoin">{{ joined ? 'Покинуть' : session.status === 'live' ? 'Присоединиться' : 'Вступить' }}</AppButton>
          </template>
          <AppButton v-if="isHost && session.status === 'scheduled'" :disabled="actionPending" @click="start">Начать эфир</AppButton>
          <AppButton v-if="isHost && session.status === 'live'" :disabled="actionPending" variant="danger" @click="finish">Завершить эфир</AppButton>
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
        <span aria-hidden="true">◉</span>
        <div><h3>Трансляция идёт</h3><p>{{ joined || isHost ? 'Вы подключены к молитвенной сессии.' : 'Присоединитесь, чтобы участвовать в молитве.' }}</p></div>
      </section>
    </section>
  </AppShell>
</template>

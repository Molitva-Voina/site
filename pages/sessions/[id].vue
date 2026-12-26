<script setup lang="ts">
import {
  deletePrayerSession,
  finishPrayerSession,
  getPrayerSession,
  joinPrayerSession,
  leavePrayerSession,
  schedulePrayerSession,
  updatePrayerSession,
  setPrayerSessionInterest,
  startPrayerSession,
} from '~/shared/api/prayer'
import { uploadPrayerCover } from '~/shared/api/media'

const route = useRoute()
const { accessToken, authenticated, user } = useAuth()
const { requireAuth } = useAuthRequired()
const id = computed(() => String(route.params.id))
const actionPending = ref(false)
const actionError = ref('')
const coverPending = ref(false)
const interested = ref(false)
const joined = ref(false)
const schedule = reactive({ tagIds: [] as number[], plannedAt: '', plannedEndAt: '' })
const deleteDialog = ref<HTMLDialogElement | null>(null)
const deleteReason = ref('')
const deletePending = ref(false)
let liveStatusTimer: ReturnType<typeof setInterval> | undefined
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
  && (session.value.capabilities?.edit || session.value.createdByUserId === user.value.id || session.value.me?.role === 'host'),
))
const tagEditor = useTagEditor()
watch(() => session.value?.id, () => { schedule.tagIds = [...(session.value?.tagIds ?? [])] }, { immediate: true })
async function editTags() {
  const item = session.value
  if (!isHost.value || !item || item.contentRevision == null || !accessToken.value) return false
  return tagEditor.value?.open({
    title: item.name, ids: item.tagIds,
    save: async ids => {
      const updated = await updatePrayerSession(accessToken.value!, item.id, { expectedRevision: item.contentRevision!, tagIds: ids })
      request.data.value = { ...item, ...updated }
      schedule.tagIds = [...ids]
    },
  })
}
const canDelete = computed(() => Boolean(session.value?.capabilities?.delete))
const approvalReady = computed(() => ['approved', 'waived'].includes(session.value?.approval?.status || ''))
const canStartNow = computed(() => session.value?.capabilities?.start === true)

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
    timeZone: 'Europe/Moscow',
  }).format(new Date(session.value.plannedAt))
})

const runAction = async (action: () => Promise<unknown>, options: { refreshOnError?: boolean } = {}) => {
  actionPending.value = true
  actionError.value = ''
  try {
    await action()
    await request.refresh()
  }
  catch (error) {
    if (options.refreshOnError) {
      await request.refresh().catch(() => undefined)
      if (session.value?.status === 'live') return
    }
    actionError.value = error instanceof Error ? error.message : 'Не удалось выполнить действие'
  }
  finally {
    actionPending.value = false
  }
}

const submitSchedule = () => {
  if (!validTags(schedule.tagIds) || !accessToken.value || session.value?.contentRevision == null) return
  return runAction(() => schedulePrayerSession(accessToken.value!, id.value, {
    tagIds: schedule.tagIds,
    expectedRevision: session.value!.contentRevision!,
    plannedAt: new Date(schedule.plannedAt).toISOString(),
    plannedEndAt: new Date(schedule.plannedEndAt).toISOString(),
  }))
}

const start = () => {
  if (!accessToken.value || session.value?.contentRevision == null) return
  return runAction(
    () => startPrayerSession(accessToken.value!, id.value, session.value!.contentRevision!),
    { refreshOnError: true },
  )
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

  if (!validTags(session.value.tagIds) && !(await editTags())) return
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

const refreshWhenStatusChanges = async () => {
  if (statusCheckPending || !session.value) return
  statusCheckPending = true
  try {
    const latest = await getPrayerSession(id.value, accessToken.value)
    request.data.value = latest
  }
  catch {
    // A background status check must not interrupt moderation or other page actions.
  }
  finally {
    statusCheckPending = false
  }
}

watch(session, (value) => {
  if (value?.status === 'live') {
    void navigateTo(`/live/${id.value}`, { replace: true })
    return
  }
  joined.value = value?.me?.status === 'active'
  interested.value = value?.interested === true
  if (liveStatusTimer) {
    clearInterval(liveStatusTimer)
    liveStatusTimer = undefined
  }
  if (value?.status === 'scheduled') {
    liveStatusTimer = setInterval(() => { void refreshWhenStatusChanges() }, 2500)
  }
}, { immediate: true })

onBeforeUnmount(() => {
  if (liveStatusTimer) clearInterval(liveStatusTimer)
})

useSeoMeta({
  title: () => `${session.value?.name || 'Молитвенная трансляция'} — Молитва воина Христова`,
  description: () => session.value?.description || undefined,
})
</script>

<template>
  <AppShell :title="session?.name || 'Трансляция'" active="broadcasts" mobile-back-to="/broadcasts">
    <CatalogTagDialog ref="tagEditor" />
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
          <CatalogTagLabels :ids="session.tagIds" />
          <p>{{ session.description || 'Описание трансляции пока не заполнено.' }}</p>
          <strong>{{ plannedLabel }}</strong>
        </div>
        <div class="session-hero__actions">
          <AppButton v-if="isHost && ['draft', 'scheduled'].includes(session.status)" variant="secondary" :disabled="actionPending || coverPending" @click="editTags">
            {{ session.tagIds?.length ? 'Изменить теги' : 'Назначить теги' }}
          </AppButton>
          <ShareLinkButton :path="`/sessions/${id}`" :title="session.name" />
          <AppButton v-if="!authenticated && session.status === 'scheduled'" @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы отметить участие в предстоящей молитве.', action: 'session-interest' })">Войти для участия</AppButton>
          <template v-else-if="!isHost">
            <AppButton v-if="session.status === 'scheduled'" :disabled="actionPending" variant="secondary" @click="toggleInterest">{{ interested ? 'Не ждать' : 'Буду участвовать' }}</AppButton>
          </template>
          <AppButton v-if="isHost && session.status === 'scheduled' && canStartNow" :disabled="actionPending || session.integration?.status === 'creating'" @click="start">{{ session.integration?.status === 'creating' ? 'Подготовка эфира…' : 'Начать сейчас' }}</AppButton>
          <span v-else-if="isHost && session.status === 'scheduled'" class="product-access-note">{{ approvalReady ? 'Эфир запустится автоматически в назначенное время' : 'Ожидает благословения' }}</span>
          <AppButton v-if="isHost && session.status === 'live'" :disabled="actionPending" variant="danger" @click="finish">Завершить эфир</AppButton>
          <AppButton v-if="canDelete" :disabled="actionPending || deletePending" variant="danger" @click="openDeleteDialog">Удалить молитву</AppButton>
        </div>
      </header>

      <p v-if="actionError" class="product-message product-message--error" role="alert">{{ actionError }}</p>

      <form v-if="isHost && session.status === 'draft'" class="session-panel product-form" @submit.prevent="submitSchedule">
        <header><p>управление</p><h3>Запланировать трансляцию</h3></header>
        <CatalogTagPicker v-model="schedule.tagIds" :disabled="actionPending" />
        <div class="product-form__row">
          <label><span>Начало</span><input v-model="schedule.plannedAt" type="datetime-local" required></label>
          <label><span>Окончание</span><input v-model="schedule.plannedEndAt" type="datetime-local" required></label>
        </div>
        <div class="product-form__actions"><AppButton type="submit" :disabled="actionPending || !validTags(schedule.tagIds) || !schedule.plannedAt || !schedule.plannedEndAt">{{ actionPending ? 'Сохраняем…' : 'Опубликовать расписание' }}</AppButton></div>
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
            <p>Эфир, звук и управление участниками теперь открываются на отдельной странице.</p>
          </div>
        </div>
        <AppButton :to="`/live/${id}`">Открыть прямой эфир</AppButton>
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

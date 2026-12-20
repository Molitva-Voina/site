<script setup lang="ts">
import { ApiError, type PrayerRequestDto } from '~/shared/api/types'
import {
  fulfillPrayerRequest,
  getCommunityPrayerRequestBatch,
  getPrayerRequestModerationQueue,
  reviewPrayerRequest,
} from '~/shared/api/community'

const { requireAuth } = useAuthRequired()

const props = withDefaults(defineProps<{
  groupId: string
  accessToken?: string | null
  canModerate?: boolean
  canFulfill?: boolean
}>(), { accessToken: null, canModerate: false, canFulfill: false })

const BATCH_SIZE = 10
const VISIBLE_REQUESTS = 2
const ROTATION_INTERVAL_MS = 12_000

const requestBatch = ref<PrayerRequestDto[]>([])
const visibleStart = ref(0)
const nextCursor = ref<string | null>(null)
const seenRequestIds = new Set<string>()
const pendingRequests = ref<PrayerRequestDto[]>([])
const loading = ref(true)
const rotating = ref(false)
const error = ref('')
const busyId = ref('')
const fulfillmentDialog = ref<HTMLDialogElement | null>(null)
const selectedRequest = ref<PrayerRequestDto | null>(null)
const fulfillmentError = ref('')
const fulfillmentMessage = ref('')
const rejectDialog = ref<HTMLDialogElement | null>(null)
const requestToReject = ref<PrayerRequestDto | null>(null)
const rejectionReason = ref('')
let rotationTimer: ReturnType<typeof setInterval> | null = null
let loadRun = 0

const visibleRequests = computed(() =>
  requestBatch.value.slice(visibleStart.value, visibleStart.value + VISIBLE_REQUESTS),
)

const formatDate = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Moscow',
}).format(new Date(value))

const requestPage = async (cursor?: string) => await getCommunityPrayerRequestBatch(
  props.groupId,
  { limit: BATCH_SIZE, ...(cursor ? { cursor } : {}) },
  props.accessToken,
)

const applyPage = (page: Awaited<ReturnType<typeof requestPage>>, preserveCurrent = false) => {
  const unseen = page.items.filter(request => !seenRequestIds.has(request.id))
  unseen.forEach(request => seenRequestIds.add(request.id))
  if (unseen.length || !preserveCurrent) {
    requestBatch.value = unseen
    visibleStart.value = 0
  }
  nextCursor.value = page.nextCursor
  return unseen.length > 0
}

const load = async () => {
  const currentRun = ++loadRun
  loading.value = true
  error.value = ''
  try {
    const [page, moderation] = await Promise.all([
      requestPage(),
      props.canModerate && props.accessToken
        ? getPrayerRequestModerationQueue(props.accessToken, props.groupId)
        : Promise.resolve([]),
    ])
    if (currentRun !== loadRun) return
    seenRequestIds.clear()
    applyPage(page)
    pendingRequests.value = moderation
  }
  catch (loadError) {
    if (currentRun !== loadRun) return
    error.value = loadError instanceof Error ? loadError.message : 'Не удалось загрузить прошения'
  }
  finally {
    if (currentRun === loadRun) loading.value = false
  }
}

const advanceRequests = async () => {
  if (loading.value || rotating.value || busyId.value || selectedRequest.value) return
  const currentRun = loadRun
  const nextStart = visibleStart.value + VISIBLE_REQUESTS
  if (nextStart < requestBatch.value.length) {
    visibleStart.value = nextStart
    return
  }

  rotating.value = true
  try {
    const cursor = nextCursor.value || undefined
    const page = await requestPage(cursor)
    if (currentRun !== loadRun || selectedRequest.value) return
    // After the last page, deliberately restart from the first one. Inside a
    // pass, IDs remain protected from early repeats.
    if (!cursor) seenRequestIds.clear()
    applyPage(page, true)
  }
  catch (rotationError) {
    if (currentRun === loadRun && !visibleRequests.value.length) {
      error.value = rotationError instanceof Error ? rotationError.message : 'Не удалось обновить прошения'
    }
  }
  finally {
    rotating.value = false
  }
}

const startRotation = () => {
  if (rotationTimer) clearInterval(rotationTimer)
  rotationTimer = setInterval(advanceRequests, ROTATION_INTERVAL_MS)
}

const confirmFulfillment = async (request: PrayerRequestDto) => {
  if (!props.canFulfill || !props.accessToken || busyId.value) return
  fulfillmentError.value = ''
  fulfillmentMessage.value = ''
  selectedRequest.value = request
  await nextTick()
  fulfillmentDialog.value?.showModal()
}

const fulfill = async () => {
  const request = selectedRequest.value
  if (!request || !props.canFulfill || !props.accessToken || busyId.value) return
  const currentRun = loadRun
  busyId.value = request.id
  fulfillmentError.value = ''
  try {
    await fulfillPrayerRequest(props.accessToken, props.groupId, request.id)
    if (currentRun !== loadRun) return
    fulfillmentMessage.value = 'Прошение удовлетворено. Автор получит уведомление.'
  }
  catch (cause) {
    if (currentRun !== loadRun) return
    if (cause instanceof ApiError && [404, 409].includes(cause.status)) {
      fulfillmentMessage.value = cause.status === 409
        ? 'Это прошение уже обработано. Список обновлён.'
        : 'Прошение или право подтверждения больше недоступно.'
    }
    else {
      fulfillmentError.value = cause instanceof Error ? cause.message : 'Не удалось сохранить решение'
      return
    }
  }
  finally { busyId.value = '' }
  fulfillmentDialog.value?.close()
  requestBatch.value = requestBatch.value.filter(item => item.id !== request.id)
  await load()
}

const performReview = async (request: PrayerRequestDto, approved: boolean, reason?: string) => {
  if (!props.accessToken || busyId.value) return
  busyId.value = request.id
  error.value = ''
  try {
    await reviewPrayerRequest(props.accessToken, props.groupId, request.id, approved, reason)
    pendingRequests.value = pendingRequests.value.filter(item => item.id !== request.id)
    if (approved) await load()
  }
  catch (reviewError) {
    error.value = reviewError instanceof Error ? reviewError.message : 'Не удалось промодерировать прошение'
  }
  finally {
    busyId.value = ''
  }
}

const review = async (request: PrayerRequestDto, approved: boolean) => {
  if (approved) return await performReview(request, true)
  requestToReject.value = request
  rejectionReason.value = ''
  rejectDialog.value?.showModal()
}

const closeRejectDialog = () => {
  if (busyId.value) return
  rejectDialog.value?.close()
  requestToReject.value = null
  rejectionReason.value = ''
}

const openPrayerRequest = async () => {
  const target = `/prayer-requests?community=${props.groupId}`
  if (props.accessToken) {
    await navigateTo(target)
    return
  }
  requireAuth({
    reason: 'Войдите или зарегистрируйтесь, чтобы попросить сообщество о молитве.',
    redirect: target,
    action: 'community-prayer-request',
  })
}

const rejectRequest = async () => {
  const request = requestToReject.value
  const reason = rejectionReason.value.trim()
  if (!request || !reason) return
  await performReview(request, false, reason)
  if (!error.value) closeRejectDialog()
}

watch(() => [props.groupId, props.accessToken, props.canModerate, props.canFulfill], () => {
  fulfillmentDialog.value?.close()
  selectedRequest.value = null
  fulfillmentMessage.value = ''
  void load()
}, { immediate: true })
onMounted(startRotation)
onBeforeUnmount(() => {
  if (rotationTimer) clearInterval(rotationTimer)
})
</script>

<template>
  <section class="community-prayer-requests" aria-labelledby="community-prayer-requests-title">
    <header>
      <div>
        <p>молитвенные прошения</p>
        <h2 id="community-prayer-requests-title">О чём просят помолиться</h2>
      </div>
      <AppButton @click="openPrayerRequest">Попросить о молитве</AppButton>
    </header>

    <p v-if="fulfillmentMessage" class="product-message" role="status">{{ fulfillmentMessage }}</p>
    <div v-if="loading" class="product-state"><span class="product-spinner" /> Загружаем прошения…</div>
    <p v-else-if="error" class="product-message product-message--error" role="alert">{{ error }}</p>
    <Transition v-else name="prayer-request-page" mode="out-in">
      <div
        v-if="visibleRequests.length"
        :key="visibleRequests.map(request => request.id).join('-')"
        class="community-prayer-requests__grid"
        aria-live="polite"
      >
        <article v-for="request in visibleRequests" :key="request.id">
          <span>☦</span>
          <p>{{ request.text }}</p>
          <time :datetime="request.createdAt">
            {{ formatDate(request.createdAt) }}<template v-if="props.canFulfill"> · № {{ request.id }}</template>
          </time>
          <AppButton v-if="props.canFulfill && props.accessToken && request.status === 'OPEN'"
            class="fulfill-button" variant="secondary" :disabled="Boolean(busyId)"
            @click="confirmFulfillment(request)">Удовлетворить прошение</AppButton>
        </article>
      </div>
      <div v-else key="empty" class="community-prayer-requests__empty">Открытых прошений пока нет. Вы можете оставить первое.</div>
    </Transition>

    <div v-if="props.canModerate && pendingRequests.length" class="community-prayer-requests__moderation">
      <header>
        <div>
          <p>требуют решения</p>
          <h3>На модерации · {{ pendingRequests.length }}</h3>
        </div>
      </header>
      <article v-for="request in pendingRequests" :key="request.id">
        <div>
          <strong>{{ request.requester?.displayName || 'Участник' }}</strong>
          <p>{{ request.text }}</p>
        </div>
        <div class="community-prayer-requests__actions">
          <AppButton variant="secondary" :disabled="Boolean(busyId)" @click="review(request, false)">Отклонить</AppButton>
          <AppButton :disabled="Boolean(busyId)" @click="review(request, true)">{{ busyId === request.id ? 'Сохраняем…' : 'Одобрить' }}</AppButton>
        </div>
      </article>
    </div>

    <dialog ref="fulfillmentDialog" class="product-dialog fulfillment-dialog" aria-labelledby="fulfillment-title"
      @cancel="busyId && $event.preventDefault()" @close="selectedRequest = null">
      <form class="product-form" @submit.prevent="fulfill">
        <header>
          <div>
            <p>Прошение № {{ selectedRequest?.id }}</p>
            <h2 id="fulfillment-title">Удовлетворить прошение?</h2>
          </div>
          <button type="button" aria-label="Закрыть" :disabled="Boolean(busyId)" @click="fulfillmentDialog?.close()">×</button>
        </header>
        <p class="fulfillment-topic">{{ selectedRequest?.text }}</p>
        <p>Прошение исчезнет из открытых. Автор получит уведомление на сайте и письмо, если у него включены почтовые уведомления.</p>
        <p v-if="fulfillmentError" class="product-message product-message--error" role="alert">{{ fulfillmentError }}</p>
        <footer>
          <AppButton variant="secondary" :disabled="Boolean(busyId)" @click="fulfillmentDialog?.close()">Отмена</AppButton>
          <AppButton type="submit" :disabled="Boolean(busyId)">{{ busyId ? 'Сохраняем…' : 'Подтвердить' }}</AppButton>
        </footer>
      </form>
    </dialog>

    <dialog ref="rejectDialog" class="product-dialog" aria-labelledby="reject-prayer-request-title">
      <form class="product-form" @submit.prevent="rejectRequest">
        <header>
          <div><p>решение модератора</p><h2 id="reject-prayer-request-title">Отклонить прошение</h2></div>
          <button type="button" aria-label="Закрыть" :disabled="Boolean(busyId)" @click="closeRejectDialog">×</button>
        </header>
        <p>{{ requestToReject?.text }}</p>
        <label>
          <span>Причина отклонения</span>
          <textarea v-model="rejectionReason" required maxlength="1000" rows="5" placeholder="Объясните решение автору прошения" />
        </label>
        <p v-if="error" class="product-message product-message--error" role="alert">{{ error }}</p>
        <footer>
          <AppButton type="button" variant="secondary" :disabled="Boolean(busyId)" @click="closeRejectDialog">Отмена</AppButton>
          <AppButton type="submit" variant="danger" :disabled="Boolean(busyId) || !rejectionReason.trim()">{{ busyId ? 'Сохраняем…' : 'Отклонить' }}</AppButton>
        </footer>
      </form>
    </dialog>
  </section>
</template>

<style scoped>
.community-prayer-requests { padding: clamp(1.25rem, 3vw, 2rem); border: 1px solid var(--border-default); border-radius: 1.5rem; background: var(--bg-surface); }
.community-prayer-requests > header, .community-prayer-requests__moderation > header { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; margin-bottom: 1.2rem; }
.community-prayer-requests header p { margin: 0 0 .3rem; color: var(--accent); font-size: .75rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
.community-prayer-requests h2, .community-prayer-requests h3 { margin: 0; }
.community-prayer-requests__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .85rem; }
.community-prayer-requests__grid .fulfill-button { align-self: end; justify-self: start; max-width: 100%; height: auto; min-height: 42px; white-space: normal; text-align: center; padding: .65rem .85rem; line-height: 1.3; }
.fulfillment-dialog header h2 { font-size: clamp(1.25rem, 4vw, 1.6rem); overflow-wrap: anywhere; }
.fulfillment-dialog p { margin: 0; line-height: 1.55; }
.fulfillment-dialog footer { flex-wrap: wrap; }
.fulfillment-topic { max-height: 35vh; padding: 1rem; overflow: auto; border-radius: .75rem; background: var(--bg-raised); font-weight: 600; overflow-wrap: anywhere; }
.community-prayer-requests__grid article { min-width: 0; overflow-wrap: anywhere; display: grid; gap: .65rem; min-height: 150px; padding: 1rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.community-prayer-requests__grid article > span { color: var(--accent); font-size: 1.5rem; }
.community-prayer-requests__grid p { margin: 0; font-size: 1.05rem; line-height: 1.55; }
.community-prayer-requests time { align-self: end; color: var(--text-secondary); font-size: .8rem; }
.community-prayer-requests__empty { padding: 1.5rem; border: 1px dashed var(--border-default); border-radius: 1rem; color: var(--text-secondary); text-align: center; }
.community-prayer-requests__moderation { margin-top: 1.5rem; padding-top: 1.5rem; border-top: 1px solid var(--border-default); }
.community-prayer-requests__moderation > article { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 0; border-top: 1px solid var(--border-default); }
.community-prayer-requests__moderation article p { margin: .35rem 0 0; }
.community-prayer-requests__actions { display: flex; flex-shrink: 0; gap: .6rem; }
.prayer-request-page-enter-active, .prayer-request-page-leave-active { transition: opacity .38s ease, transform .38s cubic-bezier(.22, .75, .22, 1); }
.prayer-request-page-enter-from { opacity: 0; transform: translateX(24px); }
.prayer-request-page-leave-to { opacity: 0; transform: translateX(-24px); }
@media (prefers-reduced-motion: reduce) { .prayer-request-page-enter-active, .prayer-request-page-leave-active { transition: none; } }
@media (max-width: 720px) { .community-prayer-requests > header, .community-prayer-requests__moderation > article { align-items: stretch; flex-direction: column; } .community-prayer-requests__grid { gap: .55rem; } .community-prayer-requests__grid article { min-width: 0; min-height: 138px; padding: .8rem; } .community-prayer-requests__grid p { overflow-wrap: anywhere; font-size: .92rem; line-height: 1.4; } .community-prayer-requests time { font-size: .72rem; } .community-prayer-requests__actions { width: 100%; } }
@media (max-width: 540px) {
  .community-prayer-requests__grid:has(.fulfill-button) { grid-template-columns: minmax(0, 1fr); }
  .community-prayer-requests__grid .fulfill-button { width: 100%; }
  .fulfillment-dialog .product-form { padding: 16px; }
  .fulfillment-dialog footer .app-button { flex: 1; padding-inline: .5rem; }
}
</style>

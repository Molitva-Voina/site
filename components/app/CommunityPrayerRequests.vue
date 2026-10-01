<script setup lang="ts">
import type { PrayerRequestDto } from '~/shared/api/types'
import {
  getCommunityPrayerRequests,
  getPrayerRequestModerationQueue,
  reviewPrayerRequest,
} from '~/shared/api/community'

const props = withDefaults(defineProps<{
  groupId: string
  accessToken?: string | null
  canModerate?: boolean
}>(), { accessToken: null, canModerate: false })

const openRequests = ref<PrayerRequestDto[]>([])
const pendingRequests = ref<PrayerRequestDto[]>([])
const loading = ref(true)
const error = ref('')
const busyId = ref('')
const rejectDialog = ref<HTMLDialogElement | null>(null)
const requestToReject = ref<PrayerRequestDto | null>(null)
const rejectionReason = ref('')

const formatDate = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Moscow',
}).format(new Date(value))

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    const [open, moderation] = await Promise.all([
      getCommunityPrayerRequests(props.groupId, props.accessToken),
      props.canModerate && props.accessToken
        ? getPrayerRequestModerationQueue(props.accessToken, props.groupId)
        : Promise.resolve([]),
    ])
    openRequests.value = open
    pendingRequests.value = moderation
  }
  catch (loadError) {
    error.value = loadError instanceof Error ? loadError.message : 'Не удалось загрузить прошения'
  }
  finally {
    loading.value = false
  }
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

const rejectRequest = async () => {
  const request = requestToReject.value
  const reason = rejectionReason.value.trim()
  if (!request || !reason) return
  await performReview(request, false, reason)
  if (!error.value) closeRejectDialog()
}

watch(() => [props.groupId, props.accessToken, props.canModerate], load, { immediate: true })
</script>

<template>
  <section class="community-prayer-requests" aria-labelledby="community-prayer-requests-title">
    <header>
      <div>
        <p>молитвенные прошения</p>
        <h2 id="community-prayer-requests-title">О чём просят помолиться</h2>
      </div>
      <AppButton :to="`/prayer-requests?community=${props.groupId}`">Попросить о молитве</AppButton>
    </header>

    <div v-if="loading" class="product-state"><span class="product-spinner" /> Загружаем прошения…</div>
    <p v-else-if="error" class="product-message product-message--error" role="alert">{{ error }}</p>
    <div v-else-if="openRequests.length" class="community-prayer-requests__grid">
      <article v-for="request in openRequests" :key="request.id">
        <span>☦</span>
        <p>{{ request.text }}</p>
        <time :datetime="request.createdAt">{{ formatDate(request.createdAt) }}</time>
      </article>
    </div>
    <div v-else class="community-prayer-requests__empty">Открытых прошений пока нет. Вы можете оставить первое.</div>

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
.community-prayer-requests__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: .85rem; }
.community-prayer-requests__grid article { display: grid; gap: .65rem; min-height: 150px; padding: 1rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.community-prayer-requests__grid article > span { color: var(--accent); font-size: 1.5rem; }
.community-prayer-requests__grid p { margin: 0; font-size: 1.05rem; line-height: 1.55; }
.community-prayer-requests time { align-self: end; color: var(--text-secondary); font-size: .8rem; }
.community-prayer-requests__empty { padding: 1.5rem; border: 1px dashed var(--border-default); border-radius: 1rem; color: var(--text-secondary); text-align: center; }
.community-prayer-requests__moderation { margin-top: 1.5rem; padding-top: 1.5rem; border-top: 1px solid var(--border-default); }
.community-prayer-requests__moderation > article { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 0; border-top: 1px solid var(--border-default); }
.community-prayer-requests__moderation article p { margin: .35rem 0 0; }
.community-prayer-requests__actions { display: flex; flex-shrink: 0; gap: .6rem; }
@media (max-width: 720px) { .community-prayer-requests > header, .community-prayer-requests__moderation > article { align-items: stretch; flex-direction: column; } .community-prayer-requests__actions { width: 100%; } }
</style>

<script setup lang="ts">
import type { PrayerRequestDto } from '~/shared/api/types'
import {
  getGlobalPrayerRequestModerationQueue,
  reviewPrayerRequest,
} from '~/shared/api/community'

const { accessToken, bootstrapped } = useAuth()
const { canModeratePrayerRequests } = useProductAccess()
const requests = ref<PrayerRequestDto[]>([])
const loading = ref(false)
const busyId = ref('')
const errorMessage = ref('')
const rejectDialog = ref<HTMLDialogElement | null>(null)
const selected = ref<PrayerRequestDto | null>(null)
const rejectionReason = ref('')

const load = async () => {
  if (!accessToken.value || !canModeratePrayerRequests.value) return
  loading.value = true
  errorMessage.value = ''
  try { requests.value = await getGlobalPrayerRequestModerationQueue(accessToken.value) }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить очередь прошений' }
  finally { loading.value = false }
}

const decide = async (request: PrayerRequestDto, approved: boolean, reason?: string) => {
  if (!accessToken.value || busyId.value) return
  busyId.value = request.id
  errorMessage.value = ''
  try {
    await reviewPrayerRequest(accessToken.value, request.group.id, request.id, approved, reason)
    requests.value = requests.value.filter(item => item.id !== request.id)
    rejectDialog.value?.close()
    selected.value = null
    rejectionReason.value = ''
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось сохранить решение' }
  finally { busyId.value = '' }
}

const openReject = (request: PrayerRequestDto) => {
  selected.value = request
  rejectionReason.value = ''
  rejectDialog.value?.showModal()
}

watch([accessToken, canModeratePrayerRequests], load, { immediate: true })
useSeoMeta({ title: 'Подтверждение прошений — Молитва воина Христова', robots: 'noindex,follow' })
</script>

<template>
  <AppShell title="Подтверждение прошений" active="moderation" mobile-back-to="/admin/moderation">
    <section v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> Восстанавливаем сессию…</section>
    <section v-else-if="!canModeratePrayerRequests" class="product-empty-state">
      <span aria-hidden="true">☦</span><h2>Недостаточно прав</h2><p>Очередь доступна модераторам прошений.</p>
    </section>
    <ModerationWorkspace
      v-else
      active-section="prayer-requests"
      eyebrow="общая очередь"
      title="Подтверждение прошений"
      description="Решение администратора равнозначно решению владельца сообщества."
    >
      <section class="review-page">
        <header class="moderation-section-header"><div><p>проверка публикаций</p><h3>Прошения на подтверждение</h3></div><AppButton variant="secondary" :disabled="loading" @click="load">Обновить</AppButton></header>
        <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
        <div v-if="loading" class="product-state"><span class="product-spinner" /> Загружаем очередь…</div>
        <div v-else-if="requests.length" class="review-list">
          <article v-for="request in requests" :key="request.id">
            <header><span>{{ request.group.name }}</span><small>{{ request.requester?.displayName || 'Участник' }}</small></header>
            <p>{{ request.text }}</p>
            <footer><AppButton variant="secondary" :disabled="Boolean(busyId)" @click="openReject(request)">Отклонить</AppButton><AppButton :disabled="Boolean(busyId)" @click="decide(request, true)">{{ busyId === request.id ? 'Сохраняем…' : 'Подтвердить' }}</AppButton></footer>
          </article>
        </div>
        <div v-else class="product-empty-state"><span aria-hidden="true">✓</span><h2>Очередь пуста</h2><p>Новых прошений на проверку нет.</p></div>
      </section>
    </ModerationWorkspace>

    <dialog ref="rejectDialog" class="product-dialog" aria-labelledby="reject-global-prayer-title">
      <form class="product-form" @submit.prevent="selected && decide(selected, false, rejectionReason.trim())">
        <header><div><p>решение</p><h2 id="reject-global-prayer-title">Отклонить прошение</h2></div><button type="button" aria-label="Закрыть" :disabled="Boolean(busyId)" @click="rejectDialog?.close()">×</button></header>
        <p>{{ selected?.text }}</p>
        <label><span>Причина</span><textarea v-model="rejectionReason" required maxlength="1000" rows="5" /></label>
        <footer><AppButton type="button" variant="secondary" :disabled="Boolean(busyId)" @click="rejectDialog?.close()">Отмена</AppButton><AppButton type="submit" variant="danger" :disabled="Boolean(busyId) || !rejectionReason.trim()">Отклонить</AppButton></footer>
      </form>
    </dialog>
  </AppShell>
</template>

<style scoped>
.review-page { min-width: 0; display: grid; gap: 1rem; }
.review-list { display: grid; gap: 1rem; }
.review-list article { display: grid; gap: 1rem; padding: 1.25rem; border: 1px solid var(--border-default); border-radius: 1.15rem; background: var(--bg-surface); }
.review-list article > header, .review-list article > footer { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.review-list article > header span { color: var(--accent); font-size: .75rem; font-weight: 800; text-transform: uppercase; }
.review-list article > header small { color: var(--text-secondary); }
.review-list article p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 1.05rem; line-height: 1.6; }
@media (max-width: 640px) { .review-list article > header, .review-list article > footer { align-items: stretch; flex-direction: column; } .review-list article > footer .app-button { width: 100%; } }
</style>

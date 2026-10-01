<script setup lang="ts">
import { decidePrayerApproval, listPrayerApprovals, type PrayerApprovalDto } from '~/shared/api/workspace'

const { accessToken, bootstrapped, bootstrapError, bootstrap } = useAuth()
const { canReviewPrayerSessions } = useProductAccess()
const approvals = ref<PrayerApprovalDto[]>([])
const pending = ref(false)
const busyId = ref('')
const errorMessage = ref('')
const rejectDialog = ref<HTMLDialogElement | null>(null)
const selected = ref<PrayerApprovalDto | null>(null)
const rejectionReason = ref('')

const load = async () => {
  if (!accessToken.value || !canReviewPrayerSessions.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    approvals.value = await listPrayerApprovals(accessToken.value)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить очередь'
  }
  finally {
    pending.value = false
  }
}

const decide = async (approval: PrayerApprovalDto, approved: boolean, reason?: string) => {
  if (!accessToken.value || busyId.value) return
  busyId.value = approval.session.id
  errorMessage.value = ''
  try {
    await decidePrayerApproval(accessToken.value, approval, approved, reason)
    approvals.value = approvals.value.filter(item => item.session.id !== approval.session.id)
    rejectDialog.value?.close()
    selected.value = null
    rejectionReason.value = ''
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось сохранить решение'
  }
  finally {
    busyId.value = ''
  }
}

const openReject = (approval: PrayerApprovalDto) => {
  selected.value = approval
  rejectionReason.value = ''
  rejectDialog.value?.showModal()
}

watch([accessToken, canReviewPrayerSessions], load, { immediate: true })
useSeoMeta({ title: 'Благословения молитв — Молитва Воина' })
</script>

<template>
  <AppShell title="Благословения" active="prayer-approvals">
    <section class="product-page" aria-labelledby="approvals-title">
      <header class="product-page__hero"><div><p>служебная очередь</p><h2 id="approvals-title">Заявки на молитвенные эфиры</h2><span>Проверьте содержание и примите решение до начала трансляции.</span></div><AppButton v-if="canReviewPrayerSessions" variant="secondary" :disabled="pending" @click="load">Обновить</AppButton></header>
      <div v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> {{ bootstrapError || 'Восстанавливаем сессию…' }} <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton></div>
      <div v-else-if="!canReviewPrayerSessions" class="product-empty-state"><span aria-hidden="true">✓</span><h2>Недостаточно прав</h2><p>Нужно право на рассмотрение заявок Prayer.</p></div>
      <p v-else-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем очередь…</div>
      <div v-else-if="canReviewPrayerSessions && approvals.length" class="workspace-list">
        <article v-for="approval in approvals" :key="approval.session.id">
          <div><p>{{ approval.session.urgency === 'sos' ? 'срочная заявка' : 'молитвенный эфир' }}</p><h3>{{ approval.session.name }}</h3><span>{{ approval.session.description || 'Описание не добавлено' }}</span></div>
          <div class="workspace-actions"><AppButton variant="secondary" :disabled="Boolean(busyId)" @click="openReject(approval)">Отклонить</AppButton><AppButton :disabled="Boolean(busyId)" @click="decide(approval, true)">{{ busyId === approval.session.id ? 'Сохраняем…' : 'Благословить' }}</AppButton></div>
        </article>
      </div>
      <div v-else-if="canReviewPrayerSessions && !pending" class="product-empty-state"><span aria-hidden="true">✓</span><h2>Очередь пуста</h2><p>Новых заявок на рассмотрение нет.</p></div>
    </section>

    <dialog ref="rejectDialog" class="product-dialog" aria-labelledby="reject-approval-title">
      <form class="product-form" @submit.prevent="selected && decide(selected, false, rejectionReason.trim())">
        <header><div><p>решение</p><h2 id="reject-approval-title">Отклонить заявку</h2></div><button type="button" aria-label="Закрыть" :disabled="Boolean(busyId)" @click="rejectDialog?.close()">×</button></header>
        <p>{{ selected?.session.name }}</p>
        <label><span>Причина</span><textarea v-model="rejectionReason" required maxlength="2000" rows="5" /></label>
        <footer><AppButton type="button" variant="secondary" :disabled="Boolean(busyId)" @click="rejectDialog?.close()">Отмена</AppButton><AppButton type="submit" variant="danger" :disabled="Boolean(busyId) || !rejectionReason.trim()">Отклонить</AppButton></footer>
      </form>
    </dialog>
  </AppShell>
</template>

<style scoped>
.workspace-list { display: grid; gap: 1rem; }
.workspace-list article { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.25rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.workspace-list article p { color: var(--accent); font-size: .72rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
.workspace-list article span { color: var(--text-secondary); }
.workspace-actions { display: flex; gap: .6rem; }
@media (max-width: 720px) { .workspace-list article { align-items: stretch; flex-direction: column; } .workspace-actions { width: 100%; } }
</style>

<script setup lang="ts">
import { decidePrayerApproval, listPrayerApprovals, type PrayerApprovalDto } from '~/shared/api/workspace'

const { accessToken, authenticated, bootstrapped, bootstrapError, bootstrap } = useAuth()
const { canReviewPrayerSessions, isAdministrator } = useProductAccess()
const route = useRoute()
const router = useRouter()
const selectedType = computed(() => route.query.type === '2' ? 'approved' : route.query.type === '3' ? 'rejected' : 'pending')
const selectedScope = computed<'community' | 'global'>(() => {
  if (route.query.scope === 'community') return 'community'
  if (route.query.scope === 'global') return 'global'
  return isAdministrator.value ? 'global' : 'community'
})
const approvals = ref<PrayerApprovalDto[]>([])
const pending = ref(false)
const busyId = ref('')
const errorMessage = ref('')
const rejectDialog = ref<HTMLDialogElement | null>(null)
const selected = ref<PrayerApprovalDto | null>(null)
const rejectionReason = ref('')

const nextCursor = ref<string | null>(null)
let generation = 0
const load = async (append = false) => {
  if (append && (!nextCursor.value || pending.value)) return
  const request = ++generation
  if (!append) {
    approvals.value = []
    nextCursor.value = null
    pending.value = false
  }
  if (!accessToken.value || !canReviewPrayerSessions.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    const page = await listPrayerApprovals(accessToken.value, selectedType.value, selectedScope.value, nextCursor.value ?? undefined)
    if (request !== generation) return
    const existing = new Set(approvals.value.map(item => item.session.id))
    approvals.value.push(...page.items.filter(item => !existing.has(item.session.id)))
    nextCursor.value = page.nextCursor
  }
  catch (error) {
    if (request === generation) errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить очередь'
  }
  finally {
    if (request === generation) pending.value = false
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

const selectType = (type: '1' | '2' | '3') => router.push({ query: { ...route.query, type } })
const selectScope = (scope: 'community' | 'global') => router.push({ query: { ...route.query, scope } })
const dateTime = (value?: string | null) => value ? new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : ''

watch([accessToken, canReviewPrayerSessions, selectedType, selectedScope], () => load(), { immediate: true })
useSeoMeta({ title: 'Благословения молитв — Молитва Воина' })
</script>

<template>
  <AppShell title="Запросы на молитву" breadcrumb="Список запросов" active="prayer-approvals">
    <section class="product-page" aria-labelledby="approvals-title">
      <h2 id="approvals-title" class="visually-hidden">Список запросов</h2>
      <div v-if="authenticated" class="legacy-request-tabs">
        <button type="button" :class="{ active: selectedType === 'pending' }" @click="selectType('1')">Новые</button>
        <button type="button" class="success" :class="{ active: selectedType === 'approved' }" @click="selectType('2')">Благословленные</button>
        <button type="button" class="danger" :class="{ active: selectedType === 'rejected' }" @click="selectType('3')">Отклоненные</button>
      </div>
      <div v-if="authenticated" class="legacy-request-tabs">
        <button type="button" :class="{ active: selectedScope === 'community' }" @click="selectScope('community')">Мои сообщества</button>
        <button type="button" :class="{ active: selectedScope === 'global' }" @click="selectScope('global')">Общая очередь</button>
      </div>
      <div v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> {{ bootstrapError || 'Восстанавливаем сессию…' }} <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton></div>
      <AuthRequiredState
        v-else-if="!authenticated"
        title="Войдите, чтобы открыть очередь запросов"
        description="Рассмотрение заявок доступно только авторизованным пользователям с соответствующим правом."
        action="prayer-approvals"
      />
      <div v-else-if="!canReviewPrayerSessions" class="product-empty-state"><span aria-hidden="true">✓</span><h2>Недостаточно прав</h2><p>Нужно право на рассмотрение заявок Prayer.</p></div>
      <p v-else-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="pending && !approvals.length" class="product-state"><span class="product-spinner" /> Загружаем очередь…</div>
      <div v-else-if="canReviewPrayerSessions && approvals.length" class="legacy-request-grid">
        <article v-for="approval in approvals" :key="approval.session.id" class="legacy-request-card">
          <header><span class="legacy-request-avatar">☦</span><div><p>Трансляция</p><h3>{{ approval.session.name }}</h3></div></header>
          <p>{{ approval.session.description || 'Описание не добавлено' }}</p>
          <table><tbody>
            <tr><td>ID:</td><td>{{ approval.session.id }}</td></tr>
            <tr><td>Молитва:</td><td>{{ approval.session.prayer?.name || 'Не выбрано' }}</td></tr>
            <tr><td>Дата создания:</td><td>{{ dateTime(approval.session.createdAt) }}</td></tr>
            <tr><td>Дата начала:</td><td>{{ dateTime(approval.session.plannedAt) }}</td></tr>
            <tr><td>Дата окончания:</td><td>{{ dateTime(approval.session.plannedEndAt) }}</td></tr>
            <tr><td>Причина отклонения:</td><td>{{ approval.reason || 'Не указано' }}</td></tr>
          </tbody></table>
          <div v-if="selectedType === 'pending'" class="legacy-request-actions"><button type="button" class="success" :disabled="Boolean(busyId)" @click="decide(approval, true)">Благословить</button><button type="button" class="danger" :disabled="Boolean(busyId)" @click="openReject(approval)">Отклонить</button></div>
        </article>
      </div>
      <div v-else-if="canReviewPrayerSessions && !pending && !nextCursor && !errorMessage" class="legacy-empty-row">Запросы не найдены.</div>
      <AppButton v-if="nextCursor" type="button" variant="secondary" :disabled="pending" @click="load(true)">
        {{ pending ? 'Загружаем…' : 'Показать ещё' }}
      </AppButton>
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

<script setup lang="ts">
import {
  assignSupportConversation,
  changeSupportStatus,
  getSupportConversation,
  listSupportQueue,
  replySupportConversation,
  type SupportConversationDto,
} from '~/shared/api/workspace'

const { accessToken, bootstrapped, bootstrapError, bootstrap } = useAuth()
const { canUseSupportWorkspace } = useProductAccess()
const conversations = ref<SupportConversationDto[]>([])
const selected = ref<SupportConversationDto | null>(null)
const pending = ref(false)
const actionPending = ref(false)
const errorMessage = ref('')
const reply = ref('')

const transitions: Record<string, string[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['WAITING_USER', 'RESOLVED', 'CLOSED'],
  WAITING_USER: ['IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: ['OPEN'],
}
const statusLabel = (status: string) => ({ OPEN: 'Новое', IN_PROGRESS: 'В работе', WAITING_USER: 'Ждём пользователя', RESOLVED: 'Решено', CLOSED: 'Закрыто' }[status] || status)

const load = async () => {
  if (!accessToken.value || !canUseSupportWorkspace.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    conversations.value = await listSupportQueue(accessToken.value)
    if (selected.value) selected.value = await getSupportConversation(accessToken.value, selected.value.id)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить обращения'
  }
  finally {
    pending.value = false
  }
}

const openConversation = async (conversation: SupportConversationDto) => {
  if (!accessToken.value) return
  actionPending.value = true
  errorMessage.value = ''
  try { selected.value = await getSupportConversation(accessToken.value, conversation.id) }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось открыть обращение' }
  finally { actionPending.value = false }
}

const assignToMe = async () => {
  if (!accessToken.value || !selected.value) return
  actionPending.value = true
  try { await assignSupportConversation(accessToken.value, selected.value.id); await load() }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось назначить обращение' }
  finally { actionPending.value = false }
}

const sendReply = async () => {
  const body = reply.value.trim()
  if (!accessToken.value || !selected.value || !body) return
  actionPending.value = true
  try { await replySupportConversation(accessToken.value, selected.value.id, body); reply.value = ''; await load() }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить ответ' }
  finally { actionPending.value = false }
}

const setStatus = async (status: string) => {
  if (!accessToken.value || !selected.value) return
  actionPending.value = true
  try { await changeSupportStatus(accessToken.value, selected.value.id, status); await load() }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось изменить статус' }
  finally { actionPending.value = false }
}

watch([accessToken, canUseSupportWorkspace], load, { immediate: true })
useSeoMeta({ title: 'Поддержка — Молитва Воина' })
</script>

<template>
  <AppShell title="Поддержка" active="support">
    <section class="product-page" aria-labelledby="support-title">
      <header class="product-page__hero"><div><p>служебный раздел</p><h2 id="support-title">Обращения пользователей</h2><span>Назначайте обращения, отвечайте и управляйте их статусом.</span></div><AppButton v-if="canUseSupportWorkspace" variant="secondary" :disabled="pending" @click="load">Обновить</AppButton></header>
      <div v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> {{ bootstrapError || 'Восстанавливаем сессию…' }} <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton></div>
      <div v-else-if="!canUseSupportWorkspace" class="product-empty-state"><span aria-hidden="true">?</span><h2>Недостаточно прав</h2><p>Раздел доступен специалистам поддержки.</p></div>
      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="canUseSupportWorkspace" class="support-workspace">
        <aside><div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем…</div><button v-for="item in conversations" v-else :key="item.id" type="button" :class="{ active: selected?.id === item.id }" @click="openConversation(item)"><strong>{{ item.title }}</strong><span>{{ statusLabel(item.status) }}</span></button><p v-if="!pending && !conversations.length">Обращений пока нет.</p></aside>
        <article v-if="selected" class="support-detail">
          <header><div><p>обращение #{{ selected.id }}</p><h3>{{ selected.title }}</h3><span>{{ statusLabel(selected.status) }}</span></div><AppButton variant="secondary" :disabled="actionPending" @click="assignToMe">Назначить мне</AppButton></header>
          <div class="support-messages"><div v-for="message in selected.messages || []" :key="message.id"><strong>Пользователь {{ message.senderUserId }}</strong><p>{{ message.body }}</p></div></div>
          <form @submit.prevent="sendReply"><label><span>Ответ</span><textarea v-model="reply" required maxlength="10000" rows="5" /></label><AppButton type="submit" :disabled="actionPending || !reply.trim()">Отправить</AppButton></form>
          <footer><span>Изменить статус:</span><AppButton v-for="status in transitions[selected.status] || []" :key="status" variant="secondary" :disabled="actionPending" @click="setStatus(status)">{{ statusLabel(status) }}</AppButton></footer>
        </article>
        <div v-else class="product-empty-state"><span aria-hidden="true">?</span><h2>Выберите обращение</h2></div>
      </div>
    </section>
  </AppShell>
</template>

<style scoped>
.support-workspace { display: grid; grid-template-columns: minmax(240px, 340px) minmax(0, 1fr); gap: 1rem; }
.support-workspace > aside, .support-detail { border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.support-workspace > aside { display: grid; align-content: start; overflow: hidden; }
.support-workspace > aside button { display: grid; gap: .3rem; padding: 1rem; border: 0; border-bottom: 1px solid var(--border-default); background: transparent; color: inherit; text-align: left; cursor: pointer; }
.support-workspace > aside button.active { background: rgba(197,165,90,.12); }
.support-workspace span { color: var(--text-secondary); }
.support-detail { display: grid; gap: 1rem; padding: 1.25rem; }
.support-detail > header, .support-detail > footer { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
.support-messages { display: grid; gap: .75rem; max-height: 420px; overflow: auto; }
.support-messages > div { padding: .9rem; border-radius: .8rem; background: var(--bg-surface); }
.support-detail form { display: grid; gap: .75rem; }
@media (max-width: 850px) { .support-workspace { grid-template-columns: 1fr; } }
</style>

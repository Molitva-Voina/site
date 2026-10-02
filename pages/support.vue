<script setup lang="ts">
import {
  assignSupportConversation,
  changeMySupportStatus,
  changeSupportStatus,
  createSupportConversation,
  getMySupportConversation,
  getSupportConversation,
  listMySupportConversations,
  listSupportQueue,
  replyMySupportConversation,
  replySupportConversation,
  type SupportConversationDto,
} from '~/shared/api/workspace'

const { accessToken, authenticated, bootstrapped, bootstrapError, bootstrap } = useAuth()
const { canUseSupportWorkspace } = useProductAccess()
const conversations = ref<SupportConversationDto[]>([])
const selected = ref<SupportConversationDto | null>(null)
const pending = ref(false)
const actionPending = ref(false)
const errorMessage = ref('')
const reply = ref('')
const createPending = ref(false)
const createForm = reactive({ title: '', body: '' })

const transitions: Record<string, string[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['WAITING_USER', 'RESOLVED', 'CLOSED'],
  WAITING_USER: ['IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: ['OPEN'],
}
const statusLabel = (status: string) => ({ OPEN: 'Новое', IN_PROGRESS: 'В работе', WAITING_USER: 'Ждём пользователя', RESOLVED: 'Решено', CLOSED: 'Закрыто' }[status] || status)

const load = async () => {
  if (!accessToken.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    conversations.value = canUseSupportWorkspace.value
      ? await listSupportQueue(accessToken.value)
      : await listMySupportConversations(accessToken.value)
    if (selected.value) {
      selected.value = canUseSupportWorkspace.value
        ? await getSupportConversation(accessToken.value, selected.value.id)
        : await getMySupportConversation(accessToken.value, selected.value.id)
    }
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
  try {
    selected.value = canUseSupportWorkspace.value
      ? await getSupportConversation(accessToken.value, conversation.id)
      : await getMySupportConversation(accessToken.value, conversation.id)
  }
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
  try {
    if (canUseSupportWorkspace.value) await replySupportConversation(accessToken.value, selected.value.id, body)
    else await replyMySupportConversation(accessToken.value, selected.value.id, body)
    reply.value = ''
    await load()
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить ответ' }
  finally { actionPending.value = false }
}

const createConversation = async () => {
  const title = createForm.title.trim()
  const body = createForm.body.trim()
  if (!accessToken.value || canUseSupportWorkspace.value || createPending.value || !title || !body) return
  createPending.value = true
  errorMessage.value = ''
  try {
    const created = await createSupportConversation(accessToken.value, { title, body })
    createForm.title = ''
    createForm.body = ''
    await load()
    await openConversation(created)
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось создать обращение' }
  finally { createPending.value = false }
}

const setMyStatus = async (reopen: boolean) => {
  if (!accessToken.value || !selected.value || canUseSupportWorkspace.value) return
  actionPending.value = true
  errorMessage.value = ''
  try {
    await changeMySupportStatus(accessToken.value, selected.value.id, reopen)
    await load()
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось изменить статус обращения' }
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
      <header class="product-page__hero"><div><p>{{ canUseSupportWorkspace ? 'служебный раздел' : 'помощь и обратная связь' }}</p><h2 id="support-title">{{ canUseSupportWorkspace ? 'Обращения пользователей' : 'Мои обращения' }}</h2><span>{{ canUseSupportWorkspace ? 'Назначайте обращения, отвечайте и управляйте их статусом.' : 'Задайте вопрос службе поддержки и следите за ответами в одном месте.' }}</span></div><AppButton v-if="authenticated" variant="secondary" :disabled="pending" @click="load">Обновить</AppButton></header>
      <div v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> {{ bootstrapError || 'Восстанавливаем сессию…' }} <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton></div>
      <div v-else-if="!authenticated" class="product-empty-state"><span aria-hidden="true">?</span><h2>Войдите, чтобы обратиться в поддержку</h2><p>История обращений доступна только в вашем аккаунте.</p><AppButton to="/login">Войти</AppButton></div>
      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <form v-if="authenticated && !canUseSupportWorkspace" class="support-create product-form" @submit.prevent="createConversation">
        <header><div><p>новое обращение</p><h3>Написать в поддержку</h3></div></header>
        <label><span>Тема</span><input v-model="createForm.title" required maxlength="200" placeholder="Кратко опишите вопрос"></label>
        <label><span>Сообщение</span><textarea v-model="createForm.body" required maxlength="10000" rows="5" placeholder="Расскажите подробнее, что произошло" /></label>
        <footer><AppButton type="submit" :disabled="createPending || !createForm.title.trim() || !createForm.body.trim()">{{ createPending ? 'Отправляем…' : 'Создать обращение' }}</AppButton></footer>
      </form>
      <div v-if="authenticated" class="support-workspace">
        <aside><div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем…</div><button v-for="item in conversations" v-else :key="item.id" type="button" :class="{ active: selected?.id === item.id }" @click="openConversation(item)"><strong>{{ item.title }}</strong><span>{{ statusLabel(item.status) }}</span></button><p v-if="!pending && !conversations.length">Обращений пока нет.</p></aside>
        <article v-if="selected" class="support-detail">
          <header><div><p>обращение #{{ selected.id }}</p><h3>{{ selected.title }}</h3><span>{{ statusLabel(selected.status) }}</span></div><AppButton v-if="canUseSupportWorkspace" variant="secondary" :disabled="actionPending" @click="assignToMe">Назначить мне</AppButton></header>
          <div class="support-messages"><div v-for="message in selected.messages || []" :key="message.id"><strong>Пользователь {{ message.senderUserId }}</strong><p>{{ message.body }}</p></div></div>
          <form v-if="selected.status !== 'CLOSED'" @submit.prevent="sendReply"><label><span>Ответ</span><textarea v-model="reply" required maxlength="10000" rows="5" /></label><AppButton type="submit" :disabled="actionPending || !reply.trim()">Отправить</AppButton></form>
          <footer v-if="canUseSupportWorkspace"><span>Изменить статус:</span><AppButton v-for="status in transitions[selected.status] || []" :key="status" variant="secondary" :disabled="actionPending" @click="setStatus(status)">{{ statusLabel(status) }}</AppButton></footer>
          <footer v-else><span>{{ selected.status === 'CLOSED' ? 'Вопрос остался?' : 'Обращение можно закрыть после решения вопроса.' }}</span><AppButton variant="secondary" :disabled="actionPending" @click="setMyStatus(selected.status === 'CLOSED')">{{ selected.status === 'CLOSED' ? 'Переоткрыть' : 'Закрыть обращение' }}</AppButton></footer>
        </article>
        <div v-else class="product-empty-state"><span aria-hidden="true">?</span><h2>Выберите обращение</h2></div>
      </div>
    </section>
  </AppShell>
</template>

<style scoped>
.support-workspace { display: grid; grid-template-columns: minmax(240px, 340px) minmax(0, 1fr); gap: 1rem; }
.support-create { max-width: 760px; }
.support-create footer { display: flex; justify-content: flex-end; }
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

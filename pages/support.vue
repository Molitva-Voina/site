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

const { accessToken, authenticated, bootstrapped, bootstrapError, bootstrap, user } = useAuth()
definePageMeta({ key: route => route.query.mine === '1' ? 'personal-support' : 'support' })
const route = useRoute()
const { canUseSupportWorkspace, isReligiousAccount } = useProductAccess()
const inSupportWorkspace = computed(() => canUseSupportWorkspace.value
  && !(isReligiousAccount.value && route.query.mine === '1'))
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
const memberName = (conversation: SupportConversationDto, userId?: string | null) => {
  if (!userId) return 'Не назначен'
  return conversation.members?.find(member => member.userId === userId)?.user?.displayName || 'Пользователь'
}
const senderLabel = (conversation: SupportConversationDto, senderUserId: string) =>
  senderUserId === conversation.createdByUserId
    ? memberName(conversation, senderUserId)
    : `${memberName(conversation, senderUserId)} · поддержка`
const dateTimeLabel = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
}).format(new Date(value))

const load = async () => {
  if (!accessToken.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    conversations.value = inSupportWorkspace.value
      ? await listSupportQueue(accessToken.value)
      : await listMySupportConversations(accessToken.value)
    if (selected.value) {
      selected.value = inSupportWorkspace.value
        ? await getSupportConversation(accessToken.value, selected.value.id)
        : await getMySupportConversation(accessToken.value, selected.value.id)
    }
    else if (!inSupportWorkspace.value && conversations.value[0]) {
      selected.value = await getMySupportConversation(accessToken.value, conversations.value[0].id)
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
    selected.value = inSupportWorkspace.value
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
    if (inSupportWorkspace.value) await replySupportConversation(accessToken.value, selected.value.id, body)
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
  if (!accessToken.value || inSupportWorkspace.value || createPending.value || !title || !body) return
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

const sendLegacySupport = async () => {
  const body = reply.value.trim()
  if (!accessToken.value || inSupportWorkspace.value || actionPending.value || !body) return
  actionPending.value = true
  errorMessage.value = ''
  try {
    if (selected.value && selected.value.status !== 'CLOSED') {
      await replyMySupportConversation(accessToken.value, selected.value.id, body)
    }
    else {
      const created = await createSupportConversation(accessToken.value, {
        title: 'Обращение в поддержку',
        body,
      })
      selected.value = created
    }
    reply.value = ''
    await load()
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить сообщение'
  }
  finally { actionPending.value = false }
}

const setMyStatus = async (reopen: boolean) => {
  if (!accessToken.value || !selected.value || inSupportWorkspace.value) return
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

watch([accessToken, inSupportWorkspace], load, { immediate: true })
useSeoMeta({ title: 'Поддержка — Молитва воина Христова' })
</script>

<template>
  <AppShell :title="inSupportWorkspace ? 'Поддержка' : 'Помощь'" breadcrumb="Поддержка пользователей" :active="inSupportWorkspace ? 'support' : 'help'">
    <section class="product-page">
      <div v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> {{ bootstrapError || 'Восстанавливаем сессию…' }} <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton></div>
      <AuthRequiredState
        v-else-if="!authenticated"
        title="Войдите, чтобы обратиться в поддержку"
        description="История обращений и отправка сообщений доступны только после входа в аккаунт."
        action="support"
      />
      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="authenticated && !inSupportWorkspace" class="legacy-support-chat">
        <div class="legacy-support-chat__messages">
          <div v-if="pending" class="legacy-loading">Загрузка…</div>
          <ul v-else>
            <li v-for="item in selected?.messages || []" :key="item.id" :class="{ right: item.senderUserId === user?.id }">
              <p>{{ item.body }}</p><small>{{ item.senderUserId === user?.id ? 'Мое сообщение' : 'Администрация' }}</small>
            </li>
          </ul>
        </div>
        <form @submit.prevent="sendLegacySupport"><input v-model="reply" required maxlength="500" autocomplete="off" placeholder="Введите Ваше сообщение..."><button type="submit" :disabled="actionPending || !reply.trim()">➤</button></form>
      </div>
      <div v-else-if="authenticated" class="support-workspace">
        <aside><div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем…</div><button v-for="item in conversations" v-else :key="item.id" type="button" :class="{ active: selected?.id === item.id }" @click="openConversation(item)"><strong>{{ item.title }}</strong><span>{{ memberName(item, item.createdByUserId) }} · {{ statusLabel(item.status) }}</span></button><p v-if="!pending && !conversations.length">Обращений пока нет.</p></aside>
        <article v-if="selected" class="support-detail">
          <header><div><p>обращение #{{ selected.id }}</p><h3>{{ selected.title }}</h3><span>{{ statusLabel(selected.status) }} · Автор: {{ memberName(selected, selected.createdByUserId) }} · Исполнитель: {{ memberName(selected, selected.assignedToUserId) }}</span></div><AppButton v-if="inSupportWorkspace && selected.status !== 'CLOSED' && !selected.assignedToUserId" variant="secondary" :disabled="actionPending" @click="assignToMe">Назначить мне</AppButton></header>
          <div class="support-messages"><div v-for="message in selected.messages || []" :key="message.id"><strong>{{ senderLabel(selected, message.senderUserId) }}</strong><p>{{ message.body }}</p><small>{{ dateTimeLabel(message.createdAt) }}</small></div></div>
          <form v-if="selected.status !== 'CLOSED'" @submit.prevent="sendReply"><label><span>Ответ</span><textarea v-model="reply" required maxlength="10000" rows="5" /></label><AppButton type="submit" :disabled="actionPending || !reply.trim()">Отправить</AppButton></form>
          <footer v-if="inSupportWorkspace"><span>Изменить статус:</span><AppButton v-for="status in transitions[selected.status] || []" :key="status" variant="secondary" :disabled="actionPending" @click="setStatus(status)">{{ statusLabel(status) }}</AppButton></footer>
          <footer v-else><span>{{ selected.status === 'CLOSED' ? 'Вопрос остался?' : 'Обращение можно закрыть после решения вопроса.' }}</span><AppButton variant="secondary" :disabled="actionPending" @click="setMyStatus(selected.status === 'CLOSED')">{{ selected.status === 'CLOSED' ? 'Переоткрыть' : 'Закрыть обращение' }}</AppButton></footer>
          <details v-if="inSupportWorkspace && selected.statusEvents?.length" class="support-history"><summary>История статусов</summary><ol><li v-for="event in selected.statusEvents" :key="event.id"><strong>{{ statusLabel(event.newStatus) }}</strong><span>{{ dateTimeLabel(event.createdAt) }} · {{ memberName(selected, event.actorUserId) }}</span></li></ol></details>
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
.support-messages small { color: var(--text-secondary); }
.support-history ol { display: grid; gap: .5rem; margin: .75rem 0 0; padding-left: 1.25rem; }
.support-history li { padding-left: .25rem; }
.support-history li span { display: block; font-size: .875rem; }
.support-detail form { display: grid; gap: .75rem; }
.legacy-support-chat { overflow: hidden; border: 1px solid #e9ebec; border-radius: 4px; background: #fff; }
.legacy-support-chat__messages { height: calc(100vh - 320px); min-height: 320px; overflow-y: auto; padding: 24px; background: #f7f8fa; }
.legacy-support-chat__messages ul { display: grid; gap: 18px; margin: 0; padding: 0; list-style: none; }
.legacy-support-chat__messages li { max-width: min(75%, 620px); }
.legacy-support-chat__messages li.right { justify-self: end; text-align: right; }
.legacy-support-chat__messages li p { display: inline-block; margin: 0; padding: 10px 14px; border-radius: 3px; background: #fff; color: #212529; text-align: left; box-shadow: 0 1px 2px rgb(56 65 74 / 12%); }
.legacy-support-chat__messages li.right p { background: #dff0e5; }
.legacy-support-chat__messages li small { display: block; margin-top: 5px; color: #b3b3b3; }
.legacy-support-chat > form { display: flex; gap: 10px; padding: 16px 20px; border-top: 1px solid #e9ebec; }
.legacy-support-chat > form input { min-width: 0; flex: 1; padding: 9px 12px; border: 1px solid #e9ebec; border-radius: 4px; background: #f3f6f9; }
.legacy-support-chat > form button { width: 42px; border: 0; border-radius: 4px; background: #0ab39c; color: #fff; }
@media (max-width: 850px) { .support-workspace { grid-template-columns: 1fr; } }
</style>

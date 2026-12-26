<script setup lang="ts">
import {
  getDirectConversation,
  listDirectConversations,
  listDirectMessages,
  markDirectConversationRead,
  openDirectConversation,
  sendDirectMessage,
  type DirectConversationDto,
  type DirectMessageDto,
} from '~/shared/api/messenger'

const route = useRoute()
const router = useRouter()
const { accessToken, user, authenticated, bootstrapped, bootstrap } = useAuth()
const conversations = ref<DirectConversationDto[]>([])
const selected = ref<DirectConversationDto | null>(null)
const messages = ref<DirectMessageDto[]>([])
const message = ref('')
const pending = ref(true)
const sending = ref(false)
const errorMessage = ref('')
const conversationElement = ref<HTMLElement | null>(null)
let pollTimer: ReturnType<typeof setInterval> | undefined

const otherMember = (conversation: DirectConversationDto) => conversation.members.find(member => member.userId !== user.value?.id)
const contactName = (conversation: DirectConversationDto) => otherMember(conversation)?.user?.displayName || 'Пользователь'
const contactAvatar = (conversation: DirectConversationDto) => otherMember(conversation)?.user?.avatarUrl || ''
const formatTime = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
}).format(new Date(value))

const scrollToBottom = async () => {
  await nextTick()
  if (conversationElement.value) conversationElement.value.scrollTop = conversationElement.value.scrollHeight
}

const mergeMessages = (incoming: DirectMessageDto[]) => {
  const known = new Set(messages.value.map(item => item.id))
  messages.value.push(...incoming.filter(item => !known.has(item.id)))
  messages.value.sort((left, right) => Number(left.id) - Number(right.id))
}

const selectConversation = async (conversation: DirectConversationDto, updateUrl = true) => {
  if (!accessToken.value) return
  selected.value = await getDirectConversation(accessToken.value, conversation.id)
  messages.value = await listDirectMessages(accessToken.value, conversation.id)
  await markDirectConversationRead(accessToken.value, conversation.id)
  if (updateUrl) {
    const recipientId = otherMember(selected.value)?.userId
    await router.replace({ query: recipientId ? { id: recipientId } : { conversation: conversation.id } })
  }
  await scrollToBottom()
}

const load = async () => {
  pending.value = true
  errorMessage.value = ''
  try {
    if (!bootstrapped.value) await bootstrap()
    if (!authenticated.value || !accessToken.value) {
      await navigateTo('/?login=1')
      return
    }
    conversations.value = await listDirectConversations(accessToken.value)
    const requestedUserId = typeof route.query.id === 'string' ? route.query.id : ''
    const requestedConversationId = typeof route.query.conversation === 'string' ? route.query.conversation : ''
    if (requestedUserId && requestedUserId !== user.value?.id) {
      const opened = await openDirectConversation(accessToken.value, requestedUserId)
      const existingIndex = conversations.value.findIndex(item => item.id === opened.id)
      if (existingIndex >= 0) conversations.value[existingIndex] = opened
      else conversations.value.unshift(opened)
      await selectConversation(opened, false)
    }
    else {
      const requested = conversations.value.find(item => item.id === requestedConversationId)
      const initial = requested || conversations.value[0]
      if (initial) await selectConversation(initial, false)
    }
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить чат'
  }
  finally {
    pending.value = false
  }
}

const poll = async () => {
  if (!selected.value || !accessToken.value || document.hidden) return
  try {
    const after = messages.value.at(-1)?.id
    const incoming = await listDirectMessages(accessToken.value, selected.value.id, after)
    if (!incoming.length) return
    mergeMessages(incoming)
    await markDirectConversationRead(accessToken.value, selected.value.id)
    await scrollToBottom()
  }
  catch {
    // Legacy chat also kept polling without replacing the page on a transient error.
  }
}

const submit = async () => {
  const body = message.value.trim()
  if (!body || !selected.value || !accessToken.value || sending.value) return
  sending.value = true
  errorMessage.value = ''
  try {
    const created = await sendDirectMessage(accessToken.value, selected.value.id, body)
    mergeMessages([created])
    message.value = ''
    await scrollToBottom()
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить сообщение'
  }
  finally {
    sending.value = false
  }
}

onMounted(async () => {
  await load()
  pollTimer = setInterval(poll, 5000)
})
onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})

useSeoMeta({ title: 'Чат с пользователем — Молитва воина Христова' })
</script>

<template>
  <AppShell title="Чат с пользователем" active="more">
    <p v-if="errorMessage" class="legacy-alert legacy-alert--error" role="alert">{{ errorMessage }}</p>
    <div v-if="pending" class="legacy-loading">Загрузка…</div>
    <div v-else-if="!conversations.length" class="legacy-card legacy-empty">
      У вас пока нет диалогов. Открыть чат можно из меню публикации пользователя.
    </div>
    <div v-else class="legacy-messenger">
      <aside class="legacy-messenger__contacts">
        <h2>Список контактов</h2>
        <button
          v-for="conversation in conversations"
          :key="conversation.id"
          type="button"
          :class="{ active: selected?.id === conversation.id }"
          @click="selectConversation(conversation)"
        >
          <img v-if="contactAvatar(conversation)" :src="contactAvatar(conversation)" alt="">
          <span v-else class="legacy-messenger__avatar">●</span>
          <span>{{ contactName(conversation) }}</span>
        </button>
      </aside>

      <section v-if="selected" class="legacy-messenger__chat">
        <header>
          <img v-if="contactAvatar(selected)" :src="contactAvatar(selected)" alt="">
          <span v-else class="legacy-messenger__avatar">●</span>
          <div><strong>{{ contactName(selected) }}</strong><small>Пользователь</small></div>
        </header>
        <div ref="conversationElement" class="legacy-messenger__messages">
          <ul>
            <li v-for="item in messages" :key="item.id" :class="{ right: item.senderUserId === user?.id }">
              <div class="legacy-messenger__bubble">{{ item.body }}</div>
              <div class="legacy-messenger__meta">
                <span>{{ item.senderUserId === user?.id ? 'Мое сообщение' : contactName(selected) }}</span>
                <time :datetime="item.createdAt">{{ formatTime(item.createdAt) }}</time>
              </div>
            </li>
          </ul>
        </div>
        <form class="legacy-messenger__composer" @submit.prevent="submit">
          <input v-model="message" maxlength="500" autocomplete="off" placeholder="Введите Ваше сообщение..." aria-label="Сообщение">
          <button type="submit" :disabled="sending || !message.trim()" aria-label="Отправить">➤</button>
        </form>
      </section>
    </div>
  </AppShell>
</template>

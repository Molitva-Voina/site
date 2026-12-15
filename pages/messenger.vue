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
const historyCursor = ref<string | null>(null)
const listCursor = ref<string | null>(null)
const loadingList = ref(false)
const loadingHistory = ref(false)
let lastReceived: string | undefined
const conversations = ref<DirectConversationDto[]>([])
const selected = ref<DirectConversationDto | null>(null)
const messages = ref<DirectMessageDto[]>([])
const drafts = reactive(new Map<string, { body: string }>())
const sendingTo = reactive(new Set<string>())
const message = computed({
  get: () => selected.value ? drafts.get(selected.value.id)?.body ?? '' : '',
  set: (body: string) => {
    if (selected.value) drafts.set(selected.value.id, { body })
  },
})
const pending = ref(true)
const sending = computed(() => Boolean(selected.value && sendingTo.has(selected.value.id)))
let current = new AbortController()
let polling: AbortSignal | undefined
let disposed = false
const active = (signal: AbortSignal, id: string) => !signal.aborted && selected.value?.id === id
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

const scrollToBottom = async (signal: AbortSignal) => {
  await nextTick()
  if (!signal.aborted && conversationElement.value) conversationElement.value.scrollTop = conversationElement.value.scrollHeight
}

const mergeMessages = (incoming: DirectMessageDto[]) => {
  const known = new Map(messages.value.map(item => [item.id, item]))
  for (const item of incoming) known.set(item.id, item)
  messages.value = [...known.values()].sort((a, b) => a.id.length - b.id.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

const selectConversation = async (conversation: DirectConversationDto, updateUrl = true) => {
  const token = accessToken.value
  if (!token || disposed) return
  current.abort()
  current = new AbortController()
  const { signal } = current
  const { id } = conversation
  selected.value = null
  messages.value = []
  historyCursor.value = null
  lastReceived = undefined
  errorMessage.value = ''
  try {
    const [details, initial] = await Promise.all([
      getDirectConversation(token, id, signal),
      listDirectMessages(token, id, undefined, signal),
    ])
    if (signal.aborted || details.id !== id) return
    selected.value = details
    mergeMessages(initial.items)
    lastReceived = messages.value.at(-1)?.id
    historyCursor.value = initial.nextCursor
    if (updateUrl) {
      const recipientId = otherMember(details)?.userId
      await router.replace({ query: recipientId ? { id: recipientId } : { conversation: id } })
    }
    if (!active(signal, id)) return
    await scrollToBottom(signal)
    if (active(signal, id)) await markDirectConversationRead(token, id, signal)
  }
  catch (error) {
    if (!signal.aborted) errorMessage.value = error instanceof Error ? error.message : 'Не удалось открыть чат'
  }
}

const load = async () => {
  pending.value = true
  const { signal } = current
  try {
    if (!bootstrapped.value) await bootstrap()
    if (signal.aborted) return
    if (!authenticated.value || !accessToken.value) {
      await navigateTo('/?login=1')
      return
    }
    const { items: list, nextCursor } = await listDirectConversations(accessToken.value, signal)
    if (signal.aborted) return
    conversations.value = list
    listCursor.value = nextCursor
    const requestedUserId = typeof route.query.id === 'string' ? route.query.id : ''
    const requestedConversationId = typeof route.query.conversation === 'string' ? route.query.conversation : ''
    if (requestedUserId && requestedUserId !== user.value?.id) {
      const opened = await openDirectConversation(accessToken.value, requestedUserId, signal)
      if (signal.aborted) return
      const existingIndex = conversations.value.findIndex(item => item.id === opened.id)
      if (existingIndex >= 0) conversations.value[existingIndex] = opened
      else conversations.value.unshift(opened)
      await selectConversation(opened, false)
    }
    else {
      const initial = requestedConversationId
        ? list.find(item => item.id === requestedConversationId) ?? await getDirectConversation(accessToken.value, requestedConversationId, signal)
        : list[0]
      if (signal.aborted) return
      if (initial) await selectConversation(initial, false)
    }
  }
  catch (error) {
    if (!signal.aborted) errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить чат'
  }
  finally {
    if (!disposed) pending.value = false
  }
}

const moreConversations = async () => {
  if (!listCursor.value || !accessToken.value || loadingList.value) return
  loadingList.value = true
  const { signal } = current
  try {
    const page = await listDirectConversations(accessToken.value, signal, listCursor.value)
    if (signal.aborted) return
    const known = new Set(conversations.value.map(row => row.id))
    conversations.value.push(...page.items.filter(row => !known.has(row.id)))
    listCursor.value = page.nextCursor
  }
  catch { if (!signal.aborted) errorMessage.value = 'Не удалось загрузить беседы' }
  finally { loadingList.value = false }
}

const olderMessages = async () => {
  const id = selected.value?.id
  if (!id || !accessToken.value || !historyCursor.value || loadingHistory.value) return
  const { signal } = current
  loadingHistory.value = true
  try {
    const page = await listDirectMessages(accessToken.value, id, undefined, signal, historyCursor.value)
    if (!active(signal, id)) return
    const el = conversationElement.value
    const offset = el ? el.scrollHeight - el.scrollTop : 0
    historyCursor.value = page.nextCursor
    mergeMessages(page.items)
    await nextTick()
    if (el && active(signal, id)) el.scrollTop = el.scrollHeight - offset
  }
  catch { if (!signal.aborted) errorMessage.value = 'Не удалось загрузить историю' }
  finally { loadingHistory.value = false }
}

const poll = async () => {
  const { signal } = current
  const id = selected.value?.id
  const token = accessToken.value
  if (!id || !token || document.hidden || polling === signal || signal.aborted) return
  polling = signal
  try {
    const el = conversationElement.value
    const follow = !el || el.scrollHeight - el.clientHeight - el.scrollTop < 50
    for (;;) {
      const page = await listDirectMessages(token, id, lastReceived, signal)
      if (!active(signal, id) || !page.items.length) return
      if (!lastReceived) historyCursor.value = page.nextCursor
      mergeMessages(page.items)
      const next = page.items.at(-1)!.id
      const more = lastReceived && page.nextCursor && next !== lastReceived
      lastReceived = next
      if (!more) break
    }
    if (follow && !loadingHistory.value) await scrollToBottom(signal)
    if (active(signal, id)) await markDirectConversationRead(token, id, signal)
  }
  catch {
    // The next poll retries a transient read failure.
  }
  finally {
    if (polling === signal) polling = undefined
  }
}

const submit = async () => {
  const body = message.value.trim()
  const id = selected.value?.id
  const { signal } = current
  if (!body || !id || !accessToken.value || sending.value || signal.aborted) return
  const submittedDraft = drafts.get(id)
  sendingTo.add(id)
  errorMessage.value = ''
  try {
    const created = await sendDirectMessage(accessToken.value, id, body)
    if (!disposed && drafts.get(id) === submittedDraft) drafts.delete(id)
    if (!active(signal, id)) return
    mergeMessages([created])
    await scrollToBottom(signal)
  }
  catch (error) {
    if (active(signal, id)) errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить сообщение'
  }
  finally {
    sendingTo.delete(id)
  }
}

onMounted(async () => {
  await load()
  if (!disposed) pollTimer = setInterval(poll, 5000)
})
onBeforeUnmount(() => {
  disposed = true
  current.abort()
  if (pollTimer) clearInterval(pollTimer)
})

useSeoMeta({ title: 'Чат с пользователем — Молитва Воина' })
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
        <button v-if="listCursor" type="button" :disabled="loadingList" @click="moreConversations">Ещё беседы</button>
      </aside>

      <section v-if="selected" class="legacy-messenger__chat">
        <header>
          <img v-if="contactAvatar(selected)" :src="contactAvatar(selected)" alt="">
          <span v-else class="legacy-messenger__avatar">●</span>
          <div><strong>{{ contactName(selected) }}</strong><small>Пользователь</small></div>
        </header>
        <div ref="conversationElement" class="legacy-messenger__messages">
          <button v-if="historyCursor" type="button" :disabled="loadingHistory" @click="olderMessages">Показать предыдущие сообщения</button>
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

<script setup lang="ts">
import { getPrayerSessionMessages, sendPrayerSessionMessage } from '~/shared/api/prayer'
import type { PrayerMessageDto, PrayerSessionMemberDto } from '~/shared/api/types'

const props = defineProps<{
  sessionId: string
  accessToken?: string | null
  authenticated: boolean
  canSend: boolean
  legacy?: boolean
  members?: PrayerSessionMemberDto[]
  currentUserId?: string | null
}>()

const MESSAGE_MAX_LENGTH = 500

const messages = ref<PrayerMessageDto[]>([])
const draft = ref('')
const pending = ref(false)
const loading = ref(true)
const errorMessage = ref('')
const validationMessage = ref('')
let pollTimer: ReturnType<typeof setInterval> | undefined

const mergeMessages = (incoming: PrayerMessageDto[]) => {
  const known = new Set(messages.value.map(message => message.id))
  messages.value.push(...incoming.filter(message => !known.has(message.id)))
}

const loadMessages = async (initial = false) => {
  try {
    const afterId = initial ? undefined : messages.value.at(-1)?.id
    mergeMessages(await getPrayerSessionMessages(props.sessionId, props.accessToken, afterId))
    errorMessage.value = ''
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось обновить имена'
  }
  finally {
    loading.value = false
  }
}

const send = async () => {
  if (!props.accessToken || !props.canSend || pending.value) return
  const messageText = draft.value.trim().replace(/\s+/gu, ' ')
  validationMessage.value = !messageText
    ? 'Введите сообщение'
    : [...messageText].length > MESSAGE_MAX_LENGTH
      ? `Сообщение должно быть не длиннее ${MESSAGE_MAX_LENGTH} символов`
      : ''
  if (validationMessage.value) return

  pending.value = true
  errorMessage.value = ''
  try {
    const message = await sendPrayerSessionMessage(
      props.accessToken,
      props.sessionId,
      messageText,
      crypto.randomUUID(),
    )
    mergeMessages([message])
    draft.value = ''
    validationMessage.value = ''
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось передать имя'
  }
  finally {
    pending.value = false
  }
}

const formatTime = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
}).format(new Date(value))

const authorName = (message: PrayerMessageDto) => props.members?.find(member => member.userId === message.authorUserId)?.profile?.displayName || 'Участник'
const authorAvatar = (message: PrayerMessageDto) => props.members?.find(member => member.userId === message.authorUserId)?.profile?.avatarUrl || ''

watch(() => props.sessionId, async () => {
  messages.value = []
  loading.value = true
  await loadMessages(true)
})

onMounted(() => {
  void loadMessages(true)
  pollTimer = setInterval(() => { void loadMessages() }, 4_000)
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <section v-if="legacy" class="legacy-translation-chat" aria-label="Чат трансляции">
    <div class="legacy-translation-chat__messages" role="log" aria-live="polite" aria-relevant="additions">
      <div v-if="loading" class="legacy-translation-chat__state"><span class="product-spinner" /> Загружаем сообщения…</div>
      <p v-else-if="!messages.length" class="legacy-translation-chat__state">Сообщений пока нет.</p>
      <article
        v-for="message in messages"
        :key="message.id"
        :class="{ 'legacy-translation-chat__message--own': message.authorUserId === currentUserId }"
      >
        <span v-if="message.authorUserId !== currentUserId" class="legacy-translation-chat__avatar">
          <img v-if="authorAvatar(message)" :src="authorAvatar(message)" alt="">
          <template v-else>{{ authorName(message).slice(0, 1) }}</template>
        </span>
        <div>
          <p>{{ message.body }}</p>
          <small><span v-if="message.authorUserId !== currentUserId">{{ authorName(message) }} · </span>{{ formatTime(message.createdAt) }}</small>
        </div>
      </article>
    </div>

    <form v-if="authenticated && canSend" class="legacy-translation-chat__input" @submit.prevent="send">
      <input
        v-model="draft"
        :maxlength="MESSAGE_MAX_LENGTH"
        autocomplete="off"
        placeholder="Введите Ваше сообщение..."
        :aria-invalid="Boolean(validationMessage)"
        @input="validationMessage = ''"
      >
      <button type="submit" :disabled="pending || !draft.trim()" aria-label="Отправить сообщение">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4 20-7Z" /><path d="M22 2 11 13" /></svg>
      </button>
    </form>
    <p v-else-if="authenticated" class="legacy-translation-chat__notice">Подключитесь к трансляции, чтобы написать сообщение.</p>
    <p v-else class="legacy-translation-chat__notice"><NuxtLink to="/login">Войдите</NuxtLink>, чтобы написать сообщение.</p>
    <p v-if="validationMessage || errorMessage" class="legacy-translation-chat__error" role="alert">{{ validationMessage || errorMessage }}</p>
  </section>

  <section v-else class="prayer-name-chat" aria-labelledby="prayer-name-chat-title">
    <header>
      <div>
        <p>Помолиться за</p>
        <h3 id="prayer-name-chat-title">Имена в молитве</h3>
      </div>
      <span>{{ messages.length }}</span>
    </header>

    <p class="prayer-name-chat__hint">Отправьте только имя одного человека. Просьбы и комментарии сюда не проходят.</p>

    <div class="prayer-name-chat__messages" role="log" aria-live="polite" aria-relevant="additions">
      <div v-if="loading" class="prayer-name-chat__state"><span class="product-spinner" /> Загружаем имена…</div>
      <p v-else-if="!messages.length" class="prayer-name-chat__state">Имен пока нет. Можно добавить первое.</p>
      <article v-for="message in messages" :key="message.id">
        <strong>{{ message.body }}</strong>
        <time :datetime="message.createdAt">{{ formatTime(message.createdAt) }}</time>
      </article>
    </div>

    <form v-if="authenticated && canSend" @submit.prevent="send">
      <label for="prayer-person-name">Имя человека</label>
      <div>
        <input
          id="prayer-person-name"
          v-model="draft"
          :maxlength="MESSAGE_MAX_LENGTH"
          autocomplete="off"
          placeholder="Например, Анна Петрова"
          :aria-invalid="Boolean(validationMessage)"
          :aria-describedby="validationMessage ? 'prayer-name-error' : 'prayer-name-help'"
          @input="validationMessage = ''"
        >
        <AppButton type="submit" :disabled="pending || !draft.trim()">
          {{ pending ? 'Проверяем…' : 'Передать' }}
        </AppButton>
      </div>
      <small id="prayer-name-help">До четырёх частей имени; допустимы дефис и апостроф.</small>
      <small v-if="validationMessage" id="prayer-name-error" class="prayer-name-chat__error" role="alert">{{ validationMessage }}</small>
    </form>
    <p v-else-if="authenticated" class="prayer-name-chat__notice">Подключитесь к трансляции, чтобы передать имя.</p>
    <p v-else class="prayer-name-chat__notice"><NuxtLink to="/login">Войдите</NuxtLink>, чтобы передать имя.</p>

    <p v-if="errorMessage" class="prayer-name-chat__error" role="alert">{{ errorMessage }}</p>
  </section>
</template>

<style scoped>
.prayer-name-chat { min-width: 0; padding: 22px; border: 1px solid var(--border-default); border-radius: 16px; background: var(--bg-surface); }
.prayer-name-chat > header { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.prayer-name-chat header p { color: var(--accent); font-size: 10px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
.prayer-name-chat h3 { margin-top: 5px; font-size: 25px; }
.prayer-name-chat header > span { min-width: 30px; height: 30px; display: grid; place-items: center; border-radius: 50%; background: rgba(197,165,90,.12); color: var(--accent); font-size: 11px; font-weight: 800; }
.prayer-name-chat__hint { margin-top: 10px; color: var(--text-secondary); font-size: 13px; line-height: 1.55; }
.prayer-name-chat__messages { max-height: 270px; display: flex; overflow-y: auto; flex-direction: column; gap: 7px; margin-top: 16px; }
.prayer-name-chat__messages article { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; border: 1px solid var(--border-default); border-radius: 10px; background: var(--bg-raised); }
.prayer-name-chat__messages strong { overflow-wrap: anywhere; font-family: 'EB Garamond', Georgia, serif; font-size: 18px; }
.prayer-name-chat__messages time { flex: none; color: var(--text-secondary); font-size: 10px; }
.prayer-name-chat__state { min-height: 72px; display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--text-secondary); font-size: 12px; text-align: center; }
.prayer-name-chat form { display: flex; flex-direction: column; gap: 7px; margin-top: 16px; }
.prayer-name-chat label { font-size: 11px; font-weight: 800; }
.prayer-name-chat form > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
.prayer-name-chat input { width: 100%; min-height: 44px; padding: 0 12px; border: 1px solid var(--border-default); border-radius: 9px; background: var(--bg-raised); color: var(--text-primary); font: inherit; }
.prayer-name-chat input:focus { border-color: var(--border-accent); outline: 2px solid color-mix(in srgb, var(--accent) 25%, transparent); }
.prayer-name-chat small { color: var(--text-secondary); font-size: 10px; line-height: 1.4; }
.prayer-name-chat__notice { margin-top: 16px; padding: 11px; border-radius: 9px; background: var(--bg-raised); color: var(--text-secondary); font-size: 12px; text-align: center; }
.prayer-name-chat__notice a { color: var(--accent); font-weight: 800; }
.prayer-name-chat__error { margin-top: 8px; color: #e78383 !important; font-size: 11px; line-height: 1.4; }
@media (max-width: 700px) {
  .prayer-name-chat { padding: 17px; border-radius: 14px; }
  .prayer-name-chat form > div { grid-template-columns: 1fr; }
}
</style>

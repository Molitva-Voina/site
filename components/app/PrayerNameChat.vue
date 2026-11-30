<script setup lang="ts">
import {
  banPrayerSessionMember,
  getPrayerSessionMessages,
  moderatePrayerSessionMessage,
  sendPrayerSessionMessage,
  updatePrayerChatSettings,
} from '~/shared/api/prayer'
import type { PrayerMessageDto, PrayerSessionMemberDto } from '~/shared/api/types'

const props = defineProps<{
  sessionId: string
  accessToken?: string | null
  authenticated: boolean
  canSend: boolean
  legacy?: boolean
  members?: PrayerSessionMemberDto[]
  currentUserId?: string | null
  freeText?: boolean
  canModerate?: boolean
  chatEnabled?: boolean
  slowModeSeconds?: number
}>()

const emit = defineEmits<{
  memberBanned: [userId: string]
  chatSettingsChanged: [settings: { enabled: boolean, slowModeSeconds: number }]
}>()
const { requireAuth } = useAuthRequired()

const MESSAGE_MAX_LENGTH = 500
const COMMON_PRAYER_NAMES = [
  'Александр', 'Алексей', 'Анастасия', 'Андрей', 'Анна', 'Антоний', 'Борис', 'Валентина',
  'Василий', 'Вера', 'Виктор', 'Владимир', 'Галина', 'Георгий', 'Даниил', 'Дарья', 'Димитрий',
  'Евгений', 'Екатерина', 'Елена', 'Елизавета', 'Иван', 'Ирина', 'Ксения', 'Любовь', 'Людмила',
  'Маргарита', 'Мария', 'Матфей', 'Михаил', 'Надежда', 'Наталия', 'Николай', 'Ольга', 'Павел',
  'Пётр', 'Роман', 'Сергий', 'София', 'Татиана', 'Феодор', 'Юлия',
]

const messages = ref<PrayerMessageDto[]>([])
const draft = ref('')
const names = ref<string[]>([])
const pending = ref(false)
const moderationPendingId = ref('')
const settingsPending = ref(false)
const loading = ref(true)
const errorMessage = ref('')
const validationMessage = ref('')
const suggestionsOpen = ref(false)
let pollTimer: ReturnType<typeof setInterval> | undefined

const ownSubmissionCount = computed(() => messages.value.filter(message => message.authorUserId === props.currentUserId).length)
const nameSubmissionLimitReached = computed(() => !props.freeText && ownSubmissionCount.value >= 2)
const nameSuggestions = computed(() => {
  const query = draft.value.trim().toLocaleLowerCase('ru-RU')
  if (!query || props.freeText) return []
  const selected = new Set(names.value.map(name => name.toLocaleLowerCase('ru-RU')))
  return COMMON_PRAYER_NAMES
    .filter(name => name.toLocaleLowerCase('ru-RU').startsWith(query) && !selected.has(name.toLocaleLowerCase('ru-RU')))
    .slice(0, 10)
})

const updateDraft = () => {
  validationMessage.value = ''
  suggestionsOpen.value = Boolean(draft.value.trim())
}

const chooseNameSuggestion = (name: string) => {
  draft.value = name
  suggestionsOpen.value = false
  addNamesFromDraft()
}

const addNamesFromDraft = () => {
  const incoming = draft.value.split(/[\n,;]+/u).map(value => value.trim().replace(/\s+/gu, ' ')).filter(Boolean)
  if (!incoming.length) return
  const known = new Set(names.value.map(value => value.toLocaleLowerCase('ru-RU')))
  for (const name of incoming) {
    if (names.value.length >= 10) break
    const key = name.toLocaleLowerCase('ru-RU')
    if (!known.has(key)) {
      names.value.push(name)
      known.add(key)
    }
  }
  draft.value = ''
  suggestionsOpen.value = false
  validationMessage.value = names.value.length > 10 ? 'Можно передать не более 10 имён' : ''
}

const removeName = (index: number) => names.value.splice(index, 1)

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
  if (!props.freeText && draft.value.trim()) addNamesFromDraft()
  const messageText = draft.value.trim().replace(/\s+/gu, ' ')
  validationMessage.value = props.freeText
    ? !messageText
      ? 'Введите сообщение'
      : [...messageText].length > MESSAGE_MAX_LENGTH
        ? `Сообщение должно быть не длиннее ${MESSAGE_MAX_LENGTH} символов`
        : ''
    : nameSubmissionLimitReached.value
      ? 'Имена уже передавались два раза за эту трансляцию'
      : !names.value.length
        ? 'Добавьте хотя бы одно имя'
        : ''
  if (validationMessage.value) return

  pending.value = true
  errorMessage.value = ''
  try {
    const message = await sendPrayerSessionMessage(
      props.accessToken,
      props.sessionId,
      props.freeText ? { text: messageText } : { names: [...names.value] },
      crypto.randomUUID(),
    )
    mergeMessages([message])
    draft.value = ''
    names.value = []
    validationMessage.value = ''
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось передать имя'
  }
  finally {
    pending.value = false
  }
}

const hideMessage = async (message: PrayerMessageDto) => {
  if (!props.accessToken || !props.canModerate || moderationPendingId.value) return
  moderationPendingId.value = message.id
  try {
    await moderatePrayerSessionMessage(props.accessToken, props.sessionId, message.id, 'hidden', 'Скрыто модератором эфира')
    messages.value = messages.value.filter(item => item.id !== message.id)
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось скрыть сообщение' }
  finally { moderationPendingId.value = '' }
}

const banAuthor = async (message: PrayerMessageDto) => {
  if (!props.accessToken || !props.canModerate || !message.authorUserId || moderationPendingId.value) return
  if (!confirm('Удалить участника из текущей трансляции?')) return
  moderationPendingId.value = message.id
  try {
    await banPrayerSessionMember(props.accessToken, props.sessionId, message.authorUserId, 'Удалён модератором эфира')
    messages.value = messages.value.filter(item => item.authorUserId !== message.authorUserId)
    emit('memberBanned', message.authorUserId)
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось удалить участника' }
  finally { moderationPendingId.value = '' }
}

const saveChatSettings = async (enabled: boolean, slowModeSeconds: number) => {
  if (!props.accessToken || !props.canModerate || settingsPending.value) return
  settingsPending.value = true
  errorMessage.value = ''
  try {
    const settings = await updatePrayerChatSettings(props.accessToken, props.sessionId, { enabled, slowModeSeconds })
    emit('chatSettingsChanged', settings)
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось изменить режим чата' }
  finally { settingsPending.value = false }
}

const changeSlowMode = (event: Event) => {
  const slowModeSeconds = Number((event.target as HTMLSelectElement).value)
  void saveChatSettings(props.chatEnabled !== false, slowModeSeconds)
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
          <small><NuxtLink v-if="message.authorUserId && message.authorUserId !== currentUserId" :to="`/users/${message.authorUserId}`">{{ authorName(message) }}</NuxtLink><span v-if="message.authorUserId && message.authorUserId !== currentUserId"> · </span>{{ formatTime(message.createdAt) }}</small>
          <div v-if="canModerate && message.authorUserId && message.authorUserId !== currentUserId" class="legacy-translation-chat__moderation">
            <button type="button" :disabled="Boolean(moderationPendingId)" @click="hideMessage(message)">Удалить сообщение</button>
            <button type="button" :disabled="Boolean(moderationPendingId)" @click="banAuthor(message)">Удалить участника</button>
          </div>
        </div>
      </article>
    </div>

    <div v-if="canModerate" class="legacy-translation-chat__settings" aria-label="Настройки чата">
      <button
        type="button"
        :class="{ active: chatEnabled !== false }"
        :disabled="settingsPending"
        @click="saveChatSettings(chatEnabled === false, slowModeSeconds || 0)"
      >{{ chatEnabled === false ? 'Открыть приём имён' : 'Закрыть приём имён' }}</button>
      <label>
        Медленный режим
        <select :value="slowModeSeconds || 0" :disabled="settingsPending" @change="changeSlowMode">
          <option :value="0">выключен</option>
          <option :value="15">15 секунд</option>
          <option :value="30">30 секунд</option>
          <option :value="60">1 минута</option>
          <option :value="120">2 минуты</option>
          <option :value="300">5 минут</option>
        </select>
      </label>
    </div>

    <form v-if="authenticated && canSend && (freeText || chatEnabled !== false)" class="legacy-translation-chat__input" :class="{ 'legacy-translation-chat__input--names': !freeText }" @submit.prevent="send">
      <template v-if="freeText">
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
      </template>
      <template v-else>
        <header><div><strong>Поминовение о здравии</strong><small>До 10 имён за один раз · осталось отправок: {{ Math.max(0, 2 - ownSubmissionCount) }}</small></div></header>
        <div v-if="names.length" class="legacy-prayer-name-list"><button v-for="(name, index) in names" :key="`${name}-${index}`" type="button" :disabled="pending" :aria-label="`Убрать имя ${name}`" @click="removeName(index)">{{ name }} <span aria-hidden="true">×</span></button></div>
        <div class="legacy-prayer-name-entry">
          <div class="legacy-prayer-name-autocomplete" @focusout="suggestionsOpen = false">
            <input v-model="draft" maxlength="120" autocomplete="off" placeholder="Введите имя" :disabled="pending || nameSubmissionLimitReached || names.length >= 10" @keydown.enter.prevent="addNamesFromDraft" @focus="suggestionsOpen = Boolean(draft.trim())" @input="updateDraft">
            <div v-if="suggestionsOpen && nameSuggestions.length" class="legacy-prayer-name-suggestions" role="listbox" aria-label="Подходящие имена">
              <button v-for="suggestion in nameSuggestions" :key="suggestion" type="button" role="option" @mousedown.prevent @click="chooseNameSuggestion(suggestion)">{{ suggestion }}</button>
            </div>
          </div>
          <button type="button" :disabled="pending || !draft.trim() || names.length >= 10" @click="addNamesFromDraft">+</button>
        </div>
        <button class="legacy-prayer-name-submit" type="submit" :disabled="pending || nameSubmissionLimitReached || (!names.length && !draft.trim())">{{ pending ? 'Проверяем…' : 'Передать имена' }}</button>
      </template>
    </form>
    <p v-else-if="authenticated && canSend && chatEnabled === false" class="legacy-translation-chat__notice">Ведущий временно закрыл приём имён.</p>
    <p v-else-if="authenticated" class="legacy-translation-chat__notice">Подключитесь к трансляции, чтобы написать сообщение.</p>
    <p v-else class="legacy-translation-chat__notice"><button type="button" class="translation-auth-link" @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы написать сообщение в эфире.', action: 'live-message' })">Войдите</button>, чтобы написать сообщение.</p>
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
    <p v-else class="prayer-name-chat__notice"><button type="button" class="translation-auth-link" @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы передать имя для молитвы.', action: 'live-message' })">Войдите</button>, чтобы передать имя.</p>

    <p v-if="errorMessage" class="prayer-name-chat__error" role="alert">{{ errorMessage }}</p>
  </section>
</template>

<style scoped>
.translation-auth-link { min-height: 44px; padding: 0 4px; border: 0; background: transparent; color: #405189; font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
.legacy-translation-chat__moderation { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.legacy-translation-chat__moderation button { padding: 3px 6px; border: 0; border-radius: 3px; background: #fde8e4; color: #f06548; font-size: 9px; cursor: pointer; }
.legacy-translation-chat__moderation button:first-child { background: #e2e5f1; color: #405189; }
.legacy-translation-chat__moderation button:disabled { opacity: .55; cursor: wait; }
.legacy-translation-chat__settings { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 24px; border-top: 1px solid #e9ebec; background: #f8f9fa; }
.legacy-translation-chat__settings button { min-height: 30px; padding: 5px 9px; border: 0; border-radius: 3px; background: #fde8e4; color: #f06548; font-size: 10px; cursor: pointer; }
.legacy-translation-chat__settings button.active { background: #daf4f0; color: #0ab39c; }
.legacy-translation-chat__settings label { display: flex; align-items: center; gap: 6px; color: #878a99; font-size: 10px; }
.legacy-translation-chat__settings select { min-height: 30px; padding: 3px 24px 3px 7px; border: 1px solid #ced4da; border-radius: 3px; background: #fff; color: #495057; font: inherit; }
.legacy-translation-chat__input--names { display: flex; flex-direction: column; align-items: stretch; gap: 9px; }
.legacy-translation-chat__input--names > header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.legacy-translation-chat__input--names > header div { display: grid; gap: 2px; }
.legacy-translation-chat__input--names > header strong { color: #495057; font-size: 12px; }
.legacy-translation-chat__input--names > header small { color: #878a99; font-size: 9px; }
.legacy-prayer-name-list { display: flex; flex-wrap: wrap; gap: 5px; }
.legacy-prayer-name-list button { width: auto !important; height: auto !important; min-height: 26px; display: inline-flex !important; gap: 5px; padding: 4px 8px !important; border-radius: 13px !important; background: #e2e5f1 !important; color: #405189 !important; font-size: 10px; }
.legacy-prayer-name-entry { display: grid; grid-template-columns: minmax(0, 1fr) 38px; gap: 8px; }
.legacy-prayer-name-autocomplete { position: relative; min-width: 0; }
.legacy-prayer-name-autocomplete > input { width: 100%; }
.legacy-prayer-name-suggestions { position: absolute; z-index: 8; right: 0; bottom: calc(100% + 4px); left: 0; display: grid; max-height: 220px; overflow-y: auto; border: 1px solid #ced4da; border-radius: 4px; background: #fff; box-shadow: 0 8px 22px rgb(0 0 0 / 16%); }
.legacy-prayer-name-suggestions button { width: 100% !important; height: auto !important; min-height: 34px; padding: 7px 10px !important; border: 0; border-bottom: 1px solid #eff1f3; border-radius: 0 !important; background: #fff !important; color: #495057 !important; font-size: 11px; text-align: left; }
.legacy-prayer-name-suggestions button:hover, .legacy-prayer-name-suggestions button:focus-visible { background: #f3f6f9 !important; color: #405189 !important; }
.legacy-prayer-name-entry button { width: 38px; height: 38px; border: 0; border-radius: 4px; background: #405189; color: #fff; cursor: pointer; }
.legacy-prayer-name-submit { width: 100% !important; min-height: 36px; height: auto !important; padding: 7px 12px !important; background: #0ab39c !important; font-size: 11px; }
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
  .legacy-translation-chat__settings { align-items: stretch; flex-direction: column; padding-inline: 12px; }
  .legacy-translation-chat__settings label { justify-content: space-between; }
  .prayer-name-chat { padding: 17px; border-radius: 14px; }
  .prayer-name-chat form > div { grid-template-columns: 1fr; }
}
</style>

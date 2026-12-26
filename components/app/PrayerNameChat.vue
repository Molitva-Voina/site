<script setup lang="ts">
import { MAX_PRAYER_NAMES, queuePrayerNames } from '~/shared/prayer-names'
import { ApiError } from '~/shared/api/types'
import { mountDropdown, revealDropdownItem } from '~/shared/dropdown'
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
const invalidName = ref(-1)
let lastAttempt: { key: string, id: string } | undefined
const nameList = ref<HTMLElement | null>(null)
const suggestionsOpen = ref(false)
const suggestionsId = useId()
const nameInput = ref<HTMLInputElement | null>(null)
const suggestions = ref<HTMLElement | null>(null)
const activeSuggestion = ref(-1)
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

const showSuggestions = computed(() => suggestionsOpen.value && nameSuggestions.value.length > 0)
const closeSuggestions = () => { suggestionsOpen.value = false }
watch(suggestions, (list, _, cleanup) => {
  if (list && nameInput.value) cleanup(mountDropdown(nameInput.value, list, closeSuggestions))
}, { flush: 'post' })
watch(nameSuggestions, () => {
  activeSuggestion.value = -1
  if (suggestions.value) suggestions.value.scrollTop = 0
})

const onNameKeydown = (event: KeyboardEvent) => {
  if (event.isComposing) return
  const key = event.key
  if (key === 'Escape' && showSuggestions.value) {
    event.preventDefault()
    event.stopPropagation()
    closeSuggestions()
  }
  else if (key === 'Enter') {
    event.preventDefault()
    if (event.repeat) return
    const name = nameSuggestions.value[activeSuggestion.value]
    if (showSuggestions.value && name) chooseNameSuggestion(name)
    else addNamesFromDraft()
  }
  else if ((key === 'ArrowDown' || key === 'ArrowUp') && nameSuggestions.value.length) {
    event.preventDefault()
    const last = nameSuggestions.value.length - 1
    const index = showSuggestions.value ? activeSuggestion.value : -1
    suggestionsOpen.value = true
    activeSuggestion.value = key === 'ArrowDown'
      ? Math.min(last, index + 1)
      : index < 0 ? last : Math.max(0, index - 1)
    nextTick(() => revealDropdownItem(suggestions.value, activeSuggestion.value))
  }
}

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
  if (pending.value || nameSubmissionLimitReached.value) return false
  const result = queuePrayerNames(names.value, draft.value)
  closeSuggestions()
  validationMessage.value = result.error
  if (result.error) return false
  names.value = result.names
  draft.value = ''
  nextTick(() => {
    if (nameList.value) nameList.value.scrollTop = nameList.value.scrollHeight
    nameInput.value?.focus()
  })
  return true
}

const pasteNames = (event: ClipboardEvent) => {
  const text = event.clipboardData?.getData('text')
  if (!text || !/[\n\r]/.test(text)) return
  event.preventDefault()
  const input = event.target as HTMLInputElement
  input.setRangeText(text.trim().replace(/[\n\r]+/gu, ', '), input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end')
  draft.value = input.value
  updateDraft()
}

const removeName = (index: number) => {
  names.value.splice(index, 1)
  if (index < invalidName.value) invalidName.value--
  else if (index === invalidName.value) invalidName.value = -1
  validationMessage.value = ''
  nextTick(() => nameInput.value?.focus())
}

const mergeMessages = (incoming: PrayerMessageDto[]) => {
  const known = new Set(messages.value.map(message => message.id))
  messages.value.push(...incoming.filter(message => !known.has(message.id)))
}

const loadMessages = async (initial = false) => {
  const sessionId = props.sessionId
  try {
    const afterId = initial ? undefined : messages.value.at(-1)?.id
    const incoming = await getPrayerSessionMessages(sessionId, props.accessToken, afterId)
    if (sessionId !== props.sessionId) return
    mergeMessages(incoming)
    errorMessage.value = ''
  }
  catch (error) {
    if (sessionId === props.sessionId) errorMessage.value = error instanceof Error ? error.message : 'Не удалось обновить имена'
  }
  finally {
    if (sessionId === props.sessionId) loading.value = false
  }
}

const send = async () => {
  if (!props.accessToken || !props.canSend || pending.value) return
  if (!props.freeText && (props.chatEnabled === false || (draft.value.trim() && !addNamesFromDraft()))) return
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
  invalidName.value = -1
  errorMessage.value = ''
  const sessionId = props.sessionId
  const payload = props.freeText ? { text: messageText } : { names: [...names.value] }
  const key = JSON.stringify([sessionId, props.currentUserId, payload])
  try {
    if (lastAttempt?.key !== key) lastAttempt = { key, id: crypto.randomUUID() }
    const message = await sendPrayerSessionMessage(props.accessToken, sessionId, payload, lastAttempt.id)
    if (sessionId !== props.sessionId) return
    lastAttempt = undefined
    mergeMessages([message])
    draft.value = ''
    names.value = []
    validationMessage.value = ''
  }
  catch (error) {
    if (sessionId !== props.sessionId) return
    validationMessage.value = error instanceof Error ? error.message : 'Не удалось отправить сообщение'
    const match = error instanceof ApiError && error.details[0]?.field?.match(/^names\[(\d+)\]$/)
    if (match) {
      invalidName.value = Number(match[1])
      nextTick(() => nameList.value?.children[invalidName.value]?.scrollIntoView({ block: 'nearest' }))
    }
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

const slowModeOptions = [
  { value: 0, label: 'выключен' },
  { value: 15, label: '15 секунд' },
  { value: 30, label: '30 секунд' },
  { value: 60, label: '1 минута' },
  { value: 120, label: '2 минуты' },
  { value: 300, label: '5 минут' },
]

const changeSlowMode = (slowModeSeconds: number) => {
  void saveChatSettings(props.chatEnabled !== false, slowModeSeconds)
}

const formatTime = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
}).format(new Date(value))

const authorName = (message: PrayerMessageDto) => props.members?.find(member => member.userId === message.authorUserId)?.profile?.displayName || 'Участник'
const authorAvatar = (message: PrayerMessageDto) => props.members?.find(member => member.userId === message.authorUserId)?.profile?.avatarUrl || ''

watch(() => [props.sessionId, props.currentUserId, props.freeText], () => {
  draft.value = ''
  names.value = []
  lastAttempt = undefined
  invalidName.value = -1
  validationMessage.value = ''
  closeSuggestions()
})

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
      <AppSelect
        label="Медленный режим"
        :model-value="slowModeSeconds || 0"
        :options="slowModeOptions"
        :disabled="settingsPending"
        @change="changeSlowMode"
      />
    </div>

    <form v-if="authenticated && canSend && (freeText || chatEnabled !== false)" class="legacy-translation-chat__input" :class="{ 'legacy-translation-chat__input--names': !freeText }" @submit.prevent="send">
      <template v-if="freeText">
        <input
          v-model="draft"
          :maxlength="MESSAGE_MAX_LENGTH"
          :disabled="pending"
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
        <header>
          <div>
            <strong>Поминовение о здравии</strong>
            <small>До 10 имён за один раз · осталось отправок {{ Math.max(0, 2 - ownSubmissionCount) }}</small>
          </div>
          <strong aria-live="polite">{{ names.length }} из {{ MAX_PRAYER_NAMES }}</strong>
        </header>
        <div v-if="names.length" ref="nameList" class="legacy-prayer-name-list">
          <button v-for="(name, index) in names" :key="name" type="button" :disabled="pending"
            :class="{ invalid: index === invalidName }" :aria-label="'Убрать имя ' + name" @click="removeName(index)">
            {{ name }} <span aria-hidden="true">×</span>
          </button>
        </div>
        <div class="legacy-prayer-name-entry">
          <div class="legacy-prayer-name-autocomplete">
            <input
              ref="nameInput"
              v-model="draft"
              enterkeyhint="next"
              @paste="pasteNames"
              autocomplete="off"
              placeholder="Введите имя"
              role="combobox"
              aria-label="Введите имя"
              aria-autocomplete="list"
              :aria-expanded="showSuggestions"
              :aria-controls="showSuggestions ? suggestionsId : undefined"
              :aria-activedescendant="showSuggestions && activeSuggestion >= 0 ? `${suggestionsId}-${activeSuggestion}` : undefined"
              :disabled="pending || nameSubmissionLimitReached || names.length >= MAX_PRAYER_NAMES"
              @keydown="onNameKeydown"
              @focus="suggestionsOpen = Boolean(draft.trim())"
              @input="updateDraft"
            >
            <div
              v-if="showSuggestions"
              :id="suggestionsId"
              ref="suggestions"
              class="app-dropdown__panel"
              popover="manual"
              role="listbox"
              aria-label="Подходящие имена"
              @mousedown.prevent
            >
              <div
                v-for="(suggestion, index) in nameSuggestions"
                :id="`${suggestionsId}-${index}`"
                :key="suggestion"
                role="option"
                :class="{ active: index === activeSuggestion }"
                @click.stop="chooseNameSuggestion(suggestion)"
              >{{ suggestion }}</div>
            </div>
          </div>
          <button type="button" :disabled="pending || !draft.trim() || names.length >= MAX_PRAYER_NAMES" @click="addNamesFromDraft">Добавить</button>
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

    <p v-if="!freeText" class="prayer-name-chat__hint">Добавьте до 10 имён. Просьбы и комментарии сюда не проходят.</p>

    <div class="prayer-name-chat__messages" role="log" aria-live="polite" aria-relevant="additions">
      <div v-if="loading" class="prayer-name-chat__state"><span class="product-spinner" /> Загружаем имена…</div>
      <p v-else-if="!messages.length" class="prayer-name-chat__state">Имен пока нет. Можно добавить первое.</p>
      <article v-for="message in messages" :key="message.id">
        <strong>{{ message.body }}</strong>
        <time :datetime="message.createdAt">{{ formatTime(message.createdAt) }}</time>
      </article>
    </div>

    <form v-if="authenticated && canSend && (freeText || chatEnabled !== false)" @submit.prevent="send">
      <label for="prayer-person-name">{{ freeText ? 'Сообщение' : 'Имена (' + names.length + ' из 10)' }}</label>
      <div v-if="!freeText && names.length" ref="nameList" class="legacy-prayer-name-list">
        <button v-for="(name, index) in names" :key="name" type="button" :disabled="pending"
          :class="{ invalid: index === invalidName }" :aria-label="'Убрать имя ' + name" @click="removeName(index)">{{ name }} ×</button>
      </div>
      <div>
        <input id="prayer-person-name" ref="nameInput" v-model="draft" :disabled="pending || nameSubmissionLimitReached || names.length >= MAX_PRAYER_NAMES"
          :maxlength="freeText ? MESSAGE_MAX_LENGTH : undefined" autocomplete="off" :aria-invalid="Boolean(validationMessage)"
          @input="updateDraft" @keydown="!freeText && onNameKeydown($event)" @paste="!freeText && pasteNames($event)">
        <AppButton v-if="!freeText" type="button" :disabled="pending || !draft.trim()" @click="addNamesFromDraft">Добавить</AppButton>
      </div>
      <AppButton type="submit" :disabled="pending || nameSubmissionLimitReached || (!names.length && !draft.trim())">
        {{ pending ? 'Отправляем…' : freeText ? 'Отправить' : 'Передать имена' }}
      </AppButton>
      <small v-if="validationMessage" class="prayer-name-chat__error" role="alert">{{ validationMessage }}</small>
    </form>
    <p v-else-if="authenticated && canSend" class="prayer-name-chat__notice">Ведущий временно закрыл приём имён.</p>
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
.legacy-translation-chat__settings > button { min-height: 30px; padding: 5px 9px; border: 0; border-radius: 3px; background: #fde8e4; color: #f06548; font-size: 10px; cursor: pointer; }
.legacy-translation-chat__settings > button.active { background: #daf4f0; color: #0ab39c; }
.legacy-translation-chat__settings .catalog-select { display: flex; align-items: center; gap: 6px; color: #495057; font-size: 11px; }
.legacy-translation-chat__input--names { display: flex; flex-direction: column; align-items: stretch; gap: 9px; }
.legacy-translation-chat__input--names > header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.legacy-translation-chat__input--names > header div { display: grid; gap: 2px; }
.legacy-translation-chat__input--names > header strong { color: #495057; font-size: 12px; }
.legacy-translation-chat__input--names > header small { color: #626879; font-size: 11px; }
.legacy-translation-chat__input--names > header > strong { white-space: nowrap; }
.legacy-prayer-name-list { max-height: 114px; overflow-y: auto; display: flex; flex-wrap: wrap; gap: 5px; }
.legacy-prayer-name-list button.invalid { outline: 2px solid #b52e28; outline-offset: -2px; }
.legacy-prayer-name-list button { max-width: 100%; overflow-wrap: anywhere; border: 0; cursor: pointer; width: auto !important; height: auto !important; min-height: 32px; align-items: center; display: inline-flex !important; gap: 5px; padding: 4px 8px !important; border-radius: 13px !important; background: #e2e5f1 !important; color: #405189 !important; font-size: 12px; }
.legacy-prayer-name-entry { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
.legacy-prayer-name-autocomplete { position: relative; min-width: 0; }
.legacy-prayer-name-autocomplete > input { width: 100%; }
.legacy-prayer-name-entry button { width: auto; padding: 0 12px; font-size: 12px; height: 38px; border: 0; border-radius: 4px; background: #405189; color: #fff; cursor: pointer; }
.legacy-prayer-name-submit { width: 100% !important; min-height: 36px; height: auto !important; padding: 7px 12px !important; background: #0ab39c !important; font-size: 13px; }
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
.prayer-name-chat form > div:not(.legacy-prayer-name-list) { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
.prayer-name-chat input { width: 100%; min-height: 44px; padding: 0 12px; border: 1px solid var(--border-default); border-radius: 9px; background: var(--bg-raised); color: var(--text-primary); font: inherit; }
.prayer-name-chat input:focus { border-color: var(--border-accent); outline: 2px solid color-mix(in srgb, var(--accent) 25%, transparent); }
.prayer-name-chat small { color: var(--text-secondary); font-size: 10px; line-height: 1.4; }
.prayer-name-chat__notice { margin-top: 16px; padding: 11px; border-radius: 9px; background: var(--bg-raised); color: var(--text-secondary); font-size: 12px; text-align: center; }
.prayer-name-chat__notice a { color: var(--accent); font-weight: 800; }
.prayer-name-chat__error { margin-top: 8px; color: #e78383 !important; font-size: 11px; line-height: 1.4; }
@media (max-width: 700px) {
  .legacy-translation-chat__settings { align-items: stretch; flex-direction: column; padding-inline: 12px; }
  .legacy-translation-chat__settings .catalog-select { justify-content: space-between; }
  .prayer-name-chat { padding: 17px; border-radius: 14px; }
  .prayer-name-chat form > div:not(.legacy-prayer-name-list) { grid-template-columns: 1fr; }
}
</style>

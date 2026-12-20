<script setup lang="ts">
import type { CommunityDetail } from '~/shared/types/community'
import type { CommunityMemberDto, CommunityPostDto, WeeklySchedulePayload } from '~/shared/api/types'
import { createCommunityInvitation } from '~/shared/api/community'

const props = withDefaults(defineProps<{
  community: CommunityDetail
  isOwner?: boolean
  canPost?: boolean
  canCreatePrayer?: boolean
  canEditSchedule?: boolean
  canManageSettings?: boolean
  canModeratePrayerRequests?: boolean
  isMember?: boolean
  authenticated?: boolean
  membershipLabel?: string
  posts?: CommunityPostDto[]
  members?: CommunityMemberDto[]
  membersPending?: boolean
  publishingMemberPendingId?: string
  prayerMemberPendingId?: string
  scheduleMemberPendingId?: string
  settingsMemberPendingId?: string
  actionPending?: boolean
  postPending?: boolean
  postSaveVersion?: number
  deletingPostId?: string
  postDeleteVersion?: number
  currentUserId?: string
  accessToken?: string | null
  canDeleteAnyPost?: boolean
  canHardDeletePost?: boolean
  canModerateAnyPost?: boolean
  canModeratePostComments?: boolean
  canModerateGroup?: boolean
  communityModerationPending?: boolean
  commentVisibilityPendingId?: string
  coverPending?: boolean
  communityPending?: boolean
  communityDeletePending?: boolean
  communitySaveVersion?: number
  settingsPending?: boolean
  settingsSaveVersion?: number
  actionError?: string
  schedulePending?: boolean
  scheduleSaveVersion?: number
  scheduleLoadError?: string
}>(), {
  isOwner: false,
  canPost: false,
  canCreatePrayer: false,
  canEditSchedule: false,
  canManageSettings: false,
  canModeratePrayerRequests: false,
  isMember: false,
  authenticated: false,
  membershipLabel: 'Открытое сообщество',
  posts: () => [],
  members: () => [],
  membersPending: false,
  publishingMemberPendingId: '',
  prayerMemberPendingId: '',
  scheduleMemberPendingId: '',
  settingsMemberPendingId: '',
  actionPending: false,
  postPending: false,
  postSaveVersion: 0,
  deletingPostId: '',
  postDeleteVersion: 0,
  currentUserId: '',
  accessToken: null,
  canDeleteAnyPost: false,
  canHardDeletePost: false,
  canModerateAnyPost: false,
  canModeratePostComments: false,
  canModerateGroup: false,
  communityModerationPending: false,
  commentVisibilityPendingId: '',
  coverPending: false,
  communityPending: false,
  communityDeletePending: false,
  communitySaveVersion: 0,
  settingsPending: false,
  settingsSaveVersion: 0,
  actionError: '',
  schedulePending: false,
  scheduleSaveVersion: 0,
  scheduleLoadError: '',
})

const emit = defineEmits<{
  join: []
  leave: []
  requestPrayer: []
  finishLive: [sessionId: string]
  publishPost: [payload: { title: string, body: string, image?: File }]
  updatePost: [payload: { postId: string, title: string, body: string }]
  deletePost: [postId: string]
  togglePostComments: [payload: { postId: string, hidden: boolean }]
  moderateCommunity: [payload: { action: 'suspend' | 'archive', reason: string }]
  uploadCover: [file: File]
  saveCommunity: [payload: { name?: string, description?: string | null, tagIds?: number[] }]
  deleteCommunity: []
  saveSettings: [payload: { allowComments: boolean, autoPrayerSchedule?: boolean }]
  saveSchedule: [payload: WeeklySchedulePayload]
  changePublishingPermission: [payload: { userId: string, canPublish: boolean }]
  changePrayerPermission: [payload: { userId: string, canCreatePrayer: boolean }]
  changeSchedulePermission: [payload: { userId: string, canEditSchedule: boolean }]
  changeSettingsPermission: [payload: { userId: string, canManageSettings: boolean }]
}>()
const { requireAuth } = useAuthRequired()

const confirmEndOpen = ref(false)
const confirmDialog = ref<HTMLDialogElement | null>(null)
const scheduleDialog = ref<HTMLDialogElement | null>(null)
const postDialog = ref<HTMLDialogElement | null>(null)
const publishingDialog = ref<HTMLDialogElement | null>(null)
const communityDialog = ref<HTMLDialogElement | null>(null)
const deleteCommunityDialog = ref<HTMLDialogElement | null>(null)
const settingsDialog = ref<HTMLDialogElement | null>(null)
const deletePostDialog = ref<HTMLDialogElement | null>(null)
const scheduleFormError = ref('')
const scheduleForm = reactive<{
  timezone: string
  autoPrayerSchedule: boolean
  windows: Array<{ key: string, weekday: number, start: string, end: string, label: string, prayer: { id: string, name: string } | null }>
}>({ timezone: 'Europe/Moscow', autoPrayerSchedule: false, windows: [] })
const postForm = reactive({ title: '', body: '' })
const editingPostId = ref('')
const communityForm = reactive({ name: '', description: '', tagIds: [] as number[] })
const settingsForm = reactive({ allowComments: true })
const memberSearch = ref('')
const memberPermissionPending = computed(() => Boolean(
  props.publishingMemberPendingId || props.prayerMemberPendingId || props.settingsMemberPendingId || props.scheduleMemberPendingId,
))
const permissionMembers = computed(() => {
  const query = memberSearch.value.trim().toLocaleLowerCase('ru')
  return props.members.filter((member) => {
    if (member.role === 'OWNER') return false
    return !query || member.user.displayName.toLocaleLowerCase('ru').includes(query)
  })
})
const postImage = ref<File | null>(null)
const postImagePreview = ref('')
const postToDelete = ref<CommunityPostDto | null>(null)
const shareMessage = ref('')
const invitePending = ref(false)
const inviteLink = ref('')
const inviteDialog = ref<HTMLDialogElement | null>(null)
const moderationDialog = ref<HTMLDialogElement | null>(null)
const moderationAction = ref<'suspend' | 'archive'>('suspend')
const moderationReason = ref('')
let shareMessageTimer: ReturnType<typeof setTimeout> | undefined
let scheduleWindowSequence = 0

const weekdays = [
  { value: 1, label: 'Понедельник' },
  { value: 2, label: 'Вторник' },
  { value: 3, label: 'Среда' },
  { value: 4, label: 'Четверг' },
  { value: 5, label: 'Пятница' },
  { value: 6, label: 'Суббота' },
  { value: 7, label: 'Воскресенье' },
] as const

const timezoneOptions = [
  { value: 'Europe/Kaliningrad', label: 'Калининград — UTC+2' },
  { value: 'Europe/Moscow', label: 'Москва — UTC+3' },
  { value: 'Europe/Samara', label: 'Самара — UTC+4' },
  { value: 'Asia/Yekaterinburg', label: 'Екатеринбург — UTC+5' },
  { value: 'Asia/Omsk', label: 'Омск — UTC+6' },
  { value: 'Asia/Krasnoyarsk', label: 'Красноярск — UTC+7' },
  { value: 'Asia/Irkutsk', label: 'Иркутск — UTC+8' },
  { value: 'Asia/Yakutsk', label: 'Якутск — UTC+9' },
  { value: 'Asia/Vladivostok', label: 'Владивосток — UTC+10' },
  { value: 'Asia/Magadan', label: 'Магадан — UTC+11' },
  { value: 'Asia/Kamchatka', label: 'Камчатка — UTC+12' },
]

const minuteToTime = (minutes: number) => `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`
const timeToMinute = (value: string) => {
  const [hours = 0, minutes = 0] = value.split(':').map(Number)
  return hours * 60 + minutes
}

const scheduleDays = computed(() => weekdays.map(day => ({
  weekday: day.value,
  label: day.label,
  windows: props.community.scheduleWindows.filter(window => window.weekday === day.value),
})).filter(day => day.windows.length > 0))

const scheduleEditorDays = computed(() => weekdays.map(day => ({
  ...day,
  windows: scheduleForm.windows.filter(window => window.weekday === day.value),
})))

const scheduleTimezones = computed(() => {
  const current = scheduleForm.timezone
  return timezoneOptions.some(zone => zone.value === current)
    ? timezoneOptions
    : [{ value: current, label: current }, ...timezoneOptions]
})
const timezoneLabel = (timezone: string) => timezoneOptions.find(option => option.value === timezone)?.label || timezone
const intervalCountLabel = (count: number) => {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) return `${count} интервалов`
  if (mod10 === 1) return `${count} интервал`
  if (mod10 >= 2 && mod10 <= 4) return `${count} интервала`
  return `${count} интервалов`
}

const createScheduleWindowKey = () => {
  scheduleWindowSequence += 1
  return `schedule-window-${Date.now()}-${scheduleWindowSequence}`
}

const addScheduleWindow = (weekday = 1) => {
  const windows = scheduleForm.windows
    .filter(window => window.weekday === weekday)
    .sort((left, right) => timeToMinute(left.start) - timeToMinute(right.start))
  const last = windows.at(-1)
  const nextStart = last ? Math.min(timeToMinute(last.end) + 30, 22 * 60) : 9 * 60
  scheduleForm.windows.push({
    key: createScheduleWindowKey(),
    weekday,
    start: minuteToTime(nextStart),
    end: minuteToTime(nextStart + 60),
    label: '',
    prayer: null,
  })
}

const openScheduleEditor = () => {
  if (!props.canEditSchedule || props.scheduleLoadError) return
  scheduleForm.autoPrayerSchedule = props.community.autoPrayerSchedule
  scheduleForm.timezone = props.community.scheduleTimezone || 'Europe/Moscow'
  scheduleForm.windows = props.community.scheduleWindows.map(window => ({
    key: window.id,
    weekday: window.weekday,
    start: minuteToTime(window.startMinute),
    end: minuteToTime(window.endMinute % 1440),
    label: window.label || '',
    prayer: window.prayerTextId ? { id: window.prayerTextId, name: window.prayerName || window.label || 'Молитва' } : null,
  }))
  scheduleFormError.value = ''
  scheduleDialog.value?.showModal()
}

const openCommunityEditor = () => {
  if (!props.isOwner) return
  communityForm.name = props.community.title
  communityForm.description = props.community.description
  communityForm.tagIds = props.community.tagIds ?? []
  communityDialog.value?.showModal()
}

const openSettingsEditor = () => {
  if (!props.canManageSettings) return
  settingsForm.allowComments = props.community.allowComments
  settingsDialog.value?.showModal()
}

const closeSettingsEditor = () => {
  if (!props.settingsPending) settingsDialog.value?.close()
}

const submitSettings = () => {
  if (!props.canManageSettings || props.settingsPending) return
  emit('saveSettings', {
    allowComments: settingsForm.allowComments,
  })
}

watch(() => props.settingsSaveVersion, () => settingsDialog.value?.close())

const closeCommunityEditor = () => {
  if (!props.communityPending) communityDialog.value?.close()
}

const submitCommunity = () => {
  const name = communityForm.name.trim()
  if (!props.isOwner || props.communityPending || !name) return
  const description = communityForm.description.trim()
  const changes = {
    ...(name === props.community.title.trim() ? {} : { name }),
    ...(description === props.community.description.trim() ? {} : { description: description || null }),
    ...(communityForm.tagIds.join() === (props.community.tagIds ?? []).join() ? {} : { tagIds: communityForm.tagIds }),
  }
  if (!Object.keys(changes).length) return closeCommunityEditor()
  emit('saveCommunity', changes)
}

const openDeleteCommunityConfirm = () => {
  if (!props.isOwner) return
  deleteCommunityDialog.value?.showModal()
}

const closeDeleteCommunityConfirm = () => {
  if (!props.communityDeletePending) deleteCommunityDialog.value?.close()
}

const confirmDeleteCommunity = () => {
  if (!props.isOwner || props.communityDeletePending) return
  emit('deleteCommunity')
}

watch(() => props.communitySaveVersion, () => communityDialog.value?.close())

const removeScheduleWindow = (key: string) => {
  scheduleForm.windows = scheduleForm.windows.filter(window => window.key !== key)
}

const closeScheduleDialog = () => {
  if (!props.schedulePending) scheduleDialog.value?.close()
}

const submitSchedule = () => {
  if (!props.canEditSchedule || props.schedulePending) return
  scheduleFormError.value = ''
  const windows = scheduleForm.windows.map(window => ({
    weekday: window.weekday,
    startMinute: timeToMinute(window.start),
    endMinute: timeToMinute(window.end) || 1440,
    prayerTextId: window.prayer?.id ?? null,
    label: window.label.trim() || null,
  })).sort((left, right) => left.weekday - right.weekday || left.startMinute - right.startMinute)
  for (let index = 0; index < windows.length; index += 1) {
    const window = windows[index]!
    if (window.endMinute <= window.startMinute) {
      scheduleFormError.value = 'В каждом диапазоне время окончания должно быть позже начала.'
      return
    }
    const previous = windows[index - 1]
    if (previous && previous.weekday === window.weekday && window.startMinute < previous.endMinute) {
      scheduleFormError.value = 'Диапазоны одного дня не должны пересекаться.'
      return
    }
  }
  emit('saveSchedule', { timezone: scheduleForm.timezone, autoPrayerSchedule: scheduleForm.autoPrayerSchedule && windows.length > 0, windows })
}

watch(() => props.scheduleSaveVersion, () => {
  scheduleDialog.value?.close()
  scheduleForm.windows = []
  scheduleFormError.value = ''
})

const openFinishConfirm = () => {
  confirmEndOpen.value = true
  nextTick(() => confirmDialog.value?.showModal())
}

const closeFinishConfirm = () => {
  confirmDialog.value?.close()
  confirmEndOpen.value = false
}

const finishLive = () => {
  if (props.community.live) emit('finishLive', props.community.live.id)
  closeFinishConfirm()
}

const resetPostForm = () => {
  editingPostId.value = ''
  postForm.title = ''
  postForm.body = ''
  clearPostImage()
}

const openPostEditor = (post?: CommunityPostDto) => {
  if (post) {
    if (!isPostAuthor(post)) return
    editingPostId.value = post.id
    postForm.title = post.title
    postForm.body = post.body
    clearPostImage()
  }
  else {
    if (!props.canPost) return
    resetPostForm()
  }
  postDialog.value?.showModal()
}

const closePostEditor = () => {
  if (props.postPending) return
  postDialog.value?.close()
  resetPostForm()
}

const openPublishingEditor = () => {
  if (!props.isOwner) return
  memberSearch.value = ''
  publishingDialog.value?.showModal()
}

const closePublishingEditor = () => {
  if (!memberPermissionPending.value) publishingDialog.value?.close()
}

const publishPost = () => {
  const title = postForm.title.trim()
  const body = postForm.body.trim()
  if (!title || !body) return
  if (editingPostId.value) emit('updatePost', { postId: editingPostId.value, title, body })
  else emit('publishPost', { title, body, ...(postImage.value ? { image: postImage.value } : {}) })
}

const setPostImage = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (postImagePreview.value) URL.revokeObjectURL(postImagePreview.value)
  postImage.value = file
  postImagePreview.value = URL.createObjectURL(file)
  input.value = ''
}

const clearPostImage = () => {
  if (postImagePreview.value) URL.revokeObjectURL(postImagePreview.value)
  postImage.value = null
  postImagePreview.value = ''
}

watch(() => props.postSaveVersion, () => {
  postDialog.value?.close()
  resetPostForm()
})

const isPostAuthor = (post: CommunityPostDto) => String(post.author?.id || post.author?.userId || '') === props.currentUserId
const canRemovePost = () => props.canModerateAnyPost

const openDeletePostConfirm = (post: CommunityPostDto) => {
  if (!canRemovePost()) return
  postToDelete.value = post
  deletePostDialog.value?.showModal()
}

const closeDeletePostConfirm = () => {
  if (props.deletingPostId) return
  deletePostDialog.value?.close()
  postToDelete.value = null
}

const confirmDeletePost = () => {
  if (postToDelete.value && !props.deletingPostId) emit('deletePost', postToDelete.value.id)
}

watch(() => props.postDeleteVersion, () => {
  deletePostDialog.value?.close()
  postToDelete.value = null
})

const announceShare = (message: string) => {
  shareMessage.value = message
  if (shareMessageTimer) clearTimeout(shareMessageTimer)
  shareMessageTimer = setTimeout(() => { shareMessage.value = '' }, 3500)
}

const setCoverImage = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) emit('uploadCover', file)
  input.value = ''
}

const toggleLegacyComments = (event: Event) => {
  emit('saveSettings', {
    allowComments: (event.target as HTMLInputElement).checked,
  })
}

const openInvitation = async () => {
  if (!props.accessToken || invitePending.value) return
  invitePending.value = true
  inviteLink.value = ''
  try {
    const invitation = await createCommunityInvitation(props.accessToken, props.community.id)
    inviteLink.value = `${window.location.origin}/groups?invite=${encodeURIComponent(invitation.token)}`
    inviteDialog.value?.showModal()
  }
  catch (error) {
    announceShare(error instanceof Error ? error.message : 'Не удалось создать приглашение')
  }
  finally {
    invitePending.value = false
  }
}

const copyInvitation = async () => {
  if (!inviteLink.value) return
  await navigator.clipboard.writeText(inviteLink.value)
  announceShare('Ссылка скопирована')
}

const openCommunityModeration = (action: 'suspend' | 'archive') => {
  if (!props.canModerateGroup) return
  moderationAction.value = action
  moderationReason.value = action === 'suspend'
    ? 'Сообщество временно заблокировано модератором'
    : 'Сообщество убрано из общего каталога модератором'
  moderationDialog.value?.showModal()
}

const submitCommunityModeration = () => {
  if (!props.canModerateGroup || props.communityModerationPending || moderationReason.value.trim().length < 3) return
  emit('moderateCommunity', { action: moderationAction.value, reason: moderationReason.value.trim() })
}

onBeforeUnmount(() => {
  clearPostImage()
  if (shareMessageTimer) clearTimeout(shareMessageTimer)
})

const postDate = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  timeZone: 'Europe/Moscow',
}).format(new Date(value))
</script>

<template>
  <AppShell title="Новости сообщества" breadcrumb="Последние новости" :active="$route.query.from === 'mine' ? 'my-communities' : 'communities'" :mobile-back-to="$route.query.from === 'mine' ? '/communities?mine=1' : '/communities'">
    <div class="community-page">
      <header class="legacy-community-profile">
        <div class="legacy-community-profile__avatar">
          <img v-if="props.community.coverUrl" :src="props.community.coverUrl" alt="">
          <span v-else>{{ props.community.title.slice(0, 1).toUpperCase() }}</span>
          <label v-if="props.isOwner"><input type="file" accept="image/jpeg,image/png,image/webp" hidden :disabled="props.coverPending" @change="setCoverImage">▣</label>
        </div>
        <div class="legacy-community-profile__info">
          <h2>{{ props.community.title }}</h2>
          <p>{{ props.community.description }}</p>
          <CatalogTagLabels :ids="props.community.tagIds" />
          <div class="community-meta">Основатель сообщества</div>
          <div class="community-profile__actions">
          <AppButton v-if="!props.authenticated" variant="secondary" @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы подписаться на сообщество.', action: 'community-join' })">Войти, чтобы подписаться</AppButton>
          <AppButton v-else-if="!props.isMember" :disabled="props.actionPending" @click="emit('join')">Подписаться</AppButton>
          <AppButton v-else-if="!props.isOwner" :disabled="props.actionPending" variant="secondary" @click="emit('leave')">Вы подписаны</AppButton>
          <AppButton v-if="props.isMember" variant="secondary" @click="emit('requestPrayer')">Запрос на молитву</AppButton>
          <AppButton v-if="props.isOwner" variant="secondary" @click="openCommunityEditor">Описание и теги</AppButton>
          <AppButton v-if="props.isOwner" @click="openPostEditor">Добавить пост</AppButton>
          <AppButton v-if="props.isMember" variant="secondary" :disabled="invitePending" @click="openInvitation">Пригласить</AppButton>
          <ShareLinkButton :path="`/communities/${props.community.id}`" :title="props.community.title" />
          <AppButton v-if="props.isOwner" variant="danger" :disabled="props.communityDeletePending" @click="openDeleteCommunityConfirm">Удалить</AppButton>
          <AppButton v-if="props.canModerateGroup" variant="danger" :disabled="props.communityModerationPending" @click="openCommunityModeration('suspend')">Заблокировать</AppButton>
          <AppButton v-if="props.canModerateGroup" variant="secondary" :disabled="props.communityModerationPending" @click="openCommunityModeration('archive')">Убрать из каталога</AppButton>
          <span>◎ Подписчиков: {{ props.community.membersLabel }}</span>
          </div>
          <label v-if="props.isOwner" class="legacy-allow-comments"><input :checked="props.community.allowComments" type="checkbox" @change="toggleLegacyComments"> Разрешить комментарии</label>
        </div>
        <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
      </header>

      <section class="community-weekly-schedule" aria-labelledby="weekly-schedule-title">
        <h2 id="weekly-schedule-title">Расписание молитв</h2>
        <p v-if="props.scheduleLoadError" role="alert">{{ props.scheduleLoadError }}</p>
        <template v-else>
          <AppButton v-if="props.community.live" :to="`/live/${props.community.live.id}`">В эфире · {{ props.community.live.title }}</AppButton>
          <p>{{ timezoneLabel(props.community.scheduleTimezone) }} · {{ props.community.autoPrayerSchedule ? 'Автозапуск включён' : 'Автозапуск выключен' }}</p>
          <div v-if="props.community.scheduleWindows.length" class="community-schedule-days">
            <CommunityScheduleCard v-for="day in scheduleDays" :key="day.weekday" :day="day" />
          </div>
          <p v-else>В расписании пока нет молитв.</p>
          <AppButton v-if="props.canEditSchedule" variant="secondary" @click="openScheduleEditor">Редактировать расписание</AppButton>
        </template>
        <AppButton v-if="props.isOwner" variant="secondary" @click="openPublishingEditor">Права участников</AppButton>
      </section>

      <dialog v-if="props.isOwner" ref="communityDialog" class="product-dialog" aria-labelledby="community-dialog-title">
        <form class="product-form" @submit.prevent="submitCommunity">
          <header>
            <div>
              <p>настройки сообщества</p>
              <h2 id="community-dialog-title">Описание и теги</h2>
            </div>
            <button type="button" aria-label="Закрыть" :disabled="props.communityPending" @click="closeCommunityEditor">×</button>
          </header>
          <label for="community-name">
            <span>Название</span>
            <input id="community-name" v-model="communityForm.name" required maxlength="100" autofocus>
          </label>
          <label for="community-description">
            <span>Описание</span>
            <textarea id="community-description" v-model="communityForm.description" maxlength="5000" rows="7" placeholder="Расскажите о сообществе" />
          </label>
          <CatalogTagPicker v-model="communityForm.tagIds" :disabled="props.communityPending" />
          <p class="product-message">Фото сообщества можно изменить кнопкой на обложке.</p>
          <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
          <footer>
            <AppButton variant="secondary" :disabled="props.communityPending" @click="closeCommunityEditor">Отмена</AppButton>
            <AppButton type="submit" :disabled="props.communityPending || !communityForm.name.trim()">{{ props.communityPending ? 'Сохраняем…' : 'Сохранить' }}</AppButton>
          </footer>
        </form>
      </dialog>

      <dialog v-if="props.isOwner" ref="deleteCommunityDialog" class="confirm-dialog" aria-labelledby="delete-community-title">
        <form @submit.prevent="confirmDeleteCommunity">
          <h2 id="delete-community-title">Удалить сообщество?</h2>
          <p>«{{ props.community.title }}» исчезнет из каталога вместе с доступом к его ленте и настройкам. Это действие нельзя отменить через интерфейс.</p>
          <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
          <div>
            <AppButton type="button" variant="secondary" :disabled="props.communityDeletePending" @click="closeDeleteCommunityConfirm">Отмена</AppButton>
            <AppButton type="submit" variant="danger" :disabled="props.communityDeletePending">{{ props.communityDeletePending ? 'Удаляем…' : 'Удалить сообщество' }}</AppButton>
          </div>
        </form>
      </dialog>

      <dialog v-if="props.canManageSettings" ref="settingsDialog" class="product-dialog community-settings-dialog" aria-labelledby="community-settings-title">
        <form class="product-form community-settings-form" @submit.prevent="submitSettings">
          <header>
            <div>
              <p>настройки сообщества</p>
              <h2 id="community-settings-title">Общение и молитвы</h2>
            </div>
            <button type="button" aria-label="Закрыть" :disabled="props.settingsPending" @click="closeSettingsEditor">×</button>
          </header>
          <label class="community-setting-option">
            <input v-model="settingsForm.allowComments" type="checkbox">
            <span><strong>Разрешить комментарии</strong><small>Участники смогут оставлять новые комментарии под публикациями сообщества.</small></span>
          </label>

          <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
          <footer>
            <AppButton variant="secondary" :disabled="props.settingsPending" @click="closeSettingsEditor">Отмена</AppButton>
            <AppButton type="submit" :disabled="props.settingsPending">{{ props.settingsPending ? 'Сохраняем…' : 'Сохранить' }}</AppButton>
          </footer>
        </form>
      </dialog>

      <CommunityPrayerRequests
        :group-id="props.community.id"
        :access-token="props.accessToken"
        :can-moderate="props.canModeratePrayerRequests"
      />

      <section class="community-feed" aria-labelledby="feed-title">
        <header>
          <h2 id="feed-title">Последние новости</h2>
          <div class="community-feed__actions">
            <AppButton v-if="props.canPost" @click="openPostEditor">Создать публикацию</AppButton>
          </div>
        </header>
        <div class="community-feed__grid">
          <div v-if="props.posts.length" class="community-posts">
            <article v-for="post in props.posts" :id="`post-${post.id}`" :key="post.id" class="community-post">
              <header>
                <div class="community-post__meta">
                  <strong>{{ post.author?.displayName || 'Участник сообщества' }}</strong>
                  <time :datetime="post.createdAt">{{ postDate(post.createdAt) }}</time>
                </div>
                <PostActionsMenu
                  :title="post.title"
                  :share-path="`/posts/${post.id}`"
                  :comments-hidden="post.commentsHidden"
                  :can-moderate-comments="props.canModeratePostComments"
                  :can-edit="isPostAuthor(post)"
                  :can-delete="canRemovePost()"
                  :remove-label="props.canHardDeletePost ? 'Удалить публикацию' : 'Скрыть публикацию'"
                  :busy="props.deletingPostId === post.id || props.commentVisibilityPendingId === post.id"
                  @edit="openPostEditor(post)"
                  @delete="openDeletePostConfirm(post)"
                  @toggle-comments="emit('togglePostComments', { postId: post.id, hidden: $event })"
                  @shared="announceShare"
                />
              </header>
              <h3>{{ post.title }}</h3>
              <p>{{ post.body }}</p>
              <div v-if="post.attachments?.some(attachment => attachment.url)" class="community-post__media">
                <img
                  v-for="attachment in post.attachments.filter(item => item.url)"
                  :key="attachment.id"
                  :src="attachment.url || ''"
                  :alt="attachment.originalName || `Фотография к публикации ${post.title}`"
                  loading="lazy"
                >
              </div>
              <PostEngagement
                :post="post"
                :access-token="props.accessToken"
                :current-user-id="props.currentUserId"
                :can-comment="props.isMember"
                :can-delete-any-comments="props.canDeleteAnyPost"
                :can-moderate-comments="props.canModeratePostComments"
              />
            </article>
          </div>
          <div v-else class="product-state">
            <strong>Публикаций пока нет</strong>
            <span>{{ props.canPost ? 'Станьте первым, кто поделится новостью сообщества.' : 'Публиковать могут владелец и назначенные им авторы.' }}</span>
          </div>
        </div>
        <p v-if="shareMessage" class="post-share-feedback" role="status">{{ shareMessage }}</p>
      </section>

      <dialog ref="inviteDialog" class="product-dialog" aria-labelledby="community-invite-title">
        <form class="product-form" @submit.prevent="copyInvitation">
          <header><h2 id="community-invite-title">Пригласить в сообщество</h2><button type="button" aria-label="Закрыть" @click="inviteDialog?.close()">×</button></header>
          <p>Отправьте эту ссылку пользователю, которого хотите пригласить.</p>
          <input :value="inviteLink" readonly @focus="($event.target as HTMLInputElement).select()">
          <footer><AppButton type="submit">Копировать ссылку</AppButton><AppButton type="button" variant="secondary" @click="inviteDialog?.close()">Закрыть</AppButton></footer>
        </form>
      </dialog>

      <dialog ref="moderationDialog" class="confirm-dialog" aria-labelledby="community-page-moderation-title">
        <form @submit.prevent="submitCommunityModeration">
          <h2 id="community-page-moderation-title">{{ moderationAction === 'suspend' ? 'Заблокировать сообщество?' : 'Убрать сообщество из каталога?' }}</h2>
          <p>«{{ props.community.title }}» перестанет отображаться в общем списке и будет недоступно обычным пользователям.</p>
          <label><span>Причина</span><textarea v-model="moderationReason" required minlength="3" maxlength="5000" /></label>
          <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
          <div><AppButton type="button" variant="secondary" :disabled="props.communityModerationPending" @click="moderationDialog?.close()">Отмена</AppButton><AppButton type="submit" variant="danger" :disabled="props.communityModerationPending || moderationReason.trim().length < 3">{{ props.communityModerationPending ? 'Сохраняем…' : moderationAction === 'suspend' ? 'Заблокировать' : 'Убрать из каталога' }}</AppButton></div>
        </form>
      </dialog>

      <dialog ref="deletePostDialog" class="confirm-dialog" aria-labelledby="delete-post-title" @close="postToDelete = null">
        <form @submit.prevent="confirmDeletePost">
          <h2 id="delete-post-title">{{ props.canHardDeletePost ? 'Удалить публикацию?' : 'Скрыть публикацию?' }}</h2>
          <p>«{{ postToDelete?.title }}» исчезнет из ленты сообщества. {{ props.canHardDeletePost ? 'Удаление необратимо.' : 'Администратор сможет восстановить скрытую публикацию.' }}</p>
          <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
          <div>
            <AppButton variant="secondary" type="button" :disabled="Boolean(props.deletingPostId)" @click="closeDeletePostConfirm">Отмена</AppButton>
            <AppButton variant="danger" type="submit" :disabled="Boolean(props.deletingPostId)">{{ props.deletingPostId ? 'Сохраняем…' : props.canHardDeletePost ? 'Удалить' : 'Скрыть' }}</AppButton>
          </div>
        </form>
      </dialog>

      <dialog v-if="props.isOwner" ref="publishingDialog" class="product-dialog publishing-dialog" aria-labelledby="publishing-dialog-title">
        <section class="publishing-permissions">
          <header>
            <div>
              <p>участники сообщества</p>
              <h2 id="publishing-dialog-title">Права участников</h2>
            </div>
            <button type="button" aria-label="Закрыть" :disabled="memberPermissionPending" @click="closePublishingEditor">×</button>
          </header>
          <p class="publishing-permissions__intro">Владелец отдельно назначает авторов ленты, ведущих молитв, редакторов расписания и управляющих настройками.</p>
          <label class="product-search publishing-permissions__search">
            <span aria-hidden="true">⌕</span>
            <input v-model="memberSearch" type="search" placeholder="Найти участника по имени" aria-label="Поиск участника по имени">
          </label>
          <div v-if="props.membersPending" class="product-state"><span class="product-spinner" /> Загружаем участников…</div>
          <div v-else-if="permissionMembers.length" class="publishing-permissions__list">
            <article v-for="member in permissionMembers" :key="member.user.id">
              <div>
                <strong>{{ member.user.displayName }}</strong>
                <span>{{ member.canPublish ? 'Публикации' : 'Без публикаций' }} · {{ member.canCreatePrayer ? 'Молитвы' : 'Без молитв' }} · {{ member.canEditSchedule ? 'Может редактировать расписание' : 'Без права редактировать расписание' }} · {{ member.canManageSettings ? 'Настройки' : 'Без настроек' }}</span>
              </div>
              <div class="publishing-permissions__actions">
                <AppButton
                  :variant="member.canPublish ? 'secondary' : 'primary'"
                  :disabled="memberPermissionPending"
                  @click="emit('changePublishingPermission', { userId: member.user.id, canPublish: !member.canPublish })"
                >{{ props.publishingMemberPendingId === member.user.id ? 'Сохраняем…' : member.canPublish ? 'Запретить публикации' : 'Разрешить публикации' }}</AppButton>
                <AppButton
                  :variant="member.canCreatePrayer ? 'secondary' : 'primary'"
                  :disabled="memberPermissionPending"
                  @click="emit('changePrayerPermission', { userId: member.user.id, canCreatePrayer: !member.canCreatePrayer })"
                >{{ props.prayerMemberPendingId === member.user.id ? 'Сохраняем…' : member.canCreatePrayer ? 'Отозвать молитвы' : 'Разрешить молитвы' }}</AppButton>
                <AppButton
                  :variant="member.canEditSchedule ? 'secondary' : 'primary'"
                  :disabled="memberPermissionPending"
                  @click="emit('changeSchedulePermission', { userId: member.user.id, canEditSchedule: !member.canEditSchedule })"
                >{{ member.canEditSchedule ? 'Отозвать право на расписание' : 'Доверить расписание' }}</AppButton>
                <AppButton
                  :variant="member.canManageSettings ? 'secondary' : 'primary'"
                  :disabled="memberPermissionPending"
                  @click="emit('changeSettingsPermission', { userId: member.user.id, canManageSettings: !member.canManageSettings })"
                >{{ props.settingsMemberPendingId === member.user.id ? 'Сохраняем…' : member.canManageSettings ? 'Отозвать настройки' : 'Доверить настройки' }}</AppButton>
              </div>
            </article>
          </div>
          <div v-else class="product-state">
            <strong>{{ memberSearch ? 'Участник не найден' : 'Участников пока нет' }}</strong>
            <span>{{ memberSearch ? 'Проверьте имя или измените поисковый запрос.' : 'После подписки участники появятся здесь.' }}</span>
          </div>
          <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
          <footer><AppButton variant="secondary" :disabled="memberPermissionPending" @click="closePublishingEditor">Готово</AppButton></footer>
        </section>
      </dialog>

      <dialog ref="postDialog" class="product-dialog post-dialog" aria-labelledby="post-dialog-title">
        <form class="product-form community-post-form" @submit.prevent="publishPost">
          <header>
            <div><p>{{ editingPostId ? 'публикация' : 'новая запись' }}</p><h2 id="post-dialog-title">{{ editingPostId ? 'Редактировать публикацию' : 'Создать публикацию' }}</h2></div>
            <button type="button" aria-label="Закрыть" :disabled="props.postPending" @click="closePostEditor">×</button>
          </header>
          <label for="community-post-title">
            <span>Заголовок</span>
            <input id="community-post-title" v-model="postForm.title" required maxlength="200" autofocus placeholder="Тема публикации">
          </label>
          <label for="community-post">
            <span>Сообщение</span>
            <textarea id="community-post" v-model="postForm.body" required maxlength="50000" rows="7" placeholder="Поделитесь новостью или молитвенным намерением…" />
          </label>
          <div v-if="!editingPostId && postImagePreview" class="community-composer__preview">
            <img :src="postImagePreview" alt="Предпросмотр фотографии публикации">
            <button type="button" aria-label="Убрать фотографию" @click="clearPostImage">×</button>
          </div>
          <label v-if="!editingPostId" class="image-picker">
            <input class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="props.postPending" @change="setPostImage">
            <span aria-hidden="true">＋</span>{{ postImage ? 'Заменить фотографию' : 'Добавить фотографию' }}
          </label>
          <small v-else>Вложения сохранятся без изменений.</small>
          <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
          <footer>
            <AppButton variant="secondary" :disabled="props.postPending" @click="closePostEditor">Отмена</AppButton>
            <AppButton type="submit" :disabled="props.postPending || !postForm.title.trim() || !postForm.body.trim()">{{ props.postPending ? 'Сохраняем…' : editingPostId ? 'Сохранить' : 'Опубликовать' }}</AppButton>
          </footer>
        </form>
      </dialog>

      <dialog v-if="props.canEditSchedule" ref="scheduleDialog" class="product-dialog schedule-dialog" aria-labelledby="schedule-dialog-title">
        <form class="product-form schedule-form" @submit.prevent="submitSchedule">
          <header class="schedule-form__header">
            <div>
              <p>регулярные часы молитвы</p>
              <h2 id="schedule-dialog-title">Редактировать расписание</h2>
              <span>Укажите привычное время молитвы. Посетители увидят эту недельную сетку на странице сообщества.</span>
            </div>
            <button type="button" aria-label="Закрыть" :disabled="props.schedulePending" @click="closeScheduleDialog">×</button>
          </header>
          <div class="schedule-form__body">
            <div class="schedule-timezone">
              <AppSelect v-model="scheduleForm.timezone" label="Часовой пояс сообщества" :options="scheduleTimezones" required />
              <small>Все интервалы будут показаны посетителям в этом часовом поясе.</small>
            </div>

            <label class="community-setting-row">
              <input :checked="scheduleForm.autoPrayerSchedule && !!scheduleForm.windows.length" @change="scheduleForm.autoPrayerSchedule = ($event.target as HTMLInputElement).checked" type="checkbox" role="switch" :disabled="!scheduleForm.windows.length">
              <span><strong>Следовать расписанию</strong><small>Автоматически начинать эфиры каждую неделю по указанному времени.</small></span>
            </label>
            <div class="weekly-schedule-editor">
              <section
                v-for="day in scheduleEditorDays"
                :key="day.value"
                class="weekly-day-editor"
                :class="{ 'weekly-day-editor--active': day.windows.length }"
              >
                <header>
                  <div>
                    <strong>{{ day.label }}</strong>
                    <span>{{ day.windows.length ? intervalCountLabel(day.windows.length) : 'В этот день молитвы нет' }}</span>
                  </div>
                  <button type="button" @click="addScheduleWindow(day.value)"><span aria-hidden="true">+</span> Добавить время</button>
                </header>

                <div v-if="day.windows.length" class="weekly-day-editor__windows">
                  <div v-for="window in day.windows" :key="window.key" class="weekly-window-editor">
                    <div class="weekly-window-editor__time">
                      <label><span>Начало</span><input v-model="window.start" type="time" required></label>
                      <i aria-hidden="true">—</i>
                      <label><span>Окончание</span><input v-model="window.end" type="time" required></label>
                    </div>
                    <div class="weekly-window-editor__details">
                      <SchedulePrayerPicker v-model="window.prayer" />
                      <label class="weekly-window-editor__label">
                        <span>Название эфира <small>необязательно</small></span>
                        <input v-model="window.label" maxlength="100" placeholder="Например, утренняя">
                      </label>
                    </div>
                    <button
                      class="weekly-window-editor__remove"
                      type="button"
                      :aria-label="`Удалить время в ${day.label.toLocaleLowerCase('ru')}`"
                      title="Удалить интервал"
                      @click="removeScheduleWindow(window.key)"
                    >×</button>
                  </div>
                </div>
                <button v-else class="weekly-day-editor__empty" type="button" @click="addScheduleWindow(day.value)">
                  <span aria-hidden="true">＋</span>
                  <span><strong>Добавить молитву</strong><small>Выберите время начала и окончания</small></span>
                </button>
              </section>
            </div>
          </div>
          <div v-if="scheduleFormError || props.actionError" class="schedule-form__messages">
            <p v-if="scheduleFormError" class="product-message product-message--error" role="alert">{{ scheduleFormError }}</p>
            <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
          </div>
          <footer class="schedule-form__footer">
            <span>{{ scheduleForm.windows.length ? intervalCountLabel(scheduleForm.windows.length) : 'Расписание пока пустое' }}</span>
            <AppButton variant="secondary" :disabled="props.schedulePending" @click="closeScheduleDialog">Отмена</AppButton>
            <AppButton
              type="submit"
              :disabled="props.schedulePending"
            >{{ props.schedulePending ? 'Сохраняем…' : 'Сохранить' }}</AppButton>
          </footer>
        </form>
      </dialog>

      <dialog ref="confirmDialog" class="confirm-dialog" aria-labelledby="confirm-end-title" @close="confirmEndOpen = false">
        <form method="dialog" @submit.prevent="finishLive">
          <h2 id="confirm-end-title">Завершить текущий эфир?</h2>
          <p>Участники потеряют доступ к трансляции. Действие будет записано в журнал сообщества.</p>
          <div>
            <AppButton variant="secondary" @click="closeFinishConfirm">Отмена</AppButton>
            <AppButton variant="danger" type="submit">Завершить эфир</AppButton>
          </div>
        </form>
      </dialog>
    </div>
  </AppShell>
</template>

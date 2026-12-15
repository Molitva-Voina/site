<script setup lang="ts">
import type { CommunityDetail } from '~/shared/types/community'
import type { CommunityDto, CommunityMemberDto, WeeklySchedulePayload } from '~/shared/api/types'
import {
  createCommunityPost,
  deleteCommunity,
  deleteCommunityPost,
  getCommunity,
  getAllCommunityMembers,
  getCommunityPosts,
  getCommunitySchedule,
  hideCommunityPost,
  joinCommunity,
  leaveCommunity,
  moderateCommunity,
  replaceCommunitySchedule,
  setCommunityMemberPrayerPermission,
  setCommunityMemberPublishing,
  setCommunityMemberSettingsPermission,
  setCommunityMemberSchedulePermission,
  setCommunityPostCommentsHidden,
  updateCommunity,
  updateCommunityPost,
  updateCommunitySettings,
} from '~/shared/api/community'
import {
  finishPrayerSession,
  getPrayerSessions,
} from '~/shared/api/prayer'
import { uploadCommunityCover, uploadCommunityPostImage } from '~/shared/api/media'

// Each group owns its requests, pending flags and dialogs, including during navigation.
definePageMeta({ key: route => `community-${String(route.params.id)}` })
const route = useRoute()
const { accessToken, authenticated, user } = useAuth()
const { openPrayerRequest } = usePrayerRequestDialog()
const id = ref(String(route.params.id))
const actionPending = ref(false)
const postPending = ref(false)
const postSaveVersion = ref(0)
const coverPending = ref(false)
const schedulePending = ref(false)
const scheduleSaveVersion = ref(0)
const actionError = ref('')
const communityMembers = ref<CommunityMemberDto[]>([])
const membersPending = ref(false)
const publishingMemberPendingId = ref('')
const prayerMemberPendingId = ref('')
const scheduleMemberPendingId = ref('')
const settingsMemberPendingId = ref('')
const communityPending = ref(false)
const communityDeletePending = ref(false)
const communitySaveVersion = ref(0)
const settingsPending = ref(false)
const settingsSaveVersion = ref(0)
const deletingPostId = ref('')
const postDeleteVersion = ref(0)
const commentVisibilityPendingId = ref('')
const communityModerationPending = ref(false)

const getCommunityLiveSessions = async (community: CommunityDto, token: string | null) => {
  const query = { communityId: community.id, status: 'live' as const, limit: 20 }
  const publicSessions = getPrayerSessions(query, token)
  if (!token || community.groupType !== 'INVITE_ONLY' || community.membership?.status !== 'ACTIVE') return publicSessions
  const [invited, visible] = await Promise.all([
    getPrayerSessions({ ...query, visibility: 'invite_only' }, token),
    publicSessions,
  ])
  return [...invited, ...visible]
}

const details = await useAsyncData(
  () => `community-${id.value}-${accessToken.value ? 'member' : 'public'}`,
  async () => {
    const scheduleRequest = getCommunitySchedule(id.value, accessToken.value)
      .then(schedule => ({ schedule, scheduleError: '' }))
      .catch((error: unknown) => ({
        schedule: { groupId: id.value, timezone: 'Europe/Moscow', windows: [] },
        scheduleError: error instanceof Error ? error.message : 'Не удалось загрузить недельное расписание',
      }))
    const token = accessToken.value
    const group = getCommunity(id.value, token)
    const [community, liveSessions, posts, scheduleState] = await Promise.all([
      group,
      group.then(community => getCommunityLiveSessions(community, token)),
      getCommunityPosts(id.value, accessToken.value),
      scheduleRequest,
    ])
    return { community, sessions: liveSessions, posts, ...scheduleState }
  },
  { server: false, watch: [id, accessToken] },
)

let pollingLive = false
let liveTimer: ReturnType<typeof setInterval>
const refreshScheduledLive = async () => {
  const page = details.data.value
  if (!page || document.hidden || pollingLive) return
  if (!page.community.autoPrayerSchedule && !page.sessions.length) return
  pollingLive = true
  try {
    const sessions = await getCommunityLiveSessions(page.community, accessToken.value)
    if (details.data.value === page) details.data.value = { ...page, sessions }
  }
  catch { /* Keep the last known broadcast until the next refresh. */ }
  finally { pollingLive = false }
}
onMounted(() => { liveTimer = setInterval(refreshScheduledLive, 15_000) })
onBeforeUnmount(() => clearInterval(liveTimer))

const viewModel = computed<CommunityDetail | null>(() => {
  if (!details.data.value || String(details.data.value.community.id) !== id.value) return null
  const { community, sessions, schedule } = details.data.value
  const live = sessions.find(session => session.status === 'live')
  return {
    id: community.id,
    title: community.name,
    description: community.description || '',
    membersLabel: new Intl.NumberFormat('ru-RU').format(community.memberCount || 0),
    city: schedule.timezone || community.timezone || 'Часовой пояс не указан',
    isLive: Boolean(live),
    coverUrl: community.coverUrl,
    live: live
      ? {
          id: live.id,
          title: live.name,
          time: live.startedAt
            ? `с ${new Intl.DateTimeFormat('ru-RU', {
                hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
              }).format(new Date(live.startedAt))}`
            : 'идёт сейчас',
          participants: live.guestOnlineCount || 0,
        }
      : null,
    scheduleTimezone: schedule.timezone,
    scheduleWindows: schedule.windows,
    allowComments: community.allowComments,
    autoPrayerSchedule: community.autoPrayerSchedule,
  }
})

const isOwner = computed(() => details.data.value?.community.membership?.role === 'OWNER'
  && details.data.value.community.membership.status === 'ACTIVE')
const hasPermission = (permission: string) => Boolean(
  user.value?.permissions.includes('*') || user.value?.permissions.includes(permission),
)
const canDeleteAnyPost = computed(() => isOwner.value || hasPermission('community.content.delete_any'))
const canHardDeletePost = computed(() => hasPermission('community.content.delete_any'))
const canModerateAnyPost = computed(() => canHardDeletePost.value || hasPermission('community.content.moderate'))
const canModeratePostComments = computed(() => isOwner.value || hasPermission('community.content.moderate'))
const canModerateGroup = computed(() => hasPermission('community.groups.moderate'))
const canPost = computed(() => {
  const membership = details.data.value?.community.membership
  return membership?.status === 'ACTIVE' && (membership.role === 'OWNER' || membership.canPublish === true)
})
const canCreatePrayer = computed(() => {
  const membership = details.data.value?.community.membership
  return membership?.status === 'ACTIVE'
    && (membership.role === 'OWNER' || membership.canCreatePrayer === true)
})
const canManageSettings = computed(() => {
  const membership = details.data.value?.community.membership
  return membership?.status === 'ACTIVE'
    && (membership.role === 'OWNER' || membership.canManageSettings === true)
})
const canEditSchedule = computed(() => {
  const membership = details.data.value?.community.membership
  return membership?.status === 'ACTIVE'
    && (membership.role === 'OWNER' || membership.canEditSchedule === true)
})
const canModeratePrayerRequests = computed(() => canManageSettings.value
  || hasPermission('community.content.moderate')
  || hasPermission('prayer.moderation.manage')
  || hasPermission('prayer.requests.manage'))
const isMember = computed(() => Boolean(details.data.value?.community.membership?.status === 'ACTIVE'))
const membershipLabel = computed(() => {
  if (isOwner.value) return 'Вы владелец'
  if (canManageSettings.value) return 'Вам доверено управление настройками'
  if (canCreatePrayer.value && canPost.value) return 'Вам разрешены публикации и проведение молитв'
  if (canCreatePrayer.value) return 'Вам разрешено проводить молитвы'
  if (canPost.value) return 'Вам разрешены публикации'
  if (isMember.value) return 'Вы участник'
  return 'Открытое сообщество'
})

const scrollToSharedPost = async () => {
  const match = /^#post-(\d+)$/.exec(route.hash)
  if (!import.meta.client || !match) return
  await nextTick()
  requestAnimationFrame(() => document.getElementById(`post-${match[1]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
}

watch(
  () => [route.hash, details.data.value?.posts.length],
  () => { void scrollToSharedPost() },
  { immediate: true },
)

const loadCommunityMembers = async () => {
  if (!accessToken.value || !isOwner.value || membersPending.value) return
  membersPending.value = true
  actionError.value = ''
  try {
    communityMembers.value = await getAllCommunityMembers(accessToken.value, id.value)
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось загрузить участников'
  }
  finally {
    membersPending.value = false
  }
}

const changePublishingPermission = async (payload: { userId: string, canPublish: boolean }) => {
  if (!accessToken.value || !isOwner.value) return
  publishingMemberPendingId.value = payload.userId
  actionError.value = ''
  try {
    await setCommunityMemberPublishing(accessToken.value, id.value, payload.userId, payload.canPublish)
    const member = communityMembers.value.find(item => item.user.id === payload.userId)
    if (member) member.canPublish = payload.canPublish
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить право публикации'
  }
  finally {
    publishingMemberPendingId.value = ''
  }
}

const changePrayerPermission = async (payload: { userId: string, canCreatePrayer: boolean }) => {
  if (!accessToken.value || !isOwner.value) return
  prayerMemberPendingId.value = payload.userId
  actionError.value = ''
  try {
    await setCommunityMemberPrayerPermission(accessToken.value, id.value, payload.userId, payload.canCreatePrayer)
    const member = communityMembers.value.find(item => item.user.id === payload.userId)
    if (member) member.canCreatePrayer = payload.canCreatePrayer
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить право проведения молитв'
  }
  finally {
    prayerMemberPendingId.value = ''
  }
}

const changeSettingsPermission = async (payload: { userId: string, canManageSettings: boolean }) => {
  if (!accessToken.value || !isOwner.value) return
  settingsMemberPendingId.value = payload.userId
  actionError.value = ''
  try {
    await setCommunityMemberSettingsPermission(accessToken.value, id.value, payload.userId, payload.canManageSettings)
    const member = communityMembers.value.find(item => item.user.id === payload.userId)
    if (member) member.canManageSettings = payload.canManageSettings
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить право управления настройками'
  }
  finally {
    settingsMemberPendingId.value = ''
  }
}

const changeSchedulePermission = async (payload: { userId: string, canEditSchedule: boolean }) => {
  if (!accessToken.value || !isOwner.value) return
  scheduleMemberPendingId.value = payload.userId
  actionError.value = ''
  try {
    await setCommunityMemberSchedulePermission(accessToken.value, id.value, payload.userId, payload.canEditSchedule)
    const member = communityMembers.value.find(item => item.user.id === payload.userId)
    if (member) member.canEditSchedule = payload.canEditSchedule
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить право редактирования расписания'
  }
  finally {
    scheduleMemberPendingId.value = ''
  }
}

watch([isOwner, id, accessToken], ([owner]) => {
  if (owner) void loadCommunityMembers()
  else communityMembers.value = []
}, { immediate: true })

const runAction = async (action: () => Promise<unknown>) => {
  actionPending.value = true
  actionError.value = ''
  try {
    await action()
    await details.refresh()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось выполнить действие'
  }
  finally {
    actionPending.value = false
  }
}

const join = () => {
  if (!accessToken.value) return
  return runAction(() => joinCommunity(accessToken.value!, id.value))
}

const leave = () => {
  if (!accessToken.value) return
  return runAction(() => leaveCommunity(accessToken.value!, id.value))
}

const finishLive = (sessionId: string) => {
  if (!accessToken.value) return
  return runAction(() => finishPrayerSession(accessToken.value!, sessionId))
}

const publishPost = async (payload: { title: string, body: string, image?: File }) => {
  if (!accessToken.value) return
  postPending.value = true
  actionError.value = ''
  try {
    const post = await createCommunityPost(accessToken.value, id.value, {
      title: payload.title,
      body: payload.body,
    })
    if (payload.image) await uploadCommunityPostImage(accessToken.value, post.id, payload.image)
    await details.refresh()
    postSaveVersion.value += 1
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось опубликовать запись'
  }
  finally {
    postPending.value = false
  }
}

const updatePost = async (payload: { postId: string, title: string, body: string }) => {
  const post = details.data.value?.posts.find(item => item.id === payload.postId)
  const isAuthor = String(post?.author?.id || post?.author?.userId || '') === user.value?.id
  if (!accessToken.value || !isAuthor) return
  postPending.value = true
  actionError.value = ''
  try {
    await updateCommunityPost(accessToken.value, payload.postId, { title: payload.title, body: payload.body })
    await details.refresh()
    postSaveVersion.value += 1
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось сохранить публикацию'
  }
  finally {
    postPending.value = false
  }
}

const deletePost = async (postId: string) => {
  if (!accessToken.value || !canModerateAnyPost.value) return
  deletingPostId.value = postId
  actionError.value = ''
  try {
    if (canHardDeletePost.value) await deleteCommunityPost(accessToken.value, postId)
    else await hideCommunityPost(accessToken.value, postId)
    await details.refresh()
    postDeleteVersion.value += 1
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось удалить публикацию'
  }
  finally {
    deletingPostId.value = ''
  }
}

const togglePostComments = async (payload: { postId: string, hidden: boolean }) => {
  if (!accessToken.value || !canModeratePostComments.value) return
  commentVisibilityPendingId.value = payload.postId
  actionError.value = ''
  try {
    await setCommunityPostCommentsHidden(accessToken.value, payload.postId, payload.hidden)
    await details.refresh()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить видимость комментариев'
  }
  finally {
    commentVisibilityPendingId.value = ''
  }
}

const uploadCover = async (file: File) => {
  if (!accessToken.value || !isOwner.value) return
  coverPending.value = true
  actionError.value = ''
  try {
    await uploadCommunityCover(accessToken.value, id.value, file)
    await details.refresh()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось загрузить обложку сообщества'
  }
  finally {
    coverPending.value = false
  }
}

const saveCommunity = async (payload: { name: string, description: string }) => {
  if (!accessToken.value || !isOwner.value) return
  communityPending.value = true
  actionError.value = ''
  try {
    await updateCommunity(accessToken.value, id.value, {
      name: payload.name,
      description: payload.description || null,
    })
    await details.refresh()
    communitySaveVersion.value += 1
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось сохранить сообщество'
  }
  finally {
    communityPending.value = false
  }
}

const removeCommunity = async () => {
  if (!accessToken.value || !isOwner.value || communityDeletePending.value) return
  communityDeletePending.value = true
  actionError.value = ''
  try {
    await deleteCommunity(accessToken.value, id.value)
    await navigateTo('/communities')
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось удалить сообщество'
  }
  finally {
    communityDeletePending.value = false
  }
}

const saveSettings = async (payload: { allowComments: boolean, autoPrayerSchedule?: boolean }) => {
  if (!accessToken.value || !canManageSettings.value || settingsPending.value) return
  settingsPending.value = true
  actionError.value = ''
  try {
    await updateCommunitySettings(accessToken.value, id.value, payload)
    await details.refresh()
    settingsSaveVersion.value += 1
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось сохранить настройки сообщества'
  }
  finally {
    settingsPending.value = false
  }
}

const moderateGroup = async (payload: { action: 'suspend' | 'archive', reason: string }) => {
  if (!accessToken.value || !canModerateGroup.value || communityModerationPending.value) return
  communityModerationPending.value = true
  actionError.value = ''
  try {
    await moderateCommunity(accessToken.value, id.value, payload.action, payload.reason)
    await navigateTo('/communities')
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить доступность сообщества'
  }
  finally {
    communityModerationPending.value = false
  }
}

const saveSchedule = async (payload: WeeklySchedulePayload) => {
  if (!accessToken.value || !canEditSchedule.value) return
  schedulePending.value = true
  actionError.value = ''
  try {
    await replaceCommunitySchedule(accessToken.value, id.value, payload)
    await details.refresh()
    scheduleSaveVersion.value += 1
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось сохранить недельное расписание'
  }
  finally {
    schedulePending.value = false
  }
}

useSeoMeta({
  title: () => `${details.data.value?.community.name ?? 'Сообщество'} — Молитва Воина`,
  description: () => details.data.value?.community.description || undefined,
})
</script>

<template>
  <CommunityView
    v-if="viewModel"
    :key="viewModel.id"
    :community="viewModel"
    :is-owner="isOwner"
    :can-post="canPost"
    :can-create-prayer="canCreatePrayer"
    :can-edit-schedule="canEditSchedule"
    :can-manage-settings="canManageSettings"
    :can-moderate-prayer-requests="canModeratePrayerRequests"
    :is-member="isMember"
    :authenticated="authenticated"
    :membership-label="membershipLabel"
    :posts="details.data.value?.posts || []"
    :members="communityMembers"
    :members-pending="membersPending"
    :publishing-member-pending-id="publishingMemberPendingId"
    :prayer-member-pending-id="prayerMemberPendingId"
    :schedule-member-pending-id="scheduleMemberPendingId"
    :settings-member-pending-id="settingsMemberPendingId"
    :action-pending="actionPending"
    :post-pending="postPending"
    :post-save-version="postSaveVersion"
    :deleting-post-id="deletingPostId"
    :post-delete-version="postDeleteVersion"
    :current-user-id="user?.id || ''"
    :access-token="accessToken"
    :can-delete-any-post="canDeleteAnyPost"
    :can-hard-delete-post="canHardDeletePost"
    :can-moderate-any-post="canModerateAnyPost"
    :can-moderate-post-comments="canModeratePostComments"
    :can-moderate-group="canModerateGroup"
    :community-moderation-pending="communityModerationPending"
    :comment-visibility-pending-id="commentVisibilityPendingId"
    :cover-pending="coverPending"
    :community-pending="communityPending"
    :community-delete-pending="communityDeletePending"
    :community-save-version="communitySaveVersion"
    :settings-pending="settingsPending"
    :settings-save-version="settingsSaveVersion"
    :schedule-pending="schedulePending"
    :schedule-save-version="scheduleSaveVersion"
    :schedule-load-error="details.data.value?.scheduleError || ''"
    :action-error="actionError"
    @join="join"
    @leave="leave"
    @request-prayer="openPrayerRequest(id)"
    @finish-live="finishLive"
    @publish-post="publishPost"
    @update-post="updatePost"
    @delete-post="deletePost"
    @toggle-post-comments="togglePostComments"
    @moderate-community="moderateGroup"
    @upload-cover="uploadCover"
    @save-community="saveCommunity"
    @delete-community="removeCommunity"
    @save-settings="saveSettings"
    @save-schedule="saveSchedule"
    @change-publishing-permission="changePublishingPermission"
    @change-prayer-permission="changePrayerPermission"
    @change-schedule-permission="changeSchedulePermission"
    @change-settings-permission="changeSettingsPermission"
  />
  <AppShell v-else title="Сообщество" :active="route.query.from === 'mine' ? 'my-communities' : 'communities'" :mobile-back-to="route.query.from === 'mine' ? '/communities?mine=1' : '/communities'">
    <div v-if="details.pending.value" class="product-state"><span class="product-spinner" /> Загружаем сообщество…</div>
    <div v-else class="product-state product-state--error">
      <strong>Не удалось открыть сообщество</strong>
      <span>{{ details.error.value?.message || 'Сообщество не найдено или временно недоступно.' }}</span>
      <div class="product-state__actions">
        <AppButton variant="secondary" to="/communities">К каталогу</AppButton>
        <AppButton @click="details.refresh">Повторить</AppButton>
      </div>
    </div>
  </AppShell>
</template>

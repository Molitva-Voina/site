<script setup lang="ts">
import { acceptCommunityInvitation, createCommunity, getCommunities, getMyCommunities, joinCommunity, leaveCommunity, moderateCommunity } from '~/shared/api/community'
import { ApiError, type CommunityDto } from '~/shared/api/types'
import { uploadCommunityCover } from '~/shared/api/media'

const { accessToken, authenticated, bootstrapped, user } = useAuth()
const { canCreateCommunities, hasPermission } = useProductAccess()
const route = useRoute()
const search = ref('')
const scope = ref<'all' | 'mine'>(route.query.mine === '1' ? 'mine' : 'all')
const pageTitle = computed(() => scope.value === 'mine' ? 'Мои сообщества' : 'Сообщества')
const pageBreadcrumb = computed(() => scope.value === 'mine' ? 'Список моих сообществ' : 'Список сообществ')
const myCommunities = ref<CommunityDto[]>([])
const myPending = ref(false)
const myError = ref('')
const createDialog = ref<HTMLDialogElement | null>(null)
const createPending = ref(false)
const createError = ref('')
const createNotice = ref('')
const createCover = ref<File | null>(null)
const createCoverPreview = ref('')
const membershipPendingId = ref('')
const moderationDialog = ref<HTMLDialogElement | null>(null)
const moderationTarget = ref<CommunityDto | null>(null)
const moderationAction = ref<'suspend' | 'archive'>('suspend')
const moderationReason = ref('')
const moderationPending = ref(false)
const moderationError = ref('')
const inviteDialog = ref<HTMLDialogElement | null>(null)
const inviteCommunity = ref<CommunityDto | null>(null)
const inviteToken = ref('')
const inviteError = ref('')
const routeInviteHandled = ref(false)
const createForm = reactive({ name: '', description: '', allowComments: true, groupType: 'PUBLIC' as 'PUBLIC' | 'INVITE_ONLY', timezone: 'Europe/Moscow' })
const churchCommunity = computed(() => myCommunities.value.find(community => community.isChurchCommunity) ?? null)
const creatingChurchCommunity = computed(() => user.value?.accountKind === 'CHURCH' && !churchCommunity.value)
const churchCreateLinkHandled = ref(false)
const canModerateGroups = computed(() => hasPermission('community.groups.moderate'))
const timezoneOptions = [
  ['Europe/Kaliningrad', 'Калининград — UTC+2'],
  ['Europe/Moscow', 'Москва — UTC+3'],
  ['Europe/Samara', 'Самара — UTC+4'],
  ['Asia/Yekaterinburg', 'Екатеринбург — UTC+5'],
  ['Asia/Omsk', 'Омск — UTC+6'],
  ['Asia/Krasnoyarsk', 'Красноярск — UTC+7'],
  ['Asia/Irkutsk', 'Иркутск — UTC+8'],
  ['Asia/Yakutsk', 'Якутск — UTC+9'],
  ['Asia/Vladivostok', 'Владивосток — UTC+10'],
  ['Asia/Magadan', 'Магадан — UTC+11'],
  ['Asia/Kamchatka', 'Камчатка — UTC+12'],
] as const

const catalog = await useAsyncData('communities-catalog', () => getCommunities({ limit: 50 }, accessToken.value), {
  server: false,
  default: () => [],
  watch: [accessToken],
})

const loadMine = async () => {
  if (!accessToken.value) {
    myCommunities.value = []
    return
  }
  myPending.value = true
  myError.value = ''
  try {
    myCommunities.value = await getMyCommunities(accessToken.value)
  }
  catch (error) {
    myError.value = error instanceof Error ? error.message : 'Не удалось загрузить ваши сообщества'
  }
  finally {
    myPending.value = false
  }
}

watch(accessToken, loadMine, { immediate: true })
watch(() => route.query.mine, value => { scope.value = value === '1' ? 'mine' : 'all' })

watch([bootstrapped, accessToken, () => route.query.invite], async ([ready, token, invitation]) => {
  if (!ready || routeInviteHandled.value || typeof invitation !== 'string') return
  if (!token) {
    await navigateTo(`/?login=1&redirect=${encodeURIComponent(`/groups?invite=${invitation}`)}`)
    return
  }
  routeInviteHandled.value = true
  try {
    const membership = await acceptCommunityInvitation(token, invitation)
    await navigateTo(`/communities/${membership.groupId}`)
  }
  catch (error) {
    inviteError.value = error instanceof Error ? error.message : 'Не удалось принять приглашение'
  }
}, { immediate: true })

const visibleCommunities = computed(() => {
  const source = scope.value === 'mine' ? myCommunities.value : catalog.data.value
  const query = search.value.trim().toLocaleLowerCase('ru')
  if (!query) return source
  return source.filter(item => `${item.name} ${item.description || ''}`.toLocaleLowerCase('ru').includes(query))
})

const openCreate = () => {
  createError.value = ''
  if (creatingChurchCommunity.value && !createForm.name.trim()) {
    createForm.name = String(user.value?.profile.churchName || user.value?.profile.displayName || '').slice(0, 100)
    createForm.description = user.value?.profile.churchAddress
      ? `Адрес храма: ${user.value.profile.churchAddress}`
      : ''
  }
  createDialog.value?.showModal()
}
const closeCreate = () => createDialog.value?.close()

watch(
  [() => route.query.create, myPending, bootstrapped, churchCommunity],
  async ([requestedCreate, pending, ready, primary]) => {
    if (churchCreateLinkHandled.value || requestedCreate !== 'church' || pending || !ready) return
    churchCreateLinkHandled.value = true
    if (primary) {
      await navigateTo(`/communities/${primary.id}`)
      return
    }
    if (user.value?.accountKind === 'CHURCH' && canCreateCommunities.value) {
      await nextTick()
      openCreate()
    }
    const query = { ...route.query }
    delete query.create
    void navigateTo({ query }, { replace: true })
  },
  { immediate: true },
)

const clearCreateCover = () => {
  if (createCoverPreview.value) URL.revokeObjectURL(createCoverPreview.value)
  createCover.value = null
  createCoverPreview.value = ''
}

const setCreateCover = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  clearCreateCover()
  createCover.value = file
  createCoverPreview.value = URL.createObjectURL(file)
  input.value = ''
}

const submitCreate = async () => {
  if (!accessToken.value || !canCreateCommunities.value) return
  createPending.value = true
  createError.value = ''
  createNotice.value = ''
  try {
    let created = await createCommunity(accessToken.value, {
      name: createForm.name.trim(),
      description: createForm.description.trim() || undefined,
      groupType: createForm.groupType,
      allowComments: createForm.allowComments,
      ...(creatingChurchCommunity.value ? { timezone: createForm.timezone } : {}),
    })
    let coverWarning = ''
    if (createCover.value) {
      try {
        const uploaded = await uploadCommunityCover(accessToken.value, created.id, createCover.value)
        created = { ...created, coverUrl: uploaded.url }
      }
      catch (error) {
        coverWarning = error instanceof Error ? error.message : 'обложку загрузить не удалось'
      }
    }
    myCommunities.value = [created, ...myCommunities.value.filter(community => community.id !== created.id)]
    await navigateTo({ path: '/communities', query: { mine: '1' } })
    createForm.name = ''
    createForm.description = ''
    clearCreateCover()
    closeCreate()
    createNotice.value = coverWarning
      ? `Сообщество создано, но обложка не сохранилась: ${coverWarning}`
      : 'Сообщество создано.'
  }
  catch (error) {
    createError.value = error instanceof ApiError && error.code === 'GROUP_CREATION_DISABLED'
      ? 'Community Service пока не включил самостоятельное создание. Интерфейс и проверка роли готовы, но endpoint ещё закрыт.'
      : error instanceof Error ? error.message : 'Не удалось создать сообщество'
  }
  finally {
    createPending.value = false
  }
}

onBeforeUnmount(clearCreateCover)

const memberLabel = (community: CommunityDto) => new Intl.NumberFormat('ru-RU').format(community.memberCount || 0)

const toggleMembership = async (community: CommunityDto) => {
  if (!accessToken.value || membershipPendingId.value) return
  if (community.groupType === 'INVITE_ONLY' && community.membership?.status !== 'ACTIVE') {
    inviteCommunity.value = community
    inviteToken.value = ''
    inviteError.value = ''
    inviteDialog.value?.showModal()
    return
  }
  membershipPendingId.value = community.id
  try {
    if (community.membership?.status === 'ACTIVE') await leaveCommunity(accessToken.value, community.id)
    else await joinCommunity(accessToken.value, community.id)
    await Promise.all([catalog.refresh(), loadMine()])
  }
  finally { membershipPendingId.value = '' }
}

const enterByInvite = async () => {
  if (!accessToken.value || !inviteCommunity.value || !inviteToken.value.trim()) return
  membershipPendingId.value = inviteCommunity.value.id
  inviteError.value = ''
  try {
    await acceptCommunityInvitation(accessToken.value, inviteToken.value.trim())
    inviteDialog.value?.close()
    await Promise.all([catalog.refresh(), loadMine()])
  }
  catch (error) { inviteError.value = error instanceof Error ? error.message : 'Не удалось войти в сообщество' }
  finally { membershipPendingId.value = '' }
}

const openCommunityModeration = (community: CommunityDto, action: 'suspend' | 'archive') => {
  moderationTarget.value = community
  moderationError.value = ''
  moderationAction.value = action
  moderationReason.value = action === 'suspend'
    ? 'Сообщество временно заблокировано модератором'
    : 'Сообщество убрано из общего каталога модератором'
  moderationDialog.value?.showModal()
}

const closeCommunityModeration = () => {
  if (!moderationPending.value) moderationDialog.value?.close()
}

const submitCommunityModeration = async () => {
  if (!accessToken.value || !moderationTarget.value || !canModerateGroups.value || moderationPending.value) return
  moderationPending.value = true
  moderationError.value = ''
  try {
    await moderateCommunity(
      accessToken.value,
      moderationTarget.value.id,
      moderationAction.value,
      moderationReason.value.trim(),
    )
    moderationDialog.value?.close()
    moderationTarget.value = null
    await Promise.all([catalog.refresh(), loadMine()])
  }
  catch (error) {
    moderationError.value = error instanceof Error ? error.message : 'Не удалось изменить доступность сообщества'
  }
  finally {
    moderationPending.value = false
  }
}

useSeoMeta({ title: 'Сообщества — Молитва Воина' })
</script>

<template>
  <AppShell :title="pageTitle" :breadcrumb="pageBreadcrumb" :active="scope === 'mine' ? 'my-communities' : 'communities'">
    <section class="product-page">
      <header class="legacy-list-actions">
        <AppButton v-if="canCreateCommunities" @click="openCreate">Создать сообщество</AppButton>
        <label class="product-search"><input v-model="search" type="search" placeholder="Найти..." aria-label="Поиск сообщества"></label>
      </header>

      <p v-if="createNotice" class="product-message" :class="{ 'product-message--error': createNotice.includes('но обложка') }" role="status">{{ createNotice }}</p>
      <p v-if="moderationError" class="product-message product-message--error" role="alert">{{ moderationError }}</p>

      <div v-if="(scope === 'all' && catalog.pending.value) || (scope === 'mine' && myPending)" class="product-state" aria-live="polite">
        <span class="product-spinner" /> Загружаем сообщества…
      </div>
      <div v-else-if="scope === 'all' && catalog.error.value" class="product-state product-state--error">
        <strong>Не удалось загрузить каталог</strong>
        <span>{{ catalog.error.value.message }}</span>
        <AppButton variant="secondary" @click="catalog.refresh">Повторить</AppButton>
      </div>
      <div v-else-if="scope === 'mine' && myError" class="product-state product-state--error">
        <strong>Не удалось загрузить ваши сообщества</strong>
        <span>{{ myError }}</span>
        <AppButton variant="secondary" @click="loadMine">Повторить</AppButton>
      </div>
      <div v-else-if="!visibleCommunities.length" class="product-state">
        <strong>{{ search ? 'Ничего не найдено' : scope === 'mine' ? 'У вас пока нет сообществ' : 'Каталог пока пуст' }}</strong>
        <span>{{ search ? 'Попробуйте изменить поисковый запрос.' : canCreateCommunities ? 'Ваши права позволяют создать первое сообщество.' : 'Новые сообщества появятся здесь после публикации.' }}</span>
      </div>

      <div v-else class="legacy-community-grid">
        <article v-for="community in visibleCommunities" :key="community.id" class="legacy-community-card">
          <NuxtLink :to="scope === 'mine' ? `/communities/${community.id}?from=mine` : `/communities/${community.id}`">
            <img v-if="community.coverUrl" :src="community.coverUrl" alt="" loading="lazy">
            <span v-else class="legacy-community-card__logo">{{ community.name.slice(0, 1).toUpperCase() }}</span>
            <div><h2>{{ community.name }}</h2><p>{{ community.description }}</p></div>
          </NuxtLink>
          <footer>
            <button v-if="authenticated && community.membership?.role !== 'OWNER'" type="button" :class="community.membership?.status === 'ACTIVE' ? 'legacy-btn legacy-btn--success' : community.groupType === 'INVITE_ONLY' ? 'legacy-btn legacy-btn--primary' : 'legacy-btn legacy-btn--info'" :disabled="membershipPendingId === community.id" @click="toggleMembership(community)">{{ community.membership?.status === 'ACTIVE' ? 'Вы подписаны' : community.groupType === 'INVITE_ONLY' ? 'Войти' : 'Подписаться' }}</button>
            <span>◎ {{ memberLabel(community) }}</span>
          </footer>
          <div v-if="canModerateGroups && scope === 'all'" class="legacy-community-card__moderation">
            <button type="button" @click="openCommunityModeration(community, 'suspend')">Заблокировать</button>
            <button type="button" @click="openCommunityModeration(community, 'archive')">Убрать из каталога</button>
          </div>
        </article>
      </div>
    </section>

    <dialog ref="createDialog" class="product-dialog" aria-labelledby="create-community-title">
      <form class="product-form" @submit.prevent="submitCreate">
        <header>
          <div><h2 id="create-community-title">Создать сообщество</h2></div>
          <button type="button" aria-label="Закрыть" @click="closeCreate">×</button>
        </header>
        <label>
          <span>Название сообщества</span>
          <input v-model="createForm.name" required maxlength="50" autofocus>
        </label>
        <label>
          <span>Описание сообщества</span>
          <textarea v-model="createForm.description" required maxlength="100" rows="5" />
        </label>
        <label v-if="creatingChurchCommunity">
          <span>Часовой пояс храма</span>
          <select v-model="createForm.timezone" required>
            <option v-for="option in timezoneOptions" :key="option[0]" :value="option[0]">{{ option[1] }}</option>
          </select>
          <small>Используется для расписания богослужений и общих молитв.</small>
        </label>
        <fieldset class="legacy-radio-group"><label><input v-model="createForm.allowComments" type="radio" :value="true"> Комментарии разрешены</label><label><input v-model="createForm.allowComments" type="radio" :value="false"> Комментарии запрещены</label></fieldset>
        <fieldset class="legacy-radio-group"><label><input v-model="createForm.groupType" type="radio" value="PUBLIC"> Открытое сообщество</label><label><input v-model="createForm.groupType" type="radio" value="INVITE_ONLY"> Закрытое сообщество</label></fieldset>
        <p v-if="createError" class="product-message product-message--error" role="alert">{{ createError }}</p>
        <footer>
          <AppButton type="submit" :disabled="createPending || !createForm.name.trim() || !createForm.description.trim()">{{ createPending ? 'Создание…' : 'Создать сообщество' }}</AppButton>
        </footer>
      </form>
    </dialog>

    <dialog ref="inviteDialog" class="product-dialog" aria-labelledby="enter-community-title">
      <form class="product-form" @submit.prevent="enterByInvite">
        <header><h2 id="enter-community-title">Это закрытое сообщество</h2><button type="button" aria-label="Закрыть" @click="inviteDialog?.close()">×</button></header>
        <p>Для входа Вам необходимо ввести пригласительный код (инвайт)</p>
        <input v-model="inviteToken" required maxlength="50" autocomplete="off">
        <p v-if="inviteError" class="product-message product-message--error" role="alert">{{ inviteError }}</p>
        <footer><AppButton type="submit" :disabled="Boolean(membershipPendingId) || !inviteToken.trim()">Войти</AppButton><AppButton type="button" variant="secondary" @click="inviteDialog?.close()">Закрыть</AppButton></footer>
      </form>
    </dialog>

    <dialog ref="moderationDialog" class="confirm-dialog" aria-labelledby="community-moderation-title" @close="moderationTarget = null">
      <form @submit.prevent="submitCommunityModeration">
        <h2 id="community-moderation-title">{{ moderationAction === 'suspend' ? 'Заблокировать сообщество?' : 'Убрать сообщество из каталога?' }}</h2>
        <p>«{{ moderationTarget?.name }}» перестанет отображаться в общем списке и не будет доступно обычным пользователям.</p>
        <label><span>Причина</span><textarea v-model="moderationReason" required minlength="3" maxlength="5000" /></label>
        <div><AppButton type="button" variant="secondary" :disabled="moderationPending" @click="closeCommunityModeration">Отмена</AppButton><AppButton type="submit" variant="danger" :disabled="moderationPending || moderationReason.trim().length < 3">{{ moderationPending ? 'Сохраняем…' : moderationAction === 'suspend' ? 'Заблокировать' : 'Убрать из каталога' }}</AppButton></div>
      </form>
    </dialog>
  </AppShell>
</template>

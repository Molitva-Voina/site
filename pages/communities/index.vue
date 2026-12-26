<script setup lang="ts">
import { acceptCommunityInvitation, createCommunity, searchCommunities, joinCommunity, leaveCommunity, moderateCommunity } from '~/shared/api/community'
import { ApiError, type CommunityDto } from '~/shared/api/types'
import { uploadCommunityCover } from '~/shared/api/media'

const { accessToken, authenticated, bootstrapped } = useAuth()
const { canCreateCommunities, hasPermission } = useProductAccess()
const { requireAuth } = useAuthRequired()
const route = useRoute()
const selectedTag = ref(0)
const scope = computed(() => route.query.mine === '1' ? 'mine' : 'all')
const pageTitle = computed(() => scope.value === 'mine' ? 'Мои сообщества' : 'Сообщества')
const pageBreadcrumb = computed(() => scope.value === 'mine' ? 'Список моих сообществ' : 'Список сообществ')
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
const createForm = reactive({ tagIds: [] as number[], name: '', description: '', website: '', allowComments: true, groupType: 'PUBLIC' as 'PUBLIC' | 'INVITE_ONLY' })
const canModerateGroups = computed(() => hasPermission('community.groups.moderate'))

const { search, term, items: visibleCommunities, pending, loadingMore, error, warning, refresh, loadMore, hasMore } =
  useSectionSearch<CommunityDto>(
    ({ q, cursor, signal }) => searchCommunities(scope.value === 'mine', q, cursor, accessToken.value, signal, selectedTag.value),
    { filters: [scope, accessToken, selectedTag], enabled: computed(() => scope.value === 'all' || Boolean(accessToken.value)) },
  )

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

const openCreate = () => {
  createError.value = ''
  createDialog.value?.showModal()
}
const closeCreate = () => createDialog.value?.close()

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
  if (!accessToken.value || !canCreateCommunities.value || !validTags(createForm.tagIds)) return
  createPending.value = true
  createError.value = ''
  createNotice.value = ''
  try {
    const created = await createCommunity(accessToken.value, {
      name: createForm.name.trim(),
      description: createForm.description.trim() || undefined,
      groupType: createForm.groupType,
      allowComments: createForm.allowComments,
      website: createForm.website,
      tagIds: createForm.tagIds,
    })
    let coverWarning = ''
    if (createCover.value) {
      try {
        await uploadCommunityCover(accessToken.value, created.id, createCover.value)
      }
      catch (error) {
        coverWarning = error instanceof Error ? error.message : 'обложку загрузить не удалось'
      }
    }
    if (scope.value === 'mine' && !term.value && !selectedTag.value) await refresh()
    selectedTag.value = 0
    search.value = ''
    await navigateTo({ path: '/communities', query: { mine: '1' } })
    createForm.name = ''
    createForm.description = ''
    createForm.website = ''
    createForm.tagIds = []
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
    await refresh()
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
    await refresh()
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
    await refresh()
  }
  catch (error) {
    moderationError.value = error instanceof Error ? error.message : 'Не удалось изменить доступность сообщества'
  }
  finally {
    moderationPending.value = false
  }
}

useSeoMeta({ title: 'Сообщества — Молитва воина Христова' })
</script>

<template>
  <AppShell :title="pageTitle" :breadcrumb="pageBreadcrumb" :active="scope === 'mine' ? 'my-communities' : 'communities'">
    <section class="product-page">
      <header v-if="scope === 'all' || authenticated" class="section-filters">
        <SectionSearch v-model="search" label="Поиск сообщества" placeholder="Название, храм или имя основателя" :maxlength="100" />
        <CatalogTagSearch v-model="selectedTag" :section="scope === 'mine' ? 'mine' : 'groups'" filter-only />
        <AppButton v-if="canCreateCommunities" @click="openCreate">Создать сообщество</AppButton>
      </header>

      <p v-if="createNotice" class="product-message" :class="{ 'product-message--error': createNotice.includes('но обложка') }" role="status">{{ createNotice }}</p>
      <p v-if="moderationError" class="product-message product-message--error" role="alert">{{ moderationError }}</p>

      <div v-if="warning" class="product-message" role="status">
        {{ warning }} <AppButton variant="secondary" @click="refresh">Повторить</AppButton>
      </div>
      <div v-if="pending || (scope === 'mine' && !bootstrapped)" class="product-state" aria-live="polite">
        <span class="product-spinner" /> Загружаем сообщества…
      </div>
      <div v-else-if="error && !visibleCommunities.length" class="product-state product-state--error" role="alert">
        <strong>Не удалось загрузить сообщества</strong>
        <span>{{ error }}</span>
        <AppButton variant="secondary" @click="refresh">Повторить</AppButton>
      </div>
      <div v-else-if="scope === 'mine' && bootstrapped && !authenticated" class="product-state">
        <strong>Войдите, чтобы увидеть свои сообщества</strong>
        <span>После входа здесь появятся сообщества, которыми вы управляете или в которых участвуете.</span>
        <AppButton @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы увидеть свои сообщества.', action: 'my-communities' })">Войти или зарегистрироваться</AppButton>
      </div>
      <div v-else-if="!visibleCommunities.length" class="product-state">
        <strong>{{ term || selectedTag ? 'Ничего не найдено' : scope === 'mine' ? 'У вас пока нет сообществ' : 'Каталог пока пуст' }}</strong>
        <span>{{ term || selectedTag ? 'Измените поисковый запрос или выберите другой тег.' : canCreateCommunities ? 'Ваши права позволяют создать первое сообщество.' : 'Новые сообщества появятся здесь после публикации.' }}</span>
      </div>

      <div v-else class="legacy-community-grid">
        <article v-for="community in visibleCommunities" :key="community.id" class="legacy-community-card">
          <NuxtLink :to="scope === 'mine' ? `/communities/${community.id}?from=mine` : `/communities/${community.id}`">
            <img v-if="community.coverUrl" :src="community.coverUrl" alt="" loading="lazy">
            <span v-else class="legacy-community-card__logo">{{ community.name.slice(0, 1).toUpperCase() }}</span>
            <div>
              <h2>{{ community.name }}</h2>
              <small v-if="community.founderName">Основатель — {{ community.founderName }}</small>
              <p>{{ community.description }}</p>
              <CatalogTagLabels :ids="community.tagIds" />
            </div>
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
      <div v-if="hasMore" class="section-more">
        <span v-if="error" role="alert">{{ error }}</span>
        <AppButton variant="secondary" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? 'Загрузка…' : 'Показать ещё' }}</AppButton>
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
        <CatalogTagPicker v-model="createForm.tagIds" :disabled="createPending" />
        <label class="form-honeypot" aria-hidden="true"><span>Сайт</span><input v-model="createForm.website" name="website_url" tabindex="-1" autocomplete="off"></label>
        <fieldset class="legacy-radio-group"><label><input v-model="createForm.allowComments" type="radio" :value="true"> Комментарии разрешены</label><label><input v-model="createForm.allowComments" type="radio" :value="false"> Комментарии запрещены</label></fieldset>
        <fieldset class="legacy-radio-group"><label><input v-model="createForm.groupType" type="radio" value="PUBLIC"> Открытое сообщество</label><label><input v-model="createForm.groupType" type="radio" value="INVITE_ONLY"> Закрытое сообщество</label></fieldset>
        <p v-if="createError" class="product-message product-message--error" role="alert">{{ createError }}</p>
        <footer>
          <AppButton type="submit" :disabled="createPending || !validTags(createForm.tagIds) || !createForm.name.trim() || !createForm.description.trim()">{{ createPending ? 'Создание…' : 'Создать сообщество' }}</AppButton>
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

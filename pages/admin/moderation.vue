<script setup lang="ts">
import {
  decideAccountReview,
  getAdminRole,
  getAdminUser,
  grantUserRole,
  listAccountReviews,
  listAdminRoles,
  listAdminUsers,
  listUserRoles,
  revokeUserRole,
  type AccountReviewDto,
  type AdminRoleAssignmentDto,
  type AdminRoleDto,
  type AdminUserDto,
  type ReviewStatus,
  type UserStatus,
} from '~/shared/api/admin'
import type { AccountKind } from '~/shared/api/types'

const { accessToken, authenticated, bootstrapped, user: currentUser } = useAuth()
const route = useRoute()
const {
  hasPermission,
  canModerateUsers,
  canManagePrayerCatalog,
  canManageLibrary,
  canModerateCommunity,
  canModerateContent,
  canManagePrayerRequestTopics,
  canModeratePrayerRequests,
  canModerateMiracles,
  canReviewPrayerSessions,
  canUseSupportWorkspace,
  canAccessModeration,
} = useProductAccess()
const hasAdministrativeWorkspace = computed(() => canReadUsers.value || canReviewAccounts.value || canManagePrayerCatalog.value || canManageLibrary.value)

const activeSection = ref<'users' | 'reviews' | 'prayers' | 'library'>('users')
const users = ref<AdminUserDto[]>([])
const reviews = ref<AccountReviewDto[]>([])
const roles = ref<AdminRoleDto[]>([])
const selectedUser = ref<AdminUserDto | null>(null)
const assignments = ref<AdminRoleAssignmentDto[]>([])
const usersMeta = reactive({ total: 0, page: 1, totalPages: 1 })
const pending = ref(false)
const detailPending = ref(false)
const rolesPending = ref(false)
const reviewPendingId = ref('')
const rolePendingIds = ref<string[]>([])
const errorMessage = ref('')
const notice = ref('')
const search = ref('')
const statusFilter = ref<'' | UserStatus>('')
const kindFilter = ref<'' | AccountKind>('')
const reviewReasons = reactive<Record<string, string>>({})

const canReadUsers = computed(() => hasPermission('identity.users.read'))
const canReviewAccounts = computed(() => hasPermission('identity.users.review'))
const isOwnAccount = (userId?: string) => !currentUser.value || userId === currentUser.value.id
const canManageRoles = computed(() => hasPermission('identity.roles.manage'))
const pendingReviewCount = computed(() => reviews.value.filter(review => review.status === 'PENDING').length)

const syncActiveSection = () => {
  const requested = typeof route.query.section === 'string' ? route.query.section : ''
  const available = [
    ...(canReadUsers.value ? ['users' as const] : []),
    ...(canReviewAccounts.value ? ['reviews' as const] : []),
    ...(canManagePrayerCatalog.value ? ['prayers' as const] : []),
    ...(canManageLibrary.value ? ['library' as const] : []),
  ]
  activeSection.value = available.includes(requested as typeof available[number])
    ? requested as typeof activeSection.value
    : available[0] || 'users'
}

const accountKindLabel = (kind: AccountKind) => ({
  LAYPERSON: 'Пользователь',
  CLERGY: 'Священнослужитель',
  CHURCH: 'Храм',
}[kind])

const statusLabel = (status: UserStatus) => ({
  PENDING: 'Ожидает активации',
  ACTIVE: 'Активен',
  BLOCKED: 'Заблокирован',
  DELETED: 'Удалён',
}[status])

const reviewLabel = (status?: ReviewStatus) => ({
  NOT_REQUIRED: 'Проверка не требуется',
  PENDING: 'Ожидает подтверждения',
  APPROVED: 'Подтверждён',
  REJECTED: 'Отклонён',
}[status || 'NOT_REQUIRED'])

const formatDate = (value?: string | null) => value
  ? new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Europe/Moscow',
    }).format(new Date(value))
  : '—'

const activeAssignments = computed(() => assignments.value.filter(assignment => {
  if (assignment.revokedAt) return false
  return !assignment.expiresAt || new Date(assignment.expiresAt).getTime() > Date.now()
}))

const assignedRoleIds = computed(() => new Set(activeAssignments.value.map(assignment => assignment.roleId)))
const effectivePermissions = computed(() => {
  const permissions = new Set<string>()
  for (const role of roles.value) {
    if (!assignedRoleIds.value.has(role.id)) continue
    for (const link of role.permissions || []) permissions.add(link.permission.code)
  }
  return [...permissions].sort((a, b) => a.localeCompare(b))
})

const loadRoles = async () => {
  if (!accessToken.value || !canManageRoles.value) return
  rolesPending.value = true
  try {
    const roleList = (await listAdminRoles(accessToken.value)).filter(role => role.isActive)
    roles.value = await Promise.all(roleList.map(async (role) => {
      try {
        return await getAdminRole(accessToken.value!, role.id)
      }
      catch {
        return role
      }
    }))
  }
  finally {
    rolesPending.value = false
  }
}

const loadUsers = async (page = 1) => {
  if (!accessToken.value || !canReadUsers.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    const query = search.value.trim()
    const result = await listAdminUsers(accessToken.value, {
      page,
      limit: 30,
      ...(query && !/^\d+$/.test(query)
        ? query.includes('@') ? { email: query } : { displayName: query }
        : {}),
      status: statusFilter.value || undefined,
      accountKind: kindFilter.value || undefined,
    })
    users.value = result.items
    usersMeta.total = Number(result.meta.total || result.items.length)
    usersMeta.page = Number(result.meta.page || page)
    usersMeta.totalPages = Number(result.meta.totalPages || 1)
    if (query && /^\d+$/.test(query)) {
      const exact = await getAdminUser(accessToken.value, query)
      users.value = [exact]
      usersMeta.total = 1
    }
    if (selectedUser.value && !users.value.some(user => user.id === selectedUser.value?.id)) selectedUser.value = null
  }
  catch (error) {
    users.value = []
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить пользователей'
  }
  finally {
    pending.value = false
  }
}

const loadReviews = async () => {
  if (!accessToken.value || !canReviewAccounts.value) return
  errorMessage.value = ''
  try {
    const result = await listAccountReviews(accessToken.value, { limit: 50, status: 'PENDING' })
    reviews.value = result.items
    for (const review of result.items) reviewReasons[review.id] ||= 'Профиль и предоставленные данные проверены администратором'
  }
  catch (error) {
    reviews.value = []
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить заявки на подтверждение'
  }
}

const selectUser = async (user: AdminUserDto) => {
  if (!accessToken.value) return
  detailPending.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const [details, userRoles] = await Promise.all([
      getAdminUser(accessToken.value, user.id),
      canManageRoles.value ? listUserRoles(accessToken.value, user.id) : Promise.resolve([]),
    ])
    selectedUser.value = details
    assignments.value = userRoles
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось открыть пользователя'
  }
  finally {
    detailPending.value = false
  }
}

const toggleRole = async (role: AdminRoleDto) => {
  if (!accessToken.value || !selectedUser.value || isOwnAccount(selectedUser.value.id) || rolePendingIds.value.includes(role.id)) return
  rolePendingIds.value = [...rolePendingIds.value, role.id]
  errorMessage.value = ''
  notice.value = ''
  try {
    if (assignedRoleIds.value.has(role.id)) {
      await revokeUserRole(
        accessToken.value,
        selectedUser.value.id,
        role.id,
        'Роль отозвана администратором через панель модерации',
      )
      notice.value = `Роль «${role.name}» отозвана.`
    }
    else {
      await grantUserRole(accessToken.value, selectedUser.value.id, role.id)
      notice.value = `Роль «${role.name}» назначена.`
    }
    assignments.value = await listUserRoles(accessToken.value, selectedUser.value.id)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось изменить роль пользователя'
  }
  finally {
    rolePendingIds.value = rolePendingIds.value.filter(id => id !== role.id)
  }
}

const decideReview = async (review: AccountReviewDto, decision: 'APPROVE' | 'REJECT') => {
  if (!accessToken.value || isOwnAccount(review.userId) || reviewPendingId.value) return
  const reason = reviewReasons[review.id]?.trim()
  if (!reason || reason.length < 3) {
    errorMessage.value = 'Укажите причину решения — минимум три символа.'
    return
  }
  reviewPendingId.value = review.id
  errorMessage.value = ''
  notice.value = ''
  try {
    await decideAccountReview(accessToken.value, review.id, decision, reason)
    reviews.value = reviews.value.filter(item => item.id !== review.id)
    notice.value = decision === 'APPROVE'
      ? `Аккаунт «${review.user.profile.displayName}» подтверждён.`
      : `Заявка «${review.user.profile.displayName}» отклонена.`
    if (canReadUsers.value) await loadUsers(usersMeta.page)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось сохранить решение'
  }
  finally {
    reviewPendingId.value = ''
  }
}

const initialize = async () => {
  if (!accessToken.value || !canAccessModeration.value) return
  syncActiveSection()
  await Promise.all([
    canReadUsers.value ? loadUsers() : Promise.resolve(),
    canReviewAccounts.value ? loadReviews() : Promise.resolve(),
    canManageRoles.value ? loadRoles() : Promise.resolve(),
  ])
}

watch(
  [accessToken, canAccessModeration, canReadUsers, canReviewAccounts, canManageRoles, canManagePrayerCatalog, canManageLibrary],
  initialize,
  { immediate: true },
)
watch(() => route.query.section, syncActiveSection)

useSeoMeta({ title: 'Администрирование — Молитва Воина' })
</script>

<template>
  <AppShell title="Модерация" active="moderation">
    <section v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> Восстанавливаем сессию…</section>
    <AuthRequiredState
      v-else-if="!authenticated"
      title="Для модерации нужен вход"
      description="Войдите в аккаунт с административными полномочиями, чтобы открыть рабочее место."
      action="admin-moderation"
    />
    <section v-else-if="!canAccessModeration" class="product-empty-state">
      <span aria-hidden="true">⚙</span>
      <p>служебный раздел</p>
      <h2>Недостаточно прав</h2>
      <p>Панель доступна только аккаунтам с административными правами.</p>
      <AppButton to="/profile">Вернуться в профиль</AppButton>
    </section>

    <ModerationWorkspace
      v-else-if="!hasAdministrativeWorkspace"
      active-section="overview"
      eyebrow="служебный раздел"
      title="Рабочее место"
      description="Доступные инструменты определяются вашими полномочиями. Навигация остаётся доступной в каждом разделе."
    >
      <div class="moderation-workspace-cards">
        <NuxtLink v-if="canModerateContent" to="/admin/posts"><strong>Модерация публикаций</strong><span>Проверяйте скрытые публикации и восстанавливайте ошибочно снятый контент.</span></NuxtLink>
        <NuxtLink v-if="canModerateCommunity && !canModerateContent" to="/communities"><strong>Модерация сообществ</strong><span>Откройте каталог, чтобы управлять доступностью сообществ.</span></NuxtLink>
        <NuxtLink v-if="canManagePrayerRequestTopics" to="/admin/prayer-request-topics"><strong>Готовые прошения</strong><span>Расширяйте список тем, которые публикуются без ручного подтверждения.</span></NuxtLink>
        <NuxtLink v-if="canModeratePrayerRequests" to="/admin/prayer-requests"><strong>Подтверждение прошений</strong><span>Общая очередь собственных текстов из всех сообществ.</span></NuxtLink>
        <NuxtLink v-if="canModerateMiracles" to="/admin/miracles"><strong>Подтверждение чудес</strong><span>Проверяйте свидетельства обычных пользователей перед публикацией.</span></NuxtLink>
        <NuxtLink v-if="canReviewPrayerSessions" to="/prayer-approvals"><strong>Благословения</strong><span>Очередь заявок на молитвенные эфиры.</span></NuxtLink>
        <NuxtLink v-if="canUseSupportWorkspace" to="/support"><strong>Поддержка</strong><span>Очередь пользовательских обращений.</span></NuxtLink>
      </div>
    </ModerationWorkspace>
    <ModerationWorkspace
      v-else
      :active-section="activeSection"
      description="Управляйте пользователями, полномочиями, молитвословом, библиотекой и очередями проверки."
    >
      <template #summary>
        <dl v-if="canModerateUsers">
          <div><dt>Пользователей</dt><dd>{{ usersMeta.total }}</dd></div>
          <div><dt>Ждут проверки</dt><dd>{{ pendingReviewCount }}</dd></div>
          <div><dt>Активных ролей</dt><dd>{{ roles.length }}</dd></div>
        </dl>
      </template>
      <template #badge-reviews><span v-if="pendingReviewCount">{{ pendingReviewCount }}</span></template>

      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>

      <template v-if="activeSection === 'users' && canReadUsers">
        <form class="moderation-toolbar" @submit.prevent="loadUsers(1)">
          <label class="moderation-search">
            <span aria-hidden="true">⌕</span>
            <input v-model="search" type="search" placeholder="Имя, email или ID пользователя" aria-label="Поиск пользователя">
          </label>
          <select v-model="statusFilter" aria-label="Статус пользователя">
            <option value="">Все статусы</option>
            <option value="ACTIVE">Активные</option>
            <option value="PENDING">Ожидают активации</option>
            <option value="BLOCKED">Заблокированные</option>
            <option value="DELETED">Удалённые</option>
          </select>
          <select v-model="kindFilter" aria-label="Тип аккаунта">
            <option value="">Все типы</option>
            <option value="LAYPERSON">Пользователи</option>
            <option value="CLERGY">Священнослужители</option>
            <option value="CHURCH">Храмы</option>
          </select>
          <AppButton type="submit" :disabled="pending">{{ pending ? 'Ищем…' : 'Найти' }}</AppButton>
        </form>

        <div class="moderation-workspace">
          <section class="moderation-users" aria-label="Найденные пользователи">
            <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем пользователей…</div>
            <button
              v-for="person in users"
              v-else
              :key="person.id"
              type="button"
              class="moderation-user-card"
              :class="{ active: selectedUser?.id === person.id }"
              @click="selectUser(person)"
            >
              <span class="moderation-avatar" aria-hidden="true">{{ person.profile.displayName.slice(0, 1).toUpperCase() }}</span>
              <span>
                <strong>{{ person.profile.displayName }}</strong>
                <small>{{ person.email }}</small>
                <em>{{ accountKindLabel(person.accountKind) }} · {{ statusLabel(person.status) }}</em>
              </span>
              <b aria-hidden="true">›</b>
            </button>
            <div v-if="!pending && !users.length" class="moderation-empty">Никого не найдено. Измените запрос или фильтры.</div>
          </section>

          <aside class="moderation-detail" aria-live="polite">
            <div v-if="detailPending" class="product-state"><span class="product-spinner" /> Открываем профиль…</div>
            <div v-else-if="!selectedUser" class="moderation-detail__placeholder">
              <span aria-hidden="true">⌕</span>
              <h3>Выберите пользователя</h3>
              <p>Здесь появятся его роли, эффективные permissions и статус проверки.</p>
            </div>
            <template v-else>
              <header class="moderation-detail__header">
                <span class="moderation-avatar moderation-avatar--large" aria-hidden="true">{{ selectedUser.profile.displayName.slice(0, 1).toUpperCase() }}</span>
                <div>
                  <p>#{{ selectedUser.id }}</p>
                  <h3>{{ selectedUser.profile.displayName }}</h3>
                  <span>{{ selectedUser.email }}</span>
                </div>
              </header>

              <dl class="moderation-facts">
                <div><dt>Тип аккаунта</dt><dd>{{ accountKindLabel(selectedUser.accountKind) }}</dd></div>
                <div><dt>Статус</dt><dd>{{ statusLabel(selectedUser.status) }}</dd></div>
                <div><dt>Email</dt><dd>{{ selectedUser.emailVerifiedAt ? 'Подтверждён' : 'Не подтверждён' }}</dd></div>
                <div><dt>Проверка</dt><dd>{{ reviewLabel(selectedUser.accountReview?.status) }}</dd></div>
                <div><dt>Создан</dt><dd>{{ formatDate(selectedUser.createdAt) }}</dd></div>
              </dl>

              <section v-if="canManageRoles" class="moderation-roles">
                <header><div><p>роли пользователя</p><h4>Управление правами</h4></div><span>{{ activeAssignments.length }} назначено</span></header>
                <p v-if="isOwnAccount(selectedUser.id)">Ваши права может изменить только другой сотрудник с доступом к управлению ролями.</p>
                <p v-else>Permissions выдаются через роли. Изменение применяется ко всему сайту после обновления сессии пользователя.</p>
                <div v-if="rolesPending" class="product-state"><span class="product-spinner" /> Загружаем роли…</div>
                <label v-for="role in roles" v-else :key="role.id" class="moderation-role" :class="{ active: assignedRoleIds.has(role.id) }">
                  <input
                    type="checkbox"
                    :checked="assignedRoleIds.has(role.id)"
                    :disabled="isOwnAccount(selectedUser.id) || rolePendingIds.includes(role.id)"
                    @change="toggleRole(role)"
                  >
                  <span><strong>{{ role.name }}</strong><small>{{ role.description || role.code }}</small></span>
                  <em>Права ({{ role.permissions?.length ?? role._count?.permissions ?? 0 }})</em>
                </label>
              </section>

              <section class="moderation-permissions">
                <header><p>эффективные permissions</p><span>{{ effectivePermissions.length }}</span></header>
                <div v-if="effectivePermissions.length">
                  <code v-for="permission in effectivePermissions" :key="permission">{{ permission }}</code>
                </div>
                <p v-else>{{ canManageRoles ? 'У назначенных ролей нет доступных permissions.' : 'Для просмотра permissions требуется право identity.roles.manage.' }}</p>
              </section>
            </template>
          </aside>
        </div>
      </template>

      <section v-else-if="activeSection === 'reviews' && canReviewAccounts" class="moderation-reviews">
        <header>
          <div><p>проверка служения</p><h3>Новые священнослужители и храмы</h3></div>
          <button type="button" @click="loadReviews">Обновить</button>
        </header>
        <article v-for="review in reviews" :key="review.id" class="moderation-review-card">
          <div class="moderation-review-card__person">
            <span class="moderation-avatar" aria-hidden="true">{{ review.user.profile.displayName.slice(0, 1).toUpperCase() }}</span>
            <div>
              <p>{{ accountKindLabel(review.user.accountKind) }}</p>
              <h4>{{ review.user.profile.displayName }}</h4>
              <span>{{ review.user.email }} · заявка от {{ formatDate(review.submittedAt) }}</span>
            </div>
          </div>
          <dl>
            <div v-if="review.user.profile.churchName"><dt>Храм</dt><dd>{{ review.user.profile.churchName }}</dd></div>
            <div v-if="review.user.profile.churchAddress"><dt>Адрес</dt><dd>{{ review.user.profile.churchAddress }}</dd></div>
            <div v-if="review.user.profile.supervisorName"><dt>Духовный руководитель</dt><dd>{{ review.user.profile.supervisorName }}</dd></div>
            <div v-if="review.user.profile.supervisorPhone"><dt>Контакт руководителя</dt><dd>{{ review.user.profile.supervisorPhone }}</dd></div>
          </dl>
          <label>
            <span>Комментарий к решению</span>
            <textarea v-model="reviewReasons[review.id]" :disabled="isOwnAccount(review.userId)" rows="2" maxlength="2000" />
          </label>
          <footer>
            <AppButton variant="secondary" :disabled="isOwnAccount(review.userId) || Boolean(reviewPendingId)" @click="decideReview(review, 'REJECT')">Отклонить</AppButton>
            <AppButton :disabled="isOwnAccount(review.userId) || Boolean(reviewPendingId)" @click="decideReview(review, 'APPROVE')">
              {{ reviewPendingId === review.id ? 'Сохраняем…' : 'Подтвердить аккаунт' }}
            </AppButton>
          </footer>
        </article>
        <div v-if="!reviews.length" class="product-empty-state moderation-review-empty">
          <span aria-hidden="true">✓</span>
          <p>очередь разобрана</p>
          <h2>Новых заявок нет</h2>
          <p>Когда зарегистрируется священнослужитель или храм, заявка появится здесь.</p>
        </div>
      </section>
      <PrayerCatalogAdmin v-else-if="activeSection === 'prayers' && canManagePrayerCatalog" />
      <LibraryAdmin v-else-if="activeSection === 'library' && canManageLibrary" />
    </ModerationWorkspace>
  </AppShell>
</template>

<style scoped>
.moderation-workspace-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1rem; padding: 1.25rem 0; }
.moderation-workspace-cards a { display: grid; gap: .6rem; padding: 1.25rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.moderation-workspace-cards span { color: var(--text-secondary); line-height: 1.5; }
</style>

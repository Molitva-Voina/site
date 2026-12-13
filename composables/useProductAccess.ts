export const useProductAccess = () => {
  const { user, authenticated } = useAuth()
  const hasPermission = (permission: string) => Boolean(
    user.value?.permissions?.includes('*') || user.value?.permissions?.includes(permission),
  )
  const isReligiousAccount = computed(() => user.value?.accountKind === 'CLERGY' || user.value?.accountKind === 'CHURCH')
  const hasApprovedReligiousAccount = computed(() => Boolean(
    user.value?.status === 'ACTIVE'
    && isReligiousAccount.value
    && user.value.accountReview?.status === 'APPROVED',
  ))
  const isAdministrator = computed(() => Boolean(user.value?.roles?.includes('admin')))
  const isLaypersonAdministrator = computed(() => isAdministrator.value && user.value?.accountKind === 'LAYPERSON')
  const canCreateCommunities = computed(() => Boolean(
    authenticated.value
    && (hasApprovedReligiousAccount.value || hasPermission('community.groups.create')),
  ))
  const canCreateBroadcasts = computed(() => Boolean(
    authenticated.value
    && user.value?.status === 'ACTIVE'
    && !isLaypersonAdministrator.value
    && ['LAYPERSON', 'CLERGY', 'CHURCH'].includes(user.value.accountKind),
  ))
  const canModerateUsers = computed(() => Boolean(
    authenticated.value
    && (
      hasPermission('identity.users.read')
      || hasPermission('identity.users.review')
      || hasPermission('identity.roles.manage')
    ),
  ))
  const canManagePrayerCatalog = computed(() => Boolean(
    authenticated.value && hasPermission('content.catalog.manage'),
  ))
  const canManageLibrary = computed(() => Boolean(
    authenticated.value && hasPermission('content.catalog.manage'),
  ))
  const canManageLanding = computed(() => Boolean(
    authenticated.value && user.value?.status === 'ACTIVE' && user.value.permissions.includes('content.landing.manage'),
  ))
  const canModerateContent = computed(() => Boolean(
    authenticated.value && (
      hasPermission('community.content.moderate')
      || hasPermission('community.content.delete_any')
    ),
  ))
  const canModerateCommunity = computed(() => Boolean(
    canModerateContent.value || (authenticated.value && hasPermission('community.groups.moderate')),
  ))
  const canManagePrayerRequestTopics = computed(() => Boolean(
    authenticated.value && (
      hasPermission('prayer.moderation.manage')
      || hasPermission('prayer.requests.manage')
      || hasPermission('community.content.moderate')
    ),
  ))
  const canModeratePrayerRequests = computed(() => canManagePrayerRequestTopics.value)
  const canModerateMiracles = computed(() => Boolean(
    authenticated.value && hasPermission('community.content.moderate'),
  ))
  const hasPrayerReviewPermission = computed(() => Boolean(
    authenticated.value && (
      hasPermission('prayer.requests.review')
      || hasPermission('prayer.requests.manage')
    ),
  ))
  const canReviewPrayerSessions = computed(() => hasPrayerReviewPermission.value
    || (authenticated.value && hasApprovedReligiousAccount.value))
  const canUseSupportWorkspace = computed(() => Boolean(
    authenticated.value && hasPermission('support.read'),
  ))
  const hasModerationPermissions = computed(() => Boolean(
    canModerateUsers.value
    || canManagePrayerCatalog.value
    || canManageLibrary.value
    || canManageLanding.value
    || canModerateCommunity.value
    || canManagePrayerRequestTopics.value
    || canModeratePrayerRequests.value
    || canModerateMiracles.value
    || hasPrayerReviewPermission.value
    || canUseSupportWorkspace.value,
  ))
  const canAccessModeration = computed(() => hasModerationPermissions.value || canReviewPrayerSessions.value)
  const accountKindLabel = computed(() => {
    if (user.value?.accountKind === 'CLERGY') return 'Священнослужитель'
    if (user.value?.accountKind === 'CHURCH') return 'Храм'
    if (user.value?.roles.includes('admin')) return 'Администратор'
    if (user.value?.roles.includes('support_agent')) return 'Специалист поддержки'
    if (user.value?.roles.includes('blesser')) return 'Благословляющий'
    if (user.value?.roles.includes('content_moderator')) return 'Модератор контента'
    if (user.value?.roles.includes('moderator')) return 'Модератор'
    return 'Участник'
  })

  return {
    hasPermission,
    isAdministrator,
    isLaypersonAdministrator,
    isReligiousAccount,
    canCreateCommunities,
    canCreateBroadcasts,
    hasApprovedReligiousAccount,
    canModerateUsers,
    canManagePrayerCatalog,
    canManageLibrary,
    canManageLanding,
    canModerateCommunity,
    canModerateContent,
    canManagePrayerRequestTopics,
    canModeratePrayerRequests,
    canModerateMiracles,
    canReviewPrayerSessions,
    canUseSupportWorkspace,
    canAccessModeration,
    hasModerationPermissions,
    accountKindLabel,
  }
}

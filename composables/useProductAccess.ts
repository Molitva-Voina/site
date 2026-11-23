export const useProductAccess = () => {
  const { user, authenticated } = useAuth()
  const hasPermission = (permission: string) => Boolean(
    user.value?.permissions?.includes('*') || user.value?.permissions?.includes(permission),
  )
  const hasApprovedReligiousAccount = computed(() => Boolean(
    user.value?.status === 'ACTIVE'
    && (user.value.accountKind === 'CLERGY' || user.value.accountKind === 'CHURCH')
    && user.value.accountReview?.status === 'APPROVED',
  ))
  const isAdministrator = computed(() => Boolean(user.value?.roles?.includes('admin')))
  const canCreateCommunities = computed(() => Boolean(
    authenticated.value
    && (hasApprovedReligiousAccount.value || hasPermission('community.groups.create')),
  ))
  const canCreateBroadcasts = computed(() => Boolean(
    authenticated.value
    && user.value?.status === 'ACTIVE'
    && !isAdministrator.value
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
    authenticated.value && hasPermission('content.cms.manage'),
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
  const canReviewPrayerSessions = computed(() => Boolean(
    authenticated.value && (
      hasApprovedReligiousAccount.value
      ||
      hasPermission('prayer.requests.review')
      || hasPermission('prayer.requests.manage')
    ),
  ))
  const canUseSupportWorkspace = computed(() => Boolean(
    authenticated.value && hasPermission('support.read'),
  ))
  const canAccessModeration = computed(() => Boolean(
    canModerateUsers.value
    || canManagePrayerCatalog.value
    || canManageLibrary.value
    || canManageLanding.value
    || canModerateCommunity.value
    || canManagePrayerRequestTopics.value
    || canModeratePrayerRequests.value
    || canModerateMiracles.value
    || canReviewPrayerSessions.value
    || canUseSupportWorkspace.value,
  ))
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
    accountKindLabel,
  }
}

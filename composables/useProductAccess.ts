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
  const canCreateCommunities = computed(() => Boolean(
    authenticated.value
    && (hasApprovedReligiousAccount.value || hasPermission('community.groups.create')),
  ))
  const canCreateBroadcasts = computed(() => Boolean(
    authenticated.value
    && hasPermission('prayer.sessions.manage'),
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
  const canAccessModeration = computed(() => Boolean(
    canModerateUsers.value || canManagePrayerCatalog.value || canManageLibrary.value,
  ))
  const accountKindLabel = computed(() => {
    if (user.value?.accountKind === 'CLERGY') return 'Священнослужитель'
    if (user.value?.accountKind === 'CHURCH') return 'Храм'
    return 'Участник'
  })

  return {
    hasPermission,
    canCreateCommunities,
    canCreateBroadcasts,
    hasApprovedReligiousAccount,
    canModerateUsers,
    canManagePrayerCatalog,
    canManageLibrary,
    canAccessModeration,
    accountKindLabel,
  }
}

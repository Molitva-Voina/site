export const useProductAccess = () => {
  const { user, authenticated } = useAuth()
  const hasPermission = (permission: string) => Boolean(
    user.value?.permissions?.includes('*') || user.value?.permissions?.includes(permission),
  )
  const canCreateCommunities = computed(() => Boolean(
    authenticated.value
    && hasPermission('community.groups.create'),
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
  const accountKindLabel = computed(() => {
    if (user.value?.accountKind === 'CLERGY') return 'Священнослужитель'
    if (user.value?.accountKind === 'CHURCH') return 'Храм'
    return 'Участник'
  })

  return { hasPermission, canCreateCommunities, canCreateBroadcasts, canModerateUsers, accountKindLabel }
}

<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  breadcrumb?: string
  active?: 'home' | 'prayers' | 'prayer-requests' | 'miracles' | 'prayerbook' | 'broadcasts' | 'my-broadcasts' | 'communities' | 'my-communities' | 'library' | 'landing-editor' | 'profile' | 'moderation' | 'prayer-approvals' | 'support' | 'more'
  mobileBackTo?: string
}>(), {
  title: 'Молитва Воина',
  breadcrumb: '',
  active: 'communities',
  mobileBackTo: undefined,
})

const auth = useAuth()
const route = useRoute()
const router = useRouter()
const { accountKindLabel, canAccessModeration, canCreateBroadcasts, canManageLanding, canReviewPrayerSessions, canUseSupportWorkspace, isAdministrator } = useProductAccess()
const { openPrayerRequest } = usePrayerRequestDialog()
const sidebarOpen = ref(false)
const sidebarCollapsed = ref(false)
const isMobileViewport = ref(false)
const profileOpen = ref(false)
let mobileViewportQuery: MediaQueryList | undefined

const profileName = computed(() => auth.user.value?.profile.churchName
  || auth.user.value?.profile.displayName
  || (auth.authenticated.value ? 'Профиль' : 'Войти'))
const avatarUrl = computed(() => auth.user.value?.profile.avatarUrl || '')
const isReligiousAccount = computed(() => ['CLERGY', 'CHURCH'].includes(auth.user.value?.accountKind || ''))
const navItems = computed(() => [
  { id: 'home', icon: 'home', label: 'Главная', to: '/' },
  { id: 'communities', icon: 'communities', label: 'Сообщества', to: '/communities' },
  // Temporarily hidden until the prayer-petitions section is ready to return to navigation.
  // { id: 'prayer-requests', icon: 'prayer-request', label: 'Прошения о молитве', to: '/prayer-requests' },
  ...(!isAdministrator.value
    ? [{ id: 'broadcasts', icon: 'broadcasts', label: 'Трансляции', to: '/broadcasts?active=1', children: [
        { label: 'Активные', to: '/broadcasts?active=1' },
        { label: 'Предстоящие', to: '/broadcasts?future=1' },
      ] }]
    : [{ id: 'prayer-approvals', icon: 'broadcasts', label: 'Трансляции', to: '/prayer-approvals?type=1', children: [
        { label: 'На модерации', to: '/prayer-approvals?type=1' },
        { label: 'Благословленные', to: '/prayer-approvals?type=2' },
        { label: 'Отклоненные', to: '/prayer-approvals?type=3' },
      ] }]),
  ...(!isAdministrator.value && canReviewPrayerSessions.value
    ? [{ id: 'prayer-approvals', icon: 'prayer-request', label: 'Запросы на молитву', to: '/prayer-approvals?type=1' }]
    : []),
  { id: 'miracles', icon: 'miracles', label: 'Чудеса', to: '/miracles' },
  { id: 'prayerbook', icon: 'prayerbook', label: 'Молитвослов', to: '/prayer-book' },
  { id: 'library', icon: 'library', label: 'Библиотека', to: '/library' },
  ...(canManageLanding.value ? [{ id: 'landing-editor', icon: 'landing', label: 'Редактор лендинга', to: '/landing?edit=1' }] : []),
  ...(canAccessModeration.value && !isReligiousAccount.value
    ? [{ id: 'moderation', icon: 'moderation', label: 'Модерация', to: '/admin/moderation' }]
    : []),
  ...(isAdministrator.value || canUseSupportWorkspace.value
    ? [{ id: 'support', icon: 'support', label: 'Поддержка', to: '/support' }]
    : []),
] as const)

const secondaryItems = computed(() => [
  ...(!isAdministrator.value ? [
    { id: 'my-communities', icon: 'my-communities', label: 'Мои сообщества', to: '/communities?mine=1' },
    { id: 'my-broadcasts', icon: 'broadcasts', label: 'Мои трансляции', to: '/broadcasts?mine=1&active=1', children: [
    { label: 'Активные', to: '/broadcasts?mine=1&active=1' },
    { label: 'Запланированные', to: '/broadcasts?mine=1&future=1' },
    { label: 'Завершенные', to: '/broadcasts?mine=1&completed=1' },
    { label: 'Отклоненные', to: '/broadcasts?mine=1&declined=1' },
    ] },
    ...(!canUseSupportWorkspace.value ? [{ id: 'support', icon: 'support', label: 'Помощь', to: '/support' }] : []),
  ] : []),
  { id: 'more', icon: 'contacts', label: 'Контакты', to: '/contacts' },
] as const)

const isActive = (id: string) => props.active === id
const menuExpanded = computed(() => isMobileViewport.value ? sidebarOpen.value : !sidebarCollapsed.value)
const navigationQueryKeys = ['mine', 'active', 'future', 'completed', 'declined', 'type'] as const
const isChildActive = (to: string) => {
  const target = router.resolve(to)
  if (route.path !== target.path) return false
  return navigationQueryKeys.every(key => String(route.query[key] || '') === String(target.query[key] || ''))
}
const toggleSidebar = () => {
  if (isMobileViewport.value) sidebarOpen.value = !sidebarOpen.value
  else sidebarCollapsed.value = !sidebarCollapsed.value
}
const showPrayerRequest = () => {
  sidebarOpen.value = false
  openPrayerRequest()
}
const logout = async () => {
  profileOpen.value = false
  sidebarOpen.value = false
  await auth.logout()
  await navigateTo('/landing', { replace: true })
}

useHead({ htmlAttrs: { class: 'legacy-cabinet-active' } })

const syncViewport = () => {
  isMobileViewport.value = Boolean(mobileViewportQuery?.matches)
}

onMounted(() => {
  mobileViewportQuery = window.matchMedia('(max-width: 991px)')
  syncViewport()
  mobileViewportQuery.addEventListener('change', syncViewport)
})

onBeforeUnmount(() => {
  mobileViewportQuery?.removeEventListener('change', syncViewport)
})

watch(() => route.fullPath, () => {
  sidebarOpen.value = false
  profileOpen.value = false
})
</script>

<template>
  <div class="app-shell legacy-cabinet-shell" :class="{ 'legacy-cabinet-shell--collapsed': sidebarCollapsed }">
    <header class="app-topbar legacy-topbar">
      <button
        class="legacy-menu-button"
        :class="{ 'legacy-menu-button--desktop-open': !sidebarCollapsed, 'legacy-menu-button--mobile-open': sidebarOpen }"
        type="button"
        :aria-label="menuExpanded ? 'Закрыть меню' : 'Открыть меню'"
        :aria-expanded="menuExpanded"
        @click="toggleSidebar"
      >
        <span /><span /><span />
      </button>
      <NuxtLink class="legacy-mobile-logo" to="/">Молитва Воина</NuxtLink>
      <div class="legacy-user-menu">
        <button type="button" class="legacy-user-trigger" :aria-expanded="profileOpen" @click="profileOpen = !profileOpen">
          <span class="legacy-avatar"><img v-if="avatarUrl" :src="avatarUrl" alt=""><span v-else>●</span></span>
          <span class="legacy-user-copy"><strong>{{ profileName }}</strong><small>{{ accountKindLabel }}</small></span>
          <span aria-hidden="true">⌄</span>
        </button>
        <div v-if="profileOpen" class="legacy-user-dropdown">
          <NuxtLink to="/profile">◯ Профиль</NuxtLink>
          <NuxtLink v-if="canManageLanding" to="/landing?edit=1">✎ Редактировать лендинг</NuxtLink>
          <button type="button" @click="logout">↪ Выход</button>
        </div>
      </div>
    </header>

    <aside class="app-sidebar legacy-sidebar" :class="{ 'legacy-sidebar--open': sidebarOpen }" aria-label="Главное меню">
      <NuxtLink class="app-brand legacy-brand" to="/">
        <span class="legacy-brand-mark">☦</span><strong>Молитва Воина</strong>
      </NuxtLink>
      <nav class="app-sidebar__nav legacy-nav">
        <button
          v-if="canCreateBroadcasts"
          type="button"
          class="app-nav-item legacy-nav-item legacy-nav-item--featured"
          @click="showPrayerRequest"
        ><AppNavIcon name="request" /><span>Запрос на молитву</span></button>
        <template v-for="item in navItems" :key="`${item.id}-${item.label}`">
          <NuxtLink
            :to="item.to"
            class="app-nav-item legacy-nav-item"
            :class="{ 'app-nav-item--active': isActive(item.id), 'legacy-nav-item--featured': 'featured' in item && item.featured }"
            :aria-current="isActive(item.id) ? 'page' : undefined"
          ><AppNavIcon :name="item.icon" /><span>{{ item.label }}</span></NuxtLink>
          <div v-if="'children' in item && item.children" class="legacy-nav-children">
            <NuxtLink v-for="child in item.children" :key="child.to" :to="child.to" :class="{ active: isChildActive(child.to) }" :aria-current="isChildActive(child.to) ? 'page' : undefined">{{ child.label }}</NuxtLink>
          </div>
        </template>
        <hr>
        <template v-for="item in secondaryItems" :key="`${item.id}-${item.label}`">
          <NuxtLink
            :to="item.to"
            class="app-nav-item legacy-nav-item"
            :class="{ 'app-nav-item--active': isActive(item.id) }"
          ><AppNavIcon :name="item.icon" /><span>{{ item.label }}</span></NuxtLink>
          <div v-if="'children' in item && item.children" class="legacy-nav-children">
            <NuxtLink v-for="child in item.children" :key="child.to" :to="child.to" :class="{ active: isChildActive(child.to) }" :aria-current="isChildActive(child.to) ? 'page' : undefined">{{ child.label }}</NuxtLink>
          </div>
        </template>
        <button class="app-nav-item legacy-nav-item legacy-logout" type="button" @click="logout"><AppNavIcon name="logout" /><span>Выход</span></button>
      </nav>
    </aside>
    <button v-if="sidebarOpen" class="legacy-sidebar-overlay" type="button" aria-label="Закрыть меню" @click="sidebarOpen = false" />

    <section class="app-shell__area legacy-main-area">
      <main class="app-content legacy-page-content">
        <div class="legacy-page-title"><h1>{{ title }}</h1><span>{{ breadcrumb || title }}</span></div>
        <slot />
      </main>
      <footer class="legacy-cabinet-footer"><span>Молитва Воина</span><span>Сервис совместных молитв</span></footer>
    </section>
    <PrayerRequestDialog />
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  breadcrumb?: string
  active?: 'home' | 'feed' | 'prayers' | 'prayer-requests' | 'miracles' | 'prayerbook' | 'broadcasts' | 'my-broadcasts' | 'communities' | 'my-communities' | 'library' | 'landing-editor' | 'profile' | 'moderation' | 'prayer-approvals' | 'support' | 'help' | 'more'
  mobileBackTo?: string
}>(), {
  title: 'Молитва воина Христова',
  breadcrumb: '',
  active: 'communities',
  mobileBackTo: undefined,
})

const auth = useAuth()
const route = useRoute()
const router = useRouter()
const {
  accountKindLabel, canCreateBroadcasts, canManageLanding, canReviewPrayerSessions, canUseSupportWorkspace,
  hasModerationPermissions, isAdministrator, isLaypersonAdministrator, isReligiousAccount,
} = useProductAccess()
const { openPrayerRequest } = usePrayerRequestDialog()
const { requireAuth } = useAuthRequired()
const sidebarOpen = ref(false)
const sidebarCollapsed = ref(false)
const isMobileViewport = ref(false)
const profileMenu = ref<{ close: () => void } | null>(null)
const mobileHubOpen = ref(false)
let mobileViewportQuery: MediaQueryList | undefined
let mobileHubHistoryActive = false
let pendingMobileHubRoute: string | undefined
let pendingMobileHubAction: 'prayer-request' | undefined

const authenticated = computed(() => auth.authenticated.value)

const profileName = computed(() => auth.user.value?.profile.churchName
  || auth.user.value?.profile.displayName
  || (auth.authenticated.value ? 'Профиль' : 'Войти'))
const avatarUrl = computed(() => auth.user.value?.profile.avatarUrl || '')
const navItems = computed(() => [
  { id: 'home', icon: 'home', label: 'Главная', to: '/' },
  ...(authenticated.value ? [{ id: 'feed', icon: 'feed', label: 'Лента', to: '/feed' }] : []),
  { id: 'communities', icon: 'communities', label: 'Сообщества', to: '/communities' },
  ...(!isLaypersonAdministrator.value ? [
    { id: 'prayer-requests', icon: 'prayer-request', label: 'Прошения о молитве', to: '/prayer-requests' },
    { id: 'broadcasts', icon: 'broadcasts', label: 'Трансляции', to: '/broadcasts?active=1', children: [
      { label: 'Активные', to: '/broadcasts?active=1' },
      { label: 'Предстоящие', to: '/broadcasts?future=1' },
    ] },
  ] : []),
  ...(canReviewPrayerSessions.value ? [{
    id: 'prayer-approvals',
    icon: isLaypersonAdministrator.value ? 'broadcasts' : 'prayer-request',
    label: isLaypersonAdministrator.value ? 'Трансляции' : 'Запросы на молитву',
    to: isLaypersonAdministrator.value ? '/prayer-approvals?type=1&scope=global' : '/prayer-approvals?type=1&scope=community',
    children: isAdministrator.value ? [
      { label: 'На модерации', to: '/prayer-approvals?type=1&scope=global' },
      { label: 'Благословленные', to: '/prayer-approvals?type=2&scope=global' },
      { label: 'Отклоненные', to: '/prayer-approvals?type=3&scope=global' },
    ] : [],
  }] : []),
  { id: 'miracles', icon: 'miracles', label: 'Чудеса', to: '/miracles' },
  { id: 'prayerbook', icon: 'prayerbook', label: 'Молитвослов', to: '/prayer-book' },
  { id: 'library', icon: 'library', label: 'Библиотека', to: '/library' },
  ...(canManageLanding.value ? [{ id: 'landing-editor', icon: 'landing', label: 'Редактор лендинга', to: '/landing?edit=1' }] : []),
  ...(hasModerationPermissions.value
    ? [{ id: 'moderation', icon: 'moderation', label: 'Модерация', to: '/admin/moderation' }]
    : []),
  ...(isAdministrator.value || canUseSupportWorkspace.value
    ? [{ id: 'support', icon: 'support', label: 'Поддержка', to: '/support' }]
    : []),
] as const)

const secondaryItems = computed(() => [
  ...(authenticated.value && !isLaypersonAdministrator.value ? [
    { id: 'my-communities', icon: 'my-communities', label: 'Мои сообщества', to: '/communities?mine=1' },
    { id: 'my-broadcasts', icon: 'broadcasts', label: 'Мои трансляции', to: '/broadcasts?mine=1&active=1', children: [
    { label: 'Активные', to: '/broadcasts?mine=1&active=1' },
    { label: 'Запланированные', to: '/broadcasts?mine=1&future=1' },
    { label: 'Завершенные', to: '/broadcasts?mine=1&completed=1' },
    { label: 'Отклоненные', to: '/broadcasts?mine=1&declined=1' },
    ] },
    ...(!canUseSupportWorkspace.value || isReligiousAccount.value
      ? [{ id: 'help', icon: 'support', label: 'Помощь', to: canUseSupportWorkspace.value ? '/support?mine=1' : '/support' }]
      : []),
  ] : []),
  { id: 'more', icon: 'contacts', label: 'Контакты', to: '/contacts' },
] as const)
const mobileHubItems = computed(() => [
  ...navItems.value.filter(item => item.id !== 'home'),
  ...secondaryItems.value,
])

const isActive = (id: string) => props.active === id
const menuExpanded = computed(() => isMobileViewport.value ? sidebarOpen.value : !sidebarCollapsed.value)
const navigationQueryKeys = ['mine', 'active', 'future', 'completed', 'declined', 'type', 'scope'] as const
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
  mobileHubOpen.value = false
  openPrayerRequest()
}
const openMobileHub = () => {
  profileMenu.value?.close()
  if (mobileHubOpen.value) return
  mobileHubOpen.value = true
  if (import.meta.client) {
    window.history.pushState({ ...window.history.state, prayerMobileHub: true }, '', route.fullPath)
    mobileHubHistoryActive = true
  }
}
const finishMobileHubClose = () => {
  mobileHubOpen.value = false
  mobileHubHistoryActive = false
  const target = pendingMobileHubRoute
  const action = pendingMobileHubAction
  pendingMobileHubRoute = undefined
  pendingMobileHubAction = undefined
  if (target) void router.push(target)
  else if (action === 'prayer-request') openPrayerRequest()
}
const closeMobileHub = () => {
  if (!mobileHubOpen.value) return
  if (mobileHubHistoryActive && import.meta.client) window.history.back()
  else finishMobileHubClose()
}
const selectMobileHubRoute = (to: string) => {
  pendingMobileHubRoute = to
  closeMobileHub()
}
const selectMobilePrayerRequest = () => {
  pendingMobileHubAction = 'prayer-request'
  closeMobileHub()
}
const handleMobileHubPopState = () => {
  if (mobileHubOpen.value) finishMobileHubClose()
}
const logout = async () => {
  profileMenu.value?.close()
  sidebarOpen.value = false
  mobileHubOpen.value = false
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
  window.addEventListener('popstate', handleMobileHubPopState)
})

onBeforeUnmount(() => {
  mobileViewportQuery?.removeEventListener('change', syncViewport)
  window.removeEventListener('popstate', handleMobileHubPopState)
  document.documentElement.classList.remove('legacy-mobile-hub-open')
})

watch(() => route.fullPath, () => {
  sidebarOpen.value = false
  mobileHubOpen.value = false
  mobileHubHistoryActive = false
  pendingMobileHubRoute = undefined
  pendingMobileHubAction = undefined
  profileMenu.value?.close()
})

watch(mobileHubOpen, (open) => {
  if (import.meta.client) document.documentElement.classList.toggle('legacy-mobile-hub-open', open)
})

watch(isMobileViewport, (mobile) => {
  if (!mobile && mobileHubOpen.value) closeMobileHub()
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
      <NuxtLink class="legacy-mobile-logo" to="/">
        <img src="/icons/logo-cross.svg" alt="" width="17" height="23">
        <span>Молитва воина Христова</span>
      </NuxtLink>
      <div class="legacy-topbar-actions">
        <NotificationCenter v-if="authenticated" />
        <AppDropdown
          ref="profileMenu"
          class="legacy-user-menu"
          trigger-class="legacy-user-trigger"
          label="Открыть меню профиля"
          @open="closeMobileHub"
        >
          <template #trigger>
            <span class="legacy-avatar"><img v-if="avatarUrl" :src="avatarUrl" alt=""><span v-else>●</span></span>
            <span class="legacy-user-copy"><strong>{{ profileName }}</strong><small>{{ accountKindLabel }}</small></span>
            <span aria-hidden="true">⌄</span>
          </template>
          <template v-if="authenticated">
            <NuxtLink to="/profile">◯ Профиль</NuxtLink>
            <NuxtLink v-if="canManageLanding" to="/landing?edit=1">✎ Редактировать лендинг</NuxtLink>
            <button type="button" @click="logout">↪ Выход</button>
          </template>
          <button v-else type="button" @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы открыть профиль.', action: 'profile' })">↪ Войти</button>
        </AppDropdown>
      </div>
    </header>

    <aside class="app-sidebar legacy-sidebar" :class="{ 'legacy-sidebar--open': sidebarOpen }" aria-label="Главное меню">
      <NuxtLink class="app-brand legacy-brand" to="/">
        <span class="legacy-brand-mark">☦</span><strong>Молитва воина Христова</strong>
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
        <button v-if="authenticated" class="app-nav-item legacy-nav-item legacy-logout" type="button" @click="logout"><AppNavIcon name="logout" /><span>Выход</span></button>
      </nav>
    </aside>
    <button v-if="sidebarOpen" class="legacy-sidebar-overlay" type="button" aria-label="Закрыть меню" @click="sidebarOpen = false" />

    <section class="app-shell__area legacy-main-area">
      <main class="app-content legacy-page-content">
        <div class="legacy-page-title"><h1>{{ title }}</h1><span>{{ breadcrumb || title }}</span></div>
        <slot />
      </main>
      <footer class="legacy-cabinet-footer"><span>Молитва воина Христова</span><span>Сервис совместных молитв</span></footer>
    </section>

    <nav class="app-bottom-nav legacy-mobile-bottom-nav" aria-label="Мобильная навигация">
      <NuxtLink
        to="/"
        class="app-bottom-nav__item"
        :class="{ 'app-bottom-nav__item--active': isActive('home') }"
        :aria-current="isActive('home') ? 'page' : undefined"
      >
        <AppNavIcon name="home" />
        <small>Главная</small>
      </NuxtLink>
      <button
        type="button"
        class="app-bottom-nav__item app-bottom-nav__item--hub"
        :class="{ 'app-bottom-nav__item--active': mobileHubOpen }"
        aria-label="Открыть все разделы"
        :aria-expanded="mobileHubOpen"
        @click="openMobileHub"
      >
        <AppNavIcon name="menu" />
        <small>Разделы</small>
      </button>
      <NuxtLink
        v-if="authenticated"
        to="/profile"
        class="app-bottom-nav__item"
        :class="{ 'app-bottom-nav__item--active': isActive('profile') }"
        :aria-current="isActive('profile') ? 'page' : undefined"
      >
        <AppNavIcon name="profile" />
        <small>{{ authenticated ? 'Профиль' : 'Войти' }}</small>
      </NuxtLink>
      <button
        v-else
        type="button"
        class="app-bottom-nav__item"
        aria-label="Войти или зарегистрироваться"
        @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы открыть профиль.', action: 'profile' })"
      >
        <AppNavIcon name="profile" />
        <small>Войти</small>
      </button>
    </nav>

    <Transition name="mobile-hub">
      <section v-if="mobileHubOpen" class="app-mobile-hub legacy-mobile-hub" role="dialog" aria-modal="true" aria-labelledby="mobile-hub-title">
        <button class="app-mobile-hub__backdrop" type="button" aria-label="Закрыть разделы" @click="closeMobileHub" />
        <div class="app-mobile-hub__panel">
          <header>
            <div><p>Навигация</p><h2 id="mobile-hub-title">Все разделы</h2></div>
            <button type="button" aria-label="Закрыть" @click="closeMobileHub">×</button>
          </header>
          <div class="app-mobile-hub__tabs">
            <button
              v-if="canCreateBroadcasts"
              type="button"
              class="app-mobile-hub__tile app-mobile-hub__tile--featured"
              @click="selectMobilePrayerRequest"
            ><AppNavIcon name="request" /><span>Запрос на молитву</span></button>
            <button
              v-for="item in mobileHubItems"
              :key="`${item.id}-${item.label}`"
              type="button"
              class="app-mobile-hub__tile"
              :class="{ active: isActive(item.id) }"
              :aria-current="isActive(item.id) ? 'page' : undefined"
              @click="selectMobileHubRoute(item.to)"
            ><AppNavIcon :name="item.icon" /><span>{{ item.label }}</span></button>
          </div>
        </div>
      </section>
    </Transition>
    <PrayerRequestDialog />
    <AuthRequiredDialog />
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  breadcrumb?: string
  active?: 'home' | 'prayers' | 'prayer-requests' | 'miracles' | 'prayerbook' | 'broadcasts' | 'communities' | 'library' | 'profile' | 'moderation' | 'prayer-approvals' | 'support' | 'more'
  mobileBackTo?: string
}>(), {
  title: 'Молитва Воина',
  breadcrumb: '',
  active: 'communities',
  mobileBackTo: undefined,
})

const auth = useAuth()
const route = useRoute()
const { accountKindLabel, canAccessModeration, canReviewPrayerSessions, canUseSupportWorkspace } = useProductAccess()
const sidebarOpen = ref(false)
const profileOpen = ref(false)

const profileName = computed(() => auth.user.value?.profile.churchName
  || auth.user.value?.profile.displayName
  || (auth.authenticated.value ? 'Профиль' : 'Войти'))
const avatarUrl = computed(() => auth.user.value?.profile.avatarUrl || '')
const isAdmin = computed(() => canAccessModeration.value)

const navItems = computed(() => [
  ...(!isAdmin.value
    ? [{ id: 'prayer-requests', icon: '⊕', label: 'Запрос на молитву', to: '/prayer-requests', featured: true }]
    : []),
  { id: 'home', icon: '▤', label: 'Главная', to: '/' },
  { id: 'communities', icon: '♙', label: 'Сообщества', to: '/groups' },
  ...(!isAdmin.value
    ? [{ id: 'broadcasts', icon: '◉', label: 'Трансляции', to: '/translations?active=1', children: [
        { label: 'Активные', to: '/translations?active=1' },
        { label: 'Предстоящие', to: '/translations?future=1' },
      ] }]
    : [{ id: 'prayer-approvals', icon: '◉', label: 'Трансляции', to: '/requests?type=1', children: [
        { label: 'На модерации', to: '/requests?type=1' },
        { label: 'Благословленные', to: '/requests?type=2' },
        { label: 'Отклоненные', to: '/requests?type=3' },
      ] }]),
  ...(canReviewPrayerSessions.value && !isAdmin.value ? [{ id: 'prayer-approvals', icon: '✓', label: 'Запросы на молитву', to: '/requests' }] : []),
  { id: 'prayerbook', icon: '☦', label: 'Молитвослов', to: isAdmin.value ? '/prayers' : '/prayers_list', ...(isAdmin.value ? { children: [
    { label: 'Список молитв', to: '/prayers' },
    { label: 'Категории', to: '/prayers_categories' },
  ] } : {}) },
  { id: 'library', icon: '▥', label: 'Библиотека', to: '/library' },
  ...(isAdmin.value ? [{ id: 'moderation', icon: '♟', label: 'Пользователи', to: '/users' }] : []),
  { id: 'support', icon: '◌', label: isAdmin.value || canUseSupportWorkspace.value ? 'Поддержка' : 'Помощь', to: '/support' },
] as const)

const secondaryItems = computed(() => [
  ...(!isAdmin.value ? [
    { id: 'communities', icon: '♡', label: 'Мои сообщества', to: '/my_groups' },
    { id: 'broadcasts', icon: '◉', label: 'Мои трансляции', to: '/my_translations?active=1', children: [
      { label: 'Активные', to: '/my_translations?active=1' },
      { label: 'Запланированные', to: '/my_translations?future=1' },
      { label: 'Завершенные', to: '/my_translations?completed=1' },
      { label: 'Отклоненные', to: '/my_translations?declined=1' },
    ] },
  ] : []),
  { id: 'more', icon: '✉', label: 'Контакты', to: '/contacts' },
] as const)

const isActive = (id: string) => props.active === id
const logout = async () => {
  profileOpen.value = false
  sidebarOpen.value = false
  await auth.logout()
  await navigateTo('/landing', { replace: true })
}

watch(() => route.fullPath, () => {
  sidebarOpen.value = false
  profileOpen.value = false
})
</script>

<template>
  <div class="app-shell legacy-cabinet-shell">
    <header class="app-topbar legacy-topbar">
      <button class="legacy-menu-button" type="button" aria-label="Меню" :aria-expanded="sidebarOpen" @click="sidebarOpen = !sidebarOpen">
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
          <button type="button" @click="logout">↪ Выход</button>
        </div>
      </div>
    </header>

    <aside class="app-sidebar legacy-sidebar" :class="{ 'legacy-sidebar--open': sidebarOpen }" aria-label="Главное меню">
      <NuxtLink class="app-brand legacy-brand" to="/">
        <span class="legacy-brand-mark">☦</span><strong>Молитва Воина</strong>
      </NuxtLink>
      <nav class="app-sidebar__nav legacy-nav">
        <template v-for="item in navItems" :key="`${item.id}-${item.label}`">
          <NuxtLink
            :to="item.to"
            class="app-nav-item legacy-nav-item"
            :class="{ 'app-nav-item--active': isActive(item.id), 'legacy-nav-item--featured': 'featured' in item && item.featured }"
            :aria-current="isActive(item.id) ? 'page' : undefined"
          ><span aria-hidden="true">{{ item.icon }}</span><span>{{ item.label }}</span></NuxtLink>
          <div v-if="'children' in item && item.children" class="legacy-nav-children">
            <NuxtLink v-for="child in item.children" :key="child.to" :to="child.to">{{ child.label }}</NuxtLink>
          </div>
        </template>
        <hr>
        <template v-for="item in secondaryItems" :key="`${item.id}-${item.label}`">
          <NuxtLink
            :to="item.to"
            class="app-nav-item legacy-nav-item"
            :class="{ 'app-nav-item--active': isActive(item.id) }"
          ><span aria-hidden="true">{{ item.icon }}</span><span>{{ item.label }}</span></NuxtLink>
          <div v-if="'children' in item && item.children" class="legacy-nav-children">
            <NuxtLink v-for="child in item.children" :key="child.to" :to="child.to">{{ child.label }}</NuxtLink>
          </div>
        </template>
        <button class="app-nav-item legacy-nav-item legacy-logout" type="button" @click="logout"><span aria-hidden="true">↪</span><span>Выход</span></button>
      </nav>
    </aside>
    <button v-if="sidebarOpen" class="legacy-sidebar-overlay" type="button" aria-label="Закрыть меню" @click="sidebarOpen = false" />

    <section class="app-shell__area legacy-main-area">
      <main class="app-content legacy-page-content">
        <div class="legacy-page-title"><h1>{{ title }}</h1><span>{{ breadcrumb || title }}</span></div>
        <slot />
      </main>
      <footer class="legacy-cabinet-footer"><span>Молитва Мира</span><span>Сервис совместных молитв</span></footer>
    </section>
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  active?: 'home' | 'prayers' | 'prayer-requests' | 'prayerbook' | 'broadcasts' | 'communities' | 'library' | 'profile' | 'moderation' | 'prayer-approvals' | 'support' | 'more'
  mobileBackTo?: string
}>(), {
  title: 'Молитва Воина',
  active: 'communities',
  mobileBackTo: undefined,
})

const appTheme = useLandingTheme()
const { user, authenticated, bootstrapped } = useAuth()
const { accountKindLabel, canAccessModeration, canReviewPrayerSessions, canUseSupportWorkspace } = useProductAccess()
const route = useRoute()
const globalSearch = ref(route.path === '/search' && typeof route.query.q === 'string' ? route.query.q : '')

const submitGlobalSearch = async () => {
  const query = globalSearch.value.trim()
  if (!query) return
  await navigateTo({ path: '/search', query: { q: query } })
}

const mainNavItems = [
  { id: 'prayer-requests', symbol: '✦', label: 'Попросить о молитве', to: '/prayer-requests', available: true },
  { id: 'home', symbol: '⌂', label: 'Главная', to: '/', available: true },
  { id: 'prayers', symbol: '◷', label: 'Расписание', to: '/schedule', available: true },
  { id: 'prayerbook', symbol: '☦', label: 'Молитвослов', to: '/prayer-book', available: true },
  { id: 'broadcasts', symbol: '◉', label: 'Эфиры', to: '/broadcasts', available: true },
  { id: 'communities', symbol: '♙', label: 'Сообщества', to: '/communities', available: true },
  { id: 'library', symbol: '▤', label: 'Библиотека', to: '/library', available: true },
  { id: 'profile', symbol: '●', label: 'Профиль', to: '/profile', available: true },
] as const

const navItems = computed(() => [
  ...mainNavItems,
  ...(canAccessModeration.value
    ? [{ id: 'moderation', symbol: '⚙', label: 'Модерация', to: '/admin/moderation', available: true } as const]
    : []),
  ...(canReviewPrayerSessions.value
    ? [{ id: 'prayer-approvals', symbol: '✓', label: 'Благословения', to: '/prayer-approvals', available: true } as const]
    : []),
  ...(canUseSupportWorkspace.value
    ? [{ id: 'support', symbol: '?', label: 'Поддержка', to: '/support', available: true } as const]
    : []),
])

const hubItems = [
  { id: 'prayers', symbol: '◷', label: 'Расписание', to: '/schedule', description: 'Молитвенные часы сообществ, на которые вы подписаны.' },
  { id: 'prayer-requests', symbol: '✦', label: 'Прошения', to: '/prayer-requests', description: 'Попросить выбранное сообщество помолиться о вас и близких.' },
  { id: 'prayerbook', symbol: '☦', label: 'Молитвослов', to: '/prayer-book', description: 'Собрание молитв по темам и случаям жизни.' },
  { id: 'broadcasts', symbol: '◉', label: 'Эфиры', to: '/broadcasts', description: 'Действующие и предстоящие молитвенные трансляции.' },
  { id: 'communities', symbol: '♙', label: 'Сообщества', to: '/communities', description: 'Ваши общины, храмы и новые пространства для молитвы.' },
  { id: 'library', symbol: '▤', label: 'Библиотека', to: '/library', description: 'Книги и богослужебные тексты для чтения и скачивания.' },
] as const

const isActive = (id: string) => props.active === id
const hubActive = computed(() => hubItems.some(item => item.id === props.active))
const profileName = computed(() => user.value?.profile.displayName
  || (!bootstrapped.value ? 'Восстанавливаем сессию…' : authenticated.value ? 'Профиль' : 'Войти'))
const mobileHubOpen = ref(false)
const mobileActionsOpen = ref(false)
const toggleMobileHub = () => {
  mobileHubOpen.value = !mobileHubOpen.value
}

watch(() => route.fullPath, () => {
  mobileHubOpen.value = false
  mobileActionsOpen.value = false
})
</script>

<template>
  <div class="app-shell">
    <aside class="app-sidebar" aria-label="Навигация приложения">
      <NuxtLink class="app-brand" to="/">
        <span class="app-brand__mark" aria-hidden="true"><img src="/icons/logo-cross.svg" alt="" width="21" height="28"></span>
        <strong>Молитва Воина</strong>
      </NuxtLink>
      <nav class="app-sidebar__nav">
        <template v-for="item in navItems" :key="item.id">
          <NuxtLink
            v-if="item.available"
            :to="item.to"
            class="app-nav-item"
            :class="{ 'app-nav-item--active': isActive(item.id) }"
            :aria-current="isActive(item.id) ? 'page' : undefined"
          >
            <span aria-hidden="true">{{ item.symbol }}</span>{{ item.label }}
          </NuxtLink>
          <span v-else class="app-nav-item app-nav-item--disabled" aria-disabled="true">
            <span aria-hidden="true">{{ item.symbol }}</span>{{ item.label }}
          </span>
        </template>
      </nav>
      <NuxtLink class="app-sidebar__profile" :to="bootstrapped ? '/profile' : route.fullPath">
        <span aria-hidden="true">●</span>
        <span><strong>{{ profileName }}</strong><small>{{ !bootstrapped ? 'Проверяем вход' : authenticated ? accountKindLabel : 'Гостевой режим' }}</small></span>
      </NuxtLink>
    </aside>

    <section class="app-shell__area">
      <header class="app-topbar">
        <NuxtLink v-if="mobileBackTo" class="app-topbar__back" :to="mobileBackTo" aria-label="Назад">‹</NuxtLink>
        <h1>{{ title }}</h1>
        <div class="app-topbar__actions">
          <form class="app-search" role="search" @submit.prevent="submitGlobalSearch">
            <label class="visually-hidden" for="global-app-search">Поиск по сайту</label>
            <span aria-hidden="true">⌕</span>
            <input id="global-app-search" v-model="globalSearch" type="search" placeholder="Поиск по сайту">
          </form>
          <button
            class="app-topbar__icon-button app-topbar__theme-button"
            :class="{ 'app-topbar__theme-button--warm': appTheme.isWarm.value }"
            type="button"
            :aria-label="appTheme.isWarm.value ? 'Переключить на тёмную тему' : 'Переключить на тёплую тему'"
            :aria-pressed="appTheme.isWarm.value"
            :title="appTheme.isWarm.value ? 'Включить тёмную тему' : 'Включить тёплую тему'"
            @click="appTheme.toggleTheme"
          >
            <svg v-if="appTheme.isWarm.value" aria-hidden="true" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" />
            </svg>
            <svg v-else aria-hidden="true" viewBox="0 0 24 24">
              <path d="M20.5 14.1A8.5 8.5 0 0 1 9.9 3.5 8.5 8.5 0 1 0 20.5 14.1Z" />
            </svg>
          </button>
        </div>
        <button
          class="app-topbar__more"
          type="button"
          aria-label="Дополнительные действия"
          aria-controls="app-mobile-actions"
          :aria-expanded="mobileActionsOpen"
          @click="mobileActionsOpen = !mobileActionsOpen"
        >•••</button>
        <div v-if="mobileActionsOpen" id="app-mobile-actions" class="app-topbar__mobile-menu">
          <button class="app-topbar__mobile-backdrop" type="button" aria-label="Закрыть меню" @click="mobileActionsOpen = false" />
          <div class="app-topbar__mobile-panel" role="menu" aria-label="Дополнительные действия">
            <NuxtLink :to="!bootstrapped ? route.fullPath : authenticated ? '/profile' : '/login'" role="menuitem">
              <span aria-hidden="true">●</span>
              <span><strong>{{ !bootstrapped ? 'Восстанавливаем сессию…' : authenticated ? profileName : 'Войти' }}</strong><small>{{ !bootstrapped ? 'Проверяем вход' : authenticated ? accountKindLabel : 'Авторизация' }}</small></span>
            </NuxtLink>
            <NuxtLink to="/communities" role="menuitem"><span aria-hidden="true">♙</span><strong>Все сообщества</strong></NuxtLink>
            <button type="button" role="menuitem" @click="appTheme.toggleTheme(); mobileActionsOpen = false">
              <span aria-hidden="true">◐</span><strong>{{ appTheme.isWarm.value ? 'Тёмная тема' : 'Тёплая тема' }}</strong>
            </button>
          </div>
        </div>
      </header>

      <main class="app-content">
        <slot />
      </main>

      <Transition name="mobile-hub">
        <section v-if="mobileHubOpen" class="app-mobile-hub" aria-label="Разделы приложения">
          <button class="app-mobile-hub__backdrop" type="button" aria-label="Закрыть разделы" @click="mobileHubOpen = false" />
          <div class="app-mobile-hub__panel">
            <header>
              <div>
                <p>навигация</p>
                <h2>Куда перейдём?</h2>
              </div>
              <button type="button" aria-label="Закрыть" @click="mobileHubOpen = false">×</button>
            </header>
            <nav class="app-mobile-hub__tabs" aria-label="Выбор раздела">
              <NuxtLink
                v-for="item in hubItems"
                :key="item.id"
                :to="item.to"
                :class="{ active: isActive(item.id) }"
                :aria-current="isActive(item.id) ? 'page' : undefined"
              ><span aria-hidden="true">{{ item.symbol }}</span>{{ item.label }}</NuxtLink>
            </nav>
            <NuxtLink v-if="canAccessModeration" class="app-mobile-hub__moderation" to="/admin/moderation">
              <span aria-hidden="true">⚙</span> Открыть панель модерации
            </NuxtLink>
          </div>
        </section>
      </Transition>

      <nav class="app-bottom-nav" aria-label="Мобильная навигация">
        <NuxtLink to="/" class="app-bottom-nav__item" :class="{ 'app-bottom-nav__item--active': isActive('home') }" :aria-current="isActive('home') ? 'page' : undefined">
          <span aria-hidden="true">⌂</span><small>Главная</small>
        </NuxtLink>
        <button
          type="button"
          class="app-bottom-nav__item app-bottom-nav__hub"
          :class="{ 'app-bottom-nav__item--active': hubActive || mobileHubOpen }"
          :aria-expanded="mobileHubOpen"
          @click="toggleMobileHub"
        >
          <span aria-hidden="true">⌘</span><small>Разделы</small>
        </button>
        <NuxtLink to="/profile" class="app-bottom-nav__item" :class="{ 'app-bottom-nav__item--active': isActive('profile') || isActive('moderation') }" :aria-current="isActive('profile') ? 'page' : undefined">
          <span aria-hidden="true">●</span><small>Профиль</small>
        </NuxtLink>
      </nav>
    </section>
  </div>
</template>

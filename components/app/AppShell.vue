<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  active?: 'home' | 'prayers' | 'prayerbook' | 'broadcasts' | 'communities' | 'library' | 'profile' | 'moderation' | 'more'
  mobileBackTo?: string
}>(), {
  title: 'Молитва Воина',
  active: 'communities',
  mobileBackTo: undefined,
})

const appTheme = useLandingTheme()
const { user, authenticated } = useAuth()
const { accountKindLabel, canAccessModeration } = useProductAccess()
const route = useRoute()

const mainNavItems = [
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
])

const hubItems = [
  { id: 'prayers', symbol: '◷', label: 'Расписание', to: '/schedule', description: 'Молитвенные часы сообществ, на которые вы подписаны.' },
  { id: 'prayerbook', symbol: '☦', label: 'Молитвослов', to: '/prayer-book', description: 'Собрание молитв по темам и случаям жизни.' },
  { id: 'broadcasts', symbol: '◉', label: 'Эфиры', to: '/broadcasts', description: 'Действующие и предстоящие молитвенные трансляции.' },
  { id: 'communities', symbol: '♙', label: 'Сообщества', to: '/communities', description: 'Ваши общины, храмы и новые пространства для молитвы.' },
] as const

const isActive = (id: string) => props.active === id
const hubActive = computed(() => hubItems.some(item => item.id === props.active))
const profileName = computed(() => user.value?.profile.displayName || (authenticated.value ? 'Профиль' : 'Войти'))
const mobileHubOpen = ref(false)
const mobileActionsOpen = ref(false)
const mobileHubTrack = ref<HTMLElement | null>(null)
const mobileHubIndex = ref(Math.max(0, hubItems.findIndex(item => item.id === props.active)))

const scrollHubTo = (index: number) => {
  mobileHubIndex.value = index
  const track = mobileHubTrack.value
  if (!track) return
  track.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' })
}

const toggleMobileHub = async () => {
  mobileHubOpen.value = !mobileHubOpen.value
  if (!mobileHubOpen.value) return
  mobileHubIndex.value = Math.max(0, hubItems.findIndex(item => item.id === props.active))
  await nextTick()
  scrollHubTo(mobileHubIndex.value)
}

const syncMobileHubIndex = () => {
  const track = mobileHubTrack.value
  if (!track?.clientWidth) return
  mobileHubIndex.value = Math.max(0, Math.min(hubItems.length - 1, Math.round(track.scrollLeft / track.clientWidth)))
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
      <NuxtLink class="app-sidebar__profile" to="/profile">
        <span aria-hidden="true">●</span>
        <span><strong>{{ profileName }}</strong><small>{{ authenticated ? accountKindLabel : 'Гостевой режим' }}</small></span>
      </NuxtLink>
    </aside>

    <section class="app-shell__area">
      <header class="app-topbar">
        <NuxtLink v-if="mobileBackTo" class="app-topbar__back" :to="mobileBackTo" aria-label="Назад">‹</NuxtLink>
        <h1>{{ title }}</h1>
        <div class="app-topbar__actions">
          <label class="app-search">
            <span class="visually-hidden">Поиск по разделу</span>
            <span aria-hidden="true">⌕</span>
            <input type="search" placeholder="Поиск по сообществу">
          </label>
          <button
            class="app-topbar__icon-button"
            type="button"
            aria-label="Уведомления"
            title="Уведомления"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
              <path d="M10 21h4" />
            </svg>
          </button>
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
            <NuxtLink :to="authenticated ? '/profile' : '/login'" role="menuitem">
              <span aria-hidden="true">●</span>
              <span><strong>{{ authenticated ? profileName : 'Войти' }}</strong><small>{{ authenticated ? accountKindLabel : 'Авторизация' }}</small></span>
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
            <div class="app-mobile-hub__tabs" role="tablist" aria-label="Выбор раздела">
              <button
                v-for="(item, index) in hubItems"
                :key="item.id"
                type="button"
                role="tab"
                :aria-selected="mobileHubIndex === index"
                :class="{ active: mobileHubIndex === index }"
                @click="scrollHubTo(index)"
              >{{ item.label }}</button>
            </div>
            <div ref="mobileHubTrack" class="app-mobile-hub__track" @scroll.passive="syncMobileHubIndex">
              <article v-for="item in hubItems" :key="item.id" class="app-mobile-hub__slide">
                <NuxtLink :to="item.to" class="app-mobile-hub__card">
                  <span aria-hidden="true">{{ item.symbol }}</span>
                  <div><h3>{{ item.label }}</h3><p>{{ item.description }}</p></div>
                  <b aria-hidden="true">→</b>
                </NuxtLink>
              </article>
            </div>
            <div class="app-mobile-hub__dots" aria-hidden="true">
              <i v-for="(_, index) in hubItems" :key="index" :class="{ active: mobileHubIndex === index }" />
            </div>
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

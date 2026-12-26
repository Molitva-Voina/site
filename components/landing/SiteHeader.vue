<script setup lang="ts">
const menuOpen = ref(false)
const landingTheme = useLandingTheme()
const auth = useAuth()
const editor = useLandingEditor()

const nextThemeLabel = computed(() => landingTheme.isWarm.value ? 'тёмную тему' : 'светлую тему')

const compactDisplayName = computed(() => {
  const displayName = auth.user.value?.profile.displayName?.trim()
  if (!displayName) return 'Кабинет'

  const [surname, ...givenNames] = displayName.split(/\s+/)
  if (!surname || !givenNames.length) return displayName

  const initials = givenNames
    .slice(0, 2)
    .map(name => `${Array.from(name)[0]?.toLocaleUpperCase('ru-RU') || ''}.`)
    .join('')

  return initials ? `${surname} ${initials}` : surname
})

const links = [
  { label: 'Трансляции', href: '#broadcasts' },
  { label: 'Календарь', href: '#schedule' },
  { label: 'Сообщества', href: '#communities' },
  { label: 'Библиотека', href: '#library' },
  { label: 'О проекте', href: '#about' },
]

const closeMenu = () => {
  menuOpen.value = false
}

const logout = async () => {
  await auth.logout()
  await navigateTo('/landing', { replace: true })
}
</script>

<template>
  <header class="site-header">
    <a class="brand" href="#top" aria-label="Молитва воина Христова — на главную">
      <span class="brand__mark"><img src="/icons/logo-cross.svg" alt="" width="21" height="28"></span>
      <span class="brand__copy">
        <strong data-editor-dynamic="brand">Молитва воина Христова</strong>
        <small>соборное цифровое пространство</small>
      </span>
    </a>

    <nav class="desktop-nav" aria-label="Основная навигация">
      <a v-for="link in links" :key="link.href" :href="link.href">{{ link.label }}</a>
    </nav>

    <div class="header-actions">
      <button
        class="theme-toggle"
        data-editor-ui="true"
        type="button"
        role="switch"
        :aria-checked="landingTheme.isWarm.value"
        :aria-label="`Переключить на ${nextThemeLabel}`"
        :title="`Переключить на ${nextThemeLabel}`"
        @click="landingTheme.toggleTheme"
      >
        <span class="theme-toggle__icon" aria-hidden="true">
          <svg v-if="landingTheme.isWarm.value" viewBox="0 0 24 24" width="18" height="18">
            <circle cx="12" cy="12" r="3.5" />
            <path d="M12 2v2.2M12 19.8V22M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2 12h2.2M19.8 12H22M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56" />
          </svg>
          <svg v-else viewBox="0 0 24 24" width="18" height="18">
            <path d="M20.2 15.3A8.5 8.5 0 0 1 8.7 3.8 8.5 8.5 0 1 0 20.2 15.3Z" />
          </svg>
        </span>
        <span class="theme-toggle__label">{{ landingTheme.isWarm.value ? 'Светлая' : 'Тёмная' }}</span>
      </button>
      <ClientOnly>
        <template v-if="auth.authenticated.value">
          <BaseButton
            v-if="editor.canManage.value && !editor.enabled.value"
            class="header-edit-button"
            href="/landing?edit=1"
            aria-label="Редактировать лендинг"
            title="Редактировать лендинг"
          >
            <img src="/icons/edit.svg" alt="" width="20" height="20">
          </BaseButton>
          <BaseButton href="/communities" :title="auth.user.value?.profile.displayName || 'Кабинет'">{{ compactDisplayName }}</BaseButton>
          <button class="header-logout" type="button" @click="logout">Выйти</button>
        </template>
        <template v-else>
          <span v-if="auth.guest.value" class="header-guest-label">Гостевой режим</span>
          <BaseButton href="/login">Войти</BaseButton>
        </template>
        <template #fallback>
          <span class="header-guest-label">Проверяем вход…</span>
        </template>
      </ClientOnly>
      <button
        class="menu-button"
        type="button"
        :aria-expanded="menuOpen"
        aria-controls="mobile-menu"
        aria-label="Открыть меню"
        @click="menuOpen = !menuOpen"
      >
        <img src="/icons/menu.svg" alt="" width="20" height="20">
      </button>
    </div>

    <nav v-if="menuOpen" id="mobile-menu" class="mobile-nav" aria-label="Мобильная навигация">
      <a v-for="link in links" :key="link.href" :href="link.href" @click="closeMenu">{{ link.label }}</a>
    </nav>
  </header>
</template>

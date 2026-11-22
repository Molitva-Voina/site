import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = async path => await readFile(new URL(path, import.meta.url), 'utf8')

test('cabinet navigation and logout follow the PHP structure', async () => {
  const shell = await source('../components/app/AppShell.vue')
  const cabinetCss = await source('../assets/css/legacy-cabinet.css')
  const secondaryItems = shell.slice(shell.indexOf('const secondaryItems'), shell.indexOf('const isActive'))

  assert.match(shell, /<button[\s\S]*v-if="canCreateBroadcasts"[\s\S]*@click="showPrayerRequest"/)
  assert.match(shell, /<PrayerRequestDialog/)
  assert.match(shell, /\/\/ \{ id: 'prayer-requests', icon: '♡', label: 'Прошения о молитве', to: '\/prayer-requests' \}/)
  assert.doesNotMatch(shell, /^\s*\{ id: 'prayer-requests'.*$/m)
  assert.match(cabinetCss, /\.legacy-nav-item > span:not\(:first-child\) \{[^}]*white-space: nowrap/)
  assert.match(shell, /label: 'Молитвослов', to: '\/prayer-book'/)
  assert.doesNotMatch(shell, /label: 'Список молитв'/)
  assert.doesNotMatch(shell, /label: 'Категории', to: '\/prayers_categories'/)
  assert.match(secondaryItems, /label: 'Мои сообщества'/)
  assert.match(secondaryItems, /label: 'Мои трансляции'/)
  assert.match(secondaryItems, /id: 'my-communities'/)
  assert.match(secondaryItems, /id: 'my-broadcasts'/)
  assert.doesNotMatch(secondaryItems, /label: 'Профиль', to: '\/profile'/)
  assert.match(shell, /label: 'Модерация', to: '\/admin\/moderation'/)
  assert.match(shell, /\.\.\.\(!canReviewPrayerSessions\.value/)
  assert.match(shell, /label: 'На модерации', to: '\/prayer-approvals\?type=1'/)
  assert.match(shell, /label: 'Благословленные', to: '\/prayer-approvals\?type=2'/)
  assert.match(shell, /label: 'Отклоненные', to: '\/prayer-approvals\?type=3'/)
  assert.doesNotMatch(shell, /to: '\/requests\?type=/)
  assert.match(shell, /const isChildActive = \(to: string\)/)
  assert.match(shell, /navigationQueryKeys = \['mine', 'active', 'future', 'completed', 'declined', 'type'\]/)
  assert.doesNotMatch(cabinetCss, /legacy-nav-children a\.router-link-exact-active/)
  assert.match(shell, /'legacy-menu-button--desktop-open': !sidebarCollapsed/)
  assert.match(shell, /'legacy-menu-button--mobile-open': sidebarOpen/)
  assert.match(cabinetCss, /legacy-menu-button--desktop-open span:nth-child\(1\)[^}]*rotate\(45deg\)/)
  assert.match(cabinetCss, /legacy-menu-button--mobile-open span:nth-child\(3\)[^}]*rotate\(-45deg\)/)
  assert.match(shell, /legacy-cabinet-shell--collapsed/)
  assert.match(shell, /navigateTo\('\/landing', \{ replace: true \}\)/)
})

test('community catalog keeps all and mine separate and exposes group moderation', async () => {
  const catalog = await source('../pages/communities/index.vue')
  const detail = await source('../pages/communities/[id].vue')
  const view = await source('../components/app/CommunityView.vue')
  const api = await source('../shared/api/community.ts')

  assert.doesNotMatch(catalog, /role="tablist" aria-label="Список сообществ"/)
  assert.match(catalog, /scope === 'mine' \? 'my-communities' : 'communities'/)
  assert.match(catalog, /scope\.value === 'mine' \? myCommunities\.value : catalog\.data\.value/)
  assert.match(catalog, />Заблокировать</)
  assert.match(catalog, />Убрать из каталога</)
  assert.match(detail, /hasPermission\('community\.groups\.moderate'\)/)
  assert.match(view, /emit\('moderateCommunity'/)
  assert.match(api, /\/v1\/admin\/groups\/\$\{id\}\/\$\{action\}/)
})

test('user administration uses action labels, pagination and closing status dialog', async () => {
  const page = await source('../pages/users.vue')

  assert.match(page, />Активировать</)
  assert.match(page, />Заблокировать</)
  assert.match(page, />Удалить</)
  assert.match(page, /class="legacy-pagination"/)
  assert.match(page, /const closeStatusDialog = \(\) => \{[\s\S]*statusDialog\.value\?\.close\(\)[\s\S]*selected\.value = null/)
  assert.match(page, /await changeAdminUserStatus[\s\S]*closeStatusDialog\(\)[\s\S]*await load\(pagination\.page\)/)
})

test('prayerbook is shared with visitors and exposes the editor to content admins', async () => {
  const page = await source('../pages/prayer-book.vue')

  assert.match(page, /canManagePrayerCatalog/)
  assert.match(page, /<PrayerCatalogAdmin/)
  assert.match(page, /'Редактировать молитвослов'/)
  assert.match(page, />Запросить молитву</)
  assert.match(page, /:href="fullPrayerLink\(prayer\)"[^>]*>Смотреть полностью<\/a>/)
  assert.doesNotMatch(page, /@click="togglePrayer\(prayer\.id\)"[^>]*>Смотреть полностью/)
  assert.match(page, /@click="openPrayerRequest"/)
  assert.doesNotMatch(page, /`\/prayer-requests\?prayer=/)
  assert.doesNotMatch(page, /`\/broadcasts\?create=/)
})

test('mobile news header cannot overflow its card', async () => {
  const css = await source('../assets/css/legacy-cabinet.css')

  assert.match(css, /\.legacy-news-card > header \{[^}]*flex-wrap: wrap/)
  assert.match(css, /\.legacy-news-card__group \{[^}]*min-width: 0/)
  assert.match(css, /\.legacy-news-card__actions \{[^}]*flex-wrap: wrap/)
  assert.match(css, /\.legacy-news-card__actions \{ width: 100%/)
})

test('broadcast and community card copy is clamped to two lines', async () => {
  const cabinetCss = await source('../assets/css/legacy-cabinet.css')
  const mainCss = await source('../assets/css/main.css')
  const landingCss = await source('../assets/css/legacy-landing.css')

  assert.match(cabinetCss, /\.legacy-translation-card__body h2 \{[^}]*overflow-wrap: anywhere[^}]*-webkit-line-clamp: 2/)
  assert.match(cabinetCss, /\.legacy-translation-card__body p \{[^}]*overflow-wrap: anywhere[^}]*-webkit-line-clamp: 2/)
  assert.match(cabinetCss, /\.legacy-community-card h2 \{[^}]*overflow-wrap: anywhere[^}]*-webkit-line-clamp: 2/)
  assert.match(cabinetCss, /\.legacy-community-card p \{[^}]*overflow-wrap: anywhere[^}]*-webkit-line-clamp: 2/)
  assert.match(cabinetCss, /\.legacy-request-card header h3 \{[^}]*overflow-wrap: anywhere[^}]*-webkit-line-clamp: 2/)
  assert.match(mainCss, /\.broadcast-card h3 \{[^}]*overflow-wrap: anywhere[^}]*-webkit-line-clamp: 2/)
  assert.match(landingCss, /\.community-card h3 \{[^}]*overflow-wrap: anywhere[^}]*-webkit-line-clamp: 2/)
})

test('landing preserves PHP copy details and fixed-size circular logo', async () => {
  const page = await source('../components/LandingPage.vue')
  const css = await source('../assets/css/legacy-landing.css')
  const globalCss = await source('../assets/css/main.css')

  assert.match(page, /Пн–Пт, 9:00–18:00 \(МСК\)/)
  assert.match(page, /Обязательно ответим всем/)
  assert.match(page, /publishedContacts/)
  assert.match(page, /v-if="index === 0"[^>]*width="14"[^>]*height="14"/)
  assert.match(css, /\.nav-logo-icon \{[^}]*flex: 0 0 36px/)
  assert.match(css, /\.nav-logo-image \{[^}]*flex: 0 0 36px/)
  assert.match(page, /htmlAttrs: \{ class: 'legacy-landing-active' \}/)
  assert.match(globalCss, /:root\.legacy-landing-active \{[^}]*--scrollbar-thumb: #abb9e8/)
})

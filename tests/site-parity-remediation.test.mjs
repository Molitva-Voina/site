import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = async path => await readFile(new URL(path, import.meta.url), 'utf8')

test('cabinet navigation and logout follow the PHP structure', async () => {
  const shell = await source('../components/app/AppShell.vue')
  const secondaryItems = shell.slice(shell.indexOf('const secondaryItems'), shell.indexOf('const isActive'))

  assert.match(shell, /label: 'Запрос на молитву', to: '\/prayer-requests', featured: true/)
  assert.doesNotMatch(secondaryItems, /label: 'Профиль'/)
  assert.match(shell, /navigateTo\('\/landing', \{ replace: true \}\)/)
})

test('mobile news header cannot overflow its card', async () => {
  const css = await source('../assets/css/legacy-cabinet.css')

  assert.match(css, /\.legacy-news-card > header \{[^}]*flex-wrap: wrap/)
  assert.match(css, /\.legacy-news-card__group \{[^}]*min-width: 0/)
  assert.match(css, /\.legacy-news-card__actions \{[^}]*flex-wrap: wrap/)
  assert.match(css, /\.legacy-news-card__actions \{ width: 100%/)
})

test('landing preserves PHP copy details and fixed-size circular logo', async () => {
  const page = await source('../components/LandingPage.vue')
  const css = await source('../assets/css/legacy-landing.css')

  assert.match(page, /Пн–Пт, 9:00–18:00 \(МСК\)/)
  assert.match(page, /Обязательно ответим всем/)
  assert.match(page, /publishedContacts/)
  assert.match(page, /v-if="index === 0"[^>]*width="14"[^>]*height="14"/)
  assert.match(css, /\.nav-logo-icon \{[^}]*flex: 0 0 36px/)
  assert.match(css, /\.nav-logo-image \{[^}]*flex: 0 0 36px/)
})

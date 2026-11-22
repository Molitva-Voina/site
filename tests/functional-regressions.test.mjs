import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = async path => await readFile(new URL(path, import.meta.url), 'utf8')

test('site proxies all messenger routes through the community service', async () => {
  const proxy = await source('../server/middleware/api-proxy.ts')

  assert.match(proxy, /path\.startsWith\('\/v1\/conversations'\)/)
  assert.match(proxy, /path\.startsWith\('\/v1\/messages'\)/)
})

test('broadcast cards use real moderation, countdown and RSVP state', async () => {
  const page = await source('../pages/broadcasts.vue')
  const presenter = await source('../../prayer/src/api/presenters/index.js')

  assert.match(page, /approvalLabel\(session\)/)
  assert.match(page, /countdownLabel\(session\)/)
  assert.match(page, /setPrayerSessionInterest/)
  assert.doesNotMatch(page, />0 дн\. 00ч:00м:00с</)
  assert.match(presenter, /approval: session\.approval \? \{ status: lower\(session\.approval\.status\) \} : null/)
  assert.match(presenter, /interested: Array\.isArray\(session\.likes\)/)
})

test('scheduled session trusts server start capability and keeps polling until live', async () => {
  const page = await source('../pages/sessions/[id].vue')

  assert.match(page, /session\.value\?\.capabilities\?\.start === true/)
  assert.match(page, /if \(value\?\.status === 'scheduled'\)/)
  assert.match(page, /request\.data\.value = latest/)
  assert.match(page, /\{ refreshOnError: true \}/)
  assert.doesNotMatch(page, /new Date\(session\.value\.plannedAt\)\.getTime\(\) <= current/)
})

test('prayer request uses the PHP-style modal and is detached from communities', async () => {
  const dialog = await source('../components/app/PrayerRequestDialog.vue')
  const broadcasts = await source('../pages/broadcasts.vue')
  const api = await source('../shared/api/prayer.ts')

  assert.match(dialog, /<dialog/)
  assert.match(dialog, /showModal\(\)/)
  assert.match(dialog, /\{\{ emergency \? 'Вернуться назад' : 'SOS' \}\}/)
  assert.match(dialog, /v-if="!emergency"/)
  assert.match(dialog, /prayerCategoryId: selectedCategory\.value\.id/)
  assert.match(dialog, /class="prayer-request-dialog__prayer-menu" role="listbox"/)
  assert.match(dialog, /@click\.stop="choosePrayer\(prayer\.id\)"/)
  assert.match(dialog, /@click\.stop="chooseCategory\(item\.category\.slug\)"/)
  assert.match(dialog, /touch-action: pan-y/)
  assert.match(dialog, /Загружаем молитвы…/)
  assert.match(dialog, /В этой категории пока нет молитв\./)
  assert.doesNotMatch(dialog, /<select v-model="form\.categorySlug"/)
  assert.doesNotMatch(dialog, /<select v-model="form\.prayerTextId"/)
  assert.doesNotMatch(dialog, /communityId/)
  assert.doesNotMatch(api.slice(0, api.indexOf('export interface PrayerReviewerDto')), /communityId/)
  assert.match(broadcasts, /@click="openPrayerRequest"/)
  assert.doesNotMatch(broadcasts, /route\.query\.create/)
})

test('live room mirrors the PHP prayer, audio, participant and chat layout', async () => {
  const page = await source('../pages/live/[id].vue')
  const player = await source('../components/app/PrayerBroadcastPlayer.vue')
  const chat = await source('../components/app/PrayerNameChat.vue')

  assert.match(page, /class="legacy-live-prayer"/)
  assert.match(page, /class="legacy-live-sidebar"/)
  assert.match(page, /legacy\s+auto-connect/)
  assert.match(page, /showChat = !showChat/)
  assert.match(player, /class="legacy-live-audio"/)
  assert.match(player, /ref="visualizerCanvas"/)
  assert.match(chat, /class="legacy-translation-chat"/)
  assert.match(chat, /Введите Ваше сообщение/)
})

test('church accounts do not receive a special auto-linked community flow', async () => {
  const communities = await source('../pages/communities/index.vue')

  assert.doesNotMatch(communities, /creatingChurchCommunity/)
  assert.doesNotMatch(communities, /churchCommunity/)
  assert.doesNotMatch(communities, /route\.query\.create/)
  assert.doesNotMatch(communities, /profile\.churchName/)
})

test('landing mounts only the currently active modal', async () => {
  const landing = await source('../components/LandingPage.vue')

  assert.match(landing, /v-if="activeModal === 'login'" class="modal-overlay active"/)
  assert.match(landing, /v-if="activeModal === 'recover'" class="modal-overlay active"/)
  assert.match(landing, /v-if="activeModal === 'register'" class="modal-overlay active"/)
})

test('support workspace shows participant profiles and blocks assignment of closed tickets', async () => {
  const page = await source('../pages/support.vue')
  const service = await source('../../community/src/services/conversations-service.js')

  assert.match(page, /memberName\(selected, selected\.createdByUserId\)/)
  assert.match(page, /selected\.status !== 'CLOSED' && !selected\.assignedToUserId/)
  assert.match(page, /История статусов/)
  assert.match(service, /result\(await withMemberProfiles\(rows\), pagination\.limit\)/)
  assert.match(service, /return withMemberProfiles\(conversation\)/)
})

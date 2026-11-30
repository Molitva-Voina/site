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

test('prayer request modal supports general and community review queues', async () => {
  const dialog = await source('../components/app/PrayerRequestDialog.vue')
  const broadcasts = await source('../pages/broadcasts.vue')
  const api = await source('../shared/api/prayer.ts')

  assert.match(dialog, /<dialog/)
  assert.match(dialog, /showModal\(\)/)
  assert.doesNotMatch(dialog, />SOS</)
  assert.doesNotMatch(dialog, /format: 'family'/)
  assert.match(dialog, /getMyCommunities/)
  assert.match(dialog, /v-model="form\.communityId"/)
  assert.match(dialog, /requestContext\.lockCommunity/)
  assert.match(dialog, /prayerCategoryId: selectedCategory\.value\.id/)
  assert.match(dialog, /class="prayer-request-dialog__prayer-menu" role="listbox"/)
  assert.match(dialog, /@click\.stop="choosePrayer\(prayer\.id\)"/)
  assert.match(dialog, /@click\.stop="chooseCategory\(item\.category\.slug\)"/)
  assert.match(dialog, /touch-action: pan-y/)
  assert.match(dialog, /Загружаем молитвы…/)
  assert.match(dialog, /В этой категории пока нет молитв\./)
  assert.match(dialog, /<span>Молитва<\/span>/)
  assert.doesNotMatch(dialog, /<template>\s*<label>\s*<span>Молитва<\/span>/)
  assert.doesNotMatch(dialog, /<select v-model="form\.categorySlug"/)
  assert.doesNotMatch(dialog, /<select v-model="form\.prayerTextId"/)
  assert.match(dialog, /communityId: form\.communityId/)
  assert.match(api.slice(0, api.indexOf('export interface PrayerReviewerDto')), /communityId/)
  assert.match(broadcasts, /@click="openPrayerRequest"/)
  assert.doesNotMatch(broadcasts, /route\.query\.create/)
})

test('responsive workspaces contain long prayer and moderation content', async () => {
  const requests = await source('../pages/prayer-requests.vue')
  const appCss = await source('../assets/css/app.css')
  const cabinetCss = await source('../assets/css/legacy-cabinet.css')

  assert.match(requests, /\.my-prayer-requests__list \{[^}]*grid-template-columns: minmax\(0, 1fr\);/)
  assert.match(requests, /\.my-prayer-requests article \{[^}]*min-width: 0;[^}]*max-width: 100%;/)
  assert.match(requests, /\.my-prayer-requests article > div \{ min-width: 0; \}/)
  assert.match(requests, /\.my-prayer-requests article strong \{[^}]*overflow-wrap: anywhere;/)
  assert.match(requests, /\.my-prayer-requests article p \{[^}]*overflow-wrap: anywhere;/)
  assert.match(appCss, /\.moderation-page \{[^}]*min-width: 0;[^}]*max-width: 100%;/)
  assert.match(appCss, /\.moderation-tabs \{[^}]*overflow-x: auto;/)
  assert.match(cabinetCss, /\.legacy-main-area \{[^}]*min-width: 0;/)
  assert.match(cabinetCss, /\.legacy-page-content \{ min-width: 0;/)
})

test('live room mirrors the PHP prayer, audio, participant and chat layout', async () => {
  const page = await source('../pages/live/[id].vue')
  const player = await source('../components/app/PrayerBroadcastPlayer.vue')
  const chat = await source('../components/app/PrayerNameChat.vue')
  const api = await source('../shared/api/prayer.ts')
  const service = await source('../../prayer/src/services/prayer-service.js')

  assert.match(page, /class="legacy-live-prayer"/)
  assert.match(page, /class="legacy-live-sidebar"/)
  assert.match(page, /legacy\s+auto-connect/)
  assert.match(page, /showChat = !showChat/)
  assert.match(player, /class="legacy-live-audio"/)
  assert.match(player, /ref="visualizerCanvas"/)
  assert.match(chat, /class="legacy-translation-chat"/)
  assert.match(chat, /Введите Ваше сообщение/)
  assert.match(chat, /Поминовение о здравии/)
  assert.match(chat, /До 10 имён за один раз/)
  assert.match(chat, /Открыть приём имён/)
  assert.match(chat, /Медленный режим/)
  assert.match(page, /class="legacy-live-participant-actions"/)
  assert.match(api, /moderation\/sessions\/\$\{sessionId\}\/chat-settings/)
  assert.match(service, /PRAYER_NAME_SUBMISSION_LIMIT/)
  assert.match(service, /HOST_NOT_PRESENT/)
})

test('shared broadcasts offer authenticated or capacity-aware guest entry', async () => {
  const live = await source('../pages/live/[id].vue')
  const session = await source('../pages/sessions/[id].vue')
  const community = await source('../components/app/CommunityView.vue')
  const share = await source('../components/app/ShareLinkButton.vue')
  const presenter = await source('../../prayer/src/api/presenters/index.js')

  assert.match(live, /Как вы хотите присоединиться\?/)
  assert.match(live, /Свободных гостевых мест:/)
  assert.match(live, /Свободных гостевых мест нет/)
  assert.match(live, /guestConfirmed = true/)
  assert.match(live, /v-if="authenticated \|\| guestConfirmed"/)
  assert.match(live, /redirect=.*\/live\//)
  assert.match(presenter, /remaining: Math\.max\(0, limit - used\)/)
  assert.match(session, /ShareLinkButton :path="`\/sessions\/\$\{id\}`"/)
  assert.match(community, /ShareLinkButton :path="`\/communities\/\$\{props\.community\.id\}`"/)
  assert.match(share, /const shareApi = .*\.share/)
  assert.match(share, /shareApi\.call\(navigator, shareData\)/)
  assert.match(share, /matchMedia\('\(pointer: coarse\)'\)/)
  assert.match(share, /navigator\.clipboard\.writeText/)
})

test('miracles support platform imports and petitions are available to communities', async () => {
  const landing = await source('../components/LandingPage.vue')
  const shell = await source('../components/app/AppShell.vue')
  const miracles = await source('../pages/miracles.vue')
  const moderation = await source('../pages/admin/miracles.vue')
  const petitions = await source('../pages/prayer-requests.vue')
  const community = await source('../components/app/CommunityView.vue')
  const service = await source('../../community/src/services/miracles-service.js')

  assert.match(landing, /id="miracles"/)
  assert.match(landing, /getLandingMiracles/)
  assert.match(shell, /label: 'Чудеса'/)
  assert.match(miracles, /createMiracle/)
  assert.match(moderation, /reviewMiracle/)
  assert.match(moderation, /importMiracles/)
  assert.match(moderation, /miracles-on-war-roads\.json/)
  assert.match(service, /trustedAuthor \? 'PUBLISHED' : 'PENDING'/)
  assert.match(service, /publishedByPlatform: true/)
  assert.match(petitions, /createPrayerRequest/)
  assert.match(shell, /label: 'Прошения о молитве'/)
  assert.match(community, /CommunityPrayerRequests/)
})

test('community prayer requests rotate two at a time through cursor-paginated batches', async () => {
  const component = await source('../components/app/CommunityPrayerRequests.vue')
  const api = await source('../shared/api/community.ts')

  assert.match(component, /const BATCH_SIZE = 10/)
  assert.match(component, /const VISIBLE_REQUESTS = 2/)
  assert.match(component, /const ROTATION_INTERVAL_MS = 12_000/)
  assert.match(component, /slice\(visibleStart\.value, visibleStart\.value \+ VISIBLE_REQUESTS\)/)
  assert.match(component, /!seenRequestIds\.has\(request\.id\)/)
  assert.match(component, /const currentRun = \+\+loadRun/)
  assert.match(component, /if \(currentRun !== loadRun\) return/)
  assert.match(component, /if \(!cursor\) seenRequestIds\.clear\(\)/)
  assert.match(component, /<Transition v-else name="prayer-request-page" mode="out-in">/)
  assert.match(component, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.doesNotMatch(component, /@media \(max-width: 720px\)[^}]*grid-template-columns: 1fr/)
  assert.match(api, /getCommunityPrayerRequestBatch/)
  assert.match(api, /nextCursor: response\.meta\?\.nextCursor \|\| null/)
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

test('oauth callback uses the current light product shell instead of the retired auth theme', async () => {
  const callback = await source('../pages/oauth/callback.vue')

  assert.match(callback, /htmlAttrs: \{ class: 'oauth-flow-active' \}/)
  assert.match(callback, /class="oauth-flow__card"/)
  assert.match(callback, /class="oauth-flow__spinner"/)
  assert.match(callback, /--flow-primary: #405189/)
  assert.match(callback, /background: #f5f4f9/)
  assert.doesNotMatch(callback, /class="auth-page oauth-callback-page"/)
  assert.doesNotMatch(callback, /class="auth-aside"/)
  assert.doesNotMatch(callback, /class="product-spinner"/)
})

test('oauth login can continue into registration without restarting the provider flow', async () => {
  const callback = await source('../pages/oauth/callback.vue')

  assert.match(callback, /error\.code === 'OAUTH_REGISTRATION_REQUIRED'/)
  assert.match(callback, /await prepareRegistrationOffer\(\)/)
  assert.match(callback, /registrationOffer && flowMode === 'login'/)
  assert.match(callback, />Да, создать аккаунт</)
  assert.match(callback, /form\.accountKind = 'LAYPERSON'/)
  assert.match(callback, /form\.accepted = true/)
  assert.match(callback, /if \(!needsMissingData\) await completeRegistration\(\)/)
  assert.doesNotMatch(callback, /Начните с регистрации через/)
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

test('guest actions share one auth-required dialog and preserve the source route', async () => {
  const shell = await source('../components/app/AppShell.vue')
  const dialog = await source('../components/app/AuthRequiredDialog.vue')
  const authRequired = await source('../composables/useAuthRequired.ts')
  const auth = await source('../composables/useAuth.ts')
  const client = await source('../shared/api/client.ts')
  const community = await source('../components/app/CommunityView.vue')
  const engagement = await source('../components/app/PostEngagement.vue')
  const miracles = await source('../pages/miracles.vue')
  const broadcasts = await source('../pages/broadcasts.vue')

  assert.match(shell, /<AuthRequiredDialog \/>/)
  assert.match(dialog, /Требуется авторизация/)
  assert.match(dialog, /Зарегистрироваться/)
  assert.match(dialog, /data-auth-primary/)
  assert.match(authRequired, /redirect: safeRedirect\(options\.redirect \|\| route\.fullPath \|\| '\/'\)/)
  assert.match(authRequired, /\?login=1&redirect=/)
  assert.match(authRequired, /\?register=1&redirect=/)
  assert.match(auth, /configureAuthRequired/)
  assert.match(auth, /setGuest\(true\)/)
  assert.match(client, /normalized\.status === 401 && !headers\.has\('authorization'\)/)
  assert.match(community, /action: 'community-join'/)
  assert.match(engagement, /action: 'post-like'/)
  assert.match(engagement, /action: 'post-comment'/)
  assert.match(miracles, /action: 'miracle-create'/)
  assert.match(broadcasts, /action: 'session-interest'/)
})

test('guest private routes distinguish authentication from authorization', async () => {
  const communities = await source('../pages/communities/index.vue')
  const broadcasts = await source('../pages/broadcasts.vue')
  const approvals = await source('../pages/prayer-approvals.vue')
  const moderation = await source('../pages/admin/moderation.vue')

  assert.match(communities, /scope === 'mine' && bootstrapped && !authenticated/)
  assert.match(broadcasts, /mineOnly && bootstrapped && !authenticated/)
  assert.match(approvals, /v-else-if="!authenticated"/)
  assert.match(moderation, /v-else-if="!authenticated"/)
  assert.match(moderation, /v-else-if="!canAccessModeration"/)
})

test('public session cards omit internal owner identifiers and keep guest live entry', async () => {
  const presenter = await source('../../prayer/src/api/presenters/index.js')
  const sessionPage = await source('../pages/sessions/[id].vue')
  const publicCard = presenter.slice(presenter.indexOf('function publicSessionCard'), presenter.indexOf('function publicSessionDetail'))

  assert.doesNotMatch(publicCard, /ownerUserId|owner:/)
  assert.match(sessionPage, /!authenticated && session\.status === 'scheduled'/)
  assert.match(sessionPage, /<AppButton :to="`\/live\/\$\{id\}`">Открыть прямой эфир<\/AppButton>/)
})

test('landing auth modals support keyboard close, focus containment, and focus return', async () => {
  const landing = await source('../components/LandingPage.vue')
  const css = await source('../assets/css/legacy-landing.css')

  assert.match(landing, /const handleModalKeydown/)
  assert.match(landing, /event\.key === 'Escape'/)
  assert.match(landing, /event\.key !== 'Tab'/)
  assert.match(landing, /target\?\.focus\(\)/)
  assert.match(css, /\.modal-close \{[^}]*width: 44px;[^}]*height: 44px;/)
})

test('guest rate limits use a stable browser identity and explain the authorization benefit', async () => {
  const app = await source('../app.vue')
  const client = await source('../shared/api/client.ts')
  const types = await source('../shared/api/types.ts')
  const notice = await source('../composables/useRateLimitNotice.ts')
  const dialog = await source('../components/app/RateLimitDialog.vue')
  const auth = await source('../composables/useAuth.ts')

  assert.match(app, /<RateLimitDialog \/>/)
  assert.match(client, /molitva-guest-session-id/)
  assert.match(client, /crypto\.randomUUID\(\)/)
  assert.match(client, /headers\.set\('x-guest-session-id', sessionId\)/)
  assert.match(client, /PUBLIC_READ_RATE_LIMIT_EXCEEDED/)
  assert.match(client, /publicReadLimitedUntil > Date\.now\(\)/)
  assert.match(client, /response\?: \{ status\?: number, _data\?: ApiErrorBody, headers\?: Headers \}/)
  assert.match(types, /retryAfterSeconds\?: number/)
  assert.match(notice, /retryUntil/)
  assert.match(dialog, /Лимит гостевого просмотра исчерпан/)
  assert.match(dialog, /для авторизованных пользователей лимит значительно выше/)
  assert.match(dialog, /Повторить запрос можно через/)
  assert.match(dialog, />Войти<\/NuxtLink>/)
  assert.match(dialog, />Зарегистрироваться<\/NuxtLink>/)
  assert.match(auth, /configureRateLimitNotice/)
})

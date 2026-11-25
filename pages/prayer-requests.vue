<script setup lang="ts">
import type { CommunityDto, PrayerCatalogItemDto, PrayerRequestDto, PrayerRequestTopicDto } from '~/shared/api/types'
import {
  closePrayerRequest,
  createPrayerRequest,
  getAllMyCommunities,
  getCommunities,
  getMyPrayerRequests,
  getPrayerRequestTopics,
} from '~/shared/api/community'
import { getPrayerById } from '~/shared/api/prayer-catalog'

const route = useRoute()
const { accessToken, authenticated, bootstrapped, bootstrapError, bootstrap } = useAuth()
const communities = ref<CommunityDto[]>([])
const topics = ref<PrayerRequestTopicDto[]>([])
const mine = ref<PrayerRequestDto[]>([])
const loading = ref(true)
const sending = ref(false)
const closingId = ref('')
const error = ref('')
const successMessage = ref('')
const mode = ref<'topic' | 'custom'>('topic')
const communityId = ref('')
const communitySearch = ref('')
const topicId = ref('')
const topicSearch = ref('')
const customText = ref('')
const requestedPrayer = ref<PrayerCatalogItemDto | null>(null)

const selectedCommunity = computed(() => communities.value.find(item => item.id === communityId.value) || null)
const matchingCommunities = computed(() => {
  const query = communitySearch.value.trim().toLocaleLowerCase('ru-RU')
  if (!query) return communities.value
  return communities.value.filter(community => `${community.name} ${community.description || ''}`
    .toLocaleLowerCase('ru-RU').includes(query))
})
const matchingTopics = computed(() => {
  const query = topicSearch.value.trim().toLocaleLowerCase('ru-RU')
  if (!query) return topics.value
  return topics.value.filter(topic => `${topic.name} ${topic.description || ''}`
    .toLocaleLowerCase('ru-RU').includes(query))
})

const selectCommunity = (id: string) => {
  communityId.value = id
  communitySearch.value = ''
}

const statusLabels: Record<PrayerRequestDto['status'], string> = {
  PENDING: 'На модерации',
  OPEN: 'Открыто',
  REJECTED: 'Отклонено',
  CLOSED: 'Закрыто',
}

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    const requestedPrayerId = typeof route.query.prayer === 'string' ? route.query.prayer : ''
    const [publicCommunityList, memberCommunityList, topicList, myList, linkedPrayer] = await Promise.all([
      getCommunities({ limit: 100 }),
      accessToken.value ? getAllMyCommunities(accessToken.value) : Promise.resolve([]),
      getPrayerRequestTopics(),
      accessToken.value ? getMyPrayerRequests(accessToken.value) : Promise.resolve([]),
      requestedPrayerId ? getPrayerById(requestedPrayerId) : Promise.resolve(null),
    ])
    const communityList = [...new Map(
      [...publicCommunityList, ...memberCommunityList].map(community => [community.id, community]),
    ).values()]
    communities.value = communityList
    topics.value = topicList
    mine.value = myList
    requestedPrayer.value = linkedPrayer
    if (linkedPrayer && !customText.value) {
      mode.value = 'custom'
      customText.value = `Прошу помолиться молитвой «${linkedPrayer.name}».`
    }
    const requestedCommunity = String(route.query.community || '')
    communityId.value = communityList.some(item => item.id === requestedCommunity)
      ? requestedCommunity
      : communityId.value || communityList[0]?.id || ''
    topicId.value ||= topicList[0]?.id || ''
  }
  catch (loadError) {
    error.value = loadError instanceof Error ? loadError.message : 'Не удалось загрузить данные'
  }
  finally {
    loading.value = false
  }
}

const submit = async () => {
  if (!accessToken.value || !communityId.value || sending.value) return
  if (mode.value === 'custom' && customText.value.trim().length < 10) {
    error.value = 'Своё прошение должно содержать не менее 10 символов.'
    return
  }
  sending.value = true
  error.value = ''
  successMessage.value = ''
  try {
    const created = await createPrayerRequest(
      accessToken.value,
      communityId.value,
      mode.value === 'topic' ? { topicId: topicId.value } : { customText: customText.value.trim() },
    )
    mine.value.unshift(created)
    customText.value = ''
    successMessage.value = created.status === 'OPEN'
      ? 'Прошение опубликовано и уже доступно сообществу.'
      : 'Прошение отправлено доверенным лицам сообщества на модерацию.'
  }
  catch (submitError) {
    error.value = submitError instanceof Error ? submitError.message : 'Не удалось отправить прошение'
  }
  finally {
    sending.value = false
  }
}

const closeRequest = async (request: PrayerRequestDto) => {
  if (!accessToken.value || closingId.value) return
  closingId.value = request.id
  error.value = ''
  try {
    const updated = await closePrayerRequest(accessToken.value, request.group.id, request.id)
    mine.value = mine.value.map(item => item.id === updated.id ? updated : item)
  }
  catch (closeError) {
    error.value = closeError instanceof Error ? closeError.message : 'Не удалось закрыть прошение'
  }
  finally {
    closingId.value = ''
  }
}

watch(accessToken, load, { immediate: true })

useSeoMeta({
  title: 'Попросить о молитве — Молитва Воина',
  description: 'Оставьте готовое или личное молитвенное прошение выбранному сообществу.',
})
</script>

<template>
  <AppShell title="Попросить о молитве" active="prayer-requests">
    <section class="product-page prayer-request-page" aria-labelledby="prayer-request-title">
      <header class="product-page__hero">
        <div>
          <p>соборная молитва</p>
          <h2 id="prayer-request-title">Попросите сообщество помолиться</h2>
          <span>Выберите готовую тему или опишите свою просьбу. Личный текст станет виден только после проверки доверенным лицом сообщества.</span>
        </div>
      </header>

      <div v-if="loading" class="product-state"><span class="product-spinner" /> Готовим форму…</div>
      <div v-else-if="!bootstrapped" class="product-empty-state">
        <span class="product-spinner" />
        <h2>Восстанавливаем сессию</h2>
        <p>{{ bootstrapError || 'Проверяем сохранённый вход…' }}</p>
        <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton>
      </div>
      <div v-else-if="!authenticated" class="product-empty-state">
        <span aria-hidden="true">☦</span>
        <p>молитвенное прошение</p>
        <h2>Войдите в аккаунт</h2>
        <p>Чтобы оставить прошение и отслеживать его статус, нужна авторизация.</p>
        <AppButton to="/login">Войти</AppButton>
      </div>
      <template v-else>
        <aside v-if="requestedPrayer" class="linked-prayer-note">
          <span aria-hidden="true">☦</span>
          <div><small>Выбрано в молитвослове</small><strong>{{ requestedPrayer.name }}</strong></div>
          <NuxtLink :to="`/prayer-book?prayer=${encodeURIComponent(requestedPrayer.id)}`">Открыть текст</NuxtLink>
        </aside>
        <form class="prayer-request-form" @submit.prevent="submit">
          <fieldset class="community-picker">
            <legend>Кому направить прошение</legend>
            <div v-if="selectedCommunity" class="community-picker__selected">
              <span aria-hidden="true">♙</span>
              <div><small>Выбрано сообщество</small><strong>{{ selectedCommunity.name }}</strong><p>{{ selectedCommunity.description || 'Сообщество соборной молитвы' }}</p></div>
              <button type="button" aria-label="Сменить сообщество" @click="communityId = ''">Сменить</button>
            </div>
            <template v-if="!communityId">
              <label class="community-picker__search">
                <span aria-hidden="true">⌕</span>
                <input v-model="communitySearch" type="search" autocomplete="off" placeholder="Введите название сообщества или храма">
              </label>
              <div v-if="matchingCommunities.length" class="community-picker__results" role="listbox" aria-label="Найденные сообщества">
                <button v-for="community in matchingCommunities" :key="community.id" type="button" role="option" :aria-selected="communityId === community.id" @click="selectCommunity(community.id)">
                  <span aria-hidden="true">♙</span><span><strong>{{ community.name }}</strong><small>{{ community.description || 'Открытое сообщество' }}</small></span><b aria-hidden="true">›</b>
                </button>
              </div>
              <div v-else class="community-picker__empty">По вашему запросу сообщества не найдены.</div>
            </template>
          </fieldset>

          <fieldset class="product-form__field broadcast-create-mode prayer-request-mode">
            <legend>О чём попросить</legend>
            <div class="broadcast-create-mode__options prayer-request-mode__options" role="group" aria-label="Тип молитвенного прошения">
              <button type="button" :class="{ active: mode === 'topic' }" :aria-pressed="mode === 'topic'" @click="mode = 'topic'">Выбрать тему</button>
              <button type="button" :class="{ active: mode === 'custom' }" :aria-pressed="mode === 'custom'" @click="mode = 'custom'">Написать своё</button>
            </div>
          </fieldset>

          <div v-if="mode === 'topic'" class="prayer-topic-picker">
            <label class="prayer-topic-search">
              <span aria-hidden="true">⌕</span>
              <input v-model="topicSearch" type="search" autocomplete="off" placeholder="Найти готовое прошение">
            </label>
            <div v-if="matchingTopics.length" class="prayer-topic-grid">
              <label v-for="topic in matchingTopics" :key="topic.id" :class="{ selected: topicId === topic.id }">
                <input v-model="topicId" type="radio" :value="topic.id">
                <strong>{{ topic.name }}</strong>
                <small>{{ topic.description }}</small>
              </label>
            </div>
            <div v-else class="community-picker__empty">Готовое прошение не найдено. Измените запрос или напишите своё.</div>
          </div>
          <label v-else>
            <span>Текст прошения</span>
            <textarea v-model="customText" minlength="10" maxlength="2000" rows="7" required placeholder="Напишите, о чём вы просите помолиться. Не указывайте лишние персональные данные." />
            <small>Сначала прошение увидят только владелец и доверенные лица выбранного сообщества.</small>
          </label>

          <p v-if="successMessage" class="product-message product-message--success" role="status">{{ successMessage }}</p>
          <p v-if="error" class="product-message product-message--error" role="alert">{{ error }}</p>
          <AppButton type="submit" :disabled="sending || !communityId || (mode === 'topic' ? !topicId : customText.trim().length < 10)">
            {{ sending ? 'Отправляем…' : mode === 'topic' ? 'Опубликовать прошение' : 'Отправить на модерацию' }}
          </AppButton>
        </form>

        <section class="my-prayer-requests" aria-labelledby="my-prayer-requests-title">
          <header><div><p>история</p><h2 id="my-prayer-requests-title">Мои прошения</h2></div></header>
          <div v-if="mine.length" class="my-prayer-requests__list">
            <article v-for="request in mine" :key="request.id">
              <div>
                <span :class="`status-${request.status.toLowerCase()}`">{{ statusLabels[request.status] }}</span>
                <strong>{{ request.group.name }}</strong>
                <p>{{ request.text }}</p>
                <small v-if="request.moderationReason">Причина: {{ request.moderationReason }}</small>
              </div>
              <AppButton v-if="request.status === 'OPEN'" variant="secondary" :disabled="Boolean(closingId)" @click="closeRequest(request)">{{ closingId === request.id ? 'Закрываем…' : 'Закрыть' }}</AppButton>
            </article>
          </div>
          <div v-else class="product-empty-state"><p>история пуста</p><h2>Вы ещё не оставляли прошений</h2></div>
        </section>
      </template>
    </section>
  </AppShell>
</template>

<style scoped>
.prayer-request-page { min-width: 0; display: grid; gap: 1.5rem; }
.prayer-request-page .product-page__hero { padding-bottom: 1rem; }
.prayer-request-page .product-page__hero h2 { font-size: clamp(1.75rem, 3vw, 2.35rem); line-height: 1.15; }
.linked-prayer-note { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border: 1px solid var(--border-accent); border-radius: 4px; background: var(--bg-surface); }
.linked-prayer-note > span { color: var(--accent); font-size: 24px; }
.linked-prayer-note > div { min-width: 0; display: grid; gap: 2px; }
.linked-prayer-note small { color: var(--text-secondary); }
.linked-prayer-note strong { overflow-wrap: anywhere; }
.linked-prayer-note a { margin-left: auto; color: var(--accent); font-size: 13px; font-weight: 700; }
.prayer-request-form, .my-prayer-requests { min-width: 0; display: grid; gap: 1.25rem; padding: clamp(1.2rem, 3vw, 2rem); border: 1px solid var(--border-default); border-radius: 1.5rem; background: var(--bg-surface); }
.prayer-request-form > label { display: grid; gap: .5rem; font-weight: 700; }
.prayer-request-form select, .prayer-request-form textarea { width: 100%; padding: .85rem 1rem; border: 1px solid var(--border-default); border-radius: .8rem; background: var(--bg-raised); color: inherit; font: inherit; }
.community-picker { display: grid; gap: .75rem; padding: 0; border: 0; }
.community-picker legend { margin-bottom: .5rem; font-weight: 800; }
.community-picker__selected { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 1rem; padding: 1rem; border: 1px solid var(--border-accent); border-radius: 1rem; background: color-mix(in srgb, var(--accent) 8%, var(--bg-raised)); }
.community-picker__selected > span { display: grid; width: 44px; height: 44px; place-items: center; border-radius: 50%; background: var(--bg-surface); color: var(--accent); font-size: 1.35rem; }
.community-picker__selected div { min-width: 0; display: grid; gap: .2rem; }
.community-picker__selected small { color: var(--accent); font-size: .68rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
.community-picker__selected strong, .community-picker__selected p { overflow-wrap: anywhere; }
.community-picker__selected p { margin: 0; color: var(--text-secondary); font-size: .82rem; }
.community-picker__selected button { border: 0; background: transparent; color: var(--accent); font: inherit; font-weight: 800; cursor: pointer; }
.community-picker__search { display: flex; align-items: center; gap: .65rem; padding: .8rem 1rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.community-picker__search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 13%, transparent); }
.community-picker__search > span { color: var(--accent); font-size: 1.2rem; }
.community-picker__search input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; }
.community-picker__results { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: .65rem; max-height: 340px; overflow: auto; }
.community-picker__results button { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .75rem; padding: .9rem; border: 1px solid var(--border-default); border-radius: .9rem; background: var(--bg-surface); color: inherit; text-align: left; cursor: pointer; }
.community-picker__results button:hover, .community-picker__results button:focus-visible { border-color: var(--accent); background: var(--bg-raised); }
.community-picker__results button > span:first-child, .community-picker__results button > b { color: var(--accent); }
.community-picker__results button > span:nth-child(2) { min-width: 0; display: grid; gap: .2rem; }
.community-picker__results strong, .community-picker__results small { overflow-wrap: anywhere; }
.community-picker__results small, .community-picker__empty { color: var(--text-secondary); }
.community-picker__empty { padding: 1rem; border: 1px dashed var(--border-default); border-radius: .9rem; text-align: center; }
.prayer-request-mode { padding: 0; border: 0; }
.prayer-request-mode legend { margin-bottom: .6rem; color: var(--text-primary); font-weight: 800; }
.prayer-request-mode__options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.prayer-topic-picker { display: grid; gap: .75rem; }
.prayer-topic-search { display: flex; align-items: center; gap: .65rem; padding: .8rem 1rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.prayer-topic-search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 13%, transparent); }
.prayer-topic-search > span { color: var(--accent); font-size: 1.2rem; }
.prayer-topic-search input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; }
.prayer-topic-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .75rem; }
.prayer-topic-grid label { display: grid; grid-template-columns: auto 1fr; gap: .3rem .65rem; padding: 1rem; border: 1px solid var(--border-default); border-radius: 1rem; cursor: pointer; }
.prayer-topic-grid label.selected { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.prayer-topic-grid input { grid-row: 1 / span 2; }
.prayer-topic-grid small, .prayer-request-form > label small { color: var(--text-secondary); font-weight: 400; line-height: 1.4; }
.my-prayer-requests > header p { margin: 0; color: var(--accent); font-size: .75rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
.my-prayer-requests h2 { margin: .25rem 0 0; }
.my-prayer-requests__list { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; }
.my-prayer-requests article { min-width: 0; width: 100%; max-width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem; border: 1px solid var(--border-default); border-radius: 1rem; }
.my-prayer-requests article > div { min-width: 0; }
.my-prayer-requests article strong { overflow-wrap: anywhere; word-break: break-word; }
.my-prayer-requests article p { margin: .45rem 0; overflow-wrap: anywhere; word-break: break-word; }
.my-prayer-requests article span { display: inline-block; margin-right: .7rem; color: var(--accent); font-size: .78rem; font-weight: 800; text-transform: uppercase; }
.my-prayer-requests article small { color: var(--text-secondary); }
@media (max-width: 640px) {
  .prayer-request-page { gap: 1rem; }
  .prayer-request-page .product-page__hero > div { gap: .5rem; }
  .prayer-request-form, .my-prayer-requests { gap: 1rem; padding: 1rem; border-radius: 1rem; }
  .community-picker__selected { grid-template-columns: auto minmax(0, 1fr); }
  .community-picker__selected button { grid-column: 1 / -1; width: 100%; padding: .65rem; border: 1px solid var(--border-default); border-radius: .75rem; }
  .prayer-request-mode__options { grid-template-columns: 1fr; }
  .my-prayer-requests article { align-items: stretch; flex-direction: column; }
}
</style>

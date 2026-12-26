<script setup lang="ts">
import type { CommunityDto, PrayerCatalogItemDto, PrayerRequestDto, PrayerRequestTopicDto } from '~/shared/api/types'
import {
  closePrayerRequest,
  createPrayerRequest,
  getAllMyCommunities,
  getAllPublicCommunities,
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
const topicId = ref('')
const topicSearch = ref('')
const customText = ref('')
const requestedPrayer = ref<PrayerCatalogItemDto | null>(null)

const selectedCommunity = computed(() => communities.value.find(item => item.id === communityId.value) || null)
const communityOptions = computed(() => communities.value.map(community => ({
  value: community.id,
  label: community.name,
  description: community.description || undefined,
})))
const matchingTopics = computed(() => {
  const query = topicSearch.value.trim().toLocaleLowerCase('ru-RU')
  if (!query) return topics.value
  return topics.value.filter(topic => `${topic.name} ${topic.description || ''}`
    .toLocaleLowerCase('ru-RU').includes(query))
})

const statusLabels: Record<PrayerRequestDto['status'], string> = {
  PENDING: 'На модерации',
  OPEN: 'Открыто',
  REJECTED: 'Отклонено',
  CLOSED: 'Закрыто',
  FULFILLED: 'Удовлетворено',
}

const load = async (token: string, signal: AbortSignal) => {
  loading.value = true
  error.value = ''
  try {
    const requestedPrayerId = typeof route.query.prayer === 'string' ? route.query.prayer : ''
    const [publicCommunityList, memberCommunityList, topicList, myList, linkedPrayer] = await Promise.all([
      getAllPublicCommunities(signal),
      getAllMyCommunities(token, signal),
      getPrayerRequestTopics(),
      getMyPrayerRequests(token),
      requestedPrayerId ? getPrayerById(requestedPrayerId) : Promise.resolve(null),
    ])
    if (signal.aborted) return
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
      : communityList.some(item => item.id === communityId.value) ? communityId.value : communityList[0]?.id || ''
    topicId.value ||= topicList[0]?.id || ''
  }
  catch (loadError) {
    if (signal.aborted) return
    error.value = loadError instanceof Error ? loadError.message : 'Не удалось загрузить данные'
  }
  finally {
    if (!signal.aborted) loading.value = false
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

watch(accessToken, (token, _, cleanup) => {
  if (!token) {
    loading.value = false
    return
  }
  const controller = new AbortController()
  cleanup(() => controller.abort())
  void load(token, controller.signal)
}, { immediate: true })

useSeoMeta({
  title: 'Попросить о молитве — Молитва воина Христова',
  description: 'Оставьте готовое или личное молитвенное прошение выбранному сообществу.',
})
watch([() => route.hash, loading, authenticated], ([hash, busy, signedIn]) => {
  if (import.meta.client && hash === '#my-prayer-requests' && signedIn && !busy) {
    void nextTick(() => document.getElementById('my-prayer-requests')?.scrollIntoView({ block: 'start' }))
  }
}, { flush: 'post', immediate: true })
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
      <AuthRequiredState
        v-else-if="!authenticated"
        title="Войдите, чтобы попросить о молитве"
        description="Чтобы оставить прошение и отслеживать его статус, войдите или зарегистрируйтесь."
        action="prayer-request-create"
      />
      <template v-else>
        <aside v-if="requestedPrayer" class="linked-prayer-note">
          <span aria-hidden="true">☦</span>
          <div><small>Выбрано в молитвослове</small><strong>{{ requestedPrayer.name }}</strong></div>
          <NuxtLink :to="`/prayer-book?prayer=${encodeURIComponent(requestedPrayer.id)}`">Открыть текст</NuxtLink>
        </aside>
        <form class="prayer-request-form" @submit.prevent="submit">
          <div class="community-picker">
            <AppSelect
              v-model="communityId"
              label="Кому направить прошение"
              :options="communityOptions"
              placeholder="Выберите сообщество"
              search-placeholder="Введите название сообщества или храма"
              required
            />
            <small v-if="!communityOptions.length">Нет доступных сообществ.</small>
            <small v-else-if="selectedCommunity?.description">{{ selectedCommunity.description }}</small>
          </div>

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
            <div v-else class="prayer-topic-picker__empty">Готовое прошение не найдено. Измените запрос или напишите своё.</div>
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

        <section id="my-prayer-requests" class="my-prayer-requests" aria-labelledby="my-prayer-requests-title">
          <header><div><p>история</p><h2 id="my-prayer-requests-title">Мои прошения</h2></div></header>
          <div v-if="mine.length" class="my-prayer-requests__list">
            <article v-for="request in mine" :key="request.id">
              <div>
                <span :class="`status-${request.status.toLowerCase()}`">{{ statusLabels[request.status] }}</span>
                <strong>{{ request.group.name }}</strong>
                <p>{{ request.text }}</p>
                <small v-if="request.status === 'FULFILLED' && request.closedAt">Подтверждено {{ new Date(request.closedAt).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' }) }} · № {{ request.id }}</small>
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
.prayer-request-form textarea { width: 100%; padding: .85rem 1rem; border: 1px solid var(--border-default); border-radius: .8rem; background: var(--bg-raised); color: inherit; font: inherit; }
.community-picker { display: grid; min-width: 0; gap: .5rem; }
.community-picker small { color: var(--text-secondary); overflow-wrap: anywhere; }
.prayer-request-mode { padding: 0; border: 0; }
.prayer-request-mode legend { margin-bottom: .6rem; color: var(--text-primary); font-weight: 800; }
.prayer-request-mode__options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.prayer-topic-picker__empty { padding: 1rem; border: 1px dashed var(--border-default); border-radius: .9rem; color: var(--text-secondary); text-align: center; }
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
.my-prayer-requests { scroll-margin-top: 6rem; }
.my-prayer-requests .status-fulfilled { color: var(--accent); }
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
  .prayer-request-mode__options { grid-template-columns: 1fr; }
  .my-prayer-requests article { align-items: stretch; flex-direction: column; }
}
</style>

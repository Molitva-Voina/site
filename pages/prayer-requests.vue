<script setup lang="ts">
import type { CommunityDto, PrayerRequestDto, PrayerRequestTopicDto } from '~/shared/api/types'
import {
  closePrayerRequest,
  createPrayerRequest,
  getAllMyCommunities,
  getCommunities,
  getMyPrayerRequests,
  getPrayerRequestTopics,
} from '~/shared/api/community'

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
const customText = ref('')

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
    const [publicCommunityList, memberCommunityList, topicList, myList] = await Promise.all([
      getCommunities({ limit: 100 }),
      accessToken.value ? getAllMyCommunities(accessToken.value) : Promise.resolve([]),
      getPrayerRequestTopics(),
      accessToken.value ? getMyPrayerRequests(accessToken.value) : Promise.resolve([]),
    ])
    const communityList = [...new Map(
      [...publicCommunityList, ...memberCommunityList].map(community => [community.id, community]),
    ).values()]
    communities.value = communityList
    topics.value = topicList
    mine.value = myList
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
        <form class="prayer-request-form" @submit.prevent="submit">
          <label>
            <span>Кому направить прошение</span>
            <select v-model="communityId" required>
              <option disabled value="">Выберите сообщество</option>
              <option v-for="community in communities" :key="community.id" :value="community.id">{{ community.name }}</option>
            </select>
          </label>

          <fieldset class="product-form__field broadcast-create-mode prayer-request-mode">
            <legend>О чём попросить</legend>
            <div class="broadcast-create-mode__options prayer-request-mode__options" role="group" aria-label="Тип молитвенного прошения">
              <button type="button" :class="{ active: mode === 'topic' }" :aria-pressed="mode === 'topic'" @click="mode = 'topic'">Выбрать тему</button>
              <button type="button" :class="{ active: mode === 'custom' }" :aria-pressed="mode === 'custom'" @click="mode = 'custom'">Написать своё</button>
            </div>
          </fieldset>

          <div v-if="mode === 'topic'" class="prayer-topic-grid">
            <label v-for="topic in topics" :key="topic.id" :class="{ selected: topicId === topic.id }">
              <input v-model="topicId" type="radio" :value="topic.id">
              <strong>{{ topic.name }}</strong>
              <small>{{ topic.description }}</small>
            </label>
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
.prayer-request-page { display: grid; gap: 1.5rem; }
.prayer-request-form, .my-prayer-requests { display: grid; gap: 1.25rem; padding: clamp(1.2rem, 3vw, 2rem); border: 1px solid var(--border-default); border-radius: 1.5rem; background: var(--bg-surface); }
.prayer-request-form > label { display: grid; gap: .5rem; font-weight: 700; }
.prayer-request-form select, .prayer-request-form textarea { width: 100%; padding: .85rem 1rem; border: 1px solid var(--border-default); border-radius: .8rem; background: var(--bg-raised); color: inherit; font: inherit; }
.prayer-request-mode { padding: 0; border: 0; }
.prayer-request-mode legend { margin-bottom: .6rem; color: var(--text-primary); font-weight: 800; }
.prayer-request-mode__options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.prayer-topic-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .75rem; }
.prayer-topic-grid label { display: grid; grid-template-columns: auto 1fr; gap: .3rem .65rem; padding: 1rem; border: 1px solid var(--border-default); border-radius: 1rem; cursor: pointer; }
.prayer-topic-grid label.selected { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.prayer-topic-grid input { grid-row: 1 / span 2; }
.prayer-topic-grid small, .prayer-request-form > label small { color: var(--text-secondary); font-weight: 400; line-height: 1.4; }
.my-prayer-requests > header p { margin: 0; color: var(--accent); font-size: .75rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
.my-prayer-requests h2 { margin: .25rem 0 0; }
.my-prayer-requests__list { display: grid; gap: .75rem; }
.my-prayer-requests article { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem; border: 1px solid var(--border-default); border-radius: 1rem; }
.my-prayer-requests article p { margin: .45rem 0; }
.my-prayer-requests article span { display: inline-block; margin-right: .7rem; color: var(--accent); font-size: .78rem; font-weight: 800; text-transform: uppercase; }
.my-prayer-requests article small { color: var(--text-secondary); }
@media (max-width: 640px) {
  .prayer-request-mode__options { grid-template-columns: 1fr; }
  .my-prayer-requests article { align-items: stretch; flex-direction: column; }
}
</style>

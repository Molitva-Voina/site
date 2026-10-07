<script setup lang="ts">
import { createCommunity, getCommunities, getMyCommunities } from '~/shared/api/community'
import { ApiError, type CommunityDto } from '~/shared/api/types'
import { uploadCommunityCover } from '~/shared/api/media'

const { accessToken, authenticated, bootstrapped, user } = useAuth()
const { canCreateCommunities } = useProductAccess()
const route = useRoute()
const search = ref('')
const scope = ref<'all' | 'mine'>('all')
const myCommunities = ref<CommunityDto[]>([])
const myPending = ref(false)
const myError = ref('')
const createDialog = ref<HTMLDialogElement | null>(null)
const createPending = ref(false)
const createError = ref('')
const createNotice = ref('')
const createCover = ref<File | null>(null)
const createCoverPreview = ref('')
const createForm = reactive({ name: '', description: '', allowComments: true, timezone: 'Europe/Moscow' })
const churchCommunity = computed(() => myCommunities.value.find(community => community.isChurchCommunity) ?? null)
const creatingChurchCommunity = computed(() => user.value?.accountKind === 'CHURCH' && !churchCommunity.value)
const churchCreateLinkHandled = ref(false)
const timezoneOptions = [
  ['Europe/Kaliningrad', 'Калининград — UTC+2'],
  ['Europe/Moscow', 'Москва — UTC+3'],
  ['Europe/Samara', 'Самара — UTC+4'],
  ['Asia/Yekaterinburg', 'Екатеринбург — UTC+5'],
  ['Asia/Omsk', 'Омск — UTC+6'],
  ['Asia/Krasnoyarsk', 'Красноярск — UTC+7'],
  ['Asia/Irkutsk', 'Иркутск — UTC+8'],
  ['Asia/Yakutsk', 'Якутск — UTC+9'],
  ['Asia/Vladivostok', 'Владивосток — UTC+10'],
  ['Asia/Magadan', 'Магадан — UTC+11'],
  ['Asia/Kamchatka', 'Камчатка — UTC+12'],
] as const

const catalog = await useAsyncData('communities-catalog', () => getCommunities({ limit: 50 }), {
  server: false,
  default: () => [],
})

const loadMine = async () => {
  if (!accessToken.value) {
    myCommunities.value = []
    return
  }
  myPending.value = true
  myError.value = ''
  try {
    myCommunities.value = await getMyCommunities(accessToken.value)
  }
  catch (error) {
    myError.value = error instanceof Error ? error.message : 'Не удалось загрузить ваши сообщества'
  }
  finally {
    myPending.value = false
  }
}

watch(accessToken, loadMine, { immediate: true })

const visibleCommunities = computed(() => {
  const source = scope.value === 'mine' ? myCommunities.value : catalog.data.value
  const query = search.value.trim().toLocaleLowerCase('ru')
  if (!query) return source
  return source.filter(item => `${item.name} ${item.description || ''}`.toLocaleLowerCase('ru').includes(query))
})

const openCreate = () => {
  createError.value = ''
  if (creatingChurchCommunity.value && !createForm.name.trim()) {
    createForm.name = String(user.value?.profile.churchName || user.value?.profile.displayName || '').slice(0, 100)
    createForm.description = user.value?.profile.churchAddress
      ? `Адрес храма: ${user.value.profile.churchAddress}`
      : ''
  }
  createDialog.value?.showModal()
}
const closeCreate = () => createDialog.value?.close()

watch(
  [() => route.query.create, myPending, bootstrapped, churchCommunity],
  async ([requestedCreate, pending, ready, primary]) => {
    if (churchCreateLinkHandled.value || requestedCreate !== 'church' || pending || !ready) return
    churchCreateLinkHandled.value = true
    if (primary) {
      await navigateTo(`/communities/${primary.id}`)
      return
    }
    if (user.value?.accountKind === 'CHURCH' && canCreateCommunities.value) {
      await nextTick()
      openCreate()
    }
    const query = { ...route.query }
    delete query.create
    void navigateTo({ query }, { replace: true })
  },
  { immediate: true },
)

const clearCreateCover = () => {
  if (createCoverPreview.value) URL.revokeObjectURL(createCoverPreview.value)
  createCover.value = null
  createCoverPreview.value = ''
}

const setCreateCover = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  clearCreateCover()
  createCover.value = file
  createCoverPreview.value = URL.createObjectURL(file)
  input.value = ''
}

const submitCreate = async () => {
  if (!accessToken.value || !canCreateCommunities.value) return
  createPending.value = true
  createError.value = ''
  createNotice.value = ''
  try {
    let created = await createCommunity(accessToken.value, {
      name: createForm.name.trim(),
      description: createForm.description.trim() || undefined,
      groupType: 'PUBLIC',
      allowComments: createForm.allowComments,
      ...(creatingChurchCommunity.value ? { timezone: createForm.timezone } : {}),
    })
    let coverWarning = ''
    if (createCover.value) {
      try {
        const uploaded = await uploadCommunityCover(accessToken.value, created.id, createCover.value)
        created = { ...created, coverUrl: uploaded.url }
      }
      catch (error) {
        coverWarning = error instanceof Error ? error.message : 'обложку загрузить не удалось'
      }
    }
    myCommunities.value = [created, ...myCommunities.value.filter(community => community.id !== created.id)]
    scope.value = 'mine'
    createForm.name = ''
    createForm.description = ''
    clearCreateCover()
    closeCreate()
    createNotice.value = coverWarning
      ? `Сообщество создано, но обложка не сохранилась: ${coverWarning}`
      : 'Сообщество создано.'
  }
  catch (error) {
    createError.value = error instanceof ApiError && error.code === 'GROUP_CREATION_DISABLED'
      ? 'Community Service пока не включил самостоятельное создание. Интерфейс и проверка роли готовы, но endpoint ещё закрыт.'
      : error instanceof Error ? error.message : 'Не удалось создать сообщество'
  }
  finally {
    createPending.value = false
  }
}

onBeforeUnmount(clearCreateCover)

const memberLabel = (community: CommunityDto) => new Intl.NumberFormat('ru-RU').format(community.memberCount || 0)

useSeoMeta({ title: 'Сообщества — Молитва Воина' })
</script>

<template>
  <AppShell title="Сообщества" active="communities">
    <section class="product-page" aria-labelledby="catalog-title">
      <header class="product-page__hero">
        <div>
          <p>духовное общение</p>
          <h2 id="catalog-title">Найдите своё сообщество</h2>
          <span>Присоединяйтесь к приходам и молитвенным группам, следите за расписанием и участвуйте в общих эфирах.</span>
        </div>
        <AppButton v-if="canCreateCommunities" @click="openCreate">Создать сообщество</AppButton>
        <NuxtLink v-else-if="!authenticated" class="product-access-link" to="/login">Войдите, чтобы управлять сообществами</NuxtLink>
        <span v-else class="product-access-note">У аккаунта нет права создавать сообщества.</span>
      </header>

      <p v-if="createNotice" class="product-message" :class="{ 'product-message--error': createNotice.includes('но обложка') }" role="status">{{ createNotice }}</p>

      <div class="product-toolbar">
        <div class="product-tabs" role="tablist" aria-label="Список сообществ">
          <button type="button" :class="{ active: scope === 'all' }" @click="scope = 'all'">Все сообщества</button>
          <button v-if="authenticated" type="button" :class="{ active: scope === 'mine' }" @click="scope = 'mine'">Мои</button>
        </div>
        <label class="product-search">
          <span aria-hidden="true">⌕</span>
          <input v-model="search" type="search" placeholder="Название или описание" aria-label="Поиск сообщества">
        </label>
      </div>

      <div v-if="(scope === 'all' && catalog.pending.value) || (scope === 'mine' && myPending)" class="product-state" aria-live="polite">
        <span class="product-spinner" /> Загружаем сообщества…
      </div>
      <div v-else-if="scope === 'all' && catalog.error.value" class="product-state product-state--error">
        <strong>Не удалось загрузить каталог</strong>
        <span>{{ catalog.error.value.message }}</span>
        <AppButton variant="secondary" @click="catalog.refresh">Повторить</AppButton>
      </div>
      <div v-else-if="scope === 'mine' && myError" class="product-state product-state--error">
        <strong>Не удалось загрузить ваши сообщества</strong>
        <span>{{ myError }}</span>
        <AppButton variant="secondary" @click="loadMine">Повторить</AppButton>
      </div>
      <div v-else-if="!visibleCommunities.length" class="product-state">
        <strong>{{ search ? 'Ничего не найдено' : scope === 'mine' ? 'У вас пока нет сообществ' : 'Каталог пока пуст' }}</strong>
        <span>{{ search ? 'Попробуйте изменить поисковый запрос.' : canCreateCommunities ? 'Ваши права позволяют создать первое сообщество.' : 'Новые сообщества появятся здесь после публикации.' }}</span>
      </div>

      <div v-else class="community-catalog__grid">
        <NuxtLink v-for="community in visibleCommunities" :key="community.id" :to="`/communities/${community.id}`" class="community-catalog-card">
          <div class="community-catalog-card__visual">
            <img v-if="community.coverUrl" :src="community.coverUrl" :alt="`Обложка сообщества ${community.name}`" loading="lazy">
            <img v-else class="community-catalog-card__cross" src="/icons/logo-cross.svg" alt="" width="38" height="50">
            <span v-if="community.membership" class="status-badge">{{ community.membership.role === 'OWNER' ? 'Вы владелец' : 'Вы участник' }}</span>
          </div>
          <div class="community-catalog-card__body">
            <h3>{{ community.name }}</h3>
            <p>{{ community.description || 'Описание сообщества пока не заполнено.' }}</p>
            <footer>{{ memberLabel(community) }} участников<span v-if="community.isChurchCommunity"> · Храм</span></footer>
          </div>
        </NuxtLink>
      </div>
    </section>

    <dialog ref="createDialog" class="product-dialog" aria-labelledby="create-community-title">
      <form class="product-form" @submit.prevent="submitCreate">
        <header>
          <div><p>новое пространство</p><h2 id="create-community-title">Создать сообщество</h2></div>
          <button type="button" aria-label="Закрыть" @click="closeCreate">×</button>
        </header>
        <label>
          <span>Название</span>
          <input v-model="createForm.name" required maxlength="100" autofocus placeholder="Например, Приход святителя Николая">
        </label>
        <label>
          <span>Описание</span>
          <textarea v-model="createForm.description" maxlength="5000" rows="5" placeholder="Расскажите о приходе, служении и общих молитвах" />
        </label>
        <label v-if="creatingChurchCommunity">
          <span>Часовой пояс храма</span>
          <select v-model="createForm.timezone" required>
            <option v-for="option in timezoneOptions" :key="option[0]" :value="option[0]">{{ option[1] }}</option>
          </select>
          <small>Используется для расписания богослужений и общих молитв.</small>
        </label>
        <div class="product-image-field">
          <span>Заглавная фотография <small>необязательно</small></span>
          <div v-if="createCoverPreview" class="product-image-field__preview">
            <img :src="createCoverPreview" alt="Предпросмотр обложки сообщества">
            <button type="button" aria-label="Убрать обложку" @click="clearCreateCover">×</button>
          </div>
          <label class="image-picker">
            <input class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="createPending" @change="setCreateCover">
            <span aria-hidden="true">＋</span>{{ createCover ? 'Заменить фотографию' : 'Выбрать фотографию' }}
          </label>
          <small>JPG, PNG или WebP, до 10 МБ.</small>
        </div>
        <label class="product-check"><input v-model="createForm.allowComments" type="checkbox"> Разрешить комментарии</label>
        <p v-if="createError" class="product-message product-message--error" role="alert">{{ createError }}</p>
        <footer>
          <AppButton variant="secondary" @click="closeCreate">Отмена</AppButton>
          <AppButton type="submit" :disabled="createPending || !createForm.name.trim()">{{ createPending ? 'Создаём…' : 'Создать' }}</AppButton>
        </footer>
      </form>
    </dialog>
  </AppShell>
</template>

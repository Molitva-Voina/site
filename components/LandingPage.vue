<script setup lang="ts">
import LandingInlineEditor from '~/components/landing/LandingInlineEditor.vue'

const {
  broadcasts,
  schedule,
  communities,
  books,
  miracles,
  sessionsPending,
  sessionsError,
  refreshSessions,
  communitiesPending,
  communitiesError,
  refreshCommunities,
  booksPending,
  booksError,
  refreshBooks,
  miraclesPending,
  miraclesError,
  refreshMiracles,
} = useLandingData()
const editor = useLandingEditor()
const clientMounted = ref(false)
const inlineEditor = ref<{
  stagePendingChanges: () => number
  markPendingChangesSaved: () => void
} | null>(null)
const publishNotice = ref<string | null>(null)
const editingEnabled = computed(() => clientMounted.value && editor.enabled.value)
const heroFallbackUrl = '/images/hero.png'
const heroBackgroundUrl = ref<string | null>(null)
const heroBackgroundLoading = ref(true)
let heroRequestVersion = 0

const preloadImage = (url: string) => new Promise<void>((resolve, reject) => {
  const image = new Image()
  image.addEventListener('load', () => resolve(), { once: true })
  image.addEventListener('error', () => reject(new Error('image-load-failed')), { once: true })
  image.src = url
})

const heroLegacySource = computed(() => {
  const entry = Object.entries(editor.entries.value).find(([key, value]) => (
    value.kind === 'image' && key.includes('section:nth-of-type(1)')
  ))?.[1]
  return typeof entry?.value === 'string' && entry.value.trim() ? entry.value.trim() : null
})

watch([editor.ready, editor.heroBackgroundAssetId, heroLegacySource], async ([ready, assetId, legacySource]) => {
  const requestVersion = ++heroRequestVersion
  if (import.meta.server || !ready) {
    heroBackgroundUrl.value = null
    heroBackgroundLoading.value = true
    return
  }
  heroBackgroundLoading.value = true
  try {
    const source = assetId
      ? (await editor.getAssetPublicUrl(assetId)).url
      : legacySource || heroFallbackUrl
    await preloadImage(source)
    if (requestVersion === heroRequestVersion) heroBackgroundUrl.value = source
  }
  catch {
    if (requestVersion === heroRequestVersion) heroBackgroundUrl.value = heroFallbackUrl
  }
  finally {
    if (requestVersion === heroRequestVersion) heroBackgroundLoading.value = false
  }
}, { immediate: true })

const heroBackgroundStyle = computed(() => ({
  '--editor-background-image': heroBackgroundUrl.value
    ? `url("${heroBackgroundUrl.value.replaceAll('"', '%22')}")`
    : 'none',
}))

const publishLanding = async () => {
  publishNotice.value = null
  inlineEditor.value?.stagePendingChanges()
  stageRolePointChanges()

  if (!editor.hasDraftChanges.value && editor.pendingChanges.value === 0) {
    publishNotice.value = 'Нет изменений для публикации.'
    return
  }

  try {
    const result = await editor.publish()
    inlineEditor.value?.markPendingChangesSaved()
    publishNotice.value = result.changedCount > 0
      ? `Опубликовано изменений: ${result.changedCount}.`
      : 'Изменения успешно опубликованы.'
  }
  catch {
    // The editor toolbar renders the normalized API error.
  }
}

const liveParticipantsLabel = computed(() => {
  if (sessionsPending.value) return 'Считаем участников…'
  if (!broadcasts.value.length) return 'Активных трансляций сейчас нет'
  const total = broadcasts.value.reduce((sum, item) => sum + item.viewers, 0)
  return `Сейчас молятся: ${new Intl.NumberFormat('ru-RU').format(total)} человек`
})

const steps = [
  { number: '01', icon: '/icons/book-open.svg', title: 'Выберите молитву', text: 'Найдите нужный текст в нашей библиотеке или выберите активное богослужение в расписании монастырей и храмов.' },
  { number: '02', icon: '/icons/headphones.svg', title: 'Присоединяйтесь к эфиру', text: 'Слушайте чистое чтение священнослужителей, видя текст молитвы на экране синхронно с голосом чтеца.' },
  { number: '03', icon: '/icons/heart.svg', title: 'Молитесь соборно', text: 'Объединяйте свои намерения с сотнями верующих. Где двое или трое собраны во имя Моё, там Я посреди них.' },
]

const roleBlueprints = [
  { icon: '/icons/user.svg', title: 'Мирянин', text: 'Молится вместе с Церковью, участвует в сообществах и поддерживает храмы.', points: ['Присоединение к молитвенным трансляциям', 'Чтение интерактивных молитвенных текстов', 'Участие в духовных общинах и обсуждениях', 'Записки о здравии и упокоении'] },
  { icon: '/icons/shield.svg', title: 'Священник', text: 'Ведёт трансляции, наставляет общины и совершает молитвенное поминовение.', points: ['Организация и ведение трансляций', 'Создание и модерирование общин', 'Пастырские наставления и ответы', 'Поминовение поданных записок'] },
  { icon: '/icons/globe.svg', title: 'Храм', text: 'Публикует расписание и новости, проводит трансляции и собирает помощь на нужды прихода.', points: ['Управление официальным календарём', 'Стриминг праздничных богослужений', 'Сбор пожертвований на нужды', 'Официальные приходские новости'] },
]

const defaultRoles = roleBlueprints.map((role, roleIndex) => ({
  ...role,
  points: role.points.map((text, pointIndex) => ({ id: `${roleIndex}-${pointIndex}`, text })),
}))

const roles = ref(defaultRoles.map(role => ({
  ...role,
  points: role.points.map(point => ({ ...point })),
})))

const persistRolePoints = async () => {
  const points = roles.value.map(role => role.points.map(point => ({ ...point })))
  editor.setRolePoints(points)
  try {
    await editor.save()
  }
  catch {
    // The shared editor state already exposes the API error in the toolbar.
  }
}

const addRolePoint = (roleIndex: number) => {
  const role = roles.value[roleIndex]
  if (!role) return
  const point = { id: `extra-${Date.now()}-${role.points.length}`, text: 'Новый пункт' }
  role.points.push(point)
  editor.markChanged(`role-point:${roleIndex}:${point.id}`)
}

const saveRolePointStructure = async (event: Event) => {
  const element = event.target as HTMLElement
  const roleIndex = Number(element.dataset.roleIndex)
  const pointId = element.dataset.rolePointId
  const role = roles.value[roleIndex]
  const point = role?.points.find(item => item.id === pointId)
  if (point) point.text = element.textContent?.trim() || point.text
  await persistRolePoints()
}

const deleteRolePoint = async (event: Event) => {
  const element = event.target as HTMLElement
  const roleIndex = Number(element.dataset.roleIndex)
  const pointId = element.dataset.rolePointId
  const role = roles.value[roleIndex]
  if (!role || !pointId) return
  role.points = role.points.filter(point => point.id !== pointId)
  await persistRolePoints()
}

const stageRolePointChanges = () => {
  if (import.meta.server) return 0

  const renderedPoints = new Map<string, string>()
  document.querySelectorAll<HTMLElement>('[data-editor-deletable="role-point"]').forEach((element) => {
    const roleIndex = element.dataset.roleIndex
    const pointId = element.dataset.rolePointId
    if (roleIndex === undefined || !pointId) return
    renderedPoints.set(`${roleIndex}:${pointId}`, element.textContent?.trim() || '')
  })

  roles.value.forEach((role, roleIndex) => {
    role.points.forEach((point) => {
      const rendered = renderedPoints.get(`${roleIndex}:${point.id}`)
      if (rendered !== undefined) point.text = rendered
    })
  })

  const next = roles.value.map(role => role.points.map(point => ({ ...point })))
  const saved = editor.rolePoints.value
  const savedByKey = new Map<string, string>()
  saved.forEach((points, roleIndex) => points.forEach(point => savedByKey.set(`${roleIndex}:${point.id}`, point.text)))
  const nextByKey = new Map<string, string>()
  next.forEach((points, roleIndex) => points.forEach(point => nextByKey.set(`${roleIndex}:${point.id}`, point.text)))

  const changedKeys = new Set<string>()
  savedByKey.forEach((value, key) => {
    if (nextByKey.get(key) !== value) changedKeys.add(key)
  })
  nextByKey.forEach((value, key) => {
    if (savedByKey.get(key) !== value) changedKeys.add(key)
  })

  if (changedKeys.size) {
    editor.setRolePoints(next)
    changedKeys.forEach(key => editor.markChanged(`role-point:${key}`))
  }
  return changedKeys.size
}

watch(editor.rolePoints, (savedPoints) => {
  if (!savedPoints.length) return
  roles.value.forEach((role, index) => {
    if (Array.isArray(savedPoints[index])) {
      role.points = savedPoints[index]!.map((point, pointIndex) => ({
        ...point,
        text: point.text.trim() || defaultRoles[index]?.points[pointIndex]?.text || 'Пункт роли',
      }))
    }
  })
}, { deep: true, immediate: true })

watch(editor.pendingChanges, (count) => {
  if (count > 0) publishNotice.value = null
})

watch(editor.enabled, () => {
  if (clientMounted.value) void editor.bootstrap(true)
})

onMounted(() => {
  clientMounted.value = true
  void editor.bootstrap(true)
})

const platformFacts = [
  ['Вместе', 'Соборная молитва'],
  ['Бесплатно', 'Все основные возможности'],
  ['Онлайн', 'Сообщества и эфиры'],
  ['Всегда', 'Доступ к молитвослову'],
]
</script>

<template>
  <div
    id="top"
    class="landing"
    :class="{
      'landing--editing': editingEnabled,
      'landing--content-loading': !editor.ready.value,
    }"
  >
    <a class="skip-link" href="#main">Перейти к содержанию</a>
    <SiteHeader />

    <div v-if="editingEnabled" class="editor-toolbar" role="status" data-editor-ui="true">
      <span><i /> {{ editor.publishing.value ? 'Сохраняем и публикуем…' : 'Редактирование включено' }}</span>
      <p v-if="editor.error.value" class="editor-toolbar__error">{{ editor.error.value }}</p>
      <p v-else-if="publishNotice" class="editor-toolbar__success">{{ publishNotice }}</p>
      <p v-else-if="editor.pendingChanges.value">Не сохранено изменений: {{ editor.pendingChanges.value }}</p>
      <p v-else-if="editor.hasDraftChanges.value">Найдена прежняя неопубликованная версия</p>
      <p v-else>Опубликована ревизия {{ editor.revision.value?.revisionNumber }}</p>
      <p v-if="editor.savedAt.value">Опубликовано {{ editor.savedAt.value }}</p>
      <button v-if="editor.canEdit.value" type="button" :disabled="editor.saving.value || editor.publishing.value" @click="publishLanding">Сохранить и опубликовать</button>
      <a href="/landing">Выключить</a>
    </div>

    <main id="main">
      <section
        class="hero"
        :class="{ 'hero--loading': heroBackgroundLoading }"
        aria-labelledby="hero-title"
        data-editor-background="/images/hero.png"
        data-editor-image-label="Главный фон"
        :data-editor-current="heroBackgroundUrl || ''"
        :style="heroBackgroundStyle"
      >
        <span v-if="heroBackgroundLoading" class="hero__background-loader" aria-hidden="true" data-editor-dynamic="loading" />
        <div class="hero__inner">
          <p class="live-pill" data-editor-dynamic="live-count"><span />{{ liveParticipantsLabel }}</p>
          <div class="hero__copy">
            <h1 id="hero-title" data-editor-dynamic="brand">Молитва Воина</h1>
            <p class="hero__subtitle">Цифровое пространство для соборной молитвы</p>
            <p class="hero__description">Перенесите дух общей храмовой молитвы в современный цифровой мир. Присоединяйтесь к прямым трансляциям богослужений, молитесь вместе со священнослужителями и единоверцами в реальном времени.</p>
          </div>
          <div class="hero__actions">
            <BaseButton variant="primary" href="#broadcasts">Присоединиться к молитве</BaseButton>
            <BaseButton href="#about">Узнать больше</BaseButton>
          </div>
        </div>
      </section>

      <SectionDivider label="Врата Собора" />

      <section id="broadcasts" class="section">
        <SectionHeader eyebrow="молитва в реальном времени" title="Прямые трансляции соборных молитв" action="Все трансляции" href="/broadcasts" />
        <LandingSectionSkeleton v-if="sessionsPending" variant="cards" :count="3" label="Загружаем активные трансляции…" />
        <div v-else-if="broadcasts.length" class="card-grid card-grid--scroll">
          <BroadcastCard v-for="broadcast in broadcasts" :key="broadcast.id" :broadcast="broadcast" />
        </div>
        <div v-else class="landing-section-state" :class="{ 'landing-section-state--error': sessionsError }">
          <img src="/icons/headphones.svg" alt="" width="30" height="30">
          <h3>{{ sessionsError ? 'Не удалось загрузить трансляции' : 'Активных трансляций сейчас нет' }}</h3>
          <p>{{ sessionsError ? 'Проверьте соединение с сервером и повторите запрос.' : 'Как только начнётся соборная молитва, она появится здесь.' }}</p>
          <button v-if="sessionsError" type="button" @click="() => refreshSessions()">Повторить</button>
        </div>
      </section>

      <SectionDivider label="Свидетельства веры" />

      <section id="miracles" class="section section--compact">
        <SectionHeader eyebrow="с Божией помощью" title="Последние подтверждённые чудеса" action="Все чудеса" href="/miracles" />
        <LandingSectionSkeleton v-if="miraclesPending" variant="cards" :count="3" label="Загружаем свидетельства о чудесах…" />
        <div v-else-if="miracles.length" class="card-grid card-grid--scroll">
          <article v-for="miracle in miracles" :key="miracle.id" class="landing-miracle-card" data-editor-dynamic="miracle">
            <header>
              <span aria-hidden="true">✧</span>
              <time :datetime="miracle.publishedAt">{{ miracle.publishedLabel }}</time>
            </header>
            <div class="landing-miracle-card__body">
              <h3>{{ miracle.title }}</h3>
              <p>{{ miracle.body }}</p>
            </div>
            <footer>
              <strong>{{ miracle.author }}</strong>
              <span>{{ miracle.authorLabel }}</span>
            </footer>
          </article>
        </div>
        <div v-else class="landing-section-state" :class="{ 'landing-section-state--error': miraclesError }">
          <span class="landing-section-state__symbol" aria-hidden="true">✧</span>
          <h3>{{ miraclesError ? 'Не удалось загрузить свидетельства' : 'Первое свидетельство ещё впереди' }}</h3>
          <p>{{ miraclesError ? 'Проверьте соединение с сервером и повторите запрос.' : 'После подтверждения модератором истории о помощи Божией появятся здесь.' }}</p>
          <button v-if="miraclesError" type="button" @click="() => refreshMiracles()">Повторить</button>
        </div>
      </section>

      <SectionDivider label="Духовный путь" />

      <section id="about" class="section section--compact">
        <SectionHeader eyebrow="духовный путь платформы" title="Как устроен процесс соборной молитвы" centered />
        <div class="card-grid card-grid--steps">
          <article v-for="step in steps" :key="step.number" class="step-card">
            <header><span><img :src="step.icon" alt="" width="20" height="20"></span><b>{{ step.number }}</b></header>
            <h3>{{ step.title }}</h3>
            <p>{{ step.text }}</p>
          </article>
        </div>
      </section>

      <SectionDivider label="Расписание молитв" />

      <section id="schedule" class="section">
        <SectionHeader eyebrow="календарь собора" title="Предстоящие общие молитвы" action="Всё расписание" href="/schedule" />
        <LandingSectionSkeleton v-if="sessionsPending" variant="schedule" :count="3" label="Загружаем расписание…" />
        <div v-else-if="schedule.length" class="schedule-list">
          <article v-for="item in schedule" :key="item.id" class="schedule-row" data-editor-dynamic="schedule">
            <div class="schedule-row__time"><strong>{{ item.time }}</strong><span>{{ item.date }}</span></div>
            <div class="schedule-row__title"><h3>{{ item.title }}</h3><p v-if="item.church"><img src="/icons/church-cross.svg" alt="" width="12" height="12">{{ item.church }}</p></div>
            <p class="schedule-row__people"><img src="/icons/chart.svg" alt="" width="16" height="16">{{ item.participants === '—' ? 'Количество не указано' : `${item.participants} будут молиться` }}</p>
            <BaseButton variant="primary" :href="item.href">Буду молиться</BaseButton>
          </article>
        </div>
        <div v-else class="landing-section-state" :class="{ 'landing-section-state--error': sessionsError }">
          <h3>{{ sessionsError ? 'Расписание временно недоступно' : 'Запланированных молитв пока нет' }}</h3>
          <p>{{ sessionsError ? 'Проверьте соединение с сервером и повторите запрос.' : 'Новые молитвы появятся здесь после публикации.' }}</p>
          <button v-if="sessionsError" type="button" @click="() => refreshSessions()">Повторить</button>
        </div>
      </section>

      <SectionDivider label="Круг общения" />

      <section id="communities" class="section section--compact">
        <SectionHeader eyebrow="братское общение" title="Приходские и духовные сообщества" action="Все сообщества" href="/communities" />
        <LandingSectionSkeleton v-if="communitiesPending" variant="cards" :count="3" label="Загружаем сообщества…" />
        <div v-else-if="communities.length" class="card-grid card-grid--scroll">
          <article v-for="community in communities" :key="community.id" class="community-card" data-editor-dynamic="community">
            <div class="community-card__icon"><img src="/icons/logo-cross.svg" alt="" width="18" height="24"></div>
            <h3>{{ community.title }}</h3>
            <p v-if="community.description">{{ community.description }}</p>
            <footer><span><img src="/icons/users.svg" alt="" width="16" height="16">{{ community.members }} участников</span><span><img src="/icons/message.svg" alt="" width="16" height="16">{{ community.posts }} записей</span></footer>
          </article>
        </div>
        <div v-else class="landing-section-state" :class="{ 'landing-section-state--error': communitiesError }">
          <img src="/icons/users.svg" alt="" width="30" height="30">
          <h3>{{ communitiesError ? 'Не удалось загрузить сообщества' : 'Сообществ пока нет' }}</h3>
          <p>{{ communitiesError ? 'Проверьте соединение с сервером и повторите запрос.' : 'Первое опубликованное сообщество появится здесь автоматически.' }}</p>
          <button v-if="communitiesError" type="button" @click="() => refreshCommunities()">Повторить</button>
        </div>
      </section>

      <SectionDivider label="Святые книги" />

      <section id="library" class="section">
        <SectionHeader eyebrow="слово божие и святые тексты" title="Библиотека богослужебных текстов" action="Вся библиотека" href="/library" />
        <LandingSectionSkeleton v-if="booksPending" variant="books" :count="4" label="Загружаем библиотеку…" />
        <div v-else-if="books.length" class="library-grid">
          <NuxtLink v-for="(book, bookIndex) in books" :key="book.id" :to="book.href" class="book-card" data-editor-dynamic="book">
            <LandingMedia
              :src="book.image"
              :fallback="`/images/book-${(bookIndex % 4) + 1}.png`"
              :alt="book.title"
              :width="296"
              :height="380"
            />
            <div><p>{{ book.category }}</p><h3>{{ book.title }}</h3></div>
          </NuxtLink>
        </div>
        <div v-else class="landing-section-state" :class="{ 'landing-section-state--error': booksError }">
          <img src="/icons/book-open.svg" alt="" width="30" height="30">
          <h3>{{ booksError ? 'Библиотека временно недоступна' : 'Книги пока не опубликованы' }}</h3>
          <p>{{ booksError ? 'Проверьте соединение с сервером и повторите запрос.' : 'Опубликованные материалы появятся здесь автоматически.' }}</p>
          <button v-if="booksError" type="button" @click="() => refreshBooks()">Повторить</button>
        </div>
      </section>

      <SectionDivider label="Много званий — одна вера" />

      <section
        class="section section--compact roles-section"
        @inline-editor-text-saved="saveRolePointStructure"
        @inline-editor-text-deleted="deleteRolePoint"
      >
        <SectionHeader eyebrow="участники соборности" title="Для каждого на платформе своя роль" centered />
        <div class="card-grid card-grid--scroll">
          <article v-for="(role, roleIndex) in roles" :key="role.title" class="role-card">
            <header><span><img :src="role.icon" alt="" width="24" height="24"></span><h3>{{ role.title }}</h3></header>
            <p>{{ role.text }}</p>
            <ul>
              <li
                v-for="point in role.points"
                :key="point.id"
                :data-editor-key="`role-point-${roleIndex}-${point.id}`"
                data-editor-deletable="role-point"
                :data-editor-new="point.id.startsWith('extra-') ? 'true' : undefined"
                :data-role-index="roleIndex"
                :data-role-point-id="point.id"
              ><img src="/icons/bullet-cross.svg" alt="" width="10" height="10">{{ point.text }}</li>
            </ul>
            <button
              v-if="editingEnabled"
              class="role-card__add-point"
              type="button"
              data-editor-ui="true"
              :aria-label="`Добавить пункт для роли ${role.title}`"
              title="Добавить пункт"
              @click="addRolePoint(roleIndex)"
            />
          </article>
        </div>
      </section>

      <section class="statistics" aria-label="Возможности платформы" data-editor-dynamic="statistics">
        <div v-for="fact in platformFacts" :key="fact[1]" class="stat-item"><strong>{{ fact[0] }}</strong><span>{{ fact[1] }}</span></div>
      </section>

    </main>

    <SiteFooter />
    <LandingInlineEditor
      v-if="clientMounted && editor.ready.value"
      ref="inlineEditor"
      root-id="top"
      :editable="editingEnabled"
    />
  </div>
</template>

<script setup lang="ts">
import { defaultIcon, projectName, quoteIcon, readSlides } from '~/shared/landing/brand'
import { dioceseOptions } from '~/shared/user-options'
import LandingInlineEditor from '~/components/landing/LandingInlineEditor.vue'
import { ApiError } from '~/shared/api/types'
import { diocesesRequest, oauthProvidersRequest, type OAuthProvider } from '~/shared/api/auth'
import { getPublicContactChannels } from '~/shared/api/cms'
import { getLandingMiracles, getLandingSessions, getLegalDocument } from '~/shared/api/landing'

type ModalName = 'login' | 'recover' | 'register' | 'privacy' | 'terms' | 'generic' | null
type AccountKind = 'LAYPERSON' | 'CLERGY' | 'CHURCH'
interface CmsLink { id: string, label: string, href: string }
interface CmsFeature { id: string, title: string, body: string, icon?: string, iconAssetId?: string | null, href?: string | null }
interface CmsContact { id: string, channelType: string, label: string, value: string, note: string }

const auth = useAuth()
const landingEditor = useLandingEditor()
await landingEditor.bootstrap()
const route = useRoute()
const clientMounted = ref(false)
const inlineEditor = ref<InstanceType<typeof LandingInlineEditor> | null>(null)
const editorToolbarCollapsed = ref(false)
const tileMutationPending = ref(false)
const activeModal = ref<ModalName>(null)
const previousAuthModal = ref<'login' | 'recover' | 'register' | null>(null)
const menuOpen = ref(false)
const scrolled = ref(false)
const submitting = ref(false)
const genericTitle = ref('')
const genericText = ref('')
const loginEmail = ref('')
const loginPassword = ref('')
const recoverEmail = ref('')
const recoverAccepted = ref(false)
const accountKind = ref<AccountKind>('LAYPERSON')
const displayName = ref('')
const email = ref('')
const password = ref('')
const passwordConfirmation = ref('')
const phone = ref('')
const address = ref('')
const dioceseId = ref('')
const churchName = ref('')
const churchAddress = ref('')
const supervisorName = ref('')
const supervisorPhone = ref('')
const registrationAccepted = ref(false)
let revealObserver: IntersectionObserver | null = null
let modalReturnFocus: HTMLElement | null = null

const safeRedirect = computed(() => {
  const value = route.query.redirect
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
    ? value
    : '/'
})

const oauthProviders = await useAsyncData('legacy-landing-oauth-providers', oauthProvidersRequest, { default: () => [] })
const dioceses = await useAsyncData('legacy-landing-dioceses', diocesesRequest, { default: () => [] })
const dioceseChoices = computed(() => dioceseOptions(dioceses.data.value))
const legalDocuments = await useAsyncData('legacy-landing-legal-documents', async () => {
  const [terms, privacy] = await Promise.all([getLegalDocument('terms'), getLegalDocument('privacy')])
  return { terms, privacy }
})
const contacts = await useAsyncData('legacy-landing-contact-channels', getPublicContactChannels, { default: () => [] })
const landingSessions = await useAsyncData('legacy-landing-prayer-sessions', getLandingSessions, { default: () => [] })
const landingMiracles = await useAsyncData('legacy-landing-miracles', getLandingMiracles, { default: () => [] })

const upcomingSessions = computed(() => landingSessions.data.value
  .filter(session => session.status === 'scheduled')
  .sort((left, right) => new Date(left.plannedAt || 0).getTime() - new Date(right.plannedAt || 0).getTime())
  .slice(0, 3))
const featuredMiracles = computed(() => landingMiracles.data.value.slice(0, 3))
const landingDate = (value?: string | null) => value
  ? new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
    }).format(new Date(value))
  : 'Время уточняется'

const cmsContent = computed(() => {
  const document = landingEditor.document.value
  return document.schemaVersion === 2 ? document.content || {} : {}
})
const cmsText = (section: string, field: string, fallback: string) => {
  const value = cmsContent.value[section]?.[field]
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}
const cmsBoolean = (section: string, field: string, fallback: boolean) => {
  const value = cmsContent.value[section]?.[field]
  return typeof value === 'boolean' ? value : fallback
}
const isCmsLink = (value: unknown): value is CmsLink => Boolean(
  value
  && typeof value === 'object'
  && typeof (value as CmsLink).id === 'string'
  && typeof (value as CmsLink).label === 'string'
  && typeof (value as CmsLink).href === 'string',
)
const isCmsFeature = (value: unknown): value is CmsFeature => Boolean(
  value
  && typeof value === 'object'
  && typeof (value as CmsFeature).id === 'string'
  && typeof (value as CmsFeature).title === 'string'
  && typeof (value as CmsFeature).body === 'string',
)
const isCmsContact = (value: unknown): value is CmsContact => Boolean(
  value
  && typeof value === 'object'
  && typeof (value as CmsContact).id === 'string'
  && typeof (value as CmsContact).channelType === 'string'
  && typeof (value as CmsContact).label === 'string'
  && typeof (value as CmsContact).value === 'string'
  && typeof (value as CmsContact).note === 'string',
)
const cmsLinks = (section: string, field: string) => {
  const value = cmsContent.value[section]?.[field]
  return Array.isArray(value) ? value.filter(isCmsLink) : []
}
const cmsFeatures = (section: string) => {
  const value = cmsContent.value[section]?.items
  return Array.isArray(value) ? value.filter(isCmsFeature) : []
}
const cmsContacts = () => {
  const value = cmsContent.value.contacts?.items
  return Array.isArray(value) ? value.filter(isCmsContact) : []
}
const defaultHeaderNavigation: CmsLink[] = [
  { id: 'about', label: 'О проекте', href: '#about' },
  { id: 'how', label: 'Как это работает', href: '#how' },
  { id: 'broadcasts', label: 'Молитвы', href: '#broadcasts' },
  { id: 'miracles', label: 'Чудеса', href: '#miracles' },
  { id: 'community', label: 'Сообщество', href: '#community' },
  { id: 'spiritual', label: 'Духовная основа', href: '#spiritual' },
  { id: 'contacts', label: 'Контакты', href: '#contacts' },
]
const defaultHeroActions: CmsLink[] = [
  { id: 'start', label: 'Начать молитву', href: '#login' },
  { id: 'about', label: 'Узнать больше', href: '#about' },
]
const defaultFeatures: CmsFeature[] = [
  { id: 'create', icon: '🔔', title: 'Создавайте молитвы', body: 'Запускайте онлайн-молитвы в прямом эфире или планируйте их на определённое время. Аудиоконференция и чат — всё в одном месте.' },
  { id: 'invite', icon: '👥', title: 'Приглашайте участников', body: 'Приглашайте к участию родных, друзей или всех желающих. Молитвы могут быть открытыми для всех или частными — для узкого круга.' },
  { id: 'text', icon: '📖', title: 'Выбирайте текст молитвы', body: 'Подбирайте текст молитвы в соответствии с церковной традицией — в полном согласии с православным календарём и уставом.' },
  { id: 'intention', icon: '🕯️', title: 'Указывайте намерение', body: 'Определяйте цель молитвы — о здравии, упокоении, помощи в жизненных обстоятельствах или благодарение.' },
  { id: 'join', icon: '📅', title: 'Присоединяйтесь', body: 'Находите уже запланированные молитвы и участвуйте в них. Будьте вместе в вере, даже находясь далеко друг от друга.' },
  { id: 'clergy', icon: '⛪', title: 'Благословение священнослужителей', body: 'Зарегистрированные священнослужители доступны на платформе. При желании вы можете обратиться к ним за благословением и духовным советом.' },
]
const defaultCommunityItems: CmsFeature[] = [
  { id: 'groups', icon: '🌿', title: 'Сообщества по интересам', body: 'Создавайте и присоединяйтесь к группам по духовным темам, объединяйте единомышленников для совместного делания.' },
  { id: 'stories', icon: '✍️', title: 'Размышления и свидетельства', body: 'Делитесь духовными размышлениями, свидетельствами и просьбами о молитве с другими участниками проекта.' },
  { id: 'messages', icon: '💬', title: 'Личные беседы', body: 'Общайтесь в личных беседах, поддерживайте друг друга в вере и укрепляйте братские связи.' },
]
const defaultCtaActions: CmsLink[] = [
  { id: 'register', label: 'Зарегистрироваться', href: '#register' },
  { id: 'create', label: 'Создать молитву', href: '#login' },
]
const headerNavigation = computed(() => cmsLinks('header', 'navigation').length ? cmsLinks('header', 'navigation') : defaultHeaderNavigation)
const heroActions = computed(() => cmsLinks('hero', 'actions').length ? cmsLinks('hero', 'actions') : defaultHeroActions)
const featureItems = computed(() => cmsFeatures('features').length ? cmsFeatures('features') : defaultFeatures)
const communityItems = computed(() => cmsFeatures('community').length ? cmsFeatures('community') : defaultCommunityItems)
const spiritualItems = computed(() => cmsFeatures('spiritual'))
const communityActions = computed(() => cmsLinks('community', 'actions'))
const ctaActions = computed(() => cmsLinks('cta', 'actions').length ? cmsLinks('cta', 'actions') : defaultCtaActions)
const footerNavigation = computed(() => cmsLinks('footer', 'navigation'))
const slides = computed(() => readSlides(cmsContent.value.hero))
const activeQuoteIndex = ref(0)
const activeIcon = computed(() => quoteIcon(slides.value, activeQuoteIndex.value))
const editingReady = computed(() => landingEditor.enabled.value && !landingEditor.loading.value && !!landingEditor.revision.value)
const cmsAssetIds = computed(() => {
  const ids = new Set<string>()
  const add = (value: unknown) => { if (typeof value === 'string' && /^\d+$/.test(value)) ids.add(value) }
  add(cmsContent.value.header?.logoAssetId)
  add(cmsContent.value.hero?.backgroundAssetId)
  add(slides.value.iconAssetId)
  if (!slides.value.sharedIcon) slides.value.quotes.forEach(quote => add(quote.iconAssetId))
  add(cmsContent.value.about?.imageAssetId)
  add(cmsContent.value.community?.imageAssetId)
  add(cmsContent.value.cta?.backgroundAssetId)
  ;['features', 'community', 'spiritual'].forEach(section => cmsFeatures(section).forEach(item => add(item.iconAssetId)))
  return [...ids].sort()
})
const cmsAssetKey = computed(() => cmsAssetIds.value.join(','))
const cmsAssets = await useAsyncData('legacy-landing-cms-assets', async () => Object.fromEntries(
  await Promise.all(cmsAssetIds.value.map(async id => [
    id,
    await landingEditor.getAssetPublicUrl(id).then(asset => asset.url).catch(() => ''),
  ])),
), { default: () => ({} as Record<string, string>), watch: [cmsAssetKey] })
const assetUrl = (value: unknown) => typeof value === 'string' ? cmsAssets.data.value[value] || '' : ''
const sectionAssetUrl = (section: string, field: string) => assetUrl(cmsContent.value[section]?.[field])
const assetBackgroundStyle = (section: string, field: string) => {
  const url = sectionAssetUrl(section, field)
  return url ? { '--editor-background-image': `url("${url.replaceAll('"', '%22')}")` } : {}
}
const fallbackFeatureIcons = ['🔔', '👥', '📖', '🕯️', '📅', '⛪']
const fallbackCommunityIcons = ['🌿', '✍️', '💬']
const safeSetting = (field: string, fallback: string) => {
  const document = landingEditor.document.value
  const value = document.schemaVersion === 2 ? document.settings[field] : null
  return typeof value === 'string' && /^[a-z0-9-]{1,40}$/i.test(value) ? value : fallback
}
const handleCmsAction = (event: MouseEvent, href: string) => {
  if (auth.authenticated.value && ['#login', '/login', '#register', '/register'].includes(href)) {
    event.preventDefault()
    closeMenu()
    void backToCabinet()
    return
  }
  if (href === '#login' || href === '/login') {
    event.preventDefault()
    openModal('login')
  }
  else if (href === '#register' || href === '/register') {
    event.preventDefault()
    openModal('register')
  }
  closeMenu()
}
const uploadingIcon = ref(false)
const busy = computed(() => uploadingIcon.value || landingEditor.saving.value || landingEditor.publishing.value || landingEditor.loading.value)
const editorStatus = computed(() => {
  if (uploadingIcon.value) return 'Загружаем икону…'
  if (landingEditor.loading.value) return 'Загружаем редактор…'
  if (landingEditor.publishing.value) return 'Публикуем…'
  if (landingEditor.saving.value) return 'Сохраняем…'
  if (landingEditor.pendingChanges.value) return 'Есть несохранённые изменения'
  if (landingEditor.hasDraftChanges.value) return 'Черновик сохранён'
  return landingEditor.savedAt.value ? 'Опубликовано' : 'Редактирование лендинга'
})
async function saveLanding(publish = false) {
  if (busy.value || !editingReady.value) return false
  inlineEditor.value?.stagePendingChanges()
  try {
    if (publish && landingEditor.hasDraftChanges.value) await landingEditor.publish()
    else if (landingEditor.pendingChanges.value) await landingEditor.save()
    inlineEditor.value?.markPendingChangesSaved()
    return true
  }
  catch {
    editorToolbarCollapsed.value = false
    return false
  }
}
async function backToCabinet() {
  if (busy.value) return
  if (editingReady.value && !await saveLanding()) return
  await navigateTo('/')
}
function confirmLeave() {
  if (!landingEditor.enabled.value) return true
  if (busy.value) return false
  inlineEditor.value?.stagePendingChanges()
  return !landingEditor.pendingChanges.value || window.confirm('Выйти из редактора без сохранения изменений?')
}
onBeforeRouteLeave(confirmLeave)
onBeforeRouteUpdate(to => to.query.edit === '1' || confirmLeave())
function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!landingEditor.enabled.value) return
  inlineEditor.value?.stagePendingChanges()
  if (!busy.value && !landingEditor.pendingChanges.value) return
  event.preventDefault()
  event.returnValue = true
}
const contactHref = (type: string, value: string) => type === 'EMAIL'
  ? `mailto:${value}`
  : type === 'PHONE' ? `tel:${value.replace(/[^+\d]/g, '')}`
    : type === 'WHATSAPP' ? `https://wa.me/${value.replace(/\D/g, '')}`
      : type === 'TELEGRAM' ? `https://t.me/${value.replace(/^@/, '')}` : '#'
const fallbackContacts = [
  { id: 'legacy-phone', channelType: 'PHONE' as const, label: 'Телефон', value: '+7 (000) 000-00-00', isPrimary: true, sortOrder: 10 },
  { id: 'legacy-email', channelType: 'EMAIL' as const, label: 'Электронная почта', value: 'info@molitvavoina.ru', isPrimary: true, sortOrder: 20 },
]
const publishedContacts = computed(() => contacts.data.value.length ? contacts.data.value : fallbackContacts)
const contactNote = (type: string, primary: boolean) => type === 'PHONE'
  ? 'Пн–Пт, 9:00–18:00 (МСК)'
  : type === 'EMAIL' ? 'Обязательно ответим всем' : primary ? 'Основной канал связи' : ''
const landingContacts = computed<CmsContact[]>(() => {
  const configured = cmsContacts()
  if (configured.length) return configured
  return publishedContacts.value.map((channel, index) => ({
    id: `public-${index + 1}`,
    channelType: channel.channelType,
    label: channel.label || channel.channelType,
    value: channel.value,
    note: contactNote(channel.channelType, channel.isPrimary),
  }))
})

const newTileId = (section: 'features' | 'community') => `${section === 'features' ? 'feature' : 'community'}-${Date.now().toString(36)}`
const addTile = async (section: 'features' | 'community') => {
  if (tileMutationPending.value) return
  tileMutationPending.value = true
  try {
    const source = section === 'features' ? featureItems.value : communityItems.value
    landingEditor.setContentItems(section, [
      ...source.map(item => ({ ...item })),
      {
        id: newTileId(section),
        icon: '☦',
        title: 'Новая плитка',
        body: 'Введите описание новой плитки',
      },
    ])
    await landingEditor.save()
  }
  catch {
    // useLandingEditor exposes the localized save error in the editor toolbar.
  }
  finally {
    tileMutationPending.value = false
  }
}
const removeTile = async (section: 'features' | 'community', itemId: string) => {
  if (tileMutationPending.value) return
  tileMutationPending.value = true
  try {
    const source = section === 'features' ? featureItems.value : communityItems.value
    landingEditor.setContentItems(section, source.filter(item => item.id !== itemId).map(item => ({ ...item })))
    await landingEditor.save()
  }
  catch {
    // useLandingEditor exposes the localized save error in the editor toolbar.
  }
  finally {
    tileMutationPending.value = false
  }
}

const enabledOAuthProviders = computed(() => oauthProviders.data.value.filter(provider => provider.enabled))
const currentLegalDocument = computed(() => activeModal.value === 'privacy'
  ? legalDocuments.data.value?.privacy
  : legalDocuments.data.value?.terms)
const normalizeError = (error: unknown) => error instanceof ApiError
  ? error.message
  : error instanceof Error ? error.message : 'Не удалось выполнить действие. Попробуйте ещё раз.'

const focusActiveModal = async () => {
  if (!import.meta.client || !activeModal.value) return
  await nextTick()
  const overlay = document.querySelector<HTMLElement>('.legacy-landing .modal-overlay.active')
  const target = overlay?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([hidden]):not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]')
  target?.focus()
}
const restoreModalFocus = async () => {
  if (!modalReturnFocus) return
  const target = modalReturnFocus
  modalReturnFocus = null
  await nextTick()
  target.focus()
}
const openModal = (modal: Exclude<ModalName, null>) => {
  if (!activeModal.value && import.meta.client && document.activeElement instanceof HTMLElement) modalReturnFocus = document.activeElement
  activeModal.value = modal
  menuOpen.value = false
}
const closeModal = async () => {
  if ((activeModal.value === 'privacy' || activeModal.value === 'terms') && previousAuthModal.value) {
    activeModal.value = previousAuthModal.value
    previousAuthModal.value = null
    return
  }
  const closingAuthFlow = ['login', 'register', 'recover'].includes(activeModal.value || '')
  const returnToSource = closingAuthFlow && safeRedirect.value !== '/'
  activeModal.value = null
  previousAuthModal.value = null
  if (returnToSource) {
    modalReturnFocus = null
    await navigateTo(safeRedirect.value, { replace: true })
    return
  }
  if (closingAuthFlow && ('login' in route.query || 'register' in route.query || 'recover' in route.query)) {
    const query = { ...route.query }
    delete query.login
    delete query.register
    delete query.recover
    delete query.redirect
    await navigateTo({ path: route.path, query }, { replace: true })
  }
  await restoreModalFocus()
}
const openLegal = (type: 'privacy' | 'terms') => {
  if (activeModal.value === 'login' || activeModal.value === 'register' || activeModal.value === 'recover') {
    previousAuthModal.value = activeModal.value
  }
  activeModal.value = type
}
const showGeneric = (title: string, text: string) => {
  genericTitle.value = title
  genericText.value = text
  activeModal.value = 'generic'
}

const submitLogin = async () => {
  if (!loginEmail.value.trim()) return showGeneric('Ошибка', 'Не указан e-mail')
  if (loginPassword.value.length < 6) return showGeneric('Ошибка', 'Пароль должен быть больше 6 символов')
  submitting.value = true
  try {
    await auth.login(loginEmail.value.trim(), loginPassword.value)
    await navigateTo(safeRedirect.value)
  }
  catch (error) { showGeneric('Ошибка', normalizeError(error)) }
  finally { submitting.value = false }
}

const submitRecover = async () => {
  if (!recoverEmail.value.trim()) return showGeneric('Ошибка восстановления', 'Не указан e-mail')
  if (!recoverAccepted.value) return showGeneric('Ошибка восстановления', 'Не принято соглашение')
  submitting.value = true
  try {
    await auth.forgotPassword(recoverEmail.value.trim())
    recoverEmail.value = ''
    recoverAccepted.value = false
    showGeneric('Восстановление доступа', '<p>На указанный Вами e-mail было отправлено письмо с новыми реквизитами к аккаунту.</p><p>Если письма нет во ВХОДЯЩИХ проверьте пожалуйста папку СПАМ.</p>')
  }
  catch (error) { showGeneric('Ошибка восстановления', normalizeError(error)) }
  finally { submitting.value = false }
}

const registrationErrors = () => {
  const errors: string[] = []
  if (accountKind.value !== 'CHURCH' && displayName.value.trim().length < 2) errors.push('не указано имя')
  if (!email.value.trim()) errors.push('не указан e-mail')
  if (password.value.length < 6) errors.push('пароль должен быть больше 6 символов')
  if (!passwordConfirmation.value) errors.push('не введен пароль повторно')
  if (password.value !== passwordConfirmation.value) errors.push('пароли не совпадают')
  if (accountKind.value !== 'LAYPERSON') {
    if (!dioceseId.value) errors.push('не выбрана епархия')
    if (churchName.value.trim().length < 2) errors.push('не указано название храма')
    if (churchAddress.value.trim().length < 2) errors.push('не указан адрес храма')
    if (supervisorName.value.trim().length < 2) errors.push('не указано имя настоятеля')
  }
  if (accountKind.value === 'CLERGY' && supervisorPhone.value.replace(/\D/g, '').length < 11) errors.push('некорректный телефон настоятеля')
  if (!registrationAccepted.value) errors.push('не принято соглашение')
  return errors
}

const submitRegistration = async () => {
  const errors = registrationErrors()
  if (errors.length) return showGeneric('Ошибка', `<p><b>Обратите пожалуйста внимание:</b></p>${errors.map(error => `- ${error}<br>`).join('')}`)
  if (!legalDocuments.data.value) return showGeneric('Ошибка', 'Не удалось получить актуальные версии документов.')
  submitting.value = true
  try {
    const profile = accountKind.value === 'LAYPERSON'
      ? { displayName: displayName.value.trim(), phone: phone.value.trim() || null, address: address.value.trim() || null }
      : accountKind.value === 'CLERGY'
        ? { displayName: displayName.value.trim(), dioceseId: dioceseId.value, churchName: churchName.value.trim(), churchAddress: churchAddress.value.trim(), supervisorName: supervisorName.value.trim(), supervisorPhone: supervisorPhone.value.trim() }
        : { phone: phone.value.trim() || null, dioceseId: dioceseId.value, churchName: churchName.value.trim(), churchAddress: churchAddress.value.trim(), supervisorName: supervisorName.value.trim() }
    await auth.register({
      email: email.value.trim(),
      password: password.value,
      passwordConfirmation: passwordConfirmation.value,
      accountKind: accountKind.value,
      profile,
      consents: [
        { documentCode: legalDocuments.data.value.terms.code, documentVersion: legalDocuments.data.value.terms.version },
        { documentCode: legalDocuments.data.value.privacy.code, documentVersion: legalDocuments.data.value.privacy.version },
      ],
    })
    showGeneric('Регистрация завершена', '<p>На Ваш ящик электронной почты отправлена ссылка для активации аккаунта и входа в систему.</p><p>Если письма нет во ВХОДЯЩИХ проверьте пожалуйста папку СПАМ.</p>')
  }
  catch (error) { showGeneric('Ошибка регистрации', normalizeError(error)) }
  finally { submitting.value = false }
}

const startOAuth = (provider: OAuthProvider) => {
  if (!import.meta.client) return
  const callback = new URL('/oauth/callback', window.location.origin)
  callback.searchParams.set('intent', activeModal.value === 'register' ? 'register' : 'login')
  callback.searchParams.set('provider', provider)
  callback.searchParams.set(
    'redirect',
    safeRedirect.value,
  )
  const start = new URL(`/api/v1/auth/oauth/${provider}/start`, window.location.origin)
  start.searchParams.set('returnUrl', callback.toString())
  window.location.assign(start)
}
const closeMenu = () => { menuOpen.value = false }
const onScroll = () => { scrolled.value = window.scrollY > 40 }

const handleModalKeydown = (event: KeyboardEvent) => {
  if (!activeModal.value || !import.meta.client) return
  if (event.key === 'Escape') {
    event.preventDefault()
    void closeModal()
    return
  }
  if (event.key !== 'Tab') return
  const overlay = document.querySelector<HTMLElement>('.legacy-landing .modal-overlay.active')
  const focusable = [...(overlay?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([hidden]):not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])]
    .filter(element => !element.hasAttribute('hidden') && element.getClientRects().length > 0)
  if (!focusable.length) return
  const first = focusable[0]!
  const last = focusable.at(-1)!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  }
  else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

// Guest actions from the discovery cards use the landing page's existing sign-in dialog.
const authPrompt = useAuthRequired()
watch(() => authPrompt.state.value.open, (open) => {
  if (!open) return
  void authPrompt.dismiss(false)
  openModal('login')
})
watch(activeModal, (modal) => {
  if (!import.meta.client) return
  document.body.style.overflow = modal ? 'hidden' : ''
  if (modal) void focusActiveModal()
})
onMounted(() => {
  clientMounted.value = true
  void landingEditor.bootstrap()
  window.addEventListener('beforeunload', warnBeforeUnload)
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('keydown', handleModalKeydown)
  onScroll()
  revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible')
        revealObserver?.unobserve(entry.target)
      }
    })
  }, { threshold: 0.15, rootMargin: '0px 0px -30px 0px' })
  document.querySelectorAll('.legacy-landing .reveal').forEach(element => revealObserver?.observe(element))
  const messages: Record<string, [string, string]> = {
    register_success: ['Регистрация завершена', '<p>На Ваш ящик электронной почты отправлена ссылка для активации аккаунта и входа в систему.</p><p>Если письма нет во ВХОДЯЩИХ проверьте пожалуйста папку СПАМ.</p>'],
    register_error: ['Ошибка регистрации', 'Регистрация пользователя неуспешна.'],
    recover_send_mail: ['Восстановление доступа', '<p>На указанный Вами e-mail было отправлено письмо с новыми реквизитами к аккаунту.</p><p>Если письма нет во ВХОДЯЩИХ проверьте пожалуйста папку СПАМ.</p>'],
    recover_error: ['Ошибка восстановления', 'Не удалось восстановить доступ. Попробуйте ещё раз.'],
    recover_finish: ['Доступ восстановлен', '<p>На Ваш ящик электронной почты отправлены новые реквизиты для доступа к аккаунту.</p><p>Если письма нет во ВХОДЯЩИХ проверьте пожалуйста папку СПАМ.</p>'],
    wait_activation: ['Регистрация завершена', '<p>Ваш аккаунт будет активирован после проверки. Просим немного подождать.</p>'],
  }
  const match = Object.keys(messages).find(key => key in route.query)
  if (match) showGeneric(...messages[match]!)
  else if ('register' in route.query) openModal('register')
  else if ('recover' in route.query) openModal('recover')
  else if ('login' in route.query) openModal('login')
})
watch(landingEditor.enabled, () => { if (clientMounted.value) void landingEditor.bootstrap(true) })
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  landingEditor.closeEditor()
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('keydown', handleModalKeydown)
  revealObserver?.disconnect()
  document.body.style.overflow = ''
})

useHead({
  htmlAttrs: { class: 'legacy-landing-active' },
  link: [
    { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=Inter:wght@300;400;500;600&display=swap' },
  ],
})
</script>

<template>
  <div
    id="landing-cms-root"
    class="legacy-landing"
    :class="{ 'landing--editing': landingEditor.enabled.value }"
    :data-cms-theme="safeSetting('theme', 'default')"
    :data-header-variant="safeSetting('headerVariant', 'default')"
    :data-footer-variant="safeSetting('footerVariant', 'default')"
  >
    <Transition name="editor-toolbar-slide">
      <div v-if="landingEditor.enabled.value && !editorToolbarCollapsed" class="editor-toolbar" role="status" data-editor-ui="true">
        <button
          type="button"
          class="editor-toolbar__toggle"
          aria-label="Свернуть панель публикации"
          aria-expanded="true"
          @click="editorToolbarCollapsed = true"
        >›</button>
        <span>{{ editorStatus }}</span>
        <p v-if="landingEditor.error.value" role="alert" class="editor-toolbar__error">{{ landingEditor.error.value }}</p>
        <button v-if="editingReady" class="editor-secondary" type="button" :disabled="busy" @click="saveLanding()">Сохранить черновик</button>
        <button v-if="editingReady" type="button" :disabled="busy || !landingEditor.canPublish.value" @click="saveLanding(true)">Опубликовать</button>
        <button v-if="landingEditor.error.value && !editingReady" type="button" :disabled="busy" @click="landingEditor.bootstrap(true)">Повторить</button>
        <button type="button" class="editor-secondary" title="Сохранить изменения в черновик и вернуться в кабинет" :disabled="busy" @click="backToCabinet">В кабинет</button>
      </div>
    </Transition>
    <Transition name="editor-handle-slide">
      <button
        v-if="landingEditor.enabled.value && editorToolbarCollapsed"
        type="button"
        class="editor-toolbar-handle"
        data-editor-ui="true"
        aria-label="Развернуть панель публикации"
        aria-expanded="false"
        @click="editorToolbarCollapsed = false"
      >‹</button>
    </Transition>
    <nav id="navbar" class="navbar" :class="{ scrolled }">
      <a href="#hero" class="nav-logo" @click="closeMenu">
        <img
          v-if="sectionAssetUrl('header', 'logoAssetId')"
          class="nav-logo-image"
          :src="sectionAssetUrl('header', 'logoAssetId')"
          alt=""
          data-editor-key="content.header.logoAssetId"
        >
        <span v-else class="nav-logo-icon">☦</span>
        <span class="nav-logo-text" data-editor-key="content.header.brand">{{ cmsText('header', 'brand', projectName) }}</span>
      </a>
      <ul id="navLinks" class="nav-links" :class="{ active: menuOpen }">
        <li v-for="item in headerNavigation" :key="item.id"><a :href="item.href" @click="handleCmsAction($event, item.href)">{{ item.label }}</a></li>
        <li v-if="landingEditor.canManage.value && !landingEditor.enabled.value"><NuxtLink to="/landing?edit=1">Редактировать</NuxtLink></li>
        <li v-if="auth.authenticated.value"><a href="/" class="nav-cta" @click.prevent="backToCabinet">В кабинет</a></li>
        <li v-else><a href="#login" class="nav-cta" @click="handleCmsAction($event, '#login')">Присоединиться</a></li>
      </ul>
      <button id="burger" class="burger" :class="{ active: menuOpen }" type="button" aria-label="Меню" @click="menuOpen = !menuOpen"><span /><span /><span /></button>
    </nav>
    <main>
      <section id="hero" class="hero">
        <div class="hero-bg" data-editor-background data-editor-key="content.hero.backgroundAssetId" :data-editor-current="sectionAssetUrl('hero', 'backgroundAssetId')" :style="assetBackgroundStyle('hero', 'backgroundAssetId')" />
        <LandingQuoteEditor v-if="editingReady && cmsContent.hero" :hero="cmsContent.hero" :asset-url="assetUrl" @uploading="uploadingIcon = $event" />
        <p v-else-if="landingEditor.enabled.value" class="editor-loading" data-editor-ui>{{ landingEditor.error.value || 'Загружаем цитаты…' }}</p>
        <div v-else class="hero-content">
          <div class="epistle-copy">
            <EpistleCarousel :quotes="slides.quotes" data-editor-dynamic="scripture" @change="activeQuoteIndex = $event" />
            <div class="hero-buttons"><a v-for="(action, index) in heroActions" :key="action.id" :href="action.href" :class="index === 0 ? 'btn-primary' : 'btn-secondary'" @click="handleCmsAction($event, action.href)"><span>{{ action.label }}</span><svg v-if="index === 0" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg></a></div>
          </div>
          <div class="epistle-icon" data-editor-dynamic="apostle">
            <!-- Russian Orthodox icon, early 19th century, public domain.
                 https://commons.wikimedia.org/wiki/File:Apostle_Paul_-_icon.jpeg -->
            <img :src="assetUrl(activeIcon) || defaultIcon" :alt="activeIcon ? 'Икона к цитате' : 'Святой апостол Павел. Икона начала XIX века'"
              width="564" height="843" fetchpriority="high">
          </div>
        </div>
      </section>
      <div id="discovery" class="landing-discovery" data-editor-dynamic="discovery">
        <HomeSections embedded />
      </div>
      <section id="about" class="about"><div class="container"><div class="section-label reveal" data-editor-key="content.about.eyebrow">{{ cmsText('about', 'eyebrow', 'О проекте') }}</div><h2 class="section-title reveal" data-editor-key="content.about.title">{{ cmsText('about', 'title', 'Когда молитва объединяет') }}</h2><div class="about-content"><div class="about-text reveal"><p data-editor-key="content.about.body">{{ cmsText('about', 'body', 'В жизни каждого человека наступают моменты, когда особенно важно обратиться к Богу — с благодарностью, просьбой или покаянием. Но не всегда есть возможность быть рядом с близкими или собраться вместе в храме.') }}</p><p data-editor-key="content.about.bodySupplement">{{ cmsText('about', 'bodySupplement', 'Этот проект создан как пространство для совместной молитвы, где люди могут объединяться в вере, поддерживать друг друга и обращаться к Господу в едином духовном делании, находясь в разных уголках мира.') }}</p></div><div class="about-visual reveal reveal-delay-2"><img v-if="sectionAssetUrl('about', 'imageAssetId')" class="cms-section-image" :src="sectionAssetUrl('about', 'imageAssetId')" alt="" data-editor-key="content.about.imageAssetId"><div v-else class="about-card"><span class="about-card-icon">🕊️</span><div class="about-card-text" data-editor-key="content.about.quote">{{ cmsText('about', 'quote', '«Где двое или трое собраны во имя Моё, там Я посреди них»') }}</div><div class="about-reference" data-editor-key="content.about.reference">{{ cmsText('about', 'reference', 'Мф. 18:20') }}</div></div></div></div></div></section>
      <section id="how" class="how-it-works"><div class="container"><div class="section-label reveal" data-editor-key="content.features.eyebrow">{{ cmsText('features', 'eyebrow', 'Как это работает') }}</div><h2 class="section-title reveal" data-editor-key="content.features.title">{{ cmsText('features', 'title', 'Всё для совместной молитвы') }}</h2><p class="section-text reveal" data-editor-key="content.features.subtitle">{{ cmsText('features', 'subtitle', 'Каждый пользователь может создать молитвенное пространство и пригласить к участию других верующих') }}</p><div class="features-grid"><article v-for="(item, index) in featureItems" :key="item.id" class="feature-card reveal" :class="{ 'full-width': index === featureItems.length - 1 && featureItems.length % 3 === 0 }"><button v-if="landingEditor.enabled.value" type="button" class="cms-tile-remove" data-editor-ui="true" :disabled="tileMutationPending" aria-label="Удалить плитку" @click="removeTile('features', item.id)">×</button><div class="feature-icon"><img v-if="assetUrl(item.iconAssetId)" :src="assetUrl(item.iconAssetId)" alt="" :data-editor-key="`content.features.items.${item.id}.iconAssetId`"><span v-else :data-editor-key="`content.features.items.${item.id}.icon`">{{ item.icon || fallbackFeatureIcons[index] || '☦' }}</span></div><div><h3 :data-editor-key="`content.features.items.${item.id}.title`">{{ item.title }}</h3><p :data-editor-key="`content.features.items.${item.id}.body`">{{ item.body }}</p><a v-if="item.href" :href="item.href" class="cms-item-link">Подробнее</a></div></article></div><button v-if="landingEditor.enabled.value" type="button" class="cms-tile-add" data-editor-ui="true" :disabled="tileMutationPending || featureItems.length >= 30" @click="addTile('features')">＋ Добавить плитку</button></div></section>
      <section id="broadcasts" class="landing-dynamic-section landing-broadcasts"><div class="container"><div class="section-label reveal" data-editor-key="content.broadcasts.eyebrow">{{ cmsText('broadcasts', 'eyebrow', 'Предстоящие молитвы') }}</div><h2 class="section-title reveal" data-editor-key="content.broadcasts.title">{{ cmsText('broadcasts', 'title', 'Присоединитесь к общей молитве') }}</h2><p class="section-text reveal" data-editor-key="content.broadcasts.subtitle">{{ cmsText('broadcasts', 'subtitle', 'Ближайшие открытые трансляции, которые уже получили благословение.') }}</p><div v-if="upcomingSessions.length" class="landing-dynamic-grid"><article v-for="session in upcomingSessions" :key="session.id" class="landing-dynamic-card reveal"><span class="landing-dynamic-card__mark">☦</span><time :datetime="session.plannedAt || undefined">{{ landingDate(session.plannedAt) }}</time><h3>{{ session.name }}</h3><p>{{ session.description || session.prayer?.name || 'Открытая соборная молитва' }}</p><a :href="`/sessions/${session.id}`" class="landing-card-link">Открыть молитву <span aria-hidden="true">→</span></a></article></div><p v-else class="landing-dynamic-empty" data-editor-key="content.broadcasts.emptyState">{{ cmsText('broadcasts', 'emptyState', 'Новые открытые молитвы скоро появятся в расписании.') }}</p><div class="landing-section-action"><a href="/broadcasts?future=1" class="btn-secondary">Все предстоящие молитвы</a></div></div></section>
      <section id="miracles" class="landing-dynamic-section landing-miracles"><div class="container"><div class="section-label reveal" data-editor-key="content.miracles.eyebrow">{{ cmsText('miracles', 'eyebrow', 'Чудеса на дорогах войны') }}</div><h2 class="section-title reveal" data-editor-key="content.miracles.title">{{ cmsText('miracles', 'title', 'Свидетельства веры и надежды') }}</h2><p class="section-text reveal" data-editor-key="content.miracles.subtitle">{{ cmsText('miracles', 'subtitle', 'Прочтите истории о помощи, спасении и неожиданной поддержке в трудные минуты.') }}</p><div v-if="featuredMiracles.length" class="landing-dynamic-grid"><article v-for="miracle in featuredMiracles" :key="miracle.id" class="landing-dynamic-card landing-miracle-card reveal"><span class="landing-dynamic-card__mark">✧</span><time :datetime="miracle.publishedAt || miracle.createdAt">{{ landingDate(miracle.publishedAt || miracle.createdAt) }}</time><h3>{{ miracle.title }}</h3><p>{{ miracle.body }}</p><CatalogTagLabels :ids="miracle.tagIds"/><a :href="'/miracles?story=' + miracle.id" class="landing-card-link">Читать историю <span aria-hidden="true">→</span></a></article></div><p v-else class="landing-dynamic-empty" data-editor-key="content.miracles.emptyState">{{ cmsText('miracles', 'emptyState', 'Первые свидетельства готовятся к публикации.') }}</p><div class="landing-section-action"><a href="/miracles" class="btn-primary">Читать и поделиться своей историей</a></div></div></section>
      <section id="community" class="community"><div class="container"><div class="section-label reveal" data-editor-key="content.community.eyebrow">{{ cmsText('community', 'eyebrow', 'Сообщество и общение') }}</div><h2 class="section-title reveal" data-editor-key="content.community.title">{{ cmsText('community', 'title', 'Больше, чем просто молитва') }}</h2><p class="section-text reveal" data-editor-key="content.community.body">{{ cmsText('community', 'body', 'Проект даёт возможность быть частью живой общины верующих') }}</p><img v-if="sectionAssetUrl('community', 'imageAssetId')" class="cms-section-image cms-section-image--wide" :src="sectionAssetUrl('community', 'imageAssetId')" alt="" data-editor-key="content.community.imageAssetId"><div class="community-grid"><article v-for="(item, index) in communityItems" :key="item.id" class="community-card reveal"><button v-if="landingEditor.enabled.value" type="button" class="cms-tile-remove" data-editor-ui="true" :disabled="tileMutationPending" aria-label="Удалить плитку" @click="removeTile('community', item.id)">×</button><span class="community-card-icon"><img v-if="assetUrl(item.iconAssetId)" :src="assetUrl(item.iconAssetId)" alt="" :data-editor-key="`content.community.items.${item.id}.iconAssetId`"><span v-else :data-editor-key="`content.community.items.${item.id}.icon`">{{ item.icon || fallbackCommunityIcons[index] || '☦' }}</span></span><h3 :data-editor-key="`content.community.items.${item.id}.title`">{{ item.title }}</h3><p :data-editor-key="`content.community.items.${item.id}.body`">{{ item.body }}</p><a v-if="item.href" :href="item.href" class="cms-item-link">Подробнее</a></article></div><button v-if="landingEditor.enabled.value" type="button" class="cms-tile-add" data-editor-ui="true" :disabled="tileMutationPending || communityItems.length >= 30" @click="addTile('community')">＋ Добавить плитку</button><div v-if="communityActions.length" class="cta-buttons cms-actions"><a v-for="(action, index) in communityActions" :key="action.id" :href="action.href" :class="index === 0 ? 'btn-primary' : 'btn-secondary'" @click="handleCmsAction($event, action.href)">{{ action.label }}</a></div></div></section>
      <section id="spiritual" class="spiritual"><div class="container"><div class="section-label reveal" data-editor-key="content.spiritual.eyebrow">{{ cmsText('spiritual', 'eyebrow', 'Духовная основа') }}</div><h2 class="section-title reveal" data-editor-key="content.spiritual.title">{{ cmsText('spiritual', 'title', 'Верность традициям') }}</h2><div class="spiritual-box reveal"><p data-editor-key="content.spiritual.body">{{ cmsText('spiritual', 'body', 'Мы стремимся сохранить уважение к традициям Православной Церкви, понимая, что никакая онлайн-встреча не заменяет участия в Таинствах и живого присутствия в храме.') }}</p><template v-if="spiritualItems.length"><article v-for="item in spiritualItems" :key="item.id" class="cms-spiritual-item"><img v-if="assetUrl(item.iconAssetId)" :src="assetUrl(item.iconAssetId)" alt="" :data-editor-key="`content.spiritual.items.${item.id}.iconAssetId`"><div><h3 :data-editor-key="`content.spiritual.items.${item.id}.title`">{{ item.title }}</h3><p :data-editor-key="`content.spiritual.items.${item.id}.body`">{{ item.body }}</p></div></article></template><p data-editor-key="content.spiritual.supplement">{{ cmsText('spiritual', 'supplement', 'Проект служит дополнением — возможностью объединиться в молитве тогда, когда это особенно необходимо.') }}</p></div></div></section>
      <section id="cta" class="cta" data-editor-background data-editor-key="content.cta.backgroundAssetId" :data-editor-current="sectionAssetUrl('cta', 'backgroundAssetId')" :style="assetBackgroundStyle('cta', 'backgroundAssetId')"><div class="container"><div class="ornament-divider reveal"><span class="ornament-cross">☦</span></div><blockquote class="cta-quote reveal" data-editor-key="content.cta.title">{{ cmsText('cta', 'title', 'Где двое или трое собраны во имя Моё, там Я посреди них') }}</blockquote><div class="cta-ref reveal reveal-delay-1" data-editor-key="content.cta.reference">{{ cmsText('cta', 'reference', 'Евангелие от Матфея 18:20') }}</div><p class="cta-text reveal reveal-delay-2" data-editor-key="content.cta.body">{{ cmsText('cta', 'body', 'Присоединяйтесь к общей молитве, поддерживайте друг друга и укрепляйтесь в вере.') }}</p><div class="cta-buttons reveal reveal-delay-3"><a v-for="(action, index) in ctaActions" :key="action.id" :href="action.href" :class="index === 0 ? 'btn-primary' : 'btn-secondary'" @click="handleCmsAction($event, action.href)"><span>{{ action.label }}</span><svg v-if="index === 0" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg></a></div></div></section>
      <section id="contacts" class="contacts"><div class="container"><div class="section-label reveal" data-editor-key="content.contacts.eyebrow">{{ cmsText('contacts', 'eyebrow', 'Контакты') }}</div><h2 class="section-title reveal" data-editor-key="content.contacts.title">{{ cmsText('contacts', 'title', 'Свяжитесь с нами') }}</h2><p class="section-text reveal" data-editor-key="content.contacts.body">{{ cmsText('contacts', 'body', 'Если у вас возникли вопросы, предложения или вам нужна техническая помощь в использовании сервиса, наша команда всегда на связи.') }}</p><div v-if="cmsBoolean('contacts', 'showContactChannels', true)" class="contacts-grid reveal reveal-delay-2"><article v-for="channel in landingContacts" :key="channel.id" class="contact-card"><span class="contact-icon">{{ channel.channelType === 'PHONE' ? '📞' : channel.channelType === 'EMAIL' ? '✉️' : '💬' }}</span><h3 :data-editor-key="`content.contacts.items.${channel.id}.label`">{{ channel.label }}</h3><a :href="contactHref(channel.channelType, channel.value)" class="contact-link" :data-editor-key="`content.contacts.items.${channel.id}.value`">{{ channel.value }}</a><p class="contact-note" :data-editor-key="`content.contacts.items.${channel.id}.note`">{{ channel.note }}</p></article></div></div></section>
    </main>
    <footer class="footer"><div class="footer-logo">☦ <span data-editor-key="content.footer.brand">{{ cmsText('footer', 'brand', projectName) }}</span></div><nav v-if="footerNavigation.length" class="footer-navigation" aria-label="Навигация в подвале"><a v-for="item in footerNavigation" :key="item.id" :href="item.href">{{ item.label }}</a></nav><div class="footer-ornament">✦ ✦ ✦</div><p class="footer-text" data-editor-key="content.footer.tagline">{{ cmsText('footer', 'tagline', 'Место общей молитвы, единства и духовной поддержки') }}</p><p class="footer-text footer-copyright">© {{ new Date().getFullYear() }} <span data-editor-key="content.footer.copyright">{{ cmsText('footer', 'copyright', 'Все права защищены') }}</span></p></footer>
    <Teleport to="body">
      <PrayerRequestDialog v-if="clientMounted && auth.authenticated.value" />
    </Teleport>
    <LandingInlineEditor v-if="clientMounted && landingEditor.ready.value && (!landingEditor.enabled.value || editingReady)"
      :key="String(editingReady)" ref="inlineEditor" root-id="landing-cms-root" :editable="landingEditor.enabled.value" />

    <div v-if="activeModal === 'login'" class="modal-overlay active" @click.self="closeModal"><div class="modal-container" role="dialog" aria-modal="true" aria-labelledby="login-title"><button class="modal-close" type="button" aria-label="Закрыть" @click="closeModal">×</button><div class="modal-content"><h3 id="login-title" class="modal-title">Войти в свой аккаунт</h3><div v-if="enabledOAuthProviders.length" class="oauth-options"><button v-for="provider in enabledOAuthProviders" :key="provider.provider" type="button" class="oauth-button" :class="`oauth-button--${provider.provider}`" @click="startOAuth(provider.provider)"><span>{{ provider.provider === 'vk' ? 'VK' : 'Я' }}</span> Войти через {{ provider.provider === 'vk' ? 'ВКонтакте' : 'Яндекс' }}</button><div class="oauth-divider"><span>или по e-mail</span></div></div><form @submit.prevent="submitLogin"><div class="form-group"><label class="form-label">E-mail <span class="required">*</span></label><input v-model="loginEmail" type="email" class="form-input" placeholder="Введите e-mail" required maxlength="100"></div><div class="form-group"><label class="form-label">Пароль <span class="required">*</span></label><input v-model="loginPassword" type="password" class="form-input" placeholder="Введите пароль" required maxlength="50"></div><div class="form-link-row"><a href="#" class="form-link" @click.prevent="openModal('recover')">Забыли пароль?</a></div><button type="submit" class="btn-submit" :disabled="submitting">{{ submitting ? 'Подождите…' : 'Войти' }}</button><p class="form-footer">Если нет аккаунта, <a href="#" class="form-link" @click.prevent="openModal('register')">Зарегистрируйтесь</a></p></form></div></div></div>
    <div v-if="activeModal === 'recover'" class="modal-overlay active" @click.self="closeModal"><div class="modal-container" role="dialog" aria-modal="true" aria-labelledby="recover-title"><button class="modal-close" type="button" aria-label="Закрыть" @click="closeModal">×</button><div class="modal-content"><h3 id="recover-title" class="modal-title">Восстановление доступа</h3><form @submit.prevent="submitRecover"><div class="form-group"><label class="form-label">E-mail <span class="required">*</span></label><input v-model="recoverEmail" type="email" class="form-input" placeholder="Введите e-mail" required maxlength="100"></div><div class="checkbox-group"><input id="agreeRecover" v-model="recoverAccepted" type="checkbox" required><label class="checkbox-label" for="agreeRecover">принимаю условия <a href="#" class="form-link" @click.prevent="openLegal('privacy')">политики конфиденциальности</a> и <a href="#" class="form-link" @click.prevent="openLegal('terms')">пользовательского соглашения</a> <span class="required">*</span></label></div><button type="submit" class="btn-submit" :disabled="submitting">{{ submitting ? 'Подождите…' : 'Восстановить доступ' }}</button><p class="form-footer">Если нет аккаунта, <a href="#" class="form-link" @click.prevent="openModal('register')">Зарегистрируйтесь</a></p></form></div></div></div>
    <div v-if="activeModal === 'register'" class="modal-overlay active" @click.self="closeModal"><div class="modal-container" role="dialog" aria-modal="true" aria-labelledby="register-title"><button class="modal-close" type="button" aria-label="Закрыть" @click="closeModal">×</button><div class="modal-content"><h3 id="register-title" class="modal-title">Создайте свой аккаунт</h3><div v-if="enabledOAuthProviders.length" class="oauth-options"><button v-for="provider in enabledOAuthProviders" :key="provider.provider" type="button" class="oauth-button" :class="`oauth-button--${provider.provider}`" @click="startOAuth(provider.provider)"><span>{{ provider.provider === 'vk' ? 'VK' : 'Я' }}</span> Продолжить через {{ provider.provider === 'vk' ? 'ВКонтакте' : 'Яндекс' }}</button><div class="oauth-divider"><span>или по e-mail</span></div></div><form @submit.prevent="submitRegistration">
      <div class="form-group"><div class="radio-group"><label class="radio-option"><input v-model="accountKind" type="radio" value="LAYPERSON"><span>Мирянин</span></label><label class="radio-option"><input v-model="accountKind" type="radio" value="CLERGY"><span>Священнослужитель</span></label><label class="radio-option"><input v-model="accountKind" type="radio" value="CHURCH"><span>Храм / Монастырь</span></label></div></div>
      <div v-if="accountKind !== 'CHURCH'" class="form-group"><label class="form-label">Ваше имя <span class="required">*</span></label><input v-model="displayName" class="form-input" placeholder="Введите имя" required maxlength="192"></div><div class="form-group"><label class="form-label">E-mail <span class="required">*</span></label><input v-model="email" type="email" class="form-input" placeholder="Введите e-mail" required maxlength="100"></div><div class="form-group"><label class="form-label">Пароль <span class="required">*</span></label><input v-model="password" type="password" class="form-input" placeholder="Введите пароль" required minlength="6" maxlength="50"></div><div class="form-group"><label class="form-label">Пароль повторно <span class="required">*</span></label><input v-model="passwordConfirmation" type="password" class="form-input" placeholder="Введите пароль повторно" required minlength="6" maxlength="50"></div><div v-if="accountKind !== 'CLERGY'" class="form-group"><label class="form-label">Ваш телефон</label><input v-model="phone" type="tel" class="form-input" placeholder="Введите телефон" maxlength="20"></div><div v-if="accountKind === 'LAYPERSON'" class="form-group"><label class="form-label">Адрес (город или населенный пункт)</label><input v-model="address" class="form-input" placeholder="Введите населенный пункт" maxlength="200"></div>
      <template v-if="accountKind !== 'LAYPERSON'">
        <AppSelect class="form-group" v-model="dioceseId" label="Епархия" :options="dioceseChoices" required placeholder="Выберите епархию" />
        <div class="form-group"><label class="form-label">Название храма / монастыря <span class="required">*</span></label><input v-model="churchName" class="form-input" placeholder="Введите название храма / монастыря" required maxlength="100"></div><div class="form-group"><label class="form-label">Адрес храма / монастыря <span class="required">*</span></label><input v-model="churchAddress" class="form-input" placeholder="Введите адрес храма / монастыря" required maxlength="200"></div><div class="form-group"><label class="form-label">Имя настоятеля <span class="required">*</span></label><input v-model="supervisorName" class="form-input" placeholder="Введите имя настоятеля" required maxlength="192"></div><div v-if="accountKind === 'CLERGY'" class="form-group"><label class="form-label">Телефон настоятеля <span class="required">*</span></label><input v-model="supervisorPhone" type="tel" class="form-input" placeholder="Введите телефон настоятеля" required maxlength="20"></div></template>
      <div class="checkbox-group"><input id="agreeRegister" v-model="registrationAccepted" type="checkbox" required><label class="checkbox-label" for="agreeRegister">принимаю условия <a href="#" class="form-link" @click.prevent="openLegal('privacy')">политики конфиденциальности</a> и <a href="#" class="form-link" @click.prevent="openLegal('terms')">пользовательского соглашения</a> <span class="required">*</span></label></div><button type="submit" class="btn-submit" :disabled="submitting || !legalDocuments.data.value">{{ submitting ? 'Подождите…' : 'Зарегистрироваться' }}</button><p class="form-footer">Уже есть аккаунт? <a href="#" class="form-link" @click.prevent="openModal('login')">Войти</a></p>
    </form></div></div></div>
    <div v-if="activeModal === 'privacy' || activeModal === 'terms'" class="modal-overlay modal-docs active" @click.self="closeModal"><div class="modal-container" role="dialog" aria-modal="true"><button class="modal-close" type="button" aria-label="Закрыть" @click="closeModal">×</button><div class="modal-content"><h3 class="modal-title">{{ activeModal === 'privacy' ? 'Политика конфиденциальности' : 'Пользовательское соглашение' }}</h3><div v-if="currentLegalDocument" class="docs-text" v-html="currentLegalDocument.body" /><p v-else class="docs-text">Документ временно недоступен.</p></div></div></div>
    <div v-if="activeModal === 'generic'" class="modal-overlay active" @click.self="closeModal"><div class="modal-container modal-container--small" role="alertdialog" aria-modal="true"><button class="modal-close" type="button" aria-label="Закрыть" @click="closeModal">×</button><div class="modal-content"><h3 class="modal-title">{{ genericTitle }}</h3><div class="modal-text" v-html="genericText" /><button type="button" class="btn-submit modal-action" @click="closeModal">Закрыть</button></div></div></div>
  </div>
</template>

<style scoped src="~/assets/css/legacy-landing.css"></style>

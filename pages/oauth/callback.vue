<script setup lang="ts">
import { getLegalDocument } from '~/shared/api/landing'
import { diocesesRequest, oauthRegistrationContextRequest, type OAuthRegistrationContextDto } from '~/shared/api/auth'
import { ApiError } from '~/shared/api/types'

const route = useRoute()
const auth = useAuth()
const flowCode = computed(() => typeof route.query.flowCode === 'string' ? route.query.flowCode : '')
const initialIntent = route.query.intent === 'register' ? 'register' : 'login'
const flowMode = ref<'login' | 'register'>(initialIntent)
const provider = computed(() => route.query.provider === 'vk' ? 'vk' : 'yandex')
const providerLabel = computed(() => provider.value === 'vk' ? 'ВКонтакте' : 'Яндекс')
const redirectTo = computed(() => typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/')
  ? route.query.redirect
  : '/')
const processing = ref(flowMode.value === 'login')
const errorMessage = ref('')
const successMessage = ref('')
const registrationOffer = ref(false)
const registrationContext = ref<OAuthRegistrationContextDto | null>(null)
const contextLoading = ref(flowMode.value === 'register')
const form = reactive({
  displayName: '',
  email: '',
  accountKind: 'LAYPERSON' as 'LAYPERSON' | 'CLERGY' | 'CHURCH',
  dioceseId: '',
  churchName: '',
  churchAddress: '',
  supervisorName: '',
  supervisorPhone: '',
  accepted: false,
})
const dioceses = await useAsyncData('oauth-registration-dioceses', diocesesRequest, {
  immediate: flowMode.value === 'register', default: () => [],
})

const legalRequest = await useAsyncData('oauth-registration-legal-documents', async () => {
  const [terms, privacy] = await Promise.all([getLegalDocument('terms'), getLegalDocument('privacy')])
  return { terms, privacy }
}, {
  immediate: flowMode.value === 'register',
})

const normalizeError = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.code === 'OAUTH_FLOW_INVALID') {
      return 'Ссылка OAuth устарела. Начните вход заново.'
    }
    return error.message
  }
  return 'Не удалось завершить вход. Попробуйте ещё раз.'
}

const completeLogin = async () => {
  if (!flowCode.value) {
    errorMessage.value = 'В ссылке отсутствует одноразовый код входа.'
    processing.value = false
    return
  }
  processing.value = true
  try {
    await auth.oauthLogin(flowCode.value)
    await navigateTo(redirectTo.value)
  }
  catch (error) {
    if (error instanceof ApiError && error.code === 'OAUTH_REGISTRATION_REQUIRED') {
      await prepareRegistrationOffer()
      return
    }
    errorMessage.value = normalizeError(error)
    processing.value = false
  }
}

const completeRegistration = async () => {
  errorMessage.value = ''
  successMessage.value = ''
  if (!flowCode.value) {
    errorMessage.value = 'В ссылке отсутствует одноразовый код регистрации.'
    return
  }
  if (!registrationContext.value) {
    errorMessage.value = 'Не удалось определить, какие данные передал сервис. Начните регистрацию заново.'
    return
  }
  if (registrationContext.value.requiredFields.displayName && !form.displayName.trim()) {
    errorMessage.value = 'Укажите имя и фамилию.'
    return
  }
  if (registrationContext.value.requiredFields.email && !form.email.trim()) {
    errorMessage.value = 'Укажите email.'
    return
  }
  if (!form.accepted) {
    errorMessage.value = 'Подтвердите согласие с документами.'
    return
  }
  if (form.accountKind !== 'LAYPERSON') {
    if (!form.dioceseId || form.churchName.trim().length < 2 || form.churchAddress.trim().length < 2
      || form.supervisorName.trim().length < 2) {
      errorMessage.value = 'Заполните епархию, храм, адрес и имя настоятеля.'
      return
    }
    if (form.accountKind === 'CLERGY' && form.supervisorPhone.replace(/\D/g, '').length < 11) {
      errorMessage.value = 'Укажите корректный телефон настоятеля.'
      return
    }
  }
  if (!legalRequest.data.value) {
    errorMessage.value = 'Не удалось получить актуальные версии документов.'
    return
  }
  processing.value = true
  try {
    const currentUser = await auth.oauthRegister(flowCode.value, {
      email: registrationContext.value.requiredFields.email ? form.email.trim() : undefined,
      accountKind: form.accountKind,
      profile: form.accountKind === 'LAYPERSON'
        ? (registrationContext.value.requiredFields.displayName ? { displayName: form.displayName.trim() } : {})
        : {
            ...(registrationContext.value.requiredFields.displayName ? { displayName: form.displayName.trim() } : {}),
            dioceseId: form.dioceseId,
            churchName: form.churchName.trim(),
            churchAddress: form.churchAddress.trim(),
            supervisorName: form.supervisorName.trim(),
            ...(form.accountKind === 'CLERGY' ? { supervisorPhone: form.supervisorPhone.trim() } : {}),
          },
      consents: [
        { documentCode: legalRequest.data.value.terms.code, documentVersion: legalRequest.data.value.terms.version },
        { documentCode: legalRequest.data.value.privacy.code, documentVersion: legalRequest.data.value.privacy.version },
      ],
    })
    if (currentUser && auth.authenticated.value) {
      await navigateTo(redirectTo.value)
      return
    }
    successMessage.value = auth.registrationStatus.value?.emailVerified
      ? 'Аккаунт создан. После проверки администратором вы сможете войти через выбранный сервис.'
      : 'Аккаунт создан. Подтвердите email из письма, затем дождитесь проверки, если она требуется.'
  }
  catch (error) {
    errorMessage.value = normalizeError(error)
  }
  finally {
    processing.value = false
  }
}

const loadRegistrationContext = async () => {
  if (!flowCode.value) {
    errorMessage.value = 'В ссылке отсутствует одноразовый код регистрации.'
    contextLoading.value = false
    return false
  }
  contextLoading.value = true
  try {
    registrationContext.value = await oauthRegistrationContextRequest(flowCode.value)
    return true
  }
  catch (error) {
    errorMessage.value = normalizeError(error)
    return false
  }
  finally {
    contextLoading.value = false
  }
}

const prepareRegistrationOffer = async () => {
  errorMessage.value = ''
  successMessage.value = ''
  processing.value = true
  const [contextReady] = await Promise.all([
    loadRegistrationContext(),
    legalRequest.refresh().catch(() => null),
  ])
  processing.value = false
  if (contextReady) registrationOffer.value = true
}

const openRegistrationForm = () => {
  registrationOffer.value = false
  flowMode.value = 'register'
  errorMessage.value = ''
  void dioceses.refresh()
}

const acceptRegistrationOffer = async () => {
  if (!registrationContext.value) {
    errorMessage.value = 'Не удалось получить данные профиля. Начните вход заново.'
    return
  }
  if (!legalRequest.data.value) {
    errorMessage.value = 'Не удалось получить актуальные версии документов.'
    return
  }
  form.accountKind = 'LAYPERSON'
  form.accepted = true
  openRegistrationForm()
  const needsMissingData = registrationContext.value.requiredFields.displayName
    || registrationContext.value.requiredFields.email
  if (!needsMissingData) await completeRegistration()
}

const declineRegistrationOffer = async () => {
  registrationOffer.value = false
  await navigateTo('/?login=1')
}

const missingRequiredField = computed(() => Boolean(
  !registrationContext.value
  || (registrationContext.value.requiredFields.displayName && !form.displayName.trim())
  || (registrationContext.value.requiredFields.email && !form.email.trim())
  || (form.accountKind !== 'LAYPERSON' && (!form.dioceseId || !form.churchName.trim()
    || !form.churchAddress.trim() || !form.supervisorName.trim()))
  || (form.accountKind === 'CLERGY' && form.supervisorPhone.replace(/\D/g, '').length < 11)
))

onMounted(() => {
  if (flowMode.value === 'login') completeLogin()
  else loadRegistrationContext()
})

useSeoMeta({ title: () => `${flowMode.value === 'login' ? 'Вход' : 'Регистрация'} через ${providerLabel.value} — Молитва Воина` })
useHead({
  htmlAttrs: { class: 'oauth-flow-active' },
  bodyAttrs: { class: 'oauth-flow-body' },
  link: [
    { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=Inter:wght@400;500;600&display=swap' },
  ],
})
</script>

<template>
  <main class="oauth-flow">
    <header class="oauth-flow__header">
      <NuxtLink class="oauth-flow__brand" to="/" aria-label="Молитва Воина — на главную">
        <span class="oauth-flow__brand-mark"><img src="/icons/logo-cross.svg" alt="" width="20" height="26"></span>
        <span><strong>Молитва Воина</strong><small>место общей молитвы</small></span>
      </NuxtLink>
      <div class="oauth-flow__provider" :class="`oauth-flow__provider--${provider}`">
        <span aria-hidden="true">{{ provider === 'vk' ? 'VK' : 'Я' }}</span>
        {{ providerLabel }}
      </div>
    </header>

    <section class="oauth-flow__stage">
      <div class="oauth-flow__ornament" aria-hidden="true">☦</div>
      <article class="oauth-flow__card" :class="{ 'oauth-flow__card--registration': flowMode === 'register' }">
        <NuxtLink class="oauth-flow__back" :to="flowMode === 'register' ? '/?register=1' : '/?login=1'">← Вернуться</NuxtLink>
        <header class="oauth-flow__intro">
          <p>{{ flowMode === 'login' ? 'Безопасный вход' : 'Новый участник' }}</p>
          <h1>{{ flowMode === 'login' ? `Входим через ${providerLabel}` : `Регистрация через ${providerLabel}` }}</h1>
          <span>{{ flowMode === 'login' ? 'Проверяем данные и открываем личный кабинет.' : `Используем данные из ${providerLabel} и запросим только недостающую информацию.` }}</span>
        </header>

        <div v-if="processing && flowMode === 'login'" class="oauth-flow__loading" role="status" aria-live="polite">
          <span class="oauth-flow__spinner" aria-hidden="true" />
          <strong>Завершаем вход</strong>
          <span>Не закрывайте страницу — это займёт несколько секунд.</span>
        </div>

        <p v-if="errorMessage" class="oauth-flow__message oauth-flow__message--error" role="alert">{{ errorMessage }}</p>
        <p v-if="successMessage" class="oauth-flow__message oauth-flow__message--success" role="status">{{ successMessage }}</p>

        <section v-if="registrationOffer && flowMode === 'login'" class="oauth-flow__offer" aria-live="polite">
          <span class="oauth-flow__offer-icon" aria-hidden="true">+</span>
          <h2>Аккаунта пока нет</h2>
          <p>Создать обычный аккаунт мирянина через {{ providerLabel }}? Если сервис передал имя и email, регистрация завершится сразу.</p>
          <small>Нажимая «Создать аккаунт», вы принимаете <NuxtLink to="/legal/terms" target="_blank">условия использования</NuxtLink> и <NuxtLink to="/legal/privacy" target="_blank">политику конфиденциальности</NuxtLink>.</small>
          <div class="oauth-flow__offer-actions">
            <button type="button" class="oauth-flow__submit" :disabled="!legalRequest.data.value" @click="acceptRegistrationOffer">Да, создать аккаунт</button>
            <button type="button" class="oauth-flow__secondary" @click="openRegistrationForm">Выбрать другой тип</button>
            <button type="button" class="oauth-flow__text-button" @click="declineRegistrationOffer">Нет, вернуться</button>
          </div>
        </section>

        <form v-if="flowMode === 'register' && !successMessage" class="oauth-flow__form" @submit.prevent="completeRegistration">
          <div v-if="contextLoading" class="oauth-flow__loading oauth-flow__loading--compact" role="status" aria-live="polite">
            <span class="oauth-flow__spinner" aria-hidden="true" />
            <strong>Получаем данные профиля</strong>
            <span>Это займёт несколько секунд.</span>
          </div>
          <label v-if="registrationContext?.requiredFields.displayName">
            <span>Как к вам обращаться</span>
            <input v-model="form.displayName" required maxlength="192" autocomplete="name" placeholder="Имя и фамилия">
          </label>
          <label v-if="registrationContext?.requiredFields.email">
            <span>Email</span>
            <input v-model.trim="form.email" required type="email" maxlength="320" autocomplete="email" placeholder="name@example.ru">
          </label>
          <label>
            <span>Тип аккаунта</span>
            <select v-model="form.accountKind">
              <option value="LAYPERSON">Мирянин</option>
              <option value="CLERGY">Священнослужитель</option>
              <option value="CHURCH">Храм</option>
            </select>
            <small v-if="form.accountKind !== 'LAYPERSON'">После регистрации аккаунт должен подтвердить администратор.</small>
          </label>
          <template v-if="form.accountKind !== 'LAYPERSON'">
            <label>
              <span>Епархия</span>
              <select v-model="form.dioceseId" required>
                <option value="" disabled>Выберите епархию</option>
                <option v-for="diocese in dioceses.data.value" :key="diocese.id" :value="diocese.id">{{ diocese.name }}</option>
              </select>
            </label>
            <label><span>Название храма / монастыря</span><input v-model="form.churchName" required maxlength="100"></label>
            <label><span>Адрес храма / монастыря</span><input v-model="form.churchAddress" required maxlength="200"></label>
            <label><span>Имя настоятеля</span><input v-model="form.supervisorName" required maxlength="192"></label>
            <label v-if="form.accountKind === 'CLERGY'"><span>Телефон настоятеля</span><input v-model="form.supervisorPhone" required maxlength="20" type="tel"></label>
          </template>
          <label class="consent-field">
            <input v-model="form.accepted" type="checkbox" required>
            <span>Я принимаю <NuxtLink to="/legal/terms" target="_blank">условия использования</NuxtLink> и <NuxtLink to="/legal/privacy" target="_blank">политику конфиденциальности</NuxtLink>.</span>
          </label>
          <div v-if="legalRequest.pending.value" class="oauth-flow__legal">Получаем актуальные версии документов…</div>
          <div v-else-if="legalRequest.error.value" class="oauth-flow__legal oauth-flow__legal--error">
            Документы недоступны. <button type="button" @click="() => legalRequest.refresh()">Повторить</button>
          </div>
          <button class="oauth-flow__submit" type="submit" :disabled="processing || contextLoading || missingRequiredField || !legalRequest.data.value">
            {{ processing ? 'Создаём аккаунт…' : `Продолжить через ${providerLabel}` }}
          </button>
        </form>

        <nav v-if="errorMessage || successMessage" class="oauth-flow__links">
          <NuxtLink v-if="flowMode === 'login'" to="/?register=1">Регистрация через соцсеть</NuxtLink>
          <NuxtLink to="/?login=1">Войти по email</NuxtLink>
        </nav>
      </article>
      <p class="oauth-flow__security">Пароль от {{ providerLabel }} не передаётся сайту</p>
    </section>
  </main>
</template>

<style scoped>
:global(html.oauth-flow-active) {
  --scrollbar-track: #eef0f6;
  --scrollbar-thumb: #9aa6cd;
  --scrollbar-thumb-hover: #405189;
  background: #f5f4f9;
  color-scheme: light;
}

:global(html.oauth-flow-active body),
:global(body.oauth-flow-body) {
  background: #f5f4f9;
  color: #1a202c;
}

.oauth-flow {
  --flow-primary: #405189;
  --flow-primary-dark: #2d3a63;
  --flow-text: #1a202c;
  --flow-muted: #667085;
  --flow-border: rgba(64, 81, 137, .22);
  min-height: 100dvh;
  overflow-x: hidden;
  background:
    radial-gradient(circle at 14% 22%, rgba(122, 143, 196, .18), transparent 28rem),
    radial-gradient(circle at 86% 84%, rgba(64, 81, 137, .1), transparent 24rem),
    #f5f4f9;
  color: var(--flow-text);
  font-family: Inter, system-ui, sans-serif;
}

.oauth-flow__header {
  min-height: 72px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 14px max(24px, calc((100vw - 1180px) / 2));
  border-bottom: 1px solid var(--flow-border);
  background: rgba(235, 236, 242, .94);
  box-shadow: 0 2px 12px rgba(26, 35, 64, .05);
}

.oauth-flow__brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  color: var(--flow-text);
}

.oauth-flow__brand-mark {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  flex: none;
  border: 1.5px solid var(--flow-primary);
  border-radius: 50%;
  background: rgba(255, 255, 255, .78);
}

.oauth-flow__brand-mark img { width: 20px; height: 26px; }
.oauth-flow__brand > span:last-child { display: flex; flex-direction: column; gap: 1px; }
.oauth-flow__brand strong { font: 700 21px/1.05 'Cormorant Garamond', Georgia, serif; }
.oauth-flow__brand small { color: var(--flow-primary); font-size: 9px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }

.oauth-flow__provider {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  color: var(--flow-muted);
  font-size: 13px;
  font-weight: 600;
}

.oauth-flow__provider > span {
  width: 31px;
  height: 31px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}

.oauth-flow__provider--vk > span { background: #07f; }
.oauth-flow__provider--yandex > span { background: #fc3f1d; }

.oauth-flow__stage {
  width: min(100% - 32px, 720px);
  min-height: calc(100dvh - 72px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  margin: 0 auto;
  padding: 48px 0;
}

.oauth-flow__ornament {
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  color: var(--flow-primary);
  font-size: 25px;
}

.oauth-flow__card {
  width: min(100%, 540px);
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 34px;
  border: 1px solid var(--flow-border);
  border-radius: 20px;
  background: rgba(255, 255, 255, .97);
  box-shadow: 0 20px 60px rgba(26, 35, 64, .14);
}

.oauth-flow__card--registration { width: min(100%, 620px); }
.oauth-flow__back { width: fit-content; color: var(--flow-primary); font-size: 13px; font-weight: 600; }
.oauth-flow__back:hover { color: var(--flow-primary-dark); }

.oauth-flow__intro { display: flex; flex-direction: column; gap: 10px; text-align: center; }
.oauth-flow__intro p { color: var(--flow-primary); font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
.oauth-flow__intro h1 { color: var(--flow-text); font: 700 clamp(32px, 6vw, 43px)/1.05 'Cormorant Garamond', Georgia, serif; }
.oauth-flow__intro > span { color: var(--flow-muted); font-size: 14px; line-height: 1.65; }

.oauth-flow__loading {
  min-height: 180px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 28px;
  border: 1px solid var(--flow-border);
  border-radius: 14px;
  background: #f8f9fc;
  text-align: center;
}

.oauth-flow__loading--compact { min-height: 150px; }
.oauth-flow__loading strong { color: var(--flow-text); font: 700 24px/1.1 'Cormorant Garamond', Georgia, serif; }
.oauth-flow__loading > span:last-child { color: var(--flow-muted); font-size: 13px; line-height: 1.5; }
.oauth-flow__spinner { width: 30px; height: 30px; border: 3px solid #d9ddeb; border-top-color: var(--flow-primary); border-radius: 50%; animation: oauth-flow-spin .75s linear infinite; }

.oauth-flow__message,
.oauth-flow__legal {
  padding: 12px 14px;
  border: 1px solid var(--flow-border);
  border-radius: 8px;
  background: #f8f9fc;
  color: var(--flow-muted);
  font-size: 13px;
  line-height: 1.55;
}

.oauth-flow__message--error,
.oauth-flow__legal--error { border-color: #e8b4b1; background: #fff6f5; color: #a83a35; }
.oauth-flow__message--success { border-color: #a8d1b1; background: #f2fbf4; color: #347343; }
.oauth-flow__legal button { margin-left: 6px; border: 0; background: transparent; color: var(--flow-primary); font-weight: 600; text-decoration: underline; cursor: pointer; }

.oauth-flow__offer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 24px;
  border: 1px solid var(--flow-border);
  border-radius: 14px;
  background: #f8f9fc;
  text-align: center;
}

.oauth-flow__offer-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(64, 81, 137, .12);
  color: var(--flow-primary);
  font-size: 25px;
  line-height: 1;
}

.oauth-flow__offer h2 { color: var(--flow-text); font: 700 28px/1.1 'Cormorant Garamond', Georgia, serif; }
.oauth-flow__offer p { color: var(--flow-muted); font-size: 14px; line-height: 1.6; }
.oauth-flow__offer small { color: var(--flow-muted); font-size: 11px; line-height: 1.55; }
.oauth-flow__offer small a { color: var(--flow-primary); font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
.oauth-flow__offer-actions { width: 100%; display: grid; gap: 9px; margin-top: 4px; }

.oauth-flow__form { display: flex; flex-direction: column; gap: 17px; }
.oauth-flow__form > label:not(.consent-field) { display: flex; flex-direction: column; gap: 7px; }
.oauth-flow__form label > span:first-child { color: var(--flow-text); font-size: 13px; font-weight: 600; }
.oauth-flow__form label small { color: var(--flow-muted); font-size: 12px; line-height: 1.45; }
.oauth-flow__form input:not([type='checkbox']),
.oauth-flow__form select,
.oauth-flow__form textarea {
  width: 100%;
  min-height: 46px;
  padding: 11px 13px;
  border: 1.5px solid var(--flow-border);
  border-radius: 8px;
  outline: 0;
  background: #fff;
  color: var(--flow-text);
  font: inherit;
}

.oauth-flow__form textarea { min-height: 96px; resize: vertical; }
.oauth-flow__form input:focus,
.oauth-flow__form select:focus,
.oauth-flow__form textarea:focus { border-color: var(--flow-primary); box-shadow: 0 0 0 3px rgba(64, 81, 137, .12); }
.oauth-flow__form .consent-field { display: grid; grid-template-columns: 20px 1fr; align-items: start; gap: 10px; color: var(--flow-muted); font-size: 13px; line-height: 1.5; }
.oauth-flow__form .consent-field input { width: 18px; height: 18px; margin: 1px 0 0; accent-color: var(--flow-primary); }
.oauth-flow__form .consent-field a { color: var(--flow-primary); font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }

.oauth-flow__submit {
  min-height: 48px;
  padding: 12px 20px;
  border: 0;
  border-radius: 8px;
  background: linear-gradient(135deg, #5a6fa8, var(--flow-primary) 55%, var(--flow-primary-dark));
  box-shadow: 0 5px 18px rgba(64, 81, 137, .25);
  color: #fff;
  font-weight: 600;
  cursor: pointer;
  transition: transform .2s, box-shadow .2s;
}

.oauth-flow__submit:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(45, 58, 99, .3); }
.oauth-flow__submit:disabled { cursor: wait; opacity: .6; }

.oauth-flow__secondary,
.oauth-flow__text-button {
  min-height: 44px;
  padding: 10px 16px;
  border-radius: 8px;
  background: #fff;
  color: var(--flow-primary);
  font-weight: 600;
  cursor: pointer;
}

.oauth-flow__secondary { border: 1px solid var(--flow-border); }
.oauth-flow__text-button { border: 0; background: transparent; color: var(--flow-muted); font-size: 13px; }
.oauth-flow__secondary:hover { border-color: var(--flow-primary); }
.oauth-flow__text-button:hover { color: var(--flow-primary); }

.oauth-flow__links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px 22px;
  padding-top: 18px;
  border-top: 1px solid var(--flow-border);
  color: var(--flow-primary);
  font-size: 13px;
  font-weight: 600;
}

.oauth-flow__security { color: var(--flow-muted); font-size: 12px; text-align: center; }

@keyframes oauth-flow-spin { to { transform: rotate(360deg); } }

@media (max-width: 640px) {
  .oauth-flow__header { min-height: 64px; padding: 12px 16px; }
  .oauth-flow__provider { font-size: 0; }
  .oauth-flow__stage { min-height: calc(100dvh - 64px); padding: 28px 0 36px; }
  .oauth-flow__ornament { display: none; }
  .oauth-flow__card { gap: 20px; padding: 26px 20px; border-radius: 16px; }
  .oauth-flow__intro h1 { font-size: 34px; }
  .oauth-flow__loading { min-height: 160px; padding: 22px 16px; }
}

@media (prefers-reduced-motion: reduce) {
  .oauth-flow__spinner { animation-duration: 1.5s; }
  .oauth-flow__submit { transition: none; }
}
</style>

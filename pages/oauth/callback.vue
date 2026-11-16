<script setup lang="ts">
import { getLegalDocument } from '~/shared/api/landing'
import { diocesesRequest, oauthRegistrationContextRequest, type OAuthRegistrationContextDto } from '~/shared/api/auth'
import { ApiError } from '~/shared/api/types'

const route = useRoute()
const auth = useAuth()
const flowCode = computed(() => typeof route.query.flowCode === 'string' ? route.query.flowCode : '')
const intent = computed(() => route.query.intent === 'register' ? 'register' : 'login')
const provider = computed(() => route.query.provider === 'vk' ? 'vk' : 'yandex')
const providerLabel = computed(() => provider.value === 'vk' ? 'ВКонтакте' : 'Яндекс')
const redirectTo = computed(() => typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/')
  ? route.query.redirect
  : '/')
const processing = ref(intent.value === 'login')
const errorMessage = ref('')
const successMessage = ref('')
const registrationContext = ref<OAuthRegistrationContextDto | null>(null)
const contextLoading = ref(intent.value === 'register')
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
  immediate: intent.value === 'register', default: () => [],
})

const legalRequest = await useAsyncData('oauth-registration-legal-documents', async () => {
  const [terms, privacy] = await Promise.all([getLegalDocument('terms'), getLegalDocument('privacy')])
  return { terms, privacy }
}, {
  immediate: intent.value === 'register',
})

const normalizeError = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.code === 'OAUTH_FLOW_INVALID') {
      return intent.value === 'login'
        ? `Этот аккаунт ${providerLabel.value} ещё не привязан. Начните с регистрации через ${providerLabel.value}.`
        : 'Ссылка OAuth устарела. Начните регистрацию заново.'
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
    return
  }
  contextLoading.value = true
  try {
    registrationContext.value = await oauthRegistrationContextRequest(flowCode.value)
  }
  catch (error) {
    errorMessage.value = normalizeError(error)
  }
  finally {
    contextLoading.value = false
  }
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
  if (intent.value === 'login') completeLogin()
  else loadRegistrationContext()
})

useSeoMeta({ title: () => `${intent.value === 'login' ? 'Вход' : 'Регистрация'} через ${providerLabel.value} — Молитва Воина` })
</script>

<template>
  <main class="auth-page oauth-callback-page">
    <section class="auth-aside" aria-label="О платформе">
      <NuxtLink class="brand auth-brand" to="/" aria-label="Молитва Воина — на главную">
        <span class="brand__mark"><img src="/icons/logo-cross.svg" alt="" width="21" height="28"></span>
        <span class="brand__copy"><strong>Молитва Воина</strong><small>соборное цифровое пространство</small></span>
      </NuxtLink>
      <div>
        <p>единая учётная запись</p>
        <h2>{{ intent === 'login' ? 'Возвращаем вас в пространство общей молитвы' : 'Остался один шаг до участия' }}</h2>
        <span>Авторизация проходит на стороне {{ providerLabel }}. Пароль от социальной сети сайту не передаётся.</span>
      </div>
    </section>

    <section class="auth-main">
      <div class="auth-card oauth-callback-card">
        <NuxtLink class="auth-back" :to="intent === 'register' ? '/register' : '/login'">← Вернуться</NuxtLink>
        <header>
          <p>{{ intent === 'login' ? 'Защищённый вход' : 'Новый участник' }}</p>
          <h1>{{ intent === 'login' ? `Входим через ${providerLabel}` : `Регистрация через ${providerLabel}` }}</h1>
          <span>{{ intent === 'login' ? 'Проверяем одноразовый код и создаём сессию.' : `Используем данные из ${providerLabel}. Запросим только то, чего не хватает.` }}</span>
        </header>

        <div v-if="processing && intent === 'login'" class="auth-link-verification" role="status" aria-live="polite">
          <span class="product-spinner" aria-hidden="true" />
          <strong>Завершаем вход</strong>
          <span>Не закрывайте страницу — это займёт несколько секунд.</span>
        </div>

        <p v-if="errorMessage" class="form-message form-message--error" role="alert">{{ errorMessage }}</p>
        <p v-if="successMessage" class="form-message form-message--success" role="status">{{ successMessage }}</p>

        <form v-if="intent === 'register' && !successMessage" class="auth-form" @submit.prevent="completeRegistration">
          <div v-if="contextLoading" class="auth-link-verification" role="status" aria-live="polite">
            <span class="product-spinner" aria-hidden="true" />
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
          <div v-if="legalRequest.pending.value" class="legal-status">Получаем актуальные версии документов…</div>
          <div v-else-if="legalRequest.error.value" class="legal-status legal-status--error">
            Документы недоступны. <button type="button" @click="() => legalRequest.refresh()">Повторить</button>
          </div>
          <button class="auth-submit" type="submit" :disabled="processing || contextLoading || missingRequiredField || !legalRequest.data.value">
            {{ processing ? 'Создаём аккаунт…' : `Продолжить через ${providerLabel}` }}
          </button>
        </form>

        <nav v-if="errorMessage || successMessage" class="auth-links">
          <NuxtLink v-if="intent === 'login'" to="/register">Регистрация через соцсеть</NuxtLink>
          <NuxtLink to="/login">Войти по email</NuxtLink>
        </nav>
      </div>
    </section>
  </main>
</template>

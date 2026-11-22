<script setup lang="ts">
import { ApiError } from '~/shared/api/types'
import { getLegalDocument } from '~/shared/api/landing'
import { oauthProvidersRequest, type OAuthProvider } from '~/shared/api/auth'

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset'

const props = defineProps<{ mode: AuthMode }>()
const route = useRoute()
const auth = useAuth()

const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const password = ref('')
const passwordConfirm = ref('')
const displayName = ref('')
const website = ref('')
const accountKind = ref<'LAYPERSON' | 'CLERGY' | 'CHURCH'>('LAYPERSON')
const token = ref(typeof route.query.token === 'string' ? route.query.token : '')
const tokenFromLink = computed(() => (
  props.mode === 'reset'
  && typeof route.query.token === 'string'
  && route.query.token.trim().length >= 20
))
const activatingFromLink = ref(props.mode === 'verify' && token.value.trim().length >= 20)
const accepted = ref(false)
const errorMessage = ref('')
const successMessage = ref(
  props.mode === 'login' && route.query.passwordReset === 'success'
    ? 'Пароль изменён. Войдите с новым паролем.'
    : '',
)
const submitting = ref(false)
const showPassword = ref(false)
const verificationRequired = computed(() => props.mode === 'login' && auth.verificationRequired.value)
const oauthProviders = await useAsyncData('oauth-providers', oauthProvidersRequest, {
  immediate: ['login', 'register'].includes(props.mode),
  default: () => [],
})
const enabledOAuthProviders = computed(() => oauthProviders.data.value.filter(provider => provider.enabled))

const titles: Record<AuthMode, { eyebrow: string, title: string, description: string }> = {
  login: { eyebrow: 'Личный кабинет', title: 'Войти', description: 'Продолжите участие в сообществах и соборной молитве.' },
  register: { eyebrow: 'Новый участник', title: 'Регистрация', description: 'Создайте аккаунт, затем подтвердите адрес электронной почты.' },
  verify: { eyebrow: 'Подтверждение', title: 'Подтвердите email', description: 'Откройте защищённую ссылку из письма — вводить код вручную не нужно.' },
  forgot: { eyebrow: 'Восстановление', title: 'Забыли пароль?', description: 'Мы отправим письмо с защищённой ссылкой для смены пароля.' },
  reset: { eyebrow: 'Новый пароль', title: 'Сменить пароль', description: 'Укажите код из письма и придумайте новый пароль.' },
}

const copy = computed(() => verificationRequired.value ? titles.verify : titles[props.mode])

const loginRedirect = () => typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/')
  ? route.query.redirect
  : '/'

const startOAuth = (provider: OAuthProvider) => {
  if (!import.meta.client) return
  errorMessage.value = ''
  const callback = new URL('/oauth/callback', window.location.origin)
  callback.searchParams.set('intent', props.mode === 'register' ? 'register' : 'login')
  callback.searchParams.set('provider', provider)
  callback.searchParams.set('redirect', loginRedirect())
  const start = new URL(`/api/v1/auth/oauth/${provider}/start`, window.location.origin)
  start.searchParams.set('returnUrl', callback.toString())
  window.location.assign(start)
}

const legalRequest = useAsyncData('registration-legal-documents', async () => {
  const [terms, privacy] = await Promise.all([getLegalDocument('terms'), getLegalDocument('privacy')])
  return { terms, privacy }
}, {
  immediate: props.mode === 'register',
})

const normalizedError = (error: unknown) => {
  if (error instanceof ApiError) return error.message
  return 'Не удалось выполнить действие. Попробуйте ещё раз.'
}

const validatePasswords = () => {
  if (password.value.length < 10) {
    errorMessage.value = 'Пароль должен содержать не менее 10 символов.'
    return false
  }
  if (password.value !== passwordConfirm.value) {
    errorMessage.value = 'Пароли не совпадают.'
    return false
  }
  return true
}

const submitLogin = async () => {
  await auth.login(email.value, password.value)
  if (auth.verificationRequired.value) {
    successMessage.value = ''
    errorMessage.value = ''
    return
  }
  await navigateTo(loginRedirect())
}

const continueAsGuest = async () => {
  submitting.value = true
  errorMessage.value = ''
  try {
    await auth.continueAsGuest()
    await navigateTo('/')
  }
  catch (error) {
    errorMessage.value = normalizedError(error)
  }
  finally {
    submitting.value = false
  }
}

const submitRegister = async () => {
  if (!validatePasswords()) return
  if (!accepted.value) {
    errorMessage.value = 'Подтвердите согласие с документами.'
    return
  }
  if (!legalRequest.data.value) {
    errorMessage.value = 'Не удалось получить актуальные версии документов. Обновите их и повторите.'
    return
  }

  await auth.register({
    email: email.value,
    password: password.value,
    passwordConfirmation: passwordConfirm.value,
    accountKind: accountKind.value,
    profile: { displayName: displayName.value.trim() },
    consents: [
      { documentCode: legalRequest.data.value.terms.code, documentVersion: legalRequest.data.value.terms.version },
      { documentCode: legalRequest.data.value.privacy.code, documentVersion: legalRequest.data.value.privacy.version },
    ],
    website: website.value,
  })
  await navigateTo({ path: '/verify-email', query: { email: email.value } })
}

const submitVerification = async () => {
  if (token.value.trim().length < 20) {
    errorMessage.value = 'Ссылка подтверждения повреждена или устарела. Запросите новое письмо.'
    return
  }
  await auth.confirmEmail(token.value.trim())
  successMessage.value = 'Email подтверждён. Теперь можно войти.'
}

const resendVerification = async () => {
  errorMessage.value = ''
  if (!email.value) {
    errorMessage.value = 'Укажите email, на который нужно повторно отправить письмо.'
    return
  }
  submitting.value = true
  try {
    await auth.resendVerification(email.value)
    successMessage.value = 'Если аккаунт существует, новое письмо уже отправлено.'
  }
  catch (error) {
    errorMessage.value = normalizedError(error)
  }
  finally {
    submitting.value = false
  }
}

const submitForgot = async () => {
  await auth.forgotPassword(email.value)
  successMessage.value = 'Если аккаунт существует, письмо для восстановления уже отправлено.'
}

const submitReset = async () => {
  if (!validatePasswords()) return
  if (token.value.trim().length < 20) {
    errorMessage.value = 'Вставьте полный код из письма.'
    return
  }
  await auth.resetPassword(token.value.trim(), password.value)
  await navigateTo({ path: '/login', query: { passwordReset: 'success' } })
}

const submit = async () => {
  errorMessage.value = ''
  successMessage.value = ''
  submitting.value = true
  try {
    if (props.mode === 'login') await submitLogin()
    if (props.mode === 'register') await submitRegister()
    if (props.mode === 'verify') await submitVerification()
    if (props.mode === 'forgot') await submitForgot()
    if (props.mode === 'reset') await submitReset()
  }
  catch (error) {
    errorMessage.value = normalizedError(error)
  }
  finally {
    submitting.value = false
  }
}

onMounted(async () => {
  if (!activatingFromLink.value) return
  await submit()
  activatingFromLink.value = false
  if (successMessage.value) window.history.replaceState({}, '', route.path)
})

watch(verificationRequired, (required) => {
  if (!required) return
  if (!email.value && auth.user.value?.email) email.value = auth.user.value.email
  errorMessage.value = ''
  successMessage.value = ''
}, { immediate: true })
</script>

<template>
  <main class="auth-page">
    <section class="auth-aside" aria-label="О платформе">
      <NuxtLink class="brand auth-brand" to="/" aria-label="Молитва Воина — на главную">
        <span class="brand__mark"><img src="/icons/logo-cross.svg" alt="" width="21" height="28"></span>
        <span class="brand__copy"><strong>Молитва Воина</strong><small>соборное цифровое пространство</small></span>
      </NuxtLink>
      <div>
        <p>Молитва объединяет</p>
        <h2>Одно пространство для общей молитвы и живого общения</h2>
        <span>Ваш пароль не сохраняется во frontend, а сессия продлевается защищённой httpOnly-cookie.</span>
      </div>
    </section>

    <section class="auth-main">
      <div class="auth-card">
        <NuxtLink v-if="!verificationRequired" class="auth-back" to="/">← На главную</NuxtLink>
        <header>
          <p>{{ copy.eyebrow }}</p>
          <h1>{{ copy.title }}</h1>
          <span>{{ copy.description }}</span>
        </header>

        <p v-if="errorMessage" class="form-message form-message--error" role="alert">{{ errorMessage }}</p>
        <p v-if="successMessage" class="form-message form-message--success" role="status">{{ successMessage }}</p>

        <section v-if="['login', 'register'].includes(mode) && !verificationRequired" class="oauth-entry" aria-label="Вход через социальные сети">
          <p>{{ mode === 'register' ? 'Быстрая регистрация' : 'Быстрый вход' }}</p>
          <div v-if="enabledOAuthProviders.length">
            <button
              v-for="provider in enabledOAuthProviders"
              :key="provider.provider"
              type="button"
              :class="`oauth-entry__button oauth-entry__button--${provider.provider}`"
              :disabled="submitting"
              @click="startOAuth(provider.provider)"
            >
              <span aria-hidden="true">{{ provider.provider === 'vk' ? 'VK' : 'Я' }}</span>
              {{ mode === 'register' ? 'Продолжить' : 'Войти' }} через {{ provider.provider === 'vk' ? 'ВКонтакте' : 'Яндекс' }}
            </button>
          </div>
          <small v-else-if="oauthProviders.pending.value">Проверяем доступные способы входа…</small>
          <small v-else>Вход через ВКонтакте и Яндекс временно недоступен.</small>
          <div v-if="enabledOAuthProviders.length" class="oauth-entry__divider"><span>или по email</span></div>
        </section>

        <div v-if="activatingFromLink" class="auth-link-verification" role="status" aria-live="polite">
          <span class="product-spinner" aria-hidden="true" />
          <strong>Подтверждаем адрес электронной почты</strong>
          <span>Проверяем защищённую ссылку. Обычно это занимает несколько секунд.</span>
        </div>

        <form v-if="(!successMessage || mode === 'login') && !verificationRequired && !activatingFromLink && mode !== 'verify'" class="auth-form" @submit.prevent="submit">
          <label v-if="mode === 'register'" class="auth-honeypot" aria-hidden="true">
            <span>Сайт</span><input v-model="website" name="website_url" tabindex="-1" autocomplete="off">
          </label>
          <label v-if="mode === 'register'">
            <span>Как к вам обращаться</span>
            <input v-model="displayName" name="name" autocomplete="name" required maxlength="192" placeholder="Имя и фамилия">
          </label>

          <label v-if="['login', 'register', 'forgot'].includes(mode)">
            <span>Email</span>
            <input v-model.trim="email" name="email" type="email" autocomplete="email" required maxlength="320" placeholder="name@example.ru">
          </label>

          <label v-if="mode === 'register'">
            <span>Тип аккаунта</span>
            <select v-model="accountKind" name="accountKind">
              <option value="LAYPERSON">Мирянин</option>
              <option value="CLERGY">Священнослужитель</option>
              <option value="CHURCH">Храм</option>
            </select>
            <small v-if="accountKind !== 'LAYPERSON'">После подтверждения email аккаунт пройдёт проверку.</small>
          </label>

          <label v-if="mode === 'reset' && !tokenFromLink">
            <span>Код или токен из письма</span>
            <textarea v-model.trim="token" name="token" required rows="3" autocomplete="one-time-code" placeholder="Вставьте код полностью" />
          </label>

          <label v-if="['login', 'register', 'reset'].includes(mode)">
            <span>{{ mode === 'reset' ? 'Новый пароль' : 'Пароль' }}</span>
            <span class="password-field">
              <input v-model="password" name="password" :type="showPassword ? 'text' : 'password'" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'" required :minlength="mode === 'login' ? 1 : 10" maxlength="128">
              <button type="button" :aria-label="showPassword ? 'Скрыть пароль' : 'Показать пароль'" @click="showPassword = !showPassword">{{ showPassword ? 'Скрыть' : 'Показать' }}</button>
            </span>
          </label>

          <label v-if="['register', 'reset'].includes(mode)">
            <span>Повторите пароль</span>
            <input v-model="passwordConfirm" name="passwordConfirm" :type="showPassword ? 'text' : 'password'" autocomplete="new-password" required minlength="10" maxlength="128">
          </label>

          <label v-if="mode === 'register'" class="consent-field">
            <input v-model="accepted" type="checkbox" required>
            <span>Я принимаю <NuxtLink to="/legal/terms" target="_blank">условия использования</NuxtLink> и <NuxtLink to="/legal/privacy" target="_blank">политику конфиденциальности</NuxtLink>.</span>
          </label>

          <div v-if="mode === 'register' && legalRequest.pending.value" class="legal-status" role="status">Получаем актуальные версии документов…</div>
          <div v-else-if="mode === 'register' && legalRequest.error.value" class="legal-status legal-status--error">
            Документы недоступны.
            <button type="button" @click="() => legalRequest.refresh()">Повторить</button>
          </div>

          <button class="auth-submit" type="submit" :disabled="submitting || (mode === 'register' && !legalRequest.data.value)">
            {{ submitting ? 'Подождите…' : mode === 'login' ? 'Войти' : mode === 'register' ? 'Создать аккаунт' : mode === 'forgot' ? 'Отправить письмо' : 'Сменить пароль' }}
          </button>
        </form>

        <section v-if="verificationRequired" class="auth-form auth-verification-form" aria-live="polite">
          <div class="auth-verification-intro">
            <strong>Проверьте почту</strong>
            <span>
              Мы отправили письмо на {{ email }}. Перейдите по ссылке внутри — после этого можно будет войти в личный кабинет.
            </span>
          </div>
        </section>

        <section v-if="mode === 'verify' && !activatingFromLink && !successMessage" class="auth-form auth-verification-form" aria-live="polite">
          <div class="auth-verification-intro">
            <strong>Письмо уже в пути</strong>
            <span v-if="email">Откройте письмо, отправленное на {{ email }}, и перейдите по кнопке подтверждения.</span>
            <span v-else>Откройте письмо от «Молитвы Воина» и перейдите по кнопке подтверждения.</span>
          </div>
        </section>

        <button v-if="mode === 'verify' && !successMessage" class="auth-secondary-action" type="button" :disabled="submitting" @click="resendVerification">Отправить письмо ещё раз</button>

        <div v-if="mode === 'login' && verificationRequired" class="auth-verification-actions">
          <button class="auth-secondary-action" type="button" :disabled="submitting" @click="resendVerification">Отправить письмо подтверждения ещё раз</button>
        </div>

        <div v-if="mode === 'login' && !verificationRequired" class="guest-access">
          <span>или</span>
          <button class="auth-guest-action" type="button" :disabled="submitting" @click="continueAsGuest">Продолжить как гость</button>
          <small>Без аккаунта доступны публичные трансляции, расписание, сообщества и библиотека.</small>
        </div>

        <nav v-if="!verificationRequired" class="auth-links" aria-label="Другие действия">
          <NuxtLink v-if="mode !== 'login'" to="/login">Уже есть аккаунт? Войти</NuxtLink>
          <NuxtLink v-if="mode === 'login'" to="/register">Создать аккаунт</NuxtLink>
          <NuxtLink v-if="mode === 'login'" to="/forgot-password">Забыли пароль?</NuxtLink>
          <NuxtLink v-if="successMessage && ['verify', 'reset'].includes(mode)" to="/login">Перейти ко входу</NuxtLink>
        </nav>
      </div>
    </section>
  </main>
</template>

<style scoped>
.auth-honeypot { position: absolute !important; left: -10000px !important; width: 1px !important; height: 1px !important; overflow: hidden !important; }
</style>

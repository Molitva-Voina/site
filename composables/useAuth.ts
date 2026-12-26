import {
  confirmEmailRequest,
  completeOAuthRegistrationRequest,
  currentUserRequest,
  exchangeOAuthRequest,
  forgotPasswordRequest,
  loginRequest,
  logoutRequest,
  refreshRequest,
  registrationStatusRequest,
  registerRequest,
  resendVerificationRequest,
  resetPasswordRequest,
  updateProfileRequest,
  uploadAvatarRequest,
  type OAuthRegistrationPayload,
  type RegisterPayload,
} from '~/shared/api/auth'
import { ApiError, type CurrentUserDto, type RegistrationStatusDto, type UserProfileDto } from '~/shared/api/types'
import { configureAuthRecovery, configureAuthRequired, configureRateLimitNotice } from '~/shared/api/client'

const guestStorageKey = 'molitva-guest-mode'
let bootstrapPromise: Promise<CurrentUserDto | null> | null = null

export const useAuth = () => {
  const authRequired = useAuthRequired()
  const rateLimitNotice = useRateLimitNotice()
  const accessToken = useState<string | null>('auth-access-token', () => null)
  const user = useState<CurrentUserDto | null>('auth-user', () => null)
  const registrationStatus = useState<RegistrationStatusDto | null>('auth-registration-status', () => null)
  const bootstrapped = useState('auth-bootstrapped', () => false)
  const bootstrapPending = useState('auth-bootstrap-pending', () => false)
  const bootstrapError = useState<string | null>('auth-bootstrap-error', () => null)
  const pending = useState('auth-pending', () => false)
  const guest = useState('auth-guest', () => false)

  const clearAuth = () => {
    accessToken.value = null
    user.value = null
    registrationStatus.value = null
  }

  const setGuest = (value: boolean) => {
    guest.value = value
    if (import.meta.client) {
      if (value) sessionStorage.setItem(guestStorageKey, '1')
      else sessionStorage.removeItem(guestStorageKey)
    }
  }

  const hydrateSession = async (token: string, recoverAuth = true) => {
    const [currentUser, registration] = await Promise.all([
      currentUserRequest(token, recoverAuth),
      registrationStatusRequest(token, recoverAuth),
    ])
    user.value = currentUser
    registrationStatus.value = registration
    setGuest(false)
    return currentUser
  }

  const refresh = async () => {
    const token = await refreshRequest()
    accessToken.value = token.accessToken
    return await hydrateSession(token.accessToken)
  }

  configureAuthRecovery(async () => {
    try {
      const token = await refreshRequest()
      accessToken.value = token.accessToken
      // Do not wait on the current refresh promise if a fresh token is rejected.
      await hydrateSession(token.accessToken, false)
      return token.accessToken
    }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearAuth()
        setGuest(true)
        bootstrapped.value = true
        return null
      }
      // A network outage is not a rejected refresh cookie.
      throw error
    }
  })

  configureAuthRequired((anonymous) => {
    // Landing cards, the public CMS and assets also make unauthenticated requests.
    if (anonymous && (accessToken.value || !bootstrapped.value)) return
    clearAuth()
    setGuest(true)
    bootstrapped.value = true
    authRequired.requireAuth({ reason: 'Сессия истекла. Войдите снова, чтобы продолжить действие.' })
  })

  configureRateLimitNotice((retryAfterSeconds) => {
    rateLimitNotice.show({ guest: !accessToken.value, retryAfterSeconds })
  })

  const bootstrap = async () => {
    if (bootstrapped.value || import.meta.server) return user.value
    if (bootstrapPromise) return await bootstrapPromise
    bootstrapPromise = (async () => {
      bootstrapPending.value = true
      bootstrapError.value = null
      guest.value = sessionStorage.getItem(guestStorageKey) === '1'
      if (guest.value) {
        bootstrapped.value = true
        return null
      }
      try {
        const currentUser = await refresh()
        bootstrapped.value = true
        return currentUser
      }
      catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          clearAuth()
          setGuest(true)
          bootstrapped.value = true
          return null
        }
        bootstrapError.value = error instanceof Error ? error.message : 'Не удалось восстановить сессию'
        return null
      }
      finally {
        bootstrapPending.value = false
      }
    })().finally(() => {
      bootstrapPromise = null
    })
    return await bootstrapPromise
  }

  const login = async (email: string, password: string) => {
    pending.value = true
    try {
      const token = await loginRequest(email, password)
      accessToken.value = token.accessToken
      const currentUser = await hydrateSession(token.accessToken)
      bootstrapped.value = true
      bootstrapError.value = null
      return currentUser
    }
    catch (error) {
      clearAuth()
      throw error
    }
    finally {
      pending.value = false
    }
  }

  const register = async (payload: RegisterPayload) => {
    pending.value = true
    try {
      await registerRequest(payload)
    }
    finally {
      pending.value = false
    }
  }

  const oauthLogin = async (flowCode: string) => {
    pending.value = true
    try {
      const token = await exchangeOAuthRequest(flowCode)
      accessToken.value = token.accessToken
      const currentUser = await hydrateSession(token.accessToken)
      bootstrapped.value = true
      bootstrapError.value = null
      return currentUser
    }
    catch (error) {
      clearAuth()
      throw error
    }
    finally {
      pending.value = false
    }
  }

  const oauthRegister = async (flowToken: string, payload: OAuthRegistrationPayload) => {
    pending.value = true
    user.value = null
    registrationStatus.value = null
    try {
      const token = await completeOAuthRegistrationRequest(flowToken, payload)
      accessToken.value = token.accessToken
      try {
        return await hydrateSession(token.accessToken)
      }
      catch (error) {
        const registration = await registrationStatusRequest(token.accessToken).catch(() => null)
        if (!registration) {
          clearAuth()
          throw error
        }
        registrationStatus.value = registration
        return null
      }
    }
    catch (error) {
      if (!registrationStatus.value) clearAuth()
      throw error
    }
    finally {
      pending.value = false
    }
  }

  const logout = async () => {
    try {
      await logoutRequest(accessToken.value)
    }
    finally {
      clearAuth()
      setGuest(true)
      bootstrapped.value = true
    }
  }

  const updateProfile = async (profile: Partial<UserProfileDto>) => {
    if (!accessToken.value || !user.value) throw new Error('Требуется вход в аккаунт')
    pending.value = true
    try {
      const updated = await updateProfileRequest(accessToken.value, profile)
      user.value = { ...user.value, profile: updated }
      return updated
    }
    finally {
      pending.value = false
    }
  }

  const uploadAvatar = async (file: File) => {
    if (!accessToken.value || !user.value) throw new Error('Требуется вход в аккаунт')
    pending.value = true
    try {
      const profile = await uploadAvatarRequest(accessToken.value, file)
      user.value = { ...user.value, profile }
      return profile
    }
    finally {
      pending.value = false
    }
  }

  const resetPassword = async (token: string, password: string) => {
    await resetPasswordRequest(token, password)
    clearAuth()
    setGuest(false)
    bootstrapped.value = false
  }

  const continueAsGuest = async () => {
    clearAuth()
    setGuest(true)
    bootstrapped.value = true
    bootstrapError.value = null
  }

  const awaitingModeration = computed(() => Boolean(
    accessToken.value
    && user.value
    && registrationStatus.value?.emailVerified
    && registrationStatus.value.status === 'PENDING'
    && registrationStatus.value.review?.status === 'PENDING',
  ))

  return {
    accessToken: readonly(accessToken),
    user: readonly(user),
    registrationStatus: readonly(registrationStatus),
    authenticated: computed(() => Boolean(accessToken.value && user.value && registrationStatus.value?.emailVerified)),
    verificationRequired: computed(() => Boolean(accessToken.value && user.value && registrationStatus.value && !registrationStatus.value.emailVerified)),
    awaitingModeration,
    guest: readonly(guest),
    pending: readonly(pending),
    bootstrapped: readonly(bootstrapped),
    bootstrapPending: readonly(bootstrapPending),
    bootstrapError: readonly(bootstrapError),
    bootstrap,
    login,
    register,
    oauthLogin,
    oauthRegister,
    logout,
    continueAsGuest,
    refresh,
    updateProfile,
    uploadAvatar,
    confirmEmail: confirmEmailRequest,
    resendVerification: resendVerificationRequest,
    forgotPassword: forgotPasswordRequest,
    resetPassword,
  }
}

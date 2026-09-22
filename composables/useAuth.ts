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
  type OAuthRegistrationPayload,
  type RegisterPayload,
} from '~/shared/api/auth'
import type { CurrentUserDto, RegistrationStatusDto, UserProfileDto } from '~/shared/api/types'
import { configureAuthRecovery } from '~/shared/api/client'

const guestStorageKey = 'molitva-guest-mode'

export const useAuth = () => {
  const accessToken = useState<string | null>('auth-access-token', () => null)
  const user = useState<CurrentUserDto | null>('auth-user', () => null)
  const registrationStatus = useState<RegistrationStatusDto | null>('auth-registration-status', () => null)
  const bootstrapped = useState('auth-bootstrapped', () => false)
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

  const hydrateSession = async (token: string) => {
    const [currentUser, registration] = await Promise.all([
      currentUserRequest(token),
      registrationStatusRequest(token),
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
      await hydrateSession(token.accessToken)
      return token.accessToken
    }
    catch {
      clearAuth()
      return null
    }
  })

  const bootstrap = async () => {
    if (bootstrapped.value || import.meta.server) return user.value
    bootstrapped.value = true
    guest.value = sessionStorage.getItem(guestStorageKey) === '1'
    if (guest.value) return null
    try {
      return await refresh()
    }
    catch {
      clearAuth()
      return null
    }
  }

  const login = async (email: string, password: string) => {
    pending.value = true
    try {
      const token = await loginRequest(email, password)
      accessToken.value = token.accessToken
      return await hydrateSession(token.accessToken)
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
      return await hydrateSession(token.accessToken)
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
      setGuest(false)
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

  const resetPassword = async (token: string, password: string) => {
    await resetPasswordRequest(token, password)
    clearAuth()
    setGuest(false)
    bootstrapped.value = false
  }

  const continueAsGuest = async () => {
    clearAuth()
    setGuest(true)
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
    bootstrap,
    login,
    register,
    oauthLogin,
    oauthRegister,
    logout,
    continueAsGuest,
    refresh,
    updateProfile,
    confirmEmail: confirmEmailRequest,
    resendVerification: resendVerificationRequest,
    forgotPassword: forgotPasswordRequest,
    resetPassword,
  }
}

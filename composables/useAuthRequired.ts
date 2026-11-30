export interface AuthRequiredOptions {
  reason?: string
  redirect?: string
  action?: string
}

interface AuthRequiredState {
  open: boolean
  reason: string
  redirect: string
  action: string
}

let returnFocus: HTMLElement | null = null

const safeRedirect = (value: string) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
  ? value
  : '/'

export const useAuthRequired = () => {
  const route = useRoute()
  const state = useState<AuthRequiredState>('auth-required-dialog', () => ({
    open: false,
    reason: '',
    redirect: '/',
    action: '',
  }))

  const requireAuth = (options: AuthRequiredOptions = {}) => {
    if (import.meta.client && document.activeElement instanceof HTMLElement) returnFocus = document.activeElement
    state.value = {
      open: true,
      reason: options.reason || 'Чтобы выполнить это действие, войдите или зарегистрируйтесь. Без аккаунта доступен только просмотр.',
      redirect: safeRedirect(options.redirect || route.fullPath || '/'),
      action: options.action || '',
    }
  }

  const dismiss = async (restoreFocus = true) => {
    state.value = { ...state.value, open: false }
    if (restoreFocus && returnFocus) {
      const target = returnFocus
      returnFocus = null
      await nextTick()
      target.focus()
    }
    else if (!restoreFocus) returnFocus = null
  }

  const loginTarget = computed(() => `/?login=1&redirect=${encodeURIComponent(state.value.redirect)}`)
  const registerTarget = computed(() => `/?register=1&redirect=${encodeURIComponent(state.value.redirect)}`)

  return { state, requireAuth, dismiss, loginTarget, registerTarget }
}

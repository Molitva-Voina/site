interface RateLimitNoticeOptions {
  guest: boolean
  retryAfterSeconds: number
}

interface RateLimitNoticeState {
  open: boolean
  guest: boolean
  retryUntil: number
  redirect: string
}

let returnFocus: HTMLElement | null = null

const safeRedirect = (value: string) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
  ? value
  : '/'

export const useRateLimitNotice = () => {
  const route = useRoute()
  const state = useState<RateLimitNoticeState>('rate-limit-notice', () => ({
    open: false,
    guest: true,
    retryUntil: 0,
    redirect: '/',
  }))

  const show = ({ guest, retryAfterSeconds }: RateLimitNoticeOptions) => {
    if (route.query.login === '1' || route.query.register === '1') return
    if (import.meta.client && document.activeElement instanceof HTMLElement) returnFocus = document.activeElement
    state.value = {
      open: true,
      guest,
      retryUntil: Math.max(state.value.retryUntil, Date.now() + Math.max(1, retryAfterSeconds) * 1000),
      redirect: safeRedirect(route.fullPath || '/'),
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

  return { state, show, dismiss, loginTarget, registerTarget }
}

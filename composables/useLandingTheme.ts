export type LandingTheme = 'dark' | 'warm'

export const useLandingTheme = () => {
  const colorMode = useColorMode()
  const mounted = useState('landing-theme-mounted', () => false)
  onMounted(() => {
    mounted.value = true
  })
  // The stored browser preference is unavailable during SSR. Keep the first
  // client render identical to the server, then apply it after hydration.
  const theme = computed<LandingTheme>(() => mounted.value && colorMode.value === 'warm' ? 'warm' : 'dark')

  const setTheme = (nextTheme: LandingTheme) => {
    colorMode.preference = nextTheme
  }

  const toggleTheme = () => {
    setTheme(theme.value === 'dark' ? 'warm' : 'dark')
  }

  return {
    theme,
    isWarm: computed(() => theme.value === 'warm'),
    setTheme,
    toggleTheme,
  }
}

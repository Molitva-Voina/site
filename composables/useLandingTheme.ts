export type LandingTheme = 'dark' | 'warm'

export const useLandingTheme = () => {
  const colorMode = useColorMode()
  const theme = computed<LandingTheme>(() => colorMode.value === 'warm' ? 'warm' : 'dark')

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

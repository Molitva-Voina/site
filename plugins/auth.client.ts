export default defineNuxtPlugin(() => {
  const { bootstrap, bootstrapped } = useAuth()

  const retryBootstrap = () => {
    if (!bootstrapped.value) void bootstrap()
  }

  onNuxtReady(() => {
    retryBootstrap()
    window.addEventListener('online', retryBootstrap)
    window.addEventListener('focus', retryBootstrap)
  })
})

export default defineNuxtPlugin(() => {
  const { bootstrap } = useAuth()

  onNuxtReady(() => {
    void bootstrap()
  })
})

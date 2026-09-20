export default defineNuxtPlugin(async () => {
  await useAuth().bootstrap()
})

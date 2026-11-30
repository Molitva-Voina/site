<script setup lang="ts">
import { trapDialogFocus } from '~/utils/dialog-focus'

const dialog = ref<HTMLDialogElement | null>(null)
const now = ref(Date.now())
const { state, dismiss, loginTarget, registerTarget } = useRateLimitNotice()
let timer: ReturnType<typeof setInterval> | undefined

const remainingSeconds = computed(() => Math.max(0, Math.ceil((state.value.retryUntil - now.value) / 1000)))
const countdown = computed(() => remainingSeconds.value
  ? `Повторить запрос можно через ${remainingSeconds.value} сек.`
  : 'Ограничение снято — запрос можно повторить.')

const close = async () => {
  dialog.value?.close()
  await dismiss()
}

const continueToAuth = async () => {
  dialog.value?.close()
  await dismiss(false)
}

const onBackdrop = (event: MouseEvent) => {
  if (event.target === dialog.value) void close()
}

const onKeydown = (event: KeyboardEvent) => trapDialogFocus(event, dialog.value)

const syncDialog = async () => {
  now.value = Date.now()
  await nextTick()
  const element = dialog.value
  if (!element) return
  if (state.value.open && !element.open) {
    element.showModal()
    await nextTick()
    element.querySelector<HTMLElement>('[data-rate-limit-primary]')?.focus()
  }
  else if (!state.value.open && element.open) element.close()
}

// Watch the full state reference so repeated notices also re-synchronise an
// already-open state. The mounted sync covers a notice raised before the
// dialog ref exists during hydration.
watch(state, () => { void syncDialog() }, { immediate: true, flush: 'post' })

onMounted(() => {
  timer = setInterval(() => { now.value = Date.now() }, 1000)
  void syncDialog()
})
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
</script>

<template>
  <dialog
    ref="dialog"
    class="auth-required-dialog rate-limit-dialog"
    aria-labelledby="rate-limit-title"
    aria-describedby="rate-limit-description"
    @cancel.prevent="close"
    @click="onBackdrop"
    @keydown="onKeydown"
  >
    <section>
      <button class="auth-required-dialog__close" type="button" aria-label="Закрыть" @click="close">×</button>
      <span class="auth-required-dialog__mark" aria-hidden="true">⌛</span>
      <p>слишком много запросов</p>
      <h2 id="rate-limit-title">Небольшая пауза</h2>
      <p v-if="state.guest" id="rate-limit-description">
        Лимит гостевого просмотра исчерпан. Войдите или зарегистрируйтесь — для авторизованных пользователей лимит значительно выше.
      </p>
      <p v-else id="rate-limit-description">Вы отправляете запросы слишком часто. Подождите немного и повторите попытку.</p>
      <strong class="rate-limit-dialog__countdown" aria-live="polite">{{ countdown }}</strong>
      <div v-if="state.guest" class="auth-required-dialog__actions">
        <NuxtLink data-rate-limit-primary class="app-button app-button--primary" :to="loginTarget" @click="continueToAuth">Войти</NuxtLink>
        <NuxtLink class="app-button app-button--secondary" :to="registerTarget" @click="continueToAuth">Зарегистрироваться</NuxtLink>
        <button class="app-button app-button--ghost" type="button" @click="close">Закрыть</button>
      </div>
      <button v-else data-rate-limit-primary class="app-button app-button--primary" type="button" @click="close">Понятно</button>
    </section>
  </dialog>
</template>

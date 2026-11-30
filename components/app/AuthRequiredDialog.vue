<script setup lang="ts">
import { trapDialogFocus } from '~/utils/dialog-focus'

const dialog = ref<HTMLDialogElement | null>(null)
const { state, dismiss, loginTarget, registerTarget } = useAuthRequired()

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

watch(() => state.value.open, async (open) => {
  await nextTick()
  if (open && dialog.value && !dialog.value.open) {
    dialog.value.showModal()
    await nextTick()
    dialog.value.querySelector<HTMLElement>('[data-auth-primary]')?.focus()
  }
  else if (!open && dialog.value?.open) dialog.value.close()
}, { immediate: true })
</script>

<template>
  <dialog
    ref="dialog"
    class="auth-required-dialog"
    aria-labelledby="auth-required-title"
    aria-describedby="auth-required-description"
    @cancel.prevent="close"
    @click="onBackdrop"
    @keydown="onKeydown"
  >
    <section>
      <button class="auth-required-dialog__close" type="button" aria-label="Закрыть" @click="close">×</button>
      <span class="auth-required-dialog__mark" aria-hidden="true">☦</span>
      <p>доступ к действию</p>
      <h2 id="auth-required-title">Требуется авторизация</h2>
      <p id="auth-required-description">{{ state.reason }}</p>
      <div class="auth-required-dialog__actions">
        <NuxtLink data-auth-primary class="app-button app-button--primary" :to="loginTarget" @click="continueToAuth">Войти</NuxtLink>
        <NuxtLink class="app-button app-button--secondary" :to="registerTarget" @click="continueToAuth">Зарегистрироваться</NuxtLink>
        <button class="app-button app-button--ghost" type="button" @click="close">Отмена</button>
      </div>
    </section>
  </dialog>
</template>

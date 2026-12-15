<script setup lang="ts">
const props = defineProps<{
  allowComments: boolean
  settingsPending: boolean
  settingsSaveVersion: number
  actionError: string
}>()
const emit = defineEmits<{
  close: []
  saveSettings: [payload: { allowComments: boolean, autoPrayerSchedule?: boolean }]
}>()
const settingsDialog = ref<HTMLDialogElement | null>(null)
const close = () => {
  if (!props.settingsPending) emit('close')
}
watch(() => props.settingsSaveVersion, () => emit('close'))
onBeforeUnmount(() => settingsDialog.value?.close())

const settingsForm = reactive({ allowComments: props.allowComments })
onMounted(() => settingsDialog.value?.showModal())

const submitSettings = () => {
  if (!props.settingsPending) emit('saveSettings', { allowComments: settingsForm.allowComments })
}
</script>

<template>
  <dialog ref="settingsDialog" @cancel.prevent="close" class="product-dialog community-settings-dialog" aria-labelledby="community-settings-title">
    <form class="product-form community-settings-form" @submit.prevent="submitSettings">
      <header>
        <div>
          <p>настройки сообщества</p>
          <h2 id="community-settings-title">Общение и молитвы</h2>
        </div>
        <button type="button" aria-label="Закрыть" :disabled="props.settingsPending" @click="close">×</button>
      </header>
      <label class="community-setting-option">
        <input v-model="settingsForm.allowComments" type="checkbox">
        <span><strong>Разрешить комментарии</strong><small>Участники смогут оставлять новые комментарии под публикациями сообщества.</small></span>
      </label>

      <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
      <footer>
        <AppButton variant="secondary" :disabled="props.settingsPending" @click="close">Отмена</AppButton>
        <AppButton type="submit" :disabled="props.settingsPending">{{ props.settingsPending ? 'Сохраняем…' : 'Сохранить' }}</AppButton>
      </footer>
    </form>
  </dialog>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
  path: string
  title: string
  label?: string
}>(), { label: 'Поделиться' })

const feedback = ref('')
let feedbackTimer: ReturnType<typeof setTimeout> | undefined

const announce = (message: string) => {
  feedback.value = message
  if (feedbackTimer) clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => { feedback.value = '' }, 2500)
}

const share = async () => {
  if (!import.meta.client) return
  const url = new URL(props.path, window.location.origin).toString()
  const shareData = { title: props.title, url }
  const shareApi = (navigator as Navigator & { share?: (data: ShareData) => Promise<void> }).share
  const useNativeShare = typeof shareApi === 'function' && window.matchMedia('(pointer: coarse)').matches
  if (useNativeShare) {
    try {
      await shareApi.call(navigator, shareData)
      announce('Ссылка отправлена')
      return
    }
    catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  await navigator.clipboard.writeText(url)
  announce('Ссылка скопирована')
}

onBeforeUnmount(() => {
  if (feedbackTimer) clearTimeout(feedbackTimer)
})
</script>

<template>
  <span class="share-link-button">
    <AppButton type="button" variant="secondary" @click="share">↗ {{ props.label }}</AppButton>
    <span v-if="feedback" class="share-link-button__feedback" role="status">{{ feedback }}</span>
  </span>
</template>

<style scoped>
.share-link-button { position: relative; display: inline-flex; }
.share-link-button__feedback { position: absolute; z-index: 4; right: 0; bottom: calc(100% + .45rem); width: max-content; max-width: 220px; padding: .45rem .65rem; border-radius: .65rem; background: #16294f; color: #fff; box-shadow: 0 8px 22px rgba(22, 41, 79, .2); font-size: .78rem; }
</style>

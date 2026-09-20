<script setup lang="ts">
const props = withDefaults(defineProps<{
  src?: string | null
  fallback: string
  alt: string
  width: number
  height: number
  loading?: 'eager' | 'lazy'
}>(), {
  src: null,
  loading: 'lazy',
})

const currentSrc = ref('')
const loaded = ref(false)
const fallbackApplied = ref(false)

const reset = () => {
  loaded.value = false
  fallbackApplied.value = false
  currentSrc.value = typeof props.src === 'string' && props.src.trim()
    ? props.src.trim()
    : props.fallback
}

watch([() => props.src, () => props.fallback], reset, { immediate: true })

const handleError = () => {
  if (!fallbackApplied.value && currentSrc.value !== props.fallback) {
    fallbackApplied.value = true
    loaded.value = false
    currentSrc.value = props.fallback
    return
  }
  loaded.value = true
}
</script>

<template>
  <span
    class="landing-media"
    :class="{ 'landing-media--loaded': loaded }"
    :aria-busy="!loaded"
  >
    <span v-if="!loaded" class="landing-media__loader" aria-hidden="true" />
    <img
      :src="currentSrc"
      :alt="alt"
      :width="width"
      :height="height"
      :loading="loading"
      decoding="async"
      @load="loaded = true"
      @error="handleError"
    >
  </span>
</template>

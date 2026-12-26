<script setup lang="ts">
import { optimizeImage } from '~/shared/landing/optimize-image'

defineProps<{ src: string, label: string, custom: boolean, reset: string }>()
const emit = defineEmits<{ select: [id: string | null], uploading: [value: boolean] }>()
const editor = useLandingEditor()
const input = ref<HTMLInputElement | null>(null)
const loading = ref(false)
const error = ref('')

async function upload(event: Event) {
  const field = event.target as HTMLInputElement
  const file = field.files?.[0]
  field.value = ''
  if (!file || loading.value) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10_000_000) {
    error.value = 'Выберите изображение JPG, PNG или WebP размером до 10 МБ.'
    return
  }
  error.value = ''
  loading.value = true
  emit('uploading', true)
  try {
    const optimized = await optimizeImage(file).catch(() => { throw new Error('Не удалось прочитать изображение.') })
    const asset = await editor.uploadImage(optimized)
    emit('select', String(asset.id))
  }
  catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Не удалось загрузить икону.'
  }
  finally {
    loading.value = false
    emit('uploading', false)
  }
}
</script>

<template>
  <div class="icon-picker">
    <img :src="src" :alt="label" width="56" height="76">
    <div>
      <input ref="input" type="file" accept="image/jpeg,image/png,image/webp" hidden :aria-label="label" @change="upload">
      <button type="button" class="pick" :disabled="loading" @click="input?.click()">{{ loading ? 'Загружаем…' : 'Выбрать икону' }}</button>
      <button v-if="custom" type="button" :disabled="loading" @click="error = ''; emit('select', null)">{{ reset }}</button>
      <small v-if="error" role="alert">{{ error }}</small>
      <small v-else>JPG, PNG или WebP до 10 МБ</small>
    </div>
  </div>
</template>

<style scoped>
.icon-picker { display: flex; align-items: center; gap: 16px; }
.icon-picker img { flex: none; object-fit: contain; background: #f5f4f9; border-radius: 6px; }
.icon-picker button { background: transparent; padding: 6px 0; margin-right: 14px; cursor: pointer; font: inherit; font-size: 13px; color: var(--primary); border: none; }
.icon-picker .pick { font-weight: 700; }
.icon-picker small { display: block; color: #53607b; font-size: 12px; }
.icon-picker [role=alert] { color: #a22a28; }
</style>

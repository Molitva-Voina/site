<script setup lang="ts">
import { getLegalDocument } from '~/shared/api/landing'
import type { LegalDocumentDto } from '~/shared/api/types'

const props = defineProps<{
  open: boolean
  type: 'privacy' | 'terms'
}>()

const emit = defineEmits<{ close: [] }>()

const title = computed(() => props.type === 'privacy' ? 'Политика конфиденциальности' : 'Пользовательское соглашение')
const dialog = ref<HTMLDialogElement>()
const document = ref<LegalDocumentDto | null>(null)
const pending = ref(false)
const errorMessage = ref('')

const load = async () => {
  if (!props.open) return
  pending.value = true
  errorMessage.value = ''
  document.value = null
  try {
    document.value = await getLegalDocument(props.type)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить документ'
  }
  finally {
    pending.value = false
  }
}

const effectiveDate = computed(() => {
  if (!document.value?.effectiveAt) return ''
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(document.value.effectiveAt))
})

watch(() => props.open, (open) => {
  if (!dialog.value) return
  if (open && !dialog.value.open) dialog.value.showModal()
  if (!open && dialog.value.open) dialog.value.close()
}, { immediate: true, flush: 'post' })

watch(() => [props.open, props.type] as const, ([open]) => {
  if (open) void load()
}, { immediate: true })

onMounted(() => {
  const element = dialog.value
  if (!element) return
  if (props.open && !element.open) element.showModal()
})
</script>

<template>
  <dialog ref="dialog" class="legal-dialog" @cancel.prevent="emit('close')" @close="emit('close')">
    <div class="legal-dialog__header">
      <div>
        <p class="eyebrow">Юридический документ</p>
        <h2>{{ title }}</h2>
        <span v-if="document">Версия {{ document.version }}<template v-if="effectiveDate"> · действует с {{ effectiveDate }}</template></span>
        <span v-else>Опубликованная версия документа</span>
      </div>
      <button type="button" aria-label="Закрыть" @click="emit('close')">×</button>
    </div>
    <div class="legal-dialog__content">
      <p v-if="pending" role="status">Загружаем документ…</p>
      <div v-else-if="document" v-html="document.body" />
      <div v-else class="landing-section-state landing-section-state--error" role="alert">
        <p>{{ errorMessage || 'Документ временно недоступен.' }}</p>
        <button type="button" @click="load">Повторить</button>
      </div>
      <NuxtLink :to="`/legal/${props.type}`">Открыть документ на отдельной странице</NuxtLink>
    </div>
  </dialog>
</template>

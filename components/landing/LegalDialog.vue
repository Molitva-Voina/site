<script setup lang="ts">
const props = defineProps<{
  open: boolean
  type: 'privacy' | 'terms'
}>()

const emit = defineEmits<{ close: [] }>()

const title = computed(() => props.type === 'privacy' ? 'Политика конфиденциальности' : 'Пользовательское соглашение')
const dialog = ref<HTMLDialogElement>()

watch(() => props.open, (open) => {
  if (!dialog.value) return
  if (open && !dialog.value.open) dialog.value.showModal()
  if (!open && dialog.value.open) dialog.value.close()
}, { immediate: true, flush: 'post' })

onMounted(() => {
  const element = dialog.value
  if (!element) return
  element.addEventListener('close', () => emit('close'))
  if (props.open && !element.open) element.showModal()
})
</script>

<template>
  <dialog ref="dialog" class="legal-dialog" @cancel.prevent="emit('close')">
    <div class="legal-dialog__header">
      <div>
        <p class="eyebrow">Юридический документ</p>
        <h2>{{ title }}</h2>
        <span>Версия будет загружаться из Content Service</span>
      </div>
      <button type="button" aria-label="Закрыть" @click="emit('close')">×</button>
    </div>
    <div class="legal-dialog__content">
      <p>На текущем этапе подготовлена доступная оболочка документа. После подключения Content Service здесь будет отображаться опубликованная версия с датой вступления в силу.</p>
      <p>Прямой URL и серверная загрузка документа входят в следующий интеграционный этап.</p>
    </div>
  </dialog>
</template>

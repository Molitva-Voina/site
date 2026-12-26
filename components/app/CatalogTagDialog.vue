<script setup lang="ts">
import type { TagEdit } from '~/composables/useTagEditor'

const dialog = ref<HTMLDialogElement>()
const titleId = useId()
const draft = ref<number[]>([])
const editing = shallowRef<TagEdit>()
const error = ref('')
const saving = ref(false)
const { pending, failed, tags } = useCatalogTags()
const mandatory = computed(() => Boolean(editing.value && !validTags(editing.value.ids)))
const unavailable = computed(() => Boolean(error.value || (failed.value && !tags.value.length)
  || (!pending.value && !tags.value.length)))
const locked = computed(() => saving.value || (mandatory.value && !unavailable.value))
const router = useRouter()
let unguard: (() => void) | undefined
let resolve: ((saved: boolean) => void) | undefined

function finish(saved = false) {
  unguard?.()
  unguard = undefined
  dialog.value?.close()
  editing.value = undefined
  resolve?.(saved)
  resolve = undefined
}
function open(edit: TagEdit) {
  if (!dialog.value || editing.value) return Promise.resolve(false)
  editing.value = edit
  draft.value = [...(edit.ids ?? [])]
  error.value = ''
  unguard = router.beforeEach(() => !locked.value)
  dialog.value.showModal()
  return new Promise<boolean>(done => { resolve = done })
}
async function submit() {
  if (!editing.value || saving.value || !validTags(draft.value)) return
  saving.value = true
  error.value = ''
  try {
    await editing.value.save([...draft.value])
    finish(true)
  }
  catch (e) { error.value = e instanceof Error ? e.message : 'Не удалось сохранить теги. Попробуйте ещё раз.' }
  finally { saving.value = false }
}
onBeforeUnmount(() => finish())
defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="product-dialog tag-editor" :aria-labelledby="titleId" @cancel.prevent="!locked && finish()">
    <form class="product-form" @submit.prevent="submit">
      <header><h2 :id="titleId">{{ mandatory ? 'Сначала выберите тег' : 'Изменить теги' }}</h2></header>
      <strong class="tag-name">{{ editing?.title }}</strong>
      <p v-if="mandatory">Чтобы продолжить, выберите и сохраните хотя бы один тег.</p>
      <CatalogTagPicker v-model="draft" :disabled="saving" :hide-hint="mandatory" />
      <p v-if="error" class="product-message product-message--error" role="alert">{{ error }}</p>
      <footer>
        <AppButton v-if="!locked" variant="secondary" @click="finish()">Отмена</AppButton>
        <AppButton type="submit" :disabled="saving || !validTags(draft)">{{ saving ? 'Сохраняем…' : 'Сохранить теги' }}</AppButton>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.tag-editor { width: min(460px, calc(100vw - 28px)); }
.tag-name { overflow-wrap: anywhere; }
.tag-editor p { margin: 0; line-height: 1.5; }
</style>

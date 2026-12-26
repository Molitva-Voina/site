<script setup lang="ts">
import { saveMiracleTags } from '~/shared/api/community'
import type { MiracleDto } from '~/shared/api/types'

const props = defineProps<{ story: MiracleDto, disabled?: boolean }>()
const emit = defineEmits<{ saved: [ids: number[]] }>()
const { accessToken } = useAuth()
const { canModerateMiracles } = useProductAccess()
const editing = ref(false)
const draft = ref<number[]>([])
const saving = ref(false)
const error = ref('')
function edit() {
  draft.value = [...(props.story.tagIds ?? [])]
  error.value = ''
  editing.value = true
}
async function save() {
  if (!accessToken.value || !canModerateMiracles.value || saving.value || props.disabled) return
  saving.value = true
  error.value = ''
  try {
    const { tagIds } = await saveMiracleTags(accessToken.value, props.story.id, draft.value)
    editing.value = false
    emit('saved', tagIds)
  }
  catch { error.value = 'Не удалось сохранить теги. Попробуйте ещё раз.' }
  finally { saving.value = false }
}
</script>

<template>
  <div v-if="canModerateMiracles || story.tagIds?.length" class="miracle-tags">
    <template v-if="canModerateMiracles && editing">
      <CatalogTagPicker v-model="draft" :disabled="saving || disabled"/>
      <div class="miracle-tags-actions">
        <AppButton :disabled="saving || disabled" @click="save">{{ saving ? 'Сохраняем…' : 'Сохранить теги' }}</AppButton>
        <AppButton variant="secondary" :disabled="saving" @click="editing = false">Отмена</AppButton>
      </div>
      <span v-if="error" role="alert">{{ error }}</span>
    </template>
    <template v-else>
      <CatalogTagLabels :ids="story.tagIds" />
      <AppButton v-if="canModerateMiracles" :disabled="disabled" variant="secondary" @click="edit">Изменить теги</AppButton>
    </template>
  </div>
</template>

<style scoped>
.miracle-tags { display: grid; gap: .6rem; padding-block: .5rem; }
.miracle-tags-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
</style>

<script setup lang="ts">
import { saveMiracleTags } from '~/shared/api/community'
import type { MiracleDto } from '~/shared/api/types'

const props = defineProps<{ story: MiracleDto, disabled?: boolean }>()
const emit = defineEmits<{ saved: [ids: number[]] }>()
const { accessToken } = useAuth()
const { canModerateMiracles } = useProductAccess()
const tagEditor = useTagEditor()
function edit() {
  if (!accessToken.value || !canModerateMiracles.value || props.disabled) return
  void tagEditor.value?.open({
    title: props.story.title,
    ids: props.story.tagIds,
    save: async ids => {
      const { tagIds } = await saveMiracleTags(accessToken.value!, props.story.id, ids)
      emit('saved', tagIds)
    },
  })
}
</script>

<template>
  <div v-if="canModerateMiracles || story.tagIds?.length" class="miracle-tags">
    <CatalogTagLabels :ids="story.tagIds" />
    <template v-if="canModerateMiracles">
      <AppButton :disabled="disabled" variant="secondary" @click="edit">Изменить теги</AppButton>
      <CatalogTagDialog ref="tagEditor" />
    </template>
  </div>
</template>

<style scoped>
.miracle-tags { display: grid; gap: .6rem; padding-block: .5rem; }
</style>

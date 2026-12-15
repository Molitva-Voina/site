<script setup lang="ts">
import { prayerCategoryOptions } from '~/shared/prayer-categories'
import { getPrayerCategories, getPrayerCategoryPage } from '~/shared/api/prayer-catalog'
import type { PrayerCategoryDto } from '~/shared/api/types'

type Choice = { id: string, name: string }
const prayer = defineModel<Choice | null>({ required: true })
const choosing = ref(false)
const categories = ref<PrayerCategoryDto[]>([])
const category = ref('')
const choices = ref<Choice[]>([])
const categoryOptions = computed(() => prayerCategoryOptions(categories.value))
const prayerOptions = computed(() => choices.value.map(item => ({ value: item.id, label: item.name })))
const pending = ref(false)
const error = ref('')
let request = 0

const open = async () => {
  choosing.value = true
  if (pending.value || categories.value.length) return
  pending.value = true
  error.value = ''
  try {
    categories.value = await getPrayerCategories()
  }
  catch {
    error.value = 'Не удалось загрузить категории молитв.'
  }
  finally {
    pending.value = false
  }
}

const loadCategory = async (slug: string) => {
  if (slug === category.value && choices.value.length) return
  const version = ++request
  category.value = slug
  choices.value = []
  error.value = ''
  pending.value = Boolean(slug)
  if (!slug) return
  try {
    const items: Choice[] = []
    let page = 1
    while (true) {
      const result = await getPrayerCategoryPage(slug, page)
      if (version !== request) return
      items.push(...result.data.prayers.map(({ id, name }) => ({ id, name })))
      if (page >= (result.meta?.totalPages ?? 1)) break
      page++
    }
    choices.value = items
  }
  catch {
    if (version === request) error.value = 'Не удалось загрузить молитвы.'
  }
  finally {
    if (version === request) pending.value = false
  }
}

const select = (id: string) => {
  const selected = choices.value.find(item => item.id === id)
  if (selected) {
    prayer.value = selected
    choosing.value = false
  }
}
</script>

<template>
  <div class="weekly-window-editor__label">
    <strong v-if="prayer">{{ prayer.name }}</strong>
    <AppButton v-if="!choosing" variant="secondary" @click="open">
      {{ prayer ? 'Изменить молитву' : 'Выбрать молитву из молитвослова' }}
    </AppButton>
    <template v-else>
      <PrayerCatalogSelect
        label="Категория"
        placeholder="Выберите категорию"
        :model-value="category"
        :options="categoryOptions"
        @update:model-value="loadCategory"
      />
      <PrayerCatalogSelect
        v-if="choices.length"
        label="Молитва"
        placeholder="Выберите молитву"
        :model-value="prayer?.id ?? ''"
        :options="prayerOptions"
        @update:model-value="select"
      />
      <small v-if="pending" role="status">Загружаем молитвослов…</small>
      <small v-else-if="error" role="alert">{{ error }} <AppButton variant="ghost" @click="category ? loadCategory(category) : open()">Повторить</AppButton></small>
      <small v-else-if="!categoryOptions.length || (category && !choices.length)">Молитв пока нет.</small>
      <AppButton variant="secondary" @click="choosing = false">Закрыть выбор</AppButton>
    </template>
    <AppButton v-if="prayer" variant="ghost" @click="prayer = null">Убрать выбранный текст</AppButton>
  </div>
</template>

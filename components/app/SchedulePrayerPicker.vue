<script setup lang="ts">
import { getPrayerCategories, getPrayerCategoryPage } from '~/shared/api/prayer-catalog'
import type { PrayerCategoryDto } from '~/shared/api/types'

type Choice = { id: string, name: string }
const prayer = defineModel<Choice | null>({ required: true })
const choosing = ref(false)
const categories = ref<PrayerCategoryDto[]>([])
const category = ref('')
const choices = ref<Choice[]>([])
const categoryOptions = computed(() => categories.value.map(item => ({ value: item.slug, label: item.name })))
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
    categories.value = (await getPrayerCategories()).filter(item => item.prayersCount > 0)
  }
  catch {
    error.value = 'Не удалось загрузить категории молитв.'
  }
  finally {
    pending.value = false
  }
}

const loadCategory = async (slug: string) => {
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
    <button v-if="!choosing" type="button" @click="open">{{ prayer ? 'Изменить молитву' : 'Выбрать молитву из молитвослова' }}</button>
    <template v-else>
      <PrayerCatalogSelect
        label="Раздел молитвослова"
        placeholder="Выберите раздел"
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
      <small v-else-if="error" role="alert">{{ error }} <button type="button" @click="category ? loadCategory(category) : open()">Повторить</button></small>
      <small v-else-if="!categories.length || (category && !choices.length)">Молитв пока нет.</small>
      <button type="button" @click="choosing = false">Закрыть выбор</button>
    </template>
    <button v-if="prayer" type="button" @click="prayer = null">Убрать выбранный текст</button>
  </div>
</template>

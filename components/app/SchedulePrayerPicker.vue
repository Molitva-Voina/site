<script setup lang="ts">
import { getPrayerCategories, getPrayerCategoryPage } from '~/shared/api/prayer-catalog'
import type { PrayerCategoryDto } from '~/shared/api/types'

type Choice = { id: string, name: string }
const prayer = defineModel<Choice | null>({ required: true })
const choosing = ref(false)
const categories = ref<PrayerCategoryDto[]>([])
const category = ref('')
const choices = ref<Choice[]>([])
const pending = ref(false)
const error = ref('')
let request = 0

const open = async () => {
  choosing.value = true
  if (categories.value.length) return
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

const loadCategory = async () => {
  const version = ++request
  const slug = category.value
  choices.value = []
  error.value = ''
  if (!slug) return
  pending.value = true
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

const select = (event: Event) => {
  const selected = choices.value.find(item => item.id === (event.target as HTMLSelectElement).value)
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
      <label>Раздел молитвослова
        <select v-model="category" :disabled="pending" @change="loadCategory">
          <option value="">Выберите раздел</option>
          <option v-for="item in categories" :key="item.id" :value="item.slug">{{ item.name }}</option>
        </select>
      </label>
      <label v-if="choices.length">Молитва
        <select value="" @change="select">
          <option value="">Выберите молитву</option>
          <option v-for="item in choices" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
      </label>
      <small v-if="pending" role="status">Загружаем молитвослов…</small>
      <small v-else-if="error" role="alert">{{ error }} <button type="button" @click="category ? loadCategory() : open()">Повторить</button></small>
      <small v-else-if="!categories.length || (category && !choices.length)">Молитв пока нет.</small>
      <button type="button" @click="choosing = false">Закрыть выбор</button>
    </template>
    <button v-if="prayer" type="button" @click="prayer = null">Убрать выбранный текст</button>
  </div>
</template>

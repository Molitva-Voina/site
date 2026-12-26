<script setup lang="ts">
import type { MiracleDto } from '~/shared/api/types'
import { getMiracleModerationQueue, importMiracles, reviewMiracle } from '~/shared/api/community'
import { parseMiraclesDocx } from '~/shared/docx/prayer-import'
import { parseMiraclesJson, type MiracleJsonItem } from '~/shared/import/json-content'

const { accessToken, bootstrapped } = useAuth()
const { canModerateMiracles } = useProductAccess()
const miracles = ref<MiracleDto[]>([])
const loading = ref(false)
const busyId = ref('')
const errorMessage = ref('')
const rejectDialog = ref<HTMLDialogElement | null>(null)
const selected = ref<MiracleDto | null>(null)
const rejectionReason = ref('')
const importDialog = ref<HTMLDialogElement | null>(null)
const importItems = ref<Array<MiracleJsonItem & { key: string }>>([])
const selectedImportKeys = ref<string[]>([])
const importFilename = ref('')
const { tags } = useCatalogTags()
const importTags = ref<number[]>([])
const importError = ref('')
const importPending = ref(false)
const notice = ref('')

const selectedImportItems = computed(() => importItems.value.filter(item => selectedImportKeys.value.includes(item.key)))

const load = async () => {
  if (!accessToken.value || !canModerateMiracles.value) return
  loading.value = true
  errorMessage.value = ''
  try { miracles.value = await getMiracleModerationQueue(accessToken.value) }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить очередь чудес' }
  finally { loading.value = false }
}

const decide = async (miracle: MiracleDto, approved: boolean, reason?: string) => {
  if (!accessToken.value || busyId.value) return
  busyId.value = miracle.id
  errorMessage.value = ''
  try {
    await reviewMiracle(accessToken.value, miracle.id, approved, reason)
    miracles.value = miracles.value.filter(item => item.id !== miracle.id)
    rejectDialog.value?.close()
    selected.value = null
    rejectionReason.value = ''
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось сохранить решение' }
  finally { busyId.value = '' }
}

const openReject = (miracle: MiracleDto) => {
  selected.value = miracle
  rejectionReason.value = ''
  rejectDialog.value?.showModal()
}

const openImport = () => {
  importItems.value = []
  selectedImportKeys.value = []
  importTags.value = []
  importFilename.value = ''
  importError.value = ''
  importDialog.value?.showModal()
}

const chooseImportFile = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  importItems.value = []
  selectedImportKeys.value = []
  importTags.value = []
  importFilename.value = file.name
  importError.value = ''
  importPending.value = true
  try {
    if (!/\.(json|docx)$/i.test(file.name)) throw new Error('Выберите файл в формате .json или .docx.')
    if (/\.json$/i.test(file.name)) {
      if (file.size > 5 * 1024 * 1024) throw new Error('JSON должен быть не больше 5 МБ.')
      importItems.value = parseMiraclesJson(await file.text()).items.map((item, index) => ({ ...item, key: `json-${index + 1}` }))
    }
    else {
      importItems.value = (await parseMiraclesDocx(await file.arrayBuffer())).map(item => ({
        key: item.key,
        title: item.title,
        body: item.body,
      }))
    }
    selectedImportKeys.value = importItems.value.map(item => item.key)
  }
  catch (error) {
    importError.value = error instanceof Error ? error.message : 'Не удалось разобрать файл.'
  }
  finally { importPending.value = false }
}

const loadPreparedMiracles = async () => {
  importItems.value = []
  selectedImportKeys.value = []
  const topic = tags.value.find(tag => tag.name === 'О воинах')
  importTags.value = topic ? [topic.id] : []
  importFilename.value = 'Чудеса на дорогах войн.pdf'
  importError.value = ''
  importPending.value = true
  try {
    const response = await fetch('/imports/miracles-on-war-roads.json')
    if (!response.ok) throw new Error('Не удалось загрузить подготовленный сборник.')
    importItems.value = parseMiraclesJson(await response.text()).items.map((item, index) => ({
      ...item,
      key: `prepared-${index + 1}`,
    }))
    selectedImportKeys.value = importItems.value.map(item => item.key)
  }
  catch (error) { importError.value = error instanceof Error ? error.message : 'Не удалось загрузить сборник.' }
  finally { importPending.value = false }
}

const toggleAllImportItems = () => {
  selectedImportKeys.value = selectedImportKeys.value.length === importItems.value.length
    ? []
    : importItems.value.map(item => item.key)
}

const submitImport = async () => {
  if (!accessToken.value || !validTags(importTags.value) || !selectedImportItems.value.length || importPending.value) return
  importPending.value = true
  importError.value = ''
  try {
    const items = selectedImportItems.value.map(({ title, body }) => ({ title, body }))
    let imported = 0
    let skipped = 0
    for (let offset = 0; offset < items.length; offset += 100) {
      const result = await importMiracles(accessToken.value, {
        sourceFilename: importFilename.value,
        tagIds: [...importTags.value],
        items: items.slice(offset, offset + 100),
      })
      imported += result.imported
      skipped += result.skipped
    }
    importDialog.value?.close()
    errorMessage.value = ''
    notice.value = `Импортировано чудотворений: ${imported}. Пропущено совпадений: ${skipped}.`
  }
  catch (error) { importError.value = error instanceof Error ? error.message : 'Не удалось импортировать чудотворения.' }
  finally { importPending.value = false }
}

watch([accessToken, canModerateMiracles], load, { immediate: true })
useSeoMeta({ title: 'Подтверждение чудес — Молитва воина Христова', robots: 'noindex,follow' })
</script>

<template>
  <AppShell title="Подтверждение чудес" active="moderation" mobile-back-to="/admin/moderation">
    <section v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> Восстанавливаем сессию…</section>
    <section v-else-if="!canModerateMiracles" class="product-empty-state"><span aria-hidden="true">✧</span><h2>Недостаточно прав</h2><p>Очередь доступна модераторам контента.</p></section>
    <ModerationWorkspace
      v-else
      active-section="miracles"
      eyebrow="свидетельства пользователей"
      title="Подтверждение чудес"
      description="После подтверждения история появится в публичном разделе «Чудеса»."
    >
      <section class="review-page">
        <NuxtLink to="/miracles">Изменить теги опубликованных чудес →</NuxtLink>
        <header class="moderation-section-header"><div><p>проверка публикаций</p><h3>Чудеса на подтверждение</h3></div><div class="miracle-header-actions"><AppButton variant="secondary" :disabled="loading" @click="openImport">Импортировать</AppButton><AppButton variant="secondary" :disabled="loading" @click="load">Обновить</AppButton></div></header>
        <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
        <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>
        <div v-if="loading" class="product-state"><span class="product-spinner" /> Загружаем очередь…</div>
        <div v-else-if="miracles.length" class="review-list">
          <article v-for="miracle in miracles" :key="miracle.id">
            <header><span>{{ miracle.author.displayName }}</span><small>ожидает проверки</small></header>
            <h3>{{ miracle.title }}</h3><p>{{ miracle.body }}</p>
            <MiracleTags :story="miracle" :disabled="Boolean(busyId)" @saved="miracle.tagIds = $event"/>
            <footer><AppButton variant="secondary" :disabled="Boolean(busyId)" @click="openReject(miracle)">Отклонить</AppButton><AppButton :disabled="Boolean(busyId)" @click="decide(miracle, true)">{{ busyId === miracle.id ? 'Сохраняем…' : 'Подтвердить чудо' }}</AppButton></footer>
          </article>
        </div>
        <div v-else class="product-empty-state"><span aria-hidden="true">✓</span><h2>Очередь пуста</h2><p>Новых свидетельств на проверку нет.</p></div>
      </section>
    </ModerationWorkspace>
    <dialog ref="rejectDialog" class="product-dialog" aria-labelledby="reject-miracle-title">
      <form class="product-form" @submit.prevent="selected && decide(selected, false, rejectionReason.trim())">
        <header><div><p>решение</p><h2 id="reject-miracle-title">Отклонить свидетельство</h2></div><button type="button" aria-label="Закрыть" :disabled="Boolean(busyId)" @click="rejectDialog?.close()">×</button></header>
        <p>{{ selected?.title }}</p><label><span>Причина</span><textarea v-model="rejectionReason" required maxlength="1000" rows="5" /></label>
        <footer><AppButton type="button" variant="secondary" :disabled="Boolean(busyId)" @click="rejectDialog?.close()">Отмена</AppButton><AppButton type="submit" variant="danger" :disabled="Boolean(busyId) || !rejectionReason.trim()">Отклонить</AppButton></footer>
      </form>
    </dialog>
    <dialog ref="importDialog" class="product-dialog miracle-import-dialog" aria-labelledby="import-miracles-title">
      <form class="product-form" @submit.prevent="submitImport">
        <header><div><p>массовое добавление</p><h2 id="import-miracles-title">Импорт чудотворений</h2></div><button type="button" aria-label="Закрыть" :disabled="importPending" @click="importDialog?.close()">×</button></header>
        <section class="miracle-prepared-pack">
          <div><strong>«Чудеса на дорогах войн»</strong><small>Подготовленный пакет из 325 материалов, извлечённых из книги.</small></div>
          <AppButton type="button" variant="secondary" :disabled="importPending" @click="loadPreparedMiracles">Выбрать сборник</AppButton>
        </section>
        <label><span>Другой JSON или документ Word</span><input type="file" accept=".json,application/json,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" :disabled="importPending" @change="chooseImportFile"><small>Можно выбрать до 500 материалов. Все выбранные записи публикуются сразу от имени площадки «Молитва воина Христова».</small></label>
        <p v-if="importError" class="product-message product-message--error" role="alert">{{ importError }}</p>
        <div v-if="importPending" class="product-state"><span class="product-spinner" /> Обрабатываем файл…</div>
        <template v-else-if="importItems.length">
          <CatalogTagPicker v-model="importTags" :disabled="importPending"/>
          <div class="miracle-import-summary"><strong>{{ selectedImportItems.length }} из {{ importItems.length }}</strong><button type="button" @click="toggleAllImportItems">{{ selectedImportKeys.length ? 'Снять выбор' : 'Выбрать все' }}</button></div>
          <div class="miracle-import-items">
            <label v-for="item in importItems" :key="item.key"><input v-model="selectedImportKeys" type="checkbox" :value="item.key"><span><strong>{{ item.title }}</strong><small>{{ item.body.length.toLocaleString('ru-RU') }} знаков</small></span></label>
          </div>
        </template>
        <footer><AppButton type="button" variant="secondary" :disabled="importPending" @click="importDialog?.close()">Отмена</AppButton><AppButton type="submit" :disabled="importPending || !validTags(importTags) || !selectedImportItems.length">{{ importPending ? 'Импортируем…' : `Импортировать (${selectedImportItems.length})` }}</AppButton></footer>
      </form>
    </dialog>
  </AppShell>
</template>

<style scoped>
.review-page { min-width: 0; display: grid; gap: 1rem; }
.miracle-header-actions { display: flex; gap: .6rem; }
.review-list { display: grid; gap: 1rem; }
.review-list article { display: grid; gap: .8rem; padding: 1.25rem; border: 1px solid var(--border-default); border-radius: 1.15rem; background: var(--bg-surface); }
.review-list article > header, .review-list article > footer { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.review-list article > header span { color: var(--accent); font-size: .75rem; font-weight: 800; text-transform: uppercase; }
.review-list article > header small { color: var(--text-secondary); }
.review-list h3 { margin: 0; font-size: 1.45rem; }
.review-list article p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; }
.miracle-import-dialog { width: min(760px, calc(100vw - 2rem)); }
.miracle-prepared-pack { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem; border: 1px solid var(--border-default); border-radius: .9rem; background: var(--bg-raised); }
.miracle-prepared-pack div { display: grid; gap: .3rem; }
.miracle-prepared-pack small { color: var(--text-secondary); }
.miracle-import-summary { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.miracle-import-summary button { border: 0; background: transparent; color: var(--accent); cursor: pointer; font-weight: 700; }
.miracle-import-items { display: grid; gap: .6rem; max-height: 48vh; overflow: auto; }
.miracle-import-items > label { display: flex; align-items: flex-start; gap: .7rem; padding: .85rem; border: 1px solid var(--border-default); border-radius: .8rem; background: var(--bg-raised); }
.miracle-import-items span { display: grid; gap: .25rem; min-width: 0; }
.miracle-import-items strong { overflow-wrap: anywhere; }
.miracle-import-items small { color: var(--text-secondary); }
@media (max-width: 640px) { .review-list article > header, .review-list article > footer, .miracle-prepared-pack { align-items: stretch; flex-direction: column; } .review-list article > footer .app-button { width: 100%; } }
</style>

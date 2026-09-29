<script setup lang="ts">
import {
  createAdminPrayer,
  createAdminPrayerCategory,
  deleteAdminPrayer,
  deleteAdminPrayerCategory,
  getAdminPrayer,
  listAdminPrayerCategories,
  listAdminPrayers,
  transitionAdminContent,
  updateAdminPrayer,
  updateAdminPrayerCategory,
  type AdminPrayerCategoryDto,
  type AdminPrayerTextDto,
  type ContentStatus,
  type ContentWorkflowAction,
} from '~/shared/api/content-admin'

const { accessToken } = useAuth()
const { hasPermission } = useProductAccess()
const categories = ref<AdminPrayerCategoryDto[]>([])
const prayers = ref<AdminPrayerTextDto[]>([])
const selectedCategoryId = ref('')
const expandedIds = ref(new Set<string>())
const pending = ref(false)
const prayersPending = ref(false)
const saving = ref(false)
const actionPendingId = ref('')
const errorMessage = ref('')
const notice = ref('')
const categoryDialog = ref<HTMLDialogElement | null>(null)
const prayerDialog = ref<HTMLDialogElement | null>(null)
const categoryMode = ref<'create' | 'edit'>('create')
const prayerMode = ref<'create' | 'edit'>('create')
const slugEdited = ref(false)

const categoryForm = reactive({
  id: '',
  parentId: '' as string,
  name: '',
  slug: '',
  description: '',
  sortOrder: 0,
  expectedUpdatedAt: '',
})
const prayerForm = reactive({
  id: '',
  categoryId: '',
  name: '',
  body: '',
  bodyHtml: '',
  sortOrder: 0,
  expectedUpdatedAt: '',
})

const canReview = computed(() => hasPermission('content.review'))
const canPublish = computed(() => hasPermission('content.publish'))
const selectedCategory = computed(() => categories.value.find(item => item.id === selectedCategoryId.value) || null)

const byParent = computed(() => {
  const map = new Map<string, AdminPrayerCategoryDto[]>()
  for (const category of categories.value) {
    const key = category.parentId || ''
    const siblings = map.get(key) || []
    siblings.push(category)
    map.set(key, siblings)
  }
  for (const siblings of map.values()) siblings.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'))
  return map
})

interface TreeRow { category: AdminPrayerCategoryDto, depth: number, hasChildren: boolean }
const allTreeRows = computed<TreeRow[]>(() => {
  const rows: TreeRow[] = []
  const seen = new Set<string>()
  const walk = (parentId: string, depth: number) => {
    for (const category of byParent.value.get(parentId) || []) {
      if (seen.has(category.id)) continue
      seen.add(category.id)
      rows.push({ category, depth, hasChildren: Boolean(byParent.value.get(category.id)?.length) })
      walk(category.id, depth + 1)
    }
  }
  walk('', 0)
  for (const category of categories.value) {
    if (seen.has(category.id)) continue
    rows.push({ category, depth: 0, hasChildren: Boolean(byParent.value.get(category.id)?.length) })
    walk(category.id, 1)
  }
  return rows
})

const visibleTreeRows = computed<TreeRow[]>(() => {
  const hidden = new Set<string>()
  const rows: TreeRow[] = []
  for (const row of allTreeRows.value) {
    if (row.category.parentId && hidden.has(row.category.parentId)) hidden.add(row.category.id)
    if (!hidden.has(row.category.id)) rows.push(row)
    if (row.hasChildren && !expandedIds.value.has(row.category.id)) hidden.add(row.category.id)
  }
  return rows
})

const descendantIds = (categoryId: string) => {
  const result = new Set<string>()
  const walk = (id: string) => {
    for (const child of byParent.value.get(id) || []) {
      if (result.has(child.id)) continue
      result.add(child.id)
      walk(child.id)
    }
  }
  walk(categoryId)
  return result
}

const nextCategorySortOrder = (parentId: string) => Math.max(
  -10,
  ...(byParent.value.get(parentId) || []).map(category => category.sortOrder),
) + 10

const nextPrayerSortOrder = () => Math.max(-10, ...prayers.value.map(prayer => prayer.sortOrder)) + 10

const availableParents = computed(() => {
  if (categoryMode.value !== 'edit' || !categoryForm.id) return allTreeRows.value
  const forbidden = descendantIds(categoryForm.id)
  forbidden.add(categoryForm.id)
  return allTreeRows.value.filter(row => !forbidden.has(row.category.id))
})

const statusLabel = (status: ContentStatus) => ({
  DRAFT: 'Черновик',
  IN_REVIEW: 'На проверке',
  REJECTED: 'Отклонено',
  PUBLISHED: 'Опубликовано',
  ARCHIVED: 'В архиве',
}[status])

const transliteration: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}
const slugify = (value: string) => value.toLocaleLowerCase('ru')
  .split('').map(char => transliteration[char] ?? char).join('')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 160)

watch(() => categoryForm.name, (name) => {
  if (categoryMode.value === 'create' && !slugEdited.value) categoryForm.slug = slugify(name)
})

watch(() => categoryForm.parentId, (parentId) => {
  if (categoryMode.value === 'create') categoryForm.sortOrder = nextCategorySortOrder(parentId)
})

const showMessage = (message: string, error = false) => {
  errorMessage.value = error ? message : ''
  notice.value = error ? '' : message
}

const loadPrayers = async () => {
  if (!accessToken.value || !selectedCategoryId.value) {
    prayers.value = []
    return
  }
  prayersPending.value = true
  try {
    prayers.value = (await listAdminPrayers(accessToken.value, selectedCategoryId.value)).items
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось загрузить молитвы', true)
  }
  finally {
    prayersPending.value = false
  }
}

const loadCategories = async (preferredId = selectedCategoryId.value) => {
  if (!accessToken.value) return
  pending.value = true
  try {
    categories.value = (await listAdminPrayerCategories(accessToken.value)).items
    expandedIds.value = new Set(categories.value.map(item => item.id))
    selectedCategoryId.value = categories.value.some(item => item.id === preferredId)
      ? preferredId
      : categories.value[0]?.id || ''
    await loadPrayers()
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось загрузить молитвослов', true)
  }
  finally {
    pending.value = false
  }
}

watch(accessToken, () => { void loadCategories() }, { immediate: true })

const selectCategory = async (category: AdminPrayerCategoryDto) => {
  selectedCategoryId.value = category.id
  await loadPrayers()
}

const toggleExpanded = (categoryId: string) => {
  const next = new Set(expandedIds.value)
  if (next.has(categoryId)) next.delete(categoryId)
  else next.add(categoryId)
  expandedIds.value = next
}

const resetCategoryForm = (parentId = '') => Object.assign(categoryForm, {
  id: '', parentId, name: '', slug: '', description: '', sortOrder: nextCategorySortOrder(parentId), expectedUpdatedAt: '',
})

const openCreateCategory = (parentId = '') => {
  categoryMode.value = 'create'
  slugEdited.value = false
  resetCategoryForm(parentId)
  categoryDialog.value?.showModal()
}

const openEditCategory = (category: AdminPrayerCategoryDto) => {
  categoryMode.value = 'edit'
  slugEdited.value = true
  Object.assign(categoryForm, {
    id: category.id,
    parentId: category.parentId || '',
    name: category.name,
    slug: category.slug,
    description: category.description || '',
    sortOrder: category.sortOrder,
    expectedUpdatedAt: category.updatedAt,
  })
  categoryDialog.value?.showModal()
}

const saveCategory = async () => {
  if (!accessToken.value) return
  saving.value = true
  try {
    const payload = {
      parentId: categoryForm.parentId || null,
      name: categoryForm.name.trim(),
      slug: categoryForm.slug.trim(),
      description: categoryForm.description.trim() || undefined,
      sortOrder: Number(categoryForm.sortOrder) || 0,
    }
    const saved = categoryMode.value === 'create'
      ? await createAdminPrayerCategory(accessToken.value, payload)
      : await updateAdminPrayerCategory(accessToken.value, categoryForm.id, {
          ...payload,
          description: payload.description || null,
          expectedUpdatedAt: categoryForm.expectedUpdatedAt,
        })
    categoryDialog.value?.close()
    showMessage(categoryMode.value === 'create' ? 'Категория создана.' : 'Категория обновлена.')
    await loadCategories(saved.id)
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось сохранить категорию', true)
  }
  finally {
    saving.value = false
  }
}

const removeCategory = async (category: AdminPrayerCategoryDto) => {
  if (!accessToken.value || !confirm(`Удалить черновик категории «${category.name}»?`)) return
  actionPendingId.value = category.id
  try {
    await deleteAdminPrayerCategory(accessToken.value, category.id)
    showMessage('Категория удалена.')
    await loadCategories(category.parentId || '')
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось удалить категорию', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const resetPrayerForm = (categoryId: string) => Object.assign(prayerForm, {
  id: '', categoryId, name: '', body: '', bodyHtml: '', sortOrder: nextPrayerSortOrder(), expectedUpdatedAt: '',
})

const escapeRichText = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] || character))

const plainTextToRichHtml = (value: string) => value
  .split(/\n{2,}/)
  .map(paragraph => `<p>${escapeRichText(paragraph).replace(/\n/g, '<br>')}</p>`)
  .join('')

const richTextToPlainText = (value: string) => {
  if (!import.meta.client) return prayerForm.body
  const container = document.createElement('div')
  container.innerHTML = value
  return (container.innerText || container.textContent || '').replace(/\n{3,}/g, '\n\n').trim()
}

const prayerBodyText = computed(() => richTextToPlainText(prayerForm.bodyHtml))

const openCreatePrayer = () => {
  if (!selectedCategory.value) return
  prayerMode.value = 'create'
  resetPrayerForm(selectedCategory.value.id)
  prayerDialog.value?.showModal()
}

const openEditPrayer = async (prayer: AdminPrayerTextDto) => {
  if (!accessToken.value || actionPendingId.value) return
  actionPendingId.value = prayer.id
  errorMessage.value = ''
  try {
    const current = await getAdminPrayer(accessToken.value, prayer.id)
    prayerMode.value = 'edit'
    Object.assign(prayerForm, {
      id: current.id,
      categoryId: current.categoryId,
      name: current.name,
      body: current.body,
      bodyHtml: current.bodyHtml || plainTextToRichHtml(current.body),
      sortOrder: current.sortOrder,
      expectedUpdatedAt: current.updatedAt,
    })
    prayerDialog.value?.showModal()
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось открыть молитву для редактирования', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const savePrayer = async () => {
  if (!accessToken.value) return
  saving.value = true
  try {
    const payload = {
      categoryId: prayerForm.categoryId,
      name: prayerForm.name.trim(),
      body: prayerBodyText.value,
      bodyHtml: prayerForm.bodyHtml,
      sortOrder: Number(prayerForm.sortOrder) || 0,
    }
    const saved = prayerMode.value === 'create'
      ? await createAdminPrayer(accessToken.value, payload)
      : await updateAdminPrayer(accessToken.value, prayerForm.id, {
          ...payload, expectedUpdatedAt: prayerForm.expectedUpdatedAt,
        })
    prayerDialog.value?.close()
    selectedCategoryId.value = saved.categoryId
    showMessage(prayerMode.value === 'create' ? 'Молитва добавлена.' : 'Молитва обновлена.')
    await loadCategories(saved.categoryId)
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось сохранить молитву', true)
  }
  finally {
    saving.value = false
  }
}

const removePrayer = async (prayer: AdminPrayerTextDto) => {
  if (!accessToken.value || !confirm(`Удалить черновик молитвы «${prayer.name}»?`)) return
  actionPendingId.value = prayer.id
  try {
    await deleteAdminPrayer(accessToken.value, prayer.id)
    showMessage('Молитва удалена.')
    await loadCategories(selectedCategoryId.value)
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось удалить молитву', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const transition = async (
  resource: 'prayer-categories' | 'prayers',
  item: AdminPrayerCategoryDto | AdminPrayerTextDto,
  action: ContentWorkflowAction,
  comment?: string,
) => {
  if (!accessToken.value) return
  actionPendingId.value = item.id
  try {
    await transitionAdminContent(accessToken.value, resource, item.id, action, comment)
    showMessage('Статус обновлён.')
    await loadCategories(resource === 'prayer-categories' ? item.id : selectedCategoryId.value)
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось изменить статус', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const reject = async (
  resource: 'prayer-categories' | 'prayers',
  item: AdminPrayerCategoryDto | AdminPrayerTextDto,
) => {
  const comment = prompt('Укажите причину отклонения')?.trim()
  if (!comment) return
  await transition(resource, item, 'reject', comment)
}
</script>

<template>
  <section class="prayer-admin" aria-labelledby="prayer-admin-title">
    <header class="prayer-admin__header">
      <div><p>структура молитвослова</p><h3 id="prayer-admin-title">Категории и молитвы</h3></div>
      <AppButton @click="openCreateCategory()">Добавить основную категорию</AppButton>
    </header>
    <p class="prayer-admin__intro">Создавайте ветви любой глубины. Молитву можно добавить в любую выбранную категорию.</p>
    <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
    <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>

    <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем молитвослов…</div>
    <div v-else class="prayer-admin__workspace">
      <aside class="prayer-tree" aria-label="Дерево категорий">
        <header><strong>Категории</strong><span>{{ categories.length }}</span></header>
        <div v-if="!categories.length" class="moderation-empty">Создайте первую категорию молитвослова.</div>
        <div v-else class="prayer-tree__list">
          <div
            v-for="row in visibleTreeRows"
            :key="row.category.id"
            class="prayer-tree-row"
            :class="{ active: selectedCategoryId === row.category.id }"
            :style="{ '--tree-depth': row.depth }"
          >
            <button
              v-if="row.hasChildren"
              class="prayer-tree-row__toggle"
              type="button"
              :aria-label="expandedIds.has(row.category.id) ? 'Свернуть ветку' : 'Развернуть ветку'"
              @click="toggleExpanded(row.category.id)"
            >{{ expandedIds.has(row.category.id) ? '−' : '+' }}</button>
            <span v-else class="prayer-tree-row__spacer" />
            <button class="prayer-tree-row__main" type="button" @click="selectCategory(row.category)">
              <strong>{{ row.category.name }}</strong>
              <small>{{ statusLabel(row.category.status) }} · {{ row.category._count?.prayerTexts || 0 }} молитв</small>
            </button>
          </div>
        </div>
      </aside>

      <section class="prayer-admin__content">
        <div v-if="!selectedCategory" class="moderation-detail__placeholder">
          <span aria-hidden="true">☦</span><h3>Выберите категорию</h3><p>Здесь появятся настройки ветки и молитвы.</p>
        </div>
        <template v-else>
          <header class="prayer-category-header">
            <div>
              <span class="content-status" :data-status="selectedCategory.status">{{ statusLabel(selectedCategory.status) }}</span>
              <h3>{{ selectedCategory.name }}</h3>
              <p>{{ selectedCategory.description || 'Описание категории не добавлено.' }}</p>
            </div>
            <div class="prayer-category-header__actions">
              <AppButton variant="secondary" @click="openCreateCategory(selectedCategory.id)">Подкатегория</AppButton>
              <AppButton variant="secondary" @click="openEditCategory(selectedCategory)">Изменить</AppButton>
              <AppButton @click="openCreatePrayer">Добавить молитву</AppButton>
            </div>
          </header>

          <div class="content-workflow-actions">
            <AppButton v-if="(selectedCategory.status === 'DRAFT' && canReview) || selectedCategory.status === 'REJECTED'" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition('prayer-categories', selectedCategory, selectedCategory.status === 'DRAFT' ? 'submit' : 'restore')">
              {{ selectedCategory.status === 'DRAFT' ? 'Отправить на проверку' : 'Вернуть в черновик' }}
            </AppButton>
            <AppButton v-if="selectedCategory.status === 'IN_REVIEW' && canReview" variant="secondary" :disabled="Boolean(actionPendingId)" @click="reject('prayer-categories', selectedCategory)">Отклонить</AppButton>
            <AppButton v-if="selectedCategory.status === 'IN_REVIEW' && canPublish" :disabled="Boolean(actionPendingId)" @click="transition('prayer-categories', selectedCategory, 'publish')">Опубликовать</AppButton>
            <AppButton v-if="selectedCategory.status === 'PUBLISHED' && canPublish" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition('prayer-categories', selectedCategory, 'archive')">Убрать из молитвослова</AppButton>
            <AppButton v-if="selectedCategory.status === 'ARCHIVED'" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition('prayer-categories', selectedCategory, 'restore')">Вернуть в черновик</AppButton>
            <button v-if="selectedCategory.status === 'DRAFT'" class="text-danger-button" type="button" :disabled="Boolean(actionPendingId)" @click="removeCategory(selectedCategory)">{{ selectedCategory.parentId ? 'Удалить подкатегорию' : 'Удалить основную категорию' }}</button>
          </div>

          <div v-if="prayersPending" class="product-state"><span class="product-spinner" /> Загружаем молитвы…</div>
          <div v-else-if="!prayers.length" class="prayer-list-empty"><span aria-hidden="true">☦</span><strong>В этой категории пока нет молитв</strong><p>Добавьте первую молитву или создайте дочернюю категорию.</p></div>
          <div v-else class="prayer-admin-list">
            <article v-for="prayer in prayers" :key="prayer.id" class="prayer-admin-card">
              <header>
                <div><span class="content-status" :data-status="prayer.status">{{ statusLabel(prayer.status) }}</span><h4>{{ prayer.name }}</h4></div>
                <button type="button" :disabled="Boolean(actionPendingId)" @click="openEditPrayer(prayer)">Изменить</button>
              </header>
              <div v-if="prayer.bodyHtml" class="prayer-admin-card__preview prayer-rich-text" v-html="prayer.bodyHtml" />
              <p v-else>{{ prayer.body }}</p>
              <footer>
                <AppButton v-if="(prayer.status === 'DRAFT' && canReview) || prayer.status === 'REJECTED'" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition('prayers', prayer, prayer.status === 'DRAFT' ? 'submit' : 'restore')">
                  {{ prayer.status === 'DRAFT' ? 'На проверку' : 'Вернуть' }}
                </AppButton>
                <AppButton v-if="prayer.status === 'IN_REVIEW' && canReview" variant="secondary" :disabled="Boolean(actionPendingId)" @click="reject('prayers', prayer)">Отклонить</AppButton>
                <AppButton v-if="prayer.status === 'IN_REVIEW' && canPublish" :disabled="Boolean(actionPendingId)" @click="transition('prayers', prayer, 'publish')">Опубликовать</AppButton>
                <AppButton v-if="prayer.status === 'PUBLISHED' && canPublish" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition('prayers', prayer, 'archive')">В архив</AppButton>
                <AppButton v-if="prayer.status === 'ARCHIVED'" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition('prayers', prayer, 'restore')">Вернуть</AppButton>
                <button v-if="prayer.status === 'DRAFT'" class="text-danger-button" type="button" :disabled="Boolean(actionPendingId)" @click="removePrayer(prayer)">Удалить</button>
              </footer>
            </article>
          </div>
        </template>
      </section>
    </div>

    <dialog ref="categoryDialog" class="product-dialog" aria-labelledby="category-dialog-title">
      <form class="product-form" @submit.prevent="saveCategory">
        <header><div><p>ветка молитвослова</p><h2 id="category-dialog-title">{{ categoryMode === 'create' ? 'Новая категория' : 'Редактирование' }}</h2></div><button type="button" aria-label="Закрыть" @click="categoryDialog?.close()">×</button></header>
        <label><span>Родительская категория</span><select v-model="categoryForm.parentId"><option value="">Верхний уровень</option><option v-for="row in availableParents" :key="row.category.id" :value="row.category.id">{{ `${'— '.repeat(row.depth)}${row.category.name}` }}</option></select></label>
        <label><span>Название</span><input v-model="categoryForm.name" required maxlength="150" placeholder="Например, Утренние молитвы"></label>
        <label><span>Адрес в ссылке</span><input v-model="categoryForm.slug" required maxlength="160" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="utrennie-molitvy" @input="slugEdited = true"></label>
        <label><span>Описание</span><textarea v-model="categoryForm.description" rows="3" maxlength="5000" /></label>
        <footer><AppButton type="button" variant="secondary" @click="categoryDialog?.close()">Отмена</AppButton><AppButton type="submit" :disabled="saving || !categoryForm.name.trim() || !categoryForm.slug.trim()">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</AppButton></footer>
      </form>
    </dialog>

    <dialog ref="prayerDialog" class="product-dialog prayer-editor-dialog" aria-labelledby="prayer-dialog-title">
      <form class="product-form" @submit.prevent="savePrayer">
        <header><div><p>текст молитвы</p><h2 id="prayer-dialog-title">{{ prayerMode === 'create' ? 'Новая молитва' : 'Редактирование' }}</h2></div><button type="button" aria-label="Закрыть" @click="prayerDialog?.close()">×</button></header>
        <label><span>Категория</span><select v-model="prayerForm.categoryId" required><option v-for="row in allTreeRows" :key="row.category.id" :value="row.category.id">{{ `${'— '.repeat(row.depth)}${row.category.name}` }}</option></select></label>
        <label><span>Название</span><input v-model="prayerForm.name" required maxlength="200"></label>
        <div class="product-form__field"><span>Текст молитвы</span><RichTextEditor v-model="prayerForm.bodyHtml" :disabled="saving" /></div>
        <footer><AppButton type="button" variant="secondary" @click="prayerDialog?.close()">Отмена</AppButton><AppButton type="submit" :disabled="saving || !prayerForm.name.trim() || !prayerBodyText">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</AppButton></footer>
      </form>
    </dialog>
  </section>
</template>

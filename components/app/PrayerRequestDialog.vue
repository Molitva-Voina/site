<script setup lang="ts">
import { createPrayerSession } from '~/shared/api/prayer'
import { getPrayerCategories, getPrayersByCategory } from '~/shared/api/prayer-catalog'
import { getMyCommunities } from '~/shared/api/community'
import type { CommunityDto, PrayerCatalogItemDto, PrayerCategoryDto, PrayerSessionDto } from '~/shared/api/types'

const emit = defineEmits<{
  created: [session: PrayerSessionDto]
}>()

const { accessToken } = useAuth()
const { openRequest, requestContext } = usePrayerRequestDialog()
const { requireAuth } = useAuthRequired()
const dialog = ref<HTMLDialogElement | null>(null)
const prayerPicker = ref<HTMLElement | null>(null)
const pending = ref(false)
const errorMessage = ref('')
const successMessage = ref('')
const prayers = ref<PrayerCatalogItemDto[]>([])
const prayersPending = ref(false)
const prayersError = ref('')
const categoryPickerOpen = ref(false)
const prayerPickerOpen = ref(false)
const communities = ref<CommunityDto[]>([])
const communitiesPending = ref(false)
const communitiesError = ref('')
let categoryRequest = 0
let successTimer: ReturnType<typeof setTimeout> | undefined

const form = reactive({
  communityId: '',
  website: '',
  name: '',
  description: '',
  categorySlug: '',
  prayerTextId: '',
  plannedAt: '',
  visibility: 'public' as 'public' | 'invite_only',
})

const categories = await useAsyncData('prayer-request-dialog-categories', getPrayerCategories, {
  server: false,
  default: () => [],
})

const categoryOptions = computed(() => {
  const result: Array<{ category: PrayerCategoryDto, depth: number }> = []
  const children = new Map<string, PrayerCategoryDto[]>()
  for (const category of categories.data.value) {
    const key = category.parentId || ''
    children.set(key, [...(children.get(key) || []), category])
  }
  const walk = (parentId: string, depth: number, visited: Set<string>) => {
    for (const category of children.get(parentId) || []) {
      if (visited.has(category.id)) continue
      result.push({ category, depth })
      walk(category.id, depth + 1, new Set(visited).add(category.id))
    }
  }
  walk('', 0, new Set())
  for (const category of categories.data.value) {
    if (!result.some(item => item.category.id === category.id)) result.push({ category, depth: 0 })
  }
  return result
})

const categoryLabel = (category: PrayerCategoryDto, depth: number) =>
  `${depth ? `${'— '.repeat(depth)}` : ''}${category.name}`

const selectedCategory = computed(() => categories.data.value.find(item => item.slug === form.categorySlug) || null)
const selectedPrayer = computed(() => prayers.value.find(item => item.id === form.prayerTextId) || null)
const minimumPlannedAt = computed(() => {
  const date = new Date(Date.now() + 5 * 60 * 1000)
  date.setSeconds(0, 0)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
})

const loadPrayers = async (slug: string) => {
  const request = ++categoryRequest
  form.prayerTextId = ''
  prayers.value = []
  prayersError.value = ''
  if (!slug) return
  prayersPending.value = true
  try {
    const result = await getPrayersByCategory(slug)
    if (request === categoryRequest) {
      prayers.value = result
      await nextTick()
      prayerPickerOpen.value = true
      prayerPicker.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }
  catch (error) {
    if (request === categoryRequest) {
      prayersError.value = error instanceof Error ? error.message : 'Не удалось загрузить молитвы'
    }
  }
  finally {
    if (request === categoryRequest) prayersPending.value = false
  }
}

watch(() => form.categorySlug, (slug) => {
  categoryPickerOpen.value = false
  prayerPickerOpen.value = false
  void loadPrayers(slug)
})

const toggleCategoryPicker = () => {
  prayerPickerOpen.value = false
  categoryPickerOpen.value = !categoryPickerOpen.value
}

const chooseCategory = (slug: string) => {
  form.categorySlug = slug
  categoryPickerOpen.value = false
}

const togglePrayerPicker = () => {
  if (!form.categorySlug) return
  categoryPickerOpen.value = false
  prayerPickerOpen.value = !prayerPickerOpen.value
}

const choosePrayer = (prayerId: string) => {
  form.prayerTextId = prayerId
  prayerPickerOpen.value = false
}

const closePrayerPickerOnBlur = (event: FocusEvent) => {
  const picker = event.currentTarget as HTMLElement
  const next = event.relatedTarget as Node | null
  if (!next || !picker.contains(next)) prayerPickerOpen.value = false
}

const closeCategoryPickerOnBlur = (event: FocusEvent) => {
  const picker = event.currentTarget as HTMLElement
  const next = event.relatedTarget as Node | null
  if (!next || !picker.contains(next)) categoryPickerOpen.value = false
}

const close = () => {
  if (!pending.value) {
    categoryPickerOpen.value = false
    prayerPickerOpen.value = false
    dialog.value?.close()
  }
}

const open = async () => {
  errorMessage.value = ''
  form.communityId = requestContext.value.communityId || ''
  communitiesError.value = ''
  communitiesPending.value = true
  try {
    communities.value = await getMyCommunities(accessToken.value!, 100)
  }
  catch (error) {
    communitiesError.value = error instanceof Error ? error.message : 'Не удалось загрузить сообщества'
  }
  finally {
    communitiesPending.value = false
  }
  dialog.value?.showModal()
}

watch(openRequest, async () => {
  if (!accessToken.value) {
    requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы создать запрос на молитву.', action: 'prayer-session-create' })
    return
  }
  await nextTick()
  await open()
})

const onBackdropClick = (event: MouseEvent) => {
  if (event.target === dialog.value) close()
}

const clientRequestKey = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const chunk = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0')
  return `${chunk()}${chunk()}-${chunk()}-4${chunk().slice(1)}-a${chunk().slice(1)}-${chunk()}${chunk()}${chunk()}`
}

const reset = () => {
  categoryPickerOpen.value = false
  prayerPickerOpen.value = false
  form.communityId = ''
  form.website = ''
  form.name = ''
  form.description = ''
  form.categorySlug = ''
  form.prayerTextId = ''
  form.plannedAt = ''
  form.visibility = 'public'
  prayers.value = []
}

const submit = async () => {
  if (!accessToken.value || pending.value) return
  if (!selectedCategory.value) {
    errorMessage.value = 'Выберите категорию молитвы'
    categoryPickerOpen.value = true
    return
  }
  if (!selectedPrayer.value) {
    errorMessage.value = 'Выберите молитву'
    prayerPickerOpen.value = true
    return
  }
  if (!form.plannedAt) {
    errorMessage.value = 'Укажите дату и время молитвы'
    return
  }
  pending.value = true
  errorMessage.value = ''
  try {
    const created = await createPrayerSession(accessToken.value, {
      ...(form.communityId ? { communityId: form.communityId } : {}),
      website: form.website,
      name: form.name.trim(),
      description: form.description.trim(),
      visibility: form.visibility,
      format: 'regular',
      urgency: 'normal',
      startImmediately: false,
      plannedAt: new Date(form.plannedAt).toISOString(),
      prayerSource: 'catalog',
      prayerTextId: selectedPrayer.value.id,
      prayerCategoryId: selectedCategory.value.id,
      clientRequestKey: clientRequestKey(),
    })
    emit('created', created)
    successMessage.value = created.approval?.status === 'pending'
      ? 'Заявка отправлена на благословение.'
      : 'Заявка создана и благословлена.'
    if (successTimer) clearTimeout(successTimer)
    successTimer = setTimeout(() => { successMessage.value = '' }, 6000)
    reset()
    dialog.value?.close()
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить заявку'
  }
  finally {
    pending.value = false
  }
}

onBeforeUnmount(() => {
  if (successTimer) clearTimeout(successTimer)
})
</script>

<template>
  <dialog
    ref="dialog"
    class="prayer-request-dialog"
    aria-labelledby="prayer-request-title"
    @click="onBackdropClick"
    @cancel.prevent="close"
  >
    <form @submit.prevent="submit">
      <header>
        <h2 id="prayer-request-title">Запрос на молитву</h2>
        <button type="button" aria-label="Закрыть" :disabled="pending" @click="close">×</button>
      </header>

      <div class="prayer-request-dialog__body">
        <label class="form-honeypot" aria-hidden="true"><span>Сайт</span><input v-model="form.website" name="website_url" tabindex="-1" autocomplete="off"></label>
        <label>
          <span>Название трансляции <small>(до 50 символов)</small></span>
          <input v-model="form.name" required maxlength="50" autocomplete="off">
        </label>

        <label>
          <span>Описание трансляции <small>(до 100 символов)</small></span>
          <textarea v-model="form.description" required maxlength="100" rows="4" />
        </label>

        <label>
          <span>Сообщество <small>(необязательно)</small></span>
          <select v-model="form.communityId" :disabled="communitiesPending || requestContext.lockCommunity">
            <option value="">Без сообщества — общая очередь</option>
            <option v-for="community in communities" :key="community.id" :value="community.id">
              {{ community.name }}
            </option>
          </select>
          <small v-if="requestContext.lockCommunity">Сообщество выбрано автоматически.</small>
          <small v-else-if="communitiesError" class="prayer-request-dialog__error">{{ communitiesError }}</small>
        </label>

        <label>
          <span>Категория</span>
          <div
            class="prayer-request-dialog__prayer-picker"
            @focusout="closeCategoryPickerOnBlur"
            @keydown.esc.stop="categoryPickerOpen = false"
          >
            <button
              type="button"
              class="prayer-request-dialog__prayer-trigger"
              aria-haspopup="listbox"
              :aria-expanded="categoryPickerOpen"
              :disabled="categories.pending.value"
              @click="toggleCategoryPicker"
            >
              <span>{{ categories.pending.value ? 'Загрузка…' : selectedCategory?.name || '-- Не выбрано --' }}</span>
              <span aria-hidden="true">⌄</span>
            </button>
            <div v-if="categoryPickerOpen" class="prayer-request-dialog__prayer-menu" role="listbox" aria-label="Категория молитвы">
              <p v-if="categories.pending.value">Загружаем категории…</p>
              <template v-else-if="categories.error.value">
                <p>{{ categories.error.value.message }}</p>
                <button type="button" @pointerdown.stop @click.stop="categories.refresh()">Попробовать снова</button>
              </template>
              <template v-else-if="categoryOptions.length">
                <button
                  v-for="item in categoryOptions"
                  :key="item.category.id"
                  type="button"
                  role="option"
                  :aria-selected="item.category.slug === form.categorySlug"
                  @pointerdown.stop
                  @click.stop="chooseCategory(item.category.slug)"
                >
                  {{ categoryLabel(item.category, item.depth) }}
                </button>
              </template>
              <p v-else>Категории пока не добавлены.</p>
            </div>
          </div>
        </label>

        <label>
          <span>Молитва</span>
          <div
            ref="prayerPicker"
            class="prayer-request-dialog__prayer-picker"
            @focusout="closePrayerPickerOnBlur"
            @keydown.esc.stop="prayerPickerOpen = false"
          >
              <button
                type="button"
                class="prayer-request-dialog__prayer-trigger"
                aria-haspopup="listbox"
                :aria-expanded="prayerPickerOpen"
                :disabled="!form.categorySlug"
                @click="togglePrayerPicker"
              >
                <span>{{ prayersPending ? 'Загрузка…' : selectedPrayer?.name || '-- Не выбрано --' }}</span>
                <span aria-hidden="true">⌄</span>
              </button>
              <div v-if="prayerPickerOpen" class="prayer-request-dialog__prayer-menu" role="listbox" aria-label="Молитва">
                <p v-if="prayersPending">Загружаем молитвы…</p>
                <template v-else-if="prayersError">
                  <p>{{ prayersError }}</p>
                  <button type="button" @pointerdown.stop @click.stop="loadPrayers(form.categorySlug)">Попробовать снова</button>
                </template>
                <template v-else-if="prayers.length">
                  <button
                    v-for="prayer in prayers"
                    :key="prayer.id"
                    type="button"
                    role="option"
                    :aria-selected="prayer.id === form.prayerTextId"
                    @pointerdown.stop
                    @click.stop="choosePrayer(prayer.id)"
                  >
                    {{ prayer.name }}
                  </button>
                </template>
                <p v-else>В этой категории пока нет молитв.</p>
              </div>
          </div>
        </label>

        <label>
          <span>Предпросмотр молитвы</span>
          <textarea :value="selectedPrayer?.body || ''" rows="4" readonly />
        </label>

        <label>
          <span>Запланировать на дату:</span>
          <input v-model="form.plannedAt" type="datetime-local" required :min="minimumPlannedAt">
        </label>

        <fieldset>
          <label><input v-model="form.visibility" type="radio" value="public"> Открытая молитва</label>
          <label><input v-model="form.visibility" type="radio" value="invite_only"> Закрытая молитва</label>
        </fieldset>

        <p v-if="categories.error.value || prayersError" class="prayer-request-dialog__error" role="alert">
          {{ prayersError || categories.error.value?.message }}
        </p>
        <p v-if="errorMessage" class="prayer-request-dialog__error" role="alert">{{ errorMessage }}</p>
      </div>

      <footer>
        <button type="submit" :disabled="pending">
          {{ pending ? 'Отправляем…' : 'Отправить заявку' }}
        </button>
      </footer>
    </form>
  </dialog>
  <p v-if="successMessage" class="prayer-request-toast" role="status">{{ successMessage }}</p>
</template>

<style scoped>
.prayer-request-dialog { width: min(500px, calc(100vw - 32px)); max-height: calc(100dvh - 60px); margin: auto; padding: 0; overflow: hidden; border: 0; border-radius: 4px; background: #fff; color: #212529; box-shadow: 0 12px 36px rgb(0 0 0 / 22%); }
.prayer-request-dialog::backdrop { background: rgb(17 24 39 / 53%); }
.prayer-request-dialog form { display: grid; max-height: calc(100dvh - 60px); grid-template-rows: auto minmax(0, 1fr) auto; }
.prayer-request-dialog header { z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 20px 21px; border-bottom: 1px solid #e9ebec; background: #fff; }
.prayer-request-dialog h2 { margin: 0; color: #495057; font-size: 17px; font-weight: 600; }
.prayer-request-dialog header button { padding: 0; border: 0; background: transparent; color: #74788d; font-size: 30px; font-weight: 300; line-height: 1; cursor: pointer; }
.prayer-request-dialog__body { display: grid; min-height: 0; gap: 16px; padding: 20px 21px; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
.prayer-request-dialog__body > label { display: grid; gap: 8px; color: #212529; font-size: 13px; font-weight: 500; }
.prayer-request-dialog label small { color: #878a99; font-size: 10px; font-weight: 400; }
.prayer-request-dialog input:not([type='radio']), .prayer-request-dialog select, .prayer-request-dialog textarea { width: 100%; min-width: 0; padding: 8px 12px; border: 1px solid #ced4da; border-radius: 4px; outline: 0; background: #fff; color: #212529; font: inherit; font-weight: 400; }
.prayer-request-dialog input:focus, .prayer-request-dialog select:focus, .prayer-request-dialog textarea:focus { border-color: #8c97bd; box-shadow: 0 0 0 2px rgb(64 81 137 / 10%); }
.prayer-request-dialog__prayer-picker { position: relative; min-width: 0; }
.prayer-request-dialog__prayer-trigger { display: flex; width: 100%; min-width: 0; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px; border: 1px solid #ced4da; border-radius: 4px; background: #fff; color: #212529; font: inherit; font-weight: 400; text-align: left; cursor: pointer; }
.prayer-request-dialog__prayer-trigger > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.prayer-request-dialog__prayer-trigger:focus-visible, .prayer-request-dialog__prayer-trigger[aria-expanded='true'] { border-color: #8c97bd; outline: 0; box-shadow: 0 0 0 2px rgb(64 81 137 / 10%); }
.prayer-request-dialog__prayer-trigger:disabled { cursor: not-allowed; opacity: .62; }
.prayer-request-dialog__prayer-menu { position: absolute; z-index: 5; top: calc(100% + 4px); right: 0; left: 0; display: grid; max-height: min(280px, 38dvh); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; border: 1px solid #ced4da; border-radius: 4px; background: #fff; box-shadow: 0 10px 24px rgb(0 0 0 / 16%); }
.prayer-request-dialog__prayer-menu p { margin: 0; padding: 11px 12px; color: #74788d; font-size: 13px; font-weight: 400; }
.prayer-request-dialog__prayer-menu button { width: 100%; min-height: 42px; padding: 10px 12px; touch-action: manipulation; border: 0; border-bottom: 1px solid #eff1f3; background: #fff; color: #212529; font: inherit; font-size: 13px; font-weight: 400; text-align: left; cursor: pointer; }
.prayer-request-dialog__prayer-menu button:last-child { border-bottom: 0; }
.prayer-request-dialog__prayer-menu button:hover, .prayer-request-dialog__prayer-menu button:focus-visible, .prayer-request-dialog__prayer-menu button[aria-selected='true'] { outline: 0; background: #f3f6f9; color: #405189; }
.prayer-request-dialog textarea { resize: none; line-height: 1.55; }
.prayer-request-dialog textarea[readonly] { background: #f8f9fa; }
.prayer-request-dialog fieldset { display: grid; gap: 10px; margin: 0; padding: 0; border: 0; }
.prayer-request-dialog fieldset label { display: flex; align-items: center; gap: 7px; font-size: 13px; }
.prayer-request-dialog__error { margin: 0; color: #d94141; font-size: 13px; }
.prayer-request-dialog footer { z-index: 2; display: flex; justify-content: flex-end; padding: 15px 21px 20px; border-top: 1px solid #e9ebec; background: #fff; }
.prayer-request-dialog footer button { padding: 10px 16px; border: 0; border-radius: 4px; background: #405189; color: #fff; font: inherit; font-size: 13px; cursor: pointer; }
.prayer-request-dialog button:disabled, .prayer-request-dialog select:disabled { cursor: wait; opacity: .62; }
.prayer-request-toast { position: fixed; z-index: 1200; right: 24px; bottom: 24px; max-width: min(420px, calc(100vw - 32px)); margin: 0; padding: 14px 18px; border-radius: 4px; background: #0ab39c; color: #fff; box-shadow: 0 10px 28px rgb(0 0 0 / 18%); }
@media (max-width: 540px) {
  .prayer-request-dialog { width: calc(100vw - 16px); max-height: calc(100dvh - 16px); }
  .prayer-request-dialog form { max-height: calc(100dvh - 16px); }
  .prayer-request-dialog header, .prayer-request-dialog__body, .prayer-request-dialog footer { padding-right: 16px; padding-left: 16px; }
  .prayer-request-toast { right: 8px; bottom: 8px; }
}
</style>

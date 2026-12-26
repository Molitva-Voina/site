<script setup lang="ts">
import { prayerCategoryOptions } from '~/shared/prayer-categories'
import { createPrayerSession } from '~/shared/api/prayer'
import { getPrayerCategories, getPrayersByCategory } from '~/shared/api/prayer-catalog'
import { getAllMyCommunities } from '~/shared/api/community'
import type { CommunityDto, PrayerCatalogItemDto, PrayerSessionDto } from '~/shared/api/types'

const emit = defineEmits<{
  created: [session: PrayerSessionDto]
}>()

const { accessToken } = useAuth()
const { openRequest, requestContext } = usePrayerRequestDialog()
const { requireAuth } = useAuthRequired()
const dialog = ref<HTMLDialogElement | null>(null)
const categoryPicker = ref<{ focus: () => void } | null>(null)
const prayerPicker = ref<{ focus: () => void } | null>(null)
const pending = ref(false)
const errorMessage = ref('')
const successMessage = ref('')
const prayers = ref<PrayerCatalogItemDto[]>([])
const prayersPending = ref(false)
const prayersError = ref('')
const communities = ref<CommunityDto[]>([])
const communitiesPending = ref(false)
const communitiesError = ref('')
let communityRequest: AbortController | undefined
let categoryRequest: AbortController | undefined
let successTimer: ReturnType<typeof setTimeout> | undefined

const form = reactive({
  tagIds: [] as number[],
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

const communityOptions = computed(() => communitiesPending.value ? [] : [
  { value: '', label: 'Без сообщества — общая очередь' },
  ...communities.value.map(item => ({ value: item.id, label: item.name })),
])
const categoryOptions = computed(() => prayerCategoryOptions(categories.data.value))
const prayerOptions = computed(() => prayers.value.map(item => ({ value: item.id, label: item.name })))
const selectedCategory = computed(() => categories.data.value.find(item => item.slug === form.categorySlug) || null)
const selectedPrayer = computed(() => prayers.value.find(item => item.id === form.prayerTextId) || null)
const minimumPlannedAt = computed(() => {
  const date = new Date(Date.now() + 5 * 60 * 1000)
  date.setSeconds(0, 0)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
})

let targetPrayer: typeof requestContext.value.prayer
const loadPrayers = async (slug: string) => {
  categoryRequest?.abort()
  if (targetPrayer?.categorySlug !== slug) targetPrayer = undefined
  form.prayerTextId = ''
  prayers.value = []
  prayersError.value = ''
  prayersPending.value = Boolean(slug)
  if (!slug) return
  categoryRequest = new AbortController()
  const { signal } = categoryRequest
  try {
    const result = await getPrayersByCategory(slug, signal)
    if (signal.aborted) return
    prayers.value = result
    if (targetPrayer?.categorySlug === slug) {
      if (result.some(p => p.id === targetPrayer?.id)) form.prayerTextId = targetPrayer.id
      else prayersError.value = 'Эта молитва уже недоступна. Выберите другую.'
      targetPrayer = undefined
    }
  }
  catch (error) {
    if (!signal.aborted) {
      prayersError.value = error instanceof Error ? error.message : 'Не удалось загрузить молитвы'
    }
  }
  finally {
    if (!signal.aborted) prayersPending.value = false
  }
}

watch(() => form.categorySlug, loadPrayers, { flush: 'sync' })

const close = () => {
  if (pending.value) return
  communityRequest?.abort()
  dialog.value?.close()
}

const loadCommunities = async () => {
  if (!accessToken.value) return
  communityRequest?.abort()
  communityRequest = new AbortController()
  const { signal } = communityRequest
  communities.value = []
  communitiesError.value = ''
  communitiesPending.value = true
  try {
    const items = await getAllMyCommunities(accessToken.value, signal)
    if (!signal.aborted) communities.value = items
  }
  catch (error) {
    if (!signal.aborted) {
      communitiesError.value = error instanceof Error ? error.message : 'Не удалось загрузить сообщества'
    }
  }
  finally {
    if (!signal.aborted) communitiesPending.value = false
  }
}

watch(openRequest, async () => {
  if (!accessToken.value) {
    requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы создать запрос на молитву.', action: 'prayer-session-create' })
    return
  }
  const prayer = requestContext.value.prayer
  if (prayer && prayer.id !== form.prayerTextId) {
    const hasDraft = form.tagIds.length || form.name || form.description || form.plannedAt || form.prayerTextId
    if (hasDraft && !window.confirm('Заменить незавершённый запрос новой молитвой?')) return
    reset()
    targetPrayer = prayer
    if (form.categorySlug === prayer.categorySlug) void loadPrayers(prayer.categorySlug)
    else form.categorySlug = prayer.categorySlug
  }
  errorMessage.value = ''
  form.communityId = requestContext.value.communityId || ''
  void loadCommunities()
  await nextTick()
  dialog.value?.showModal()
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
  categoryRequest?.abort()
  targetPrayer = undefined
  form.tagIds = []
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
    categoryPicker.value?.focus()
    return
  }
  if (!selectedPrayer.value) {
    errorMessage.value = 'Выберите молитву'
    prayerPicker.value?.focus()
    return
  }
  if (!validTags(form.tagIds)) {
    errorMessage.value = 'Выберите от одного до пяти тегов трансляции.'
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
      tagIds: [...form.tagIds],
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
    communityRequest?.abort()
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
  communityRequest?.abort()
  categoryRequest?.abort()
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

        <div class="prayer-request-dialog__field">
          <AppSelect
            v-model="form.communityId"
            label="Сообщество (необязательно)"
            :options="communityOptions"
            :disabled="communitiesPending || requestContext.lockCommunity"
            :placeholder="communitiesPending ? 'Загружаем сообщества…' : 'Выбранное сообщество'"
          />
          <small v-if="requestContext.lockCommunity">Сообщество выбрано автоматически.</small>
          <template v-if="communitiesError">
            <small class="prayer-request-dialog__error" role="alert">{{ communitiesError }}</small>
            <button type="button" @click="loadCommunities">Попробовать снова</button>
          </template>
        </div>

        <div class="prayer-request-dialog__field">
          <AppSelect
            ref="categoryPicker"
            v-model="form.categorySlug"
            label="Категория"
            :options="categoryOptions"
            :disabled="categories.pending.value"
            :placeholder="categories.pending.value ? 'Загрузка…' : 'Выберите категорию'"
          />
          <button v-if="categories.error.value" type="button" @click="categories.refresh()">Попробовать снова</button>
          <small v-else-if="!categories.pending.value && !categoryOptions.length">Категорий с молитвами пока нет.</small>
        </div>

        <div class="prayer-request-dialog__field">
          <AppSelect
            ref="prayerPicker"
            v-model="form.prayerTextId"
            label="Молитва"
            :options="prayerOptions"
            :disabled="!form.categorySlug || prayersPending"
            :placeholder="prayersPending ? 'Загружаем молитвы…' : '-- Не выбрано --'"
          />
          <button v-if="prayersError" type="button" @click="loadPrayers(form.categorySlug)">Попробовать снова</button>
          <small v-else-if="form.categorySlug && !prayersPending && !prayers.length">В этой категории пока нет молитв.</small>
        </div>

        <CatalogTagPicker v-model="form.tagIds" :disabled="pending" />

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
        <button type="submit" :disabled="pending || !validTags(form.tagIds)">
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
.prayer-request-dialog input:not([type='radio']), .prayer-request-dialog textarea { width: 100%; min-width: 0; padding: 8px 12px; border: 1px solid #ced4da; border-radius: 4px; outline: 0; background: #fff; color: #212529; font: inherit; font-weight: 400; }
.prayer-request-dialog input:focus, .prayer-request-dialog textarea:focus { border-color: #8c97bd; box-shadow: 0 0 0 2px rgb(64 81 137 / 10%); }
.prayer-request-dialog__field { --accent: #405189; display: grid; min-width: 0; gap: 6px; }
.prayer-request-dialog__field > button { justify-self: start; color: var(--accent); cursor: pointer; }
.prayer-request-dialog textarea { resize: none; line-height: 1.55; }
.prayer-request-dialog textarea[readonly] { background: #f8f9fa; }
.prayer-request-dialog fieldset { display: grid; gap: 10px; margin: 0; padding: 0; border: 0; }
.prayer-request-dialog fieldset label { display: flex; align-items: center; gap: 7px; font-size: 13px; }
.prayer-request-dialog__error { margin: 0; color: #d94141; font-size: 13px; }
.prayer-request-dialog footer { z-index: 2; display: flex; justify-content: flex-end; padding: 15px 21px 20px; border-top: 1px solid #e9ebec; background: #fff; }
.prayer-request-dialog footer button { padding: 10px 16px; border: 0; border-radius: 4px; background: #405189; color: #fff; font: inherit; font-size: 13px; cursor: pointer; }
.prayer-request-dialog button:disabled { cursor: wait; opacity: .62; }
.prayer-request-toast { position: fixed; z-index: 1200; right: 24px; bottom: 24px; max-width: min(420px, calc(100vw - 32px)); margin: 0; padding: 14px 18px; border-radius: 4px; background: #0ab39c; color: #fff; box-shadow: 0 10px 28px rgb(0 0 0 / 18%); }
@media (max-width: 540px) {
  .prayer-request-dialog { width: calc(100vw - 16px); max-height: calc(100dvh - 16px); }
  .prayer-request-dialog form { max-height: calc(100dvh - 16px); }
  .prayer-request-dialog header, .prayer-request-dialog__body, .prayer-request-dialog footer { padding-right: 16px; padding-left: 16px; }
  .prayer-request-toast { right: 8px; bottom: 8px; }
}
</style>

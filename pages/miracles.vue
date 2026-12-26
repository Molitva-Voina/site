<script setup lang="ts">
import type { MiracleDto } from '~/shared/api/types'
import { createMiracle, deleteMiracle, getMiracle, getMiracles, getMyMiracles, recordMiracleRead } from '~/shared/api/community'

const { accessToken, authenticated, bootstrapped } = useAuth()
const { hasApprovedReligiousAccount } = useProductAccess()
const { requireAuth } = useAuthRequired()
const route = useRoute()
const router = useRouter()
const tagId = ref(0)
const opened = new Set<string>()
const mine = ref<MiracleDto[]>([])
const { search, term, items: miracles, pending: loading, loadingMore, hasMore, error, refresh, loadMore } =
  useSectionSearch<MiracleDto>(({ q, cursor, signal }) =>
    getMiracles({ ...(q ? { q } : {}), ...(cursor ? { cursor } : {}), ...(tagId.value ? { tagId: tagId.value } : {}) }, signal),
  { filters: [tagId] })
const sending = ref(false)
const deletingId = ref('')
const createDialog = ref<HTMLDialogElement | null>(null)
const readerDialog = ref<HTMLDialogElement | null>(null)
const miracleToDelete = ref<MiracleDto | null>(null)
const selectedMiracle = ref<MiracleDto | null>(null)
const deleteDialog = ref<HTMLDialogElement | null>(null)
const errorMessage = ref('')
const notice = ref('')
const form = reactive({ title: '', body: '', tagIds: [] as number[] })
const mineIds = computed(() => new Set(mine.value.map(item => item.id)))
const unpublishedMine = computed(() => mine.value.filter(item => item.status !== 'PUBLISHED'))

const statusLabel = (status: MiracleDto['status']) => ({
  PENDING: 'На подтверждении',
  PUBLISHED: 'Опубликовано',
  REJECTED: 'Отклонено',
}[status])

const formatDate = (value: string | null) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow',
}).format(new Date(value || Date.now()))

const authorLabel = (miracle: MiracleDto) => miracle.trustedAuthor
  ? (miracle.authorAccountKind === 'CHURCH' ? 'Подтверждённый храм' : 'Священнослужитель')
  : 'Подтверждено модератором'

const openCreate = () => createDialog.value?.showModal()

const closeCreate = () => {
  if (!sending.value) createDialog.value?.close()
}

const openMiracle = (miracle: MiracleDto) => {
  selectedMiracle.value = miracle
  nextTick(() => {
    if (!readerDialog.value) return
    if (!readerDialog.value.open) readerDialog.value.showModal()
    if (opened.has(miracle.id)) return
    opened.add(miracle.id)
    void recordMiracleRead(miracle.id).catch(() => opened.delete(miracle.id))
  })
}

const closeReader = () => readerDialog.value?.close()
function onReaderClosed() {
  selectedMiracle.value = null
  if (route.query.story) {
    const query = { ...route.query }
    delete query.story
    void router.replace({ query })
  }
}
function tagsSaved(tagIds: number[]) {
  const story = selectedMiracle.value
  if (!story) return
  story.tagIds = tagIds
  miracles.value = miracles.value.map(m => m.id === story.id ? { ...m, tagIds } : m)
  if (tagId.value) void refresh()
  notice.value = 'Теги сохранены.'
}

onMounted(() => {
  watch(() => route.query.story, async (id, _, cleanup) => {
    if (!id) { closeReader(); return }
    if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id)) {
      errorMessage.value = 'Некорректная ссылка на историю.'
      return
    }
    const controller = new AbortController()
    cleanup(() => controller.abort())
    try {
      const story = await getMiracle(id, controller.signal)
      if (!controller.signal.aborted) openMiracle(story)
    }
    catch {
      if (!controller.signal.aborted) errorMessage.value = 'Не удалось открыть историю. Выберите другую из списка.'
    }
  }, { immediate: true })
})

watch(accessToken, async (token, _, cleanup) => {
  mine.value = []
  if (!token) return
  let cancelled = false
  cleanup(() => { cancelled = true })
  try {
    const items = await getMyMiracles(token)
    if (!cancelled) mine.value = items
  }
  catch {
    if (!cancelled) errorMessage.value = 'Не удалось загрузить ваши свидетельства.'
  }
}, { immediate: true })

const submit = async () => {
  const title = form.title.trim()
  const body = form.body.trim()
  if (!accessToken.value || sending.value || !validTags(form.tagIds) || title.length < 5 || body.length < 30) return
  sending.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const created = await createMiracle(accessToken.value, { title, body, tagIds: [...form.tagIds] })
    mine.value.unshift(created)
    if (created.status === 'PUBLISHED') await refresh()
    form.title = ''
    form.body = ''
    form.tagIds = []
    notice.value = created.status === 'PUBLISHED'
      ? 'Свидетельство опубликовано как совершившееся чудо с Божией помощью.'
      : 'Свидетельство отправлено на подтверждение модератору.'
    createDialog.value?.close()
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить свидетельство' }
  finally { sending.value = false }
}

const openDeleteConfirm = (miracle: MiracleDto) => {
  if (!mineIds.value.has(miracle.id)) return
  miracleToDelete.value = miracle
  nextTick(() => deleteDialog.value?.showModal())
}

const closeDeleteConfirm = () => {
  if (!deletingId.value) deleteDialog.value?.close()
}

const confirmDelete = async () => {
  if (!accessToken.value || !miracleToDelete.value || deletingId.value) return
  const id = miracleToDelete.value.id
  deletingId.value = id
  errorMessage.value = ''
  try {
    await deleteMiracle(accessToken.value, id)
    mine.value = mine.value.filter(item => item.id !== id)
    miracles.value = miracles.value.filter(item => item.id !== id)
    notice.value = 'Свидетельство удалено.'
    deleteDialog.value?.close()
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось удалить свидетельство' }
  finally { deletingId.value = '' }
}

useSeoMeta({
  title: 'Чудеса — Молитва воина Христова',
  description: 'Свидетельства людей о помощи Божией и совершившихся чудесах.',
})
</script>

<template>
  <AppShell title="Чудеса" active="miracles">
    <section class="miracles-page product-page" aria-labelledby="miracles-title">
      <header class="miracles-hero">
        <div class="miracles-hero__copy">
          <p>с Божией помощью</p>
          <h2 id="miracles-title">Истории, которыми хочется поделиться</h2>
          <span>Свидетельства о помощи, исцелении, укреплении и событиях, за которые люди благодарят Господа.</span>
          <div class="miracles-hero__actions">
            <AppButton v-if="authenticated" @click="openCreate">Опубликовать своё чудо</AppButton>
            <AppButton v-else-if="bootstrapped" @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы поделиться свидетельством.', action: 'miracle-create' })">Опубликовать своё чудо</AppButton>
            <small>{{ hasApprovedReligiousAccount ? 'Для вас публикация появится сразу' : 'Истории обычных пользователей проходят бережную модерацию' }}</small>
          </div>
        </div>
        <div class="miracles-hero__mark" aria-hidden="true"><span>✧</span><small>Вера · надежда · благодарность</small></div>
      </header>

      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>

      <details v-if="authenticated && unpublishedMine.length" class="miracle-own">
        <summary>Мои неопубликованные истории <span>{{ unpublishedMine.length }}</span></summary>
        <article v-for="item in unpublishedMine" :key="item.id">
          <div><span>{{ statusLabel(item.status) }}</span><strong>{{ item.title }}</strong><small v-if="item.moderationReason">Причина: {{ item.moderationReason }}</small></div>
          <AppButton variant="danger" :disabled="Boolean(deletingId)" @click="openDeleteConfirm(item)">Удалить</AppButton>
        </article>
      </details>

      <header class="miracle-catalog-header">
        <div><p>свидетельства людей</p><h3>Опубликованные чудеса</h3></div>
        <span role="status">{{ miracles.length ? 'Показано ' + miracles.length : '' }}</span>
      </header>
      <div class="section-filters">
        <SectionSearch v-model="search" label="Поиск по чудесам" placeholder="Заголовок или текст свидетельства" />
        <CatalogTagSearch v-model="tagId" section="miracles" filter-only />
      </div>
      <p v-if="error" class="product-message product-message--error" role="alert">
        {{ error }} <AppButton v-if="!hasMore" variant="secondary" @click="refresh">Повторить</AppButton>
      </p>
      <div v-if="loading" class="product-state" role="status"><span class="product-spinner" /> Загружаем свидетельства…</div>
      <section v-else-if="miracles.length" class="miracle-grid" aria-label="Опубликованные чудеса">
        <article v-for="miracle in miracles" :key="miracle.id">
          <header><span aria-hidden="true">✧</span><time :datetime="miracle.publishedAt || miracle.createdAt">{{ formatDate(miracle.publishedAt || miracle.createdAt) }}</time></header>
          <div class="miracle-card__body"><h3>{{ miracle.title }}</h3><CatalogTagLabels :ids="miracle.tagIds"/><p>{{ miracle.body }}</p></div>
          <button type="button" class="miracle-card__read" :aria-label="`Прочитать свидетельство «${miracle.title}»`" @click="openMiracle(miracle)">Читать историю <span aria-hidden="true">→</span></button>
          <footer><div><strong>{{ miracle.author.displayName }}</strong><span>{{ authorLabel(miracle) }}</span></div><AppButton v-if="mineIds.has(miracle.id)" variant="danger" :disabled="Boolean(deletingId)" @click="openDeleteConfirm(miracle)">Удалить</AppButton></footer>
        </article>
      </section>
      <div v-else-if="(term || tagId) && !error" class="legacy-empty-row">По вашему запросу чудес не найдено.</div>
      <div v-else-if="!error" class="product-empty-state"><span aria-hidden="true">✧</span><h2>Первое свидетельство ещё впереди</h2><p>Здесь появятся подтверждённые истории о помощи Божией.</p></div>
      <div v-if="!loading && hasMore" class="miracle-pagination">
        <AppButton variant="secondary" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? 'Загружаем…' : 'Показать ещё 20' }}</AppButton>
        <span>Свидетельства открываются по 20, от новых к более ранним</span>
      </div>

      <dialog ref="createDialog" class="product-dialog miracle-create-dialog" aria-labelledby="create-miracle-title" @cancel.prevent="closeCreate">
        <form class="miracle-form product-form" @submit.prevent="submit">
          <header><div><p>поделиться историей</p><h2 id="create-miracle-title">Опубликовать своё чудо</h2></div><button type="button" aria-label="Закрыть" :disabled="sending" @click="closeCreate">×</button></header>
          <div class="miracle-publication-note"><span aria-hidden="true">✧</span><p>{{ hasApprovedReligiousAccount ? 'Как подтверждённый храм или священнослужитель, вы публикуете свидетельство сразу.' : 'После отправки история попадёт на бережную проверку и станет публичной после подтверждения.' }}</p></div>
          <label><span>Заголовок</span><input v-model="form.title" required minlength="5" maxlength="180" placeholder="Например, Помощь пришла в самый нужный момент"></label>
          <label><span>Свидетельство</span><textarea v-model="form.body" required minlength="30" maxlength="10000" rows="9" placeholder="Расскажите, что произошло и за что вы благодарите Господа" /></label>
          <CatalogTagPicker v-model="form.tagIds" :disabled="sending" />
          <small class="miracle-form__counter">{{ form.body.trim().length }} / 10 000</small>
          <footer><AppButton type="button" variant="secondary" :disabled="sending" @click="closeCreate">Отмена</AppButton><AppButton type="submit" :disabled="sending || !validTags(form.tagIds) || form.title.trim().length < 5 || form.body.trim().length < 30">{{ sending ? 'Отправляем…' : 'Опубликовать свидетельство' }}</AppButton></footer>
        </form>
      </dialog>

      <dialog ref="readerDialog" class="product-dialog miracle-reader" aria-labelledby="reader-miracle-title" @cancel.prevent="closeReader" @close="onReaderClosed">
        <article v-if="selectedMiracle">
          <header><div><p>свидетельство о чуде</p><time :datetime="selectedMiracle.publishedAt || selectedMiracle.createdAt">{{ formatDate(selectedMiracle.publishedAt || selectedMiracle.createdAt) }}</time></div><button type="button" aria-label="Закрыть" @click="closeReader">×</button></header>
          <div class="miracle-reader__content"><span aria-hidden="true">✧</span><h2 id="reader-miracle-title">{{ selectedMiracle.title }}</h2><MiracleTags :key="selectedMiracle.id" :story="selectedMiracle" @saved="tagsSaved"/><p>{{ selectedMiracle.body }}</p></div>
          <footer><div><strong>{{ selectedMiracle.author.displayName }}</strong><span>{{ authorLabel(selectedMiracle) }}</span></div><AppButton variant="secondary" @click="closeReader">Закрыть</AppButton></footer>
        </article>
      </dialog>

      <dialog ref="deleteDialog" class="confirm-dialog" aria-labelledby="delete-miracle-title" @close="miracleToDelete = null">
        <form @submit.prevent="confirmDelete">
          <h2 id="delete-miracle-title">Удалить свидетельство?</h2>
          <p>«{{ miracleToDelete?.title }}» будет безвозвратно удалено из вашего списка и публичной страницы.</p>
          <div>
            <AppButton type="button" variant="secondary" :disabled="Boolean(deletingId)" @click="closeDeleteConfirm">Отмена</AppButton>
            <AppButton type="submit" variant="danger" :disabled="Boolean(deletingId)">{{ deletingId ? 'Удаляем…' : 'Удалить' }}</AppButton>
          </div>
        </form>
      </dialog>
    </section>
  </AppShell>
</template>

<style scoped>
.miracles-page { max-width: 1180px; margin: 0 auto; }
.miracles-hero { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(220px, .38fr); gap: clamp(2rem, 5vw, 5rem); overflow: hidden; padding: clamp(1.75rem, 5vw, 4.25rem); border: 1px solid var(--border-accent); border-radius: 1.75rem; background: radial-gradient(circle at 88% 18%, color-mix(in srgb, var(--accent) 24%, transparent), transparent 30%), linear-gradient(135deg, color-mix(in srgb, var(--accent) 8%, var(--bg-surface)), var(--bg-surface) 62%); }
.miracles-hero::after { content: ''; width: 260px; height: 260px; position: absolute; right: -150px; bottom: -165px; border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent); border-radius: 50%; }
.miracles-hero p, .miracle-form header p, .miracle-catalog-header p, .miracle-reader header p { margin: 0; color: var(--accent); font-size: .72rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
.miracles-hero h2 { max-width: 760px; margin: .55rem 0 1rem; overflow-wrap: anywhere; font-size: clamp(2.5rem, 6vw, 5.2rem); line-height: .93; }
.miracles-hero__copy > span { max-width: 690px; display: block; color: var(--text-secondary); font-size: 1rem; line-height: 1.7; }
.miracles-hero__actions { display: flex; align-items: center; gap: 1rem; margin-top: 1.65rem; }
.miracles-hero__actions small { max-width: 290px; color: var(--text-secondary); font-size: .75rem; line-height: 1.45; }
.miracles-hero__mark { min-width: 0; align-self: stretch; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1rem; border-left: 1px solid color-mix(in srgb, var(--accent) 28%, transparent); color: var(--accent); text-align: center; }
.miracles-hero__mark > span { font-size: clamp(5rem, 11vw, 9rem); line-height: .8; }
.miracles-hero__mark small { max-width: 150px; font-size: .65rem; font-weight: 800; letter-spacing: .12em; line-height: 1.6; text-transform: uppercase; }
.miracle-form { display: grid; gap: 1rem; }
.miracle-form__counter { margin-top: -.55rem; color: var(--text-secondary); text-align: right; }
.miracle-publication-note { display: flex; align-items: center; gap: .8rem; padding: .85rem 1rem; border: 1px solid var(--border-default); border-radius: .85rem; background: color-mix(in srgb, var(--accent) 7%, var(--bg-surface)); }
.miracle-publication-note > span { flex: none; color: var(--accent); font-size: 1.5rem; }
.miracle-publication-note p { margin: 0; color: var(--text-secondary); font-size: .8rem; line-height: 1.5; }
.miracle-own { padding: 0 1rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-surface); }
.miracle-own summary { padding: 1rem 0; color: var(--accent); font-size: .9rem; font-weight: 600; cursor: pointer; }
.miracle-own summary span { margin-left: .35rem; padding: .2rem .55rem; background: color-mix(in srgb, var(--accent) 12%, transparent); border-radius: 1rem; }
.miracle-own article { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .9rem 0; border-top: 1px solid var(--border-default); }
.miracle-own article > div { display: grid; gap: .3rem; }
.miracle-own article span { color: var(--accent); font-size: .72rem; font-weight: 800; text-transform: uppercase; }
.miracle-own article small { color: var(--text-secondary); }
.miracle-catalog-header { display: flex; align-items: end; justify-content: space-between; gap: 1rem; padding-bottom: 1rem; border-bottom: 1px solid var(--border-default); }
.miracle-catalog-header h3 { margin-top: .35rem; font-size: clamp(1.8rem, 3vw, 2.4rem); }
.miracle-catalog-header > span { color: var(--text-secondary); font-size: .8rem; }
.miracle-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.miracle-grid article { min-height: 360px; display: flex; flex-direction: column; gap: 1rem; min-width: 0; padding: clamp(1.25rem, 2vw, 1.75rem); border: 1px solid var(--border-default); border-radius: 1.35rem; background: linear-gradient(145deg, color-mix(in srgb, var(--accent) 4%, var(--bg-surface)), var(--bg-surface) 46%); transition: border-color .2s ease, transform .2s ease, box-shadow .2s ease; }
.miracle-grid article:hover { border-color: var(--border-accent); box-shadow: 0 18px 45px rgba(0, 0, 0, .12); transform: translateY(-2px); }
.miracle-grid article > header, .miracle-grid article > footer { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.miracle-grid article > header span { color: var(--accent); font-size: 1.8rem; }
.miracle-grid article > footer > div { display: grid; gap: .25rem; }
.miracle-grid time, .miracle-grid footer span { color: var(--text-secondary); font-size: .78rem; }
.miracle-card__body { display: grid; gap: .8rem; }
.miracle-grid h3 { margin: 0; overflow-wrap: anywhere; font-size: clamp(1.45rem, 2.4vw, 1.85rem); line-height: 1.18; }
.miracle-grid p { display: -webkit-box; margin: 0; overflow: hidden; color: var(--text-secondary); white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; -webkit-box-orient: vertical; -webkit-line-clamp: 5; }
.miracle-card__read { align-self: flex-start; display: inline-flex; align-items: center; gap: .55rem; margin-top: auto; padding: .25rem 0; border: 0; background: transparent; color: var(--accent); font: inherit; font-size: .82rem; font-weight: 800; cursor: pointer; }
.miracle-card__read span { transition: transform .2s ease; }
.miracle-card__read:hover span { transform: translateX(.25rem); }
.miracle-grid article > footer { margin-top: .35rem; padding-top: 1rem; border-top: 1px solid var(--border-default); }
.miracle-pagination { display: flex; flex-direction: column; align-items: center; gap: .75rem; padding-top: .5rem; }
.miracle-pagination .app-button { min-width: 220px; }
.miracle-pagination > span { color: var(--text-secondary); font-size: .72rem; }
.miracle-reader { width: min(760px, calc(100vw - 32px)); }
.miracle-reader > article { display: grid; }
.miracle-reader > article > header, .miracle-reader > article > footer { padding: 1.35rem 1.5rem; }
.miracle-reader header time { display: block; margin-top: .35rem; color: var(--text-secondary); font-size: .8rem; }
.miracle-reader__content { max-height: min(60vh, 620px); overflow-y: auto; padding: clamp(1.5rem, 4vw, 2.75rem); }
.miracle-reader__content > span { display: block; margin-bottom: .75rem; color: var(--accent); font-size: 2rem; }
.miracle-reader__content h2 { margin-bottom: 1.25rem; overflow-wrap: anywhere; font-size: clamp(2rem, 5vw, 3.4rem); line-height: 1.05; }
.miracle-reader__content p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 1rem; line-height: 1.85; }
.miracle-reader > article > footer { display: flex; align-items: center; justify-content: space-between; gap: 1rem; border-top: 1px solid var(--border-default); }
.miracle-reader footer > div { display: grid; gap: .25rem; }
.miracle-reader footer span { color: var(--accent); font-size: .75rem; }
@media (max-width: 760px) { .miracles-hero { grid-template-columns: 1fr; } .miracles-hero__mark { display: none; } .miracles-hero__actions { align-items: stretch; flex-direction: column; } .miracle-grid { grid-template-columns: 1fr; } .miracle-reader > article > footer { align-items: stretch; flex-direction: column; } }
@media (max-width: 520px) {
  .miracles-hero { padding: 1.15rem; }
  .miracles-hero h2 { font-size: 1.8rem; line-height: 1.07; margin-bottom: .65rem; }
  .miracles-hero__copy > span { font-size: .9rem; line-height: 1.45; }
  .miracles-hero__actions { gap: .55rem; margin-top: 1rem; }
  .miracle-own article { align-items: stretch; flex-direction: column; }
  .miracle-catalog-header { align-items: start; flex-direction: column; gap: .35rem; padding-bottom: .6rem; }
  .miracle-catalog-header h3 { font-size: 1.35rem; }
  .miracle-catalog-header > span { min-height: 1.2em; }
}
</style>

<script setup lang="ts">
import type { PrayerRequestTopicAdminDto } from '~/shared/api/types'
import {
  createPrayerRequestTopic,
  deletePrayerRequestTopic,
  getManagedPrayerRequestTopics,
  updatePrayerRequestTopic,
} from '~/shared/api/community'

const { accessToken, bootstrapped } = useAuth()
const { canManagePrayerRequestTopics } = useProductAccess()
const topics = ref<PrayerRequestTopicAdminDto[]>([])
const loading = ref(false)
const saving = ref(false)
const busyId = ref('')
const errorMessage = ref('')
const notice = ref('')
const deleteDialog = ref<HTMLDialogElement | null>(null)
const topicToDelete = ref<PrayerRequestTopicAdminDto | null>(null)
const editDialog = ref<HTMLDialogElement | null>(null)
const topicToEdit = ref<PrayerRequestTopicAdminDto | null>(null)
const form = reactive({ name: '', description: '', sortOrder: 0 })
const editForm = reactive({ name: '', description: '', sortOrder: 0 })

const orderedTopics = computed(() => [...topics.value].sort((left, right) => (
  left.sortOrder - right.sortOrder || Number(left.id) - Number(right.id)
)))

const load = async () => {
  if (!accessToken.value || !canManagePrayerRequestTopics.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    topics.value = await getManagedPrayerRequestTopics(accessToken.value)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить готовые прошения'
  }
  finally {
    loading.value = false
  }
}

const submit = async () => {
  const name = form.name.trim()
  if (!accessToken.value || !name || saving.value) return
  saving.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const created = await createPrayerRequestTopic(accessToken.value, {
      name,
      description: form.description.trim() || null,
      sortOrder: form.sortOrder,
    })
    topics.value.push(created)
    form.name = ''
    form.description = ''
    form.sortOrder = Math.max(0, ...topics.value.map(topic => topic.sortOrder)) + 10
    notice.value = `Готовое прошение «${created.name}» опубликовано. Пользователи уже могут выбирать его без модерации.`
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось добавить готовое прошение'
  }
  finally {
    saving.value = false
  }
}

const toggleTopic = async (topic: PrayerRequestTopicAdminDto) => {
  if (!accessToken.value || busyId.value) return
  busyId.value = topic.id
  errorMessage.value = ''
  notice.value = ''
  try {
    const updated = await updatePrayerRequestTopic(accessToken.value, topic.id, { isActive: !topic.isActive })
    topics.value = topics.value.map(item => item.id === updated.id ? updated : item)
    notice.value = updated.isActive
      ? `Готовое прошение «${updated.name}» снова доступно пользователям.`
      : `Готовое прошение «${updated.name}» скрыто из формы.`
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось изменить готовое прошение'
  }
  finally {
    busyId.value = ''
  }
}

const openEdit = (topic: PrayerRequestTopicAdminDto) => {
  topicToEdit.value = topic
  editForm.name = topic.name
  editForm.description = topic.description || ''
  editForm.sortOrder = topic.sortOrder
  editDialog.value?.showModal()
}

const closeEdit = () => {
  if (busyId.value) return
  editDialog.value?.close()
  topicToEdit.value = null
}

const saveEdit = async () => {
  const topic = topicToEdit.value
  const name = editForm.name.trim()
  if (!topic || !accessToken.value || busyId.value || name.length < 2) return
  busyId.value = topic.id
  errorMessage.value = ''
  notice.value = ''
  try {
    const updated = await updatePrayerRequestTopic(accessToken.value, topic.id, {
      name,
      description: editForm.description.trim() || null,
      sortOrder: editForm.sortOrder,
    })
    topics.value = topics.value.map(item => item.id === updated.id ? updated : item)
    notice.value = `Готовое прошение «${updated.name}» обновлено.`
    busyId.value = ''
    closeEdit()
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось обновить готовое прошение' }
  finally { busyId.value = '' }
}

const openDelete = (topic: PrayerRequestTopicAdminDto) => {
  topicToDelete.value = topic
  deleteDialog.value?.showModal()
}

const closeDelete = () => {
  if (busyId.value) return
  deleteDialog.value?.close()
  topicToDelete.value = null
}

const removeTopic = async () => {
  const topic = topicToDelete.value
  if (!topic || !accessToken.value || busyId.value) return
  busyId.value = topic.id
  errorMessage.value = ''
  notice.value = ''
  try {
    await deletePrayerRequestTopic(accessToken.value, topic.id)
    topics.value = topics.value.filter(item => item.id !== topic.id)
    notice.value = `Готовое прошение «${topic.name}» удалено из пула. Ранее созданные прошения сохранены.`
    busyId.value = ''
    closeDelete()
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось удалить готовое прошение' }
  finally { busyId.value = '' }
}

watch([accessToken, canManagePrayerRequestTopics], load, { immediate: true })

useSeoMeta({ title: 'Готовые прошения — Молитва Воина', robots: 'noindex,follow' })
</script>

<template>
  <AppShell title="Готовые прошения" active="moderation" mobile-back-to="/admin/moderation">
    <section v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> Восстанавливаем сессию…</section>
    <section v-else-if="!canManagePrayerRequestTopics" class="product-empty-state">
      <span aria-hidden="true">✦</span>
      <h2>Недостаточно прав</h2>
      <p>Управление готовыми прошениями доступно модераторам.</p>
      <AppButton to="/admin/moderation">Вернуться в модерацию</AppButton>
    </section>
    <section v-else class="prayer-topic-admin product-page" aria-labelledby="prayer-topic-admin-title">
      <header class="product-page__hero">
        <div>
          <p>без предварительного подтверждения</p>
          <h2 id="prayer-topic-admin-title">Одобренные прошения</h2>
          <span>Добавленные здесь темы сразу приходят с сервера в форму пользователя. Прошение по готовой теме публикуется без очереди модерации.</span>
        </div>
      </header>

      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>

      <form class="prayer-topic-admin__form product-form" @submit.prevent="submit">
        <header><div><p>новая тема</p><h3>Добавить готовое прошение</h3></div></header>
        <label><span>Название</span><input v-model="form.name" required minlength="2" maxlength="120" placeholder="Например, О примирении"></label>
        <label><span>Пояснение для пользователя</span><textarea v-model="form.description" maxlength="500" rows="4" placeholder="Кратко объясните, для каких случаев подходит эта тема" /></label>
        <label class="prayer-topic-admin__order"><span>Порядок в списке</span><input v-model.number="form.sortOrder" type="number" min="-100000" max="100000"></label>
        <footer><AppButton type="submit" :disabled="saving || form.name.trim().length < 2">{{ saving ? 'Добавляем…' : 'Добавить в форму' }}</AppButton></footer>
      </form>

      <div v-if="loading" class="product-state"><span class="product-spinner" /> Загружаем готовые прошения…</div>
      <section v-else class="prayer-topic-admin__list" aria-labelledby="prayer-topic-list-title">
        <header><div><p>каталог сервера</p><h3 id="prayer-topic-list-title">Доступные темы · {{ topics.filter(topic => topic.isActive).length }}</h3></div></header>
        <article v-for="topic in orderedTopics" :key="topic.id" :class="{ inactive: !topic.isActive }">
          <div>
            <span>{{ topic.isActive ? 'Доступно без модерации' : 'Скрыто' }}</span>
            <strong>{{ topic.name }}</strong>
            <p>{{ topic.description || 'Без дополнительного пояснения' }}</p>
            <small>Порядок: {{ topic.sortOrder }} · {{ topic.code }}</small>
          </div>
          <div class="prayer-topic-admin__actions">
            <AppButton variant="secondary" :disabled="Boolean(busyId)" @click="openEdit(topic)">Редактировать</AppButton>
            <AppButton :variant="topic.isActive ? 'secondary' : 'primary'" :disabled="Boolean(busyId)" @click="toggleTopic(topic)">
              {{ busyId === topic.id ? 'Сохраняем…' : topic.isActive ? 'Скрыть' : 'Вернуть' }}
            </AppButton>
            <AppButton variant="danger" :disabled="Boolean(busyId)" @click="openDelete(topic)">Удалить из пула</AppButton>
          </div>
        </article>
      </section>
    </section>

    <dialog ref="deleteDialog" class="product-dialog" aria-labelledby="delete-prayer-topic-title" @cancel.prevent="closeDelete">
      <form class="product-form" @submit.prevent="removeTopic">
        <header><div><p>готовое прошение</p><h2 id="delete-prayer-topic-title">Удалить из пула?</h2></div><button type="button" aria-label="Закрыть" :disabled="Boolean(busyId)" @click="closeDelete">×</button></header>
        <p>«{{ topicToDelete?.name }}» исчезнет из формы выбора. Уже созданные по этой теме прошения сохранятся.</p>
        <footer><AppButton type="button" variant="secondary" :disabled="Boolean(busyId)" @click="closeDelete">Отмена</AppButton><AppButton type="submit" variant="danger" :disabled="Boolean(busyId)">{{ busyId ? 'Удаляем…' : 'Удалить из пула' }}</AppButton></footer>
      </form>
    </dialog>

    <dialog ref="editDialog" class="product-dialog" aria-labelledby="edit-prayer-topic-title" @cancel.prevent="closeEdit">
      <form class="product-form" @submit.prevent="saveEdit">
        <header><div><p>готовое прошение</p><h2 id="edit-prayer-topic-title">Редактировать тему</h2></div><button type="button" aria-label="Закрыть" :disabled="Boolean(busyId)" @click="closeEdit">×</button></header>
        <label><span>Название</span><input v-model="editForm.name" required minlength="2" maxlength="120"></label>
        <label><span>Пояснение для пользователя</span><textarea v-model="editForm.description" maxlength="500" rows="4" /></label>
        <label><span>Порядок в списке</span><input v-model.number="editForm.sortOrder" type="number" min="-100000" max="100000"></label>
        <footer><AppButton type="button" variant="secondary" :disabled="Boolean(busyId)" @click="closeEdit">Отмена</AppButton><AppButton type="submit" :disabled="Boolean(busyId) || editForm.name.trim().length < 2">{{ busyId ? 'Сохраняем…' : 'Сохранить изменения' }}</AppButton></footer>
      </form>
    </dialog>
  </AppShell>
</template>

<style scoped>
.prayer-topic-admin { max-width: 980px; margin: 0 auto; }
.prayer-topic-admin__form, .prayer-topic-admin__list { display: grid; gap: 1rem; padding: clamp(1.2rem, 3vw, 2rem); border: 1px solid var(--border-default); border-radius: 1.25rem; background: var(--bg-surface); }
.prayer-topic-admin__form > header p, .prayer-topic-admin__list > header p { color: var(--accent); font-size: .72rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
.prayer-topic-admin__form h3, .prayer-topic-admin__list h3 { margin-top: .25rem; font-size: 1.75rem; }
.prayer-topic-admin__order { max-width: 220px; }
.prayer-topic-admin__form footer { display: flex; justify-content: flex-end; }
.prayer-topic-admin__list article { display: flex; align-items: center; justify-content: space-between; gap: 1.25rem; padding: 1rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.prayer-topic-admin__list article.inactive { opacity: .72; }
.prayer-topic-admin__list article > div { min-width: 0; display: grid; gap: .35rem; }
.prayer-topic-admin__list article span { color: var(--accent); font-size: .7rem; font-weight: 800; text-transform: uppercase; }
.prayer-topic-admin__list article strong { overflow-wrap: anywhere; font-size: 1.1rem; }
.prayer-topic-admin__list article p, .prayer-topic-admin__list article small { color: var(--text-secondary); overflow-wrap: anywhere; }
.prayer-topic-admin__actions { display: flex; flex-shrink: 0; gap: .55rem; }
@media (max-width: 760px) { .prayer-topic-admin__list article { align-items: stretch; flex-direction: column; } .prayer-topic-admin__actions { flex-direction: column; } .prayer-topic-admin__list article .app-button { width: 100%; } }
</style>

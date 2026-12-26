<script setup lang="ts">
import { accountFilterOptions, accountKindOptions, dioceseOptions, statusFilterOptions } from '~/shared/user-options'
import { changeAdminUserStatus, createAdminUser, listAdminUsers, updateAdminUser, type AdminUserDto, type UserStatus } from '~/shared/api/admin'
import { diocesesRequest } from '~/shared/api/auth'
import type { AccountKind } from '~/shared/api/types'

const { accessToken, user: currentUser } = useAuth()
const isOwnAccount = (id: string) => !currentUser.value || currentUser.value.id === id
const users = ref<AdminUserDto[]>([])
const pending = ref(false)
const errorMessage = ref('')
const filters = reactive({ email: '', name: '', status: '' as '' | UserStatus, kind: '' as '' | AccountKind })
const createDialog = ref<HTMLDialogElement | null>(null)
const statusDialog = ref<HTMLDialogElement | null>(null)
const selected = ref<AdminUserDto | null>(null)
const nextStatus = ref<UserStatus>('ACTIVE')
const actionPending = ref(false)
const editingUser = ref<AdminUserDto | null>(null)
const pagination = reactive({ page: 1, limit: 30, total: 0, totalPages: 1 })
const createForm = reactive({
  email: '', displayName: '', accountKind: 'LAYPERSON' as AccountKind,
  dioceseId: '', churchName: '', churchAddress: '', supervisorName: '', supervisorPhone: '',
})
const dioceses = await useAsyncData('admin-user-dioceses', diocesesRequest, { default: () => [] })
const dioceseChoices = computed(() => dioceseOptions(dioceses.data.value))

const resetForm = () => Object.assign(createForm, {
  email: '', displayName: '', accountKind: 'LAYPERSON', dioceseId: '', churchName: '',
  churchAddress: '', supervisorName: '', supervisorPhone: '',
})
const openCreate = () => {
  editingUser.value = null
  resetForm()
  createDialog.value?.showModal()
}
const openEdit = (person: AdminUserDto) => {
  if (isOwnAccount(person.id)) return
  editingUser.value = person
  Object.assign(createForm, {
    email: person.email,
    displayName: person.profile.displayName || '',
    accountKind: person.accountKind,
    dioceseId: person.profile.dioceseId || '',
    churchName: person.profile.churchName || '',
    churchAddress: person.profile.churchAddress || '',
    supervisorName: person.profile.supervisorName || '',
    supervisorPhone: person.profile.supervisorPhone || '',
  })
  createDialog.value?.showModal()
}

const statusLabel = (value: UserStatus) => ({ PENDING: 'Ожидает активации', ACTIVE: 'Активен', BLOCKED: 'Заблокирован', DELETED: 'Удалён' }[value])
const kindLabel = (value: AccountKind) => ({ LAYPERSON: 'Мирянин', CLERGY: 'Священнослужитель', CHURCH: 'Храм' }[value])
const firstVisibleUser = computed(() => pagination.total ? (pagination.page - 1) * pagination.limit + 1 : 0)
const lastVisibleUser = computed(() => Math.min(pagination.page * pagination.limit, pagination.total))
const visiblePages = computed(() => {
  const start = Math.max(1, Math.min(pagination.page - 2, pagination.totalPages - 4))
  const end = Math.min(pagination.totalPages, start + 4)
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index)
})

const load = async (page = pagination.page) => {
  if (!accessToken.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    const result = await listAdminUsers(accessToken.value, {
      page,
      limit: pagination.limit,
      email: filters.email.trim() || undefined,
      displayName: filters.name.trim() || undefined,
      status: filters.status || undefined,
      accountKind: filters.kind || undefined,
    })
    users.value = result.items
    pagination.page = Number(result.meta.page || page)
    pagination.total = Number(result.meta.total || result.items.length)
    pagination.totalPages = Math.max(1, Number(result.meta.totalPages || 1))
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить пользователей' }
  finally { pending.value = false }
}

const submitCreate = async () => {
  if (!accessToken.value || actionPending.value || (editingUser.value && isOwnAccount(editingUser.value.id))) return
  actionPending.value = true
  errorMessage.value = ''
  try {
    const wasEditing = Boolean(editingUser.value)
    const profile = createForm.accountKind === 'LAYPERSON'
      ? { displayName: createForm.displayName.trim() }
      : createForm.accountKind === 'CLERGY'
        ? { displayName: createForm.displayName.trim(), dioceseId: createForm.dioceseId,
            churchName: createForm.churchName.trim(), churchAddress: createForm.churchAddress.trim(),
            supervisorName: createForm.supervisorName.trim(), supervisorPhone: createForm.supervisorPhone.trim() }
        : { dioceseId: createForm.dioceseId, churchName: createForm.churchName.trim(),
            churchAddress: createForm.churchAddress.trim(), supervisorName: createForm.supervisorName.trim() }
    if (editingUser.value) {
      await updateAdminUser(accessToken.value, editingUser.value.id, { accountKind: createForm.accountKind, profile })
    }
    else {
      await createAdminUser(accessToken.value, { email: createForm.email.trim(), accountKind: createForm.accountKind, profile })
    }
    createDialog.value?.close()
    editingUser.value = null
    resetForm()
    await load(wasEditing ? pagination.page : 1)
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось добавить пользователя' }
  finally { actionPending.value = false }
}

const openStatus = (person: AdminUserDto, status: UserStatus) => {
  if (isOwnAccount(person.id)) return
  selected.value = person
  nextStatus.value = status
  statusDialog.value?.showModal()
}

const closeStatusDialog = () => {
  statusDialog.value?.close()
  selected.value = null
}

const changeStatus = async () => {
  if (!accessToken.value || !selected.value || isOwnAccount(selected.value.id) || actionPending.value) return
  actionPending.value = true
  errorMessage.value = ''
  try {
    await changeAdminUserStatus(accessToken.value, selected.value.id, nextStatus.value, 'Статус изменён администратором')
    closeStatusDialog()
    await load(pagination.page)
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось изменить статус' }
  finally { actionPending.value = false }
}

watch(accessToken, () => { void load(1) }, { immediate: true })
useSeoMeta({ title: 'Пользователи — Молитва воина Христова' })
</script>

<template>
  <AppShell title="Пользователи" active="moderation">
    <section class="legacy-users-page">
      <header class="legacy-users-actions"><AppButton @click="openCreate">Добавить пользователя</AppButton></header>
      <form class="legacy-users-filters" @submit.prevent="load(1)">
        <input v-model="filters.email" placeholder="E-mail">
        <input v-model="filters.name" placeholder="Имя">
        <AppSelect v-model="filters.status" label="Статус пользователя" :options="statusFilterOptions" hide-label />
        <AppSelect v-model="filters.kind" label="Тип аккаунта" :options="accountFilterOptions" hide-label />
        <AppButton type="submit" :disabled="pending">Найти</AppButton>
      </form>
      <p v-if="errorMessage" class="product-message product-message--error">{{ errorMessage }}</p>
      <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем пользователей…</div>
      <div v-else-if="users.length" class="legacy-table-wrap"><table class="legacy-data-table"><thead><tr><th>ID</th><th>E-mail</th><th>Имя</th><th>Статус</th><th>Тип аккаунта</th><th>Действие</th></tr></thead><tbody>
        <tr v-for="person in users" :key="person.id">
          <td>{{ person.id }}</td>
          <td><span class="legacy-table-avatar">{{ person.profile.displayName.slice(0, 1).toUpperCase() }}</span>{{ person.email }}</td>
          <td>{{ person.profile.displayName }}</td>
          <td><span class="legacy-status" :class="`legacy-status--${person.status.toLowerCase()}`">{{ statusLabel(person.status) }}</span></td>
          <td>{{ kindLabel(person.accountKind) }}</td>
          <td>
            <span v-if="isOwnAccount(person.id)">Ваш аккаунт</span>
            <AppDropdown v-else :label="`Действия пользователя ${person.profile.displayName}`" compact>
              <button type="button" @click="openEdit(person)">Редактировать</button>
              <button type="button" @click="openStatus(person, 'ACTIVE')">Активировать</button>
              <button type="button" @click="openStatus(person, 'BLOCKED')">Заблокировать</button>
              <button type="button" class="app-dropdown__danger" @click="openStatus(person, 'DELETED')">Удалить</button>
            </AppDropdown>
          </td>
        </tr>
      </tbody></table></div>
      <div v-else class="legacy-empty-row">Пользователей не найдено</div>
      <nav v-if="pagination.total" class="legacy-pagination" aria-label="Страницы пользователей">
        <span>Показано {{ firstVisibleUser }}–{{ lastVisibleUser }} из {{ pagination.total }}</span>
        <div v-if="pagination.totalPages > 1">
          <button type="button" :disabled="pagination.page === 1 || pending" aria-label="Предыдущая страница" @click="load(pagination.page - 1)">‹</button>
          <button v-for="page in visiblePages" :key="page" type="button" :class="{ active: page === pagination.page }" :aria-current="page === pagination.page ? 'page' : undefined" :disabled="pending" @click="load(page)">{{ page }}</button>
          <button type="button" :disabled="pagination.page === pagination.totalPages || pending" aria-label="Следующая страница" @click="load(pagination.page + 1)">›</button>
        </div>
      </nav>
    </section>

    <dialog ref="createDialog" class="product-dialog">
      <form class="product-form" @submit.prevent="submitCreate">
        <header><h2>{{ editingUser ? 'Редактировать пользователя' : 'Добавить пользователя' }}</h2><button type="button" @click="createDialog?.close()">×</button></header>
        <label><span>E-mail</span><input v-model="createForm.email" type="email" required :disabled="Boolean(editingUser)"></label>
        <label v-if="createForm.accountKind !== 'CHURCH'"><span>Имя</span><input v-model="createForm.displayName" required maxlength="192"></label>
        <AppSelect v-model="createForm.accountKind" label="Тип аккаунта" :options="accountKindOptions" />
        <template v-if="createForm.accountKind !== 'LAYPERSON'">
          <AppSelect v-model="createForm.dioceseId" label="Епархия" :options="dioceseChoices" required placeholder="Выберите епархию" />
          <label><span>Храм / монастырь</span><input v-model="createForm.churchName" required maxlength="100"></label>
          <label><span>Адрес храма</span><input v-model="createForm.churchAddress" required maxlength="200"></label>
          <label><span>Имя настоятеля</span><input v-model="createForm.supervisorName" required maxlength="192"></label>
          <label v-if="createForm.accountKind === 'CLERGY'"><span>Телефон настоятеля</span><input v-model="createForm.supervisorPhone" required type="tel" maxlength="20"></label>
        </template>
        <footer><AppButton type="submit" :disabled="actionPending">{{ editingUser ? 'Сохранить' : 'Добавить' }}</AppButton><AppButton type="button" variant="secondary" @click="createDialog?.close()">Закрыть</AppButton></footer>
      </form>
    </dialog>
    <dialog ref="statusDialog" class="confirm-dialog" @close="selected = null"><form @submit.prevent="changeStatus"><h2>Изменить статус пользователя?</h2><p>{{ selected?.email }} — {{ statusLabel(nextStatus) }}</p><div><AppButton type="button" variant="secondary" @click="closeStatusDialog">Отмена</AppButton><AppButton type="submit" :disabled="actionPending">Изменить</AppButton></div></form></dialog>
  </AppShell>
</template>

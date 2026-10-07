<script setup lang="ts">
import { getMyCommunities } from '~/shared/api/community'
import type { CommunityDto } from '~/shared/api/types'

const { user, accessToken, authenticated, bootstrapped, bootstrapError, bootstrap, pending, updateProfile, logout } = useAuth()
const { accountKindLabel, canCreateCommunities, canAccessModeration } = useProductAccess()

const form = reactive({
  displayName: '',
  phone: '',
  address: '',
  churchName: '',
  churchAddress: '',
  supervisorName: '',
  supervisorPhone: '',
})
const saved = ref(false)
const errorMessage = ref('')
const logoutPending = ref(false)
const churchCommunity = ref<CommunityDto | null>(null)
const churchCommunityPending = ref(false)
const churchCommunityError = ref('')

const loadChurchCommunity = async () => {
  churchCommunity.value = null
  churchCommunityError.value = ''
  if (!accessToken.value || user.value?.accountKind !== 'CHURCH') return
  churchCommunityPending.value = true
  try {
    const communities = await getMyCommunities(accessToken.value)
    churchCommunity.value = communities.find(community => community.isChurchCommunity) ?? null
  }
  catch (error) {
    churchCommunityError.value = error instanceof Error
      ? error.message
      : 'Не удалось загрузить сообщество храма'
  }
  finally {
    churchCommunityPending.value = false
  }
}

watch([accessToken, () => user.value?.accountKind], loadChurchCommunity, { immediate: true })

watch(user, (value) => {
  if (!value) return
  form.displayName = value.profile.displayName || ''
  form.phone = String(value.profile.phone || '')
  form.address = String(value.profile.address || '')
  form.churchName = String(value.profile.churchName || '')
  form.churchAddress = String(value.profile.churchAddress || '')
  form.supervisorName = String(value.profile.supervisorName || '')
  form.supervisorPhone = String(value.profile.supervisorPhone || '')
}, { immediate: true })

const submit = async () => {
  saved.value = false
  errorMessage.value = ''
  try {
    await updateProfile({
      displayName: form.displayName.trim(),
      phone: form.phone.trim() || null,
      address: form.address.trim() || null,
      ...(user.value?.accountKind === 'CHURCH'
        ? {
            churchName: form.churchName.trim() || null,
            churchAddress: form.churchAddress.trim() || null,
          }
        : {}),
      ...(user.value?.accountKind === 'CLERGY'
        ? {
            supervisorName: form.supervisorName.trim() || null,
            supervisorPhone: form.supervisorPhone.trim() || null,
          }
        : {}),
    })
    saved.value = true
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось сохранить профиль'
  }
}

const signOut = async () => {
  if (logoutPending.value) return
  logoutPending.value = true
  errorMessage.value = ''
  try {
    await logout()
    await navigateTo('/login')
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось выйти из аккаунта'
  }
  finally {
    logoutPending.value = false
  }
}

useSeoMeta({ title: 'Профиль — Молитва Воина' })
</script>

<template>
  <AppShell title="Профиль" active="profile">
    <section v-if="!bootstrapped" class="product-empty-state">
      <span class="product-spinner" />
      <h2>Восстанавливаем сессию</h2>
      <p>{{ bootstrapError || 'Проверяем сохранённый вход…' }}</p>
      <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton>
    </section>
    <section v-else-if="!authenticated" class="product-empty-state">
      <span aria-hidden="true">●</span>
      <p>личный кабинет</p>
      <h2>Войдите, чтобы открыть профиль</h2>
      <p>После входа здесь появятся данные аккаунта, ваши сообщества и доступные инструменты.</p>
      <AppButton to="/login">Войти</AppButton>
    </section>

    <div v-else-if="user" class="profile-layout">
      <aside class="profile-card">
        <div class="profile-avatar" aria-hidden="true">{{ user.profile.displayName.slice(0, 1).toUpperCase() }}</div>
        <div>
          <p>ваш аккаунт</p>
          <h2>{{ user.profile.displayName }}</h2>
          <span>{{ accountKindLabel }}</span>
        </div>
        <dl>
          <div><dt>Email</dt><dd>{{ user.email || 'Не указан' }}</dd></div>
          <div><dt>Статус</dt><dd>{{ user.status === 'ACTIVE' ? 'Активен' : user.status }}</dd></div>
          <div><dt>Доступ</dt><dd>{{ canCreateCommunities ? 'Создание сообществ и эфиров' : 'Участие и просмотр' }}</dd></div>
        </dl>
        <div class="profile-card__actions">
          <AppButton
            v-if="user.accountKind === 'CHURCH' && churchCommunity"
            :to="`/communities/${churchCommunity.id}`"
          >Перейти к сообществу храма</AppButton>
          <AppButton
            v-else-if="user.accountKind === 'CHURCH' && canCreateCommunities && !churchCommunityPending"
            to="/communities?create=church"
          >Создать сообщество храма</AppButton>
          <AppButton
            v-else-if="user.accountKind === 'CHURCH' && churchCommunityPending"
            :disabled="true"
          >Ищем сообщество…</AppButton>
          <p v-if="churchCommunityError" class="product-message product-message--error" role="alert">{{ churchCommunityError }}</p>
          <AppButton v-if="canAccessModeration" to="/landing" variant="secondary">Перейти на лендинг</AppButton>
          <button class="profile-logout" type="button" :disabled="logoutPending" @click="signOut">{{ logoutPending ? 'Выходим…' : 'Выйти из аккаунта' }}</button>
        </div>
      </aside>

      <section class="profile-editor" aria-labelledby="profile-editor-title">
        <header>
          <p>основные данные</p>
          <h2 id="profile-editor-title">Настройки профиля</h2>
          <span>Эти данные используются в сообществах и молитвенных трансляциях.</span>
        </header>

        <form class="product-form" @submit.prevent="submit">
          <label>
            <span>Отображаемое имя</span>
            <input v-model="form.displayName" required maxlength="192" autocomplete="name">
          </label>
          <div class="product-form__row">
            <label>
              <span>Телефон</span>
              <input v-model="form.phone" maxlength="50" inputmode="tel" autocomplete="tel" placeholder="+7 900 000-00-00">
            </label>
            <label>
              <span>Город или адрес</span>
              <input v-model="form.address" maxlength="300" autocomplete="street-address">
            </label>
          </div>

          <template v-if="user.accountKind === 'CHURCH'">
            <div class="product-form__divider"><span>Данные храма</span></div>
            <label>
              <span>Название храма</span>
              <input v-model="form.churchName" maxlength="150">
            </label>
            <label>
              <span>Адрес храма</span>
              <input v-model="form.churchAddress" maxlength="300">
            </label>
          </template>

          <template v-if="user.accountKind === 'CLERGY'">
            <div class="product-form__divider"><span>Церковное служение</span></div>
            <div class="product-form__row">
              <label>
                <span>Имя духовного руководителя</span>
                <input v-model="form.supervisorName" maxlength="192">
              </label>
              <label>
                <span>Телефон руководителя</span>
                <input v-model="form.supervisorPhone" maxlength="50" inputmode="tel">
              </label>
            </div>
          </template>

          <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
          <p v-if="saved" class="product-message product-message--success" role="status">Профиль сохранён.</p>
          <div class="product-form__actions">
            <AppButton type="submit" :disabled="pending || !form.displayName.trim()">{{ pending ? 'Сохраняем…' : 'Сохранить изменения' }}</AppButton>
          </div>
        </form>
      </section>
    </div>
  </AppShell>
</template>

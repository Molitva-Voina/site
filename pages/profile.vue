<script setup lang="ts">
import { diocesesRequest } from '~/shared/api/auth'

const { user, authenticated, bootstrapped, bootstrapError, bootstrap, pending, uploadAvatar } = useAuth()
const { accountKindLabel } = useProductAccess()
const avatarInput = ref<HTMLInputElement | null>(null)
const avatarError = ref('')
const avatarSaved = ref(false)
const dioceses = await useAsyncData('profile-dioceses', diocesesRequest, { default: () => [] })
const dioceseName = computed(() => dioceses.data.value.find(item => item.id === user.value?.profile.dioceseId)?.name || '-- Не выбрано --')

const chooseAvatar = () => avatarInput.value?.click()
const changeAvatar = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  avatarError.value = ''
  avatarSaved.value = false
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    avatarError.value = 'Выберите изображение JPG, PNG или WebP.'
    return
  }
  try {
    await uploadAvatar(file)
    avatarSaved.value = true
  }
  catch (error) {
    avatarError.value = error instanceof Error ? error.message : 'Не удалось загрузить фотографию'
  }
}

useSeoMeta({ title: 'Профиль — Молитва воина Христова' })
</script>

<template>
  <AppShell title="Профиль" breadcrumb="Данные аккаунта" active="profile">
    <section v-if="!bootstrapped" class="legacy-loading">
      {{ bootstrapError || 'Загрузка…' }}
      <button v-if="bootstrapError" class="legacy-btn legacy-btn--secondary" type="button" @click="bootstrap">Повторить</button>
    </section>
    <AuthRequiredState
      v-else-if="!authenticated"
      title="Войдите, чтобы открыть профиль"
      description="Профиль и настройки доступны только после входа в аккаунт."
      action="profile"
    />
    <div v-else-if="user" class="legacy-profile-layout">
      <aside class="legacy-profile-card">
        <div class="legacy-profile-avatar">
          <img v-if="user.profile.avatarUrl" :src="user.profile.avatarUrl" alt="user-profile-image">
          <span v-else>{{ user.profile.displayName.slice(0, 1).toUpperCase() }}</span>
          <button type="button" :disabled="pending" aria-label="Изменить фотографию" @click="chooseAvatar">▣</button>
          <input ref="avatarInput" type="file" accept="image/jpeg,image/png,image/webp" hidden @change="changeAvatar">
        </div>
        <h2>{{ user.profile.churchName || user.profile.displayName }}</h2>
        <p>{{ accountKindLabel }}</p>
        <small v-if="pending">Загрузка…</small>
        <small v-else-if="avatarSaved">Фотография сохранена</small>
        <small v-else-if="avatarError" class="legacy-profile-error">{{ avatarError }}</small>
      </aside>

      <section class="legacy-profile-data">
        <header>Ваши данные</header>
        <div class="legacy-profile-fields">
          <label v-if="user.accountKind !== 'CHURCH'"><span>Имя</span><input :value="user.profile.displayName" disabled></label>
          <label><span>E-mail</span><input :value="user.email || ''" disabled></label>
          <label v-if="user.accountKind === 'LAYPERSON'"><span>Телефон</span><input :value="user.profile.phone || ''" disabled></label>
          <label><span>Населенный пункт</span><input :value="user.profile.address || ''" disabled></label>
          <template v-if="user.accountKind !== 'LAYPERSON'">
            <label><span>Епархия</span><input :value="dioceseName" disabled></label>
            <label><span>Название храма / монастыря</span><input :value="user.profile.churchName || ''" disabled></label>
            <label><span>Адрес храма / монастыря</span><input :value="user.profile.churchAddress || ''" disabled></label>
            <label><span>Имя настоятеля</span><input :value="user.profile.supervisorName || ''" disabled></label>
            <label><span>Телефон настоятеля</span><input :value="user.profile.supervisorPhone || ''" disabled></label>
          </template>
        </div>
      </section>
    </div>
  </AppShell>
</template>

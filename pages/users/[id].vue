<script setup lang="ts">
import { getPublicUserProfile } from '~/shared/api/users'

const route = useRoute()
const { accessToken, user } = useAuth()
const id = computed(() => String(route.params.id))
const profile = await useAsyncData(
  () => `public-user-${id.value}`,
  () => getPublicUserProfile(accessToken.value!, id.value),
  { server: false, watch: [id, accessToken] },
)
const kindLabel = computed(() => profile.data.value?.accountKind === 'CHURCH'
  ? 'Храм'
  : profile.data.value?.accountKind === 'CLERGY'
    ? 'Священнослужитель'
    : 'Мирянин')

useSeoMeta({ title: () => `${profile.data.value?.displayName || 'Профиль'} — Молитва воина Христова` })
</script>

<template>
  <AppShell title="Профиль участника" breadcrumb="Профиль">
    <section v-if="profile.data.value" class="public-user-profile">
      <div class="public-user-profile__avatar">
        <img v-if="profile.data.value.avatarUrl" :src="profile.data.value.avatarUrl" alt="">
        <span v-else>{{ profile.data.value.displayName.slice(0, 1).toUpperCase() }}</span>
      </div>
      <div>
        <p>{{ kindLabel }}<template v-if="profile.data.value.verified"> · подтверждён</template></p>
        <h1>{{ profile.data.value.displayName }}</h1>
        <dl>
          <template v-if="profile.data.value.churchName"><dt>Храм</dt><dd>{{ profile.data.value.churchName }}</dd></template>
          <template v-if="profile.data.value.churchAddress"><dt>Адрес</dt><dd>{{ profile.data.value.churchAddress }}</dd></template>
          <template v-if="profile.data.value.diocese"><dt>Епархия</dt><dd>{{ profile.data.value.diocese.name }}</dd></template>
        </dl>
        <AppButton v-if="user?.id !== id" :to="`/messenger?id=${id}`">Написать сообщение</AppButton>
      </div>
    </section>
    <div v-else-if="profile.pending.value" class="product-state"><span class="product-spinner" /> Загружаем профиль…</div>
    <div v-else class="product-empty-state"><span>!</span><h2>Профиль недоступен</h2><p>{{ profile.error.value?.message || 'Пользователь не найден.' }}</p></div>
  </AppShell>
</template>

<style scoped>
.public-user-profile { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 28px; max-width: 760px; margin: 0 auto; padding: 32px; border: 1px solid #e9ebec; border-radius: 6px; background: #fff; }
.public-user-profile__avatar { display: grid; width: 120px; height: 120px; overflow: hidden; place-items: center; border-radius: 50%; background: #e2e5f1; color: #405189; font-size: 44px; font-weight: 700; }
.public-user-profile__avatar img { width: 100%; height: 100%; object-fit: cover; }
.public-user-profile p { margin: 0 0 6px; color: #878a99; font-size: 12px; }
.public-user-profile h1 { margin: 0 0 20px; color: #495057; }
.public-user-profile dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 16px; margin: 0 0 24px; }
.public-user-profile dt { color: #878a99; }
.public-user-profile dd { margin: 0; color: #495057; }
@media (max-width: 600px) { .public-user-profile { grid-template-columns: 1fr; padding: 22px; } }
</style>

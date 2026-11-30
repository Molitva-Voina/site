<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  description?: string
  action?: string
}>(), {
  title: 'Войдите в аккаунт',
  description: 'Без аккаунта этот раздел доступен только для просмотра публичных материалов.',
  action: '',
})

const { requireAuth } = useAuthRequired()
</script>

<template>
  <div class="product-empty-state auth-required-state">
    <span aria-hidden="true">☦</span>
    <p>требуется авторизация</p>
    <h2>{{ props.title }}</h2>
    <p>{{ props.description }}</p>
    <AppButton @click="requireAuth({ reason: props.description, action: props.action })">Войти или зарегистрироваться</AppButton>
  </div>
</template>

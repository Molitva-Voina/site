<script setup lang="ts">
type ModerationSection =
  | 'users'
  | 'reviews'
  | 'prayers'
  | 'library'
  | 'tags'
  | 'landing'
  | 'prayer-request-topics'
  | 'prayer-requests'
  | 'miracles'
  | 'posts'
  | 'overview'

const props = withDefaults(defineProps<{
  activeSection?: ModerationSection
  eyebrow?: string
  title?: string
  description?: string
}>(), {
  activeSection: 'overview',
  eyebrow: 'управление и модерация',
  title: 'Администраторская',
  description: 'Управляйте пользователями, контентом и очередями проверки в одном рабочем пространстве.',
})
const navigation = ref<HTMLElement | null>(null)
const { authenticated, bootstrapped } = useAuth()

const {
  hasPermission,
  canManagePrayerCatalog,
  canManageLibrary,
  canManageLanding,
  canManagePrayerRequestTopics,
  canModeratePrayerRequests,
  canModerateMiracles,
  canModerateContent,
} = useProductAccess()

const items = computed(() => [
  {
    id: 'posts' as const,
    label: 'Скрытые публикации',
    to: '/admin/posts',
    visible: canModerateContent.value,
  },
  {
    id: 'users' as const,
    label: 'Пользователи',
    to: { path: '/admin/moderation', query: { section: 'users' } },
    visible: hasPermission('identity.users.read'),
  },
  {
    id: 'reviews' as const,
    label: 'Подтверждения',
    to: { path: '/admin/moderation', query: { section: 'reviews' } },
    visible: hasPermission('identity.users.review'),
  },
  {
    id: 'prayers' as const,
    label: 'Молитвослов',
    to: { path: '/admin/moderation', query: { section: 'prayers' } },
    visible: canManagePrayerCatalog.value,
  },
  {
    id: 'library' as const,
    label: 'Библиотека',
    to: { path: '/admin/moderation', query: { section: 'library' } },
    visible: canManageLibrary.value,
  },
  {
    id: 'tags' as const,
    label: 'Теги',
    to: { path: '/admin/moderation', query: { section: 'tags' } },
    visible: canManagePrayerCatalog.value,
  },
  {
    id: 'landing' as const,
    label: 'Лендинг',
    to: { path: '/landing', query: { edit: '1' } },
    visible: canManageLanding.value,
  },
  {
    id: 'prayer-request-topics' as const,
    label: 'Готовые прошения',
    to: '/admin/prayer-request-topics',
    visible: canManagePrayerRequestTopics.value,
  },
  {
    id: 'prayer-requests' as const,
    label: 'Подтверждение прошений',
    to: '/admin/prayer-requests',
    visible: canModeratePrayerRequests.value,
  },
  {
    id: 'miracles' as const,
    label: 'Подтверждение чудес',
    to: '/admin/miracles',
    visible: canModerateMiracles.value,
  },
].filter(item => item.visible))

const revealActiveSection = async () => {
  await nextTick()
  if (!navigation.value || navigation.value.scrollWidth <= navigation.value.clientWidth) return
  navigation.value.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({
    behavior: 'smooth',
    block: 'nearest',
    inline: 'center',
  })
}

onMounted(revealActiveSection)
watch(() => props.activeSection, revealActiveSection)
</script>

<template>
  <AuthRequiredState
    v-if="bootstrapped && !authenticated"
    title="Войдите, чтобы открыть служебный раздел"
    description="Модерация доступна только авторизованным пользователям с соответствующими правами."
    action="moderation"
  />
  <section v-else class="moderation-page" aria-labelledby="moderation-workspace-title">
    <header class="moderation-hero">
      <div>
        <p>{{ eyebrow }}</p>
        <h2 id="moderation-workspace-title">{{ title }}</h2>
        <span>{{ description }}</span>
      </div>
      <slot name="summary" />
    </header>

    <nav ref="navigation" class="moderation-tabs" aria-label="Разделы модерации">
      <NuxtLink
        v-for="item in items"
        :key="item.id"
        :to="item.to"
        :class="{ active: props.activeSection === item.id }"
        :aria-current="props.activeSection === item.id ? 'page' : undefined"
      >
        {{ item.label }}
        <slot :name="`badge-${item.id}`" />
      </NuxtLink>
    </nav>

    <slot />
  </section>
</template>

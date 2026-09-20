<script setup lang="ts">
const { theme } = useLandingTheme()

useHead(() => ({
  link: [{
    key: 'site-favicon',
    rel: 'icon',
    type: 'image/svg+xml',
    href: theme.value === 'warm' ? '/favicon-warm.svg' : '/favicon-dark.svg',
  }],
}))
</script>

<template>
  <NuxtPage />
</template>

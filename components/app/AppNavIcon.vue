<script setup lang="ts">
defineProps<{ name: string }>()
</script>

<template>
  <span class="legacy-nav-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24">
      <template v-if="name === 'request'">
        <circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" />
      </template>
      <template v-else-if="name === 'home'">
        <path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10M9 20v-6h6v6" />
      </template>
      <template v-else-if="name === 'feed'">
        <path d="M5 5h14v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9h2m0-4v14a2 2 0 0 1-2 2M8 9h8M8 13h8M8 17h5" />
      </template>
      <template v-else-if="name === 'menu'">
        <rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" />
      </template>
      <template v-else-if="name === 'profile'">
        <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
      </template>
      <template v-else-if="name === 'communities' || name === 'my-communities'">
        <path d="M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2" /><circle cx="9.5" cy="7" r="3" /><path d="M16 4.5a3 3 0 0 1 0 5.8M21 20v-2a4 4 0 0 0-3-3.7" />
      </template>
      <template v-else-if="name === 'broadcasts'">
        <rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3z" />
      </template>
      <template v-else-if="name === 'prayer-request'">
        <path d="M6 3h12v18H6zM9 7h6M9 11h6" /><path d="M12 17c-2.2-1.3-3-2.2-3-3.3 0-1.6 2-2.2 3-1 1-1.2 3-.6 3 1 0 1.1-.8 2-3 3.3Z" />
      </template>
      <template v-else-if="name === 'miracles'">
        <path d="m12 3 1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5zM18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8zM5 14l.7 1.8 1.8.7-1.8.7L5 19l-.7-1.8-1.8-.7 1.8-.7z" />
      </template>
      <template v-else-if="name === 'prayerbook'">
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v17H6.5A2.5 2.5 0 0 0 4 22zM20 5.5A2.5 2.5 0 0 0 17.5 3H13v17h4.5A2.5 2.5 0 0 1 20 22z" /><path d="M8 7h1M16 7h1" />
      </template>
      <template v-else-if="name === 'library'">
        <path d="m4 6 8-3 8 3-8 3zM4 10l8 3 8-3M4 14l8 3 8-3M4 18l8 3 8-3" />
      </template>
      <template v-else-if="name === 'landing'">
        <path d="M4 4h16v12H4zM8 20h8M12 16v4" /><path d="m14.5 7.5 2 2M9 13l1-3 5.5-5.5 2 2L12 12z" />
      </template>
      <template v-else-if="name === 'moderation'">
        <path d="M12 3 20 6v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6z" /><path d="m8.5 12 2.2 2.2 4.8-5" />
      </template>
      <template v-else-if="name === 'support'">
        <path d="M4 13v-1a8 8 0 0 1 16 0v1" /><path d="M4 13h3v6H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 1-2ZM20 13h-3v6h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-1-2ZM17 19c0 1-1 2-3 2h-2" />
      </template>
      <template v-else-if="name === 'contacts'">
        <path d="M5 4h14v16H5z" /><circle cx="12" cy="9" r="2.5" /><path d="M8 17c.7-2 2-3 4-3s3.3 1 4 3" />
      </template>
      <template v-else-if="name === 'logout'">
        <path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H9" />
      </template>
      <circle v-else cx="12" cy="12" r="8" />
    </svg>
  </span>
</template>

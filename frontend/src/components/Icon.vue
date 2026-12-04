<template>
  <!-- 线性图标，自己画的（不用 emoji、不引图标库）；颜色跟 currentColor -->
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'today'"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></template>
    <template v-else-if="name === 'courses'"><rect x="4" y="4" width="16" height="12" rx="2" /><path d="M8 20h8" /><path d="M10.5 7.5v5l4-2.5Z" /></template>
    <template v-else-if="name === 'notes'"><path d="M6 4h9l3 3v13H6Z" /><path d="M9 11h6M9 15h4" /></template>
    <template v-else-if="name === 'me'"><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 6 0 0 1 14 0" /></template>
    <path v-else-if="name === 'back'" d="M15 5l-7 7 7 7" />
    <path v-else-if="name === 'chev'" d="M10 6l6 6-6 6" />
    <path v-else-if="name === 'close'" d="M6 6l12 12M18 6 6 18" />
    <template v-else-if="name === 'check'"><path d="M5 12.5l4.5 4.5L19 7.5" /></template>
    <template v-else-if="name === 'play'"><path d="M8 5.5v13l10.5-6.5Z" /></template>
    <template v-else-if="name === 'audio'"><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="4" y="14" width="4" height="6" rx="1.5" /><rect x="16" y="14" width="4" height="6" rx="1.5" /></template>
  </svg>
</template>

<script setup>
defineProps({ name: { type: String, required: true }, size: { type: [Number, String], default: 22 } })
</script>

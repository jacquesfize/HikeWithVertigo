<script lang="ts">
export const ICONS = {
  file: 'M6 3h8l5 5v13H6zM14 3v5h5M12.5 18v-6.5M9.5 14l3-3 3 3',
  gpx: 'M3 21h11a3.5 3.5 0 0 0 0-7H6M16.5 11c-3-3-4.5-4.5-4.5-6a4.5 4 0 0 1 9 0c0 1.5-1.5 3-4.5 6zM16.5 5h.01',
  print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9h.01',
  previous: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M9 6v12M15 6v12',
  forward: 'M12 20V4M5.5 10.5L12 4l6.5 6.5',
  backward: 'M12 4v16M5.5 13.5L12 20l6.5-6.5',
  whole: 'M5.5 16.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18.5 3.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7.5 18.5H15a3.25 3.25 0 0 0 0-6.5H9a3.25 3.25 0 0 1 0-6.5h7.5',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  fullscreenExit: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  contours: 'M10 3.5c5-1.5 11 2 11 7.5 0 6-5 10-10.5 9.5C5.5 20 3 16.5 3 12.5S6 4.7 10 3.5zM11.5 8.5c3-.7 5 .7 5 3 0 2.8-2.5 4.5-5 4.3s-4-1.6-4-3.3 1.5-3.4 4-4z',
  offline: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  noNetwork: 'M3 3l18 18M5 12a10 10 0 0 1 4-2.4M2 8.5A15 15 0 0 1 6 6M12.5 5a15 15 0 0 1 9.5 3.5M15 10.2a10 10 0 0 1 4 1.8M8.5 15.5a5 5 0 0 1 7 0M12 19.5h.01',
  distance: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
  ascent: 'M5 19L19 5M9 5h10v10',
  descent: 'M5 5l14 14M19 9v10H9',
  altitude: 'M2 19L9 6l4.5 8L16 10l6 9z',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5.5M12 7.5h.01',
  walk: 'M13.5 5.4a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6zM12.5 8.5L10.5 14l3.5 2.5V21M10.5 14L8 21M12.5 8.5L8.5 10 7 13M12.5 8.5l2.5 3.5 3 1',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6L6 18',
}
export type IconName = keyof typeof ICONS
</script>
<script setup lang="ts">
defineProps<{ name: IconName }>()
</script>

<template>
  <svg viewBox="0 0 24 24" width="20" height="20" class="shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="ICONS[name]" />
  </svg>
</template>

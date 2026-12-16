<script setup lang="ts">
import type { HudIconName } from '../utils/hudIcons';

withDefaults(
  defineProps<{
    name: HudIconName;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  }>(),
  {
    size: 'md',
  },
);
</script>

<template>
  <svg
    class="m-ico hud-ico"
    :class="`hud-ico-${size}`"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <!-- 载具三基准：飞机 / 跑车 / 叮铛车 + 水上载具 -->
    <path
      v-if="name === 'heli'"
      d="M3 6h18M12 6v4m-5 0h9l3 3v3H7v-6zm-4 3h4m-1 6h12"
    />
    <path
      v-else-if="name === 'car'"
      d="M3 14l2-5h14l2 5v4h-2a2 2 0 1 1-4 0H9a2 2 0 1 1-4 0H3v-4z"
    />
    <template v-else-if="name === 'moto'">
      <circle cx="6.2" cy="16.8" r="3" />
      <circle cx="18.2" cy="16.8" r="3" />
      <path d="M6.2 16.8h4.6l2.8-5.6h3.2M13.6 11.2l-2.6-2.4H8.6m6.8 0l2.8 8M15 7.4h2.8" />
    </template>
    <template v-else-if="name === 'tram'">
      <rect x="4" y="5" width="16" height="12" rx="2" />
      <path d="M4 11h16M7 17v2m10-2v2" />
    </template>
    <path
      v-else-if="name === 'boat'"
      d="M3 15l2.5 4h13L21 15H3zm9-11v11m0-10l6 7h-6"
    />
    <path
      v-else-if="name === 'swan'"
      d="M9 7a2.5 2.5 0 0 1 5 0c0 2.2-3 3.5-3 5.5h7a3.5 3.5 0 0 1-3.5 3.5h-6A3.5 3.5 0 0 1 5 12.5h4M3 19c2-1 4-1 6 0s4 1 6 0 4-1 6 0"
    />

    <!-- 对战、兵器与操控动作 -->
    <path
      v-else-if="name === 'swords'"
      d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6m-3 3l4 4M9.5 17.5L21 6V3h-3L6.5 14.5M11 19l-6-6m3 3l-4 4"
    />
    <path
      v-else-if="name === 'flag'"
      d="M5 21V4m0 0h12l-2.8 4L17 12H5"
    />
    <path
      v-else-if="name === 'bow'"
      d="M6 18c0-6.6 5.4-12 12-12M5 19L19 5m-5 0h5v5M4 14l6 6"
    />
    <template v-else-if="name === 'crosshair'">
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v4m0 12v4M2 12h4m12 0h4" />
      <circle cx="12" cy="12" r="1.4" />
    </template>
    <path
      v-else-if="name === 'bolt'"
      d="M13 2L4.5 13.5H11L10 22l9.5-11.5H13L13 2z"
    />
    <path
      v-else-if="name === 'swap'"
      d="M17 4l3 3-3 3M4 7h16M7 20l-3-3 3-3m13 3H4"
    />
    <path
      v-else-if="name === 'stow'"
      d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3M12 4v11m-4-4l4 4 4-4"
    />
    <path
      v-else-if="name === 'exit-ride'"
      d="M9 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4m7 13l4-5-4-5m4 5H9"
    />
    <path
      v-else-if="name === 'arrow-down'"
      d="M12 5v14m-5-5l5 5 5-5"
    />
    <path
      v-else-if="name === 'chevron-left'"
      d="M15 6l-6 6 6 6"
    />
    <path
      v-else-if="name === 'chevron-right'"
      d="M9 6l6 6-6 6"
    />
    <path
      v-else-if="name === 'drift'"
      d="M5 19c2-4 6-5 10-7s4-5 4-8m-3 0h3v3M4 15c3 0 6 1 9 4"
    />
    <path
      v-else-if="name === 'reset'"
      d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5"
    />
    <!-- QQ飞车手游风格驾驶图标：翼形左右转向 / 赛车甩尾漂移 / 氮气瓶喷射 / 倒车制动 / 赛车复位 -->
    <template v-else-if="name === 'qq-left'">
      <polygon points="13.5,5.5 6,12 13.5,18.5 11.2,12" fill="currentColor" stroke="currentColor" stroke-linejoin="round" />
      <path d="M18 7.5L13.5 12l4.5 4.5" stroke-width="2" />
    </template>
    <template v-else-if="name === 'qq-right'">
      <polygon points="10.5,5.5 18,12 10.5,18.5 12.8,12" fill="currentColor" stroke="currentColor" stroke-linejoin="round" />
      <path d="M6 7.5L10.5 12 6 16.5" stroke-width="2" />
    </template>
    <template v-else-if="name === 'qq-drift'">
      <path
        d="M11.8 6.2l6.2-2.2a1.4 1.4 0 0 1 1.8.9l1.2 3.3a1.4 1.4 0 0 1-.8 1.8l-6.2 2.2a1.4 1.4 0 0 1-1.8-.9L11 8a1.4 1.4 0 0 1 .8-1.8z"
        fill="currentColor"
      />
      <path d="M11.6 11.4C8.4 12.6 6.2 15.2 4.2 19.2" stroke-width="2.2" />
      <path d="M15.4 12.8C12 14.3 9.8 16.8 8.4 20.2" stroke-width="2.2" />
    </template>
    <template v-else-if="name === 'qq-nitro'">
      <path
        d="M14.4 5.2l4.4 4.4-7.2 7.2-4.4-4.4 7.2-7.2z"
        fill="currentColor"
      />
      <path d="M16.8 4.4l2.8 2.8M18.2 3l2.8 2.8" stroke-width="1.9" />
      <path d="M7.6 13.8L3.8 17.6M10.2 16.4L6.4 20.2M6.2 18.8l-2.4 1.4 1.4-2.4" stroke-width="2.1" />
    </template>
    <template v-else-if="name === 'qq-brake'">
      <path d="M7.5 5.5L12 10l4.5-4.5M7.5 11L12 15.5 16.5 11" stroke-width="2.1" />
      <path d="M6 19h12" stroke-width="2.4" />
    </template>
    <template v-else-if="name === 'qq-reset'">
      <path d="M4.2 12a7.8 7.8 0 1 0 2.3-5.5L4 9" stroke-width="1.8" />
      <path d="M4 4.8V9h4.2" stroke-width="1.8" />
      <path d="M8.6 13.5l1-2.5h4.8l1 2.5v1.8h-6.8v-1.8z" fill="currentColor" />
    </template>

    <!-- 烟花与局内社交动作 -->
    <template v-else-if="name === 'firework'">
      <circle cx="12" cy="12" r="2" />
      <path d="M12 3v3.5m0 11V21M3 12h3.5m11 0H21M5.6 5.6l2.5 2.5m7.8 7.8l2.5 2.5m0-12.8l-2.5 2.5M8.1 15.9l-2.5 2.5" />
    </template>
    <path
      v-else-if="name === 'sparkle'"
      d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3zm7 12l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"
    />
    <path
      v-else-if="name === 'rocket'"
      d="M4.5 16.5c-1.5 1.3-2 4.5-2 4.5s3.2-.5 4.5-2c.8-.9.8-2.1 0-2.8-.7-.7-1.9-.7-2.5.3zM12 15l-3-3a22 22 0 0 1 3.8-6.5A12.8 12.8 0 0 1 21 3a12.8 12.8 0 0 1-2.5 8.2A22 22 0 0 1 12 15zm-3-3H4s.8-3 3-4m5 7v5s3-.8 4-3"
    />
    <path
      v-else-if="name === 'fountain'"
      d="M12 20V8m0 0c0-2.8-2.2-4.5-4.5-4.5S3 5.2 3 8m9 0c0-2.8 2.2-4.5 4.5-4.5S21 5.2 21 8M7 20c0-3 2-5 5-5s5 2 5 5M4 20h16"
    />
    <path
      v-else-if="name === 'seat'"
      d="M7 4v9h10V9M7 13l-2 7m12-7l2 7M5 16h14"
    />
    <path
      v-else-if="name === 'wave-hand'"
      d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V14a5.5 5.5 0 0 1-11 0v-3a1.5 1.5 0 0 1 3 0M4 7c.5-1.5 1.5-2.5 3-3m13 3c-.5-1.5-1.5-2.5-3-3"
    />
    <template v-else-if="name === 'cheer'">
      <circle cx="12" cy="5" r="2" />
      <path d="M5 4l4 5h6l4-5M10 9v5l-2 6m6-11v5l2 6" />
    </template>
    <path
      v-else-if="name === 'clap'"
      d="M12 2v2.5M7 4l1.5 2M17 4l-1.5 2M8 13l3.5-3.5a1.5 1.5 0 0 1 2.1 2.1L11 14.2m2.6-2.6l1.4-1.4a1.5 1.5 0 0 1 2.1 2.1l-3.8 3.8a4.5 4.5 0 0 1-6.4 0L5.2 14.4a1.5 1.5 0 0 1 2.1-2.1L9 14"
    />
    <template v-else-if="name === 'meditate'">
      <circle cx="12" cy="5" r="2" />
      <path d="M12 9v5m-5 2l5-3 5 3M5 19c2-1.5 4.5-2 7-2s5 .5 7 2" />
    </template>
    <template v-else-if="name === 'emote'">
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2M9 9.5h.01M15 9.5h.01" />
    </template>

    <!-- 自然生态、景点设施与光影昼夜 -->
    <path
      v-else-if="name === 'bird'"
      d="M16 7h.01M3.5 17H12a7.5 7.5 0 0 0 7.5-7.5V7a3.5 3.5 0 0 0-6.4-2L3.5 17zm16-10l2.5 1-2.5 1"
    />
    <path
      v-else-if="name === 'fish'"
      d="M6.5 12c2.2-3.8 6.8-5 11.5-2.5-1.4 1.7-1.4 3.3 0 5-4.7 2.5-9.3 1.3-11.5-2.5zm0 0L3 9v6l3.5-3zm8.5-.5h.01"
    />
    <path
      v-else-if="name === 'lotus'"
      d="M12 4c2.2 2.8 3.2 5.6 2.8 8.5-.4 2.2-1.4 3.8-2.8 4.5-1.4-.7-2.4-2.3-2.8-4.5C8.8 9.6 9.8 6.8 12 4zm0 13c3.5-.3 6.5-2.5 8-6.5-2.8-.4-5.2.6-6.8 2.8M12 17c-3.5-.3-6.5-2.5-8-6.5 2.8-.4 5.2.6 6.8 2.8M7 20h10"
    />
    <template v-else-if="name === 'ferris'">
      <circle cx="12" cy="10" r="7" />
      <circle cx="12" cy="10" r="1.8" />
      <path d="M12 3v14M5 10h14M7.5 15.5L5 21m11.5-5.5L19 21M4 21h16" />
    </template>
    <path
      v-else-if="name === 'cube'"
      d="M12 2l8.5 4.8v10.4L12 22l-8.5-4.8V6.8L12 2zm0 0v10m8.5-5.2L12 12 3.5 6.8"
    />
    <template v-else-if="name === 'camera'">
      <path d="M4 8h3l2-2.5h6L17 8h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z" />
      <circle cx="12" cy="13.5" r="3.2" />
    </template>
    <template v-else-if="name === 'lantern'">
      <rect x="7" y="6" width="10" height="11" rx="4" />
      <path d="M12 2v4M9 6h6M9 17h6m-3 0v5M7.5 11.5h9" />
    </template>
    <path
      v-else-if="name === 'moon'"
      d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"
    />
    <template v-else-if="name === 'sun'">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8m10.6 10.6l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </template>
    <path
      v-else-if="name === 'waves'"
      d="M2 9c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 6 0M2 15c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 6 0"
    />
    <template v-else-if="name === 'film'">
      <rect x="3" y="5" width="14" height="14" rx="2" />
      <path d="M17 10l4-2.5v9L17 14" />
    </template>
    <template v-else-if="name === 'compass'">
      <circle cx="12" cy="12" r="9" />
      <polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" />
    </template>
    <path
      v-else-if="name === 'emblem'"
      d="M12 3l9 9-9 9-9-9 9-9zm0 4.5L7.5 12 12 16.5 16.5 12 12 7.5z"
    />

    <!-- 顶栏工具、系统设置、音频、联机与卜算书院 -->
    <path
      v-else-if="name === 'fullscreen-enter'"
      d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"
    />
    <path
      v-else-if="name === 'fullscreen-exit'"
      d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"
    />
    <path
      v-else-if="name === 'chat'"
      d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.7 8.7 0 0 1-3.8-.9L3 20.5l1.6-4.8a8.3 8.3 0 0 1-1.1-4.2 8.5 8.5 0 0 1 9-8.4 8.5 8.5 0 0 1 8.5 8.4zM8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"
    />
    <path
      v-else-if="name === 'close'"
      d="M18 6L6 18M6 6l12 12"
    />
    <path
      v-else-if="name === 'check'"
      d="M5 12.5l4.5 4.5L19 7.5"
    />
    <polygon
      v-else-if="name === 'star'"
      points="12,3 14.8,8.6 21,9.5 16.5,13.9 17.6,20.1 12,17.2 6.4,20.1 7.5,13.9 3,9.5 9.2,8.6"
    />
    <path
      v-else-if="name === 'bell'"
      d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"
    />
    <template v-else-if="name === 'volume-on'">
      <polygon points="11,5 6,9 2,9 2,15 6,15 11,19" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
    </template>
    <template v-else-if="name === 'volume-off'">
      <polygon points="11,5 6,9 2,9 2,15 6,15 11,19" />
      <path d="M22 9l-6 6m0-6l6 6" />
    </template>
    <template v-else-if="name === 'music'">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </template>
    <path
      v-else-if="name === 'crown'"
      d="M3 18h18L19 7l-4.5 4L12 5 9.5 11 5 7 3 18zm0 2.5h18"
    />
    <template v-else-if="name === 'globe'">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </template>
    <template v-else-if="name === 'sliders'">
      <path d="M4 6h4m4 0h8M4 12h10m4 0h2M4 18h6m4 0h6" />
      <circle cx="10" cy="6" r="2" />
      <circle cx="16" cy="12" r="2" />
      <circle cx="12" cy="18" r="2" />
    </template>
    <path
      v-else-if="name === 'book'"
      d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2V4zm20 0h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7V4z"
    />
    <path
      v-else-if="name === 'scroll'"
      d="M8 21h9a3 3 0 0 0 3-3V6a2 2 0 0 0-2-2H7a3 3 0 0 0-3 3v11a3 3 0 0 0 4 3zm0 0a3 3 0 0 1-3-3v-2h11v2a3 3 0 0 0 3 3M9 8h7M9 12h5"
    />
    <path
      v-else-if="name === 'cap'"
      d="M22 10L12 5 2 10l10 5 10-5zM6 12.5v4.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5M22 10v6"
    />
    <path
      v-else-if="name === 'chart'"
      d="M4 20h16M7 16v-5m5 5V6m5 10v-8"
    />
    <template v-else-if="name === 'monitor'">
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8m-4-4v4" />
    </template>
    <template v-else-if="name === 'timer'">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2M9.5 2h5M12 2v3" />
    </template>
    <path
      v-else-if="name === 'heart'"
      d="M12 20.5s-7-4.4-8.8-8.6A5.2 5.2 0 0 1 12 6.4a5.2 5.2 0 0 1 8.8 5.5C19 16.1 12 20.5 12 20.5z"
    />
    <path
      v-else-if="name === 'link'"
      d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11.2 4.7M14 11a5 5 0 0 0-7.1 0l-2.8 2.8a5 5 0 0 0 7.1 7.1l1.6-1.6"
    />
    <template v-else-if="name === 'copy'">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </template>
    <path
      v-else-if="name === 'alert'"
      d="M12 3L2 20h20L12 3zm0 6v5m0 3.5h.01"
    />
    <path
      v-else-if="name === 'flame'"
      d="M12 2c1.5 3.5 4 5.5 4 9a5 5 0 1 1-9.2-2.7C8 10 9.5 10.5 9.5 8.5 9.5 6 10.8 4 12 2z"
    />
    <path
      v-else-if="name === 'shield'"
      d="M12 3l8 3.5v5.5c0 5-3.4 8.2-8 9.8-4.6-1.6-8-4.8-8-9.8V6.5L12 3z"
    />
    <path
      v-else-if="name === 'trophy'"
      d="M7 4h10v5a5 5 0 0 1-10 0V4zm0 2H4v2a3 3 0 0 0 3 3m10-5h3v2a3 3 0 0 1-3 3m-5 3v4m-4 3h8"
    />
    <path
      v-else-if="name === 'bulb'"
      d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.3 1.5 1.5 2.4h4.6c.2-.9.8-1.8 1.5-2.4A6 6 0 0 0 12 3z"
    />
    <template v-else-if="name === 'taiji'">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 0 0 9" />
      <circle cx="12" cy="7.5" r="0.9" fill="currentColor" />
      <circle cx="12" cy="16.5" r="0.9" fill="currentColor" />
    </template>
    <template v-else-if="name === 'coin'">
      <circle cx="12" cy="12" r="9" />
      <rect x="9.2" y="9.2" width="5.6" height="5.6" rx="0.8" />
    </template>
    <path
      v-else-if="name === 'brush'"
      d="M18.5 3.5a2.1 2.1 0 0 1 3 3L11 17l-4 1 1-4L18.5 3.5zM4 20h6"
    />
    <path
      v-else-if="name === 'palm'"
      d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v7.5a6.5 6.5 0 0 1-13 0V10a1.5 1.5 0 0 1 3 0v3"
    />
    <template v-else-if="name === 'lock'">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </template>
    <template v-else-if="name === 'user'">
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </template>
    <path
      v-else-if="name === 'upload'"
      d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3M12 15V4m-4.5 4.5L12 4l4.5 4.5"
    />
    <path
      v-else-if="name === 'shuffle'"
      d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"
    />
    <path
      v-else-if="name === 'cloud-rain'"
      d="M4 14.5A4.5 4.5 0 0 1 8 6.3a5.5 5.5 0 0 1 10.6 1.7A3.8 3.8 0 0 1 18.2 15H6.5M8.5 17.5l-1 3m4.5-3l-1 3m4.5-3l-1 3"
    />
    <path
      v-else-if="name === 'cloud-storm'"
      d="M4 14.5A4.5 4.5 0 0 1 8 6.3a5.5 5.5 0 0 1 10.6 1.7A3.8 3.8 0 0 1 18.2 15H16M13 12l-2.5 4.5H14L11.5 21"
    />
    <path
      v-else-if="name === 'snowflake'"
      d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5M4.5 11.2L7.7 9.5 7.5 6M19.5 12.8l-3.2 1.7.2 3.5"
    />
    <path
      v-else-if="name === 'sprout'"
      d="M12 21v-9m0 0C12 7 15.5 4 20 4c0 4.5-3 8-8 8zm0 2c0-4-3-6.5-7-6.5 0 4 2.5 6.5 7 6.5z"
    />
    <path
      v-else-if="name === 'maple'"
      d="M12 21v-5m0 0l-6-1 1.5-2.5L4 10l3.5-.5L9 6l3 2.5L15 6l1.5 3.5L20 10l-3.5 2.5L18 15l-6 1z"
    />
    <template v-else-if="name === 'eye'">
      <path d="M2.5 12s3.6-6.5 9.5-6.5S21.5 12 21.5 12s-3.6 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </template>
  </svg>
</template>

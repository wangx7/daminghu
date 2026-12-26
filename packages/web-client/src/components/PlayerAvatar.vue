<script setup lang="ts">
import { computed } from 'vue';
import { AVATAR_PRESET_MAP, isValidCustomAvatarDataUrl, type AvatarPresetId } from '@daminghu/shared';

const props = withDefaults(
  defineProps<{
    nickname: string;
    preset?: AvatarPresetId;
    customDataUrl?: string | null;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  }>(),
  {
    preset: 'initial',
    customDataUrl: null,
    size: 'md',
  },
);

const presetConfig = computed(() => AVATAR_PRESET_MAP[props.preset] ?? AVATAR_PRESET_MAP.initial);
const safeCustomDataUrl = computed(() =>
  props.customDataUrl && isValidCustomAvatarDataUrl(props.customDataUrl) ? props.customDataUrl : null,
);
const sealStyle = computed(() => ({
  background: safeCustomDataUrl.value ? '#0f172a' : presetConfig.value.gradient,
  borderColor: presetConfig.value.ringColor,
}));
</script>

<template>
  <div class="avatar-seal" :class="`avatar-seal-${size}`" :style="sealStyle">
    <img
      v-if="safeCustomDataUrl"
      :src="safeCustomDataUrl"
      :alt="`${nickname || '玩家'}头像`"
      class="avatar-seal-img"
    />
    <!-- 默认体素团团头像：蓝顶小帽 + 白胖方块脸 + 粉嫩腮红，与 3D 角色本尊一致 -->
    <svg
      v-else-if="preset === 'initial'"
      class="avatar-seal-svg avatar-tuan-voxel"
      viewBox="0 0 40 40"
      shape-rendering="crispEdges"
      aria-hidden="true"
    >
      <!-- 顶部白色帽球 -->
      <rect x="17" y="4" width="6" height="3" fill="#ffffff" />
      <!-- 蓝顶阶梯小帽 -->
      <rect x="14" y="7" width="12" height="3" fill="#60a5fa" />
      <rect x="11" y="10" width="18" height="4" fill="#2563eb" />
      <rect x="11" y="10" width="18" height="1.5" fill="#93c5fd" opacity="0.55" />
      <!-- 白胖体素脸庞（带右侧微暗立体面） -->
      <rect x="9" y="14" width="22" height="19" fill="#ffffff" />
      <rect x="7" y="16" width="2" height="15" fill="#f1f5f9" />
      <rect x="31" y="16" width="2" height="15" fill="#cbd5e1" />
      <rect x="28" y="14" width="3" height="19" fill="#e2e8f0" />
      <!-- 像素大眼睛 + 高光 -->
      <rect x="13" y="19" width="3.5" height="5.5" fill="#1e293b" />
      <rect x="13" y="19" width="1.5" height="1.5" fill="#ffffff" />
      <rect x="23.5" y="19" width="3.5" height="5.5" fill="#1e293b" />
      <rect x="23.5" y="19" width="1.5" height="1.5" fill="#ffffff" />
      <!-- 粉嫩像素腮红 -->
      <rect x="9.5" y="24.5" width="4" height="2.5" fill="#fda4af" />
      <rect x="26.5" y="24.5" width="4" height="2.5" fill="#fda4af" />
      <!-- 可爱小红嘴 -->
      <rect x="18.5" y="25" width="3" height="2.5" fill="#f43f5e" />
      <!-- 蓝色衣领边 -->
      <rect x="10" y="33" width="20" height="3.5" fill="#2563eb" />
      <rect x="13" y="36.5" width="14" height="2.5" fill="#1d4ed8" />
    </svg>

    <!-- 荷风团团：盛放粉荷 + 金色莲心 -->
    <svg v-else-if="preset === 'lotus_tuan'" class="avatar-seal-svg" viewBox="0 0 40 40" aria-hidden="true">
      <ellipse cx="20" cy="30" rx="13" ry="4.2" fill="#2ec4b6" opacity="0.88" />
      <path d="M20 10 C15 15 14 23 20 27 C26 23 25 15 20 10 Z" fill="#ffe5ec" />
      <path d="M12 16 C11 22 14 27 20 27 C17 22 15 18 12 16 Z" fill="#ff9ebb" />
      <path d="M28 16 C29 22 26 27 20 27 C23 22 25 18 28 16 Z" fill="#ff9ebb" />
      <circle cx="20" cy="21" r="2.8" fill="#ffd166" />
    </svg>

    <!-- 超然流金：飞檐重阁 + 华灯 -->
    <svg v-else-if="preset === 'chaoran_gold'" class="avatar-seal-svg" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M9 29 H31 V32 H9 Z" fill="#fef3c7" opacity="0.85" />
      <path d="M12 23 H28 V29 H12 Z" fill="#7c2d12" stroke="#fde68a" stroke-width="1.2" />
      <path d="M8 23 Q20 18 32 23 L29 20 H11 Z" fill="#fde68a" />
      <path d="M14 16 H26 V20 H14 Z" fill="#9a3412" stroke="#fde68a" stroke-width="1" />
      <path d="M11 16 Q20 11 29 16 L25 12 H15 Z" fill="#fef08a" />
      <path d="M20 7 L22 12 H18 Z" fill="#fffbeb" />
      <rect x="18.2" y="24.5" width="3.6" height="4" rx="1" fill="#fde047" />
    </svg>

    <!-- 柳岸青鸾：垂柳新芽 + 桃花点缀 -->
    <svg v-else-if="preset === 'spring_willow'" class="avatar-seal-svg" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M10 11 Q20 8 30 12" fill="none" stroke="#d1fae5" stroke-width="2" stroke-linecap="round" />
      <path d="M14 11 Q13 21 15 30" fill="none" stroke="#a7f3d0" stroke-width="1.8" stroke-linecap="round" />
      <path d="M20 10 Q19 20 21 31" fill="none" stroke="#ecfdf5" stroke-width="1.8" stroke-linecap="round" />
      <path d="M26 12 Q25 21 26 29" fill="none" stroke="#a7f3d0" stroke-width="1.8" stroke-linecap="round" />
      <circle cx="15" cy="18" r="2.2" fill="#fbcfe8" />
      <circle cx="24" cy="22" r="2.4" fill="#f9a8d4" />
      <circle cx="20" cy="15" r="1.8" fill="#fef08a" />
    </svg>

    <!-- 汇波丹枫：红枫叶片 + 晚霞金芒 -->
    <svg v-else-if="preset === 'autumn_maple'" class="avatar-seal-svg" viewBox="0 0 40 40" aria-hidden="true">
      <path
        d="M20 8 L23 15 L30 13 L26 19 L31 23 L24 24 L25 29 L20 26 L15 29 L16 24 L9 23 L14 19 L10 13 L17 15 Z"
        fill="#fef3c7"
        stroke="#fb923c"
        stroke-width="1.2"
        stroke-linejoin="round"
      />
      <path d="M20 18 V33" stroke="#fed7aa" stroke-width="1.8" stroke-linecap="round" />
    </svg>

    <!-- 鹊华飞雪：六瓣冰晶雪花 + 新月 -->
    <svg v-else-if="preset === 'winter_snow'" class="avatar-seal-svg" viewBox="0 0 40 40" aria-hidden="true">
      <g stroke="#f0f9ff" stroke-width="2" stroke-linecap="round">
        <path d="M20 8 V32 M8 20 H32 M11.5 11.5 L28.5 28.5 M28.5 11.5 L11.5 28.5" />
      </g>
      <circle cx="20" cy="20" r="3.4" fill="#38bdf8" stroke="#f0f9ff" stroke-width="1.4" />
    </svg>

    <!-- 明湖锦鲤：跃水双尾锦鲤 + 水纹 -->
    <svg v-else-if="preset === 'koi_jade'" class="avatar-seal-svg" viewBox="0 0 40 40" aria-hidden="true">
      <path
        d="M12 24 C13 15 21 11 28 13 C26 19 22 24 16 26 L11 30 L13 25 Z"
        fill="#fde68a"
        stroke="#fb923c"
        stroke-width="1.2"
        stroke-linejoin="round"
      />
      <circle cx="24" cy="15.5" r="1.4" fill="#134e4a" />
      <path d="M10 31 Q20 27.5 30 31" fill="none" stroke="#ccfbf1" stroke-width="1.7" stroke-linecap="round" />
    </svg>

    <!-- 星盘问卦：国风太极星轮 -->
    <svg v-else class="avatar-seal-svg" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="11" fill="none" stroke="#fde68a" stroke-width="1.8" />
      <path d="M20 9 A5.5 5.5 0 0 1 20 20 A5.5 5.5 0 0 0 20 31 A11 11 0 0 1 20 9 Z" fill="#fef3c7" opacity="0.92" />
      <circle cx="20" cy="14.5" r="1.8" fill="#312e81" />
      <circle cx="20" cy="25.5" r="1.8" fill="#fef3c7" />
    </svg>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { FIREWORK_TOOL_MAP, WEAPON_CATALOG, WEAPON_MAP, type WeaponId } from '@daminghu/shared';
import { useGameStore } from '../stores/gameStore';
import HudIcon from './HudIcon.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const emit = defineEmits<{
  (e: 'open-tools'): void;
}>();

const store = useGameStore();

const isCar = computed(() => store.hud.vehicle === 'car');
const isHeli = computed(() => store.hud.vehicle === 'heli');
const isParachute = computed(() => store.hud.vehicle === 'parachute');
const isBoat = computed(() => store.hud.vehicle === 'boat');
const isSwim = computed(() => store.hud.vehicle === 'swim');
const isPassiveRide = computed(
  () =>
    store.hud.isPassenger ||
    store.hud.vehicle === 'bus' ||
    store.hud.vehicle === 'ferris' ||
    store.hud.vehicle === 'cruise' ||
    store.hud.vehicle === 'carousel' ||
    store.hud.vehicle === 'coaster' ||
    store.hud.vehicle === 'slide' ||
    store.hud.vehicle === 'pirate' ||
    store.hud.vehicle === 'swing',
);
const hasWeapon = computed(() => store.hud.weaponId !== null);
const isFireworkEquipped = computed(() => store.hud.fireworkId !== null);
const currentFirework = computed(() => (store.hud.fireworkId ? FIREWORK_TOOL_MAP[store.hud.fireworkId] : null));

const jumpIcon = computed(() => {
  if (isHeli.value || isParachute.value) return 'heli' as const;
  if (isBoat.value) return 'boat' as const;
  if (isSwim.value) return 'waves' as const;
  return 'bolt' as const;
});

function selectSpecificWeapon(id: WeaponId) {
  if (store.unlockedWeapons.includes(id)) {
    props.game?.setWeapon(id);
    return;
  }
  const w = WEAPON_MAP[id];
  store.requestQuiz({
    title: `解锁兵器 · ${w.name}`,
    subtitle: '答对 1 道趣味古诗/数学题即可永久装备',
    requiredCount: 1,
    mandatory: false,
    onSuccess: () => {
      store.unlockWeapon(id);
      props.game?.setWeapon(id);
      store.showNotice('兵器解锁', `已装备「${w.name}」`);
    },
  });
}

function quickCycleWeapon() {
  if (!store.unlockedWeapons.includes('spring_blaster')) {
    store.unlockWeapon('spring_blaster');
  }
  if (store.unlockedWeapons.length <= 1) {
    const nextLocked = WEAPON_CATALOG.find((w) => !store.unlockedWeapons.includes(w.id));
    if (nextLocked && store.hud.weaponId === store.unlockedWeapons[0]) {
      selectSpecificWeapon(nextLocked.id);
      return;
    }
  }
  props.game?.cycleWeapon(store.unlockedWeapons);
}

// ===== 浮动摇杆：不触摸时不可见，按到哪里出现在哪里 =====
const joyZoneRef = ref<HTMLElement | null>(null);
const joyOrigin = ref({ x: 0, y: 0 });
const knobX = ref(0);
const knobY = ref(0);
const joyActive = ref(false);
let joyPointerId: number | null = null;
const MAX_JOY_R = 44;

function updateJoyKnob(clientX: number, clientY: number) {
  const dx = clientX - joyOrigin.value.x;
  const dy = clientY - joyOrigin.value.y;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(MAX_JOY_R, dist);
  const ang = Math.atan2(dy, dx);
  const kx = Math.cos(ang) * clamped;
  const ky = Math.sin(ang) * clamped;
  knobX.value = kx;
  knobY.value = ky;
  const moveX = clamped > 6 ? kx / MAX_JOY_R : 0;
  const moveZ = clamped > 6 ? -ky / MAX_JOY_R : 0;
  props.game?.setVirtualJoystick(moveX, moveZ);
}

function onJoyDown(e: PointerEvent) {
  e.stopPropagation();
  e.preventDefault();
  const el = joyZoneRef.value;
  if (!el || joyPointerId !== null) return;
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // ignore
  }
  joyPointerId = e.pointerId;
  joyOrigin.value = { x: e.clientX, y: e.clientY };
  knobX.value = 0;
  knobY.value = 0;
  joyActive.value = true;
}

function onJoyMove(e: PointerEvent) {
  if (e.pointerId !== joyPointerId) return;
  e.stopPropagation();
  e.preventDefault();
  updateJoyKnob(e.clientX, e.clientY);
}

function resetJoy(e?: PointerEvent) {
  if (e && e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  joyActive.value = false;
  knobX.value = 0;
  knobY.value = 0;
  props.game?.setVirtualJoystick(0, 0);
}

// ===== 长按右下区域唤出工具轮盘（不阻断相机拖动） =====
let longPressTimer: number | null = null;
let longPressPointerId: number | null = null;
let longPressStart = { x: 0, y: 0 };

function clearLongPress() {
  if (longPressTimer !== null) {
    window.clearTimeout(longPressTimer);
    longPressTimer = null;
  }
  longPressPointerId = null;
}

function onWindowPointerDown(e: PointerEvent) {
  if (e.pointerType !== 'touch' && !window.matchMedia('(pointer: coarse)').matches) return;
  if (store.homeOpen || store.garageOpen || store.toolWheelOpen || store.chatOpen || isCar.value) return;
  const target = e.target;
  if (target instanceof Element && target.closest('button, input, textarea, .m-joy-zone')) return;
  const inBottomRight =
    e.clientX >= window.innerWidth * 0.55 && e.clientY >= window.innerHeight * 0.55;
  if (!inBottomRight) return;
  clearLongPress();
  longPressPointerId = e.pointerId;
  longPressStart = { x: e.clientX, y: e.clientY };
  longPressTimer = window.setTimeout(() => {
    clearLongPress();
    emit('open-tools');
  }, 380);
}

function onWindowPointerMove(e: PointerEvent) {
  if (e.pointerId !== longPressPointerId) return;
  if (Math.hypot(e.clientX - longPressStart.x, e.clientY - longPressStart.y) > 14) {
    clearLongPress();
  }
}

function onWindowPointerUp(e: PointerEvent) {
  if (e.pointerId === longPressPointerId) clearLongPress();
}

// ===== 长按虚拟按键与拖动瞄准 =====
const held = reactive<Record<string, boolean>>({});
let firePointerId: number | null = null;
let fireLastPos = { x: 0, y: 0 };

function setHold(code: string, down: boolean, e?: PointerEvent) {
  if (e) {
    e.stopPropagation();
    e.preventDefault();
    if (down) {
      try {
        (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    }
  }
  held[code] = down;
  props.game?.setVirtualKey(code, down);
}

function onMoveSkillDown(e: PointerEvent) {
  e.stopPropagation();
  e.preventDefault();
  try {
    (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
  } catch {
    // ignore
  }
  if (isParachute.value) {
    props.game?.toggleHeli();
    return;
  }
  if (isBoat.value) {
    setHold('ShiftLeft', true);
    return;
  }
  held.Space = true;
  props.game?.setVirtualKey('Space', true);
  if (!isHeli.value) {
    props.game?.triggerJump();
  }
}

function onMoveSkillUp(e: PointerEvent) {
  e.stopPropagation();
  if (held.Space) {
    held.Space = false;
    props.game?.setVirtualKey('Space', false);
  }
  if (held.ShiftLeft) {
    held.ShiftLeft = false;
    props.game?.setVirtualKey('ShiftLeft', false);
  }
}

function onFireDown(e: PointerEvent) {
  e.stopPropagation();
  e.preventDefault();
  if (firePointerId !== null) return;
  const target = e.currentTarget as HTMLElement | null;
  try {
    target?.setPointerCapture?.(e.pointerId);
  } catch {
    // ignore pointer capture failures on synthetic or interrupted touches
  }
  firePointerId = e.pointerId;
  fireLastPos = { x: e.clientX, y: e.clientY };
  held.Fire = true;
  props.game?.setVirtualFire(true);
}

function onFireMove(e: PointerEvent) {
  if (e.pointerId !== firePointerId || !held.Fire) return;
  e.stopPropagation();
  e.preventDefault();
  const dx = e.clientX - fireLastPos.x;
  const dy = e.clientY - fireLastPos.y;
  fireLastPos = { x: e.clientX, y: e.clientY };
  props.game?.rotateCamera(dx, dy);
}

function onFireUp(e?: PointerEvent) {
  if (e && firePointerId !== null && e.pointerId !== firePointerId) return;
  if (e) e.stopPropagation();
  firePointerId = null;
  held.Fire = false;
  props.game?.setVirtualFire(false);
}

function onTap(fn: () => void, e: PointerEvent) {
  e.stopPropagation();
  e.preventDefault();
  fn();
}

function releaseAllInputs(clearAutoGas = false) {
  resetJoy();
  onFireUp();
  clearLongPress();
  if (clearAutoGas) props.game?.setVirtualKey('CarGas', false);
  for (const key of Object.keys(held)) {
    if (held[key]) {
      held[key] = false;
      props.game?.setVirtualKey(key, false);
    }
  }
}

function isMobileDrivingDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    window.matchMedia('(max-width: 900px)').matches
  );
}

// QQ飞车手游习惯：移动端上车自动前进，按住「倒车」或打开弹层时暂停自动油门；桌面端不受影响
watch(
  () =>
    [
      isCar.value,
      !!held.CarBrake,
      store.homeOpen,
      store.garageOpen,
      store.toolWheelOpen,
      store.chatOpen,
      !!store.activeQuiz,
      store.divinationOpen,
      store.magicArenaOpen,
    ] as const,
  ([inCar, braking, home, garage, wheel, chat, quiz, divination, magic]) => {
    const blocked = home || garage || wheel || chat || quiz || divination || magic;
    const autoGas = inCar && !braking && !blocked && isMobileDrivingDevice();
    props.game?.setVirtualKey('CarGas', autoGas);
  },
  { immediate: true },
);

watch(
  () => store.hud.vehicle,
  () => {
    releaseAllInputs();
  },
);

onMounted(() => {
  window.addEventListener('pointerdown', onWindowPointerDown, { passive: true });
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener('pointerup', onWindowPointerUp, { passive: true });
  window.addEventListener('pointercancel', onWindowPointerUp, { passive: true });
});

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onWindowPointerDown);
  window.removeEventListener('pointermove', onWindowPointerMove);
  window.removeEventListener('pointerup', onWindowPointerUp);
  window.removeEventListener('pointercancel', onWindowPointerUp);
  releaseAllInputs(true);
});
</script>

<template>
  <div class="mobile-controls-root">
    <!-- 模式 A：步行 / 游泳 / 划船 / 飞行 -->
    <template v-if="!isCar">
      <!-- 左侧透明浮动摇杆感应区（不触摸时完全不可见） -->
      <div
        v-if="!isPassiveRide"
        ref="joyZoneRef"
        class="m-joy-zone interactive"
        @pointerdown="onJoyDown"
        @pointermove="onJoyMove"
        @pointerup="resetJoy"
        @pointercancel="resetJoy"
        @lostpointercapture="resetJoy"
      >
        <div
          v-if="joyActive"
          class="m-joy-float"
          :style="{ left: `${joyOrigin.x}px`, top: `${joyOrigin.y}px` }"
        >
          <span
            class="m-joy-float-knob"
            :style="{ transform: `translate3d(${knobX}px, ${knobY}px, 0)` }"
          />
        </div>
      </div>

      <!-- 右侧：空手漫游时只留一个半透明图标「跳」；持兵器/烟花时按情境出现图标操作键 -->
      <div v-if="!hasWeapon && !isFireworkEquipped" class="m-roam-actions">
        <button
          v-if="!isPassiveRide"
          type="button"
          class="m-jump-btn interactive fade-when-idle"
          :class="{ active: held.Space || held.ShiftLeft }"
          aria-label="轻功跳跃"
          @pointerdown="onMoveSkillDown"
          @pointerup="onMoveSkillUp"
          @pointercancel="onMoveSkillUp"
          @lostpointercapture="onMoveSkillUp"
          @pointerleave="onMoveSkillUp"
        >
          <HudIcon :name="jumpIcon" size="lg" />
        </button>
      </div>

      <div v-else class="m-combat-actions">
        <div class="m-combat-sub">
          <button
            v-if="hasWeapon"
            type="button"
            class="m-mini-btn interactive"
            aria-label="换枪"
            @pointerdown="(e) => onTap(quickCycleWeapon, e)"
          >
            <HudIcon name="swap" size="sm" />
          </button>
          <button
            v-else
            type="button"
            class="m-mini-btn interactive"
            aria-label="换烟花"
            @pointerdown="(e) => onTap(() => game?.cycleFireworkTool(false), e)"
          >
            <HudIcon name="swap" size="sm" />
          </button>
          <button
            v-if="!isPassiveRide"
            type="button"
            class="m-mini-btn interactive"
            :class="{ active: held.Space || held.ShiftLeft }"
            aria-label="跳跃"
            @pointerdown="onMoveSkillDown"
            @pointerup="onMoveSkillUp"
            @pointercancel="onMoveSkillUp"
            @lostpointercapture="onMoveSkillUp"
            @pointerleave="onMoveSkillUp"
          >
            <HudIcon :name="jumpIcon" size="sm" />
          </button>
          <button
            type="button"
            class="m-mini-btn interactive"
            aria-label="收起"
            @pointerdown="(e) => onTap(() => (hasWeapon ? game?.setWeapon(null) : game?.setFireworkTool(null)), e)"
          >
            <HudIcon name="stow" size="sm" />
          </button>
        </div>

        <button
          type="button"
          class="m-fire-btn interactive"
          :class="{ active: held.Fire }"
          :aria-label="hasWeapon ? '开火' : currentFirework?.holdToFire ? '连发' : '燃放'"
          @pointerdown="onFireDown"
          @pointermove="onFireMove"
          @pointerup="onFireUp"
          @pointercancel="onFireUp"
          @lostpointercapture="onFireUp"
        >
          <HudIcon :name="hasWeapon ? 'crosshair' : 'firework'" size="xl" />
        </button>
      </div>
    </template>

    <!-- 模式 B：跑车驾驶情境层 -->
    <template v-else>
      <div class="m-drive-steer">
        <button
          type="button"
          class="m-drive-btn m-steer-btn"
          :class="{ active: held.CarLeft }"
          aria-label="左转"
          @pointerdown="(e) => setHold('CarLeft', true, e)"
          @pointerup="(e) => setHold('CarLeft', false, e)"
          @pointercancel="(e) => setHold('CarLeft', false, e)"
          @lostpointercapture="(e) => setHold('CarLeft', false, e)"
          @pointerleave="(e) => setHold('CarLeft', false, e)"
        >
          <HudIcon name="qq-left" size="xl" />
        </button>
        <button
          type="button"
          class="m-drive-btn m-steer-btn"
          :class="{ active: held.CarRight }"
          aria-label="右转"
          @pointerdown="(e) => setHold('CarRight', true, e)"
          @pointerup="(e) => setHold('CarRight', false, e)"
          @pointercancel="(e) => setHold('CarRight', false, e)"
          @lostpointercapture="(e) => setHold('CarRight', false, e)"
          @pointerleave="(e) => setHold('CarRight', false, e)"
        >
          <HudIcon name="qq-right" size="xl" />
        </button>
      </div>

      <div class="m-drive-pedals m-drive-qq">
        <div class="m-drive-top-row">
          <button
            type="button"
            class="m-drive-btn m-util-btn"
            :class="{ active: held.CarBrake }"
            aria-label="倒车"
            @pointerdown="(e) => setHold('CarBrake', true, e)"
            @pointerup="(e) => setHold('CarBrake', false, e)"
            @pointercancel="(e) => setHold('CarBrake', false, e)"
            @lostpointercapture="(e) => setHold('CarBrake', false, e)"
            @pointerleave="(e) => setHold('CarBrake', false, e)"
          >
            <HudIcon name="qq-brake" size="sm" />
          </button>
          <button
            type="button"
            class="m-drive-btn m-util-btn"
            aria-label="复位"
            @pointerdown="(e) => onTap(() => game?.resetCar(), e)"
          >
            <HudIcon name="qq-reset" size="sm" />
          </button>
          <button
            type="button"
            class="m-drive-btn m-util-btn m-exit-btn"
            aria-label="下来"
            @pointerdown="(e) => onTap(() => game?.toggleCar(), e)"
          >
            <HudIcon name="exit-ride" size="sm" />
          </button>
        </div>

        <div class="m-drive-qq-main">
          <button
            type="button"
            class="m-drive-btn m-qq-orb m-qq-drift"
            :class="{ active: held.CarDrift }"
            aria-label="漂移"
            @pointerdown="(e) => setHold('CarDrift', true, e)"
            @pointerup="(e) => setHold('CarDrift', false, e)"
            @pointercancel="(e) => setHold('CarDrift', false, e)"
            @lostpointercapture="(e) => setHold('CarDrift', false, e)"
            @pointerleave="(e) => setHold('CarDrift', false, e)"
          >
            <HudIcon name="qq-drift" size="xl" />
          </button>
          <button
            type="button"
            class="m-drive-btn m-qq-orb m-qq-nitro"
            :class="{ active: held.CarBoost }"
            aria-label="氮气"
            @pointerdown="(e) => setHold('CarBoost', true, e)"
            @pointerup="(e) => setHold('CarBoost', false, e)"
            @pointercancel="(e) => setHold('CarBoost', false, e)"
            @lostpointercapture="(e) => setHold('CarBoost', false, e)"
            @pointerleave="(e) => setHold('CarBoost', false, e)"
          >
            <HudIcon name="qq-nitro" size="xl" />
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

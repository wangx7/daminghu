<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { FIREWORK_TOOL_MAP, WEAPON_CATALOG, WEAPON_MAP, type WeaponId } from '@daminghu/shared';
import { useGameStore } from '../stores/gameStore';
import { FIREWORK_ICON_MAP, cleanUiText } from '../utils/hudIcons';
import HudIcon from './HudIcon.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();

const isCar = computed(() => store.hud.vehicle === 'car');
const isHeli = computed(() => store.hud.vehicle === 'heli');
const isParachute = computed(() => store.hud.vehicle === 'parachute');
const isBoat = computed(() => store.hud.vehicle === 'boat');
const isSwim = computed(() => store.hud.vehicle === 'swim');
const isBus = computed(() => store.hud.vehicle === 'bus');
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
const currentWeapon = computed(() => (store.hud.weaponId ? WEAPON_MAP[store.hud.weaponId] : null));
const isFireworkEquipped = computed(() => store.hud.fireworkId !== null);
const currentFirework = computed(() => (store.hud.fireworkId ? FIREWORK_TOOL_MAP[store.hud.fireworkId] : null));

const moveLabel = computed(() => {
  if (isHeli.value) return '爬升';
  if (isParachute.value) return '开伞';
  if (isBoat.value) return '疾划';
  if (isSwim.value) return '上岸';
  return '轻功';
});

const heliBtnLabel = computed(() => {
  if (isHeli.value) return store.hud.altitude > 5 ? '跳伞' : '降落';
  if (isParachute.value) return '呼机';
  return '飞机';
});

/** 一键拔枪备战：自动解锁初始泉水枪并收起烟花，支持游乐场/漫游/烟花态秒切战斗 */
function quickEquipCombatWeapon() {
  if (!store.unlockedWeapons.includes('spring_blaster')) {
    store.unlockWeapon('spring_blaster');
  }
  const equipped = props.game?.equipPreferredWeapon() ?? 'spring_blaster';
  if (!store.unlockedWeapons.includes(equipped)) {
    store.unlockWeapon(equipped);
  }
}

/** 轮盘一键切枪：在已解锁武器间丝滑轮换；若仅解锁 1 把则引导解锁下一把 */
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
      store.showNotice('兵器解锁', `已装备「${w.name}」！`);
    },
  });
}

function stowCurrentHandheld() {
  if (hasWeapon.value) {
    props.game?.setWeapon(null);
    store.showNotice('收起兵器', '已切换为空手漫游姿态');
  } else if (isFireworkEquipped.value) {
    props.game?.setFireworkTool(null);
  }
}

function quickCombatExitCar() {
  props.game?.toggleCar();
  quickEquipCombatWeapon();
}

// ===== 王者荣耀灵动方向轮盘状态 =====
const joyBaseRef = ref<HTMLElement | null>(null);
const knobX = ref(0);
const knobY = ref(0);
const joyActive = ref(false);
const joyAngleDeg = ref(0);
let joyPointerId: number | null = null;
let joyCenter = { x: 0, y: 0 };
const MAX_JOY_R = 46;

function updateJoyKnob(clientX: number, clientY: number) {
  const dx = clientX - joyCenter.x;
  const dy = clientY - joyCenter.y;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(MAX_JOY_R, dist);
  const ang = Math.atan2(dy, dx);
  const kx = Math.cos(ang) * clamped;
  const ky = Math.sin(ang) * clamped;
  knobX.value = kx;
  knobY.value = ky;
  joyAngleDeg.value = Math.round((ang * 180) / Math.PI + 90);
  const moveX = clamped > 6 ? kx / MAX_JOY_R : 0;
  const moveZ = clamped > 6 ? -ky / MAX_JOY_R : 0;
  props.game?.setVirtualJoystick(moveX, moveZ);
}

function onJoyDown(e: PointerEvent) {
  e.stopPropagation();
  e.preventDefault();
  const el = joyBaseRef.value;
  if (!el || joyPointerId !== null) return;
  el.setPointerCapture(e.pointerId);
  joyPointerId = e.pointerId;
  joyActive.value = true;
  const rect = el.getBoundingClientRect();
  joyCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  updateJoyKnob(e.clientX, e.clientY);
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

// ===== 长按虚拟按键与拖动瞄准状态 =====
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
        // ignore pointer capture failures on synthetic events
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
  target?.setPointerCapture?.(e.pointerId);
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

function releaseAllInputs() {
  resetJoy();
  onFireUp();
  for (const key of Object.keys(held)) {
    if (held[key]) {
      held[key] = false;
      props.game?.setVirtualKey(key, false);
    }
  }
}

watch(
  () => store.hud.vehicle,
  () => {
    releaseAllInputs();
  },
);

onBeforeUnmount(() => {
  releaseAllInputs();
});
</script>

<template>
  <div class="mobile-controls-root">
    <!-- 模式 A：王者荣耀双轮盘布局（步行 / 游泳 / 划船 / 飞机 / 跳伞 / 游乐场设施） -->
    <template v-if="!isCar">
      <!-- 左下角：王者荣耀灵动星轨方向轮盘 -->
      <div
        v-if="!isPassiveRide"
        ref="joyBaseRef"
        class="m-joy-base interactive"
        :class="{ active: joyActive }"
        :style="{ '--joy-deg': `${joyAngleDeg}deg` }"
        @pointerdown="onJoyDown"
        @pointermove="onJoyMove"
        @pointerup="resetJoy"
        @pointercancel="resetJoy"
        @lostpointercapture="resetJoy"
      >
        <div class="m-joy-outer-ticks">
          <i class="jt-n" /><i class="jt-e" /><i class="jt-s" /><i class="jt-w" />
        </div>
        <div class="m-joy-ring" />
        <div class="m-joy-dir-glow" />
        <div
          class="m-joy-knob"
          :style="{ transform: `translate3d(${knobX}px, ${knobY}px, 0)` }"
        >
          <span class="m-joy-knob-core" />
        </div>
      </div>

      <!-- 右下角：王者荣耀「普攻大圆键 + 三技能扇形轮盘 + 召唤师辅技」 -->
      <div class="m-action-zone">
        <!-- 顶部召唤师辅技条（跑车 / 飞机 / 叮铛车 / 切夜 / 收起） -->
        <div v-if="!store.hud.isPassenger" class="m-summoner-row">
          <button
            class="m-summoner-pill"
            :class="{ active: isHeli || isParachute }"
            aria-label="直升机与跳伞"
            @pointerdown="(e) => onTap(() => game?.toggleHeli(), e)"
          >
            <HudIcon name="heli" />
            <span>{{ heliBtnLabel }}</span>
          </button>

          <button
            class="m-summoner-pill"
            aria-label="敞篷跑车"
            @pointerdown="(e) => onTap(() => game?.toggleCar(), e)"
          >
            <HudIcon name="car" />
            <span>跑车</span>
          </button>

          <button
            class="m-summoner-pill"
            :class="{ active: isBus }"
            aria-label="泉水叮铛车"
            @pointerdown="(e) => onTap(() => game?.toggleBus(), e)"
          >
            <HudIcon name="tram" />
            <span>叮铛</span>
          </button>

          <button
            v-if="isFireworkEquipped && !store.hud.isNightView"
            class="m-summoner-pill night"
            @pointerdown="(e) => onTap(() => game?.switchToNightView(), e)"
          >
            <HudIcon name="moon" />
            <span>夜景</span>
          </button>

          <button
            v-if="hasWeapon || isFireworkEquipped"
            class="m-summoner-pill stow"
            @pointerdown="(e) => onTap(stowCurrentHandheld, e)"
          >
            <HudIcon name="stow" />
            <span>收起</span>
          </button>
        </div>

        <!-- 持枪态：1/2/3 三把兵器快捷槽 -->
        <div v-if="hasWeapon" class="m-weapon-mini-row">
          <button
            v-for="w in WEAPON_CATALOG"
            :key="w.id"
            class="m-wslot-pill"
            :class="{ active: store.hud.weaponId === w.id, locked: !store.unlockedWeapons.includes(w.id) }"
            @pointerdown="(e) => onTap(() => selectSpecificWeapon(w.id), e)"
          >
            <b>{{ w.slot }}</b>
            <span>{{ w.name.slice(0, 2) }}</span>
          </button>
        </div>

        <!-- 王者荣耀扇形技能轮盘容器 -->
        <div class="hok-wheel">
          <!-- 一技能（左下弧位 ~192°）：持枪/烟花时为轻功跳跃，空手时为「一键拔枪备战」 -->
          <button
            v-if="(hasWeapon || isFireworkEquipped) && !isPassiveRide"
            class="hok-skill-orb slot-1"
            :class="{ active: held.Space || held.ShiftLeft }"
            @pointerdown="onMoveSkillDown"
            @pointerup="onMoveSkillUp"
            @pointercancel="onMoveSkillUp"
            @lostpointercapture="onMoveSkillUp"
            @pointerleave="onMoveSkillUp"
          >
            <HudIcon name="bolt" class="hok-orb-svg" />
            <span>{{ moveLabel }}</span>
          </button>
          <button
            v-else-if="(hasWeapon || isFireworkEquipped) && isPassiveRide"
            class="hok-skill-orb slot-1"
            @pointerdown="(e) => onTap(() => game?.leavePublicRide(), e)"
          >
            <HudIcon name="exit-ride" class="hok-orb-svg" />
            <span>下乘</span>
          </button>
          <button
            v-else
            class="hok-skill-orb slot-1 combat-draw"
            @pointerdown="(e) => onTap(quickEquipCombatWeapon, e)"
          >
            <HudIcon name="swords" class="hok-orb-svg" />
            <span>拔枪</span>
          </button>

          <!-- 二技能（中弧位 ~146°）：持枪时「切枪」，放烟花时「秒切对战兵器」，空手时「拿烟花」 -->
          <button
            v-if="hasWeapon"
            class="hok-skill-orb slot-2"
            @pointerdown="(e) => onTap(quickCycleWeapon, e)"
          >
            <HudIcon name="swap" class="hok-orb-svg" />
            <span>切枪</span>
          </button>
          <button
            v-else-if="isFireworkEquipped"
            class="hok-skill-orb slot-2 combat-draw"
            @pointerdown="(e) => onTap(quickEquipCombatWeapon, e)"
          >
            <HudIcon name="swords" class="hok-orb-svg" />
            <span>切战</span>
          </button>
          <button
            v-else
            class="hok-skill-orb slot-2 firework-draw"
            @pointerdown="(e) => onTap(() => game?.cycleFireworkTool(false), e)"
          >
            <HudIcon name="firework" class="hok-orb-svg" />
            <span>烟花</span>
          </button>

          <!-- 三技能（上弧位 ~100°）：优先显示场景互动，其次下降/换烟花/打坐 -->
          <button
            v-if="store.hud.actionCanAct && store.hud.actionLabel"
            class="hok-skill-orb slot-3 context-ready"
            @pointerdown="(e) => onTap(() => game?.triggerEAction(), e)"
          >
            <HudIcon name="sparkle" class="hok-orb-svg" />
            <span>{{ cleanUiText(store.hud.actionLabel).slice(0, 4) }}</span>
          </button>
          <button
            v-else-if="isHeli"
            class="hok-skill-orb slot-3"
            :class="{ active: held.KeyC }"
            @pointerdown="(e) => setHold('KeyC', true, e)"
            @pointerup="(e) => setHold('KeyC', false, e)"
            @pointercancel="(e) => setHold('KeyC', false, e)"
            @lostpointercapture="(e) => setHold('KeyC', false, e)"
            @pointerleave="(e) => setHold('KeyC', false, e)"
          >
            <HudIcon name="arrow-down" class="hok-orb-svg" />
            <span>下降</span>
          </button>
          <button
            v-else-if="isFireworkEquipped"
            class="hok-skill-orb slot-3 firework-draw"
            @pointerdown="(e) => onTap(() => game?.cycleFireworkTool(false), e)"
          >
            <HudIcon :name="currentFirework ? FIREWORK_ICON_MAP[currentFirework.id] : 'firework'" class="hok-orb-svg" />
            <span>换款</span>
          </button>
          <button
            v-else-if="hasWeapon"
            class="hok-skill-orb slot-3 firework-draw"
            @pointerdown="(e) => onTap(() => game?.cycleFireworkTool(false), e)"
          >
            <HudIcon name="firework" class="hok-orb-svg" />
            <span>烟花</span>
          </button>
          <button
            v-else
            class="hok-skill-orb slot-3"
            :class="{ active: store.hud.sittingAnywhere }"
            @pointerdown="(e) => onTap(() => game?.toggleSitAnywhere(), e)"
          >
            <HudIcon name="seat" class="hok-orb-svg" />
            <span>{{ store.hud.sittingAnywhere ? '起身' : '赏景坐' }}</span>
          </button>

          <!-- 中心普攻/主动作大圆盘（支持王者荣耀按住滑动微调准星 + 冷却环） -->
          <button
            v-if="hasWeapon"
            class="hok-main-orb fire-mode"
            :class="{ active: held.Fire, cooling: store.hud.weaponCooldownRatio > 0.02 }"
            :style="{ '--cd-deg': `${Math.round(store.hud.weaponCooldownRatio * 360)}deg` }"
            @pointerdown="onFireDown"
            @pointermove="onFireMove"
            @pointerup="onFireUp"
            @pointercancel="onFireUp"
            @lostpointercapture="onFireUp"
          >
            <span class="hok-main-ring" />
            <HudIcon name="crosshair" size="sm" />
            <strong class="hok-main-title">开火</strong>
            <small class="hok-main-sub">{{ currentWeapon?.name.slice(0, 4) ?? '连发' }}</small>
          </button>

          <button
            v-else-if="isFireworkEquipped"
            class="hok-main-orb firework-mode"
            :class="{ active: held.Fire }"
            @pointerdown="onFireDown"
            @pointermove="onFireMove"
            @pointerup="onFireUp"
            @pointercancel="onFireUp"
            @lostpointercapture="onFireUp"
          >
            <span class="hok-main-ring" />
            <HudIcon :name="currentFirework ? FIREWORK_ICON_MAP[currentFirework.id] : 'firework'" size="md" />
            <strong class="hok-main-title">{{ currentFirework?.holdToFire ? '连发' : '燃放' }}</strong>
          </button>

          <button
            v-else-if="!isPassiveRide"
            class="hok-main-orb roam-mode"
            :class="{ active: held.Space || held.ShiftLeft, heli: isHeli, boat: isBoat }"
            @pointerdown="onMoveSkillDown"
            @pointerup="onMoveSkillUp"
            @pointercancel="onMoveSkillUp"
            @lostpointercapture="onMoveSkillUp"
            @pointerleave="onMoveSkillUp"
          >
            <span class="hok-main-ring" />
            <strong class="hok-main-title">{{ moveLabel }}</strong>
            <small class="hok-main-sub">{{ isBoat ? '加速划桨' : isHeli ? '拉升高度' : '三段轻功' }}</small>
          </button>

          <button
            v-else
            class="hok-main-orb roam-mode"
            @pointerdown="(e) => onTap(quickEquipCombatWeapon, e)"
          >
            <span class="hok-main-ring" />
            <strong class="hok-main-title">拔枪</strong>
            <small class="hok-main-sub">乘骑射击</small>
          </button>
        </div>
      </div>
    </template>

    <!-- 模式 B：敞篷跑车玄夜流金双区竞速驾驶层（附一键拔枪下车迎战） -->
    <template v-else>
      <div class="m-drive-steer">
        <button
          class="m-drive-btn m-steer-btn"
          :class="{ active: held.CarLeft }"
          aria-label="左转"
          @pointerdown="(e) => setHold('CarLeft', true, e)"
          @pointerup="(e) => setHold('CarLeft', false, e)"
          @pointercancel="(e) => setHold('CarLeft', false, e)"
          @lostpointercapture="(e) => setHold('CarLeft', false, e)"
          @pointerleave="(e) => setHold('CarLeft', false, e)"
        >
          <HudIcon name="chevron-left" size="xl" />
        </button>
        <button
          class="m-drive-btn m-steer-btn"
          :class="{ active: held.CarRight }"
          aria-label="右转"
          @pointerdown="(e) => setHold('CarRight', true, e)"
          @pointerup="(e) => setHold('CarRight', false, e)"
          @pointercancel="(e) => setHold('CarRight', false, e)"
          @lostpointercapture="(e) => setHold('CarRight', false, e)"
          @pointerleave="(e) => setHold('CarRight', false, e)"
        >
          <HudIcon name="chevron-right" size="xl" />
        </button>
      </div>

      <div class="m-drive-pedals">
        <div class="m-drive-top-row">
          <button
            class="m-drive-btn m-util-btn"
            @pointerdown="(e) => onTap(() => game?.resetCar(), e)"
          >
            <HudIcon name="reset" size="xs" />
            <span>复位</span>
          </button>
          <button
            class="m-drive-btn m-util-btn m-drift-btn"
            :class="{ active: held.CarDrift }"
            @pointerdown="(e) => setHold('CarDrift', true, e)"
            @pointerup="(e) => setHold('CarDrift', false, e)"
            @pointercancel="(e) => setHold('CarDrift', false, e)"
            @lostpointercapture="(e) => setHold('CarDrift', false, e)"
            @pointerleave="(e) => setHold('CarDrift', false, e)"
          >
            <HudIcon name="drift" size="xs" />
            <span>漂移</span>
          </button>
          <button
            class="m-drive-btn m-util-btn m-combat-exit-btn"
            @pointerdown="(e) => onTap(quickCombatExitCar, e)"
          >
            <HudIcon name="swords" size="xs" />
            <span>迎战</span>
          </button>
          <button
            class="m-drive-btn m-util-btn m-exit-btn"
            @pointerdown="(e) => onTap(() => game?.toggleCar(), e)"
          >
            <HudIcon name="exit-ride" size="xs" />
            <span>下车</span>
          </button>
        </div>

        <div class="m-drive-main-row">
          <button
            class="m-drive-btn m-brake-btn"
            :class="{ active: held.CarBrake }"
            @pointerdown="(e) => setHold('CarBrake', true, e)"
            @pointerup="(e) => setHold('CarBrake', false, e)"
            @pointercancel="(e) => setHold('CarBrake', false, e)"
            @lostpointercapture="(e) => setHold('CarBrake', false, e)"
            @pointerleave="(e) => setHold('CarBrake', false, e)"
          >
            后退
          </button>
          <button
            class="m-drive-btn m-boost-btn"
            :class="{ active: held.CarBoost }"
            @pointerdown="(e) => setHold('CarBoost', true, e)"
            @pointerup="(e) => setHold('CarBoost', false, e)"
            @pointercancel="(e) => setHold('CarBoost', false, e)"
            @lostpointercapture="(e) => setHold('CarBoost', false, e)"
            @pointerleave="(e) => setHold('CarBoost', false, e)"
          >
            <HudIcon name="bolt" size="sm" />
            <span>氮气</span>
          </button>
          <button
            class="m-drive-btn m-gas-btn"
            :class="{ active: held.CarGas }"
            @pointerdown="(e) => setHold('CarGas', true, e)"
            @pointerup="(e) => setHold('CarGas', false, e)"
            @pointercancel="(e) => setHold('CarGas', false, e)"
            @lostpointercapture="(e) => setHold('CarGas', false, e)"
            @pointerleave="(e) => setHold('CarGas', false, e)"
          >
            油门
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

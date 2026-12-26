<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { FIREWORK_TOOL_MAP, WEAPON_CATALOG, WEAPON_MAP, type WeaponId } from '@daminghu/shared';
import { useGameStore } from '../stores/gameStore';
import type { HudIconName } from '../utils/hudIcons';
import HudIcon from './HudIcon.vue';

type ActionSlot = 'primary' | 's1' | 's2' | 's3';
type ActionKind = 'tap' | 'hold' | 'fire' | 'jump';

interface ActionSpec {
  id: string;
  slot: ActionSlot;
  label: string;
  icon: HudIconName;
  ariaLabel: string;
  hotkey?: string;
  kind: ActionKind;
  holdCode?: string;
  keyCodes?: string[];
  onTap?: () => void;
}

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();

const isCar = computed(() => store.hud.vehicle === 'car');
const isMoto = computed(() => store.hud.vehicle === 'moto');
const isLandVehicle = computed(() => isCar.value || isMoto.value);
const preferredLandStyle = computed(() => store.hud.landVehicleStyle ?? 'car');
const isHeli = computed(() => store.hud.vehicle === 'heli');
const isParachute = computed(() => store.hud.vehicle === 'parachute');
const isBoat = computed(() => store.hud.vehicle === 'boat');
const isSwim = computed(() => store.hud.vehicle === 'swim');
const isSitting = computed(() => store.hud.sittingAnywhere);
const isPassiveRide = computed(
  () =>
    store.hud.isPassenger ||
    !!store.hud.activeRideId ||
    store.hud.vehicle === 'bus' ||
    store.hud.vehicle === 'ferris' ||
    store.hud.vehicle === 'cruise' ||
    store.hud.vehicle === 'carousel' ||
    store.hud.vehicle === 'coaster' ||
    store.hud.vehicle === 'slide' ||
    store.hud.vehicle === 'pirate' ||
    store.hud.vehicle === 'swing',
);
const isHeliHighPassenger = computed(
  () => store.hud.isPassenger && store.hud.passengerVehicle === 'heli' && store.hud.altitude > 5.5,
);
const hasWeapon = computed(() => store.hud.weaponId !== null);
const isFireworkEquipped = computed(() => store.hud.fireworkId !== null);
const currentFirework = computed(() =>
  store.hud.fireworkId ? FIREWORK_TOOL_MAP[store.hud.fireworkId] : null,
);
const isCombatOrHuntMode = computed(
  () =>
    (store.room.status === 'connected' &&
      store.room.phase === 'playing' &&
      (store.room.config.mode === 'team' || store.room.config.mode === 'ffa')) ||
    store.hud.scoreboard.mode !== 'roam',
);
// 细粒度原始类型派生依赖，让 Vue 3 值相等跳过机制阻断 15Hz 位置刷新引起的 actions 重算
const isPassenger = computed(() => store.hud.isPassenger);
const isBus = computed(() => store.hud.vehicle === 'bus');
const isHeliHigh = computed(() => store.hud.altitude > 5);
const canLaunchCoaster = computed(() => !!store.hud.canLaunchCoaster);
const canRingDingdangBell = computed(() => !!store.hud.canRingDingdangBell);
const canSwitchRideSeat = computed(() => !!store.hud.canSwitchRideSeat);
const canToggleRideCamera = computed(() => !!store.hud.canToggleRideCamera);
const rideFirstPerson = computed(() => !!store.hud.rideFirstPerson);
const boatStyle = computed(() => store.hud.boatStyle);
const actionCanAct = computed(() => store.hud.actionCanAct);
const actionLabel = computed(() => store.hud.actionLabel);
const actionCanSpectate = computed(() => !!store.hud.actionCanSpectate);

function quickDrawWeapon() {
  if (!store.unlockedWeapons.includes('spring_blaster')) {
    store.unlockWeapon('spring_blaster');
  }
  const equipped = props.game?.equipPreferredWeapon() ?? 'spring_blaster';
  if (!store.unlockedWeapons.includes(equipped)) {
    store.unlockWeapon(equipped);
  }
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

function resolveShortInteractLabel(raw: string): string {
  switch (raw) {
    case '入座同玩':
    case '入座魔方':
      return '入座';
    case '对话问卦':
      return '问卦';
    case '坐摩天轮':
      return '乘坐';
    case '下摩天轮':
      return '下来';
    case '登画舫':
      return '登船';
    case '下画舫':
      return '下船';
    default:
      return raw || '互动';
  }
}

function resolveInteractIcon(raw: string): HudIconName {
  if (raw.includes('入座') || raw.includes('魔方')) return 'cube';
  if (raw.includes('问卦')) return 'taiji';
  if (raw.includes('船') || raw.includes('画舫')) return 'boat';
  if (raw.includes('坐')) return 'seat';
  if (raw.includes('摩天轮') || raw.includes('乘')) return 'ferris';
  if (raw.includes('车')) return 'car';
  return 'sparkle';
}

// ===== 统一数据驱动：右侧「1 主键 + 最多 3 辅键」拇指扇区 =====
const actions = computed<ActionSpec[]>(() => {
  const list: ActionSpec[] = [];

  // 模板 B：陆地载具（敞篷跑车 / 窄体压弯摩托，4 键：氮气主 + 漂移/压弯 + 换车 + 下车）
  if (isLandVehicle.value) {
    const swapLabel = isMoto.value ? '换跑车' : '换摩托';
    const swapIcon: HudIconName = isMoto.value ? 'car' : 'moto';
    const driftLabel = isMoto.value ? '压弯' : '漂移';
    list.push(
      {
        id: 'car-nitro',
        slot: 'primary',
        label: '氮气',
        icon: 'qq-nitro',
        ariaLabel: '氮气加速',
        hotkey: 'Shift',
        kind: 'hold',
        holdCode: 'CarBoost',
        keyCodes: ['ShiftLeft', 'ShiftRight'],
      },
      {
        id: 'car-drift',
        slot: 's3',
        label: driftLabel,
        icon: 'qq-drift',
        ariaLabel: isMoto.value ? '高速压弯过弯' : '手刹漂移',
        hotkey: 'Space',
        kind: 'hold',
        holdCode: 'CarDrift',
        keyCodes: ['Space'],
      },
      {
        id: 'car-swap',
        slot: 's2',
        label: swapLabel,
        icon: swapIcon,
        ariaLabel: isMoto.value ? '切换敞篷跑车' : '切换体素摩托',
        hotkey: 'B',
        kind: 'tap',
        onTap: () => props.game?.toggleLandVehicleStyle(),
      },
      {
        id: 'car-exit',
        slot: 's1',
        label: '下车',
        icon: 'exit-ride',
        ariaLabel: '下车',
        hotkey: 'R',
        kind: 'tap',
        onTap: () => props.game?.toggleCar(),
      },
    );
    return list;
  }

  // 模板 E：手持兵器 / 烟花覆盖态（固定 4 键：开火/燃放 + 核心位移/退出 + 换款 + 收起）
  if (hasWeapon.value || isFireworkEquipped.value) {
    list.push({
      id: hasWeapon.value ? 'combat-fire' : 'fw-fire',
      slot: 'primary',
      label: hasWeapon.value ? '开火' : currentFirework.value?.holdToFire ? '连发' : '燃放',
      icon: hasWeapon.value ? 'crosshair' : 'firework',
      ariaLabel: hasWeapon.value ? '开火射击' : '燃放烟花',
      hotkey: '左键 / J',
      kind: 'fire',
      keyCodes: ['KeyJ'],
    });

    // S3：继承当前移动/乘骑态最核心的 1 个按键
    if (isPassiveRide.value) {
      const exitLabel = isHeliHighPassenger.value ? '跳伞' : isPassenger.value ? '下车' : '下来';
      list.push({
        id: 'equip-exit',
        slot: 's3',
        label: exitLabel,
        icon: 'exit-ride',
        ariaLabel: exitLabel,
        hotkey: 'E',
        kind: 'tap',
        onTap: () => props.game?.triggerEAction(),
      });
    } else if (isSitting.value) {
      list.push({
        id: 'equip-stand',
        slot: 's3',
        label: '起身',
        icon: 'exit-ride',
        ariaLabel: '起身离开座位',
        hotkey: 'Space / E',
        kind: 'tap',
        onTap: () => props.game?.triggerEAction(),
      });
    } else if (isParachute.value) {
      list.push({
        id: 'equip-para',
        slot: 's3',
        label: '呼机',
        icon: 'heli',
        ariaLabel: '重新召唤直升机',
        hotkey: 'G',
        kind: 'tap',
        onTap: () => props.game?.toggleHeli(),
      });
    } else if (isHeli.value) {
      list.push({
        id: 'equip-climb',
        slot: 's3',
        label: '爬升',
        icon: 'heli',
        ariaLabel: '直升机爬升',
        hotkey: 'Space',
        kind: 'jump',
        keyCodes: ['Space'],
      });
    } else if (isBoat.value) {
      list.push({
        id: 'equip-row',
        slot: 's3',
        label: '疾划',
        icon: 'boat',
        ariaLabel: '划船加速',
        hotkey: 'Shift',
        kind: 'hold',
        holdCode: 'ShiftLeft',
        keyCodes: ['ShiftLeft', 'ShiftRight'],
      });
    } else if (isSwim.value) {
      list.push({
        id: 'equip-shore',
        slot: 's3',
        label: '上岸',
        icon: 'waves',
        ariaLabel: '跃上荷叶或上岸',
        hotkey: 'Space',
        kind: 'jump',
        keyCodes: ['Space'],
      });
    } else {
      list.push({
        id: 'equip-jump',
        slot: 's3',
        label: '跳跃',
        icon: 'bolt',
        ariaLabel: '轻功跳跃',
        hotkey: 'Space',
        kind: 'jump',
        keyCodes: ['Space'],
      });
    }

    // S2：换枪 / 换款
    if (hasWeapon.value) {
      list.push({
        id: 'weapon-swap',
        slot: 's2',
        label: '换枪',
        icon: 'swap',
        ariaLabel: '切换兵器',
        hotkey: '1 / 2 / 3',
        kind: 'tap',
        onTap: quickCycleWeapon,
      });
    } else {
      list.push({
        id: 'fw-swap',
        slot: 's2',
        label: '换款',
        icon: 'swap',
        ariaLabel: '切换烟花款式',
        hotkey: 'B',
        kind: 'tap',
        onTap: () => props.game?.cycleFireworkTool(false),
      });
    }

    // S1：收起
    list.push({
      id: 'equip-stow',
      slot: 's1',
      label: '收起',
      icon: 'stow',
      ariaLabel: hasWeapon.value ? '收起兵器' : '收起烟花',
      hotkey: '0',
      kind: 'tap',
      onTap: () => (hasWeapon.value ? props.game?.setWeapon(null) : props.game?.setFireworkTool(null)),
    });
    return list;
  }

  // 模板 D：公共乘骑 / 联机同乘副驾（主：下来/跳伞；辅：发车或摇铃 / 换座 / 视角）
  if (isPassiveRide.value) {
    const exitLabel = isHeliHighPassenger.value
      ? '跳伞'
      : isPassenger.value || isBus.value
        ? '下车'
        : '下来';
    list.push({
      id: 'ride-exit',
      slot: 'primary',
      label: exitLabel,
      icon: 'exit-ride',
      ariaLabel: exitLabel,
      hotkey: isBus.value ? 'E / F' : 'E',
      kind: 'tap',
      onTap: () => props.game?.triggerEAction(),
    });
    if (canLaunchCoaster.value) {
      list.push({
        id: 'ride-launch',
        slot: 's3',
        label: '发车',
        icon: 'bolt',
        ariaLabel: '立即发车',
        kind: 'tap',
        onTap: () => props.game?.launchRollerCoaster(),
      });
    } else if (canRingDingdangBell.value) {
      list.push({
        id: 'ride-bell',
        slot: 's3',
        label: '摇铃',
        icon: 'bell',
        ariaLabel: '叮铛车摇铃',
        hotkey: 'H',
        kind: 'tap',
        onTap: () => props.game?.ringDingdangBell(),
      });
    }
    if (canSwitchRideSeat.value) {
      list.push({
        id: 'ride-seat',
        slot: 's2',
        label: '换座',
        icon: 'swap',
        ariaLabel: '切换座位',
        hotkey: 'Tab',
        kind: 'tap',
        onTap: () => props.game?.switchRideSeat(),
      });
    }
    if (canToggleRideCamera.value) {
      list.push({
        id: 'ride-cam',
        slot: 's1',
        label: rideFirstPerson.value ? '全景' : '视角',
        icon: 'eye',
        ariaLabel: rideFirstPerson.value ? '切至全景视角' : '切至第一人称视角',
        hotkey: 'V',
        kind: 'tap',
        onTap: () => props.game?.toggleRideCamera(),
      });
    }
    return list;
  }

  // 模板 C：直升机飞行（4 键：爬升主 + 悬停刹车左 + 下降斜上 + 跳伞/下机正上）
  if (isHeli.value) {
    const exitLabel = isHeliHigh.value ? '跳伞' : '下机';
    list.push(
      {
        id: 'heli-up',
        slot: 'primary',
        label: '爬升',
        icon: 'heli',
        ariaLabel: '直升机爬升',
        hotkey: 'Space',
        kind: 'jump',
        keyCodes: ['Space'],
      },
      {
        id: 'heli-hover',
        slot: 's3',
        label: '悬停',
        icon: 'qq-brake',
        ariaLabel: '悬停刹车',
        hotkey: 'Shift',
        kind: 'hold',
        holdCode: 'HeliBrake',
        keyCodes: ['ShiftLeft', 'ShiftRight'],
      },
      {
        id: 'heli-down',
        slot: 's2',
        label: '下降',
        icon: 'arrow-down',
        ariaLabel: '直升机下降',
        hotkey: 'C',
        kind: 'hold',
        holdCode: 'KeyC',
        keyCodes: ['KeyC', 'ControlLeft'],
      },
      {
        id: 'heli-exit',
        slot: 's1',
        label: exitLabel,
        icon: 'exit-ride',
        ariaLabel: exitLabel,
        hotkey: 'G / 双击 Space',
        kind: 'tap',
        onTap: () => props.game?.toggleHeli(),
      },
    );
    return list;
  }

  // 模板 A：漫游 / 坐下 / 跳伞 / 游泳 / 划船
  if (isSitting.value) {
    list.push({
      id: 'sit-stand',
      slot: 'primary',
      label: '起身',
      icon: 'exit-ride',
      ariaLabel: '起身',
      hotkey: 'Space / E',
      kind: 'tap',
      onTap: () => props.game?.triggerEAction(),
    });
    return list;
  }

  if (isParachute.value) {
    list.push({
      id: 'para-heli',
      slot: 'primary',
      label: '呼机',
      icon: 'heli',
      ariaLabel: '重新召唤直升机',
      hotkey: 'G',
      kind: 'tap',
      onTap: () => props.game?.toggleHeli(),
    });
    return list;
  }

  if (isSwim.value) {
    list.push(
      {
        id: 'swim-jump',
        slot: 'primary',
        label: '上岸',
        icon: 'waves',
        ariaLabel: '跃上荷叶或上岸',
        hotkey: 'Space',
        kind: 'jump',
        keyCodes: ['Space'],
      },
      {
        id: 'swim-boat',
        slot: 's3',
        label: '召船',
        icon: 'boat',
        ariaLabel: '召唤游湖小船',
        hotkey: 'E',
        kind: 'tap',
        onTap: () => props.game?.triggerEAction(),
      },
      {
        id: 'swim-heli',
        slot: 's1',
        label: '直升机',
        icon: 'heli',
        ariaLabel: '召唤直升机升空',
        hotkey: 'G',
        kind: 'tap',
        onTap: () => props.game?.toggleHeli(),
      },
    );
    return list;
  }

  if (isBoat.value) {
    list.push(
      {
        id: 'boat-boost',
        slot: 'primary',
        label: '疾划',
        icon: 'boat',
        ariaLabel: '划船加速',
        hotkey: 'Shift',
        kind: 'hold',
        holdCode: 'ShiftLeft',
        keyCodes: ['ShiftLeft', 'ShiftRight'],
      },
      {
        id: 'boat-style',
        slot: 's2',
        label: '换船',
        icon: boatStyle.value === 'swan' ? 'boat' : 'swan',
        ariaLabel: boatStyle.value === 'swan' ? '切换古典木船' : '切换天鹅脚踏船',
        hotkey: 'B',
        kind: 'tap',
        onTap: () => props.game?.toggleBoatStyle(),
      },
      {
        id: 'boat-exit',
        slot: 's1',
        label: '上岸',
        icon: 'exit-ride',
        ariaLabel: '靠岸下船或离船游泳',
        hotkey: 'E',
        kind: 'tap',
        onTap: () => props.game?.triggerEAction(),
      },
    );
    if (actionCanAct.value && actionLabel.value && actionLabel.value !== '上岸') {
      const label = resolveShortInteractLabel(actionLabel.value);
      list.push({
        id: 'boat-interact',
        slot: 's3',
        label,
        icon: resolveInteractIcon(actionLabel.value),
        ariaLabel: actionLabel.value,
        hotkey: 'E',
        kind: 'tap',
        onTap: () => props.game?.triggerEAction(),
      });
    }
    return list;
  }

  // 默认步行漫游态：主键跳跃 + 斜上跑车 + 正上直升机；近景互动/围观或对战收枪时智能衔接辅键
  list.push({
    id: 'foot-jump',
    slot: 'primary',
    label: '跳跃',
    icon: 'bolt',
    ariaLabel: '轻功跳跃',
    hotkey: 'Space',
    kind: 'jump',
    keyCodes: ['Space'],
  });

  if (actionCanAct.value) {
    const label = resolveShortInteractLabel(actionLabel.value);
    list.push({
      id: 'foot-interact',
      slot: 's3',
      label,
      icon: resolveInteractIcon(actionLabel.value),
      ariaLabel: actionLabel.value || '互动',
      hotkey: 'E',
      kind: 'tap',
      onTap: () => props.game?.triggerEAction(),
    });
  } else if (isCombatOrHuntMode.value) {
    list.push({
      id: 'foot-draw-weapon',
      slot: 's3',
      label: '拔枪',
      icon: 'swords',
      ariaLabel: '拔出兵器',
      hotkey: '1 / 2 / 3',
      kind: 'tap',
      onTap: quickDrawWeapon,
    });
  }

  if (actionCanSpectate.value) {
    list.push({
      id: 'foot-spectate',
      slot: 's2',
      label: '围观',
      icon: 'eye',
      ariaLabel: '近景围观棋局',
      hotkey: 'V',
      kind: 'tap',
      onTap: () => props.game?.enterHuxinSpectator(),
    });
  } else {
    const isMotoPref = preferredLandStyle.value === 'moto';
    list.push({
      id: 'foot-car',
      slot: 's2',
      label: isMotoPref ? '摩托' : '跑车',
      icon: isMotoPref ? 'moto' : 'car',
      ariaLabel: isMotoPref ? '召唤体素摩托' : '召唤敞篷跑车',
      hotkey: 'R',
      kind: 'tap',
      onTap: () => props.game?.toggleCar(),
    });
  }

  list.push({
    id: 'foot-heli',
    slot: 's1',
    label: '直升机',
    icon: 'heli',
    ariaLabel: '召唤直升机',
    hotkey: 'G',
    kind: 'tap',
    onTap: () => props.game?.toggleHeli(),
  });

  return list;
});

// ===== 左侧三端统一摇杆（全场景通用；驾车时带柔和直行死区防手抖跑偏） =====
const joyZoneRef = ref<HTMLElement | null>(null);
const joyPadRef = ref<HTMLElement | null>(null);
const joyOrigin = ref({ x: 0, y: 0 });
const joyFloating = ref(false);
const knobX = ref(0);
const knobY = ref(0);
const joyActive = ref(false);
const joyAngleDeg = ref(0);
let joyPointerId: number | null = null;
const MAX_JOY_R = 42;

const pressedKeys = reactive<Record<string, boolean>>({});

const kbMoveVector = computed(() => {
  const right = (pressedKeys.KeyD || pressedKeys.ArrowRight ? 1 : 0) - (pressedKeys.KeyA || pressedKeys.ArrowLeft ? 1 : 0);
  const up = (pressedKeys.KeyW || pressedKeys.ArrowUp ? 1 : 0) - (pressedKeys.KeyS || pressedKeys.ArrowDown ? 1 : 0);
  if (right === 0 && up === 0) return null;
  const len = Math.hypot(right, up);
  const nx = right / len;
  const ny = -up / len;
  const r = MAX_JOY_R * 0.78;
  return {
    kx: Math.round(nx * r),
    ky: Math.round(ny * r),
    deg: Math.round(((Math.atan2(ny, nx) * 180) / Math.PI + 90 + 360) % 360),
  };
});

const displayJoyActive = computed(() => !isPassiveRide.value && (joyActive.value || !!kbMoveVector.value));
const displayKnobX = computed(() => (joyActive.value ? knobX.value : (kbMoveVector.value?.kx ?? 0)));
const displayKnobY = computed(() => (joyActive.value ? knobY.value : (kbMoveVector.value?.ky ?? 0)));
const displayAngleDeg = computed(() => (joyActive.value ? joyAngleDeg.value : (kbMoveVector.value?.deg ?? 0)));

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
  if (clamped > 6) {
    joyAngleDeg.value = Math.round(((ang * 180) / Math.PI + 90 + 360) % 360);
  }
  const rawX = clamped > 6 ? kx / MAX_JOY_R : 0;
  const moveZ = clamped > 6 ? -ky / MAX_JOY_R : 0;
  // 驾车时轻推直行抑制微小左右抖动，省去复杂的双模式切换
  const moveX = isLandVehicle.value && Math.abs(moveZ) > 0.35 && Math.abs(rawX) < 0.24 ? 0 : rawX;
  props.game?.setVirtualJoystick(moveX, moveZ);
}

function onJoyDown(e: PointerEvent) {
  if (isPassiveRide.value || isModalBlockingInput()) return;
  if (e.pointerType !== 'touch' && e.button !== 0) return;
  const el = e.currentTarget as HTMLElement | null;
  // 若左手已按住摇杆，放行第二指冒泡至画布旋转视角，避免左下热区吞噬第二指
  if (!el || joyPointerId !== null) return;
  e.stopPropagation();
  e.preventDefault();
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // ignore
  }
  joyPointerId = e.pointerId;
  joyActive.value = true;

  // 驾驶陆地载具时固定左下圆心防换手漂移；步行/飞行触控允许就近浮现
  if (e.pointerType === 'touch' && !isLandVehicle.value) {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 800;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 600;
    const pad = 68;
    joyOrigin.value = {
      x: Math.max(pad, Math.min(vw * 0.4, e.clientX)),
      y: Math.max(96, Math.min(vh - pad, e.clientY)),
    };
    joyFloating.value = true;
    knobX.value = 0;
    knobY.value = 0;
  } else {
    const rect = joyPadRef.value?.getBoundingClientRect();
    if (rect && rect.width > 0) {
      joyOrigin.value = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    } else {
      joyOrigin.value = { x: e.clientX, y: e.clientY };
    }
    joyFloating.value = false;
    updateJoyKnob(e.clientX, e.clientY);
  }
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
  joyFloating.value = false;
  knobX.value = 0;
  knobY.value = 0;
  props.game?.setVirtualJoystick(0, 0);
}

// ===== 右侧按钮按压、长按与拖动瞄准 =====
const held = reactive<Record<string, boolean>>({});
const holdPointerIds = new Map<string, number>();
let jumpPointerId: number | null = null;
let firePointerId: number | null = null;
let fireLastPos = { x: 0, y: 0 };

function setHold(code: string, down: boolean, e?: PointerEvent) {
  if (down && isModalBlockingInput()) return;
  if (e) {
    if (!down && holdPointerIds.has(code) && holdPointerIds.get(code) !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    if (down) {
      holdPointerIds.set(code, e.pointerId);
      try {
        (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    } else {
      holdPointerIds.delete(code);
    }
  } else if (!down) {
    holdPointerIds.delete(code);
  }
  held[code] = down;
  props.game?.setVirtualKey(code, down);
}

function onJumpDown(e: PointerEvent) {
  if (isModalBlockingInput()) return;
  e.stopPropagation();
  e.preventDefault();
  jumpPointerId = e.pointerId;
  try {
    (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
  } catch {
    // ignore
  }
  held.Space = true;
  props.game?.setVirtualKey('Space', true);
  if (!isHeli.value) {
    props.game?.triggerJump();
  }
}

function onJumpUp(e: PointerEvent) {
  if (jumpPointerId !== null && e.pointerId !== jumpPointerId) return;
  jumpPointerId = null;
  e.stopPropagation();
  if (held.Space) {
    held.Space = false;
    props.game?.setVirtualKey('Space', false);
  }
}

function onFireDown(e: PointerEvent) {
  if (isModalBlockingInput()) return;
  e.stopPropagation();
  e.preventDefault();
  if (firePointerId !== null) return;
  const target = e.currentTarget as HTMLElement | null;
  try {
    target?.setPointerCapture?.(e.pointerId);
  } catch {
    // ignore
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

function onActionPointerDown(action: ActionSpec, e: PointerEvent) {
  if (isModalBlockingInput()) return;
  if (e.pointerType !== 'touch' && e.button !== 0) return;
  if (action.kind === 'fire') {
    onFireDown(e);
    return;
  }
  if (action.kind === 'jump') {
    onJumpDown(e);
    return;
  }
  if (action.kind === 'hold' && action.holdCode) {
    setHold(action.holdCode, true, e);
    return;
  }
  e.stopPropagation();
  e.preventDefault();
  action.onTap?.();
}

function onActionPointerMove(action: ActionSpec, e: PointerEvent) {
  if (action.kind === 'fire') onFireMove(e);
}

function onActionClick(action: ActionSpec, e: MouseEvent) {
  // 仅响应键盘 Enter/Space 触发的合成点击（detail === 0），且 jump 已由引擎全局 Space 键处理，避免双跳
  if (e.detail !== 0 || isModalBlockingInput()) return;
  if (action.kind === 'tap') {
    action.onTap?.();
  }
}

function onActionPointerUp(action: ActionSpec, e: PointerEvent) {
  if (action.kind === 'fire') {
    onFireUp(e);
    return;
  }
  if (action.kind === 'jump') {
    onJumpUp(e);
    return;
  }
  if (action.kind === 'hold' && action.holdCode) {
    setHold(action.holdCode, false, e);
  }
}

function isActionPressed(action: ActionSpec): boolean {
  if (action.kind === 'fire' && held.Fire) return true;
  if (action.kind === 'jump' && held.Space) return true;
  if (action.kind === 'hold' && action.holdCode && held[action.holdCode]) return true;
  if (action.keyCodes?.some((code) => pressedKeys[code])) return true;
  return false;
}

function isModalBlockingInput(): boolean {
  return (
    store.homeOpen ||
    store.garageOpen ||
    store.chatOpen ||
    !!store.activeQuiz ||
    store.divinationOpen ||
    store.magicArenaOpen ||
    !!store.postcard ||
    !!store.matchResult
  );
}

function clearPressedKeys() {
  for (const k of Object.keys(pressedKeys)) {
    pressedKeys[k] = false;
  }
}

function releaseAllInputs() {
  resetJoy();
  onFireUp();
  clearPressedKeys();
  jumpPointerId = null;
  holdPointerIds.clear();
  for (const key of Object.keys(held)) {
    if (held[key]) {
      held[key] = false;
      props.game?.setVirtualKey(key, false);
    }
  }
}

watch(isLandVehicle, (inLand) => {
  if (inLand && joyFloating.value) {
    joyFloating.value = false;
  }
});

function onWindowKeyDown(e: KeyboardEvent) {
  if (isModalBlockingInput()) return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  pressedKeys[e.code] = true;
}

function onWindowKeyUp(e: KeyboardEvent) {
  if (pressedKeys[e.code]) pressedKeys[e.code] = false;
}

function onVisibilityChange() {
  if (document.hidden) releaseAllInputs();
}

function onViewportResize() {
  if (joyFloating.value) resetJoy();
}

watch(
  () => actions.value.map((a) => `${a.kind}:${a.holdCode ?? ''}`).join('|'),
  () => {
    const hasFire = actions.value.some((a) => a.kind === 'fire');
    if (held.Fire && !hasFire) {
      onFireUp();
    }
    const hasJump = actions.value.some((a) => a.kind === 'jump');
    if (held.Space && !hasJump) {
      held.Space = false;
      props.game?.setVirtualKey('Space', false);
    }
    const activeHoldCodes = new Set(
      actions.value.filter((a) => a.kind === 'hold' && a.holdCode).map((a) => a.holdCode as string),
    );
    for (const code of Object.keys(held)) {
      if (code === 'Fire' || code === 'Space') continue;
      if (held[code] && !activeHoldCodes.has(code)) {
        held[code] = false;
        props.game?.setVirtualKey(code, false);
      }
    }
  },
);

watch(
  () => isModalBlockingInput(),
  (blocked) => {
    if (blocked) releaseAllInputs();
  },
);

watch(
  () => isPassiveRide.value,
  (passive) => {
    if (passive) resetJoy();
  },
);

watch(
  () => store.hud.vehicle,
  (nextVehicle, prevVehicle) => {
    // 仅在离开直升机（长按 Space 爬升）时释放 Space，避免涉水/水中起跳（swim <-> foot）中断摇杆与三连跳！
    if (prevVehicle === 'heli' && nextVehicle !== 'heli' && held.Space) {
      held.Space = false;
      props.game?.setVirtualKey('Space', false);
    }
  },
);

onMounted(() => {
  window.addEventListener('keydown', onWindowKeyDown, { passive: true });
  window.addEventListener('keyup', onWindowKeyUp, { passive: true });
  window.addEventListener('blur', releaseAllInputs);
  window.addEventListener('resize', onViewportResize, { passive: true });
  window.addEventListener('orientationchange', onViewportResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeyDown);
  window.removeEventListener('keyup', onWindowKeyUp);
  window.removeEventListener('blur', releaseAllInputs);
  window.removeEventListener('resize', onViewportResize);
  window.removeEventListener('orientationchange', onViewportResize);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  releaseAllInputs();
});
</script>

<template>
  <div class="game-controls-root">
    <!-- 左侧：三端统一常驻体素风方向摇杆 -->
    <div
      ref="joyZoneRef"
      class="gc-joy-zone"
      :class="{ locked: isPassiveRide }"
      @pointerdown="onJoyDown"
      @pointermove="onJoyMove"
      @pointerup="resetJoy"
      @pointercancel="resetJoy"
      @lostpointercapture="resetJoy"
    >
      <div
        ref="joyPadRef"
        class="gc-joy-pad fade-when-idle"
        :class="{ active: displayJoyActive, locked: isPassiveRide }"
        :style="
          joyFloating
            ? {
                left: `${joyOrigin.x}px`,
                top: `${joyOrigin.y}px`,
                bottom: 'auto',
                transform: 'translate(-50%, -50%)',
                '--joy-deg': `${displayAngleDeg}deg`,
              }
            : { '--joy-deg': `${displayAngleDeg}deg` }
        "
        data-hotkey="W A S D"
        aria-label="方向摇杆"
      >
        <span class="gc-joy-ring" aria-hidden="true" />
        <span class="gc-joy-ticks" aria-hidden="true">
          <i class="jt-n" />
          <i class="jt-s" />
          <i class="jt-w" />
          <i class="jt-e" />
        </span>
        <span class="gc-joy-glow" aria-hidden="true" />
        <span
          class="gc-joy-knob"
          :style="{ transform: `translate3d(${displayKnobX}px, ${displayKnobY}px, 0)` }"
        >
          <i class="gc-joy-core" />
        </span>
      </div>
    </div>

    <!-- 右侧：参考《王者荣耀》拇指扇弧人体工学布局 -->
    <div class="gc-action-cluster" aria-label="快捷操作区">
      <button
        v-for="act in actions"
        :key="`${act.slot}:${act.id}`"
        type="button"
        class="gc-btn interactive fade-when-idle"
        :class="[`gc-slot-${act.slot}`, { active: isActionPressed(act) }]"
        :data-hotkey="act.hotkey"
        :aria-label="act.ariaLabel"
        @click="(e) => onActionClick(act, e)"
        @pointerdown="(e) => onActionPointerDown(act, e)"
        @pointermove="(e) => onActionPointerMove(act, e)"
        @pointerup="(e) => onActionPointerUp(act, e)"
        @pointercancel="(e) => onActionPointerUp(act, e)"
        @lostpointercapture="(e) => onActionPointerUp(act, e)"
      >
        <HudIcon :name="act.icon" :size="act.slot === 'primary' ? 'lg' : 'sm'" />
        <span class="gc-btn-label">{{ act.label }}</span>
      </button>
    </div>
  </div>
</template>

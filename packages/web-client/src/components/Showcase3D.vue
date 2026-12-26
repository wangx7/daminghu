<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as THREE from 'three';
import { SKIN_MAP, WEAPON_MAP, type EquippedWeaponId, type SkinId } from '@daminghu/shared';
import { buildSeasonalTuanMesh, buildWeaponMesh, disposeObject3D } from '@daminghu/engine-core';

const props = defineProps<{
  skinId: SkinId;
  weaponId: EquippedWeaponId;
}>();

const hostRef = ref<HTMLElement | null>(null);
const fallbackMsg = ref('');

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let avatarGroup: THREE.Group | null = null;
let ringMesh: THREE.Mesh | null = null;
let outerRingMesh: THREE.Mesh | null = null;
let resizeObserver: ResizeObserver | null = null;
let rafId = 0;
let rotY = 0.45;
let dragging = false;
let dragPointerId: number | null = null;
let lastX = 0;
let contextLost = false;
let onContextLost: ((e: Event) => void) | null = null;
let onContextRestored: (() => void) | null = null;

function rebuildAvatar() {
  if (!avatarGroup) return;
  while (avatarGroup.children.length > 0) {
    const child = avatarGroup.children[0];
    avatarGroup.remove(child);
    disposeObject3D(child);
  }
  const tuan = buildSeasonalTuanMesh(SKIN_MAP[props.skinId]);
  tuan.position.y = 0.12;
  avatarGroup.add(tuan);

  if (props.weaponId !== null) {
    const weapon = buildWeaponMesh(WEAPON_MAP[props.weaponId]);
    weapon.position.set(0.92, 0.98, 0.36);
    weapon.rotation.y = 0.18;
    avatarGroup.add(weapon);
  }
}

function resize() {
  if (!hostRef.value || !renderer || !camera) return;
  const w = Math.max(120, hostRef.value.clientWidth);
  const h = Math.max(96, hostRef.value.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

onMounted(() => {
  if (!hostRef.value) return;
  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
  camera.position.set(0, 1.85, 5.2);
  camera.lookAt(0, 1.05, 0);

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    fallbackMsg.value = '3D 展台暂不可用（WebGL 上下文受限），不影响主界面切换皮肤与武器。';
    scene = null;
    camera = null;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  hostRef.value.appendChild(renderer.domElement);

  const dom = renderer.domElement;
  onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  onContextRestored = () => {
    contextLost = false;
  };
  dom.addEventListener('webglcontextlost', onContextLost, false);
  dom.addEventListener('webglcontextrestored', onContextRestored, false);

  // 明快体素积木展台三点立体打光
  scene.add(new THREE.AmbientLight(0xf0f9ff, 1.25));
  const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.75);
  keyLight.position.set(3.6, 6.2, 4.6);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x52e0c4, 1.15);
  rimLight.position.set(-4.2, 3.8, -3.6);
  scene.add(rimLight);
  const stageGlow = new THREE.PointLight(0xffe047, 0.75, 6.5);
  stageGlow.position.set(0, 0.65, 0.8);
  scene.add(stageGlow);

  // 体素积木双层八角展台底座（青碧方块 + 暖阳金边 + 奶白台面）
  const podium = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.68, 0.28, 8),
    new THREE.MeshStandardMaterial({ color: 0x1fb89b, roughness: 0.45, metalness: 0.08 }),
  );
  podium.position.y = -0.15;
  podium.rotation.y = Math.PI / 8;
  scene.add(podium);

  const podiumRim = new THREE.Mesh(
    new THREE.CylinderGeometry(1.54, 1.54, 0.07, 8),
    new THREE.MeshStandardMaterial({ color: 0xffe047, roughness: 0.35, metalness: 0.12 }),
  );
  podiumRim.position.y = -0.025;
  podiumRim.rotation.y = Math.PI / 8;
  scene.add(podiumRim);

  ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(1.26, 1.44, 8),
    new THREE.MeshBasicMaterial({ color: 0xfffdf7, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
  );
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.012;
  scene.add(ringMesh);

  outerRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(1.66, 1.74, 8),
    new THREE.MeshBasicMaterial({ color: 0x369cf5, side: THREE.DoubleSide, transparent: true, opacity: 0.45 }),
  );
  outerRingMesh.rotation.x = -Math.PI / 2;
  outerRingMesh.position.y = -0.01;
  scene.add(outerRingMesh);

  avatarGroup = new THREE.Group();
  scene.add(avatarGroup);
  rebuildAvatar();
  resize();

  dom.addEventListener('pointerdown', onDown);
  dom.addEventListener('lostpointercapture', onUp);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('resize', resize);
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(hostRef.value);
  }

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
  const start = performance.now();
  let lastNow = start;
  const tick = (now: number) => {
    rafId = requestAnimationFrame(tick);
    if (contextLost || document.hidden || !renderer || !scene || !camera) return;
    if ((hostRef.value?.clientWidth ?? 0) === 0 || (hostRef.value?.clientHeight ?? 0) === 0) return;
    const dt = Math.min(0.1, Math.max(0, (now - lastNow) * 0.001));
    lastNow = now;
    const t = (now - start) * 0.001;
    if (!dragging && !reducedMotion) rotY += dt * 0.55;
    if (avatarGroup) {
      avatarGroup.rotation.y = rotY;
      avatarGroup.position.y = reducedMotion ? 0 : Math.sin(t * 2.4) * 0.05;
    }
    if (ringMesh && !reducedMotion) {
      ringMesh.rotation.z = t * 0.42;
    }
    if (outerRingMesh && !reducedMotion) {
      outerRingMesh.rotation.z = -t * 0.28;
    }
    renderer.render(scene, camera);
  };
  rafId = requestAnimationFrame(tick);
});

function onDown(e: PointerEvent) {
  dragging = true;
  dragPointerId = e.pointerId;
  lastX = e.clientX;
  try {
    renderer?.domElement.setPointerCapture?.(e.pointerId);
  } catch {
    // ignore
  }
}
function onMove(e: PointerEvent) {
  if (!dragging || (dragPointerId !== null && e.pointerId !== dragPointerId)) return;
  rotY += (e.clientX - lastX) * 0.015;
  lastX = e.clientX;
}
function onUp(e?: PointerEvent) {
  if (e && dragPointerId !== null && e.pointerId !== dragPointerId) return;
  dragging = false;
  dragPointerId = null;
}

watch(() => [props.skinId, props.weaponId], rebuildAvatar);

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId);
  rafId = 0;
  const dom = renderer?.domElement;
  if (dom) {
    dom.removeEventListener('pointerdown', onDown);
    dom.removeEventListener('lostpointercapture', onUp);
    if (onContextLost) dom.removeEventListener('webglcontextlost', onContextLost, false);
    if (onContextRestored) dom.removeEventListener('webglcontextrestored', onContextRestored, false);
  }
  window.removeEventListener('pointermove', onMove);
  window.removeEventListener('pointerup', onUp);
  window.removeEventListener('pointercancel', onUp);
  window.removeEventListener('resize', resize);
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (scene) disposeObject3D(scene, { disposeTextures: true });
  renderer?.dispose();
  try {
    renderer?.forceContextLoss?.();
  } catch {
    // ignore
  }
  renderer?.domElement.remove();
  renderer = null;
  scene = null;
  camera = null;
  avatarGroup = null;
  ringMesh = null;
  outerRingMesh = null;
  onContextLost = null;
  onContextRestored = null;
  contextLost = false;
});
</script>

<template>
  <div class="showcase-wrap">
    <div ref="hostRef" class="showcase-canvas">
      <div v-if="fallbackMsg" style="padding: 16px; font-size: 12px; opacity: 0.78; text-align: center;">
        {{ fallbackMsg }}
      </div>
    </div>
    <div class="showcase-tip">左右滑动 360° 鉴赏团团装扮</div>
  </div>
</template>

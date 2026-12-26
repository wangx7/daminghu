import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { DamingLakeGame } from '../packages/engine-core/src/DamingLakeGame.ts';
import { FrameTimings } from '../packages/engine-core/src/frameTimings.ts';
import { GameInputController } from '../packages/engine-core/src/gameInputController.ts';
import { RenderCadence } from '../packages/engine-core/src/renderCadence.ts';
import { disposeObject3D } from '../packages/engine-core/src/threeDispose.ts';
import { createFakePlatform } from './helpers/fakePlatform.ts';

test('render cadence maintains the target rate at 60, 120, and 144 Hz refresh rates', () => {
  for (const [refreshRate, targetRate] of [[60, 30], [60, 60], [120, 48], [144, 60]]) {
    const cadence = new RenderCadence();
    let rendered = 0;
    for (let frame = 0; frame < refreshRate; frame++) {
      if (cadence.shouldRender(frame * (1000 / refreshRate), 1000 / targetRate)) rendered++;
    }
    assert.equal(rendered, targetRate, `${targetRate} fps on a ${refreshRate} Hz display`);
  }

  const cadence = new RenderCadence();
  assert.equal(cadence.shouldRender(0, 1000 / 30), true);
  assert.equal(cadence.shouldRender(1000 / 60, 1000 / 30), false);
  assert.equal(cadence.shouldRender(1000 / 60, 1000 / 60), true);
  assert.equal(cadence.shouldRender(500, 1000 / 60), true);
  assert.equal(cadence.shouldRender(507, 1000 / 60), false);
});

test('render timings use the most recent drawn frames and exclude a pause', () => {
  const timings = new FrameTimings();
  timings.record(0);
  timings.record(33);
  timings.resetSampleClock();
  timings.record(100);
  timings.record(133);
  assert.equal(timings.sampleCount, 2);
  assert.equal(timings.averageMs, 33);
  assert.equal(timings.getP95Ms(), 33);

  for (let frame = 1; frame <= 60; frame++) timings.record(133 + frame * 16);
  assert.equal(timings.sampleCount, 60);
  assert.equal(timings.averageMs, 16);
  assert.equal(timings.getP95Ms(), 16);
});

test('partial game disposal releases the renderer even when another resource fails to dispose', () => {
  const { platform } = createFakePlatform();
  const released: string[] = [];
  platform.cancelAnimationFrame = (id) => {
    assert.equal(id, 0);
    released.push('frame');
  };
  const game = new DamingLakeGame({} as HTMLElement, {}, { platform, deferInit: true });
  Object.assign(game, {
    rafId: 0,
    world: { dispose: () => { throw new Error('world disposal failed'); } },
    renderer: {
      dispose: () => released.push('renderer'),
      forceContextLoss: () => released.push('context'),
      domElement: { remove: () => released.push('canvas') },
    },
  });

  assert.throws(() => game.dispose(), AggregateError);
  game.dispose();
  assert.deepEqual(released, ['frame', 'renderer', 'context', 'canvas']);
});

test('aborting game startup stops before opening a WebGL context', async () => {
  const { platform } = createFakePlatform();
  const controller = new AbortController();
  const stages: number[] = [];
  const startup = DamingLakeGame.createAsync(
    {} as HTMLElement,
    {},
    { platform },
    ({ percent }) => {
      stages.push(percent);
      controller.abort();
    },
    controller.signal,
  );

  await assert.rejects(startup, { name: 'AbortError' });
  assert.deepEqual(stages, [16]);
});

test('scene disposal releases each owned texture once and preserves shared cached textures', () => {
  const scene = new THREE.Scene();
  const geometry = new THREE.PlaneGeometry();
  const owned = new THREE.Texture();
  const shared = new THREE.Texture();
  shared.userData.keepAlive = true;
  scene.add(
    new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: owned, alphaMap: owned })),
    new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: shared })),
    new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { diffuse: { value: owned } } })),
  );

  let ownedDisposals = 0;
  owned.addEventListener('dispose', () => { ownedDisposals++; });
  shared.addEventListener('dispose', () => assert.fail('shared texture was disposed'));
  disposeObject3D(scene, { disposeTextures: true });
  assert.equal(ownedDisposals, 1);
});

test('scene disposal calls InstancedMesh.dispose to release instanceMatrix VBOs', () => {
  const scene = new THREE.Scene();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial();
  const inst = new THREE.InstancedMesh(geo, mat, 4);
  let instDisposeCalls = 0;
  const origDispose = inst.dispose.bind(inst);
  inst.dispose = () => {
    instDisposeCalls++;
    origDispose();
    return inst;
  };
  scene.add(inst);

  disposeObject3D(scene, { disposeTextures: true });
  assert.equal(instDisposeCalls, 1, 'InstancedMesh.dispose() must be invoked during scene cleanup');
});

test('GameInputController clears inputs only when tab hides and routes tabletop wheel zoom when modal is not blocking', () => {
  const { platform } = createFakePlatform();
  let visibilityCb: ((hidden: boolean) => void) | null = null;
  platform.onVisibilityChange = (cb) => {
    visibilityCb = cb;
    return () => {
      visibilityCb = null;
    };
  };

  const canvasListeners = new Map<string, Array<(e: any) => void>>();
  const canvas = {
    style: { touchAction: '' },
    addEventListener: (type: string, fn: (e: any) => void) => {
      const list = canvasListeners.get(type) ?? [];
      list.push(fn);
      canvasListeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (e: any) => void) => {
      const list = canvasListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
  } as unknown as HTMLCanvasElement;

  let clearCount = 0;
  const tabletopZoomDeltas: number[] = [];
  let tabletopBlocked = false;
  const fakeArena = {
    stage: 'playing',
    zoomTabletopCamera: (delta: number) => tabletopZoomDeltas.push(delta),
    cancelPointerCardDrag: () => {},
  } as any;

  const controller = new GameInputController({
    canvas,
    platform,
    camera: new THREE.PerspectiveCamera(),
    huxinArena: fakeArena,
    isInputBlocked: () => true,
    isTabletopBlocked: () => tabletopBlocked,
    isArmed: () => false,
    hasFireworkTool: () => false,
    onUnlockAudio: () => {},
    onKeyDown: () => {},
    onKeyUp: () => {},
    onRotateCamera: () => {},
    onManualLook: () => {},
    onZoomCamera: () => {},
    onFireWeapon: () => {},
    onFireHandheldFirework: () => {},
    onClearVirtualInputs: () => {
      clearCount++;
    },
    onResize: () => {},
  });

  // visibilitychange: false (返回前台) 不触发清理，true (切入后台) 才触发清理
  assert.ok(visibilityCb, 'visibility listener must be registered');
  const fireVis = visibilityCb as (hidden: boolean) => void;
  fireVis(false);
  assert.equal(clearCount, 0, 'returning to foreground must not clear inputs');
  fireVis(true);
  assert.equal(clearCount, 1, 'hiding tab must clear active virtual/pointer inputs');

  // 棋牌桌面模式下，尽管全局 isInputBlocked 为 true，未叠上层弹窗时滚轮应能缩放桌面
  const wheelHandlers = canvasListeners.get('wheel') ?? [];
  assert.ok(wheelHandlers.length > 0);
  wheelHandlers[0]({ deltaY: 120 });
  assert.equal(tabletopZoomDeltas.length, 1);
  assert.ok(Math.abs(tabletopZoomDeltas[0] - 120 * 0.0008) < 1e-6);

  // 叠加上层弹窗（isTabletopBlocked === true）后，滚轮缩放被阻断
  tabletopBlocked = true;
  wheelHandlers[0]({ deltaY: 120 });
  assert.equal(tabletopZoomDeltas.length, 1);

  controller.dispose();
});

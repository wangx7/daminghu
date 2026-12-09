import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { DamingLakeGame } from '../packages/engine-core/src/DamingLakeGame.ts';
import { FrameTimings } from '../packages/engine-core/src/frameTimings.ts';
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

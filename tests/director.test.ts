import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { DirectorMode, TOUR_SHOTS } from '../packages/engine-core/src/legacy/director.js';

function createMocks(opts?: {
  cruise?: { x: number; z: number; yaw: number } | null;
  initialMode?: string;
  liveAstronomy?: boolean;
  chaoranLit?: boolean;
}) {
  const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 2000);
  const world = {
    primeCalls: 0,
    updateCalls: 0,
    primeAround() {
      this.primeCalls += 1;
    },
    update() {
      this.updateCalls += 1;
    },
  };
  const sky = {
    mode: opts?.initialMode ?? 'noon',
    liveAstronomy: opts?.liveAstronomy ?? true,
    season: 'spring',
    chaoranLit: opts?.chaoranLit ?? false,
    shadowInvalidated: 0,
    setMode(mode: string, setOpts?: { preserveLive?: boolean; season?: string }) {
      this.mode = mode;
      if (!setOpts?.preserveLive) this.liveAstronomy = false;
      if (setOpts?.season) this.season = setOpts.season;
    },
    setChaoranLit(lit: boolean) {
      this.chaoranLit = lit;
    },
    invalidateShadow() {
      this.shadowInvalidated += 1;
    },
  };
  const captions: Array<{ title: string; subtitle: string }> = [];
  const states: boolean[] = [];
  const director = new DirectorMode({
    camera,
    world,
    sky,
    getCruise: () => (opts && 'cruise' in opts ? opts.cruise ?? null : { x: 100, z: -150, yaw: 0 }),
    onStateChange: (active: boolean) => states.push(active),
    onCaptionChange: (title: string, subtitle: string) => captions.push({ title, subtitle }),
  });
  return { camera, world, sky, director, captions, states };
}

test('DirectorMode keeps Act 1 synced with South Gate loading preview and frames Chaoran east facade in Act 5', () => {
  assert.equal(TOUR_SHOTS.length, 6);

  // Act 1 must match DamingLakeGame.renderLoadingPreview zero-jump rail
  assert.deepEqual(TOUR_SHOTS[0].from, [-217, 15, 316]);
  assert.deepEqual(TOUR_SHOTS[0].to, [-217, 9, 294]);
  assert.deepEqual(TOUR_SHOTS[0].lookFrom, [-217, 7, 278]);

  // Act 2 centers on surveyed Lixia Pavilion
  assert.ok(Math.abs(TOUR_SHOTS[1].lookFrom[0] - -3.4) < 0.05);
  assert.ok(Math.abs(TOUR_SHOTS[1].lookFrom[2] - 1.4) < 0.05);

  // Act 5 frames Chaoran Pavilion from the EAST plaza (x > 513) with night illumination
  const chaoranShot = TOUR_SHOTS[4];
  assert.ok(chaoranShot.from[0] > 513);
  assert.ok(chaoranShot.to[0] > 513);
  assert.equal(chaoranShot.lookFrom[0], 513);
  assert.equal(chaoranShot.chaoranLit, true);
  assert.equal(chaoranShot.timeMode, 'evening');
});

test('DirectorMode dynamically tracks the live cruise boat on its open-lake side during Act 4', () => {
  const boat = { x: 120, z: -160, yaw: Math.PI }; // heading west (-X), lake center (0,0) is south (+Z)
  const { camera, director } = createMocks({ cruise: boat });

  director.toggleTour();
  director.jumpToShot(3, 0.5);

  const focus = director.getFocusPosition();
  assert.ok(focus !== null);
  assert.ok(Math.hypot(focus.x - boat.x, focus.z - boat.z) < 5);

  // Camera orbits closer to lake center (0,0) than the shore side
  const camDistToCenter = Math.hypot(camera.position.x, camera.position.z);
  const boatDistToCenter = Math.hypot(boat.x, boat.z);
  assert.ok(camDistToCenter < boatDistToCenter);

  // Moving the boat shifts the focus together
  boat.x = -80;
  boat.z = 90;
  director.update(0.2);
  const movedFocus = director.getFocusPosition();
  assert.ok(movedFocus !== null);
  assert.ok(Math.hypot(movedFocus.x - boat.x, movedFocus.z - boat.z) < 5);
});

test('DirectorMode falls back cleanly to static Act 4 rail when cruise ref is unavailable', () => {
  const { camera, director } = createMocks({ cruise: null });
  director.toggleTour();
  director.jumpToShot(3, 0);
  assert.ok(Math.abs(camera.position.x - TOUR_SHOTS[3].from[0]) < 1e-3);
  assert.ok(Math.abs(camera.position.z - TOUR_SHOTS[3].from[2]) < 1e-3);
});

test('DirectorMode saves and restores previous sky mode, liveAstronomy, and chaoranLit on stopTour', () => {
  const { sky, director } = createMocks({
    initialMode: 'sunset',
    liveAstronomy: true,
    chaoranLit: true,
  });

  director.toggleTour();
  director.update(0.1);
  assert.equal(sky.mode, 'morning');
  assert.equal(sky.chaoranLit, false);
  assert.equal(sky.liveAstronomy, false);

  director.stopTour();
  assert.equal(sky.mode, 'sunset');
  assert.equal(sky.chaoranLit, true);
  assert.equal(sky.liveAstronomy, true);
  assert.ok(sky.shadowInvalidated >= 1);
});

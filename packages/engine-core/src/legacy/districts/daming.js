// 大明湖核心片区标准模块（js/districts/daming.js）
// 遵循统一片区协议：{ id, mount(ctx) -> { update, unmount, refs } }
import * as THREE from 'three';
import { buildAllLandmarks } from '../landmarks.js';
import { buildExtraLandmarks } from '../landmarks_extra.js';
import { buildFullLakeBuildings } from '../landmarks_full.js';
import { buildWestNorthLandmarks } from '../landmarks_west_north.js';
import { buildLakeWallsAndScenery } from '../walls.js';
import { buildSprings } from '../springs.js';

export const DISTRICT_ID = 'daming';

export function mount({ scene, voxelMat, collider, snowMeshes, replacedLandmarkIds }) {
  const districtGroup = new THREE.Group();
  districtGroup.name = 'district_daming';
  scene.add(districtGroup);

  const replaced = replacedLandmarkIds ? new Set(replacedLandmarkIds) : null;

  collider.beginScope?.(DISTRICT_ID);
  const landmarks = buildAllLandmarks(districtGroup, voxelMat, collider, snowMeshes, replaced);
  const extraLandmarks = buildExtraLandmarks(districtGroup, voxelMat, collider, snowMeshes, replaced);
  const fullBuildings = buildFullLakeBuildings(districtGroup, voxelMat, collider, snowMeshes, replaced);
  const westNorth = buildWestNorthLandmarks(districtGroup, voxelMat, collider, snowMeshes);
  const wallsAndScenery = buildLakeWallsAndScenery(districtGroup, voxelMat, collider, snowMeshes);
  const springs = buildSprings(districtGroup, voxelMat, collider, snowMeshes);
  collider.endScope?.();

  return {
    refs: {
      chaoran: landmarks.chaoran,
      cruise: landmarks.cruise,
      cruises: landmarks.cruises,
      ferris: fullBuildings.ferris,
      playground: fullBuildings.playground,
      waterPosts: wallsAndScenery.waterPosts,
      districtGroup,
    },
    update(dt, elapsed, lampFactor, remoteCoasterSynced = false, focusPos = null, skyNightFactor = lampFactor) {
      landmarks.update(elapsed, lampFactor);
      extraLandmarks.update(elapsed, lampFactor);
      fullBuildings.update(elapsed, lampFactor, dt, remoteCoasterSynced, focusPos);
      westNorth.update(lampFactor);
      wallsAndScenery.update(elapsed, lampFactor, skyNightFactor);
      springs.update(elapsed);
    },
    unmount() {
      scene.remove(districtGroup);
      collider.clearScope?.(DISTRICT_ID);
    },
  };
}

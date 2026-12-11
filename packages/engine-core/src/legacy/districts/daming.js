// 大明湖核心片区标准模块（js/districts/daming.js）
// 遵循统一片区协议：{ id, mount(ctx) -> { update, unmount, refs } }
import * as THREE from 'three';
import { buildAllLandmarks } from '../landmarks.js';
import { buildExtraLandmarks } from '../landmarks_extra.js';
import { buildFullLakeBuildings, buildFullLakeBuildingSteps } from '../landmarks_full.js';
import { buildWestNorthLandmarks } from '../landmarks_west_north.js';
import { buildLakeWallsAndScenery } from '../walls.js';
import { buildSprings } from '../springs.js';

export const DISTRICT_ID = 'daming';

function createDistrictResult(districtGroup, collider, landmarks, extraLandmarks, fullBuildings, westNorth, wallsAndScenery, springs) {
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
      districtGroup.parent?.remove(districtGroup);
      collider.clearScope?.(DISTRICT_ID);
    },
  };
}

export function mount({ scene, voxelMat, collider, snowMeshes, replacedLandmarkIds, addSurveyFallback }) {
  const districtGroup = new THREE.Group();
  districtGroup.name = 'district_daming';
  scene.add(districtGroup);

  const replaced = replacedLandmarkIds ? new Set(replacedLandmarkIds) : null;

  collider.beginScope?.(DISTRICT_ID);
  const landmarks = buildAllLandmarks(districtGroup, voxelMat, collider, snowMeshes, replaced, addSurveyFallback);
  const extraLandmarks = buildExtraLandmarks(districtGroup, voxelMat, collider, snowMeshes, replaced, addSurveyFallback);
  const fullBuildings = buildFullLakeBuildings(districtGroup, voxelMat, collider, snowMeshes, replaced, addSurveyFallback);
  const westNorth = buildWestNorthLandmarks(districtGroup, voxelMat, collider, snowMeshes);
  const wallsAndScenery = buildLakeWallsAndScenery(districtGroup, voxelMat, collider, snowMeshes);
  const springs = buildSprings(districtGroup, voxelMat, collider, snowMeshes);
  collider.endScope?.();

  return createDistrictResult(
    districtGroup,
    collider,
    landmarks,
    extraLandmarks,
    fullBuildings,
    westNorth,
    wallsAndScenery,
    springs,
  );
}

/** 分片异步挂载大明湖核心片区：在各子建筑群构建间隙让出主线程，保持首屏加载环丝滑连贯 */
export async function mountAsync(
  { scene, voxelMat, collider, snowMeshes, replacedLandmarkIds, addSurveyFallback },
  onStep,
) {
  const districtGroup = new THREE.Group();
  districtGroup.name = 'district_daming';
  scene.add(districtGroup);

  const replaced = replacedLandmarkIds ? new Set(replacedLandmarkIds) : null;

  collider.beginScope?.(DISTRICT_ID);
  try {
    const landmarks = buildAllLandmarks(districtGroup, voxelMat, collider, snowMeshes, replaced, addSurveyFallback);
    if (onStep) await onStep(1, 6);
    const extraLandmarks = buildExtraLandmarks(districtGroup, voxelMat, collider, snowMeshes, replaced, addSurveyFallback);
    if (onStep) await onStep(2, 6);
    const steps = buildFullLakeBuildingSteps(districtGroup, voxelMat, collider, snowMeshes, replaced, addSurveyFallback);
    let step = steps.next();
    while (!step.done) {
      if (onStep) await onStep(2 + step.value, 6);
      step = steps.next();
    }
    const fullBuildings = step.value;
    if (onStep) await onStep(3, 6);
    const westNorth = buildWestNorthLandmarks(districtGroup, voxelMat, collider, snowMeshes);
    if (onStep) await onStep(4, 6);
    const wallsAndScenery = buildLakeWallsAndScenery(districtGroup, voxelMat, collider, snowMeshes);
    if (onStep) await onStep(5, 6);
    const springs = buildSprings(districtGroup, voxelMat, collider, snowMeshes);
    if (onStep) await onStep(6, 6);

    return createDistrictResult(
      districtGroup,
      collider,
      landmarks,
      extraLandmarks,
      fullBuildings,
      westNorth,
      wallsAndScenery,
      springs,
    );
  } finally {
    collider.endScope?.();
  }
}

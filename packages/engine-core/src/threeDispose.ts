import * as THREE from 'three';

/**
 * 递归释放 Object3D 子树下的全部 BufferGeometry、Material 与 Canvas/Data Texture，
 * 避免切换皮肤、武器、模式或销毁场景时产生 WebGL 显存泄漏。
 */
export function disposeObject3D(
  root: THREE.Object3D | null | undefined,
  options?: { disposeTextures?: boolean; sharedMaterials?: readonly THREE.Material[] },
) {
  if (!root) return;
  const disposeTextures = options?.disposeTextures ?? false;
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();
  const disposeTexture = (texture: unknown) => {
    if (!(texture instanceof THREE.Texture) || texture.userData?.keepAlive || seenTextures.has(texture)) return;
    seenTextures.add(texture);
    texture.dispose();
  };

  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if ((mesh as unknown as THREE.InstancedMesh).isInstancedMesh) {
      (mesh as unknown as THREE.InstancedMesh).dispose();
    }
    if (
      mesh.geometry &&
      !seenGeos.has(mesh.geometry) &&
      !(mesh.geometry.userData as { keepAlive?: boolean } | undefined)?.keepAlive
    ) {
      seenGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat || seenMats.has(mat)) continue;
        seenMats.add(mat);
        if (mat.userData?.keepAlive || options?.sharedMaterials?.includes(mat)) continue;
        if (disposeTextures) {
          const anyMat = mat as unknown as Record<string, unknown>;
          for (const value of Object.values(anyMat)) {
            disposeTexture(value);
          }
          // 同时释放 ShaderMaterial.uniforms 中的 DataTexture / CanvasTexture（防热销毁泄漏！）
          const uniforms = anyMat.uniforms as Record<string, { value?: unknown }> | undefined;
          if (uniforms && typeof uniforms === 'object') {
            for (const u of Object.values(uniforms)) {
              disposeTexture(u?.value);
            }
          }
        }
        mat.dispose();
      }
    }
  });
}

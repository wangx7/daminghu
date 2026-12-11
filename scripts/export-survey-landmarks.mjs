import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const rootDir = resolve(import.meta.dirname, '..');
const webRequire = createRequire(resolve(rootDir, 'packages/web-client/package.json'));
const engineRequire = createRequire(resolve(rootDir, 'packages/engine-core/package.json'));
const viteRequire = createRequire(webRequire.resolve('vite'));
const esbuild = viteRequire('esbuild');

const outDir = resolve(rootDir, 'packages/web-client/public/assets/survey/models/original');
mkdirSync(outDir, { recursive: true });

const workDir = mkdtempSync(join(tmpdir(), 'daminghu-glb-export-'));

const runnerSource = `
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { WorldCollider } from ${JSON.stringify(resolve(rootDir, 'packages/engine-core/src/legacy/collider.js'))};
import {
  GATES,
  buildPaifang7,
  buildNorthCityArchGate,
  buildEastPaintedGate,
  buildSwGateComplex,
  buildSePlazaGate,
  buildCityGate,
  buildGardenGate,
} from ${JSON.stringify(resolve(rootDir, 'packages/engine-core/src/legacy/gates.js'))};
import {
  buildChaoranPavilion,
} from ${JSON.stringify(resolve(rootDir, 'packages/engine-core/src/legacy/landmarks.js'))};
import {
  makeGlowMat,
  buildTiegongci,
  buildJiaxuan,
  buildNanfengciMain,
  buildHuibolou,
  buildMingchangPavilion,
  buildMingchangStele,
  buildXiayuan,
  buildKuixu,
  buildOushenci,
  buildQuehuaPaifang,
  buildSijiaPaifang,
  buildShuiyunju,
  buildLaoshe,
  buildQiuliu,
  buildQuehuaju,
} from ${JSON.stringify(resolve(rootDir, 'packages/engine-core/src/legacy/landmarks_extra.js'))};
import {
  buildClassicHall,
  buildScenicPavilion,
  buildOceanWorld,
  buildHupanYuhe,
  buildMinghuDing,
} from ${JSON.stringify(resolve(rootDir, 'packages/engine-core/src/legacy/landmarks_full.js'))};

const outDir = ${JSON.stringify(outDir)};
const renderScript = ${JSON.stringify(resolve(rootDir, 'scripts/render-signboard.py'))};
const quantizeScript = ${JSON.stringify(resolve(rootDir, 'scripts/quantize-glb.py'))};

class FakeCanvas {
  constructor(width = 256, height = 256) {
    this.width = width;
    this.height = height;
    this.__pngBuffer = null;
  }
  getContext() {
    const self = this;
    const noop = () => {};
    return {
      scale: noop,
      translate: noop,
      rotate: noop,
      save: noop,
      restore: noop,
      clearRect: noop,
      roundRect: noop,
      fillRect: noop,
      strokeRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      arc: noop,
      ellipse: noop,
      fill: noop,
      stroke: noop,
      fillText: noop,
      strokeText: noop,
      rect: noop,
      clip: noop,
      setTransform: noop,
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      measureText: () => ({ width: 40 }),
      drawImage(src) {
        if (src && src.__pngBuffer) {
          self.__pngBuffer = src.__pngBuffer;
        }
      },
    };
  }
  toBlob(cb, mimeType = 'image/png') {
    const buf = this.__pngBuffer || Buffer.alloc(0);
    cb(new Blob([buf], { type: mimeType }));
  }
}

class NodeFileReader {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((ab) => {
      this.result = ab;
      if (typeof this.onloadend === 'function') this.onloadend();
    });
  }
}

globalThis.OffscreenCanvas = FakeCanvas;
globalThis.FileReader = NodeFileReader;
globalThis.document = {
  createElement(tag) {
    if (tag === 'canvas') return new FakeCanvas();
    return {};
  },
};

function readPngDimensions(pngBuf) {
  // PNG IHDR sits at bytes 16..24 (big-endian width, height)
  return {
    width: pngBuf.readUInt32BE(16),
    height: pngBuf.readUInt32BE(20),
  };
}

function renderSignboards(specs) {
  if (specs.length === 0) return [];
  const raw = execFileSync('python3', [renderScript], {
    input: JSON.stringify(specs.map((s) => ({ ...s, flipY: true }))),
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(raw.toString('utf8')).map((b64) => Buffer.from(b64, 'base64'));
}

function mergeCoplanarQuads(mesh) {
  const geo = mesh.geometry;
  if (!geo || !geo.index || geo.getAttribute('uv')) return;
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const col = geo.getAttribute('color');
  const idx = geo.index;
  if (!pos || !nor || !col) return;
  const nTris = idx.count / 3;
  const colArr = col.array;
  const isU8 = colArr instanceof Uint8Array;
  const colStride = col.itemSize;
  const getRGBA = (vi) => {
    const o = vi * colStride;
    if (isU8) return [colArr[o], colArr[o + 1], colArr[o + 2], 255];
    return [
      Math.max(0, Math.min(255, Math.round(colArr[o] * 255))),
      Math.max(0, Math.min(255, Math.round(colArr[o + 1] * 255))),
      Math.max(0, Math.min(255, Math.round(colArr[o + 2] * 255))),
      255,
    ];
  };

  // Drop buried bottom faces (y <= 0.05 && ny < -0.9) and greedily merge uniform-color axis-aligned 1x1 voxel quads
  const planes = new Map();
  const passthroughTris = [];
  let mergedCount = 0;

  for (let t = 0; t < nTris; ) {
    const a0 = idx.getX(t * 3), b0 = idx.getX(t * 3 + 1), c0 = idx.getX(t * 3 + 2);
    const ny0 = nor.getY(a0);
    if (ny0 < -0.9 && pos.getY(a0) <= 0.05 && pos.getY(b0) <= 0.05 && pos.getY(c0) <= 0.05) {
      t += 1;
      continue;
    }
    // Check if triangles t and t+1 form a uniform-color axis-aligned 1x1 voxel quad
    if (t + 1 < nTris) {
      const a1 = idx.getX((t + 1) * 3), b1 = idx.getX((t + 1) * 3 + 1), c1 = idx.getX((t + 1) * 3 + 2);
      const nx = Math.round(nor.getX(a0)), ny = Math.round(nor.getY(a0)), nz = Math.round(nor.getZ(a0));
      if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) === 1) {
        const verts = new Set([a0, b0, c0, a1, b1, c1]);
        if (verts.size === 4) {
          const vList = Array.from(verts);
          const cRef = getRGBA(vList[0]);
          let sameCol = true;
          let sameNor = true;
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const vi of vList) {
            const cc = getRGBA(vi);
            if (cc[0] !== cRef[0] || cc[1] !== cRef[1] || cc[2] !== cRef[2]) { sameCol = false; break; }
            if (Math.round(nor.getX(vi)) !== nx || Math.round(nor.getY(vi)) !== ny || Math.round(nor.getZ(vi)) !== nz) { sameNor = false; break; }
            const px = pos.getX(vi), py = pos.getY(vi), pz = pos.getZ(vi);
            if (px < minX) minX = px; if (px > maxX) maxX = px;
            if (py < minY) minY = py; if (py > maxY) maxY = py;
            if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
          }
          if (sameCol && sameNor) {
            const axis = nx !== 0 ? 0 : (ny !== 0 ? 1 : 2);
            const sign = nx !== 0 ? nx : (ny !== 0 ? ny : nz);
            const planeVal = axis === 0 ? Math.round(minX) : (axis === 1 ? Math.round(minY) : Math.round(minZ));
            const u0 = axis === 0 ? Math.round(minY) : (axis === 1 ? Math.round(minZ) : Math.round(minX));
            const u1 = axis === 0 ? Math.round(maxY) : (axis === 1 ? Math.round(maxZ) : Math.round(maxX));
            const v0 = axis === 0 ? Math.round(minZ) : (axis === 1 ? Math.round(minX) : Math.round(minY));
            const v1 = axis === 0 ? Math.round(maxZ) : (axis === 1 ? Math.round(maxX) : Math.round(maxY));
            const planeErr = Math.abs((axis === 0 ? minX : (axis === 1 ? minY : minZ)) - planeVal);
            if (planeErr < 1e-3 && u1 - u0 === 1 && v1 - v0 === 1) {
              const key = axis + ',' + sign + ',' + planeVal + ',' + cRef[0] + ',' + cRef[1] + ',' + cRef[2];
              let grid = planes.get(key);
              if (!grid) {
                grid = { axis, sign, planeVal, col: cRef, cells: new Map() };
                planes.set(key, grid);
              }
              grid.cells.set(u0 + ',' + v0, [u0, v0]);
              t += 2;
              continue;
            }
          }
        }
      }
    }
    passthroughTris.push(a0, b0, c0);
    t += 1;
  }

  // Greedy 2D rectangle merging on each plane
  const mergedQuads = [];
  for (const grid of planes.values()) {
    const sorted = Array.from(grid.cells.values()).sort((p, q) => (p[1] - q[1]) || (p[0] - q[0]));
    const used = new Set();
    for (const [u, v] of sorted) {
      const k0 = u + ',' + v;
      if (used.has(k0)) continue;
      let w = 1;
      while (grid.cells.has((u + w) + ',' + v) && !used.has((u + w) + ',' + v)) w++;
      let h = 1;
      outer: while (true) {
        for (let du = 0; du < w; du++) {
          const kk = (u + du) + ',' + (v + h);
          if (!grid.cells.has(kk) || used.has(kk)) break outer;
        }
        h++;
      }
      for (let dv = 0; dv < h; dv++) {
        for (let du = 0; du < w; du++) used.add((u + du) + ',' + (v + dv));
      }
      if (w * h > 1) mergedCount += (w * h - 1);
      mergedQuads.push({ axis: grid.axis, sign: grid.sign, planeVal: grid.planeVal, col: grid.col, u, v, w, h });
    }
  }

  if (mergedCount === 0 && passthroughTris.length + mergedQuads.length * 6 >= idx.count) return;

  // Rebuild compact buffers from passthrough triangles + merged quads
  const remap = new Int32Array(pos.count).fill(-1);
  let next = 0;
  for (let i = 0; i < passthroughTris.length; i++) {
    const old = passthroughTris[i];
    if (remap[old] === -1) remap[old] = next++;
  }
  const totalVerts = next + mergedQuads.length * 4;
  const totalIdx = passthroughTris.length + mergedQuads.length * 6;
  const newPos = new Float32Array(totalVerts * 3);
  const newNor = new Float32Array(totalVerts * 3);
  const newCol = new Uint8Array(totalVerts * 4);
  const IndexArr = totalVerts <= 65535 ? Uint16Array : Uint32Array;
  const newIdx = new IndexArr(totalIdx);

  for (let old = 0; old < pos.count; old++) {
    const n = remap[old];
    if (n === -1) continue;
    newPos[n * 3] = pos.getX(old); newPos[n * 3 + 1] = pos.getY(old); newPos[n * 3 + 2] = pos.getZ(old);
    newNor[n * 3] = nor.getX(old); newNor[n * 3 + 1] = nor.getY(old); newNor[n * 3 + 2] = nor.getZ(old);
    const cc = getRGBA(old);
    newCol[n * 4] = cc[0]; newCol[n * 4 + 1] = cc[1]; newCol[n * 4 + 2] = cc[2]; newCol[n * 4 + 3] = 255;
  }
  let ii = 0;
  for (let i = 0; i < passthroughTris.length; i++) newIdx[ii++] = remap[passthroughTris[i]];

  let vi = next;
  for (const q of mergedQuads) {
    const base = vi;
    const nrx = q.axis === 0 ? q.sign : 0;
    const nry = q.axis === 1 ? q.sign : 0;
    const nrz = q.axis === 2 ? q.sign : 0;
    const corners = [
      [q.u, q.v],
      [q.u + q.w, q.v],
      [q.u + q.w, q.v + q.h],
      [q.u, q.v + q.h],
    ];
    for (let c = 0; c < 4; c++) {
      const [cu, cv] = corners[c];
      let px, py, pz;
      if (q.axis === 0) { px = q.planeVal; py = cu; pz = cv; }
      else if (q.axis === 1) { px = cv; py = q.planeVal; pz = cu; }
      else { px = cu; py = cv; pz = q.planeVal; }
      newPos[vi * 3] = px; newPos[vi * 3 + 1] = py; newPos[vi * 3 + 2] = pz;
      newNor[vi * 3] = nrx; newNor[vi * 3 + 1] = nry; newNor[vi * 3 + 2] = nrz;
      newCol[vi * 4] = q.col[0]; newCol[vi * 4 + 1] = q.col[1]; newCol[vi * 4 + 2] = q.col[2]; newCol[vi * 4 + 3] = 255;
      vi++;
    }
    if (q.sign > 0) {
      newIdx[ii++] = base; newIdx[ii++] = base + 1; newIdx[ii++] = base + 2;
      newIdx[ii++] = base; newIdx[ii++] = base + 2; newIdx[ii++] = base + 3;
    } else {
      newIdx[ii++] = base + 3; newIdx[ii++] = base + 2; newIdx[ii++] = base;
      newIdx[ii++] = base + 2; newIdx[ii++] = base + 1; newIdx[ii++] = base;
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(newNor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(newCol, 4, true));
  geo.setIndex(new THREE.BufferAttribute(newIdx, 1));
}

function compactVertexColors(root) {
  root.traverse((obj) => {
    const mesh = obj;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (mesh.userData && mesh.userData.signboardSpec) return;
    const col = mesh.geometry.getAttribute('color');
    if (!col || !(col.array instanceof Float32Array) || col.itemSize !== 3) return;
    const count = col.count;
    const rgba = new Uint8Array(count * 4);
    const src = col.array;
    for (let i = 0; i < count; i++) {
      const s = i * 3;
      const d = i * 4;
      rgba[d] = Math.max(0, Math.min(255, Math.round(src[s] * 255)));
      rgba[d + 1] = Math.max(0, Math.min(255, Math.round(src[s + 1] * 255)));
      rgba[d + 2] = Math.max(0, Math.min(255, Math.round(src[s + 2] * 255)));
      rgba[d + 3] = 255;
    }
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(rgba, 4, true));
    mergeCoplanarQuads(mesh);
  });
}

function countTriangles(root) {
  let tris = 0;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g = obj.geometry;
    if (g.index) tris += g.index.count / 3;
    else if (g.attributes.position) tris += g.attributes.position.count / 3;
  });
  return Math.round(tris);
}

const rawArgs = process.argv.slice(2);
const updateManifest = rawArgs.includes('--update-manifest');
const requestedIds = new Set(rawArgs.filter((a) => a && !a.startsWith('--')));
const manifestUpdates = new Map();
const manifestFiles = [
  resolve(${JSON.stringify(rootDir)}, 'packages/web-client/public/assets/survey/landmarks.json'),
  resolve(${JSON.stringify(rootDir)}, 'packages/web-client/public/assets/survey/landmarks.original.json'),
];

async function exportLandmark(id, buildFn) {
  if (requestedIds.size > 0 && !requestedIds.has(id)) return;
  const solidMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.05,
  });
  const glowMat = makeGlowMat();
  const collider = new WorldCollider();
  const snowMeshes = [];

  const grp = buildFn(solidMat, glowMat, collider, snowMeshes);
  const srcPos = grp.position.clone();
  const srcRotY = grp.rotation.y;

  // Remove lazy winter snow shells (empty placeholder geometries at build time)
  for (const snow of snowMeshes) {
    if (snow.parent) snow.parent.remove(snow);
  }

  // Re-center group so local (0, 0, 0) corresponds to original (0.5, 0, 0.5)
  grp.position.set(0, 0, 0);
  grp.rotation.set(0, 0, 0);
  grp.scale.set(1, 1, 1);
  for (const child of grp.children) {
    child.position.x -= 0.5;
    child.position.z -= 0.5;
  }

  // Render high-res Chinese calligraphy signboard textures
  const signMeshes = [];
  const specs = [];
  grp.traverse((obj) => {
    if (obj.isMesh && obj.userData && obj.userData.signboardSpec) {
      signMeshes.push(obj);
      specs.push(obj.userData.signboardSpec);
    }
  });
  const pngBuffers = renderSignboards(specs);
  for (let i = 0; i < signMeshes.length; i++) {
    const mesh = signMeshes[i];
    const pngBuf = pngBuffers[i];
    const dims = readPngDimensions(pngBuf);
    const canvasImg = new FakeCanvas(dims.width, dims.height);
    canvasImg.__pngBuffer = pngBuf;
    const tex = new THREE.Texture(canvasImg);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const faceMat = mats[1];
    if (faceMat) {
      faceMat.map = tex;
      if (faceMat.emissiveMap) faceMat.emissiveMap = tex;
      faceMat.needsUpdate = true;
    }
  }

  compactVertexColors(grp);
  grp.updateMatrixWorld(true);

  const exporter = new GLTFExporter();
  const glbArrayBuffer = await exporter.parseAsync(grp, { binary: true, onlyVisible: false });
  const glbBuf = Buffer.from(glbArrayBuffer);
  const outPath = resolve(outDir, id + '.glb');
  writeFileSync(outPath, glbBuf);
  execFileSync('python3', [quantizeScript, outPath], { stdio: 'inherit' });
  const finalBytes = statSync(outPath).size;

  const box = new THREE.Box3().setFromObject(grp);
  const cos = Math.cos(srcRotY);
  const sin = Math.sin(srcRotY);
  const worldX = Number((srcPos.x + 0.5 * cos + 0.5 * sin).toFixed(4));
  const worldZ = Number((srcPos.z - 0.5 * sin + 0.5 * cos).toFixed(4));
  const rotDeg = Number(((srcRotY * 180) / Math.PI).toFixed(4));

  if (updateManifest && collider.boxes.length > 0 && Math.abs(srcRotY) < 1e-6) {
    const r3 = (n) => Number(n.toFixed(3));
    manifestUpdates.set(id, {
      x: worldX,
      y: srcPos.y,
      z: worldZ,
      rotationYDeg: rotDeg,
      colliders: collider.boxes.map((b) => ({
        min: [r3(b.minX - worldX), r3(b.minY - srcPos.y), r3(b.minZ - worldZ)],
        max: [r3(b.maxX - worldX), r3(b.maxY - srcPos.y), r3(b.maxZ - worldZ)],
      })),
    });
  }

  console.log(JSON.stringify({
    id,
    bytes: finalBytes,
    kb: Number((finalBytes / 1024).toFixed(1)),
    triangles: countTriangles(grp),
    signboards: signMeshes.length,
    colliderBoxes: collider.boxes.length,
    worldPos: { x: worldX, y: srcPos.y, z: worldZ, rotationYDeg: rotDeg },
    localBounds: {
      min: box.min.toArray().map((n) => Number(n.toFixed(3))),
      max: box.max.toArray().map((n) => Number(n.toFixed(3))),
    },
  }));
}

async function main() {
  const southgateCfg = GATES.find((g) => g.id === 'southgate');
  await exportLandmark('chaoran_tower', (s, _g, c, sn) => buildChaoranPavilion(s, c, sn).group);
  await exportLandmark('tiegongci', (s, g, c, sn) => buildTiegongci(s, g, c, sn));
  await exportLandmark('jiaxuan', (s, g, c, sn) => buildJiaxuan(s, g, c, sn));
  await exportLandmark('nanfengci', (s, g, c, sn) => buildNanfengciMain(s, g, c, sn));
  await exportLandmark('minghuju', (s, g, c, sn) =>
    buildClassicHall('明湖居', 154, 156, Math.PI - 0.11, true, s, g, c, sn, 18, 16),
  );
  await exportLandmark('southgate', (s, g, c, sn) => buildPaifang7(southgateCfg, s, g, c, sn));
  await exportLandmark('huibolou', (s, g, c, sn) => buildHuibolou(s, g, c, sn));
  await exportLandmark('mingchang', (s, g, c, sn) => buildMingchangPavilion(s, g, c, sn));
  await exportLandmark('oushenci', (s, g, c, sn) => buildOushenci(s, g, c, sn));
  await exportLandmark('zhenhulou', (s, g, c, sn) =>
    buildClassicHall('枕湖楼', -105, 228, Math.PI + 0.12, true, s, g, c, sn, 22, 17),
  );
  await exportLandmark('minghulou', (s, g, c, sn) =>
    buildClassicHall('明湖楼', -116, -361, 0, true, s, g, c, sn, 24, 14),
  );
  await exportLandmark('pingyuanlou', (s, g, c, sn) =>
    buildClassicHall('平远楼', 498, -327, 0, true, s, g, c, sn, 25, 15),
  );
  await exportLandmark('northgate', (s, g, c, sn) =>
    buildNorthCityArchGate(GATES.find((x) => x.id === 'northgate'), s, g, c, sn),
  );
  await exportLandmark('eastgate', (s, g, c, sn) =>
    buildEastPaintedGate(GATES.find((x) => x.id === 'eastgate'), s, g, c, sn),
  );
  await exportLandmark('southwestgate', (s, g, c, sn) =>
    buildSwGateComplex(GATES.find((x) => x.id === 'southwestgate'), s, g, c, sn),
  );
  await exportLandmark('southeastgate', (s, g, c, sn) =>
    buildSePlazaGate(GATES.find((x) => x.id === 'southeastgate'), s, g, c, sn),
  );
  await exportLandmark('oldeastgate', (s, g, c, sn) =>
    buildCityGate(GATES.find((x) => x.id === 'oldeastgate'), s, g, c, sn),
  );
  await exportLandmark('quehua_paifang', (s, g, c, sn) => buildQuehuaPaifang(s, g, c, sn));
  await exportLandmark('sijia_paifang', (s, g, c, sn) => buildSijiaPaifang(s, g, c, sn));
  await exportLandmark('shuiyunju', (s, g, c, sn) => buildShuiyunju(s, g, c, sn));
  await exportLandmark('laoshe', (s, g, c, sn) => buildLaoshe(s, g, c, sn));
  await exportLandmark('qiuliu', (s, g, c, sn) => buildQiuliu(s, g, c, sn));
  await exportLandmark('quehuaju', (s, g, c, sn) => buildQuehuaju(s, g, c, sn));
  await exportLandmark('tianxin_pavilion', (s, g, c, sn) =>
    buildScenicPavilion('天心水面亭', 117, -15, 'hex_curve', s, g, c, sn),
  );
  await exportLandmark('huanbo_pavilion', (s, g, c, sn) =>
    buildScenicPavilion('湖心亭', -242, -70, 'grand_square', s, g, c, sn),
  );
  await exportLandmark('mingchang_stele', (s, g, c, sn) => buildMingchangStele(s, g, c, sn));
  await exportLandmark('xiayuan', (s, g, c, sn) => buildXiayuan(s, g, c, sn));
  await exportLandmark('kuixu', (s, g, c, sn) => buildKuixu(s, g, c, sn));
  await exportLandmark('ocean_world', (s, g, c, sn) => buildOceanWorld(s, g, c, sn));
  await exportLandmark('yuhe', (s, _g, c, sn) => buildHupanYuhe(s, c, sn).group);
  await exportLandmark('minghu_ding', (s, g, c, sn) => buildMinghuDing(s, g, c, sn));

  if (updateManifest && manifestUpdates.size > 0) {
    for (const mPath of manifestFiles) {
      const json = JSON.parse(readFileSync(mPath, 'utf8'));
      for (const entry of json.landmarks || []) {
        const patch = manifestUpdates.get(entry.id);
        if (!patch) continue;
        entry.x = patch.x;
        entry.y = patch.y;
        entry.z = patch.z;
        entry.rotationYDeg = patch.rotationYDeg;
        entry.colliders = patch.colliders;
      }
      writeFileSync(mPath, JSON.stringify(json, null, 2) + '\\n');
      console.log('updated manifest', mPath);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
`;

const runnerTs = join(workDir, 'runner.mjs');
const bundled = join(workDir, 'runner.bundle.mjs');
writeFileSync(runnerTs, runnerSource);

try {
  await esbuild.build({
    entryPoints: [runnerTs],
    outfile: bundled,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    external: ['node:*'],
    alias: {
      '@daminghu/shared': resolve(rootDir, 'packages/shared/src/index.ts'),
      'three/examples/jsm': resolve(dirname(engineRequire.resolve('three')), '../examples/jsm'),
      three: engineRequire.resolve('three'),
    },
  });
  execFileSync(process.execPath, [bundled, ...process.argv.slice(2)], { stdio: 'inherit', cwd: rootDir });
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

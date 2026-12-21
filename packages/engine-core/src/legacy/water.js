// 大明湖 5.0 高通透「吉卜力 · 体素活水」Shader 系统：
// - 全湖 2m 精度双向水岸距离场纹理（SHORE_SDF）：近岸薄荷翡翠青清澈透底（可见水底彩石、水草与 3D 锦鲤）→ 中远景宝石蔚蓝渐变
// - 岸石/岛屿拍岸纯白像素泡沫边 + 2~3 圈随波呼吸的细白同心岸波纹
// - 水中双木桩导览牌根部一圈圈纯白同心涟漪环（1:1 复刻参考海报精髓！）
// - 横向舒展波光亮带 + 浅滩阳光焦散光网（Caustics）+ 暖阳碎金闪烁
// - 小木船吃水线翻滚白浪圈 + 双画舫宽阔 V 字尾浪 + 锦鲤跃水/喂鱼实时扩散水波纹阵列
import * as THREE from 'three';
import { SHORE_MASK_INFO, SHORE_SDF_INFO, TERRAIN } from './map_data.js';

const MAX_POSTS = 16;
const MAX_RIPPLES = 8;

export function createLakeWater(scene) {
  // 距离场仅采样红色通道，直接使用原始字节作为 WebGL 2 单通道纹理。
  const { data: sdfRaw, w: sdfW, h: sdfH, minX, maxX, minZ, maxZ } = SHORE_SDF_INFO;
  const shoreTex = new THREE.DataTexture(sdfRaw, sdfW, sdfH, THREE.RedFormat);
  shoreTex.minFilter = THREE.LinearFilter;
  shoreTex.magFilter = THREE.LinearFilter;
  shoreTex.wrapS = THREE.ClampToEdgeWrapping;
  shoreTex.wrapT = THREE.ClampToEdgeWrapping;
  shoreTex.flipY = false;
  shoreTex.needsUpdate = true;
  const { data: terrainCells, w: maskW, h: maskH, minX: maskX, minZ: maskZ } = SHORE_MASK_INFO;
  const shoreMask = new THREE.DataTexture(terrainCells, maskW, maskH, THREE.RedFormat);
  shoreMask.minFilter = shoreMask.magFilter = THREE.NearestFilter;
  shoreMask.needsUpdate = true;

  const postArr = Array.from({ length: MAX_POSTS }, () => new THREE.Vector2(99999, 99999));
  const rippleArr = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(99999, 99999, 99, 0));
  // 各画舫的水面坐标与朝向向量，缺席时将坐标移出地图。
  const cruiseArr = [new THREE.Vector4(99999, 99999, 1, 0), new THREE.Vector4(99999, 99999, 1, 0)];

  const uniforms = {
    uTime: { value: 0 },
    uShallowColor: { value: new THREE.Color(0x24c6be) },
    uDeepColor: { value: new THREE.Color(0x1072a3) },
    uSkyColor: { value: new THREE.Color(0xa6dcff) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfff6dc) },
    uMoonDir: { value: new THREE.Vector3(-0.3, 0.5, 0.8).normalize() },
    uMoonColor: { value: new THREE.Color(0xdce8ff) },
    uMoonStrength: { value: 0.0 },
    uChaoranPos: { value: new THREE.Vector3(512, 25, -70) },
    uChaoranGlow: { value: 0.0 },
    uBoatPos: { value: new THREE.Vector3(99999, 0, 99999) },
    uBoatDir: { value: new THREE.Vector2(0, 1) },
    uBoatSpeed: { value: 0.0 },
    uBoatActive: { value: 0.0 },
    uSteamFactor: { value: 0.0 },
    uRainIntensity: { value: 0.0 },
    uStormFactor: { value: 0.0 },
    uShoreTex: { value: shoreTex },
    uSdfBounds: { value: new THREE.Vector4(minX, minZ, maxX - minX, maxZ - minZ) },
    uShoreMask: { value: shoreMask },
    uMaskBounds: { value: new THREE.Vector4(maskX, maskZ, maskW, maskH) },
    uPosts: { value: postArr },
    uPostCount: { value: 0 },
    uRipples: { value: rippleArr },
    uRippleCount: { value: 0 },
    uCruises: { value: cruiseArr },
    uWaterQuality: { value: 2 }, // 0=low, 1=medium, 2=high
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uStormFactor;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // 灵动双频微风起伏（雷雨大风时波幅与流速自然增强）
        float spd = 1.0 + uStormFactor * 0.85;
        float amp = 1.0 + uStormFactor * 1.45;
        float wave = (sin(wp.x * 0.21 + uTime * 1.45 * spd) * 0.052
                   + cos(wp.z * 0.18 - uTime * 1.15 * spd) * 0.042
                   + sin((wp.x + wp.z) * 0.11 + uTime * 0.9 * spd) * 0.025) * amp;
        wp.y += wave;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uMoonDir;
      uniform vec3 uMoonColor;
      uniform float uMoonStrength;
      uniform vec3 uChaoranPos;
      uniform float uChaoranGlow;
      uniform vec3 uBoatPos;
      uniform vec2 uBoatDir;
      uniform float uBoatSpeed;
      uniform float uBoatActive;
      uniform float uSteamFactor;
      uniform float uRainIntensity;
      uniform float uStormFactor;
      uniform sampler2D uShoreTex;
      uniform vec4 uSdfBounds;
      uniform sampler2D uShoreMask;
      uniform vec4 uMaskBounds;
      uniform vec2 uPosts[${MAX_POSTS}];
      uniform int uPostCount;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      uniform int uRippleCount;
      uniform vec4 uCruises[2];
      uniform int uWaterQuality;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = mod(p, 256.0);
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec2 xz = vWorldPos.xz;

        // 岸线按 1m 地形表裁切；2m 距离场只负责泡沫与水色过渡。
        vec2 maskUV = (xz - uMaskBounds.xy) / uMaskBounds.zw;
        if (any(lessThan(maskUV, vec2(0.0))) || any(greaterThanEqual(maskUV, vec2(1.0)))) discard;
        if (texture2D(uShoreMask, maskUV).r > 0.5 / 255.0) discard;
        vec2 sdfUv = (xz - uSdfBounds.xy) / uSdfBounds.zw;
        float sdfRaw = texture2D(uShoreTex, clamp(sdfUv, 0.0, 1.0)).r;
        float waterDist = (sdfRaw - 0.50196) * 63.75;

        vec3 toCam = cameraPosition - vWorldPos;
        float camDist = length(toCam);
        vec3 viewDir = toCam / max(0.001, camDist);

        // 2. 高通透三阶水色渐变：近岸薄荷翡翠青 → 中景清亮宝石蓝 → 湖心深蔚蓝（饱满通透不发灰！）
        float shallowMask = 1.0 - smoothstep(0.5, 15.0, waterDist);
        float midMask = 1.0 - smoothstep(6.0, 30.0, waterDist);
        vec3 mintShallow = uShallowColor * vec3(1.02, 1.12, 1.06);
        vec3 midAzure = mix(uDeepColor, uShallowColor, 0.48) + vec3(0.0, 0.05, 0.09);
        vec3 baseCol = mix(uDeepColor, mix(midAzure, mintShallow, shallowMask), 0.38 + 0.62 * midMask);

        // 3. 吉卜力 / 参考海报同款「横向舒展波光拉丝亮带」（中低画质下 120m 外远水跳过次级噪波，近景 100% 保留！）
        vec2 stretchUv = vec2(xz.x * 0.13 + uTime * 0.24, xz.y * 0.52 - uTime * 0.36);
        float w1 = vnoise(stretchUv);
        float w2 = (uWaterQuality >= 2 || camDist < 120.0)
          ? vnoise(vec2(xz.x * 0.24 - uTime * 0.19, xz.y * 0.82 + uTime * 0.30))
          : w1;
        float waveBand = w1 * 0.62 + w2 * 0.38;
        float ribbon = smoothstep(0.58, 0.74, waveBand);
        float thinStreak = smoothstep(0.77, 0.86, waveBand);
        float skyLum = dot(uSkyColor, vec3(0.299, 0.587, 0.114));
        float dayWater = smoothstep(0.08, 0.45, skyLum);
        vec3 ribbonCol = mix(
          mix(mintShallow, uSkyColor * 1.45 + vec3(0.10, 0.16, 0.26), 0.60),
          mix(mintShallow, vec3(0.86, 0.99, 1.0), 0.55),
          dayWater
        );
        vec3 streakCol = mix(uSkyColor * 1.60 + vec3(0.16, 0.24, 0.36), vec3(0.94, 1.0, 1.0), dayWater);
        baseCol = mix(baseCol, ribbonCol, ribbon * mix(0.26, 0.34, dayWater));
        baseCol = mix(baseCol, streakCol, thinStreak * mix(0.20, 0.32, dayWater));

        // 4. 近岸浅水阳光焦散光网（Caustics：近景清澈浅滩水底游走的晶莹光斑！低画质跳过省算力）
        float causticRange = (uWaterQuality >= 2) ? 130.0 : 75.0;
        if (uWaterQuality >= 1 && camDist < causticRange && waterDist > 0.0 && waterDist < 16.0) {
          vec2 cUv1 = floor(xz * 2.0) * 0.35 + vec2(uTime * 0.45, -uTime * 0.32);
          vec2 cUv2 = floor(xz * 2.0) * 0.38 + vec2(-uTime * 0.36, uTime * 0.41);
          float cNet = abs(sin(cUv1.x + sin(cUv1.y * 1.3)) + cos(cUv2.y + cos(cUv2.x * 1.2)));
          float caustic = smoothstep(1.38, 1.88, cNet) * (1.0 - smoothstep(3.0, 16.0, waterDist)) * (1.0 - smoothstep(causticRange * 0.72, causticRange, camDist));
          baseCol += uSunColor * caustic * 0.26;
        }

        // 4.5 明湖八景「佛山倒影」：北岸南望主湖面时浮现远山千佛山青黛水波倒影！
        if (waterDist > 8.0 && viewDir.z < -0.18) {
          float lookSouth = smoothstep(-0.18, -0.58, viewDir.z);
          float lakeZone = smoothstep(-680.0, -560.0, xz.x) * (1.0 - smoothstep(80.0, 220.0, xz.x))
                         * smoothstep(-255.0, -200.0, xz.y) * (1.0 - smoothstep(55.0, 140.0, xz.y));
          float ridgeWave = 0.55
            + 0.28 * sin((xz.x + 280.0) * 0.0085 + (w1 - 0.5) * 0.35)
            + 0.17 * cos((xz.x - 110.0) * 0.017 + sin(uTime * 0.8) * 0.08);
          float southNorm = clamp((xz.y + 230.0) / 290.0, 0.0, 1.0);
          float mtnMask = smoothstep(ridgeWave - 0.18, ridgeWave + 0.06, southNorm) * (1.0 - smoothstep(0.88, 1.0, southNorm));
          vec3 foshanTint = mix(vec3(0.08, 0.25, 0.34), vec3(0.14, 0.36, 0.42), w2);
          baseCol = mix(baseCol, foshanTint, mtnMask * lookSouth * lakeZone * 0.38);
        }

        // 5. 适度菲涅尔反射（抑制低视角泛白发灰，保留饱满翡翠青与宝石蓝本色！）
        vec3 normal = normalize(vec3(
          (w1 - 0.5) * 0.18 + sin(xz.x * 0.42 + uTime * 1.7) * 0.05,
          1.0,
          (w2 - 0.5) * 0.22 + cos(xz.y * 0.42 - uTime * 1.4) * 0.05
        ));
        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 4.5);
        // 抑制冬雪灰白雾天对水面菲涅尔的发白漂洗，保持大明湖四季恒一的清澈泉水翡翠青与宝石蓝本色
        vec3 skyTint = mix(uSkyColor, mix(uDeepColor, vec3(0.16, 0.66, 0.88), 0.55), 0.56);
        vec3 col = mix(baseCol, skyTint, clamp(fresnel * 0.22, 0.0, 0.24));

        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(normal, halfVec), 0.0), 52.0);
        float glintSeed = 0.0;
        float sparkle = 0.0;
        if (uWaterQuality >= 2 || camDist < 130.0) {
          vec2 glintCell = floor(xz * 1.15);
          glintSeed = hash21(glintCell + floor(uTime * 3.0) * 0.13);
          sparkle = step(0.962, glintSeed) * smoothstep(0.48, 0.80, waveBand);
        }
        col += uSunColor * (spec * mix(0.36, 0.65, dayWater) + sparkle * mix(0.16, 0.45, dayWater));

        // 5.5 夜间明月银辉水路（随真实月相圆缺与仰角动态强弱）
        if (uMoonStrength > 0.01 && uMoonDir.y > 0.02) {
          vec3 moonHalf = normalize(uMoonDir + viewDir);
          float moonSpec = pow(max(dot(normal, moonHalf), 0.0), 42.0);
          float moonRibbon = pow(max(dot(normal, moonHalf), 0.0), 10.0) * (0.45 + 0.55 * waveBand);
          float moonSpark = step(0.955, glintSeed) * smoothstep(0.42, 0.78, waveBand);
          col += uMoonColor * (moonSpec * 0.95 + moonRibbon * 0.28 + moonSpark * 0.32) * uMoonStrength;
        }

        float foamMask = 0.0;

        // 6. 岸石/湖心岛拍岸纯白水沫边 + 2~3 圈呼吸扩散的细白岸波纹（远近清晰可见！）
        if (waterDist >= -0.35 && waterDist < 4.5) {
          float shoreNoise = (w1 - 0.5) * 0.5 + sin(xz.x * 0.65 + xz.y * 0.55 + uTime * 2.2) * 0.22;
          float dAdj = waterDist + shoreNoise;
          float edgeFoam = 1.0 - smoothstep(0.05, 1.35, max(0.0, dAdj));
          float shoreRing = smoothstep(0.70, 0.93, sin(waterDist * 3.6 - uTime * 2.5 + w1 * 1.6))
                          * smoothstep(0.3, 1.0, waterDist) * (1.0 - smoothstep(2.2, 4.4, waterDist));
          foamMask = max(foamMask, edgeFoam * 0.92 + shoreRing * 0.58);
        }

        // 7. 水中双木桩导览牌根部涟漪环（仅近中景逐像素计算，低画质跳过节省片元循环）
        float postRange = (uWaterQuality >= 2) ? 135.0 : 95.0;
        if (uWaterQuality >= 1 && uPostCount > 0 && camDist < postRange) {
          for (int i = 0; i < ${MAX_POSTS}; i++) {
            if (i >= uPostCount) break;
            vec2 postOffset = xz - uPosts[i];
            float pdSq = dot(postOffset, postOffset);
            if (pdSq < 2.35 * 2.35) {
              float pd = sqrt(pdSq);
              float postCollar = 1.0 - smoothstep(0.20, 0.46, pd);
              float postRings = smoothstep(0.72, 0.95, sin(pd * 8.2 - uTime * 3.1))
                              * smoothstep(0.24, 0.45, pd) * (1.0 - pd / 2.35);
              foamMask = max(foamMask, postCollar * 0.92 + postRings * 0.78);
            }
          }
        }

        // 8. 团团小木船 / 畅游：船身吃水线翻滚纯白像素浪花 + 船尾 V 字劈波尾迹！
        if (uBoatActive > 0.5 && camDist < 150.0) {
          vec2 rel = xz - uBoatPos.xz;
          if (dot(rel, rel) < 14.0 * 14.0) {
            float along = dot(rel, uBoatDir);
            float perp = abs(dot(rel, vec2(-uBoatDir.y, uBoatDir.x)));
            // 椭圆船体吃水线白沫圈（静止泛舟也有灵动水线，划动时翻起白浪！）
            float hullEll = length(vec2(perp / 1.25, along / 2.15));
            float hullFoam = smoothstep(0.68, 0.96, hullEll) * (1.0 - smoothstep(0.98, 1.38 + uBoatSpeed * 0.25, hullEll));
            float churn = 0.72 + 0.28 * step(0.42, hash21(floor(xz * 4.0) + floor(uTime * 8.0)));
            foamMask = max(foamMask, hullFoam * churn * (0.65 + 0.35 * min(1.0, uBoatSpeed)));

            // 船尾扩散 V 字浪迹与同心划桨波纹
            if (along < 0.8 && uBoatSpeed > 0.05) {
              float trailLen = -along;
              float vHalfW = 0.85 + trailLen * 0.34;
              float vEdge = 1.0 - smoothstep(vHalfW * 0.55, vHalfW, perp);
              float vWave = smoothstep(0.55, 0.92, sin(perp * 3.4 - trailLen * 1.3 + uTime * 6.5));
              float trailFade = (1.0 - smoothstep(1.0, 13.5, trailLen)) * min(1.0, uBoatSpeed);
              foamMask = max(foamMask, vEdge * vWave * trailFade * 0.65);
            }
          }
        }

        // 9. 双画舫（主湖明湖画舫 + 小东湖鹊华画舫）巡航船身水线与宽阔船尾白浪！
        float cruiseWakeRange = (uWaterQuality >= 2) ? 220.0 : 145.0;
        if (camDist < cruiseWakeRange) {
          for (int ci = 0; ci < 2; ci++) {
            vec4 cr = uCruises[ci];
            vec2 crel = xz - cr.xy;
            if (dot(crel, crel) < 28.0 * 28.0) {
              float cruiseScale = ci == 0 ? 1.0 : 0.8;
              vec2 cDir = cr.zw;
              float cAlong = dot(crel, cDir);
              float cPerp = abs(dot(crel, vec2(-cDir.y, cDir.x)));
              float cHull = length(vec2(cAlong / (10.5 * cruiseScale), cPerp / (4.0 * cruiseScale)));
              float cCollar = smoothstep(0.82, 0.98, cHull) * (1.0 - smoothstep(1.0, 1.24, cHull));
              foamMask = max(foamMask, cCollar * 0.75);
              if (cAlong < -4.0 * cruiseScale) {
                float tl = -cAlong - 4.0 * cruiseScale;
                float vw = 3.2 * cruiseScale + tl * 0.36;
                float inWake = (1.0 - smoothstep(vw * 0.45, vw, cPerp)) * (1.0 - smoothstep(2.0, 22.0, tl));
                float wakeRip = 0.55 + 0.45 * sin(cPerp * 1.8 - tl * 0.9 + uTime * 5.0);
                foamMask = max(foamMask, inWake * wakeRip * 0.52);
              }
            }
          }
        }

        // 10. 实时生态水波纹事件阵列（无涟漪时 uRippleCount==0 零循环开销！）
        if (uRippleCount > 0 && camDist < 130.0) {
          for (int ri = 0; ri < ${MAX_RIPPLES}; ri++) {
            if (ri >= uRippleCount) break;
            vec4 rp = uRipples[ri];
            if (rp.w <= 0.01) continue;
            vec2 rippleOffset = xz - rp.xy;
            float rdSq = dot(rippleOffset, rippleOffset);
            float maxR = 1.2 + rp.z * 3.8;
            float outerR = maxR + 1.2;
            if (rdSq < outerR * outerR) {
              float rd = sqrt(rdSq);
              float ring = 1.0 - smoothstep(0.0, 0.55, abs(rd - maxR));
              float ring2 = (rp.z > 0.35) ? (1.0 - smoothstep(0.0, 0.45, abs(rd - maxR * 0.62))) * 0.65 : 0.0;
              foamMask = max(foamMask, (ring + ring2) * rp.w * 0.82);
            }
          }
        }

        // 10.5 雨天湖面高频细密雨点涟漪（两层错位单元扩散环，晴雪天零开销跳过）
        if (uRainIntensity > 0.02 && camDist < 120.0) {
          float distFade = 1.0 - smoothstep(65.0, 120.0, camDist);
          float rainRip = 0.0;
          for (int k = 0; k < 2; k++) {
            float scale = k == 0 ? 0.55 : 0.88;
            vec2 p = xz * scale + vec2(float(k) * 19.3, float(k) * 7.7);
            vec2 cell = floor(p);
            vec2 local = fract(p) - 0.5;
            float seed = hash21(cell);
            float cycle = fract(uTime * (1.15 + seed * 0.65) + seed * 13.7);
            vec2 center = vec2(hash21(cell + 3.1) - 0.5, hash21(cell + 9.7) - 0.5) * 0.42;
            float d = length(local - center);
            float radius = cycle * 0.44;
            float ring = (1.0 - smoothstep(0.0, 0.055, abs(d - radius))) * (1.0 - cycle);
            rainRip = max(rainRip, ring);
          }
          foamMask = max(foamMask, rainRip * uRainIntensity * distFade * (0.58 + uStormFactor * 0.28));
        }

        // 混合晶莹纯白水沫
        col = mix(col, vec3(0.95, 0.99, 1.0), clamp(foamMask, 0.0, 0.95));

        // 11. 超然楼亮灯时的湖面流金倒影
        if (uChaoranGlow > 0.01) {
          vec2 d = xz - uChaoranPos.xz;
          float dist = length(d);
          float inFront = smoothstep(20.0, -180.0, d.x);
          float band = exp(-abs(d.y) * 0.032) * exp(-dist * 0.0055);
          float shimmer = 0.65 + 0.35 * sin(xz.y * 0.9 + uTime * 4.5 + sin(xz.x * 0.2));
          col += vec3(1.0, 0.72, 0.24) * band * (0.45 + 0.55 * inFront) * shimmer * uChaoranGlow * 1.35;
        }

        // 12. 济南大明湖恒温泉水冬季不结冰：保持清澈活水本色，仅贴近水面留极淡暖雾气息（主视觉“热气”由 3D 升腾水汽柱呈现）
        if (uSteamFactor > 0.01) {
          float s1 = vnoise(vec2(xz.x * 0.055 + uTime * 0.18, xz.y * 0.055 - uTime * 0.12));
          float s2 = vnoise(vec2(xz.x * 0.11 - uTime * 0.14, xz.y * 0.095 + uTime * 0.10));
          float wisp = smoothstep(0.48, 0.84, s1 * 0.65 + s2 * 0.35);
          float openWater = smoothstep(0.6, 5.0, waterDist);
          vec3 steamCol = mix(vec3(0.88, 0.95, 1.0), uSkyColor * 0.7 + vec3(0.26), 0.38);
          col = mix(col, steamCol, wisp * openWater * uSteamFactor * 0.075);
        }

        // 13. 远景大气融合雾（推远雾起点，确保主湖中景碧蓝通透不泛白）
        float fogFactor = smoothstep(235.0, 500.0, camDist);
        col = mix(col, uSkyColor, fogFactor * 0.82);

        // 近岸翡翠浅滩更清透（alpha 0.64 -> 深水 0.89，白沫处实心清晰），水下锦鲤与彩石一览无余！
        float baseAlpha = mix(0.64, 0.89, smoothstep(0.4, 9.5, max(0.0, waterDist)));
        float finalAlpha = clamp(max(baseAlpha, foamMask * 0.94), 0.0, 0.96);
        gl_FragColor = vec4(col, finalAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  // 动态适配当前水域掩码范围（支持护城河扩图与后续全域扩展），Uint32 索引避免大范围溢出
  const planeW = maskW + 32;
  const planeH = maskH + 32;
  const segX = Math.max(64, Math.ceil(planeW / 16));
  const segZ = Math.max(48, Math.ceil(planeH / 16));
  const geo = new THREE.PlaneGeometry(planeW, planeH, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  // 仅保留覆盖实际水格的平面网格，窄水道同样有水面可渲染。
  const posAttr = geo.attributes.position;
  const srcIdx = geo.index.array;
  const keptIdx = [];
  const ox = maskX + maskW * 0.5;
  const oz = maskZ + maskH * 0.5;
  for (let i = 0; i < srcIdx.length; i += 6) {
    const a = srcIdx[i], c = srcIdx[i + 4];
    const ax = posAttr.getX(a) + ox - maskX, az = posAttr.getZ(a) + oz - maskZ;
    const cx = posAttr.getX(c) + ox - maskX, cz = posAttr.getZ(c) + oz - maskZ;
    const x0 = Math.max(0, Math.floor(Math.min(ax, cx)));
    const x1 = Math.min(maskW, Math.ceil(Math.max(ax, cx)));
    const z0 = Math.max(0, Math.floor(Math.min(az, cz)));
    const z1 = Math.min(maskH, Math.ceil(Math.max(az, cz)));
    cells: for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        if (terrainCells[z * maskW + x] === TERRAIN.WATER) {
          for (let j = i; j < i + 6; j++) keptIdx.push(srcIdx[j]);
          break cells;
        }
      }
    }
  }
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(keptIdx), 1));
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(ox, 0.05, oz);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.renderOrder = 2;
  scene.add(mesh);

  let allPosts = [];
  let lastPostFilterX = 1e9;
  let lastPostFilterZ = 1e9;

  return {
    mesh,
    uniforms,
    setQuality(level) {
      uniforms.uWaterQuality.value = level === 'low' ? 0 : (level === 'medium' ? 1 : 2);
    },
    setWaterPosts(posts) {
      allPosts = Array.isArray(posts) ? posts.slice() : [];
      lastPostFilterX = 1e9;
      lastPostFilterZ = 1e9;
      const n = Math.min(MAX_POSTS, allPosts.length);
      uniforms.uPostCount.value = n;
      for (let i = 0; i < n; i++) {
        uniforms.uPosts.value[i].copy(allPosts[i]);
      }
    },
    update(t, player, cruises = [], rippleEvents = []) {
      uniforms.uTime.value = t;
      // 仅将距玩家 150m 内的水中木桩传入 Shader（典型 0~3 个而非全量 16 个），显著减轻近景水面片元循环开销！
      if (player?.pos && allPosts.length > 0) {
        const dxp = player.pos.x - lastPostFilterX;
        const dzp = player.pos.z - lastPostFilterZ;
        if (dxp * dxp + dzp * dzp > 16) {
          lastPostFilterX = player.pos.x;
          lastPostFilterZ = player.pos.z;
          let count = 0;
          const maxD2 = 155 * 155;
          for (let i = 0; i < allPosts.length && count < MAX_POSTS; i++) {
            const p = allPosts[i];
            const ddx = p.x - player.pos.x;
            const ddz = p.y - player.pos.z;
            if (ddx * ddx + ddz * ddz <= maxD2) {
              uniforms.uPosts.value[count++].copy(p);
            }
          }
          uniforms.uPostCount.value = count;
        }
      }
      if (player && (player.inBoat || player.swimming)) {
        uniforms.uBoatActive.value = 1.0;
        uniforms.uBoatPos.value.copy(player.pos);
        uniforms.uBoatDir.value.set(Math.sin(player.yaw), Math.cos(player.yaw));
        uniforms.uBoatSpeed.value = player.speed / 10;
      } else {
        uniforms.uBoatActive.value = 0.0;
        uniforms.uBoatSpeed.value = 0.0;
      }

      for (let ci = 0; ci < 2; ci++) {
        const c = cruises[ci];
        if (c) {
          cruiseArr[ci].set(c.x, c.z, Math.cos(-c.yaw), Math.sin(-c.yaw));
        } else {
          cruiseArr[ci].set(99999, 99999, 1, 0);
        }
      }

      const activeRipples = Math.min(MAX_RIPPLES, rippleEvents.length);
      uniforms.uRippleCount.value = activeRipples;
      for (let ri = 0; ri < activeRipples; ri++) {
        const ev = rippleEvents[ri];
        const prog = ev.age / ev.life;
        const fade = (1.0 - prog) * (ev.strength || 1.0);
        uniforms.uRipples.value[ri].set(ev.x, ev.z, prog, Math.max(0, fade));
      }
    },
  };
}

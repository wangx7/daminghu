// 导演运镜巡游 & 浏览器一键录屏模块（自动运镜游览大明湖六大经典机位 + 实时追画舫 + WebM 视频导出）
import * as THREE from 'three';

export const TOUR_SHOTS = [
  {
    title: '第一幕 · 大明湖南门牌坊',
    subtitle: '步入泉城明珠，匾额古韵迎宾',
    from: [-217, 15, 316],
    to: [-217, 9, 294],
    lookFrom: [-217, 7, 278],
    lookTo: [-217, 7, 278],
    duration: 7.0,
    timeMode: 'morning',
    chaoranLit: false,
  },
  {
    title: '第二幕 · 历下亭湖心古岛',
    subtitle: '海右此亭古，济南名士多',
    from: [56, 21, 60],
    to: [-44, 15, 48],
    lookFrom: [-3.4, 8.5, 1.4],
    lookTo: [-3.4, 8.5, 1.4],
    duration: 7.0,
    timeMode: 'noon',
    chaoranLit: false,
  },
  {
    title: '第三幕 · 遐园湖心江南水韵',
    subtitle: '济南第一庭院，粉墙黛瓦映环波',
    from: [-406, 24, 232],
    to: [-296, 18, 12],
    lookFrom: [-352, 8, 182],
    lookTo: [-241.5, 9, -69.5],
    duration: 8.0,
    timeMode: 'morning',
    chaoranLit: false,
  },
  {
    title: '第四幕 · 明湖画舫碧波泛舟',
    subtitle: '四面荷花三面柳，一城山色半城湖',
    track: 'cruise',
    from: [-135, 18, 128],
    to: [-235, 15, 112],
    lookFrom: [-185, 5, 118],
    lookTo: [-218, 5, 145],
    duration: 7.0,
    timeMode: 'morning',
    chaoranLit: false,
  },
  {
    title: '第五幕 · 超然楼华灯初上',
    subtitle: '江北第一楼，东阙流金溢彩',
    from: [594, 17, -106],
    to: [606, 29, -128],
    lookFrom: [513, 27, -69.5],
    lookTo: [513, 28, -69.5],
    duration: 8.5,
    timeMode: 'evening',
    chaoranLit: true,
  },
  {
    title: '第六幕 · 铁公祠与摩天轮晚照',
    subtitle: '夕阳熔金映明湖，古今交融泉城夜',
    from: [-492, 19, -215],
    to: [-665, 32, -158],
    lookFrom: [-532, 9, -290],
    lookTo: [-758, 23, -243],
    duration: 8.0,
    timeMode: 'sunset',
    chaoranLit: true,
  },
];

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class DirectorMode {
  constructor({ camera, world, sky, getCruise, onStateChange, onCaptionChange }) {
    this.camera = camera;
    this.world = world;
    this.sky = sky;
    this.getCruise = getCruise || null;
    this.onStateChange = onStateChange;
    this.onCaptionChange = onCaptionChange;

    this.active = false;
    this.shotIdx = 0;
    this.shotTime = 0;
    this._appliedShot = -1;
    this._savedSkyState = null;
    this._cruiseYaw = null;
    this._cruiseSide = 1;

    this.recording = false;
    this.recorder = null;
    this.chunks = [];

    this._vPos = new THREE.Vector3();
    this._vLook = new THREE.Vector3();
  }

  getFocusPosition() {
    if (!this.active) return null;
    if (this._appliedShot === this.shotIdx) {
      return { x: this._vLook.x, z: this._vLook.z };
    }
    const shot = TOUR_SHOTS[this.shotIdx] || TOUR_SHOTS[0];
    if (shot.track === 'cruise') {
      const boat = this.getCruise?.();
      if (boat && Number.isFinite(boat.x) && Number.isFinite(boat.z)) {
        return { x: boat.x, z: boat.z };
      }
    }
    return { x: shot.lookFrom[0], z: shot.lookFrom[2] };
  }

  toggleTour() {
    if (this.active) this.stopTour();
    else this.startTour();
    return this.active;
  }

  startTour() {
    if (!this.active && this.sky) {
      this._savedSkyState = {
        mode: this.sky.mode || 'morning',
        liveAstronomy: Boolean(this.sky.liveAstronomy),
        season: this.sky.season,
        chaoranLit: Boolean(this.sky.chaoranLit),
      };
    }
    this.active = true;
    this.shotIdx = 0;
    this.shotTime = 0;
    this._appliedShot = -1;
    this._cruiseYaw = null;
    this.onStateChange?.(true);
  }

  jumpToShot(shotIdx, shotTime = 0) {
    const count = TOUR_SHOTS.length;
    const clampedIdx = ((Math.floor(shotIdx) % count) + count) % count;
    this.shotIdx = clampedIdx;
    this.shotTime = Math.max(0, Math.min(shotTime, TOUR_SHOTS[clampedIdx].duration));
    this._appliedShot = -1;
    this._cruiseYaw = null;
    if (this.active) {
      this.update(0);
    }
  }

  stopTour() {
    if (!this.active) return;
    this.active = false;
    if (this.recording) this.stopRecording();
    const saved = this._savedSkyState;
    this._savedSkyState = null;
    if (saved && this.sky) {
      if (saved.liveAstronomy) {
        this.sky.liveAstronomy = true;
      }
      this.sky.setMode?.(saved.mode, {
        preserveLive: saved.liveAstronomy,
        season: saved.season,
        ...(saved.liveAstronomy ? { date: new Date() } : {}),
      });
      this.sky.setChaoranLit?.(saved.chaoranLit);
      this.sky.invalidateShadow?.();
    }
    this.onStateChange?.(false);
  }

  toggleRecording(canvas) {
    if (this.recording) {
      this.stopRecording();
      return false;
    }
    return this.startRecording(canvas);
  }

  startRecording(canvas) {
    if (!canvas || typeof MediaRecorder === 'undefined') {
      this.onCaptionChange?.('录屏提示', '当前浏览器不支持内置录屏');
      return false;
    }
    try {
      const stream = canvas.captureStream(30);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      this.chunks = [];
      this.recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
      this.recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.chunks.push(e.data);
      };
      this.recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mime });
        const url = URL.createObjectURL(blob);
        if (typeof document !== 'undefined') {
          const a = document.createElement('a');
          const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
          a.href = url;
          a.download = `大明湖巡游_${ts}.webm`;
          a.click();
        }
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      };
      this.recorder.start();
      this.recording = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  stopRecording() {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
    this.recording = false;
  }

  update(dt) {
    if (!this.active) return false;
    const shot = TOUR_SHOTS[this.shotIdx];
    const boat = shot.track === 'cruise' ? this.getCruise?.() : null;
    const hasBoat = Boolean(
      boat && Number.isFinite(boat.x) && Number.isFinite(boat.z) && Number.isFinite(boat.yaw),
    );

    if (this._appliedShot !== this.shotIdx) {
      this._appliedShot = this.shotIdx;
      this.sky.setMode(shot.timeMode);
      this.sky.setChaoranLit(shot.chaoranLit);
      if (hasBoat) {
        this._cruiseYaw = boat.yaw;
        const rx = Math.sin(boat.yaw);
        const rz = Math.cos(boat.yaw);
        // 优先在朝向湖心一侧环绕跟拍，避免贴岸树影或建筑遮挡画舫
        this._cruiseSide = rx * -boat.x + rz * -boat.z >= 0 ? 1 : -1;
        this.world.primeAround(boat.x, boat.z, 1);
      } else {
        this._cruiseYaw = null;
        // 远处已有完整地形底图，按帧预算补齐细节，避免切镜时一次性生成数十块。
        this.world.primeAround(shot.from[0], shot.from[2], 1);
      }
      this.onCaptionChange?.(shot.title, shot.subtitle);
    }

    this.shotTime += dt;
    const u = Math.min(1, this.shotTime / shot.duration);
    const e = easeInOut(u);

    if (hasBoat) {
      if (this._cruiseYaw === null) {
        this._cruiseYaw = boat.yaw;
      } else if (dt > 0) {
        const smooth = 1 - Math.exp(-Math.min(dt, 0.2) * 2.5);
        this._cruiseYaw = lerpAngle(this._cruiseYaw, boat.yaw, smooth);
      }
      const fx = Math.cos(this._cruiseYaw);
      const fz = -Math.sin(this._cruiseYaw);
      const rx = Math.sin(this._cruiseYaw);
      const rz = Math.cos(this._cruiseYaw);
      const fwdDist = THREE.MathUtils.lerp(26, -14, e);
      const sideDist = THREE.MathUtils.lerp(23, 29, e) * this._cruiseSide;
      const camY = THREE.MathUtils.lerp(14.0, 11.5, e);

      this._vPos.set(
        boat.x + fx * fwdDist + rx * sideDist,
        camY,
        boat.z + fz * fwdDist + rz * sideDist,
      );
      this._vLook.set(boat.x + fx * 2.5, 4.2, boat.z + fz * 2.5);
    } else {
      this._vPos.set(
        THREE.MathUtils.lerp(shot.from[0], shot.to[0], e),
        THREE.MathUtils.lerp(shot.from[1], shot.to[1], e),
        THREE.MathUtils.lerp(shot.from[2], shot.to[2], e),
      );
      this._vLook.set(
        THREE.MathUtils.lerp(shot.lookFrom[0], shot.lookTo[0], e),
        THREE.MathUtils.lerp(shot.lookFrom[1], shot.lookTo[1], e),
        THREE.MathUtils.lerp(shot.lookFrom[2], shot.lookTo[2], e),
      );
    }

    this.camera.position.copy(this._vPos);
    this.camera.lookAt(this._vLook);
    this.world.update(this._vPos.x, this._vPos.z, 3);

    if (this.shotTime >= shot.duration) {
      this.shotTime = 0;
      this.shotIdx = (this.shotIdx + 1) % TOUR_SHOTS.length;
    }
    return true;
  }
}

import type * as THREE from 'three';
import type { HuxinMagicArena } from './boardgames/huxinMagicArena';
import type { PlatformAdapter } from './platformAdapter';

export interface GameInputControllerOptions {
  canvas: HTMLCanvasElement;
  platform: PlatformAdapter;
  camera: THREE.Camera;
  huxinArena: HuxinMagicArena;
  isInputBlocked: () => boolean;
  isTabletopBlocked?: () => boolean;
  isArmed: () => boolean;
  hasFireworkTool: () => boolean;
  onUnlockAudio: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
  onKeyUp: (e: KeyboardEvent) => void;
  onRotateCamera: (dx: number, dy: number) => void;
  onManualLook: () => void;
  onZoomCamera: (delta: number) => void;
  onFireWeapon: () => void;
  onFireHandheldFirework: () => void;
  onClearVirtualInputs: () => void;
  onResize: () => void;
}

/**
 * 统一管理游戏画布与窗口级键鼠/触控/棋牌手势输入监听，并在 dispose 时完整解绑。
 */
export class GameInputController {
  private readonly opts: GameInputControllerOptions;
  private lookPointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist: number | null = null;
  private tablePointer: {
    id: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    dragged: boolean;
    mode: 'orbit' | 'card-drag';
  } | null = null;
  private lastHoverProbeAt = 0;
  private tableTouchPoints = new Map<number, { x: number; y: number }>();
  private tablePinchDist: number | null = null;
  private mouseAutoFire = false;
  private lastPointerType: string;
  private windowDisposers: Array<() => void> = [];

  private readonly handleMouseDown = (e: MouseEvent) => {
    if (this.opts.isInputBlocked() || e.button !== 0 || this.opts.huxinArena.stage !== 'idle') return;
    if (this.opts.hasFireworkTool()) {
      this.mouseAutoFire = true;
      this.opts.onFireHandheldFirework();
      return;
    }
    if (!this.opts.isArmed()) return;
    this.mouseAutoFire = true;
    this.opts.onFireWeapon();
    const { canvas, platform } = this.opts;
    if (!platform.isPointerLocked?.(canvas)) {
      platform.requestPointerLock?.(canvas);
    }
  };

  private readonly handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseAutoFire = false;
  };

  private readonly handleContextMenu = (e: MouseEvent) => {
    if (this.opts.isArmed() || this.opts.huxinArena.stage !== 'idle') {
      e.preventDefault();
    }
  };

  private readonly handlePointerDown = (e: PointerEvent) => {
    const { canvas, camera, huxinArena } = this.opts;
    // 湖心亭真 3D 桌面棋牌交互：轻点直选 3D 魔方晶面/棋子/牌面，立牌架横划多选，双指捏合缩放，空白或右键拖拽 360° 环视湖景与桌面！
    if (huxinArena.stage !== 'idle') {
      if (this.opts.isTabletopBlocked?.()) return;
      if (e.pointerType !== 'touch' && e.button !== 0 && e.button !== 2) return;
      try {
        canvas.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore unsupported pointer capture
      }
      if (e.pointerType === 'touch') {
        e.preventDefault();
        this.tableTouchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.tableTouchPoints.size >= 2) {
          const pts = Array.from(this.tableTouchPoints.values());
          this.tablePinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this.tablePointer?.mode === 'card-drag') {
            huxinArena.cancelPointerCardDrag();
          }
          this.tablePointer = null;
          return;
        }
      }
      this.opts.onUnlockAudio();
      let mode: 'orbit' | 'card-drag' = 'orbit';
      if (e.pointerType === 'touch' || e.button === 0) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          mode = huxinArena.beginPointerInteraction(ndcX, ndcY, camera);
        }
      }
      this.tablePointer = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        dragged: false,
        mode,
      };
      return;
    }

    if (this.opts.isInputBlocked()) return;
    if (e.pointerType === 'touch') e.preventDefault();
    this.lastPointerType = e.pointerType || 'mouse';
    if (e.pointerType !== 'touch') {
      if (this.opts.isArmed()) {
        if (e.button === 0 || e.button === 2) {
          this.lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          try { canvas.setPointerCapture?.(e.pointerId); } catch {}
        }
        return;
      }
      if (e.button !== 0) return;
    }
    this.lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture?.(e.pointerId); } catch {}
    if (this.lookPointers.size === 2) {
      const pts = Array.from(this.lookPointers.values());
      this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };

  private readonly handlePointerMove = (e: PointerEvent) => {
    const { canvas, camera, huxinArena, platform } = this.opts;
    // 鼠标按键已抬起但漏收 pointerup 时的幽灵指针自愈清理
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      if (this.lookPointers.has(e.pointerId)) {
        this.lookPointers.delete(e.pointerId);
        if (this.lookPointers.size < 2) this.lastPinchDist = null;
      }
      if (this.tablePointer && this.tablePointer.id === e.pointerId) {
        if (this.tablePointer.mode === 'card-drag') huxinArena.cancelPointerCardDrag();
        this.tablePointer = null;
      }
    }
    if (this.tableTouchPoints.has(e.pointerId)) {
      this.tableTouchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.tableTouchPoints.size === 2) {
        const pts = Array.from(this.tableTouchPoints.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.tablePinchDist !== null) {
          huxinArena.zoomTabletopCamera(-(dist - this.tablePinchDist) * 0.0025);
        }
        this.tablePinchDist = dist;
        return;
      }
    }
    if (this.tablePointer && this.tablePointer.id === e.pointerId) {
      const dx = e.clientX - this.tablePointer.lastX;
      const dy = e.clientY - this.tablePointer.lastY;
      this.tablePointer.lastX = e.clientX;
      this.tablePointer.lastY = e.clientY;
      if (
        !this.tablePointer.dragged &&
        Math.hypot(e.clientX - this.tablePointer.startX, e.clientY - this.tablePointer.startY) > 5
      ) {
        this.tablePointer.dragged = true;
      }
      if (this.tablePointer.mode === 'card-drag') {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          huxinArena.updatePointerCardDrag(ndcX, ndcY, camera);
        }
      } else if (this.tablePointer.dragged) {
        huxinArena.orbitCamera(dx, dy);
      }
      return;
    }
    // 桌面模式鼠标悬停检测：悬停可交互 3D 棋子/手牌/晶石时自动切换手型光标（上层弹窗盖住时暂停检测）
    if (e.pointerType !== 'touch' && huxinArena.stage !== 'idle') {
      if (this.opts.isTabletopBlocked?.()) return;
      const now = platform.now();
      if (now - this.lastHoverProbeAt >= 55) {
        this.lastHoverProbeAt = now;
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          const hit = huxinArena.checkPointerHover(ndcX, ndcY, camera);
          canvas.style.cursor = hit ? 'pointer' : 'grab';
        }
      }
      return;
    }
    if (this.opts.isInputBlocked()) return;
    if (e.pointerType !== 'touch' && this.opts.isArmed() && platform.isPointerLocked?.(canvas)) {
      if (e.movementX !== 0 || e.movementY !== 0) {
        this.opts.onRotateCamera(e.movementX, e.movementY);
        this.opts.onManualLook();
      }
      return;
    }
    if (!this.lookPointers.has(e.pointerId)) return;
    const prev = this.lookPointers.get(e.pointerId)!;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    this.lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.lookPointers.size === 2) {
      const pts = Array.from(this.lookPointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.lastPinchDist !== null) {
        this.opts.onZoomCamera(-(dist - this.lastPinchDist) * 0.06);
      }
      this.lastPinchDist = dist;
    } else if (this.lookPointers.size === 1) {
      this.opts.onRotateCamera(dx, dy);
      this.opts.onManualLook();
    }
  };

  private readonly handlePointerUp = (e: PointerEvent) => {
    const { canvas, camera, huxinArena } = this.opts;
    try {
      if (canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    if (this.tableTouchPoints.has(e.pointerId)) {
      this.tableTouchPoints.delete(e.pointerId);
      if (this.tableTouchPoints.size < 2) this.tablePinchDist = null;
    }
    if (this.tablePointer && this.tablePointer.id === e.pointerId) {
      const tp = this.tablePointer;
      this.tablePointer = null;
      if (tp.mode === 'card-drag') {
        if (e.type === 'pointercancel') {
          huxinArena.cancelPointerCardDrag();
        } else {
          huxinArena.endPointerCardDrag();
        }
        return;
      }
      if (
        e.type !== 'pointercancel' &&
        !tp.dragged &&
        (e.pointerType === 'touch' || e.button === 0) &&
        huxinArena.stage !== 'idle'
      ) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          huxinArena.handlePointerTap(ndcX, ndcY, camera);
        }
      }
      return;
    }
    if (e.pointerType !== 'touch' && e.button === 0) {
      this.mouseAutoFire = false;
    }
    this.lookPointers.delete(e.pointerId);
    if (this.lookPointers.size < 2) this.lastPinchDist = null;
  };

  private readonly handleBlur = () => {
    this.opts.onClearVirtualInputs();
    this.opts.huxinArena.cancelPointerCardDrag();
    this.resetTransient();
  };

  private readonly handleWheel = (e: WheelEvent) => {
    if (this.opts.huxinArena.stage !== 'idle') {
      if (this.opts.isTabletopBlocked?.()) return;
      this.opts.huxinArena.zoomTabletopCamera(e.deltaY * 0.0008);
      return;
    }
    if (this.opts.isInputBlocked()) return;
    this.opts.onZoomCamera(e.deltaY * 0.02);
  };

  private readonly handleKeyDown = (e: KeyboardEvent) => this.opts.onKeyDown(e);
  private readonly handleKeyUp = (e: KeyboardEvent) => this.opts.onKeyUp(e);
  private readonly handleResize = () => this.opts.onResize();
  private readonly handleUnlockAudio = () => this.opts.onUnlockAudio();

  constructor(options: GameInputControllerOptions) {
    this.opts = options;
    const { canvas, platform } = options;
    this.lastPointerType = platform.isMobileViewport() ? 'touch' : 'mouse';
    canvas.style.touchAction = 'none';

    const listenWindow = <K extends keyof WindowEventMap>(
      type: K,
      listener: (ev: WindowEventMap[K]) => void,
      opts?: AddEventListenerOptions | boolean,
    ) => {
      const unbind = platform.addWindowEventListener?.(type, listener, opts);
      if (unbind) this.windowDisposers.push(unbind);
    };

    listenWindow('pointerdown', this.handleUnlockAudio, { once: true });
    listenWindow('keydown', this.handleUnlockAudio, { once: true });
    listenWindow('keydown', this.handleKeyDown);
    listenWindow('keyup', this.handleKeyUp);
    listenWindow('mouseup', this.handleMouseUp);
    listenWindow('pointermove', this.handlePointerMove);
    listenWindow('pointerup', this.handlePointerUp);
    listenWindow('pointercancel', this.handlePointerUp);
    listenWindow('blur', this.handleBlur);
    listenWindow('resize', this.handleResize);
    const unbindVis = platform.onVisibilityChange?.((hidden) => {
      if (hidden) this.handleBlur();
    });
    if (unbindVis) this.windowDisposers.push(unbindVis);

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('lostpointercapture', this.handlePointerUp);
    canvas.addEventListener('mousedown', this.handleMouseDown);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });
  }

  isMouseAutoFire(): boolean {
    return this.mouseAutoFire;
  }

  hasActiveLookPointer(): boolean {
    return this.lookPointers.size > 0;
  }

  clearMouseAutoFire(): void {
    this.mouseAutoFire = false;
  }

  getLastPointerType(): string {
    return this.lastPointerType;
  }

  resetTabletopGesture(): void {
    this.tablePointer = null;
    this.tableTouchPoints.clear();
    this.tablePinchDist = null;
  }

  resetTransient(): void {
    this.mouseAutoFire = false;
    this.lookPointers.clear();
    this.lastPinchDist = null;
    this.resetTabletopGesture();
  }

  dispose(): void {
    this.resetTransient();
    for (const unbind of this.windowDisposers) {
      unbind();
    }
    this.windowDisposers = [];
    const { canvas } = this.opts;
    canvas.removeEventListener('mousedown', this.handleMouseDown);
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('lostpointercapture', this.handlePointerUp);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('wheel', this.handleWheel);
  }
}

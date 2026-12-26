import { DEFAULT_ICE_SERVERS, type P2PNetworkOptions } from '@daminghu/shared';
import { STORAGE_KEYS, readJson, writeJson } from './utils/storage';

export interface P2PDiagnosticResult {
  webrtcSupported: boolean;
  signalingLabel: string;
  signalingOk: boolean;
  signalingLatencyMs: number | null;
  signalingDetail: string;
  hasHostCandidate: boolean;
  hasSrflxCandidate: boolean;
  hasRelayCandidate: boolean;
  iceDetail: string;
  summary: string;
  severity: 'good' | 'warn' | 'bad';
}

const VALID_ICE_URI_RE = /^(?:stuns?:|turns?:)[^\s]{3,240}$/i;
const VALID_PEER_HOST_RE = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*|\[[0-9a-fA-F:]+\])$/;
const VALID_PEER_PATH_RE = /^\/[a-zA-Z0-9._/-]{0,120}$/;

export function sanitizeIceServers(raw: unknown): NonNullable<P2PNetworkOptions['iceServers']> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid: NonNullable<P2PNetworkOptions['iceServers']> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { urls?: unknown; username?: unknown; credential?: unknown };
    const urls = obj.urls;
    let cleanUrls: string | string[] | null = null;
    if (typeof urls === 'string') {
      const trimmed = urls.trim();
      if (VALID_ICE_URI_RE.test(trimmed)) cleanUrls = trimmed;
    } else if (Array.isArray(urls) && urls.length > 0) {
      const arr = urls
        .filter((u): u is string => typeof u === 'string' && VALID_ICE_URI_RE.test(u.trim()))
        .map((u) => u.trim());
      if (arr.length > 0) cleanUrls = arr;
    }
    if (!cleanUrls) continue;
    const entry: NonNullable<P2PNetworkOptions['iceServers']>[number] = { urls: cleanUrls };
    if (typeof obj.username === 'string' && obj.username.length <= 256) entry.username = obj.username;
    if (typeof obj.credential === 'string' && obj.credential.length <= 256) entry.credential = obj.credential;
    valid.push(entry);
    if (valid.length >= 8) break;
  }
  return valid.length > 0 ? valid : undefined;
}

export function sanitizePeerServer(raw: unknown): P2PNetworkOptions['peerServer'] | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const host = typeof obj.host === 'string' ? obj.host.trim() : '';
  if (!host || host.length > 160 || !VALID_PEER_HOST_RE.test(host)) return undefined;
  const rawPort = obj.port;
  const portNum = typeof rawPort === 'number' ? rawPort : typeof rawPort === 'string' && rawPort.trim() ? Number(rawPort) : undefined;
  const port = portNum !== undefined && Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : undefined;
  const rawPath = typeof obj.path === 'string' ? obj.path.trim() : '';
  const normPath = rawPath ? (rawPath.startsWith('/') ? rawPath : `/${rawPath}`) : undefined;
  if (normPath && (!VALID_PEER_PATH_RE.test(normPath) || normPath.includes('..'))) return undefined;
  const secure = typeof obj.secure === 'boolean' ? obj.secure : undefined;
  return { host, port, path: normPath, secure };
}

export function getEnvP2PNetworkOptions(): P2PNetworkOptions {
  const options: P2PNetworkOptions = {};
  const env = (import.meta.env ?? {}) as Record<string, string | undefined>;

  const rawIce = env.VITE_ICE_SERVERS?.trim();
  if (rawIce) {
    try {
      const validServers = sanitizeIceServers(JSON.parse(rawIce));
      if (validServers) options.iceServers = validServers;
    } catch {
      // 忽略格式无效的自定义 ICE 配置，回退默认配置
    }
  }

  const peerHost = env.VITE_PEER_HOST?.trim();
  if (peerHost) {
    const rawPort = env.VITE_PEER_PORT?.trim();
    const portNum = rawPort ? Number(rawPort) : undefined;
    const validPort =
      portNum !== undefined && Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : undefined;
    const rawSecure = env.VITE_PEER_SECURE?.trim().toLowerCase();
    options.peerServer = {
      host: peerHost,
      port: validPort,
      path: env.VITE_PEER_PATH?.trim() || undefined,
      secure: rawSecure === 'true' ? true : rawSecure === 'false' ? false : undefined,
    };
  }

  return options;
}

export function getStoredP2PNetworkOptions(): P2PNetworkOptions {
  const raw = readJson(STORAGE_KEYS.netConfig);
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const options: P2PNetworkOptions = {};
  const peerServer = sanitizePeerServer(obj.peerServer);
  if (peerServer) options.peerServer = peerServer;
  const iceServers = sanitizeIceServers(obj.iceServers);
  if (iceServers) options.iceServers = iceServers;
  return options;
}

export function saveStoredP2PNetworkOptions(options: P2PNetworkOptions): boolean {
  const clean: P2PNetworkOptions = {};
  const peerServer = sanitizePeerServer(options.peerServer);
  if (peerServer) clean.peerServer = peerServer;
  const iceServers = sanitizeIceServers(options.iceServers);
  if (iceServers) clean.iceServers = iceServers;
  return writeJson(STORAGE_KEYS.netConfig, clean);
}

export function clearStoredP2PNetworkOptions(): boolean {
  return writeJson(STORAGE_KEYS.netConfig, {});
}

export function getUrlPeerServerOverride(): P2PNetworkOptions['peerServer'] | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const params = new URLSearchParams(window.location.search);
    const host = params.get('ph')?.trim();
    if (!host) return undefined;
    const rawPort = params.get('pp')?.trim();
    const rawPath = params.get('pa')?.trim();
    const rawSecure = params.get('ps')?.trim();
    const isHttpsPage = window.location.protocol === 'https:';
    const parsedSecure =
      rawSecure === '1' || rawSecure === 'true'
        ? true
        : rawSecure === '0' || rawSecure === 'false'
          ? (isHttpsPage ? true : false)
          : undefined;
    return sanitizePeerServer({
      host,
      port: rawPort ? Number(rawPort) : undefined,
      path: rawPath || undefined,
      secure: parsedSecure,
    });
  } catch {
    return undefined;
  }
}

export function appendPeerServerToInviteUrl(url: URL, options: P2PNetworkOptions) {
  const ps = options.peerServer;
  if (!ps?.host) return;
  url.searchParams.set('ph', ps.host);
  if (ps.port !== undefined) url.searchParams.set('pp', String(ps.port));
  if (ps.path) url.searchParams.set('pa', ps.path);
  if (ps.secure !== undefined) url.searchParams.set('ps', ps.secure ? '1' : '0');
}

/**
 * 读取生效的 P2P 网络配置（优先级：邀请链接参数 > 本地面板自定义 > Vite 环境变量 > 内置默认）。
 */
export function getP2PNetworkOptions(): P2PNetworkOptions {
  const envOpts = getEnvP2PNetworkOptions();
  const storedOpts = getStoredP2PNetworkOptions();
  const urlPeer = getUrlPeerServerOverride();
  return {
    ...(envOpts.iceServers ? { iceServers: envOpts.iceServers } : {}),
    ...(storedOpts.iceServers ? { iceServers: storedOpts.iceServers } : {}),
    ...(envOpts.peerServer ? { peerServer: envOpts.peerServer } : {}),
    ...(storedOpts.peerServer ? { peerServer: storedOpts.peerServer } : {}),
    ...(urlPeer ? { peerServer: urlPeer } : {}),
  };
}

export function describeSignalingServer(options: P2PNetworkOptions): string {
  if (!options.peerServer?.host) return 'PeerJS 官方公共云（0.peerjs.com）';
  const { host, port, path, secure } = options.peerServer;
  const proto = secure === false ? 'http' : 'https';
  const portPart = port ? `:${port}` : '';
  const pathPart = path ? (path.startsWith('/') ? path : `/${path}`) : '';
  return `${proto}://${host}${portPart}${pathPart}`;
}

export async function runP2PNetworkDiagnostics(options: P2PNetworkOptions): Promise<P2PDiagnosticResult> {
  const webrtcSupported = typeof RTCPeerConnection !== 'undefined';
  const ps = options.peerServer;
  const host = ps?.host || '0.peerjs.com';
  const secure = ps?.secure ?? true;
  const port = ps?.port ?? (secure ? 443 : 9000);
  const rawPath = ps?.path || '/';
  const normalizedPath = `${rawPath.startsWith('/') ? rawPath : `/${rawPath}`}${rawPath.endsWith('/') ? '' : '/'}`;
  const proto = secure ? 'https' : 'http';
  const defaultPort = (secure && port === 443) || (!secure && port === 80);
  const probeUrl = `${proto}://${host}${defaultPort ? '' : `:${port}`}${normalizedPath}peerjs/id`;
  const signalingLabel = describeSignalingServer(options);

  // 1. 探测信令服务器连通性与往返延迟
  let signalingOk = false;
  let signalingLatencyMs: number | null = null;
  let signalingDetail = '';
  const t0 = performance.now();
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), 10000);
  try {
    const res = await fetch(probeUrl, { method: 'GET', mode: 'cors', cache: 'no-store', signal: abort.signal });
    signalingLatencyMs = Math.max(1, Math.round(performance.now() - t0));
    if (res.ok) {
      signalingOk = true;
      signalingDetail = `可达（${signalingLatencyMs}ms）`;
    } else {
      signalingDetail = `服务返回异常 HTTP ${res.status}`;
    }
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    signalingDetail = isAbort ? '连接超时（>10s），海外信令节点可能偏慢或受阻' : '请求失败或被当前网络/浏览器拦截';
  } finally {
    window.clearTimeout(timer);
  }

  // 2. 探测 WebRTC ICE（LAN / STUN 公网打洞 / TURN 中继）
  let hasHostCandidate = false;
  let hasSrflxCandidate = false;
  let hasRelayCandidate = false;
  if (webrtcSupported) {
    const iceServers = (options.iceServers?.length ? options.iceServers : DEFAULT_ICE_SERVERS) as RTCIceServer[];
    await new Promise<void>((resolve) => {
      let settled = false;
      let pc: RTCPeerConnection | null = null;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(iceTimer);
        try {
          pc?.close();
        } catch {
          // ignore
        }
        resolve();
      };
      const iceTimer = window.setTimeout(done, 4200);
      try {
        pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 2 });
        pc.createDataChannel('diag');
        pc.onicecandidate = (evt) => {
          const cand = evt.candidate?.candidate || '';
          if (!cand) {
            done();
            return;
          }
          if (cand.includes(' typ host')) hasHostCandidate = true;
          if (cand.includes(' typ srflx')) hasSrflxCandidate = true;
          if (cand.includes(' typ relay')) hasRelayCandidate = true;
          if (hasHostCandidate && hasSrflxCandidate && hasRelayCandidate) {
            done();
          }
        };
        pc.onicegatheringstatechange = () => {
          if (pc?.iceGatheringState === 'complete') done();
        };
        void pc
          .createOffer()
          .then((offer) => pc?.setLocalDescription(offer))
          .catch(done);
      } catch {
        done();
      }
    });
  }

  const parts: string[] = [];
  if (hasHostCandidate) parts.push('局域网直连');
  if (hasSrflxCandidate) parts.push('公网 STUN 穿透');
  if (hasRelayCandidate) parts.push('TURN 中继兜底');
  const iceDetail = !webrtcSupported
    ? '当前浏览器不支持 WebRTC'
    : parts.length > 0
      ? `可用：${parts.join(' + ')}`
      : '未收集到有效候选地址（UDP/WebRTC 可能被限制）';

  let severity: P2PDiagnosticResult['severity'] = 'good';
  let summary = '信令与 P2P 通道均正常，可顺畅建房与跨网联机！';
  if (!webrtcSupported) {
    severity = 'bad';
    summary = '当前浏览器不支持 WebRTC，请换用 Safari、Chrome 或 Edge 打开。';
  } else if (!signalingOk) {
    severity = 'bad';
    summary = '信令服务器不可达，创建/加入房间会失败。建议切换网络，或在下方配置国内自建 PeerJS 信令节点。';
  } else if (!hasSrflxCandidate && !hasRelayCandidate) {
    severity = 'warn';
    summary = '仅支持同局域网直连，跨网 4G/5G 联机可能受阻；建议双方连同一 Wi-Fi 或在下方配置自建 TURN 中继。';
  } else if (!hasRelayCandidate) {
    severity = 'warn';
    summary = '信令与 STUN 正常（多数 Wi-Fi 可直连），但公共 TURN 中继暂未响应；若 4G/5G 跨网进房困难可尝试同 Wi-Fi 或自建 TURN。';
  } else if (signalingLatencyMs !== null && signalingLatencyMs > 1800) {
    severity = 'warn';
    summary = `信令节点延迟偏高（${signalingLatencyMs}ms），建房与进房可能需等待数秒，已开启自动重试兜底。`;
  }

  return {
    webrtcSupported,
    signalingLabel,
    signalingOk,
    signalingLatencyMs,
    signalingDetail,
    hasHostCandidate,
    hasSrflxCandidate,
    hasRelayCandidate,
    iceDetail,
    summary,
    severity,
  };
}

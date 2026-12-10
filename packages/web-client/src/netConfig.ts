import type { P2PNetworkOptions } from '@daminghu/shared';

/**
 * 从 Vite 构建环境变量读取可选的私有 TURN / 自建 PeerJS 信令服务器配置。
 * 若未配置，则回退至 engine-core 内置的国内 STUN + 公共 OpenRelay TURN 与 PeerJS 默认信令。
 */
export function getP2PNetworkOptions(): P2PNetworkOptions {
  const options: P2PNetworkOptions = {};
  const env = import.meta.env as Record<string, string | undefined>;

  const rawIce = env.VITE_ICE_SERVERS?.trim();
  if (rawIce) {
    try {
      const parsed: unknown = JSON.parse(rawIce);
      if (Array.isArray(parsed)) {
        const validServers = parsed.filter((item): item is RTCIceServer => {
          if (!item || typeof item !== 'object') return false;
          const urls = (item as { urls?: unknown }).urls;
          if (typeof urls === 'string') return urls.trim().length > 0;
          return Array.isArray(urls) && urls.length > 0 && urls.every((u) => typeof u === 'string' && u.trim().length > 0);
        });
        if (validServers.length > 0) {
          options.iceServers = validServers;
        }
      }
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

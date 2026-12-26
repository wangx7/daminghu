<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import QRCode from 'qrcode';
import type { P2PNetworkOptions, RoomMode, TeamId, TeamSize } from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import {
  appendPeerServerToInviteUrl,
  clearStoredP2PNetworkOptions,
  describeSignalingServer,
  getP2PNetworkOptions,
  getStoredP2PNetworkOptions,
  runP2PNetworkDiagnostics,
  sanitizeIceServers,
  sanitizePeerServer,
  saveStoredP2PNetworkOptions,
  type P2PDiagnosticResult,
} from '../netConfig';
import { useGameStore } from '../stores/gameStore';
import HudIcon from './HudIcon.vue';
import PlayerAvatar from './PlayerAvatar.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();
const nicknameInput = ref(store.playerNickname);
const joinCodeInput = ref(store.pendingInviteCode || store.room.roomCode || '');
const qrDataUrl = ref('');
const copiedTip = ref(false);
const copiedCodeTip = ref(false);
let copiedTimer: number | null = null;
let copiedCodeTimer: number | null = null;

// 网络诊断与自定义信令/TURN 配置
const netPanelOpen = ref(false);
const diagRunning = ref(false);
const diagResult = ref<P2PDiagnosticResult | null>(null);
const storedNet = getStoredP2PNetworkOptions();
const customPeerHost = ref(storedNet.peerServer?.host ?? '');
const customPeerPort = ref(storedNet.peerServer?.port !== undefined ? String(storedNet.peerServer.port) : '');
const customPeerPath = ref(storedNet.peerServer?.path ?? '');
const customPeerSecure = ref(storedNet.peerServer?.secure !== false);
const customIceJson = ref(storedNet.iceServers?.length ? JSON.stringify(storedNet.iceServers, null, 2) : '');
const netConfigError = ref('');
const activeNetOptions = ref<P2PNetworkOptions>(getP2PNetworkOptions());

const TEAM_SIZES: TeamSize[] = [1, 2, 3, 4, 5];

const isConnected = computed(() => store.room.status === 'connected');
const isBusy = computed(() => store.room.status === 'creating' || store.room.status === 'joining');
const isHost = computed(() => store.room.isHost);
const isInAppBrowser =
  typeof navigator !== 'undefined' && /MicroMessenger|QQ\/|Weibo|DingTalk/i.test(navigator.userAgent);

const activeSignalingLabel = computed(() => describeSignalingServer(activeNetOptions.value));

const connectStepIndex = computed(() => {
  const stage = store.room.connectStage;
  if (stage === 'connected') return 3;
  if (stage === 'handshake') return 2;
  if (stage === 'ice') return 1;
  return 0;
});

const inviteUrl = computed(() => {
  if (!store.room.roomCode) return '';
  const url = new URL(window.location.href);
  for (const key of ['room', 'ph', 'pp', 'pa', 'ps']) {
    url.searchParams.delete(key);
  }
  url.searchParams.set('room', store.room.roomCode);
  appendPeerServerToInviteUrl(url, activeNetOptions.value);
  return url.toString();
});

const localMember = computed(() => store.room.members.find((m) => m.id === store.room.localPlayerId) || null);
const redMembers = computed(() => store.room.members.filter((m) => m.team === 'red'));
const blueMembers = computed(() => store.room.members.filter((m) => m.team === 'blue'));
const humanMemberCount = computed(() => store.room.members.filter((m) => !m.isBot).length);

const icePathLabel = computed(() => {
  if (store.room.icePath === 'direct') return 'P2P 直连';
  if (store.room.icePath === 'relay') return 'TURN 中继';
  return '已连通';
});

const rttQualityClass = computed(() => {
  const rtt = store.room.rttMs;
  if (rtt === null || rtt === undefined) return 'cyan';
  if (rtt <= 90) return 'jade';
  if (rtt <= 220) return 'gold';
  return 'warn';
});

let qrGenSeq = 0;
watch(
  inviteUrl,
  async (url) => {
    const seq = ++qrGenSeq;
    if (!url) {
      qrDataUrl.value = '';
      return;
    }
    try {
      const dataUrl = await QRCode.toDataURL(url, {
        width: 164,
        margin: 1,
        color: { dark: '#0b1829', light: '#fff9eb' },
      });
      if (seq === qrGenSeq) qrDataUrl.value = dataUrl;
    } catch {
      if (seq === qrGenSeq) qrDataUrl.value = '';
    }
  },
  { immediate: true },
);

watch(
  () => store.pendingInviteCode,
  (code) => {
    if (code) joinCodeInput.value = code;
  },
);

watch(
  () => store.room.roomCode,
  (code) => {
    if (code && !store.room.isHost && !joinCodeInput.value.trim()) {
      joinCodeInput.value = code;
    }
  },
);

watch(
  () => store.playerNickname,
  (name) => {
    if (name !== nicknameInput.value) nicknameInput.value = name;
  },
);

function saveNicknameInline() {
  const clean = nicknameInput.value.trim();
  if (clean && clean !== store.playerNickname) {
    store.setPlayerNickname(clean);
  } else {
    nicknameInput.value = store.playerNickname;
  }
}

function openProfileTab() {
  saveNicknameInline();
  store.garageTab = 'profile';
}

function handleCreateRoom() {
  store.setPlayerNickname(nicknameInput.value);
  props.game?.setP2PNetworkOptions(activeNetOptions.value);
  props.game?.createMultiplayerRoom(store.playerNickname);
}

function handleJoinRoom() {
  const code = joinCodeInput.value.trim();
  if (isBusy.value || code.length < 4) return;
  store.setPlayerNickname(nicknameInput.value);
  props.game?.setP2PNetworkOptions(activeNetOptions.value);
  props.game?.joinMultiplayerRoom(code, store.playerNickname);
}

function handleRetryConnection() {
  if (isBusy.value) return;
  if (store.room.isHost) {
    handleCreateRoom();
    return;
  }
  const code = joinCodeInput.value.trim() || store.room.roomCode || store.pendingInviteCode;
  if (code.length >= 4) {
    joinCodeInput.value = code;
    handleJoinRoom();
  }
}

function handleCancelConnect() {
  props.game?.cancelMultiplayerConnect();
}

function handleReconnectSignaling() {
  props.game?.reconnectMultiplayerSignaling();
}

function handleLeaveRoom() {
  props.game?.leaveMultiplayerRoom();
}

function setMode(mode: RoomMode) {
  props.game?.updateRoomConfig({ mode });
}

function setTeamSize(teamSize: TeamSize) {
  props.game?.updateRoomConfig({ teamSize });
}

function toggleFillBots() {
  props.game?.updateRoomConfig({ fillBots: !store.room.config.fillBots });
}

function switchTeam(team: TeamId) {
  props.game?.switchRoomTeam(team);
}

function handleStartMatch() {
  store.matchResult = null;
  if (store.room.config.mode !== 'coop_roam' && !store.unlockedWeapons.includes('spring_blaster')) {
    store.unlockWeapon('spring_blaster');
  }
  props.game?.startMultiplayerMatch();
  store.garageOpen = false;
}

async function copyInviteLink() {
  if (!inviteUrl.value) return;
  try {
    await navigator.clipboard.writeText(inviteUrl.value);
    copiedTip.value = true;
    store.showNotice('已复制同游链接', '发给微信/QQ好友，点击即可一键加入房间！');
    if (copiedTimer !== null) window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copiedTimer = null;
      copiedTip.value = false;
    }, 2000);
  } catch {
    store.showNotice('请手动复制', inviteUrl.value);
  }
}

async function copyRoomCode() {
  if (!store.room.roomCode) return;
  try {
    await navigator.clipboard.writeText(store.room.roomCode);
    copiedCodeTip.value = true;
    store.showNotice('已复制房间码', `房间码 ${store.room.roomCode} 已复制，好友输入即可进房`);
    if (copiedCodeTimer !== null) window.clearTimeout(copiedCodeTimer);
    copiedCodeTimer = window.setTimeout(() => {
      copiedCodeTimer = null;
      copiedCodeTip.value = false;
    }, 2000);
  } catch {
    store.showNotice('房间码', store.room.roomCode);
  }
}

function teleportToFriend(id: string) {
  props.game?.teleportToPlayer(id);
  store.garageOpen = false;
}

async function handleRunDiagnostics() {
  if (diagRunning.value) return;
  netPanelOpen.value = true;
  diagRunning.value = true;
  try {
    diagResult.value = await runP2PNetworkDiagnostics(activeNetOptions.value);
  } finally {
    diagRunning.value = false;
  }
}

function handleSaveCustomNetwork() {
  netConfigError.value = '';
  const next: P2PNetworkOptions = {};
  const host = customPeerHost.value.trim();
  if (host) {
    const rawPort = customPeerPort.value.trim();
    const portNum = rawPort ? Number(rawPort) : undefined;
    if (rawPort && (!Number.isInteger(portNum) || (portNum as number) < 1 || (portNum as number) > 65535)) {
      netConfigError.value = '端口需为 1~65535 的整数（留空则自动使用默认端口）';
      return;
    }
    const cleanPeer = sanitizePeerServer({
      host,
      port: portNum,
      path: customPeerPath.value.trim() || undefined,
      secure: customPeerSecure.value,
    });
    if (!cleanPeer) {
      netConfigError.value = '信令主机名或路径格式不合法（请填纯域名/IP 与合法路径，勿含协议或空格）';
      return;
    }
    next.peerServer = cleanPeer;
  }
  const rawIce = customIceJson.value.trim();
  if (rawIce) {
    try {
      const parsed = JSON.parse(rawIce);
      const cleanIce = sanitizeIceServers(parsed);
      if (!cleanIce) {
        netConfigError.value = '自定义 ICE / TURN 需为非空 JSON 数组，且每项 urls 必须以 stun:/turn:/turns: 开头';
        return;
      }
      next.iceServers = cleanIce;
    } catch {
      netConfigError.value = '自定义 ICE / TURN 不是合法 JSON 格式，请检查引号与逗号';
      return;
    }
  }
  saveStoredP2PNetworkOptions(next);
  activeNetOptions.value = getP2PNetworkOptions();
  props.game?.setP2PNetworkOptions(activeNetOptions.value);
  diagResult.value = null;
  store.showNotice('联机网络配置已生效', `当前信令节点：${activeSignalingLabel.value}`);
}

function handleResetCustomNetwork() {
  netConfigError.value = '';
  customPeerHost.value = '';
  customPeerPort.value = '';
  customPeerPath.value = '';
  customPeerSecure.value = true;
  customIceJson.value = '';
  clearStoredP2PNetworkOptions();
  activeNetOptions.value = getP2PNetworkOptions();
  props.game?.setP2PNetworkOptions(activeNetOptions.value);
  diagResult.value = null;
  store.showNotice('已恢复默认联机节点', `当前信令节点：${activeSignalingLabel.value}`);
}

onBeforeUnmount(() => {
  if (copiedTimer !== null) {
    window.clearTimeout(copiedTimer);
    copiedTimer = null;
  }
  if (copiedCodeTimer !== null) {
    window.clearTimeout(copiedCodeTimer);
    copiedCodeTimer = null;
  }
});
</script>

<template>
  <div class="mp-panel">
    <!-- 未进房状态：核心好友联机大厅 -->
    <template v-if="!isConnected">
      <div class="hok-banner-card">
        <div class="mp-banner-head-row">
          <div class="hok-banner-badge">核心联机 · 增强穿透与自动重试</div>
          <span class="mp-banner-node">{{ activeSignalingLabel }}</span>
        </div>
        <strong class="ico-inline"><HudIcon name="globe" size="md" /> 好友联机同游 · 一起逛大明湖</strong>
        <p>默认开启「自由同游」：建房即刻与好友并肩泛舟、乘过山车/叮铛车、放烟花、下魔方棋牌，也可随时切红蓝团战与混战！</p>
      </div>

      <div class="mp-field">
        <div class="mp-profile-row-head">
          <label>游湖昵称</label>
          <button type="button" class="unequip-btn" @click="openProfileTab">
            <HudIcon name="user" size="xs" />
            <span>编辑头像 / 称号</span>
          </button>
        </div>
        <div class="mp-nick-with-avatar">
          <PlayerAvatar
            :nickname="nicknameInput || store.playerNickname"
            :preset="store.playerAvatarPreset"
            :custom-data-url="store.playerCustomAvatar"
            size="sm"
          />
          <input
            v-model="nicknameInput"
            class="mp-input"
            type="text"
            maxlength="12"
            placeholder="输入昵称（如：明湖剑仙）"
            @blur="saveNicknameInline"
            @keydown.enter="(e) => { if (!e.isComposing) saveNicknameInline(); }"
          />
        </div>
      </div>

      <div class="mp-entry-grid">
        <div class="hok-mode-card gold mp-box">
          <span class="hok-mode-kicker">HOST · 一键建房</span>
          <strong class="ico-inline"><HudIcon name="crown" size="md" /> 我当房主 · 创建同游房间</strong>
          <span class="card-desc">生成 6 位口令、邀请链接与面对面二维码；信令波动时自动重试，切微信发链接不掉房！</span>
          <button class="primary-btn" :disabled="isBusy" @click="handleCreateRoom">
            <HudIcon v-if="store.room.status !== 'creating'" name="sparkle" size="sm" />
            <span>{{ store.room.status === 'creating' ? '正在开辟房间…' : '创建同游房间' }}</span>
          </button>
        </div>

        <div class="hok-mode-card sapphire mp-box">
          <span class="hok-mode-kicker">JOIN · 口令进房</span>
          <strong class="ico-inline"><HudIcon name="link" size="md" /> 输入口令 · 加入好友房间</strong>
          <span class="card-desc">输入好友的 6 位房间码或扫码链接；穿透受阻时会自动切换 TURN 中继重试！</span>
          <div class="mp-join-row">
            <input
              v-model="joinCodeInput"
              class="mp-input code"
              type="text"
              maxlength="6"
              placeholder="6位房间码"
              @keydown.enter="(e) => { if (!e.isComposing) handleJoinRoom(); }"
            />
            <button class="primary-btn" :disabled="isBusy || joinCodeInput.trim().length < 4" @click="handleJoinRoom">
              {{ store.room.status === 'joining' ? '连接中…' : '立即加入' }}
            </button>
          </div>
        </div>
      </div>

      <!-- 连接进度条与取消按钮 -->
      <div v-if="isBusy" class="mp-progress-card">
        <div class="mp-progress-head">
          <div class="mp-progress-title">
            <HudIcon name="timer" size="sm" />
            <span>{{ store.room.statusHint || '正在建立联机通道…' }}</span>
          </div>
          <button type="button" class="unequip-btn" @click="handleCancelConnect">取消连接</button>
        </div>
        <div class="mp-steps">
          <span class="mp-step" :class="{ active: connectStepIndex === 0, done: connectStepIndex > 0 }">1. 连接信令</span>
          <span class="mp-step" :class="{ active: connectStepIndex === 1, done: connectStepIndex > 1 }">
            {{ store.room.isHost ? '2. 分配房间码' : '2. P2P 穿透' }}
          </span>
          <span class="mp-step" :class="{ active: connectStepIndex >= 2 }">
            {{ store.room.isHost ? '3. 等待好友加入' : '3. 房主握手' }}
          </span>
        </div>
      </div>

      <div v-if="isInAppBrowser" class="mp-warn">
        <HudIcon name="alert" size="sm" />
        <span>检测到微信/QQ 内置浏览器，WebRTC 联机可能受限；若加入失败，请点击右上角「···」选择「在浏览器打开」（Safari / Chrome）。</span>
      </div>

      <div v-if="!isBusy && store.room.statusHint" class="mp-hint">
        <HudIcon name="timer" size="sm" />
        <span>{{ store.room.statusHint }}</span>
      </div>

      <div v-if="store.room.errorMessage" class="mp-error mp-error-rich">
        <div class="mp-error-main">
          <HudIcon name="alert" size="sm" />
          <span>{{ store.room.errorMessage }}</span>
        </div>
        <div class="mp-error-actions">
          <button v-if="store.room.canRetry !== false" type="button" class="primary-btn mp-mini-btn" @click="handleRetryConnection">
            <HudIcon name="reset" size="xs" />
            <span>一键重试</span>
          </button>
          <button type="button" class="guofeng-btn mp-mini-btn" :disabled="diagRunning" @click="handleRunDiagnostics">
            <HudIcon name="bolt" size="xs" />
            <span>{{ diagRunning ? '检测中…' : '检测网络' }}</span>
          </button>
        </div>
      </div>
    </template>

    <!-- 已进房状态：房间控制台与成员席位 -->
    <template v-else>
      <div v-if="store.room.statusHint" class="mp-hint mp-hint-row">
        <div class="mp-hint-main">
          <HudIcon name="swap" size="sm" />
          <span>{{ store.room.statusHint }}</span>
        </div>
        <button
          v-if="store.room.signalOnline === false"
          type="button"
          class="unequip-btn"
          @click="handleReconnectSignaling"
        >
          刷新信令
        </button>
      </div>

      <div class="mp-room-head">
        <div class="mp-code-info">
          <div class="mp-code-row">
            <span class="hok-tag gold">
              <HudIcon :name="isHost ? 'crown' : 'swords'" size="xs" />
              <span>{{ isHost ? '房主' : '队员' }}</span>
            </span>
            <span class="mp-code-label">房间口令</span>
            <strong class="mp-code-text">{{ store.room.roomCode }}</strong>
            <span class="hok-tag cyan">真人 {{ humanMemberCount }} 人</span>
            <span v-if="isHost" class="hok-tag" :class="store.room.signalOnline !== false ? 'jade' : 'gold'">
              {{ store.room.signalOnline !== false ? '信令在线' : '信令重连中' }}
            </span>
            <span v-else class="hok-tag" :class="rttQualityClass">
              {{ icePathLabel }}{{ store.room.rttMs != null ? ` · ${store.room.rttMs}ms` : '' }}
            </span>
          </div>
          <p class="mp-sub-tip">
            {{
              store.room.config.mode === 'coop_roam'
                ? '当前：自由同游（游乐园同乘 / 划船 / 放烟花 / 魔方棋牌 / 双方拔枪即可切磋）'
                : '当前：竞技对抗（开局自动收起烟花并切换主武器，可随时切回自由同游）'
            }}
          </p>
          <div class="btn-wrap" style="margin-top: 10px">
            <button v-if="isHost && store.room.config.mode !== 'coop_roam'" class="primary-btn mp-start-btn" @click="handleStartMatch">
              <HudIcon :name="store.room.phase === 'playing' ? 'reset' : 'swords'" size="sm" />
              <span>{{ store.room.phase === 'playing' ? '重新开局' : '开始对局' }}</span>
            </button>
            <button v-else class="primary-btn mp-start-btn" @click="store.garageOpen = false">
              <HudIcon name="lotus" size="sm" />
              <span>进入大明湖同游</span>
            </button>
            <button class="guofeng-btn active" @click="copyInviteLink">
              <HudIcon :name="copiedTip ? 'check' : 'copy'" size="sm" />
              <span>{{ copiedTip ? '已复制链接' : '邀请好友链接' }}</span>
            </button>
            <button class="guofeng-btn" @click="copyRoomCode">
              <HudIcon :name="copiedCodeTip ? 'check' : 'link'" size="sm" />
              <span>{{ copiedCodeTip ? '已复制口令' : '复制口令' }}</span>
            </button>
            <button
              v-if="isHost && store.room.signalOnline === false"
              class="guofeng-btn"
              @click="handleReconnectSignaling"
            >
              <HudIcon name="reset" size="sm" />
              <span>刷新信令</span>
            </button>
            <button class="guofeng-btn danger" @click="handleLeaveRoom">
              {{ isHost ? '解散房间' : '退出房间' }}
            </button>
          </div>
        </div>

        <div v-if="qrDataUrl" class="mp-qr-box">
          <img :src="qrDataUrl" alt="面对面扫码进房" />
          <span>面对面扫码秒进</span>
        </div>
      </div>

      <!-- 模式秒切条（默认自由同游优先，局内实时无缝切换） -->
      <div class="section-label" style="margin-top: 8px">
        房间模式 {{ isHost ? '（支持局内实时无缝切换）' : '（房主配置）' }}
      </div>
      <div class="hok-seg-bar">
        <button
          class="hok-seg-btn"
          :class="{ active: store.room.config.mode === 'coop_roam' }"
          :disabled="!isHost"
          @click="setMode('coop_roam')"
        >
          <HudIcon name="lotus" size="sm" />
          <span>自由同游·切磋</span>
        </button>
        <button
          class="hok-seg-btn"
          :class="{ active: store.room.config.mode === 'team' }"
          :disabled="!isHost"
          @click="setMode('team')"
        >
          <HudIcon name="flag" size="sm" />
          <span>红蓝团战</span>
        </button>
        <button
          class="hok-seg-btn"
          :class="{ active: store.room.config.mode === 'ffa' }"
          :disabled="!isHost"
          @click="setMode('ffa')"
        >
          <HudIcon name="swords" size="sm" />
          <span>个人混战</span>
        </button>
      </div>

      <div v-if="store.room.config.mode !== 'coop_roam'" class="btn-wrap" style="margin-top: 6px">
        <template v-if="store.room.config.mode === 'team'">
          <button
            v-for="sz in TEAM_SIZES"
            :key="sz"
            class="guofeng-btn"
            :class="{ active: store.room.config.teamSize === sz }"
            :disabled="!isHost"
            @click="setTeamSize(sz)"
          >
            {{ sz }}v{{ sz }}
          </button>
        </template>
        <button
          class="guofeng-btn"
          :class="{ active: store.room.config.fillBots }"
          :disabled="!isHost"
          @click="toggleFillBots"
        >
          AI 补位：{{ store.room.config.fillBots ? '开启' : '纯真人' }}
        </button>
      </div>

      <!-- 团队模式：双翼红蓝阵营席位 -->
      <div v-if="store.room.config.mode === 'team'" class="mp-vs-wings">
        <div class="mp-wing red">
          <div class="mp-wing-head">
            <strong class="ico-inline"><HudIcon name="flame" size="sm" /> 超然红方 ({{ redMembers.length }})</strong>
            <button
              v-if="localMember?.team !== 'red'"
              class="unequip-btn"
              @click="switchTeam('red')"
            >
              转入红方
            </button>
          </div>
          <div v-for="m in redMembers" :key="m.id" class="mp-member-row red">
            <div class="mp-member-left">
              <span class="mp-team-dot red" />
              <PlayerAvatar
                v-if="m.id === store.room.localPlayerId"
                :nickname="m.name"
                :preset="store.playerAvatarPreset"
                :custom-data-url="store.playerCustomAvatar"
                size="xs"
              />
              <strong>{{ m.name }}</strong>
              <span v-if="m.isHost" class="skin-pill">房主</span>
              <span v-if="m.id === store.room.localPlayerId" class="skin-pill">我</span>
            </div>
            <div class="mp-member-right">
              <span v-if="store.room.phase === 'playing'" class="coord-line">{{ m.kills }}/{{ m.deaths }}</span>
              <button
                v-if="m.id !== store.room.localPlayerId && !m.isBot"
                class="unequip-btn"
                @click="teleportToFriend(m.id)"
              >
                传送
              </button>
            </div>
          </div>
        </div>

        <div class="mp-wing blue">
          <div class="mp-wing-head">
            <strong class="ico-inline"><HudIcon name="shield" size="sm" /> 历下蓝方 ({{ blueMembers.length }})</strong>
            <button
              v-if="localMember?.team !== 'blue'"
              class="unequip-btn"
              @click="switchTeam('blue')"
            >
              转入蓝方
            </button>
          </div>
          <div v-for="m in blueMembers" :key="m.id" class="mp-member-row blue">
            <div class="mp-member-left">
              <span class="mp-team-dot blue" />
              <PlayerAvatar
                v-if="m.id === store.room.localPlayerId"
                :nickname="m.name"
                :preset="store.playerAvatarPreset"
                :custom-data-url="store.playerCustomAvatar"
                size="xs"
              />
              <strong>{{ m.name }}</strong>
              <span v-if="m.isHost" class="skin-pill">房主</span>
              <span v-if="m.id === store.room.localPlayerId" class="skin-pill">我</span>
            </div>
            <div class="mp-member-right">
              <span v-if="store.room.phase === 'playing'" class="coord-line">{{ m.kills }}/{{ m.deaths }}</span>
              <button
                v-if="m.id !== store.room.localPlayerId && !m.isBot"
                class="unequip-btn"
                @click="teleportToFriend(m.id)"
              >
                传送
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 自由同游 / 个人混战成员列表 -->
      <template v-else>
        <div class="section-label" style="margin-top: 8px">
          集结成员（{{ store.room.members.length }}）
        </div>
        <div class="mp-member-list">
          <div
            v-for="m in store.room.members"
            :key="m.id"
            class="mp-member-row"
            :class="m.team"
          >
            <div class="mp-member-left">
              <span class="mp-team-dot" :class="m.team" />
              <PlayerAvatar
                v-if="m.id === store.room.localPlayerId"
                :nickname="m.name"
                :preset="store.playerAvatarPreset"
                :custom-data-url="store.playerCustomAvatar"
                size="xs"
              />
              <strong>{{ m.name }}</strong>
              <span v-if="m.isHost" class="skin-pill">房主</span>
              <span v-if="m.id === store.room.localPlayerId" class="skin-pill">我</span>
            </div>
            <div class="mp-member-right">
              <span v-if="store.room.phase === 'playing' && store.room.config.mode === 'ffa'" class="coord-line">{{ m.kills }}杀 / {{ m.deaths }}倒</span>
              <button
                v-if="m.id !== store.room.localPlayerId && !m.isBot"
                class="unequip-btn"
                @click="teleportToFriend(m.id)"
              >
                传送至身边
              </button>
            </div>
          </div>
        </div>
      </template>
    </template>

    <!-- 网络诊断与自定义信令/TURN 节点折叠抽屉 -->
    <div class="mp-net-drawer">
      <div class="mp-net-drawer-head">
        <button type="button" class="mp-net-toggle" @click="netPanelOpen = !netPanelOpen">
          <HudIcon name="sliders" size="xs" />
          <span>联机网络诊断与自定义节点</span>
          <span class="mp-net-chevron">{{ netPanelOpen ? '收起' : '展开' }}</span>
        </button>
        <button
          type="button"
          class="unequip-btn"
          :disabled="diagRunning"
          @click="handleRunDiagnostics"
        >
          <HudIcon name="bolt" size="xs" />
          <span>{{ diagRunning ? '检测中…' : '一键网络自检' }}</span>
        </button>
      </div>

      <div v-if="netPanelOpen" class="mp-net-drawer-body">
        <div v-if="diagResult" class="mp-diag-card" :class="diagResult.severity">
          <div class="mp-diag-summary">{{ diagResult.summary }}</div>
          <div class="mp-diag-grid">
            <div class="mp-diag-row">
              <span>信令节点</span>
              <strong>{{ diagResult.signalingLabel }} · {{ diagResult.signalingDetail }}</strong>
            </div>
            <div class="mp-diag-row">
              <span>穿透能力</span>
              <strong>{{ diagResult.iceDetail }}</strong>
            </div>
          </div>
        </div>

        <div class="mp-net-form">
          <div class="mp-net-form-title">自定义 PeerJS 信令 / 私有 TURN（可选，留空使用内置默认）</div>
          <div class="mp-net-form-grid">
            <input
              v-model="customPeerHost"
              class="mp-input"
              type="text"
              placeholder="信令域名或局域网 IP（如：peer.example.com）"
            />
            <input
              v-model="customPeerPort"
              class="mp-input"
              type="text"
              inputmode="numeric"
              placeholder="端口（默认 443）"
            />
            <input
              v-model="customPeerPath"
              class="mp-input"
              type="text"
              placeholder="路径（默认 /）"
            />
            <label class="mp-net-check">
              <input v-model="customPeerSecure" type="checkbox" />
              <span>启用 HTTPS / WSS</span>
            </label>
          </div>
          <textarea
            v-model="customIceJson"
            class="mp-input mp-ice-textarea"
            rows="2"
            placeholder='自定义 TURN / ICE JSON（可选，例：[{"urls":"turn:your.turn:3478","username":"u","credential":"p"}]）'
          />
          <p v-if="netConfigError" class="mp-net-err">{{ netConfigError }}</p>
          <div class="btn-wrap">
            <button type="button" class="primary-btn mp-mini-btn" :disabled="isBusy || isConnected" @click="handleSaveCustomNetwork">
              保存并应用
            </button>
            <button type="button" class="guofeng-btn mp-mini-btn" :disabled="isBusy || isConnected" @click="handleResetCustomNetwork">
              恢复默认节点
            </button>
            <span v-if="isConnected" class="coord-line">退出当前房间后可修改节点</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

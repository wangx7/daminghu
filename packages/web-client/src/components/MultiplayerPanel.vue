<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import QRCode from 'qrcode';
import type { RoomMode, TeamId, TeamSize } from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore } from '../stores/gameStore';
import HudIcon from './HudIcon.vue';
import PlayerAvatar from './PlayerAvatar.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();
const nicknameInput = ref(store.playerNickname);
const joinCodeInput = ref(store.pendingInviteCode || '');
const qrDataUrl = ref('');
const copiedTip = ref(false);
let copiedTimer: number | null = null;

const TEAM_SIZES: TeamSize[] = [1, 2, 3, 4, 5];

const isConnected = computed(() => store.room.status === 'connected');
const isBusy = computed(() => store.room.status === 'creating' || store.room.status === 'joining');
const isHost = computed(() => store.room.isHost);
const isInAppBrowser =
  typeof navigator !== 'undefined' && /MicroMessenger|QQ\/|Weibo|DingTalk/i.test(navigator.userAgent);

const inviteUrl = computed(() => {
  if (!store.room.roomCode) return '';
  const url = new URL(window.location.href);
  url.searchParams.set('room', store.room.roomCode);
  return url.toString();
});

const localMember = computed(() => store.room.members.find((m) => m.id === store.room.localPlayerId) || null);
const redMembers = computed(() => store.room.members.filter((m) => m.team === 'red'));
const blueMembers = computed(() => store.room.members.filter((m) => m.team === 'blue'));

watch(
  inviteUrl,
  async (url) => {
    if (!url) {
      qrDataUrl.value = '';
      return;
    }
    try {
      qrDataUrl.value = await QRCode.toDataURL(url, {
        width: 164,
        margin: 1,
        color: { dark: '#0b1829', light: '#fff9eb' },
      });
    } catch {
      qrDataUrl.value = '';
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

function clearRoomQueryParam() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // ignore
  }
}

function handleCreateRoom() {
  store.setPlayerNickname(nicknameInput.value);
  props.game?.createMultiplayerRoom(store.playerNickname);
}

function handleJoinRoom() {
  const code = joinCodeInput.value.trim();
  if (isBusy.value || code.length < 4) return;
  store.setPlayerNickname(nicknameInput.value);
  store.pendingInviteCode = '';
  clearRoomQueryParam();
  props.game?.joinMultiplayerRoom(code, store.playerNickname);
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
  if (!store.unlockedWeapons.includes('spring_blaster')) {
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
    store.showNotice('已复制开黑链接', '发给微信/QQ好友，点击即可秒进房间并肩作战！');
    if (copiedTimer !== null) window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copiedTimer = null;
      copiedTip.value = false;
    }, 2000);
  } catch {
    store.showNotice('请手动复制', inviteUrl.value);
  }
}

function teleportToFriend(id: string) {
  props.game?.teleportToPlayer(id);
  store.garageOpen = false;
}

onBeforeUnmount(() => {
  if (copiedTimer !== null) {
    window.clearTimeout(copiedTimer);
    copiedTimer = null;
  }
});
</script>

<template>
  <div class="mp-panel">
    <!-- 未进房状态：王者荣耀组队开黑入口 -->
    <template v-if="!isConnected">
      <div class="hok-banner-card">
        <div class="hok-banner-badge">P2P 零延迟直连</div>
        <strong class="ico-inline"><HudIcon name="globe" size="md" /> 王者同游 · 组队开黑大厅</strong>
        <p>支持 1v1~5v5 红蓝阵营对抗、个人混战（FFA）及自由同游（双方持枪即可随时切磋，空手赏景 100% 免伤）！</p>
      </div>

      <div class="mp-field">
        <div class="mp-profile-row-head">
          <label>召唤师昵称</label>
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
            @keydown.enter="saveNicknameInline"
          />
        </div>
      </div>

      <div class="mp-entry-grid">
        <div class="hok-mode-card gold mp-box">
          <span class="hok-mode-kicker">HOST · 创建房间</span>
          <strong class="ico-inline"><HudIcon name="crown" size="md" /> 我当房主 · 一键开房</strong>
          <span class="card-desc">生成 6 位房间口令与扫码名片，支持随时切换漫游、混战与团队赛，所在区域即为赛场！</span>
          <button class="primary-btn" :disabled="isBusy" @click="handleCreateRoom">
            <HudIcon v-if="store.room.status !== 'creating'" name="sparkle" size="sm" />
            <span>{{ store.room.status === 'creating' ? '正在开辟房间…' : '创建开黑房间' }}</span>
          </button>
        </div>

        <div class="hok-mode-card sapphire mp-box">
          <span class="hok-mode-kicker">JOIN · 口令进房</span>
          <strong class="ico-inline"><HudIcon name="link" size="md" /> 输入口令 · 秒进车队</strong>
          <span class="card-desc">输入好友的 6 位房间码，或直接扫描房主屏幕二维码立即集结。</span>
          <div class="mp-join-row">
            <input
              v-model="joinCodeInput"
              class="mp-input code"
              type="text"
              maxlength="6"
              placeholder="6位房间码"
              @keyup.enter="handleJoinRoom"
            />
            <button class="primary-btn" :disabled="isBusy || joinCodeInput.trim().length < 4" @click="handleJoinRoom">
              {{ store.room.status === 'joining' ? '连接中…' : '立即加入' }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="isInAppBrowser" class="mp-warn">
        <HudIcon name="alert" size="sm" />
        <span>检测到微信/QQ 内置浏览器，WebRTC 联机可能受限；若加入失败，请点击右上角「···」选择「在浏览器打开」（Safari / Chrome）。</span>
      </div>

      <div v-if="store.room.statusHint" class="mp-hint">
        <HudIcon name="timer" size="sm" />
        <span>{{ store.room.statusHint }}</span>
      </div>

      <div v-if="store.room.errorMessage" class="mp-error">
        <HudIcon name="alert" size="sm" />
        <span>{{ store.room.errorMessage }}</span>
      </div>
    </template>

    <!-- 已进房状态：王者荣耀 5v5 阵营房间布局 -->
    <template v-else>
      <div v-if="store.room.statusHint" class="mp-hint">
        <HudIcon name="swap" size="sm" />
        <span>{{ store.room.statusHint }}</span>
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
            <span class="hok-tag cyan">真人 {{ store.room.members.filter((m) => !m.isBot).length }} 人</span>
          </div>
          <p class="mp-sub-tip">
            {{ store.room.config.mode === 'coop_roam' ? '当前：自由同游（游乐场同乘/放烟花/双方拔枪即可切磋）' : '当前：竞技对抗（开局自动收起烟花并切换主武器，可随时切回同游）' }}
          </p>
          <div class="btn-wrap" style="margin-top: 10px">
            <button v-if="isHost" class="primary-btn mp-start-btn" @click="handleStartMatch">
              <HudIcon :name="store.room.phase === 'playing' ? 'reset' : 'swords'" size="sm" />
              <span>{{ store.room.phase === 'playing' ? '重新开局' : '开始对局' }}</span>
            </button>
            <button class="guofeng-btn active" @click="copyInviteLink">
              <HudIcon :name="copiedTip ? 'check' : 'copy'" size="sm" />
              <span>{{ copiedTip ? '已复制口令链接' : '邀请好友链接' }}</span>
            </button>
            <button class="guofeng-btn" @click="store.garageOpen = false">
              返回场景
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

      <!-- 模式秒切条（对局进行中房主亦可直接无缝切换，无需重开房间） -->
      <div class="section-label" style="margin-top: 8px">
        房间模式 {{ isHost ? '（支持局内实时无缝切换）' : '（房主配置）' }}
      </div>
      <div class="hok-seg-bar">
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
        <button
          class="hok-seg-btn"
          :class="{ active: store.room.config.mode === 'coop_roam' }"
          :disabled="!isHost"
          @click="setMode('coop_roam')"
        >
          <HudIcon name="lotus" size="sm" />
          <span>自由同游·切磋</span>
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

      <!-- 团队模式：王者荣耀双翼红蓝阵营席位 -->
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
              <span v-if="store.room.phase === 'playing'" class="coord-line">{{ m.kills }}杀 / {{ m.deaths }}倒</span>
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
  </div>
</template>

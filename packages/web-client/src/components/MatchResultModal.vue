<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore } from '../stores/gameStore';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();

const isLocalPractice = computed(
  () => store.matchResult?.rankings[0]?.id === 'local_practice',
);

const canPlayAgain = computed(() => store.room.isHost || isLocalPractice.value);

const verdict = computed(() => {
  const res = store.matchResult;
  if (!res) return { char: '胜', win: true };
  if (isLocalPractice.value) {
    if (res.winnerTeam === 'draw') return { char: '平', win: false };
    const isWin = res.winnerTeam === 'red';
    return { char: isWin ? '胜' : '负', win: isWin };
  }
  if (res.mode === 'ffa') {
    const isWin =
      res.rankings[0]?.id === store.room.localPlayerId ||
      res.mvpName === store.playerNickname;
    return { char: isWin ? '胜' : '负', win: isWin };
  }
  if (res.winnerTeam === 'draw') return { char: '平', win: false };
  const localTeam =
    res.rankings.find((r) => r.id === store.room.localPlayerId)?.team ??
    store.room.members.find((m) => m.id === store.room.localPlayerId)?.team;
  if (localTeam) {
    const isWin = localTeam === res.winnerTeam;
    return { char: isWin ? '胜' : '负', win: isWin };
  }
  return { char: '胜', win: true };
});

const subtitle = computed(() => {
  const res = store.matchResult;
  if (!res) return '';
  if (res.mode === 'team') {
    return `红 ${res.redScore} : ${res.blueScore} 蓝 · MVP ${res.mvpName}`;
  }
  if (res.mode === 'ffa') {
    return `MVP ${res.mvpName}`;
  }
  return '';
});

const topRankings = computed(() => store.matchResult?.rankings.slice(0, 5) ?? []);

function playAgain() {
  const localPractice = isLocalPractice.value;
  const practiceMode = store.hud.scoreboard.mode;
  store.setMatchResult(null);
  if (localPractice && (practiceMode === 'practice_solo' || practiceMode === 'practice_team')) {
    props.game?.setGameMode(practiceMode);
  } else {
    props.game?.startMultiplayerMatch();
  }
}

function closeModal() {
  const localPractice = isLocalPractice.value;
  store.setMatchResult(null);
  if (localPractice && store.hud.scoreboard.mode !== 'roam') {
    props.game?.setGameMode('roam');
  }
}

// 一局打完自动结束：倒计时后自动返回大明湖
const AUTO_CLOSE_SECONDS = 12;
const countdown = ref(AUTO_CLOSE_SECONDS);
let timer: ReturnType<typeof setInterval> | null = null;

function stopTimer() {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

watch(
  () => store.matchResult,
  (res) => {
    stopTimer();
    if (!res) return;
    countdown.value = AUTO_CLOSE_SECONDS;
    timer = setInterval(() => {
      countdown.value -= 1;
      if (countdown.value <= 0) {
        stopTimer();
        closeModal();
      }
    }, 1000);
  },
  { immediate: true },
);

onBeforeUnmount(stopTimer);
</script>

<template>
  <div v-if="store.matchResult" class="modal-backdrop interactive" role="dialog" aria-modal="true" @click.self="closeModal">
    <div class="mr-card">
      <h2 class="mr-verdict" :class="{ win: verdict.win }">{{ verdict.char }}</h2>
      <p v-if="subtitle" class="mr-sub">{{ subtitle }}</p>
      <ol class="mr-ranks">
        <li v-for="(row, idx) in topRankings" :key="row.id">
          <span>#{{ idx + 1 }} {{ row.name }}</span>
          <span>淘汰 {{ row.kills }} · 倒地 {{ row.deaths }}</span>
        </li>
      </ol>
      <div class="mr-actions">
        <button v-if="canPlayAgain" type="button" class="mr-primary" @click="playAgain">
          再来一局
        </button>
        <button type="button" class="mr-link" @click="closeModal">
          回园 · {{ countdown }}s
        </button>
      </div>
    </div>
  </div>
</template>

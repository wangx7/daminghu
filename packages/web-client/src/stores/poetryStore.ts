import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { PoetryPlaybackState } from '@daminghu/shared';

export const usePoetryStore = defineStore('poetry', () => {
  const playback = ref<PoetryPlaybackState>({
    active: false,
    showId: null,
    title: '',
    authorLine: '',
    cameraMode: 'cinematic',
    elapsedSec: 0,
    durationSec: 0,
    currentLine: '',
    currentNote: '',
    voiceMuted: false,
  });

  function updatePlayback(next: PoetryPlaybackState) {
    playback.value = next;
  }

  return {
    playback,
    updatePlayback,
  };
});

import type { SeasonKey } from '../skins';

export type PoetryCategory = 'ci' | 'shi' | 'fu' | 'qu';
export type PoetryCameraMode = 'cinematic' | 'free';

export interface PoetrySteleSpot {
  x: number;
  z: number;
  yaw: number;
  landmarkId: string;
  landmarkName: string;
}

export interface PoetrySubtitleCue {
  startSec: number;
  endSec: number;
  line: string;
  note?: string;
}

export interface PoetryShowMeta {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  dynasty: string;
  category: PoetryCategory;
  categoryLabel: string;
  durationSec: number;
  season: SeasonKey;
  timeMode: 'morning' | 'noon' | 'afternoon' | 'sunset' | 'night';
  /** 实景演绎发生地与地标诗碑位置 */
  stele: PoetrySteleSpot;
  /** 观演时玩家自由漫游的初始落脚点（近景岸边或船头） */
  viewerPos: { x: number; z: number; yaw: number };
  synopsis: string;
  highlightVerse: string;
  /** 是否已实装可演（便于目录展示后续规划剧目） */
  playable: boolean;
  /** 朗诵配音文件路径（相对于 public/） */
  voiceUrl?: string;
  subtitles: PoetrySubtitleCue[];
}

export interface PoetryPlaybackState {
  active: boolean;
  showId: string | null;
  title: string;
  authorLine: string;
  cameraMode: PoetryCameraMode;
  elapsedSec: number;
  durationSec: number;
  currentLine: string;
  currentNote: string;
  voiceMuted: boolean;
}

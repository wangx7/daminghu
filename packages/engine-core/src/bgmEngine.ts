import { BGM_SCENE_LABELS, type BgmScene } from '@daminghu/shared';
import { createBrowserPlatformAdapter, type PlatformAdapter } from './platformAdapter';

export type BoardSfxKind =
  | 'stone'
  | 'wood_move'
  | 'wood_capture'
  | 'flip'
  | 'mutual'
  | 'check'
  | 'marble_hop'
  | 'card_select'
  | 'card_play'
  | 'bomb'
  | 'tile_select'
  | 'tile_discard'
  | 'meld'
  | 'win'
  | 'lose'
  | 'draw'
  | 'ball_hit'
  | 'ball_cushion'
  | 'pocket';

type LeadInstrument = 'flute' | 'xiao' | 'chime' | 'dizi_folk';
type PluckInstrument = 'guzheng' | 'guqin' | 'pipa' | 'ruan' | 'yangqin';
type DrumKind = 'low' | 'wood' | 'clack' | 'bell';

interface NoteStep {
  melody?: number;
  pluck?: number;
  bass?: number;
  drum?: DrumKind;
  dur?: number; // 倍数（相对单步时长）
  velocity?: number;
  delay?: number;
}

interface PatternSpec {
  bpm: number;
  lead: LeadInstrument;
  pluck: PluckInstrument;
  reverb?: number;
  leadGain?: number;
  pluckGain?: number;
  steps: NoteStep[];
}

// 跨四组完整国风五声/七声频率表（宫商角徵羽多调式通用）
const N = {
  A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, Fs3: 185.0, G3: 196.0, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98,
};

const DAMINGHU_INTRO: NoteStep[] = [
  { pluck: N.D3, dur: 3.2 },
  {},
  {},
  { melody: N.A4, dur: 3.2, velocity: 0.72 },
  {},
  { pluck: N.A3 },
  {},
  { melody: N.Fs4, dur: 3.0, velocity: 0.68 },
  {},
  {},
  { pluck: N.D4, dur: 2.4 },
  {},
  { melody: N.E4, dur: 2.8, velocity: 0.66 },
  {},
  { melody: N.D4, dur: 4.0, velocity: 0.64 },
  {},
];

const DAMINGHU_A: NoteStep[] = [
  { melody: N.A4, pluck: N.D4, bass: N.D3, dur: 2.4, velocity: 0.86 },
  { pluck: N.A4, velocity: 0.68 },
  { melody: N.B4, dur: 1.7, velocity: 0.82 },
  { melody: N.D5, pluck: N.Fs4, dur: 2.2, velocity: 0.9 },
  {},
  { melody: N.E5, pluck: N.D5, dur: 2.5, velocity: 0.94, drum: 'bell' },
  {},
  { pluck: N.A4, velocity: 0.62 },
  { melody: N.D5, pluck: N.A3, dur: 2.2, velocity: 0.86 },
  {},
  { melody: N.B4, pluck: N.Fs4, dur: 1.8, velocity: 0.8 },
  { melody: N.A4, dur: 2.4, velocity: 0.82 },
  {},
  { melody: N.Fs4, pluck: N.E4, dur: 2.5, velocity: 0.78 },
  { melody: N.E4, dur: 3.0, velocity: 0.7 },
  {},
];

const DAMINGHU_A_ANSWER: NoteStep[] = [
  { melody: N.A4, pluck: N.D3, bass: N.D3, dur: 2.6, velocity: 0.82 },
  {},
  { melody: N.B4, pluck: N.A3, dur: 1.8, velocity: 0.78 },
  { melody: N.D5, dur: 2.0, velocity: 0.84 },
  { pluck: N.Fs4, velocity: 0.62 },
  { melody: N.E5, pluck: N.A4, dur: 2.5, velocity: 0.9 },
  {},
  { pluck: N.D5, velocity: 0.6 },
  { melody: N.D5, pluck: N.A3, dur: 2.0, velocity: 0.84 },
  { pluck: N.E4, velocity: 0.6 },
  { melody: N.B4, dur: 1.8, velocity: 0.76 },
  { melody: N.A4, pluck: N.Fs4, dur: 2.2, velocity: 0.78, drum: 'wood' },
  {},
  { melody: N.Fs4, dur: 2.4, velocity: 0.74 },
  { melody: N.E4, pluck: N.D4, dur: 3.4, velocity: 0.68 },
  {},
];

const DAMINGHU_B: NoteStep[] = [
  { melody: N.Fs5, pluck: N.B3, bass: N.B2, dur: 2.8, velocity: 0.86 },
  {},
  { melody: N.E5, pluck: N.Fs4, dur: 2.1, velocity: 0.84 },
  { melody: N.D5, dur: 1.9, velocity: 0.82 },
  { pluck: N.B4, velocity: 0.62 },
  { melody: N.B4, pluck: N.E4, dur: 2.6, velocity: 0.84 },
  {},
  { melody: N.D5, dur: 2.0, velocity: 0.86 },
  { melody: N.E5, pluck: N.A3, bass: N.A2, dur: 2.5, velocity: 0.9 },
  {},
  { melody: N.D5, pluck: N.E4, dur: 2.0, velocity: 0.86 },
  { melody: N.B4, dur: 2.0, velocity: 0.8 },
  { pluck: N.A4, velocity: 0.58 },
  { melody: N.A4, dur: 2.2, velocity: 0.76 },
  { melody: N.Fs4, pluck: N.D4, dur: 3.0, velocity: 0.7, drum: 'bell' },
  {},
];

const DAMINGHU_BRIDGE: NoteStep[] = [
  { melody: N.E5, pluck: N.A3, dur: 3.0, velocity: 0.84 },
  {},
  {},
  { pluck: N.E4, velocity: 0.58 },
  { melody: N.D5, dur: 2.8, velocity: 0.8 },
  {},
  { pluck: N.A4, velocity: 0.56 },
  {},
  { melody: N.B4, pluck: N.Fs3, dur: 3.2, velocity: 0.76 },
  {},
  {},
  { melody: N.A4, dur: 2.8, velocity: 0.72 },
  {},
  { pluck: N.E4, velocity: 0.54 },
  { melody: N.Fs4, dur: 3.6, velocity: 0.66 },
  {},
];

const DAMINGHU_REST: NoteStep[] = [
  { pluck: N.D3, dur: 4.0, velocity: 0.56 },
  {},
  {},
  {},
  { melody: N.A4, dur: 4.2, velocity: 0.62 },
  {},
  {},
  {},
  { pluck: N.A3, dur: 3.4, velocity: 0.52 },
  {},
  {},
  { melody: N.Fs4, dur: 4.0, velocity: 0.58 },
  {},
  {},
  {},
  { melody: N.D4, dur: 4.8, velocity: 0.54 },
];

const DAMINGHU_RETURN: NoteStep[] = [
  { melody: N.A4, pluck: N.D4, bass: N.D3, dur: 2.5, velocity: 0.82 },
  { pluck: N.A4, velocity: 0.62 },
  { melody: N.B4, dur: 1.8, velocity: 0.78 },
  { melody: N.D5, pluck: N.Fs4, dur: 2.1, velocity: 0.86 },
  { melody: N.E5, dur: 1.9, velocity: 0.9, drum: 'bell' },
  { pluck: N.D5, velocity: 0.66 },
  { melody: N.Fs5, dur: 2.4, velocity: 0.94 },
  { melody: N.E5, pluck: N.A4, dur: 2.0, velocity: 0.88 },
  { melody: N.D5, pluck: N.A3, bass: N.A2, dur: 2.5, velocity: 0.88 },
  {},
  { melody: N.B4, pluck: N.E4, dur: 1.8, velocity: 0.82 },
  { melody: N.A4, dur: 2.2, velocity: 0.84 },
  { pluck: N.Fs4, velocity: 0.62 },
  { melody: N.Fs4, dur: 2.2, velocity: 0.78 },
  { melody: N.E4, pluck: N.D4, dur: 3.4, velocity: 0.7 },
  {},
];

const withVelocity = (phrase: NoteStep[], scale: number) =>
  phrase.map((step) => ({ ...step, velocity: step.velocity === undefined ? undefined : step.velocity * scale }));

const DAMINGHU_SCORE: NoteStep[] = [
  ...DAMINGHU_INTRO,
  ...DAMINGHU_INTRO,
  ...withVelocity(DAMINGHU_INTRO, 1.04),
  ...DAMINGHU_A,
  ...DAMINGHU_A_ANSWER,
  ...withVelocity(DAMINGHU_A, 0.94),
  ...DAMINGHU_A_ANSWER,
  ...DAMINGHU_B,
  ...withVelocity(DAMINGHU_B, 1.06),
  ...DAMINGHU_B,
  ...DAMINGHU_BRIDGE,
  ...withVelocity(DAMINGHU_BRIDGE, 0.9),
  ...DAMINGHU_REST,
  ...withVelocity(DAMINGHU_REST, 0.94),
  ...DAMINGHU_A,
  ...DAMINGHU_A_ANSWER,
  ...DAMINGHU_RETURN,
  ...withVelocity(DAMINGHU_RETURN, 1.04),
  ...DAMINGHU_RETURN,
  ...DAMINGHU_A_ANSWER,
  ...DAMINGHU_BRIDGE,
  ...withVelocity(DAMINGHU_A, 0.88),
  ...withVelocity(DAMINGHU_A, 0.82),
  ...withVelocity(DAMINGHU_REST, 0.88),
  ...DAMINGHU_INTRO,
  ...withVelocity(DAMINGHU_INTRO, 0.88),
  ...withVelocity(DAMINGHU_REST, 0.82),
  ...withVelocity(DAMINGHU_INTRO, 0.78),
  ...withVelocity(DAMINGHU_INTRO, 0.68),
  ...withVelocity(DAMINGHU_REST, 0.7),
];

const PATTERNS: Record<BgmScene, PatternSpec> = {
  // 白昼漫游：取高山流水的疏密与回环意象，写成原创 D 宫古筝 + 竹笛旋律。
  day: {
    bpm: 78,
    lead: 'flute',
    pluck: 'guzheng',
    reverb: 0.12,
    leadGain: 0.92,
    pluckGain: 0.94,
    steps: DAMINGHU_SCORE,
  },

  // 局域网 / 练习对战：沉稳明朗琵琶 + 竹笛，以强弱拍推进而不刺耳。
  battle: {
    bpm: 88,
    lead: 'flute',
    pluck: 'pipa',
    steps: [
      { melody: N.D5, pluck: N.D4, bass: N.D3, drum: 'low', dur: 1.6 },
      { pluck: N.A4 },
      { melody: N.E5, pluck: N.D4, dur: 1.5 },
      { melody: N.Fs5, pluck: N.A4, drum: 'wood', dur: 1.7 },
      { melody: N.A5, pluck: N.E4, dur: 1.8 },
      { pluck: N.B4 },
      { melody: N.Fs5, pluck: N.A4, drum: 'wood', dur: 1.6 },
      { melody: N.E5, pluck: N.E4, dur: 1.6 },
      { melody: N.D5, pluck: N.B3, bass: N.B2, drum: 'low', dur: 1.8 },
      { pluck: N.Fs4 },
      { melody: N.B4, pluck: N.A4, dur: 1.5 },
      { melody: N.D5, pluck: N.B4, drum: 'wood', dur: 1.6 },
      { melody: N.E5, pluck: N.D4, dur: 1.7 },
      { melody: N.D5, pluck: N.A4, dur: 1.6 },
      { melody: N.A4, pluck: N.Fs4, drum: 'bell', dur: 2.0 },
      {},
    ],
  },

  // 结婚 / 结义仪式：温润明丽礼乐。
  ceremony: {
    bpm: 84,
    lead: 'flute',
    pluck: 'guzheng',
    steps: [
      { melody: N.D5, pluck: N.D4, bass: N.D3, drum: 'bell', dur: 1.8 },
      { pluck: N.A4 },
      { melody: N.E5, pluck: N.D5, dur: 1.5 },
      { melody: N.Fs5, pluck: N.A4, dur: 1.7 },
      { melody: N.A5, pluck: N.E4, drum: 'wood', dur: 1.9 },
      { pluck: N.B4 },
      { melody: N.Fs5, pluck: N.D5, dur: 1.7 },
      { melody: N.E5, pluck: N.A4, dur: 1.7 },
      { melody: N.B4, pluck: N.G3, bass: N.G3, dur: 1.8 },
      { pluck: N.D4 },
      { melody: N.D5, pluck: N.G4, dur: 1.6 },
      { melody: N.E5, pluck: N.B4, dur: 1.6 },
      { melody: N.Fs5, pluck: N.D4, drum: 'bell', dur: 1.8 },
      { melody: N.E5, pluck: N.A4, dur: 1.6 },
      { melody: N.D5, pluck: N.D4, dur: 2.2 },
      {},
    ],
  },

  // 🧊 湖心亭星核魔方待机：《湖心星枢》——空灵 G 宫编钟 + 古筝琶音。
  board_cube: {
    bpm: 70,
    lead: 'chime',
    pluck: 'guzheng',
    steps: [
      { melody: N.D5, pluck: N.G3, drum: 'bell', dur: 2.0 },
      { pluck: N.D4 },
      { melody: N.E5, pluck: N.G4, dur: 1.8 },
      { pluck: N.B4 },
      { melody: N.G5, pluck: N.E4, dur: 2.0 },
      { pluck: N.B4 },
      { melody: N.E5, pluck: N.D4, dur: 1.8 },
      { melody: N.D5, pluck: N.G4, dur: 1.8 },
      { melody: N.B4, pluck: N.C4, drum: 'bell', dur: 2.0 },
      { pluck: N.G4 },
      { melody: N.D5, pluck: N.C5, dur: 1.8 },
      { pluck: N.E4 },
      { melody: N.A4, pluck: N.D4, dur: 1.8 },
      { pluck: N.A4 },
      { melody: N.G4, pluck: N.G3, dur: 2.4 },
      {},
    ],
  },

  // 🦁 1. 狮虎兽（斗兽暗棋）专属配乐：《万兽灵踪》
  // 舒缓灵动 A 羽调式竹笛 + 中阮轻拨，闲适带一点林间趣味。
  board_jungle: {
    bpm: 76,
    lead: 'flute',
    pluck: 'ruan',
    steps: [
      { melody: N.A4, pluck: N.A3, bass: N.A2, dur: 1.8 },
      { pluck: N.E4 },
      { melody: N.C5, pluck: N.A3, dur: 1.6 },
      { melody: N.D5, pluck: N.G4, drum: 'wood', dur: 1.8 },
      { melody: N.E5, pluck: N.C4, dur: 2.0 },
      { pluck: N.G4 },
      { melody: N.D5, pluck: N.E4, dur: 1.7 },
      { melody: N.C5, pluck: N.C4, dur: 1.7 },
      { melody: N.D5, pluck: N.G3, drum: 'bell', dur: 1.9 },
      { pluck: N.D4 },
      { melody: N.C5, pluck: N.G4, dur: 1.6 },
      { melody: N.A4, pluck: N.E4, dur: 1.8 },
      { melody: N.G4, pluck: N.E3, dur: 1.8 },
      { pluck: N.B3 },
      { melody: N.A4, pluck: N.A3, dur: 2.2 },
      {},
      { melody: N.C5, pluck: N.F3, bass: N.F3, dur: 1.8 },
      { pluck: N.C4 },
      { melody: N.D5, pluck: N.F4, dur: 1.6 },
      { melody: N.E5, pluck: N.C4, drum: 'wood', dur: 1.8 },
      { melody: N.G5, pluck: N.G3, dur: 2.0 },
      { pluck: N.D4 },
      { melody: N.E5, pluck: N.G4, dur: 1.7 },
      { melody: N.D5, pluck: N.B3, dur: 1.7 },
      { melody: N.C5, pluck: N.A3, dur: 1.8 },
      { pluck: N.E4 },
      { melody: N.D5, pluck: N.A4, dur: 1.6 },
      { melody: N.C5, pluck: N.E4, dur: 1.6 },
      { melody: N.A4, pluck: N.A2, drum: 'bell', dur: 2.4 },
      { pluck: N.E3 },
      { pluck: N.A3 },
      {},
    ],
  },

  // ♟️ 2. 中国象棋专属配乐：《楚汉风云》
  // 沉着从容 E 羽洞箫 + 琵琶疏落伴奏，运筹帷幄而不焦躁。
  board_xiangqi: {
    bpm: 72,
    lead: 'xiao',
    pluck: 'pipa',
    steps: [
      { melody: N.B4, pluck: N.E3, bass: N.B2, drum: 'bell', dur: 2.0 },
      { pluck: N.B3 },
      { pluck: N.E4 },
      { melody: N.A4, pluck: N.B3, dur: 1.7 },
      { melody: N.B4, pluck: N.E3, dur: 1.8 },
      { melody: N.D5, pluck: N.B3, dur: 1.8 },
      { melody: N.E5, pluck: N.G4, dur: 2.2 },
      {},
      { melody: N.G5, pluck: N.D3, drum: 'low', dur: 2.0 },
      { pluck: N.A3 },
      { melody: N.E5, pluck: N.D4, dur: 1.8 },
      { melody: N.D5, pluck: N.A3, dur: 1.7 },
      { melody: N.B4, pluck: N.C3, dur: 1.9 },
      { pluck: N.G3 },
      { melody: N.A4, pluck: N.C4, dur: 2.0 },
      {},
      { melody: N.E4, pluck: N.E3, bass: N.B2, dur: 2.0 },
      { pluck: N.B3 },
      { melody: N.G4, pluck: N.E4, dur: 1.7 },
      { melody: N.A4, pluck: N.B3, dur: 1.7 },
      { melody: N.B4, pluck: N.G3, drum: 'bell', dur: 1.9 },
      { pluck: N.D4 },
      { melody: N.D5, pluck: N.G4, dur: 1.8 },
      { melody: N.B4, pluck: N.D4, dur: 1.7 },
      { melody: N.A4, pluck: N.A2, dur: 1.8 },
      { pluck: N.E3 },
      { melody: N.G4, pluck: N.A3, dur: 1.8 },
      { melody: N.E4, pluck: N.E3, dur: 2.4 },
      { pluck: N.B3, drum: 'bell' },
      { pluck: N.E4 },
      {},
      {},
    ],
  },

  // ⚫ 3. 五子棋专属配乐：《竹院手谈》
  // 温润深沉古琴滑弦 + 空谷幽箫 + 清磬余音。
  board_gomoku: {
    bpm: 64,
    lead: 'xiao',
    pluck: 'guqin',
    steps: [
      { melody: N.G4, pluck: N.C3, drum: 'bell', dur: 2.2 },
      { pluck: N.G3 },
      { pluck: N.C4 },
      { melody: N.A4, pluck: N.E4, dur: 1.8 },
      { melody: N.C5, pluck: N.A3, dur: 2.2 },
      { pluck: N.E4 },
      { melody: N.A4, pluck: N.A3, dur: 1.8 },
      { melody: N.G4, pluck: N.E3, dur: 1.8 },
      { melody: N.E4, pluck: N.F3, dur: 2.0 },
      { pluck: N.C4 },
      { melody: N.D4, pluck: N.G3, dur: 1.8 },
      { pluck: N.D4 },
      { melody: N.E4, pluck: N.C3, dur: 2.4 },
      { pluck: N.G3 },
      { pluck: N.C4 },
      {},
      { melody: N.E5, pluck: N.A2, drum: 'bell', dur: 2.2 },
      { pluck: N.E3 },
      { melody: N.D5, pluck: N.A3, dur: 1.8 },
      { melody: N.C5, pluck: N.E4, dur: 1.8 },
      { melody: N.A4, pluck: N.F3, dur: 2.0 },
      { pluck: N.C4 },
      { melody: N.G4, pluck: N.D3, dur: 1.8 },
      { melody: N.E4, pluck: N.A3, dur: 1.8 },
      { melody: N.D4, pluck: N.G3, dur: 2.0 },
      { pluck: N.B3 },
      { melody: N.E4, pluck: N.G3, dur: 1.7 },
      { melody: N.D4, pluck: N.D3, dur: 1.8 },
      { melody: N.C4, pluck: N.C3, dur: 2.6 },
      { pluck: N.G3 },
      { pluck: N.E4 },
      {},
    ],
  },

  // ⭐ 4. 中国跳棋专属配乐：《六芒星跃》
  // 晶莹云锣编钟 + 轻柔扬琴慢板，清朗明快而不赶拍。
  board_checkers: {
    bpm: 76,
    lead: 'chime',
    pluck: 'yangqin',
    steps: [
      { melody: N.G5, pluck: N.G4, bass: N.G3, drum: 'bell', dur: 1.9 },
      { pluck: N.B4 },
      { melody: N.E5, pluck: N.D5, dur: 1.7 },
      { melody: N.G5, pluck: N.B4, dur: 1.7 },
      { melody: N.A5, pluck: N.C4, dur: 2.0 },
      { pluck: N.G4 },
      { melody: N.E5, pluck: N.C5, dur: 1.7 },
      { melody: N.D5, pluck: N.G4, dur: 1.8 },
      { melody: N.B4, pluck: N.E4, drum: 'bell', dur: 1.9 },
      { pluck: N.B4 },
      { melody: N.D5, pluck: N.G4, dur: 1.6 },
      { melody: N.E5, pluck: N.D5, dur: 1.8 },
      { melody: N.G5, pluck: N.D4, dur: 2.0 },
      { pluck: N.A4 },
      { melody: N.A5, pluck: N.D5, dur: 2.0 },
      {},
      { melody: N.G5, pluck: N.G3, drum: 'bell', dur: 1.9 },
      { pluck: N.D4 },
      { melody: N.B5, pluck: N.G4, dur: 1.8 },
      { melody: N.A5, pluck: N.B4, dur: 1.8 },
      { melody: N.G5, pluck: N.E4, dur: 1.9 },
      { pluck: N.B4 },
      { melody: N.E5, pluck: N.E5, dur: 1.7 },
      { melody: N.D5, pluck: N.B4, dur: 1.7 },
      { melody: N.E5, pluck: N.C4, drum: 'bell', dur: 1.9 },
      { pluck: N.G4 },
      { melody: N.D5, pluck: N.D4, dur: 1.7 },
      { melody: N.B4, pluck: N.A4, dur: 1.7 },
      { melody: N.G4, pluck: N.G3, dur: 2.4 },
      { pluck: N.D4 },
      { pluck: N.G4 },
      {},
    ],
  },

  // 🃏 5. 欢乐斗地主专属配乐：《金殿欢歌》
  // 悠然愉悦 D 宫竹笛 + 古筝，朗润欢快绝不急促。
  board_doudizhu: {
    bpm: 82,
    lead: 'flute',
    pluck: 'guzheng',
    steps: [
      { melody: N.A4, pluck: N.D4, bass: N.D3, drum: 'wood', dur: 1.7 },
      { pluck: N.A4 },
      { melody: N.B4, pluck: N.D5, dur: 1.6 },
      { melody: N.D5, pluck: N.A4, dur: 1.8 },
      { melody: N.Fs5, pluck: N.G3, drum: 'bell', dur: 1.9 },
      { pluck: N.D4 },
      { melody: N.E5, pluck: N.G4, dur: 1.6 },
      { melody: N.D5, pluck: N.D4, dur: 1.7 },
      { melody: N.B4, pluck: N.A3, drum: 'wood', dur: 1.8 },
      { pluck: N.E4 },
      { melody: N.D5, pluck: N.A4, dur: 1.6 },
      { melody: N.B4, pluck: N.E4, dur: 1.6 },
      { melody: N.A4, pluck: N.D3, dur: 2.0 },
      { pluck: N.A3 },
      { melody: N.Fs4, pluck: N.D4, dur: 1.8 },
      {},
      { melody: N.E5, pluck: N.G3, bass: N.G3, dur: 1.8 },
      { pluck: N.D4 },
      { melody: N.Fs5, pluck: N.G4, dur: 1.6 },
      { melody: N.A5, pluck: N.B4, drum: 'bell', dur: 2.0 },
      { melody: N.Fs5, pluck: N.D3, dur: 1.8 },
      { pluck: N.A3 },
      { melody: N.E5, pluck: N.D4, dur: 1.6 },
      { melody: N.D5, pluck: N.Fs4, dur: 1.7 },
      { melody: N.E5, pluck: N.A3, drum: 'wood', dur: 1.8 },
      { pluck: N.E4 },
      { melody: N.D5, pluck: N.A4, dur: 1.6 },
      { melody: N.B4, pluck: N.E4, dur: 1.6 },
      { melody: N.A4, pluck: N.D3, bass: N.D3, dur: 1.8 },
      { melody: N.Fs4, pluck: N.A3, dur: 1.7 },
      { melody: N.D4, pluck: N.D4, drum: 'bell', dur: 2.4 },
      {},
    ],
  },

  // 🎱 7. 3D 星河台球专属配乐：《星河开杆》
  // 轻快 D 宫琵琶 + 竹笛，电子古韵律动
  board_billiards: {
    bpm: 92,
    lead: 'dizi_folk',
    pluck: 'pipa',
    steps: [
      { melody: N.D5, pluck: N.D3, bass: N.D3, drum: 'clack', dur: 1.2 },
      { pluck: N.A3 },
      { melody: N.Fs5, pluck: N.D4, dur: 1.1 },
      { melody: N.E5, pluck: N.A3, drum: 'wood', dur: 1.1 },
      { melody: N.D5, pluck: N.G3, bass: N.G3, dur: 1.2 },
      { pluck: N.D4 },
      { melody: N.B4, pluck: N.G4, dur: 1.1 },
      { melody: N.A4, pluck: N.D4, drum: 'clack', dur: 1.2 },
      { melody: N.B4, pluck: N.E3, bass: N.E3, dur: 1.2 },
      { pluck: N.B3 },
      { melody: N.D5, pluck: N.E4, dur: 1.1 },
      { melody: N.E5, pluck: N.B3, drum: 'wood', dur: 1.1 },
      { melody: N.Fs5, pluck: N.A3, bass: N.A3, dur: 1.4 },
      { pluck: N.E4 },
      { melody: N.E5, pluck: N.A4, dur: 1.1 },
      { melody: N.D5, pluck: N.D3, drum: 'bell', dur: 1.8 },
    ],
  },

  // 🀄 6. 大众国标麻将专属配乐：《雀阁茗香》
  // 温婉松弛 F 宫曲笛 + 中阮慢摇，品茗搓麻最惬意。
  board_mahjong: {
    bpm: 74,
    lead: 'flute',
    pluck: 'ruan',
    steps: [
      { melody: N.C5, pluck: N.F3, bass: N.F3, drum: 'bell', dur: 1.9 },
      { pluck: N.C4 },
      { melody: N.D5, pluck: N.F4, dur: 1.7 },
      { melody: N.C5, pluck: N.C4, dur: 1.8 },
      { melody: N.A4, pluck: N.D3, dur: 1.9 },
      { pluck: N.A3 },
      { melody: N.G4, pluck: N.D4, dur: 1.7 },
      { melody: N.A4, pluck: N.A3, dur: 1.8 },
      { melody: N.C5, pluck: N.G3, drum: 'wood', dur: 1.9 },
      { pluck: N.D4 },
      { melody: N.D5, pluck: N.G4, dur: 1.7 },
      { melody: N.C5, pluck: N.D4, dur: 1.8 },
      { melody: N.A4, pluck: N.C3, dur: 2.1 },
      { pluck: N.G3 },
      { pluck: N.C4 },
      {},
      { melody: N.F5, pluck: N.Bb3, dur: 1.9 },
      { pluck: N.F4 },
      { melody: N.D5, pluck: N.C4, dur: 1.7 },
      { melody: N.C5, pluck: N.F4, dur: 1.8 },
      { melody: N.D5, pluck: N.D3, drum: 'bell', dur: 1.9 },
      { pluck: N.A3 },
      { melody: N.A4, pluck: N.D4, dur: 1.7 },
      { melody: N.G4, pluck: N.A3, dur: 1.8 },
      { melody: N.F4, pluck: N.G3, dur: 1.8 },
      { pluck: N.D4 },
      { melody: N.G4, pluck: N.C4, dur: 1.7 },
      { melody: N.A4, pluck: N.G3, dur: 1.7 },
      { melody: N.F4, pluck: N.F3, bass: N.F3, drum: 'bell', dur: 2.5 },
      { pluck: N.C4 },
      { pluck: N.F4 },
      {},
    ],
  },
};

export function getBgmSceneDuration(scene: BgmScene): number {
  const pattern = PATTERNS[scene];
  return pattern.steps.length * (30 / pattern.bpm);
}

const MARBLE_SCALE = [N.D5, N.E5, N.Fs5, N.A5, N.B5, N.D6, N.E6, N.G6];

/**
 * 国风多调式程序化 BGM + 3D 棋牌/战斗拟真音效引擎：
 * - 采用 WebAudio 硬件时钟前瞻排程（Lookahead Scheduler），手机掉帧亦零节拍抖动
 * - 内置竹笛、洞箫、古筝、古琴、琵琶、中阮、扬琴、编钟云锣与堂鼓檀板合成器，零外部音频体积负担
 * - 全部瞬态 AudioNode 播放结束自动 disconnect，长时挂机零内存累积
 */
export class GuofengBgmEngine {
  private ctx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private outputBus: DynamicsCompressorNode | null = null;
  private reverb: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;
  private timer: number | null = null;
  private stepIdx = 0;
  private nextNoteTime = 0;

  public scene: BgmScene = 'day';
  public bgmEnabled = true;
  public sfxEnabled = true;
  public bgmVolume = 0.26;
  public sfxVolume = 0.44;
  private duckFactor = 1.0;

  private unlocked = false;
  private platform: PlatformAdapter;
  private unbindVisibility: () => void;

  constructor(platform: PlatformAdapter = createBrowserPlatformAdapter()) {
    this.platform = platform;
    this.unbindVisibility = this.platform.onVisibilityChange((hidden) => {
      if (!this.ctx) return;
      if (hidden) {
        this.stopLoop();
        this.ctx.suspend().catch(() => {});
      } else if (this.bgmEnabled || this.sfxEnabled) {
        this.ctx.resume().catch(() => {});
        if (this.bgmEnabled) {
          this.nextNoteTime = this.ctx.currentTime + 0.05;
          this.startLoop();
        }
      }
    });
  }

  getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  getSceneLabel(): string {
    return BGM_SCENE_LABELS[this.scene] ?? '国风丝竹';
  }

  unlock(): AudioContext | null {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
      if (this.bgmEnabled && this.timer === null && !this.platform.isHidden()) {
        this.startLoop();
      }
      return this.ctx;
    }
    const ctx = this.platform.createAudioContext();
    if (!ctx) return null;

    this.ctx = ctx;
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {});
    }
    this.outputBus = this.ctx.createDynamicsCompressor();
    this.outputBus.threshold.value = -18;
    this.outputBus.knee.value = 18;
    this.outputBus.ratio.value = 3;
    this.outputBus.attack.value = 0.012;
    this.outputBus.release.value = 0.24;
    this.outputBus.connect(this.ctx.destination);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = this.bgmEnabled ? this.bgmVolume * this.duckFactor : 0;
    this.bgmGain.connect(this.outputBus);

    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this.createReverbImpulse(this.ctx, 1.65, 2.7);
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = PATTERNS[this.scene].reverb ?? 0.12;
    this.bgmGain.connect(this.reverb);
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.outputBus);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxEnabled ? this.sfxVolume : 0;
    this.sfxGain.connect(this.outputBus);

    this.unlocked = true;
    this.nextNoteTime = this.ctx.currentTime + 0.04;
    this.startLoop();
    return this.ctx;
  }

  setScene(next: BgmScene) {
    if (this.scene === next) return;
    this.scene = next;
    this.stepIdx = 0;
    if (this.unlocked && this.ctx) {
      // 平滑淡变切换曲风，避免切歌爆音
      if (this.bgmGain && this.bgmEnabled) {
        const now = this.ctx.currentTime;
        const target = this.bgmVolume * this.duckFactor;
        this.bgmGain.gain.cancelScheduledValues(now);
        this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
        this.bgmGain.gain.linearRampToValueAtTime(Math.min(0.018, target * 0.12), now + 0.12);
        this.bgmGain.gain.setTargetAtTime(target, now + 0.26, 0.18);
      }
      if (this.reverbGain) {
        this.reverbGain.gain.setTargetAtTime(PATTERNS[next].reverb ?? 0.12, this.ctx.currentTime, 0.18);
      }
      this.nextNoteTime = this.ctx.currentTime + 0.28;
      this.startLoop();
    }
  }

  toggleBgm(): boolean {
    this.bgmEnabled = !this.bgmEnabled;
    if (this.bgmEnabled && this.ctx && this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    if (this.bgmGain && this.ctx) {
      if (this.bgmEnabled) {
        this.nextNoteTime = this.ctx.currentTime + 0.04;
        this.startLoop();
      } else {
        this.stopLoop();
      }
      this.bgmGain.gain.setTargetAtTime(
        this.bgmEnabled ? this.bgmVolume * this.duckFactor : 0,
        this.ctx.currentTime,
        0.08,
      );
    }
    return this.bgmEnabled;
  }

  toggleSfx(): boolean {
    this.sfxEnabled = !this.sfxEnabled;
    if (this.sfxEnabled && this.ctx && this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxEnabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.05);
    }
    return this.sfxEnabled;
  }

  setBgmVolume(vol: number) {
    this.bgmVolume = Math.max(0, Math.min(1, vol));
    if (this.bgmGain && this.ctx && this.bgmEnabled) {
      this.bgmGain.gain.setTargetAtTime(this.bgmVolume * this.duckFactor, this.ctx.currentTime, 0.05);
    }
  }

  setDuckFactor(factor: number) {
    this.duckFactor = Math.max(0.2, Math.min(1, factor));
    if (this.bgmGain && this.ctx && this.bgmEnabled) {
      this.bgmGain.gain.setTargetAtTime(this.bgmVolume * this.duckFactor, this.ctx.currentTime, 0.12);
    }
  }

  private stopLoop() {
    if (this.timer !== null) {
      this.platform.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private startLoop() {
    this.stopLoop();
    if (!this.bgmEnabled || this.platform.isHidden()) return;
    // 50ms 轻量前瞻时钟巡检，提前 140ms 排程到 WebAudio 硬件线程，手机低帧率下依然零卡顿、零抢拍
    this.timer = this.platform.setInterval(() => {
      if (!this.ctx || !this.bgmGain || !this.bgmEnabled || this.platform.isHidden()) return;
      if (this.ctx.state !== 'running') return;

      const pattern = PATTERNS[this.scene];
      const stepSec = (60 / pattern.bpm) * 0.5; // 八分音符基准步长
      const now = this.ctx.currentTime;
      if (this.nextNoteTime < now - 0.24 || this.nextNoteTime > now + 1.5) {
        this.nextNoteTime = now + 0.02;
      }

      let guard = 0;
      while (this.nextNoteTime < now + 0.14 && guard < 4) {
        const step = pattern.steps[this.stepIdx % pattern.steps.length];
        this.stepIdx++;
        this.scheduleStep(pattern, step, this.nextNoteTime, stepSec);
        this.nextNoteTime += stepSec;
        guard++;
      }
    }, 50);
  }

  private scheduleStep(spec: PatternSpec, step: NoteStep, when: number, stepSec: number) {
    const localStep = this.stepIdx - 1;
    const phraseLength = spec.steps.length;
    const cycle = Math.floor(localStep / phraseLength);
    const phraseBeat = localStep % 16;
    const accent = phraseBeat === 0 ? 1.0 : phraseBeat % 4 === 0 ? 0.9 : 0.82;
    const isDaminghuMain = this.scene === 'day';
    const expression = step.velocity ?? 0.84;
    const leadDrift = isDaminghuMain ? (this.performanceVariation(localStep, 17) - 0.5) * 0.022 : 0;
    const pluckDrift = isDaminghuMain ? (this.performanceVariation(localStep, 41) - 0.5) * 0.014 : 0;
    const leadWhen = Math.max(this.ctx?.currentTime ?? 0, when + (step.delay ?? 0) + leadDrift);
    const pluckWhen = Math.max(this.ctx?.currentTime ?? 0, when + (step.delay ?? 0) + pluckDrift);

    if (step.bass) {
      this.playPluck(
        'guqin',
        step.bass,
        pluckWhen,
        0.12 * expression * (spec.pluckGain ?? 1),
      );
    }
    if (step.pluck) {
      const phrasePulse = isDaminghuMain
        ? 0.94 + this.performanceVariation(localStep, 73) * 0.1
        : 1;
      this.playPluck(
        spec.pluck,
        step.pluck,
        pluckWhen,
        accent * expression * phrasePulse * (spec.pluckGain ?? 1),
      );
    }
    if (step.melody) {
      const noteDur = stepSec * (step.dur ?? 1.35);
      const variation = isDaminghuMain
        ? 0.96 + this.performanceVariation(localStep, 103) * 0.08
        : cycle % 4 === 3 && phraseBeat % 2 === 1 ? 0.94 : 1;
      this.playLead(
        spec.lead,
        step.melody,
        leadWhen,
        noteDur,
        expression * (spec.leadGain ?? 1) * variation,
      );
      if (isDaminghuMain && Math.floor(localStep / 16) % 4 === 1 && localStep % 16 === 14) {
        this.playPluck('guqin', step.melody / 2, leadWhen + noteDur * 0.42, 0.04);
      }
    }
    if (step.drum) {
      this.playDrum(step.drum, when);
    }
  }

  private performanceVariation(index: number, salt: number): number {
    let value = Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b);
    value ^= value >>> 15;
    value = Math.imul(value, 0xc2b2ae35);
    value ^= value >>> 13;
    return (value >>> 0) / 0xffffffff;
  }

  private autoDisconnect(osc: OscillatorNode, nodes: AudioNode[]) {
    osc.onended = () => {
      for (let i = 0; i < nodes.length; i++) {
        try {
          nodes[i].disconnect();
        } catch {
          // ignore already disconnected nodes
        }
      }
    };
  }

  private createReverbImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
      const data = impulse.getChannelData(channel);
      let seed = 0x12345678 ^ (channel * 0x9e3779b9);
      for (let i = 0; i < length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        const noise = (seed >>> 0) / 0xffffffff * 2 - 1;
        data[i] = noise * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  // 多音色弹拨乐器合成：古筝 / 古琴 / 琵琶 / 中阮 / 扬琴
  private playPluck(kind: PluckInstrument, freq: number, when: number, gainScale = 1.0) {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    const overtone = this.ctx.createOscillator();
    const overtoneGain = this.ctx.createGain();

    let decay = 0.68;
    let peak = 0.21 * gainScale;
    let attack = 0.01;

    if (kind === 'guqin') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.994, when);
      osc.frequency.exponentialRampToValueAtTime(freq, when + 0.07); // 古琴轻吟滑音
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1150, when);
      filter.frequency.exponentialRampToValueAtTime(320, when + 0.95);
      decay = 1.05;
      peak = 0.24 * gainScale;
      attack = 0.018;
    } else if (kind === 'pipa') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, when);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1950, when);
      filter.frequency.exponentialRampToValueAtTime(540, when + 0.36);
      decay = 0.48;
      peak = 0.17 * gainScale;
      attack = 0.006;
    } else if (kind === 'ruan') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, when);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1650, when);
      filter.frequency.exponentialRampToValueAtTime(480, when + 0.45);
      decay = 0.52;
      peak = 0.22 * gainScale;
      attack = 0.009;
    } else if (kind === 'yangqin') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, when);
      filter.type = 'highshelf';
      filter.frequency.setValueAtTime(1800, when);
      filter.gain.value = 4.5;
      decay = 0.58;
      peak = 0.18 * gainScale;
      attack = 0.004;
    } else {
      // guzheng
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, when);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2500, when);
      filter.frequency.exponentialRampToValueAtTime(520, when + 0.55);
      decay = 0.72;
      peak = 0.22 * gainScale;
      attack = 0.011;
    }

    gain.gain.setValueAtTime(0.0008, when);
    gain.gain.linearRampToValueAtTime(peak, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, when + decay);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * (kind === 'pipa' ? 3 : 2), when);
    overtoneGain.gain.setValueAtTime(0.0006, when);
    overtoneGain.gain.linearRampToValueAtTime(peak * (kind === 'guqin' ? 0.08 : 0.12), when + 0.003);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0006, when + decay * 0.48);

    osc.connect(filter);
    overtone.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain);
    this.autoDisconnect(osc, [osc, filter, gain]);
    this.autoDisconnect(overtone, [overtone, overtoneGain]);
    osc.start(when);
    overtone.start(when);
    osc.stop(when + decay + 0.03);
    overtone.stop(when + decay * 0.5);
  }

  // 多音色主旋律乐器合成：竹笛 / 洞箫 / 云锣编钟 / 欢快喜笛
  private playLead(kind: LeadInstrument, freq: number, when: number, durSec: number, gainScale = 1) {
    if (!this.ctx || !this.bgmGain) return;

    if (kind === 'chime') {
      // 晶莹编钟/云锣双泛音合成
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const g1 = this.ctx.createGain();
      const g2 = this.ctx.createGain();
      const len = Math.max(0.32, durSec * 1.5);

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, when);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2.0, when);

      g1.gain.setValueAtTime(0.0008, when);
      g1.gain.linearRampToValueAtTime(0.16 * gainScale, when + 0.008);
      g1.gain.exponentialRampToValueAtTime(0.0008, when + len);

      g2.gain.setValueAtTime(0.0008, when);
      g2.gain.linearRampToValueAtTime(0.055 * gainScale, when + 0.005);
      g2.gain.exponentialRampToValueAtTime(0.0008, when + len * 0.55);

      osc1.connect(g1);
      g1.connect(this.bgmGain);
      osc2.connect(g2);
      g2.connect(this.bgmGain);
      this.autoDisconnect(osc1, [osc1, g1]);
      this.autoDisconnect(osc2, [osc2, g2]);
      osc1.start(when);
      osc2.start(when);
      osc1.stop(when + len + 0.03);
      osc2.stop(when + len * 0.6 + 0.03);
      return;
    }

    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const len = Math.max(0.18, durSec);
    if (kind === 'xiao') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, when);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 2.1, when);
      lfo.frequency.value = 4.2;
      lfoGain.gain.value = freq * 0.0065;
      gain.gain.setValueAtTime(0.0008, when);
      gain.gain.linearRampToValueAtTime(0.17 * gainScale, when + Math.min(0.075, len * 0.3));
      gain.gain.exponentialRampToValueAtTime(0.0008, when + len);
    } else if (kind === 'dizi_folk') {
      // 欢庆喜笛：带微上滑倚音与清亮泛音
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.965, when);
      osc.frequency.exponentialRampToValueAtTime(freq, when + 0.022);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 3.4, when);
      lfo.frequency.value = 6.2;
      lfoGain.gain.value = freq * 0.009;
      gain.gain.setValueAtTime(0.0008, when);
      gain.gain.linearRampToValueAtTime(0.165 * gainScale, when + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, when + len * 0.92);
    } else {
      // flute
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, when);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3600, when);
      lfo.frequency.value = 5.2;
      lfoGain.gain.value = freq * 0.0075;
      gain.gain.setValueAtTime(0.0008, when);
      gain.gain.linearRampToValueAtTime(0.175 * gainScale, when + 0.038);
      gain.gain.exponentialRampToValueAtTime(0.0008, when + len);
    }

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain);
    this.autoDisconnect(osc, [osc, lfo, lfoGain, filter, gain]);
    osc.start(when);
    lfo.start(when);
    osc.stop(when + len + 0.03);
    lfo.stop(when + len + 0.03);
  }

  // 国风打击乐：堂鼓(low) / 木鱼竹梆(wood) / 檀板拍板(clack) / 清磬(bell)
  private playDrum(kind: DrumKind, when: number) {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    let stopAfter = 0.2;

    if (kind === 'low') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(112, when);
      osc.frequency.exponentialRampToValueAtTime(48, when + 0.18);
      gain.gain.setValueAtTime(0.13, when);
      gain.gain.exponentialRampToValueAtTime(0.001, when + 0.2);
      stopAfter = 0.22;
    } else if (kind === 'clack') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, when);
      osc.frequency.exponentialRampToValueAtTime(520, when + 0.036);
      gain.gain.setValueAtTime(0.045, when);
      gain.gain.exponentialRampToValueAtTime(0.001, when + 0.045);
      stopAfter = 0.055;
    } else if (kind === 'bell') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1567.98, when);
      gain.gain.setValueAtTime(0.052, when);
      gain.gain.exponentialRampToValueAtTime(0.0008, when + 0.72);
      stopAfter = 0.75;
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(640, when);
      osc.frequency.exponentialRampToValueAtTime(410, when + 0.052);
      gain.gain.setValueAtTime(0.068, when);
      gain.gain.exponentialRampToValueAtTime(0.001, when + 0.062);
      stopAfter = 0.075;
    }

    osc.connect(gain);
    gain.connect(this.bgmGain);
    this.autoDisconnect(osc, [osc, gain]);
    osc.start(when);
    osc.stop(when + stopAfter);
  }

  /**
   * 3D 棋牌专属拟真音效组（落玉石、叩檀木、翻兽牌、铜钲将军、玻璃珠逐阶连跳、甩扑克、搓象牙麻将、国风胜负结算）
   */
  playBoardSfx(kind: BoardSfxKind, stepIndex = 0) {
    if (!this.ctx || !this.sfxGain || !this.sfxEnabled) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;

    const fireTone = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      dur: number,
      vol: number,
      delay = 0,
    ) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, t);
      if (fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(24, fEnd), t + dur);
      }
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      osc.connect(g);
      g.connect(this.sfxGain);
      this.autoDisconnect(osc, [osc, g]);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    switch (kind) {
      case 'stone':
        // 五子棋云子落榧木盘：清越玉石高频微叩 + 木盘温润低频共鸣
        fireTone('sine', 1680, 1120, 0.055, 0.22);
        fireTone('triangle', 340, 175, 0.075, 0.16);
        break;
      case 'wood_move':
        // 象棋/暗棋檀木棋子落盘
        fireTone('triangle', 520, 210, 0.068, 0.24);
        fireTone('sine', 180, 88, 0.085, 0.18);
        break;
      case 'wood_capture':
        // 吃子重叩：干脆双响
        fireTone('triangle', 680, 240, 0.075, 0.28);
        fireTone('sine', 155, 62, 0.13, 0.28);
        fireTone('triangle', 920, 480, 0.05, 0.15, 0.028);
        break;
      case 'flip':
        // 狮虎兽盲牌空中翻转 + 落定
        fireTone('sine', 380, 760, 0.09, 0.14);
        fireTone('triangle', 560, 250, 0.065, 0.2, 0.085);
        break;
      case 'mutual':
        // 同级同归于尽双震
        fireTone('sawtooth', 320, 95, 0.18, 0.24);
        fireTone('triangle', 740, 260, 0.14, 0.22, 0.05);
        break;
      case 'check':
        // 中国象棋「将军！」威严铜钲警示
        fireTone('triangle', N.E5, N.E5 * 0.99, 0.36, 0.24);
        fireTone('sine', N.B5, N.B5, 0.28, 0.16, 0.035);
        fireTone('sine', 135, 52, 0.22, 0.26);
        break;
      case 'marble_hop': {
        // 中国跳棋玻璃弹珠逐跳音阶攀升（连跳越多音越清亮悦耳！）
        const pitch = MARBLE_SCALE[Math.min(MARBLE_SCALE.length - 1, Math.max(0, stepIndex))];
        fireTone('sine', pitch, pitch * 1.02, 0.13, 0.2);
        fireTone('sine', pitch * 2, pitch * 2, 0.07, 0.07);
        break;
      }
      case 'card_select':
        fireTone('triangle', 920, 1240, 0.038, 0.11);
        break;
      case 'card_play':
        fireTone('triangle', 620, 310, 0.075, 0.2);
        fireTone('sine', 1120, 680, 0.045, 0.12, 0.015);
        break;
      case 'bomb':
        // 斗地主炸弹 / 王炸震撼轰鸣 + 鎏金泛音
        fireTone('sawtooth', 180, 38, 0.38, 0.34);
        fireTone('sine', 96, 32, 0.42, 0.34);
        fireTone('triangle', N.A5, N.D6, 0.28, 0.2, 0.06);
        break;
      case 'tile_select':
        // 麻将象牙牌轻碰脆响
        fireTone('sine', 1420, 1060, 0.042, 0.15);
        break;
      case 'tile_discard':
        // 麻将打牌落绒布台
        fireTone('triangle', 1280, 640, 0.055, 0.22);
        fireTone('sine', 260, 130, 0.07, 0.16);
        break;
      case 'meld':
        // 吃 / 碰 / 杠双音提示
        fireTone('triangle', N.A4, N.A4, 0.12, 0.2);
        fireTone('triangle', N.E5, N.E5, 0.18, 0.22, 0.065);
        break;
      case 'ball_hit':
        // 台球球球相撞：清脆短促的树脂碰响
        fireTone('sine', 2100, 1500, 0.04, 0.2);
        fireTone('triangle', 780, 420, 0.05, 0.16);
        break;
      case 'ball_cushion':
        // 台球撞库：闷实的橡胶库边
        fireTone('triangle', 240, 110, 0.07, 0.2);
        break;
      case 'pocket':
        // 台球落袋：低沉咕咚 + 轻微回响
        fireTone('sine', 190, 70, 0.16, 0.26);
        fireTone('triangle', 520, 260, 0.1, 0.1, 0.05);
        break;
      case 'win':
        // 胜利国风编钟五声凯旋琶音
        [N.D5, N.Fs5, N.A5, N.D6].forEach((f, idx) => {
          fireTone('triangle', f, f, 0.34, 0.22, idx * 0.075);
          fireTone('sine', f * 2, f * 2, 0.2, 0.07, idx * 0.075);
        });
        break;
      case 'lose':
        // 惜败古琴低回叹息
        [N.A4, N.Fs4, N.E4, N.D4].forEach((f, idx) => {
          fireTone('triangle', f, f * 0.98, 0.32, 0.16, idx * 0.095);
        });
        break;
      case 'draw':
        // 和棋 / 流局清雅钟磬双音
        fireTone('sine', N.A4, N.A4, 0.36, 0.18);
        fireTone('sine', N.E5, N.E5, 0.42, 0.16, 0.11);
        break;
    }
  }

  playWeaponFire(kind: 'spring_blaster' | 'lotus_mortar' | 'quehua_bow') {
    if (!this.ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (kind === 'spring_blaster') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    } else if (kind === 'lotus_mortar') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.22);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.14);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    }
    osc.connect(g);
    g.connect(this.sfxGain);
    this.autoDisconnect(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playHit(eliminated = false) {
    if (!this.ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;
    const freqs = eliminated ? [587.33, 880, 1174.66] : [520];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.055);
      g.gain.setValueAtTime(0.22, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.22);
      osc.connect(g);
      g.connect(this.sfxGain);
      this.autoDisconnect(osc, [osc, g]);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.24);
    });
  }

  playPlayerHurt() {
    if (!this.ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.sfxGain);
    this.autoDisconnect(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playUiClick() {
    if (!this.ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.04);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.sfxGain);
    this.autoDisconnect(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  dispose() {
    if (this.timer !== null) {
      this.platform.clearInterval(this.timer);
      this.timer = null;
    }
    this.unbindVisibility();
    this.reverb?.disconnect();
    this.reverbGain?.disconnect();
    this.outputBus?.disconnect();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.reverb = null;
    this.reverbGain = null;
    this.outputBus = null;
  }
}

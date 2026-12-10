/**
 * 轻量游戏主入口导出：仅包含 3D 场景与引擎主类，避免通过根桶文件把 7 款棋牌纯逻辑引擎同步拉入首屏 chunk。
 */
export {
  DamingLakeGame,
  type GameCallbacks,
  type DamingLakeGameOptions,
  type GameInitProgress,
} from './DamingLakeGame';

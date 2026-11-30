import type { PoetryShowPlugin } from './PoetryTheaterManager';

type ShowLoader = () => Promise<PoetryShowPlugin>;

/**
 * 诗词歌赋剧目插件注册表（懒加载，零耦合）：
 * 以后每新增一首诗词演绎，只需在 shows/ 下新建文件并在此注册一行即可。
 */
export const POETRY_SHOW_REGISTRY: Record<string, ShowLoader> = {
  rumengling: async () => (await import('./shows/rumengling')).rumenglingShow,
};

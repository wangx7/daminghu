import type { BoardGameKind } from '@daminghu/shared';
import type { ITabletop3DGame, TabletopCallbacks } from './types';

export type TabletopFactory = (kind: BoardGameKind, callbacks: TabletopCallbacks) => ITabletop3DGame;

const factoryPromises = new Map<BoardGameKind, Promise<TabletopFactory>>();

function createSingleGameFactory(
  expectedKind: BoardGameKind,
  ctor: new (callbacks: TabletopCallbacks) => ITabletop3DGame,
): TabletopFactory {
  return (kind, callbacks) => {
    if (kind !== expectedKind) {
      throw new Error(`Expected tabletop game "${expectedKind}", received "${kind}".`);
    }
    return new ctor(callbacks);
  };
}

export function loadTabletopFactory(kind: BoardGameKind): Promise<TabletopFactory> {
  const cached = factoryPromises.get(kind);
  if (cached) return cached;

  let promise: Promise<TabletopFactory>;
  switch (kind) {
    case 'jungle':
      promise = import('./jungleTable3D').then(
        ({ JungleTable3D }) => createSingleGameFactory('jungle', JungleTable3D),
      );
      break;
    case 'xiangqi':
      promise = import('./xiangqiTable3D').then(
        ({ XiangqiTable3D }) => createSingleGameFactory('xiangqi', XiangqiTable3D),
      );
      break;
    case 'gomoku':
      promise = import('./gomokuTable3D').then(
        ({ GomokuTable3D }) => createSingleGameFactory('gomoku', GomokuTable3D),
      );
      break;
    case 'checkers':
      promise = import('./checkersTable3D').then(
        ({ CheckersTable3D }) => createSingleGameFactory('checkers', CheckersTable3D),
      );
      break;
    case 'doudizhu':
      promise = import('./doudizhuTable3D').then(
        ({ DoudizhuTable3D }) => createSingleGameFactory('doudizhu', DoudizhuTable3D),
      );
      break;
    case 'mahjong':
      promise = import('./mahjongTable3D').then(
        ({ MahjongTable3D }) => createSingleGameFactory('mahjong', MahjongTable3D),
      );
      break;
    case 'billiards':
      promise = import('./billiardsTable3D').then(
        ({ BilliardsTable3D }) => createSingleGameFactory('billiards', BilliardsTable3D),
      );
      break;
  }

  factoryPromises.set(
    kind,
    promise.catch((error: unknown) => {
      factoryPromises.delete(kind);
      throw error;
    }),
  );
  return factoryPromises.get(kind)!;
}

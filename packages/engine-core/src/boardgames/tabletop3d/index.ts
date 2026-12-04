import type { BoardGameKind } from '@daminghu/shared';
import { BilliardsTable3D } from './billiardsTable3D';
import { CheckersTable3D } from './checkersTable3D';
import { DoudizhuTable3D } from './doudizhuTable3D';
import { GomokuTable3D } from './gomokuTable3D';
import { JungleTable3D } from './jungleTable3D';
import { MahjongTable3D } from './mahjongTable3D';
import { XiangqiTable3D } from './xiangqiTable3D';
import type { ITabletop3DGame, TabletopCallbacks } from './types';

export * from './types';

export function createTabletop3DGame(kind: BoardGameKind, callbacks: TabletopCallbacks): ITabletop3DGame {
  switch (kind) {
    case 'jungle':
      return new JungleTable3D(callbacks);
    case 'xiangqi':
      return new XiangqiTable3D(callbacks);
    case 'gomoku':
      return new GomokuTable3D(callbacks);
    case 'checkers':
      return new CheckersTable3D(callbacks);
    case 'doudizhu':
      return new DoudizhuTable3D(callbacks);
    case 'mahjong':
      return new MahjongTable3D(callbacks);
    case 'billiards':
      return new BilliardsTable3D(callbacks);
  }
}

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOARD_GAME_CATALOG,
  VALID_BOARD_GAMES,
  getMaxSeatsForBoardGame,
} from '../packages/shared/src/index.ts';
import { maskTableStateForSeat } from '../packages/engine-core/src/p2pRoomClient.ts';
import { HuxinMagicArena, HUXIN_ARENA_CENTER } from '../packages/engine-core/src/boardgames/huxinMagicArena.ts';
import { WorldCollider } from '../packages/engine-core/src/legacy/collider.js';
import {
  JUNGLE_COLS,
  JUNGLE_ROWS,
  applyJungleAction,
  applyJungleFlip,
  applyJungleMove,
  createJungleState,
  getJunglePieceMoves,
  pickJungleAiAction,
  resolveJungleCombat,
} from '../packages/engine-core/src/boardgames/engines/jungleEngine.ts';
import {
  createXiangqiState,
  getXiangqiLegalMoves,
  applyXiangqiMove,
  pickXiangqiAiMove,
  undoXiangqiMove,
  isSideInCheck,
} from '../packages/engine-core/src/boardgames/engines/xiangqiEngine.ts';
import {
  createGomokuState,
  applyGomokuMove,
  undoGomokuMove,
  pickGomokuAiMove,
} from '../packages/engine-core/src/boardgames/engines/gomokuEngine.ts';
import {
  CHECKERS_HOLES,
  createCheckersState,
  getCheckersLegalMoves,
  applyCheckersMove,
  pickCheckersAiMove,
} from '../packages/engine-core/src/boardgames/engines/checkersEngine.ts';
import {
  createDdzState,
  classifyDoudizhuHand,
  canBeatDoudizhu,
  applyDdzBid,
  applyDdzPlay,
  findDoudizhuHints,
  pickDdzAiPlay,
  createDdzDeck,
} from '../packages/engine-core/src/boardgames/engines/doudizhuEngine.ts';
import {
  createMahjongState,
  canMahjongHu,
  evaluateMahjongFans,
  getMahjongTingList,
  getSelfTurnActions,
  applyMahjongZimo,
  applyMahjongDiscard,
  applyMahjongHumanClaim,
  pickMahjongAiDiscard,
} from '../packages/engine-core/src/boardgames/engines/mahjongEngine.ts';
import { getAllJungleActions } from '../packages/engine-core/src/boardgames/engines/jungleEngine.ts';
import { createBilliardsState, pickBilliardsAiShot } from '../packages/engine-core/src/boardgames/engines/billiardsEngine.ts';
import { createTabletop3DGame } from '../packages/engine-core/src/boardgames/tabletop3d/index.ts';
import { SettlementStage3D } from '../packages/engine-core/src/boardgames/tabletop3d/settlementStage3D.ts';
import { GuofengBgmEngine, getBgmSceneDuration } from '../packages/engine-core/src/bgmEngine.ts';
import * as THREE from 'three';
import { createFakePlatform } from './helpers/fakePlatform.ts';

test('HuxinMagicArena & 6 board/card game engines: light-sweep transform, Jungle, Xiangqi, Gomoku, Checkers, Doudizhu, and 136-tile Mahjong', async () => {
  assert.equal(BOARD_GAME_CATALOG.length, 7);

  // 1) 湖心岛星核魔方与全岛流光变身系统
  const scene = new THREE.Scene();
  const collider = new WorldCollider();
  const arena = new HuxinMagicArena(scene, null, collider);
  assert.equal(collider.isSolidInStaticStructures(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 0.5, HUXIN_ARENA_CENTER.z), true);
  assert.equal(
    collider.isSolidInStaticStructures(
      HUXIN_ARENA_CENTER.x - 3.95,
      HUXIN_ARENA_CENTER.y + 0.3,
      HUXIN_ARENA_CENTER.z,
    ),
    true,
  );
  assert.equal(collider.isSolidInStaticStructures(HUXIN_ARENA_CENTER.x + 3, HUXIN_ARENA_CENTER.y + 0.5, HUXIN_ARENA_CENTER.z), false);
  assert.equal(arena.seats.length, 6);
  assert.equal(arena.isPlayerNear(HUXIN_ARENA_CENTER.x + 2, HUXIN_ARENA_CENTER.y, HUXIN_ARENA_CENTER.z), true);
  const testCam = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 1000);
  arena.enterTableSession();
  assert.equal(arena.stage, 'cube');
  assert.equal(arena.updateTabletopCamera(testCam, 0.016, 16 / 9), true);
  for (const g of BOARD_GAME_CATALOG) {
    arena.launchGameOnTable(g.id);
    assert.equal(arena.activeTheme, g.id);
    assert.equal(arena.transforming, true);
    assert.equal(arena.stage, 'transforming');
    assert.ok((arena.getHudSnapshot().loadingProgress ?? 0) >= 18, `${g.id}: loading progress starts visibly`);
    if (g.id === 'xiangqi') {
      let holoSprites = 0;
      arena.group.traverse((object) => {
        if (object instanceof THREE.Sprite && object.userData.noStaticBatch) holoSprites++;
      });
      assert.ok(holoSprites > 0, 'Xiangqi holo banners must billboard to the active camera');
    }
    await new Promise((r) => setTimeout(r, 10));
    for (let i = 0; i < 36; i++) arena.update(0.05, i * 0.05);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(arena.transforming, false);
    assert.equal(arena.stage, 'playing');
    assert.equal(arena.getHudSnapshot().activeGame, g.id);
    assert.equal(arena.updateTabletopCamera(testCam, 0.016, 16 / 9), true);
    assert.equal(arena.updateTabletopCamera(testCam, 0.016, 390 / 844), true);
    // 验证环视镜头时主角绝不消失（圆凳不空置！）
    assert.equal(arena.shouldHideLocalAvatarBody(), true);
    arena.orbitCamera(140, 0);
    assert.equal(arena.shouldHideLocalAvatarBody(), false);
    // 验证自由围观视角
    arena.enterSpectatorSession();
    assert.equal(arena.stage, 'spectating');
    assert.equal(arena.shouldHideLocalAvatarBody(), false);
  }
  arena.leaveTableSession();
  assert.equal(arena.stage, 'idle');
  arena.triggerTransform(null, false);
  assert.equal(arena.activeTheme, null);
  arena.dispose();

  // 2) 🦁 狮虎兽（4×4 十六格盲牌翻面斗兽暗棋）：全暗开局、首翻定色、暗牌阻挡、鼠吃象、同级同归于尽！
  const jgInit = createJungleState();
  assert.equal(JUNGLE_ROWS, 4);
  assert.equal(JUNGLE_COLS, 4);
  assert.deepEqual(jgInit.seatSides, [null, null]);
  let darkCnt = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (jgInit.board[r][c] && !jgInit.board[r][c]!.revealed) darkCnt++;
    }
  }
  assert.equal(darkCnt, 16, 'All 16 beast blocks must start face-down');

  const jgFlipped = applyJungleFlip(jgInit, 0, 0)!;
  assert.ok(jgFlipped && jgFlipped.board[0][0]?.revealed === true);
  assert.equal(jgFlipped.seatSides[0], jgFlipped.board[0][0]!.side);
  assert.equal(jgFlipped.seatSides[1], jgFlipped.board[0][0]!.side === 'red' ? 'blue' : 'red');

  // 相克与同归于尽判定
  assert.equal(resolveJungleCombat(1, 8), 'capture', 'Mouse (1) must eat Elephant (8)');
  assert.equal(resolveJungleCombat(8, 1), 'illegal', 'Elephant (8) must NOT eat Mouse (1)');
  assert.equal(resolveJungleCombat(7, 7), 'mutual', 'Same rank Lions (7 vs 7) must mutually perish');

  const jgCustom = createJungleState();
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) jgCustom.board[r][c] = null;
  jgCustom.turnSeat = 0;
  jgCustom.seatSides = ['red', 'blue'];
  jgCustom.board[1][1] = { id: 1, side: 'red', rank: 1, revealed: true }; // 红鼠
  jgCustom.board[1][2] = { id: 2, side: 'blue', rank: 8, revealed: true }; // 蓝象（可吃）
  jgCustom.board[0][1] = { id: 3, side: 'blue', rank: 2, revealed: false }; // 未翻暗牌（阻挡不可盲吃）
  jgCustom.board[2][1] = { id: 4, side: 'blue', rank: 1, revealed: true }; // 蓝鼠（同级同归于尽）
  const ratMoves = getJunglePieceMoves(jgCustom, 1, 1);
  assert.ok(ratMoves.some((m) => m.toR === 1 && m.toC === 2 && m.outcome === 'capture'), 'Revealed mouse eats revealed elephant');
  assert.equal(ratMoves.some((m) => m.toR === 0 && m.toC === 1), false, 'Dark tile must block movement & blind capture');
  assert.ok(ratMoves.some((m) => m.toR === 2 && m.toC === 1 && m.outcome === 'mutual'), 'Equal rank mouse triggers mutual destruction');

  const afterMutual = applyJungleMove(jgCustom, 1, 1, 2, 1)!;
  assert.equal(afterMutual.board[1][1], null);
  assert.equal(afterMutual.board[2][1], null);
  assert.equal(afterMutual.deadRed.includes(1) && afterMutual.deadBlue.includes(1), true);

  const jgAi = pickJungleAiAction(jgInit);
  assert.ok(jgAi && applyJungleAction(jgInit, jgAi));

  // 3) ♟️ 中国象棋：炮隔山打子 & 蹩马腿 & AI 合法走子
  const xq = createXiangqiState();
  const horseOpen = getXiangqiLegalMoves(xq, 9, 1);
  assert.equal(horseOpen.length, 2, 'Initial horse has exactly 2 legal moves');
  const xqAfterCannon = applyXiangqiMove(xq, 7, 1, 7, 4); // 红炮平中路
  assert.ok(xqAfterCannon && xqAfterCannon.turn === 'black');
  const xqAi = pickXiangqiAiMove(xqAfterCannon!);
  assert.ok(xqAi && applyXiangqiMove(xqAfterCannon!, xqAi.fromR, xqAi.fromC, xqAi.toR, xqAi.toC));

  // 4) ⚫ 五子棋：五连准确判胜 + AI 必堵四连
  let gm = createGomokuState(15);
  for (let i = 0; i < 4; i++) {
    gm = applyGomokuMove(gm, 7, 3 + i)!; // 黑
    gm = applyGomokuMove(gm, 0, i)!;     // 白
  }
  const gmWin = applyGomokuMove(gm, 7, 7)!;
  assert.equal(gmWin.winner, 'black');
  assert.equal(gmWin.winLine.length, 5);
  assert.ok(pickGomokuAiMove(createGomokuState(15)));

  // 5) ⭐ 中国跳棋：标准 121 孔六角星盘 & 连续多跳路径 & AI
  assert.equal(CHECKERS_HOLES.length, 121, 'Chinese Checkers board must have exact 121 star holes');
  const ck = createCheckersState(2);
  const ckAi = pickCheckersAiMove(ck);
  assert.ok(ckAi && applyCheckersMove(ck, ckAi.fromId, ckAi.toId));

  // 6) 🃏 斗地主：54 张牌、顺子/炸弹/王炸牌型判定 & 叫分出牌闭环
  const deck = createDdzDeck();
  assert.equal(deck.length, 54);
  const rocket = classifyDoudizhuHand([deck[52], deck[53]]);
  assert.equal(rocket?.type, 'rocket');
  const bomb3 = classifyDoudizhuHand([deck[0], deck[1], deck[2], deck[3]]);
  assert.equal(bomb3?.type, 'bomb');
  assert.equal(canBeatDoudizhu(rocket!, bomb3!), true);
  assert.equal(canBeatDoudizhu(bomb3!, rocket!), false);
  let ddz = createDdzState(42);
  ddz = applyDdzBid(ddz, 0, 3)!;
  assert.equal(ddz.phase, 'playing');
  assert.equal(ddz.landlord, 0);
  assert.equal(ddz.hands[0].length, 20);
  const hints = findDoudizhuHints(ddz.hands[0], null);
  assert.ok(hints.length > 0);
  ddz = applyDdzPlay(ddz, 0, hints[0].map((c) => c.id))!;
  const aiCards = pickDdzAiPlay(ddz, ddz.turn);
  assert.ok(applyDdzPlay(ddz, ddz.turn, aiCards));

  // 7) 🀄 136 张大众国标麻将：清一色/七小对/胡牌判定/听牌提示/打牌循环
  const mj = createMahjongState(99);
  assert.equal(mj.hands[0].length, 14);
  assert.equal(mj.wall.length, 136 - 53);
  const pureWanHu = [0, 1, 2, 3, 4, 5, 6, 7, 8, 2, 2, 2, 4, 4];
  assert.equal(canMahjongHu(pureWanHu, 0), true);
  const fanRes = evaluateMahjongFans(pureWanHu, [], true, false, false);
  assert.ok(fanRes.fans.some((f) => f.name === '清一色'), 'Must recognize 清一色');
  assert.ok(fanRes.fans.some((f) => f.name === '一条龙'), 'Must recognize 一条龙');
  const sevenPairs = [0, 0, 2, 2, 5, 5, 10, 10, 19, 19, 27, 27, 31, 31];
  assert.equal(canMahjongHu(sevenPairs, 0), true);
  assert.ok(evaluateMahjongFans(sevenPairs, [], false, false, false).fans.some((f) => f.name === '七小对'));
  const tingList = getMahjongTingList([0, 1, 2, 3, 4, 5, 6, 7, 8, 2, 2, 2, 4], [], new Int8Array(34));
  assert.ok(tingList.some((x) => x.tile === 4 && x.remain === 4));
  const aiDiscard = pickMahjongAiDiscard(mj, 0);
  assert.ok(applyMahjongDiscard(mj, 0, aiDiscard));

  // 8) 🛡️ 联机同桌与围观防窥脱敏校验（盲牌/底牌/对手手牌/历史/刚摸牌零泄露）
  const maskedJg = maskTableStateForSeat('jungle', jgFlipped, 1) as typeof jgFlipped;
  assert.equal(maskedJg.board[0][0]?.rank, jgFlipped.board[0][0]?.rank, 'Revealed tile rank stays visible');
  assert.equal(maskedJg.board[1][1]?.rank, 1, 'Unrevealed blind tile rank is masked');
  assert.ok((maskedJg.board[1][1]?.id ?? 0) < 0, 'Unrevealed blind tile id must be masked to prevent identity leak');
  assert.deepEqual(maskedJg.history, [], 'Jungle history must be stripped so unrevealed tiles cannot be read');

  const maskedDdz = maskTableStateForSeat('doudizhu', ddz, 1) as typeof ddz;
  assert.equal(maskedDdz.hands[1][0].id, ddz.hands[1][0].id, 'Recipient sees own hand');
  assert.equal(maskedDdz.hands[0][0].label, '?', 'Opponent hand is masked');
  assert.equal(maskedDdz.hands[0].length, ddz.hands[0].length, 'Opponent card count is preserved');

  const mjWithSecret = {
    ...mj,
    turn: 0,
    lastDrawnTile: 27,
    claimSeat: null,
    pendingClaims: ['hu'],
    melds: [
      [{ type: 'kong_an', tiles: [12, 12, 12, 12] }],
      [],
      [],
      [],
    ],
  };
  const maskedMjSpectator = maskTableStateForSeat('mahjong', mjWithSecret, -1) as typeof mjWithSecret;
  assert.equal(maskedMjSpectator.hands[0].length, 14, 'Spectator sees exact tile count');
  assert.ok(maskedMjSpectator.hands[0].every((t) => t === 0), 'Spectator cannot peek private tiles');
  assert.equal(maskedMjSpectator.lastDrawnTile, null, 'Opponent lastDrawnTile must be masked');
  assert.deepEqual(maskedMjSpectator.melds[0][0].tiles, [0, 0, 0, 0], 'Concealed kong tiles must be masked');
  const maskedMjSeat0 = maskTableStateForSeat('mahjong', mjWithSecret, 0) as typeof mjWithSecret;
  assert.equal(maskedMjSeat0.lastDrawnTile, 27, 'Active turn player keeps own lastDrawnTile');
  assert.deepEqual(maskedMjSeat0.pendingClaims, [], 'null claimSeat must not match seat 0');

  // 9) 棋牌目录与联机白名单/座位数严格同步（含第 7 款台球）
  assert.equal(VALID_BOARD_GAMES.size, BOARD_GAME_CATALOG.length);
  for (const g of BOARD_GAME_CATALOG) {
    assert.equal(VALID_BOARD_GAMES.has(g.id), true, `${g.id} must be in VALID_BOARD_GAMES`);
    assert.equal(getMaxSeatsForBoardGame(g.id), g.maxPlayers, `${g.id} seat limit must match catalog`);
  }
  assert.equal(getMaxSeatsForBoardGame('billiards'), 2);
});

test('boardgames polish: 6 dedicated BGM scenes, frustum-fit portrait camera, Checkers magnetic snap, Doudizhu redeal & 4P Mahjong claim priority', () => {
  // 1) 6 款棋牌专属国风音乐场景与音频引擎排程安全
  const { platform } = createFakePlatform();
  const bgm = new GuofengBgmEngine(platform);
  assert.ok(getBgmSceneDuration('day') >= 180, 'Daming Lake main theme needs a long-form structure');
  assert.ok(getBgmSceneDuration('day') < 200, 'Daming Lake main theme should stay in its intended three-minute arc');
  bgm.setScene('board_cube');
  assert.equal(bgm.scene, 'board_cube');
  for (const g of BOARD_GAME_CATALOG) {
    assert.ok(g.bgmScene.startsWith('board_'));
    assert.ok(g.bgmTitle.length > 0);
    bgm.setScene(g.bgmScene);
    assert.equal(bgm.scene, g.bgmScene);
  }
  bgm.playBoardSfx('marble_hop', 2);
  bgm.playBoardSfx('bomb');
  bgm.playBoardSfx('win');
  bgm.dispose();

  // 2) 手机竖屏 (390x844) vs 桌面横屏 (16:9) 精确视锥包络镜头拉距 & 缩放
  const scene = new THREE.Scene();
  const arena = new HuxinMagicArena(scene, null);
  const camWide = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 1000);
  const camPortrait = new THREE.PerspectiveCamera(56, 390 / 844, 0.1, 1000);
  arena.enterTableSession();
  assert.equal(arena.getDesiredBgmScene(), 'board_cube');
  for (let i = 0; i < 40; i++) {
    arena.updateTabletopCamera(camWide, 0.05, 16 / 9);
  }
  const wideDist = camWide.position.distanceTo(new THREE.Vector3(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 1, HUXIN_ARENA_CENTER.z));
  for (let i = 0; i < 40; i++) {
    arena.updateTabletopCamera(camPortrait, 0.05, 390 / 844);
  }
  const portraitDist = camPortrait.position.distanceTo(new THREE.Vector3(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 1, HUXIN_ARENA_CENTER.z));
  assert.ok(portraitDist > wideDist, `Portrait camera (${portraitDist.toFixed(2)}m) should pull back further than widescreen (${wideDist.toFixed(2)}m)`);
  arena.zoomTabletopCamera(-0.15);
  arena.dispose();

  // 3) 跳棋 3D 磁吸选孔 + 支招提示
  const sfxLog: string[] = [];
  const checkers3D = createTabletop3DGame('checkers', {
    onHudChange: () => {},
    onBanter: () => {},
    onPlaySfx: (k) => sfxLog.push(k),
  });
  const disc = checkers3D.getInteractiveObjects().find((o) => o.userData.isCheckersDisc);
  assert.ok(disc, 'Checkers interactive objects must include discMesh for magnetic snap');
  const firstCorner0Hole = CHECKERS_HOLES.find((h) => h.corner === 0)!;
  checkers3D.handleRaycastHit(disc!, new THREE.Vector3(firstCorner0Hole.px * 0.195 + 0.05, 0.08, firstCorner0Hole.py * 0.195 - 0.04));
  assert.ok(sfxLog.includes('card_select'), 'Magnetic snap near own marble should select it and trigger sfx');
  checkers3D.performAction('hint');
  assert.equal(checkers3D.getHudData().confirmLabel, '⚡ 确认连跳');
  checkers3D.dispose();

  // 4) 斗地主全不叫自动重发 + 3D 桌面 HUD 字段完整
  let ddzRedeal = createDdzState(101, 0, 0);
  ddzRedeal = applyDdzBid(ddzRedeal, 0, 0)!;
  ddzRedeal = applyDdzBid(ddzRedeal, 1, 0)!;
  ddzRedeal = applyDdzBid(ddzRedeal, 2, 0)!;
  assert.equal(ddzRedeal.phase, 'bidding', 'All-pass should trigger redeal instead of forcing landlord on first pass');
  assert.equal(ddzRedeal.redealCount, 1);

  const ddz3D = createTabletop3DGame('doudizhu', { onHudChange: () => {}, onBanter: () => {} });
  const ddzHud = ddz3D.getHudData();
  assert.equal(typeof ddzHud.ddz?.selectedCount, 'number');
  ddz3D.dispose();

  // 5) 联机 4 人麻将鸣牌优先级（胡 > 碰/杠 > 下家吃，过牌顺延）
  const mj4 = createMahjongState(77);
  mj4.phase = 'playing';
  mj4.turn = 0;
  mj4.hands[0] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]; // seat 0 打出 13(五条)
  mj4.hands[1] = [11, 12, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 18];       // seat 1(下家) 可吃 13
  mj4.hands[2] = [13, 13, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 19];      // seat 2(对家) 可碰 13（优先级高于下家吃！）
  mj4.hands[3] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 18, 19, 20, 27];
  const afterDisc = applyMahjongDiscard(mj4, 0, 13, [0, 1, 2, 3])!;
  assert.equal(afterDisc.phase, 'claiming');
  assert.equal(afterDisc.claimSeat, 2, 'Pong seat 2 must have higher priority than chow seat 1');
  const afterPass2 = applyMahjongHumanClaim(afterDisc, null, [0, 1, 2, 3], 2);
  assert.equal(afterPass2.phase, 'claiming');
  assert.equal(afterPass2.claimSeat, 1, 'After seat 2 passes pong, priority must fall through to seat 1 chow');

  const mj3D = createTabletop3DGame('mahjong', { onHudChange: () => {}, onBanter: () => {} });
  assert.equal(typeof mj3D.getHudData().mj?.isMyClaim, 'boolean');
  mj3D.dispose();
});

test('boardgame rules: xiangqi checkmate/undo, gomoku five-in-row, ddz pattern ranking, jungle combat & checkers jump paths', () => {
  // 1) 象棋：双车杀（红方 R→(0,8) 将死黑将），悔棋可恢复
  const xq = createXiangqiState();
  xq.board = xq.board.map((row) => row.map(() => null));
  xq.board[0][4] = { side: 'black', type: 'K' };
  xq.board[9][3] = { side: 'red', type: 'K' };
  xq.board[1][0] = { side: 'red', type: 'R' };
  xq.board[5][8] = { side: 'red', type: 'R' };
  xq.turn = 'red';
  xq.winner = null;
  xq.history = [];
  const mated = applyXiangqiMove(xq, 5, 8, 0, 8)!;
  assert.ok(mated, 'Rook move to the back rank must be legal');
  assert.ok(isSideInCheck(mated.board, 'black'), 'Black king must be in check');
  assert.equal(mated.winner, 'red', 'Black has no legal escape: checkmate');
  const restored = undoXiangqiMove(mated, 1);
  assert.equal(restored.winner, null);
  assert.equal(restored.turn, 'red');
  assert.equal(restored.board[5][8]?.type, 'R');
  assert.equal(applyXiangqiMove(createXiangqiState(), 5, 0, 5, 1), null, 'Moving an empty square is illegal');

  // 2) 五子棋：黑方横向连五获胜，之后禁止落子，悔棋恢复
  let gm = createGomokuState();
  for (let i = 0; i < 4; i++) {
    gm = applyGomokuMove(gm, 7, 3 + i)!; // black
    gm = applyGomokuMove(gm, 9, 3 + i)!; // white
  }
  assert.equal(gm.winner, null);
  assert.equal(applyGomokuMove(gm, 7, 3), null, 'Occupied cell is illegal');
  gm = applyGomokuMove(gm, 7, 7)!;
  assert.equal(gm.winner, 'black');
  assert.ok(gm.winLine.length >= 5);
  assert.equal(applyGomokuMove(gm, 0, 0), null, 'No moves after game ends');
  const gmUndo = undoGomokuMove(gm, 1);
  assert.equal(gmUndo.winner, null);
  assert.equal(gmUndo.board[7][7], null);

  // 3) 斗地主：牌型识别与大小比较
  const mk = (ranks: number[]) => ranks.map((rank, i) => ({
    id: i, rank, suit: '♠' as const, label: String(rank), isRed: false,
  }));
  assert.equal(classifyDoudizhuHand(mk([5, 5, 5, 6, 6, 6, 8, 9]))?.type, 'airplane_singles');
  assert.equal(classifyDoudizhuHand(mk([5, 5, 5, 6, 6, 6]))?.type, 'airplane');
  assert.equal(classifyDoudizhuHand(mk([7, 7, 7, 7, 3, 4]))?.type, 'four_two_singles');
  assert.equal(classifyDoudizhuHand(mk([3, 4, 5, 6, 7]))?.type, 'straight');
  assert.equal(classifyDoudizhuHand(mk([3, 4, 5, 6, 8])), null, 'Broken straight is invalid');
  assert.equal(classifyDoudizhuHand(mk([16, 17]))?.type, 'rocket');
  const bomb = classifyDoudizhuHand(mk([9, 9, 9, 9]))!;
  const pairKings = classifyDoudizhuHand(mk([13, 13]))!;
  const rocket = classifyDoudizhuHand(mk([16, 17]))!;
  assert.ok(canBeatDoudizhu(bomb, pairKings), 'Bomb beats any ordinary pattern');
  assert.ok(!canBeatDoudizhu(pairKings, bomb));
  assert.ok(canBeatDoudizhu(rocket, bomb), 'Rocket beats bomb');
  assert.ok(canBeatDoudizhu(classifyDoudizhuHand(mk([8]))!, null), 'Any pattern can lead');
  const hints = findDoudizhuHints(mk([3, 3, 9, 9, 9, 12]), classifyDoudizhuHand(mk([8, 8, 8, 4]))!);
  assert.ok(hints.length > 0, 'Hints must find a higher triple_one');

  // 4) 狮虎兽：鼠吃象、象不能吃鼠、同级同归于尽
  assert.equal(resolveJungleCombat(1, 8), 'capture');
  assert.equal(resolveJungleCombat(8, 1), 'illegal');
  assert.equal(resolveJungleCombat(4, 4), 'mutual');
  assert.equal(resolveJungleCombat(5, 3), 'capture');
  assert.equal(resolveJungleCombat(3, 5), 'illegal');
  const jg = createJungleState(() => 0.5);
  assert.equal(getAllJungleActions(jg).filter((a) => a.kind === 'flip').length, 16, 'Opening: all 16 face-down cells flippable');

  // 5) 跳棋：所有合法走法路径首尾一致且逐步相邻/跳跃合法
  const ck = createCheckersState(2);
  let anyMove = 0;
  for (let id = 0; id < ck.occupants.length; id++) {
    if (ck.occupants[id] !== ck.activeCorners[ck.turnIdx]) continue;
    for (const m of getCheckersLegalMoves(ck, id)) {
      anyMove++;
      assert.equal(m.path[0], m.fromId);
      assert.equal(m.path[m.path.length - 1], m.toId);
      assert.equal(ck.occupants[m.toId], null, 'Destination must be empty');
    }
  }
  assert.ok(anyMove > 0, 'Opening position must offer legal checkers moves');
});

test('tabletop3d interaction: ddz/mahjong drag-select and gomoku settlement summary', () => {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
  const aimCamera = (game: ReturnType<typeof createTabletop3DGame>) => {
    game.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const o of game.getInteractiveObjects()) box.expandByObject(o);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    cam.position.set(center.x, center.y + Math.max(size.x, size.z, 1) * 1.2, center.z + Math.max(size.x, size.z, 1) * 1.2);
    cam.lookAt(center);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
  };
  const ndcOf = (obj: THREE.Object3D) => {
    const v = new THREE.Vector3();
    obj.getWorldPosition(v);
    v.project(cam);
    return v;
  };

  for (const kind of ['doudizhu', 'mahjong'] as const) {
    const game = createTabletop3DGame(kind, { onHudChange: () => {}, onBanter: () => {}, onPlaySfx: () => {} });
    assert.equal(typeof game.beginDragSelect, 'function', `${kind} must support drag select`);
    // 斗地主叫地主阶段/麻将均已发牌，手牌可交互
    const hand = game.getInteractiveObjects().filter((o) => o.userData.handIdx !== undefined);
    assert.ok(hand.length >= 13, `${kind} should expose >=13 hand tiles/cards, got ${hand.length}`);
    aimCamera(game);
    // 点在空白处不应接管拖拽
    assert.equal(game.beginDragSelect!(0.99, 0.99, cam), false);
    const first = ndcOf(hand[0]);
    if (Math.abs(first.x) < 1 && Math.abs(first.y) < 1 && first.z < 1) {
      const started = game.beginDragSelect!(first.x, first.y, cam);
      if (started) {
        const last = ndcOf(hand[Math.min(3, hand.length - 1)]);
        game.updateDragSelect!(last.x, last.y, cam);
        game.endDragSelect!();
      }
    }
    game.dispose();
  }

  // 五子棋结算：导入已分胜负的盘面 → 结算卡字段完整，matchKey 稳定
  const gm3D = createTabletop3DGame('gomoku', { onHudChange: () => {}, onBanter: () => {} });
  const board = Array.from({ length: 15 }, () => Array<'black' | 'white' | null>(15).fill(null));
  const winLine: Array<[number, number]> = [];
  for (let c = 3; c < 8; c++) {
    board[7][c] = 'black';
    winLine.push([7, c]);
  }
  gm3D.importState!({ board, turn: 'white', winner: 'black', winLine, lastMove: [7, 7] });
  const st = gm3D.getHudData().settlement;
  assert.ok(st, 'Won position must produce a settlement summary');
  assert.ok(['win', 'lose', 'draw'].includes(st!.outcome));
  assert.ok(st!.matchKey.startsWith('gomoku_'));
  assert.ok(st!.stamp.length > 0 && st!.title.length > 0);
  assert.ok(st!.badges.length > 0 && st!.stats.length > 0);
  assert.equal(gm3D.getHudData().settlement?.matchKey, st!.matchKey, 'matchKey must be stable across reads');
  gm3D.dispose();
});

test('tabletop3d settlement: all 6 games build a complete, stable settlement card from a finished state', () => {
  const noop = { onHudChange: () => {}, onBanter: () => {} };
  const verify = (name: string, st: ReturnType<ReturnType<typeof createTabletop3DGame>['getHudData']>['settlement'], outcomes: string[]) => {
    assert.ok(st, `${name}: finished state must produce settlement`);
    assert.ok(outcomes.includes(st!.outcome), `${name}: outcome ${st!.outcome} not in ${outcomes}`);
    assert.ok(st!.matchKey.startsWith(`${name}_`), `${name}: matchKey prefix`);
    assert.ok(st!.stamp.length > 0 && st!.title.length > 0 && st!.subtitle.length > 0, `${name}: texts`);
    assert.equal(typeof st!.scoreDelta, 'number');
    assert.ok(st!.stats.length > 0, `${name}: stats`);
  };
  const unfinished = (g: ReturnType<typeof createTabletop3DGame>) => assert.equal(g.getHudData().settlement ?? null, null, `${g.kind}: no settlement mid-game`);

  // 象棋：红方将死黑方（人机默认红方执）
  const xq = createTabletop3DGame('xiangqi', noop);
  unfinished(xq);
  const xqs = createXiangqiState();
  xqs.board = xqs.board.map((r) => r.map(() => null));
  xqs.board[0][4] = { side: 'black', type: 'K' };
  xqs.board[9][3] = { side: 'red', type: 'K' };
  xqs.board[1][0] = { side: 'red', type: 'R' };
  xqs.board[0][8] = { side: 'red', type: 'R' };
  xq.importState!({ ...xqs, winner: 'red', winReason: '将死', inCheck: true, capturedPieces: [] });
  verify('xiangqi', xq.getHudData().settlement, ['win', 'lose']);
  xq.dispose();

  // 跳棋：0 号角获胜
  const ck = createTabletop3DGame('checkers', noop);
  unfinished(ck);
  const cks = createCheckersState(2);
  ck.importState!({ ...cks, playerCount: 2, winnerCorner: 0 });
  verify('checkers', ck.getHudData().settlement, ['win', 'lose']);
  assert.equal(ck.getHudData().settlement?.matchKey, ck.getHudData().settlement?.matchKey);
  ck.dispose();

  // 斗地主：地主获胜 / 农民获胜
  for (const role of ['landlord', 'farmers'] as const) {
    const ddz = createTabletop3DGame('doudizhu', noop);
    unfinished(ddz);
    const ds = createDdzState(5, 0, 0);
    ds.phase = 'ended';
    ds.landlord = 0;
    ds.multiplier = 4;
    ds.winnerSeat = role === 'landlord' ? 0 : 1;
    ds.winnerRole = role;
    ddz.importState!(ds);
    verify('doudizhu', ddz.getHudData().settlement, ['win', 'lose']);
    ddz.dispose();
  }

  // 麻将：自摸胡牌 + 荒庄流局
  const hu = [0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 9, 9];
  assert.ok(canMahjongHu(hu, 0));
  for (const kind of ['zimo', 'draw'] as const) {
    const mj = createTabletop3DGame('mahjong', noop);
    unfinished(mj);
    const ms = createMahjongState(9);
    ms.phase = 'ended';
    if (kind === 'zimo') {
      ms.winnerSeat = 0;
      ms.winType = 'zimo';
      ms.hands[0] = hu;
      ms.fanResult = evaluateMahjongFans(hu, [], true, false, false);
    } else {
      ms.winnerSeat = null;
      ms.winType = 'draw';
    }
    mj.importState!(ms);
    verify('mahjong', mj.getHudData().settlement, kind === 'draw' ? ['draw'] : ['win']);
    mj.dispose();
  }

  // 狮虎兽：红方获胜 / 和棋
  for (const w of ['red', 'draw'] as const) {
    const jg = createTabletop3DGame('jungle', noop);
    unfinished(jg);
    const js = createJungleState(() => 0.3);
    jg.importState!({ ...js, seatSides: ['red', 'blue'], winner: w, winnerSeat: w === 'red' ? 0 : null, winReason: w === 'red' ? '全歼蓝兽' : '双方僵持' });
    verify('jungle', jg.getHudData().settlement, w === 'draw' ? ['draw'] : ['win', 'lose']);
    jg.dispose();
  }
});

test('tabletop3d settlement: plaque stays upright while the camera completes an orbit', () => {
  const parent = new THREE.Group();
  parent.rotation.y = -Math.PI / 2;
  const settlement = new SettlementStage3D();
  settlement.group.visible = true;
  parent.add(settlement.group);
  parent.updateMatrixWorld(true);

  const worldUp = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const worldPosition = new THREE.Vector3();
  for (let i = 0; i <= 16; i++) {
    const yaw = -Math.PI + (i / 16) * Math.PI * 2;
    const camera = new THREE.Vector3(Math.sin(yaw) * 5, 3, Math.cos(yaw) * 5);
    settlement.update(0.016, i * 0.1, camera);
    settlement.group.updateWorldMatrix(true, false);
    worldUp.set(0, 1, 0).transformDirection(settlement.group.matrixWorld);
    worldNormal.set(0, 0, 1).transformDirection(settlement.group.matrixWorld);
    settlement.group.getWorldPosition(worldPosition);

    assert.ok(worldUp.y > 0.99, `plaque flipped upside down at yaw ${yaw.toFixed(2)}`);
    camera.y = worldPosition.y;
    assert.ok(worldNormal.dot(camera.sub(worldPosition).normalize()) > 0.99, `plaque stopped facing camera at yaw ${yaw.toFixed(2)}`);
  }
  settlement.dispose();
});

test('boardgames regression: mahjong rules, ddz dual-patterns, gomoku double-jump-four, xiangqi O(1) check & tabletop3d cancelDragSelect', () => {
  // 1) 麻将：吃/碰后不得冒领自摸（lastDrawnTile === null）、无 5 张听牌、严格一条龙、胡牌不重复留在弃牌河
  const mjNoZimo = createMahjongState(12);
  mjNoZimo.phase = 'playing';
  mjNoZimo.turn = 0;
  mjNoZimo.lastDrawnTile = null;
  mjNoZimo.hands[0] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9];
  mjNoZimo.melds[0] = [{ type: 'pong', tiles: [27, 27, 27], fromSeat: 1 }];
  assert.equal(getSelfTurnActions(mjNoZimo, 0).canZimo, false, 'Cannot zimo after pong/chow without drawing');
  assert.equal(applyMahjongZimo(mjNoZimo, 0), null, 'applyMahjongZimo must reject when lastDrawnTile is null');

  // 4 张一万不可再听第 5 张一万
  const fourOnes = [0, 0, 0, 0, 3, 4, 5, 6, 7, 8, 27, 27, 27];
  const tingFourOnes = getMahjongTingList(fourOnes, [], new Int8Array(34));
  assert.equal(tingFourOnes.some((e) => e.tile === 0), false, 'Must not suggest impossible 5th copy wait');

  // 伪一条龙（1w1w 234w 567w 888w 999w）不得误判为一条龙
  const fakeDragon = [0, 0, 1, 2, 3, 4, 5, 6, 7, 7, 7, 8, 8, 8];
  assert.equal(canMahjongHu(fakeDragon, 0), true);
  assert.equal(
    evaluateMahjongFans(fakeDragon, [], false, false, false).fans.some((f) => f.name === '一条龙'),
    false,
    'Non-123/456/789 hand must not receive 一条龙',
  );

  // 多胡过胡后仍保留碰/吃资格，且单胡不能用吃抢断他家碰
  const mjPri = createMahjongState(13);
  mjPri.phase = 'playing';
  mjPri.turn = 0;
  mjPri.hands[0] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 4]; // 打 4(五万)
  mjPri.hands[1] = [0, 1, 2, 2, 3, 5, 6, 7, 8, 18, 19, 20, 27]; // 下家可吃 4（23吃4）且不胡
  mjPri.hands[2] = [4, 4, 10, 11, 12, 13, 14, 15, 18, 19, 20, 27, 27]; // 对家可碰 4 且胡不了
  // 让下家 1 也可胡 4：[0,1,2, 2,3, 6,7,8, 18,19,20, 27,27]（等 4 顺子胡 + 可吃 23）
  mjPri.hands[1] = [0, 1, 2, 2, 3, 6, 7, 8, 18, 19, 20, 27, 27];
  const after4 = applyMahjongDiscard(mjPri, 0, 4, [0, 1, 2, 3])!;
  assert.equal(after4.claimSeat, 1);
  assert.equal(
    after4.pendingClaims.some((o) => o.kind === 'chow'),
    false,
    'Seat 1 must NOT be offered chow over seat 2 pong',
  );
  const afterPassHu = applyMahjongHumanClaim(after4, null, [0, 1, 2, 3], 1);
  assert.equal(afterPassHu.claimSeat, 2, 'After seat 1 passes hu, seat 2 gets pong');
  const afterPassPong = applyMahjongHumanClaim(afterPassHu, null, [0, 1, 2, 3], 2);
  assert.equal(afterPassPong.claimSeat, 1, 'After seat 2 passes pong, seat 1 still gets chow');

  // 点炮胡牌从弃牌河移除点炮牌，保持 136 张守恒
  const huRes = applyMahjongHumanClaim(after4, { kind: 'hu', tiles: [4] }, [0, 1, 2, 3], 1);
  assert.equal(huRes.phase, 'ended');
  assert.equal(huRes.discards[0].length, 0, 'Claimed hu tile must be removed from discards');

  // 2) 斗地主：双四张取大四、飞机带单防不可出提示、双解牌型压牌、农民不炸队友
  const mk = (ranks: number[]) =>
    ranks.map((rank, i) => ({ id: i, rank, suit: '♠' as const, label: String(rank), isRed: false }));
  const prev422 = classifyDoudizhuHand(mk([5, 5, 5, 5, 4, 4, 6, 6]))!;
  const play99993333 = classifyDoudizhuHand(mk([3, 3, 3, 3, 9, 9, 9, 9]), prev422)!;
  assert.equal(play99993333.type, 'four_two_pairs');
  assert.equal(play99993333.mainRank, 9);
  assert.equal(canBeatDoudizhu(play99993333, prev422), true, '9999+3333 must beat 5555+4466');

  const prevAir = classifyDoudizhuHand(mk([3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 9, 11, 12]))!;
  const handAir = mk([3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 13]);
  const airHints = findDoudizhuHints(handAir, prevAir);
  assert.ok(airHints.length > 0, 'Must find beating airplane_singles');
  for (const h of airHints) {
    const p = classifyDoudizhuHand(h, prevAir);
    assert.ok(p && canBeatDoudizhu(p, prevAir), 'Every hint must be a legal beating play');
  }

  // 3) 五子棋：单轴双跳冲四识别 + NaN 坐标防护
  const gmNan = applyGomokuMove(createGomokuState(), Number.NaN, 7);
  assert.equal(gmNan, null, 'NaN coordinates must return null safely');
  const gmFork = createGomokuState(15);
  // 黑子形成 ⚫ _ ⚫ [X] ⚫ _ ⚫：落 (7,7) 即双跳冲四绝杀
  gmFork.board[7][4] = 'black';
  gmFork.board[7][6] = 'black';
  gmFork.board[7][8] = 'black';
  gmFork.board[7][10] = 'black';
  gmFork.board[0][0] = 'white';
  gmFork.turn = 'white';
  gmFork.history = [
    { r: 7, c: 4, stone: 'black' },
    { r: 0, c: 0, stone: 'white' },
  ];
  const blockPos = pickGomokuAiMove(gmFork);
  assert.deepEqual(blockPos, [7, 7], 'Gomoku AI must recognize and block single-axis double jump rush-four');

  // 4) 象棋：O(1) 外向探测准确识别马将军与蹩马腿
  const xqH = createXiangqiState();
  xqH.board = xqH.board.map((r) => r.map(() => null));
  xqH.board[9][4] = { side: 'red', type: 'K' };
  xqH.board[0][3] = { side: 'black', type: 'K' };
  xqH.board[7][3] = { side: 'black', type: 'H' }; // (7,3) -> (9,4), 腿在 (8,3)
  assert.equal(isSideInCheck(xqH.board, 'red'), true, 'Unblocked horse must check red king');
  xqH.board[8][3] = { side: 'red', type: 'A' }; // 蹩马腿
  assert.equal(isSideInCheck(xqH.board, 'red'), false, 'Blocked horse leg must not check red king');

  // 5) 麻将 3D cancelDragSelect 不得误出牌
  const mj3d = createTabletop3DGame('mahjong', { onHudChange: () => {}, onBanter: () => {} });
  mj3d.performAction('tapTile', 0);
  assert.equal(mj3d.getHudData().mj?.selectedIdx, 0);
  const beforeLen = mj3d.getHudData().mj?.hand.length ?? 0;
  mj3d.performAction('tapTile', 0);
  assert.equal(mj3d.getHudData().mj?.hand.length, beforeLen, 'Repeated taps only preview a tile');
  mj3d.cancelDragSelect?.();
  assert.equal(mj3d.getHudData().mj?.hand.length, beforeLen, 'cancelDragSelect must never discard');
  const mjTiles = mj3d.getInteractiveObjects().filter((o) => o.userData.handIdx !== undefined);
  assert.ok(mjTiles.length >= 13 && mjTiles.every((o) => o instanceof THREE.Mesh), 'Mahjong hand tiles must be single THREE.Mesh instances');
  const drawnTile = (mj3d.exportState!() as ReturnType<typeof createMahjongState>).lastDrawnTile;
  const rightmost = mjTiles.reduce((a, b) => a.position.x > b.position.x ? a : b);
  assert.equal(mj3d.getHudData().mj?.hand[rightmost.userData.handIdx], drawnTile);
  mj3d.performAction('discardSelected');
  assert.equal(mj3d.getHudData().mj?.hand.length, beforeLen - 1);
  mj3d.setMultiplayerContext?.(null);
  mj3d.dispose();

  // 6) 体素棋牌：斗地主 20 张地主牌从左至右单调递增叠放防遮挡 & 狮虎兽暗棋方牌可交互
  const ddz20 = createTabletop3DGame('doudizhu', { onHudChange: () => {}, onBanter: () => {} });
  let ds20 = createDdzState(42);
  ds20 = applyDdzBid(ds20, 0, 3)!;
  ddz20.importState!(ds20);
  const ddzCards = ddz20
    .getInteractiveObjects()
    .filter((o) => typeof o.userData.handIdx === 'number')
    .sort((a, b) => (a.userData.handIdx as number) - (b.userData.handIdx as number));
  assert.equal(ddzCards.length, 20);
  for (let i = 1; i < ddzCards.length; i++) {
    assert.ok(ddzCards[i] instanceof THREE.Mesh);
    assert.ok(
      ddzCards[i].position.z > ddzCards[i - 1].position.z,
      `Doudizhu card ${i} z (${ddzCards[i].position.z}) must be strictly in front of card ${i - 1} (${ddzCards[i - 1].position.z})`,
    );
  }
  ddz20.dispose();

  const jg3d = createTabletop3DGame('jungle', { onHudChange: () => {}, onBanter: () => {} });
  const jgObjs = jg3d.getInteractiveObjects().filter((o) => Array.isArray(o.userData.cell));
  assert.ok(jgObjs.length >= 16 && jgObjs.every((o) => o instanceof THREE.Mesh));
  jg3d.dispose();
});


test('billiards: deterministic physics, pocket + rules resolution and AI shot', async () => {
  const {
    BILLIARDS,
    createBilliardsState,
    simulateShot,
    pickBilliardsAiShot,
    serializeBilliardsState,
    deserializeBilliardsState,
  } = await import('../packages/engine-core/src/boardgames/engines/billiardsEngine.ts');
  const st = createBilliardsState(7);
  assert.equal(st.balls.length, 16);
  assert.equal(st.balls.filter((b) => !b.pocketed).length, 16);
  // 球不重叠
  for (let i = 0; i < 16; i++) {
    for (let j = i + 1; j < 16; j++) {
      assert.ok(Math.hypot(st.balls[i].x - st.balls[j].x, st.balls[i].z - st.balls[j].z) >= BILLIARDS.R * 2 - 1e-6);
    }
  }
  // 开球：球静止收敛，且所有球保持在台内
  const after = simulateShot(st, 0, 1);
  assert.ok(after.shots === 1);
  for (const b of after.balls) {
    assert.equal(b.vx, 0);
    if (!b.pocketed) {
      assert.ok(Math.abs(b.x) <= BILLIARDS.L && Math.abs(b.z) <= BILLIARDS.W);
    }
  }
  // 空杆：母球打向无球方向（反向）→ 犯规换手
  const miss = simulateShot(st, Math.PI, 0.3);
  assert.equal(miss.turn, 1);
  assert.equal(miss.foulFlag, true);
  // AI 能给出有限的击球
  const ai = pickBilliardsAiShot(st, () => 0.5);
  assert.ok(Number.isFinite(ai.angle) && ai.power > 0 && ai.power <= 1);
  // 同步序列化往返
  const back = deserializeBilliardsState(serializeBilliardsState(after));
  assert.ok(back && back.balls.length === 16);
});

test('billiards table 3D mounts, aims, shoots and settles in headless mode', () => {
  const game = createTabletop3DGame('billiards', { onHudChange() {}, onBanter() {} });
  assert.equal(game.kind, 'billiards');
  game.update(0.016, 0);
  const rig0 = game.getCameraRig?.('scenic', false, false) ?? null;
  assert.ok(rig0 !== null, 'scenic cue camera rig should be active on player turn');
  if (!rig0) throw new Error('rig0 should not be null');
  assert.equal(game.getCameraRig?.('topdown', false, false) ?? null, null);
  assert.equal(game.getCameraRig?.('scenic', false, true) ?? null, null);
  const lookBeforeX = rig0.look.x;
  const lookBeforeZ = rig0.look.z;
  game.performAction('aimNudge', 1);
  const rig1 = game.getCameraRig?.('scenic', false, false) ?? null;
  assert.ok(rig1 !== null);
  if (!rig1) throw new Error('rig1 should not be null');
  assert.ok(Math.hypot(rig1.look.x - lookBeforeX, rig1.look.z - lookBeforeZ) > 1e-4, 'aimNudge should shift cue aim look target');
  const hud0 = game.getHudData();
  assert.equal(hud0.billiards?.isMyShot, true);
  game.performAction('setPower', 0.9);
  game.performAction('confirm');
  for (let i = 0; i < 600; i++) game.update(0.02, i * 0.02);
  const hud1 = game.getHudData();
  assert.equal(hud1.billiards?.rolling, false);
  game.dispose();
});

test('tabletop orbit adjusts both axes continuously and resets to the initial view', async () => {
  const arena = new HuxinMagicArena(new THREE.Scene(), null);
  const aspect = 16 / 9;
  const camera = new THREE.PerspectiveCamera(56, aspect, 0.1, 1000);
  const settleCamera = () => {
    for (let i = 0; i < 65; i++) arena.updateTabletopCamera(camera, 0.05, aspect);
    return camera.position.clone();
  };
  arena.enterTableSession();
  await new Promise<void>((resolve) => {
    arena.onHudUpdated = ({ stage }) => { if (stage === 'playing') resolve(); };
    arena.syncRemoteTableGame('xiangqi', null, { enabled: true, isHost: true, mySeat: 0, humanSeats: [0] });
  });
  arena.onHudUpdated = undefined;
  assert.equal(arena.stage, 'playing');

  const initial = settleCamera();
  assert.equal(arena.beginPointerInteraction(0.95, 0.95, camera), 'orbit');
  arena.orbitCamera(120, 0);
  const rotated = settleCamera();
  assert.ok(Math.hypot(rotated.x - initial.x, rotated.z - initial.z) > 1);
  assert.ok(Math.abs(rotated.y - initial.y) < 1e-6);

  arena.orbitCamera(0, 100);
  const raised = settleCamera();
  assert.ok(raised.y > rotated.y + 0.5);
  arena.orbitCamera(0, -200);
  const lowered = settleCamera();
  assert.ok(lowered.y < initial.y - 0.5);

  arena.useTabletopCameraControl();
  assert.ok(settleCamera().distanceTo(initial) < 1e-6);
  arena.orbitCamera(2 * Math.PI / 0.0055, 0);
  assert.ok(settleCamera().distanceTo(initial) < 1e-6);

  arena.enterSpectatorSession();
  const spectatorInitial = settleCamera();
  arena.orbitCamera(120, 100);
  assert.ok(settleCamera().distanceTo(spectatorInitial) > 1);
  arena.useTabletopCameraControl();
  assert.ok(settleCamera().distanceTo(spectatorInitial) < 1e-6);
  arena.dispose();
});

test('boardgames visual & playability upgrades: billiards opening aim + ball-in-hand, jungle raised combat markers & HUD bridges', async () => {
  const { createBilliardsState, setCueBallPosition, simulateShot } = await import(
    '../packages/engine-core/src/boardgames/engines/billiardsEngine.ts'
  );

  // 1) 台球开局瞄准默认朝向球堆 (+X)，且犯规后支持自由球摆球与重叠防呆
  const bl3d = createTabletop3DGame('billiards', { onHudChange() {}, onBanter() {} });
  bl3d.update(0.016, 0);
  const rig = bl3d.getCameraRig?.('scenic', false, false);
  assert.ok(rig && rig.look.x > rig.pos.x, 'Opening billiards break shot must aim toward +X rack instead of backwards');
  bl3d.dispose();

  const bState = createBilliardsState(11);
  const fouled = simulateShot(bState, Math.PI, 0.3);
  assert.equal(fouled.ballInHand, true, 'Foul shot should grant ball-in-hand to opponent');
  assert.equal(setCueBallPosition(fouled, -0.5, 0.25), true, 'Valid empty felt spot accepts free cue ball');
  const ball8 = fouled.balls.find((b) => b.id === 8)!;
  assert.equal(setCueBallPosition(fouled, ball8.x, ball8.z), false, 'Overlapping another ball must reject cue placement');

  // 2) 狮虎兽：HUD 暴露食物链与剩余统计，且可吃/同归于尽标记抬升至敌牌上方防遮挡
  const jg3d = createTabletop3DGame('jungle', { onHudChange() {}, onBanter() {} });
  const jgState = createJungleState(() => 0.5);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) jgState.board[r][c] = null;
  jgState.turnSeat = 0;
  jgState.seatSides = ['red', 'blue'];
  jgState.board[1][1] = { id: 1, side: 'red', rank: 1, revealed: true };
  jgState.board[1][2] = { id: 2, side: 'blue', rank: 8, revealed: true };
  jg3d.importState!(jgState);
  const hudJg = jg3d.getHudData();
  assert.equal(hudJg.jungle?.redAlive, 1);
  assert.equal(hudJg.jungle?.blueAlive, 1);
  assert.equal(hudJg.jungle?.darkCount, 0);
  const redRatMesh = jg3d
    .getInteractiveObjects()
    .find((o) => Array.isArray(o.userData.cell) && o.userData.cell[0] === 1 && o.userData.cell[1] === 1 && o.position.y > 0.12)!;
  jg3d.handleRaycastHit(redRatMesh);
  const captureMarker = jg3d
    .getInteractiveObjects()
    .find((o) => Array.isArray(o.userData.cell) && o.userData.cell[0] === 1 && o.userData.cell[1] === 2 && o.position.y > 0.198);
  assert.ok(captureMarker, 'Jungle capture target frame must sit above enemy block top (y > 0.198)');
  jg3d.dispose();

  // 3) 象棋/跳棋/斗地主新增 HUD 数据与加速开关
  const xq3d = createTabletop3DGame('xiangqi', { onHudChange() {}, onBanter() {} });
  assert.equal(xq3d.getHudData().xiangqi?.redCount, 16);
  assert.equal(xq3d.getHudData().xiangqi?.blackCount, 16);
  xq3d.dispose();

  const ck3d = createTabletop3DGame('checkers', { onHudChange() {}, onBanter() {} });
  assert.equal(ck3d.getHudData().checkers?.progress.length, 2);
  assert.equal(ck3d.getHudData().checkers?.aiFast, false);
  ck3d.performAction('toggleAiFast');
  assert.equal(ck3d.getHudData().checkers?.aiFast, true);
  ck3d.dispose();

  const ddz3d = createTabletop3DGame('doudizhu', { onHudChange() {}, onBanter() {} });
  assert.equal(typeof ddz3d.getHudData().ddz?.canBeatAny, 'boolean');
  assert.ok((ddz3d.getHudData().ddz?.remainingKeyCards?.length ?? 0) >= 5);
  ddz3d.dispose();

  // 4) 结算战报可随时收起复盘，不强制踢回选局水晶
  const arena = new HuxinMagicArena(new THREE.Scene(), null);
  arena.enterTableSession();
  let autoReturned = false;
  arena.onRequestAutoReturn = () => {
    autoReturned = true;
  };
  await new Promise<void>((resolve) => {
    arena.onHudUpdated = ({ stage }) => {
      if (stage === 'playing') resolve();
    };
    const gmWin = createGomokuState();
    const board = gmWin.board.map((row) => row.slice());
    const winLine: Array<[number, number]> = [];
    for (let c = 3; c < 8; c++) {
      board[7][c] = 'black';
      winLine.push([7, c]);
    }
    arena.syncRemoteTableGame(
      'gomoku',
      { board, turn: 'white', winner: 'black', winLine, lastMove: [7, 7] },
      { enabled: true, isHost: true, mySeat: 0, humanSeats: [0] },
    );
  });
  arena.onHudUpdated = undefined;
  for (let i = 0; i < 200; i++) arena.update(0.05, i * 0.05);
  assert.equal(autoReturned, false, 'Settlement should stay open for review/rematch instead of force-kicking');
  assert.equal(arena.getHudSnapshot().settlementHidden, false);
  arena.toggleSettlementPlaque();
  assert.equal(arena.getHudSnapshot().settlementHidden, true);
  arena.dispose();
});

test('billiards camera switching toggles scenic/topdown cleanly and allows free orbit outside table or on right-drag', async () => {
  const arena = new HuxinMagicArena(new THREE.Scene(), null);
  const aspect = 16 / 9;
  const camera = new THREE.PerspectiveCamera(56, aspect, 0.1, 1000);
  const settle = () => {
    for (let i = 0; i < 65; i++) arena.updateTabletopCamera(camera, 0.05, aspect);
    return camera.position.clone();
  };

  arena.enterTableSession();
  await new Promise<void>((resolve) => {
    arena.onHudUpdated = ({ stage, activeGame }) => {
      if (stage === 'playing' && activeGame === 'billiards') resolve();
    };
    arena.syncRemoteTableGame('billiards', null, { enabled: true, isHost: true, mySeat: 0, humanSeats: [0] });
  });
  arena.onHudUpdated = undefined;

  assert.equal(arena.cameraMode, 'scenic');
  const scenicPos = settle();

  // 一键切换俯瞰全景：镜头明显拉高至台面上方无遮挡俯视，且在球桌外拖动可自由环视
  arena.useTabletopCameraControl();
  assert.equal(arena.cameraMode, 'topdown');
  assert.equal(arena.getHudSnapshot().cameraMode, 'topdown');
  const topdownPos = settle();
  assert.ok(topdownPos.y > scenicPos.y + 1.6, 'Billiards topdown camera should move high above the table');
  assert.equal(arena.beginPointerInteraction(0.95, 0.95, camera), 'orbit');

  // 再次切换回到随杆视角
  arena.useTabletopCameraControl();
  assert.equal(arena.cameraMode, 'scenic');
  const backScenicPos = settle();
  assert.ok(backScenicPos.distanceTo(scenicPos) < 0.05, 'Toggling back should restore behind-cue scenic camera');

  // 随杆模式下主动环视（如右键拖拽）自动平滑转入全景环视而不被锁死
  arena.orbitCamera(140, 60);
  assert.equal(arena.cameraMode, 'topdown');
  const orbitedPos = settle();
  assert.ok(orbitedPos.distanceTo(scenicPos) > 1.0, 'Orbiting from scenic mode should freely move the billiards camera');

  arena.dispose();
});

test('mahjong camera switching makes the tabletop easier to inspect from above', async () => {
  const arena = new HuxinMagicArena(new THREE.Scene(), null);
  const aspect = 16 / 9;
  const camera = new THREE.PerspectiveCamera(56, aspect, 0.1, 1000);
  const settle = () => {
    for (let i = 0; i < 65; i++) arena.updateTabletopCamera(camera, 0.05, aspect);
    return camera.position.clone();
  };

  arena.enterTableSession();
  await new Promise<void>((resolve) => {
    arena.onHudUpdated = ({ stage, activeGame }) => {
      if (stage === 'playing' && activeGame === 'mahjong') resolve();
    };
    arena.syncRemoteTableGame('mahjong', null, { enabled: true, isHost: true, mySeat: 0, humanSeats: [0] });
  });
  arena.onHudUpdated = undefined;

  assert.equal(arena.cameraMode, 'scenic');
  const scenicPos = settle();
  arena.useTabletopCameraControl();
  assert.equal(arena.cameraMode, 'topdown');
  const overheadPos = settle();
  assert.ok(overheadPos.y > scenicPos.y + 0.5, 'Mahjong overhead view should raise the camera above the discard area');

  arena.useTabletopCameraControl();
  assert.equal(arena.cameraMode, 'scenic');
  assert.ok(settle().distanceTo(scenicPos) < 0.05, 'Toggling back should restore the default Mahjong view');
  arena.dispose();
});

test('chess & boardgame move path animations: xiangqi curved horse/capture/trail & multiplayer context tween preservation', () => {
  const sfxLog: string[] = [];
  const xq = createTabletop3DGame('xiangqi', {
    onHudChange() {},
    onBanter() {},
    onPlaySfx: (k) => sfxLog.push(k),
  });

  // 1) 选中红马 (9,1) 并走“马走日”至 (7,2)：验证飞行中段在空中沿弧线前进、轨迹光带随进度延展、落地才触发木子落盘音效
  const findPieceAt = (r: number, c: number) =>
    xq
      .getInteractiveObjects()
      .find((o) => Array.isArray(o.userData.cell) && o.userData.cell[0] === r && o.userData.cell[1] === c && o.position.y > 0.1)!;

  const redHorse = findPieceAt(9, 1);
  assert.ok(redHorse, 'Initial red horse at (9,1) should exist');
  xq.handleRaycastHit(redHorse);
  // 验证提子动画平滑抬起
  xq.update(0.05, 0.05);
  assert.ok(redHorse.position.y > 0.15, 'Selected piece should smoothly lift above the board');

  const horseTarget = xq
    .getInteractiveObjects()
    .find((o) => Array.isArray(o.userData.cell) && o.userData.cell[0] === 7 && o.userData.cell[1] === 2)!;
  assert.ok(horseTarget, 'Legal horse destination marker at (7,2) should exist');

  sfxLog.length = 0;
  xq.handleRaycastHit(horseTarget);
  const movingHorse = findPieceAt(7, 2);
  const startX = movingHorse.position.x;
  const startZ = movingHorse.position.z;

  // 落子前不应立即播放落地木声
  assert.equal(sfxLog.includes('wood_move'), false, 'Landing wood SFX should fire upon touchdown, not at liftoff');

  // 推进半程（~0.16s）：棋子处于空中高速跃迁阶段，轨迹光带随进度延展
  for (let i = 0; i < 8; i++) xq.update(0.02, (i + 1) * 0.02);
  assert.ok(movingHorse.position.y > 0.3, `Horse should arc high mid-flight, got y=${movingHorse.position.y.toFixed(3)}`);
  assert.ok(Math.hypot(movingHorse.position.x - startX, movingHorse.position.z - startZ) > 0.12, 'Horse should have traveled rapidly along its curve');

  // 推进至落地瞬间（0.40s）：触发 wood_move 与落盘挤压回弹、棋盘微震
  for (let i = 0; i < 12; i++) xq.update(0.02, 0.18 + i * 0.02);
  assert.ok(Math.abs(movingHorse.position.y - 0.122) < 0.01, 'Horse should settle cleanly on board surface');
  assert.equal(sfxLog.includes('wood_move'), true, 'wood_move SFX must trigger upon touchdown');
  // 落盘后继续步进，棋盘微震与挤压弹性完全归零复原
  for (let i = 0; i < 25; i++) xq.update(0.02, 0.45 + i * 0.02);
  assert.ok(Math.abs(xq.root.position.y) < 1e-3, 'Board micro-recoil must settle cleanly back to 0');
  assert.ok(Math.abs(movingHorse.scale.y - 1) < 1e-3, 'Piece squash-settle must return cleanly to scale 1');

  // 2) 联机上下文更新（setMultiplayerContext）不得中断正在播放的走棋补间动画
  const syncState = xq.exportState!() as ReturnType<typeof createXiangqiState> & { capturedPieces?: unknown[] };
  // 构造黑方走一步 (0,1)->(2,2) 的远程同步快照
  const nextBoard = syncState.board.map((row) => row.slice());
  nextBoard[2][2] = nextBoard[0][1];
  nextBoard[0][1] = null;
  xq.importState!({
    ...syncState,
    board: nextBoard,
    turn: 'red',
    lastMove: { fromR: 0, fromC: 1, toR: 2, toC: 2, captured: null },
  });
  // 紧接着同步联机上下文（曾触发 rebuildPieces 抹掉动画）
  xq.setMultiplayerContext!({ enabled: true, isHost: false, mySeat: 0, humanSeats: [0, 1] });
  const remoteHorse = findPieceAt(2, 2);
  const remoteStartX = remoteHorse.position.x;
  const remoteStartZ = remoteHorse.position.z;
  // 经过 preLift(0.11s) + 部分飞行(0.15s) 后，黑马应仍在空中动画过程中，未被提前重置回终点
  for (let i = 0; i < 13; i++) xq.update(0.02, 1.0 + i * 0.02);
  assert.ok(remoteHorse.position.y > 0.3, `Remote horse animation must survive setMultiplayerContext, got y=${remoteHorse.position.y.toFixed(3)}`);
  assert.ok(Math.hypot(remoteHorse.position.x - remoteStartX, remoteHorse.position.z - remoteStartZ) > 0.08);
  // 推进完成
  for (let i = 0; i < 30; i++) xq.update(0.02, 1.5 + i * 0.02);
  assert.ok(Math.abs(remoteHorse.position.y - 0.122) < 0.01);

  xq.dispose();

  // 3) 跳棋 / 狮虎兽 / 五子棋动画步进零异常
  for (const kind of ['checkers', 'jungle', 'gomoku'] as const) {
    const g = createTabletop3DGame(kind, { onHudChange() {}, onBanter() {}, onPlaySfx() {} });
    for (let i = 0; i < 30; i++) g.update(0.02, i * 0.02);
    g.dispose();
  }
});

test('boardgames VRAM, leak & snapshot validation: Billiards zero PointLight + fast AI + syncMeta, Doudizhu keepAlive kitty & kind guard', () => {
  // 1) 台球桌不再创建真实 PointLight（零动态点光源着色器开销），导出带 kind/_syncMeta，且重开局清除 endedAt
  const billiards = createTabletop3DGame('billiards', { onHudChange() {}, onBanter() {}, onPlaySfx() {} });
  let pointLightCount = 0;
  billiards.root.traverse((obj) => {
    if (obj instanceof THREE.PointLight) pointLightCount++;
  });
  assert.equal(pointLightCount, 0, 'BilliardsTable3D must not create real THREE.PointLight');

  const exportedBilliards = billiards.exportState!() as Record<string, unknown>;
  assert.equal(exportedBilliards.kind, 'billiards');
  assert.ok(exportedBilliards._syncMeta && typeof exportedBilliards._syncMeta === 'object');

  // 错误的 kind 快照必须被静默拒绝，不污染当前台球状态
  billiards.importState!({ kind: 'gomoku', balls: [] });
  assert.equal((billiards.exportState!() as Record<string, unknown>).kind, 'billiards');

  // 重开局清除 endedAt
  billiards.importState!({
    ...exportedBilliards,
    phase: 'ended',
    winner: 0,
    _syncMeta: { matchSeq: 1, startedAt: 1000, endedAt: 5000 },
  });
  billiards.performAction('restart');
  const afterRestart = billiards.exportState!() as { _syncMeta?: { endedAt?: number | null } };
  assert.equal(afterRestart._syncMeta?.endedAt, null, 'restart must clear endedAt');
  billiards.dispose();

  // 2) 台球 AI 剪枝后能快速返回合法出杆角度与力度
  const bState = createBilliardsState();
  const shot = pickBilliardsAiShot(bState, () => 0.5);
  assert.ok(Number.isFinite(shot.angle) && shot.power >= 0.1 && shot.power <= 1.0);

  // 3) 斗地主多次重建桌面复用 keepAlive 公共底牌托盘几何体，并拒绝跨棋种快照
  const ddz = createTabletop3DGame('doudizhu', { onHudChange() {}, onBanter() {}, onPlaySfx() {} });
  const ddzSnap = ddz.exportState!() as Record<string, unknown>;
  assert.equal(ddzSnap.kind, 'doudizhu');
  const collectKeepAliveGeos = () => {
    const geos = new Set<THREE.BufferGeometry>();
    ddz.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry?.userData?.keepAlive) geos.add(o.geometry);
    });
    return geos;
  };
  const beforeGeos = collectKeepAliveGeos();
  ddz.importState!({ kind: 'xiangqi', hands: [], kitty: [] });
  assert.equal((ddz.exportState!() as Record<string, unknown>).kind, 'doudizhu');
  ddz.importState!(ddzSnap);
  const afterGeos = collectKeepAliveGeos();
  for (const g of afterGeos) {
    assert.ok(beforeGeos.has(g), 'rebuilding Doudizhu table should reuse cached keepAlive tray geometries');
  }
  ddz.dispose();
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AVATAR_PRESETS,
  AVATAR_PRESET_MAP,
  FIREWORK_TOOLS,
  HEXAGRAMS_64,
  PLAYER_ACTIONS,
  PLAYER_ACTION_MAP,
  PLAYER_TITLE_PRESETS,
  SEASON_LABELS,
  SEASON_ORDER,
  SEASON_SKINS,
  SKIN_MAP,
  TIME_PERIOD_LABELS,
  TIME_PERIOD_ORDER,
  WEAPON_CATALOG,
  WEAPON_MAP,
  answerFollowUpQuestion,
  castBaZi,
  castCeZi,
  castLiuYao,
  castMeiHua,
  castXiaoLiuRen,
  detectCurrentSeason,
  detectCurrentTimePeriod,
  detectDefaultSkinId,
  detectTopicFromQuestion,
  evaluateTiYong,
  getHexagramByTrigrams,
  getSkinForSeason,
  isValidAvatarPreset,
  isValidCustomAvatarDataUrl,
  pickQuizQuestion,
  pickRandomNickname,
  sanitizeNickname,
  sanitizeProfileBio,
  sanitizeProfileTitle,
  textToDivinationNumbers,
} from '../packages/shared/src/index.ts';

test('shared catalog: skins and weapons integrity', () => {
  assert.equal(SEASON_SKINS.length, 4);
  for (const s of SEASON_SKINS) {
    assert.equal(SKIN_MAP[s.id]?.name, s.name);
  }
  assert.equal(WEAPON_CATALOG.length, 3);
  for (const w of WEAPON_CATALOG) {
    assert.equal(WEAPON_MAP[w.id]?.name, w.name);
    assert.ok(w.damage > 0);
    assert.ok(w.cooldownSec > 0 && w.maxRange > 0);
  }
  assert.equal(PLAYER_ACTIONS.length, 5);
  for (const act of PLAYER_ACTIONS) {
    assert.equal(PLAYER_ACTION_MAP[act.id]?.name, act.name);
  }
  assert.equal(FIREWORK_TOOLS.length, 4);
});

test('shared quiz: pickQuizQuestion returns valid questions for all categories', () => {
  for (const cat of ['poetry', 'math', 'mixed'] as const) {
    const q = pickQuizQuestion(cat);
    assert.ok(q.prompt.length > 0);
    assert.ok(q.options.length >= 2);
    assert.ok(q.answerIndex >= 0 && q.answerIndex < q.options.length);
  }
});

test('divination: 64 hexagrams coverage and three classic algorithms', () => {
  // 1) 完整 64 卦覆盖 8x8 所有上下卦组合，无缺失无重复
  assert.equal(HEXAGRAMS_64.length, 64);
  const pairSet = new Set<string>();
  const numSet = new Set<number>();
  for (let u = 1; u <= 8; u++) {
    for (let l = 1; l <= 8; l++) {
      const h = getHexagramByTrigrams(u, l);
      assert.equal(h.upper, u);
      assert.equal(h.lower, l);
      pairSet.add(`${u}-${l}`);
      numSet.add(h.number);
    }
  }
  assert.equal(pairSet.size, 64);
  assert.equal(numSet.size, 64);

  // 2) 铜钱六爻：初爻老阳(9)动变阴，其余少阳(7)静 -> 本卦乾为天，变卦天风姤
  const liuyao = castLiuYao('career', [
    { coins: [1, 1, 1], sum: 9, isYang: true, isMoving: true, label: '老阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
  ]);
  assert.equal(liuyao.primaryName, '乾为天');
  assert.equal(liuyao.changedName, '天风姤');
  assert.deepEqual(liuyao.movingLines, [1]);

  // 3) 梅花易数：输出本卦、互卦、变卦与五行体用判定
  const meihua = castMeiHua('study', 6, 3, new Date('2026-06-01T10:00:00'));
  assert.equal(meihua.primaryName, '水火既济');
  assert.ok(meihua.mutualName && meihua.mutualName.length > 0);
  assert.ok(meihua.changedName && meihua.changedName.length > 0);
  assert.equal(evaluateTiYong('火', '木').relation, '用生体');
  assert.equal(evaluateTiYong('火', '水').relation, '用克体');

  // 4) 小六壬：1(大安) -> +2-1=2(留连) -> +3-1=4(赤口)
  const xlr = castXiaoLiuRen('travel', 1, 2, 3);
  assert.deepEqual(xlr.palacePath, ['大安', '留连', '赤口']);
  assert.equal(xlr.title, '落宫 · 赤口');

  // 5) 自由提问自动归类、心念测字取数与解卦后追问交流
  assert.equal(detectTopicFromQuestion('今年跳槽涨薪机会大吗？'), 'career');
  assert.equal(detectTopicFromQuestion('这次考研能顺利上岸吗'), 'study');
  assert.equal(detectTopicFromQuestion('和喜欢的人能和好吗'), 'love');
  const [n1, n2, n3] = textToDivinationNumbers('今年换工作好不好');
  assert.ok(n1 > 0 && n2 > 0 && n3 > 0);
  const reply = answerFollowUpQuestion(meihua, '什么时候会有转机？');
  assert.ok(reply.includes(meihua.luckyElement));
  const remedy = answerFollowUpQuestion(meihua, '怎么化解开运？');
  assert.ok(remedy.includes(meihua.luckyDirection));

  // 6) 随心测字：精选字象意 + 通用汉字回退
  const czKnown = castCeZi('明', 'career', new Date('2026-06-01T10:00:00'));
  assert.equal(czKnown.ceziInfo?.char, '明');
  assert.equal(czKnown.ceziInfo?.element, '火');
  assert.equal(czKnown.fortune, '上上签');
  const czAny = castCeZi('渊', 'overall', new Date('2026-06-01T10:00:00'));
  assert.equal(czAny.ceziInfo?.char, '渊');
  assert.ok(czAny.analysis.includes('渊'));

  // 7) 四柱八字：验证 2000-01-01 戊午日、己卯年(立春前)、丙子月、戊午时(五鼠遁：戊癸壬子起 -> 午为戊午)
  const bz = castBaZi(
    { year: 2000, month: 1, day: 1, shichenIndex: 7, gender: 'male' },
    new Date('2026-06-01T12:00:00'),
  );
  assert.equal(bz.baziInfo?.yearPillar, '己卯');
  assert.equal(bz.baziInfo?.monthPillar, '丙子');
  assert.equal(bz.baziInfo?.dayPillar, '戊午');
  assert.equal(bz.baziInfo?.hourPillar, '戊午');
  assert.equal(bz.baziInfo?.flowYearPillar, '丙午');
  const sumEl = Object.values(bz.baziInfo!.elementCounts).reduce((a, b) => a + b, 0);
  assert.equal(sumEl, 8);
});

test('divination & quiz fixes: moving-line topicAdvice consistency, BaZi date clamp/Lichun/strong-self scoring, quiz exclusion', () => {
  // 1) 铜钱六爻 >=3 动爻按变卦定吉凶时，topicAdvice 必须与变卦吉凶一致（乾为天上上签 -> 天地否下签转运）
  const lyPromoted = castLiuYao('career', [
    { coins: [1, 1, 1], sum: 9, isYang: true, isMoving: true, label: '老阳' },
    { coins: [1, 1, 1], sum: 9, isYang: true, isMoving: true, label: '老阳' },
    { coins: [1, 1, 1], sum: 9, isYang: true, isMoving: true, label: '老阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
  ]);
  assert.equal(lyPromoted.primaryName, '乾为天');
  assert.equal(lyPromoted.changedName, '天地否');
  assert.equal(lyPromoted.fortune, '下签转运');
  assert.ok(lyPromoted.topicAdvice.includes('守成'), 'Promoted 下签转运 should emit cautious topicAdvice');

  // 2) 四柱八字：2023-02-31 应自动钳位到 2023-02-28，与直接传入 2023-02-28 日柱完全一致
  const bzClamped = castBaZi({ year: 2023, month: 2, day: 31, shichenIndex: 7, gender: 'male' }, new Date('2026-06-01'));
  const bzExact = castBaZi({ year: 2023, month: 2, day: 28, shichenIndex: 7, gender: 'male' }, new Date('2026-06-01'));
  assert.equal(bzClamped.baziInfo?.dayPillar, bzExact.baziInfo?.dayPillar);

  // 3) 流年立春边界：2026-01-20（立春前）仍属 2025 乙巳流年，2026-02-05（立春后）为 2026 丙午流年
  const bzBeforeLichun = castBaZi({ year: 2000, month: 1, day: 1, shichenIndex: 7, gender: 'male' }, new Date('2026-01-20T12:00:00'));
  const bzAfterLichun = castBaZi({ year: 2000, month: 1, day: 1, shichenIndex: 7, gender: 'male' }, new Date('2026-02-05T12:00:00'));
  assert.equal(bzBeforeLichun.baziInfo?.flowYearPillar, '乙巳');
  assert.equal(bzAfterLichun.baziInfo?.flowYearPillar, '丙午');

  // 4) 身旺（偏旺）逢喜用神流年应断「上上签」而非负面评分
  // 2000-01-01 午时：己卯/丙子/戊午/戊午 -> 戊土日主，火2+土3=5 偏旺，喜用「金」；2030 庚戌年（天干庚属金）应为上上签！
  const bzStrongFavorable = castBaZi({ year: 2000, month: 1, day: 1, shichenIndex: 7, gender: 'male' }, new Date('2030-06-01T12:00:00'));
  assert.equal(bzStrongFavorable.baziInfo?.strength, '偏旺');
  assert.equal(bzStrongFavorable.luckyElement, '金');
  assert.equal(bzStrongFavorable.fortune, '上上签');

  // 5) 古诗出题支持排除最近已出题 ID，避免连续抽到同一题
  const exclude = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11'];
  const picked = pickQuizQuestion('poetry', exclude);
  assert.equal(picked.id, 'p12');
});

test('environment defaults: detectCurrentSeason and detectCurrentTimePeriod follow real calendar and clock', () => {
  assert.deepEqual(SEASON_ORDER, ['spring', 'summer', 'autumn', 'winter']);
  for (const s of SEASON_ORDER) {
    assert.ok(SEASON_LABELS[s].length > 0);
  }
  assert.deepEqual(TIME_PERIOD_ORDER, ['dawn', 'morning', 'noon', 'afternoon', 'sunset', 'night']);
  for (const tp of TIME_PERIOD_ORDER) {
    assert.ok(TIME_PERIOD_LABELS[tp].length > 0);
  }

  // 全年 12 个月按北半球气象四季映射：3-5 春、6-8 夏、9-11 秋、12-2 冬
  const expectedByMonth = [
    'winter', 'winter',
    'spring', 'spring', 'spring',
    'summer', 'summer', 'summer',
    'autumn', 'autumn', 'autumn',
    'winter',
  ] as const;
  for (let m = 0; m < 12; m++) {
    assert.equal(
      detectCurrentSeason(new Date(2026, m, 15, 12, 0)),
      expectedByMonth[m],
      `Month ${m + 1} should map to ${expectedByMonth[m]}`,
    );
  }

  // 6 大时辰边界核验
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 6, 6, 0)), 'dawn');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 6, 9, 0)), 'morning');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 6, 12, 30)), 'noon');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 6, 15, 30)), 'afternoon');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 6, 18, 33)), 'sunset');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 6, 21, 0)), 'night');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 6, 3, 0)), 'night');

  // 四季默认华服映射
  assert.equal(getSkinForSeason('spring'), 'spring_willow');
  assert.equal(getSkinForSeason('summer'), 'summer_lotus');
  assert.equal(getSkinForSeason('autumn'), 'autumn_maple');
  assert.equal(getSkinForSeason('winter'), 'winter_snow');
  assert.equal(detectDefaultSkinId(new Date(2026, 3, 15)), 'spring_willow');
  assert.equal(detectDefaultSkinId(new Date(2026, 6, 15)), 'summer_lotus');
  assert.equal(detectDefaultSkinId(new Date(2026, 9, 15)), 'autumn_maple');
  assert.equal(detectDefaultSkinId(new Date(2026, 11, 6)), 'winter_snow');
});

test('player profile: presets, sanitizers and avatar validation', () => {
  assert.equal(AVATAR_PRESETS.length, 8);
  for (const preset of AVATAR_PRESETS) {
    assert.equal(AVATAR_PRESET_MAP[preset.id]?.name, preset.name);
    assert.equal(isValidAvatarPreset(preset.id), true);
  }
  assert.equal(isValidAvatarPreset('unknown_preset'), false);
  assert.ok(PLAYER_TITLE_PRESETS.length >= 6);

  assert.equal(sanitizeNickname('  明湖剑仙  '), '明湖剑仙');
  assert.equal(sanitizeNickname('一二三四五六七八九十一二三四'), '一二三四五六七八九十一二');
  assert.equal(sanitizeProfileTitle('  超然赏灯客超长  '), '超然赏灯客超长');
  assert.equal(sanitizeProfileTitle('一二三四五六七八九'), '一二三四五六七八');
  assert.equal(sanitizeProfileBio('第一行\n第二行'), '第一行 第二行');

  assert.equal(isValidCustomAvatarDataUrl('data:image/jpeg;base64,AAAA'), true);
  assert.equal(isValidCustomAvatarDataUrl('data:image/svg+xml;base64,AAAA'), false);
  assert.equal(isValidCustomAvatarDataUrl('https://example.com/a.png'), false);

  const rolled = pickRandomNickname('明湖剑仙');
  assert.notEqual(rolled, '明湖剑仙');
  assert.ok(rolled.length >= 2 && rolled.length <= 12);
});

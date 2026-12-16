import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AVATAR_PRESETS,
  AVATAR_PRESET_MAP,
  FESTIVAL_LABELS,
  FESTIVAL_ORDER,
  FIREWORK_TOOLS,
  HEXAGRAMS_64,
  MOON_PHASE_LABELS,
  PLAYER_ACTIONS,
  PLAYER_ACTION_MAP,
  PLAYER_TITLE_PRESETS,
  SCENE_PRESETS,
  SEASON_LABELS,
  SEASON_ORDER,
  SEASON_SKINS,
  SKIN_MAP,
  TIME_PERIOD_LABELS,
  TIME_PERIOD_ORDER,
  VALID_VEHICLES,
  WEATHER_LABELS,
  WEATHER_ORDER,
  WEAPON_CATALOG,
  WEAPON_MAP,
  answerFollowUpQuestion,
  buildShowcaseMoonVectors,
  castBaZi,
  castCeZi,
  castLiuYao,
  castMeiHua,
  castXiaoLiuRen,
  classifyFortuneGreetingSlot,
  compute3DRayHit,
  computeJinanAstronomy,
  getFortuneNpcGreeting,
  getVehicleCnName,
  getVehicleMaxHp,
  getVehicleMaxPassengers,
  detectCurrentFestival,
  detectCurrentSeason,
  detectCurrentTimePeriod,
  detectDefaultSkinId,
  detectTopicFromQuestion,
  evaluateTiYong,
  formatDurationHM,
  formatHourHM,
  getHexagramByTrigrams,
  getSkinForSeason,
  gregorianToLunar,
  isValidAvatarPreset,
  isValidCustomAvatarDataUrl,
  normalizeTimePeriod,
  pickQuizQuestion,
  pickRandomNickname,
  resolveLivingActivity,
  resolveSeasonForWeather,
  resolveWeatherForSeason,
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
  const exclude = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p13', 'p14'];
  const picked = pickQuizQuestion('poetry', exclude);
  assert.equal(picked.id, 'p12');
});

test('environment defaults: detectCurrentSeason and detectCurrentTimePeriod follow Jinan real calendar and astronomy', () => {
  assert.deepEqual(SEASON_ORDER, ['spring', 'summer', 'autumn', 'winter']);
  for (const s of SEASON_ORDER) {
    assert.ok(SEASON_LABELS[s].length > 0);
  }
  assert.deepEqual(TIME_PERIOD_ORDER, ['dawn', 'morning', 'noon', 'sunset', 'evening', 'midnight']);
  for (const tp of TIME_PERIOD_ORDER) {
    assert.ok(TIME_PERIOD_LABELS[tp].length > 0);
  }
  assert.equal(normalizeTimePeriod('afternoon'), 'noon');
  assert.equal(normalizeTimePeriod('night'), 'evening');
  assert.equal(WEATHER_ORDER.length, 5);
  for (const w of WEATHER_ORDER) assert.ok(WEATHER_LABELS[w].length > 0);
  assert.equal(FESTIVAL_ORDER.length, 6);
  for (const f of FESTIVAL_ORDER) assert.ok(FESTIVAL_LABELS[f].length > 0);
  assert.equal(SCENE_PRESETS.length, 8);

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

  // 冬至（昼短夜长：~07:23 日出、~17:01 日落）6 大精华时相边界核验
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 21, 7, 15)), 'dawn');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 21, 9, 30)), 'morning');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 21, 12, 30)), 'noon');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 21, 16, 30)), 'sunset');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 21, 18, 0)), 'evening'); // 冬天 18:00 已华灯初上
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 21, 22, 30)), 'midnight');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 11, 21, 3, 0)), 'midnight');

  // 夏至（昼长夜短：~04:53 日出、~19:34 日落）19:00 仍在夕阳晚照，20:30 才入华灯夜
  assert.equal(detectCurrentTimePeriod(new Date(2026, 5, 21, 5, 0)), 'dawn');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 5, 21, 19, 0)), 'sunset');
  assert.equal(detectCurrentTimePeriod(new Date(2026, 5, 21, 20, 30)), 'evening');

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

test('Jinan astronomy: day length, solar altitude, lunar phases, Chinese lunar calendar, festivals & living activity', () => {
  // 1) 夏至昼长夜短 vs 冬至昼短夜长（济南 36.67°N, 117.02°E）
  const summerSolstice = computeJinanAstronomy(new Date(2026, 5, 22, 12, 14));
  const winterSolstice = computeJinanAstronomy(new Date(2026, 11, 22, 12, 10));
  assert.ok(summerSolstice.dayLengthHours > 14.4 && summerSolstice.dayLengthHours < 14.9, `summer dayLength=${summerSolstice.dayLengthHours}`);
  assert.ok(winterSolstice.dayLengthHours > 9.4 && winterSolstice.dayLengthHours < 9.9, `winter dayLength=${winterSolstice.dayLengthHours}`);
  assert.ok(summerSolstice.dayLengthHours - winterSolstice.dayLengthHours > 4.8);
  assert.ok(summerSolstice.sunAltitudeDeg > 75 && summerSolstice.sunAltitudeDeg < 78);
  assert.ok(winterSolstice.sunAltitudeDeg > 28.5 && winterSolstice.sunAltitudeDeg < 31.5);
  assert.ok(summerSolstice.sunsetHour > 19.3 && summerSolstice.sunsetHour < 19.8);
  assert.ok(winterSolstice.sunsetHour > 16.8 && winterSolstice.sunsetHour < 17.3);
  assert.equal(summerSolstice.solarTerm, '夏至');
  assert.equal(winterSolstice.solarTerm, '冬至');
  assert.equal(formatHourHM(17.5), '17:30');
  assert.equal(formatDurationHM(9.65), '9时39分');

  // 2) 1990–2060 压缩农历表与 5 大节庆精确校验
  const springFest2026 = gregorianToLunar(new Date(2026, 1, 17));
  assert.equal(springFest2026.month, 1);
  assert.equal(springFest2026.day, 1);
  assert.equal(springFest2026.label, '正月初一');
  assert.equal(detectCurrentFestival(new Date(2026, 1, 17)), 'spring_festival');

  const dragonBoat2026 = gregorianToLunar(new Date(2026, 5, 19));
  assert.equal(dragonBoat2026.label, '五月初五');
  assert.equal(detectCurrentFestival(new Date(2026, 5, 19)), 'dragon_boat');

  const midAutumn2026 = gregorianToLunar(new Date(2026, 8, 25));
  assert.equal(midAutumn2026.label, '八月十五');
  assert.equal(detectCurrentFestival(new Date(2026, 8, 25)), 'mid_autumn');

  assert.equal(detectCurrentFestival(new Date(2026, 0, 1)), 'new_year');
  assert.equal(detectCurrentFestival(new Date(2026, 9, 1)), 'national_day');
  assert.equal(detectCurrentFestival(new Date(2026, 3, 12)), 'none');

  // 3) 月相圆缺：正月初一近新月、中秋八月十五近满月
  const newMoonSnap = computeJinanAstronomy(new Date(2026, 1, 17, 20, 0));
  const fullMoonSnap = computeJinanAstronomy(new Date(2026, 8, 25, 22, 0));
  assert.ok(newMoonSnap.moonIllumination < 0.05, `new moon illum=${newMoonSnap.moonIllumination}`);
  assert.equal(newMoonSnap.moonPhaseKey, 'new');
  assert.ok(fullMoonSnap.moonIllumination > 0.95, `full moon illum=${fullMoonSnap.moonIllumination}`);
  assert.equal(fullMoonSnap.moonPhaseKey, 'full');
  assert.equal(MOON_PHASE_LABELS[fullMoonSnap.moonPhaseKey], '满月');

  // 展示月相向量物理一致性（满月光源指向 -moonDir，新月指向 +moonDir）
  const fullVec = buildShowcaseMoonVectors('full');
  const fullDot =
    fullVec.moonDir[0] * fullVec.moonLightDir[0] +
    fullVec.moonDir[1] * fullVec.moonLightDir[1] +
    fullVec.moonDir[2] * fullVec.moonLightDir[2];
  assert.ok(fullDot < -0.99, `full moon dot=${fullDot}`);

  // 4) 活体生态作息（华灯夜热闹亮灯 vs 深夜归寝熄灯）与防穿帮联动
  const eveningAct = resolveLivingActivity('evening', 'clear');
  const midnightAct = resolveLivingActivity('midnight', 'clear');
  assert.equal(eveningAct.defaultChaoranLit, true);
  assert.equal(eveningAct.busActive, true);
  assert.ok(eveningAct.pedestrianRatio >= 0.8);
  assert.equal(eveningAct.lampIntensity, 1.0);
  assert.equal(midnightAct.defaultChaoranLit, false);
  assert.equal(midnightAct.busActive, false);
  assert.ok(midnightAct.pedestrianRatio <= 0.05);
  assert.ok(midnightAct.lampIntensity <= 0.25);

  assert.equal(resolveSeasonForWeather('summer', 'heavy_snow'), 'winter');
  assert.equal(resolveWeatherForSeason('summer', 'heavy_snow'), 'clear');
  assert.equal(resolveWeatherForSeason('winter', 'thunderstorm'), 'heavy_snow');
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

test('shared hardening: fortune greeting slots, BaZi NaN resilience, and ray hit normalization', () => {
  // 新版五维天象标签：子丑·星河应判夜，辰巳·晴岚应判昼（不能被“辰”误判拂晓）
  assert.equal(classifyFortuneGreetingSlot({ timePeriod: 'midnight', timeLabel: '子丑 · 星河' }), 'night');
  assert.equal(classifyFortuneGreetingSlot({ timePeriod: 'morning', timeLabel: '辰巳 · 晴岚' }), 'day');
  assert.equal(classifyFortuneGreetingSlot({ timePeriod: 'dawn', timeLabel: '卯时 · 破晓' }), 'dawn');
  assert.equal(classifyFortuneGreetingSlot({ timeLabel: '子丑 · 星河' }), 'night');
  assert.equal(classifyFortuneGreetingSlot({ timeLabel: '辰巳 · 晴岚' }), 'day');
  assert.ok(
    getFortuneNpcGreeting({ season: 'summer', timePeriod: 'midnight', timeLabel: '子丑 · 星河' }).line.includes('夜静星垂'),
  );
  assert.ok(
    !getFortuneNpcGreeting({ season: 'summer', timePeriod: 'morning', timeLabel: '辰巳 · 晴岚' }).line.includes('晨露未晞'),
  );

  // castBaZi 面对 NaN / Infinity 表单脏输入不崩溃
  const safeBz = castBaZi({ year: Number.NaN, month: Number.NaN, day: Number.POSITIVE_INFINITY, shichenIndex: Number.NaN, gender: 'female' });
  assert.ok(safeBz.title.length > 0 && safeBz.baziInfo?.yearPillar.length === 2);

  // compute3DRayHit 对非单位方向向量与零向量保持正确
  const nonUnit = compute3DRayHit(0, 0, 0, 0, 0, 10, 50, 0, 0, 20, 1.5);
  assert.equal(nonUnit.hit, true);
  assert.ok(Math.abs(nonUnit.proj - 20) < 1e-6);
  assert.equal(compute3DRayHit(0, 0, 0, 0, 0, 0, 50, 0, 0, 0, 2).hit, false);
});

test('motorcycle vehicle rules', () => {
  assert.equal(VALID_VEHICLES.has('moto'), true);
  assert.equal(getVehicleMaxHp('moto'), 120);
  assert.equal(getVehicleMaxPassengers('moto'), 1);
  assert.equal(getVehicleCnName('moto'), '体素摩托');
});

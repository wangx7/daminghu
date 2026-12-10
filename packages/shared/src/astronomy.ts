/**
 * 济南大明湖实测经纬度（36.67°N, 117.02°E, UTC+8）轻量天文历法与农历内核
 * - 太阳实时高度角/方位角、赤纬、均时差、真实日出日落时刻与昼夜长短
 * - 太阳黄经推导二十四节气、传统十二时辰
 * - 简化高精度月球星历：真实月龄、月相圆缺、月出月落、世界坐标方位向量（+X东 / -Z北 / +Z南 / +Y天顶）
 * - 1990–2060 经校验压缩农历表（约 0.5KB），精确推算春节/元宵/端午/中秋与初一/十五
 */

export const DAMING_COORDS = {
  latDeg: 36.67,
  lonDeg: 117.02,
  tzOffsetHours: 8,
} as const;

export const SYNODIC_MONTH_DAYS = 29.530588853;

export type MoonPhaseKey =
  | 'new'
  | 'waxing_crescent'
  | 'first_quarter'
  | 'waxing_gibbous'
  | 'full'
  | 'waning_gibbous'
  | 'last_quarter'
  | 'waning_crescent';

export const MOON_PHASE_LABELS: Record<MoonPhaseKey, string> = {
  new: '新月',
  waxing_crescent: '蛾眉月',
  first_quarter: '上弦月',
  waxing_gibbous: '盈凸月',
  full: '满月',
  waning_gibbous: '亏凸月',
  last_quarter: '下弦月',
  waning_crescent: '残月',
};

export interface ShichenInfo {
  index: number; // 0..11 (子..亥)
  branch: string; // '子'..'亥'
  label: string; // '子时'..'亥时'
  alias: string; // '夜半'..'人定'
}

export const SHICHEN_LIST: readonly ShichenInfo[] = [
  { index: 0, branch: '子', label: '子时', alias: '夜半' },
  { index: 1, branch: '丑', label: '丑时', alias: '鸡鸣' },
  { index: 2, branch: '寅', label: '寅时', alias: '平旦' },
  { index: 3, branch: '卯', label: '卯时', alias: '日出' },
  { index: 4, branch: '辰', label: '辰时', alias: '食时' },
  { index: 5, branch: '巳', label: '巳时', alias: '隅中' },
  { index: 6, branch: '午', label: '午时', alias: '日中' },
  { index: 7, branch: '未', label: '未时', alias: '日昳' },
  { index: 8, branch: '申', label: '申时', alias: '晡时' },
  { index: 9, branch: '酉', label: '酉时', alias: '日入' },
  { index: 10, branch: '戌', label: '戌时', alias: '黄昏' },
  { index: 11, branch: '亥', label: '亥时', alias: '人定' },
] as const;

export const SOLAR_TERMS_24: readonly string[] = [
  '春分', '清明', '谷雨', '立夏', '小满', '芒种',
  '夏至', '小暑', '大暑', '立秋', '处暑', '白露',
  '秋分', '寒露', '霜降', '立冬', '小雪', '大雪',
  '冬至', '小寒', '大寒', '立春', '雨水', '惊蛰',
] as const;

export interface LunarDateInfo {
  year: number;
  month: number; // 1..12
  day: number; // 1..30
  isLeap: boolean;
  monthLabel: string; // '正月'..'腊月' (带'闰'前缀)
  dayLabel: string; // '初一'..'三十'
  label: string; // 例如 '八月十五'
}

export interface JinanAstronomySnapshot {
  /** 输入日期的本地小时 (0..24) */
  localHour: number;
  /** 太阳世界坐标单位方向 (+X东, +Y天顶, -Z北, +Z南) */
  sunDir: readonly [number, number, number];
  sunAltitudeDeg: number;
  sunAzimuthDeg: number;
  sunDeclinationDeg: number;
  sunLongitudeDeg: number;
  /** 当日济南真实日出/正午/日落时刻（北京时间小数小时） */
  sunriseHour: number;
  solarNoonHour: number;
  sunsetHour: number;
  dayLengthHours: number;
  nightLengthHours: number;
  /** 超然楼随当日日落动态亮灯与常规熄灯时刻 */
  chaoranLightOnHour: number;
  chaoranLightOffHour: number;
  /** 月球世界坐标单位方向 (+X东, +Y天顶, -Z北, +Z南) */
  moonDir: readonly [number, number, number];
  moonAltitudeDeg: number;
  moonAzimuthDeg: number;
  isMoonUp: boolean;
  nextMoonriseHour: number | null;
  /** 月相周期 0(新月) -> 0.25(上弦) -> 0.5(满月) -> 0.75(下弦) -> 1 */
  moonPhase: number;
  moonAgeDays: number;
  /** 月面受光面积比例 0..1 */
  moonIllumination: number;
  moonPhaseKey: MoonPhaseKey;
  moonPhaseLabel: string;
  /** 二十四节气与十二时辰 */
  solarTerm: string;
  shichen: ShichenInfo;
  /** 农历日期 */
  lunar: LunarDateInfo;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const LAT_RAD = DAMING_COORDS.latDeg * DEG2RAD;
const SIN_LAT = Math.sin(LAT_RAD);
const COS_LAT = Math.cos(LAT_RAD);

function mod360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function wrap180(deg: number): number {
  const m = mod360(deg);
  return m > 180 ? m - 360 : m;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 公历 (year, month 1..12, day 1..31, utcHour) 转儒略日 JD
 */
export function toJulianDay(year: number, month: number, day: number, utcHour = 0): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    utcHour / 24 +
    B -
    1524.5
  );
}

/**
 * 将实时 UTC 时间戳转换为济南北京时间（UTC+8）对应的本地日历 Date，
 * 确保任意时区访客在实时天象模式下都能看到真实的济南日月与昼夜。
 */
export function toJinanClockDate(instant: Date = new Date()): Date {
  const cstMs = instant.getTime() + DAMING_COORDS.tzOffsetHours * 3600_000;
  const cst = new Date(cstMs);
  return new Date(
    cst.getUTCFullYear(),
    cst.getUTCMonth(),
    cst.getUTCDate(),
    cst.getUTCHours(),
    cst.getUTCMinutes(),
    cst.getUTCSeconds(),
    cst.getUTCMilliseconds(),
  );
}

/**
 * 将本地 Date 的年月日时分秒按济南北京时间 (UTC+8) 转换为儒略日，消除不同时区机器测试漂移
 */
function dateToJinanJD(date: Date, overrideLocalHour?: number): {
  jd: number;
  localHour: number;
  year: number;
  month: number;
  day: number;
} {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const localHour =
    overrideLocalHour !== undefined
      ? ((overrideLocalHour % 24) + 24) % 24
      : date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const utcHour = localHour - DAMING_COORDS.tzOffsetHours;
  const jd = toJulianDay(year, month, day, utcHour);
  return { jd, localHour, year, month, day };
}

/**
 * 将天球高度角/方位角（北=0° 顺时针 东=90° 南=180° 西=270°）映射到大明湖 3D 世界坐标
 * 地图坐标系：+X 东 / -X 西 / -Z 北 / +Z 南 / +Y 天顶
 */
export function altAzToWorldDir(altRad: number, azRad: number): [number, number, number] {
  const cosAlt = Math.cos(altRad);
  const x = cosAlt * Math.sin(azRad);
  const y = Math.sin(altRad);
  const z = -cosAlt * Math.cos(azRad);
  return [x, y, z];
}

function equatorialToHorizontal(raDeg: number, decRad: number, lstDeg: number): {
  altRad: number;
  azRad: number;
} {
  const haRad = wrap180(lstDeg - raDeg) * DEG2RAD;
  const sinDec = Math.sin(decRad);
  const cosDec = Math.cos(decRad);
  const sinAlt = clamp(SIN_LAT * sinDec + COS_LAT * cosDec * Math.cos(haRad), -1, 1);
  const altRad = Math.asin(sinAlt);
  const azRad = Math.atan2(
    -Math.sin(haRad) * cosDec,
    sinDec * COS_LAT - cosDec * SIN_LAT * Math.cos(haRad),
  );
  return { altRad, azRad };
}

function computeSolarCore(jd: number) {
  const d = jd - 2451545.0;
  const gDeg = mod360(357.5291 + 0.98560028 * d);
  const qDeg = mod360(280.459 + 0.98564736 * d);
  const gRad = gDeg * DEG2RAD;
  const lonDeg = mod360(qDeg + 1.915 * Math.sin(gRad) + 0.02 * Math.sin(2 * gRad));
  const lonRad = lonDeg * DEG2RAD;
  const epsDeg = 23.439 - 0.00000036 * d;
  const epsRad = epsDeg * DEG2RAD;

  const raDeg = mod360(Math.atan2(Math.cos(epsRad) * Math.sin(lonRad), Math.cos(lonRad)) * RAD2DEG);
  const decRad = Math.asin(clamp(Math.sin(epsRad) * Math.sin(lonRad), -1, 1));
  const gmstHours = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24;
  const lstDeg = mod360(gmstHours * 15 + DAMING_COORDS.lonDeg);

  // 均时差（分钟）
  const eotMin = wrap180(qDeg - raDeg) * 4;

  return { d, lonDeg, epsRad, raDeg, decRad, lstDeg, eotMin };
}

function computeLunarCore(d: number, sunLonDeg: number, epsRad: number, lstDeg: number) {
  const L = mod360(218.316 + 13.176396 * d);
  const M = mod360(134.963 + 13.064993 * d);
  const F = mod360(93.272 + 13.22935 * d);
  const D = mod360(L - sunLonDeg);

  const mRad = M * DEG2RAD;
  const fRad = F * DEG2RAD;
  const dRad = D * DEG2RAD;

  // 加入出差项与二均差项，月相与月球位置精度提升至 ~0.3°
  const moonLonDeg = mod360(
    L +
      6.289 * Math.sin(mRad) +
      1.274 * Math.sin(2 * dRad - mRad) +
      0.658 * Math.sin(2 * dRad) -
      0.186 * Math.sin(mod360(357.5291 + 0.98560028 * d) * DEG2RAD),
  );
  const moonLatDeg = 5.128 * Math.sin(fRad);

  const lam = moonLonDeg * DEG2RAD;
  const bet = moonLatDeg * DEG2RAD;
  const sinEps = Math.sin(epsRad);
  const cosEps = Math.cos(epsRad);

  const sinDec = clamp(Math.sin(bet) * cosEps + Math.cos(bet) * sinEps * Math.sin(lam), -1, 1);
  const decRad = Math.asin(sinDec);
  const raDeg = mod360(
    Math.atan2(Math.sin(lam) * cosEps - Math.tan(bet) * sinEps, Math.cos(lam)) * RAD2DEG,
  );

  const { altRad, azRad } = equatorialToHorizontal(raDeg, decRad, lstDeg);
  const elongationDeg = mod360(moonLonDeg - sunLonDeg);
  const phase = elongationDeg / 360;
  const illumination = (1 - Math.cos(elongationDeg * DEG2RAD)) * 0.5;

  return { altRad, azRad, phase, illumination };
}

export function classifyMoonPhase(phase: number): MoonPhaseKey {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.04 || p >= 0.96) return 'new';
  if (p < 0.215) return 'waxing_crescent';
  if (p < 0.285) return 'first_quarter';
  if (p < 0.45) return 'waxing_gibbous';
  if (p < 0.55) return 'full';
  if (p < 0.715) return 'waning_gibbous';
  if (p < 0.785) return 'last_quarter';
  return 'waning_crescent';
}

export function getShichen(localHour: number): ShichenInfo {
  const h = ((localHour % 24) + 24) % 24;
  // 子时 23:00–01:00 -> index 0, 丑时 01:00–03:00 -> index 1 ...
  const idx = Math.floor(((h + 1) % 24) / 2);
  return SHICHEN_LIST[idx] ?? SHICHEN_LIST[0]!;
}

export function getSolarTermFromLongitude(sunLonDeg: number): string {
  const idx = Math.floor(mod360(sunLonDeg) / 15) % 24;
  return SOLAR_TERMS_24[idx] ?? '春分';
}

// 1990–2060 农历年编码表（经紫金山天文台/ICU中国历逐日连续校验）：
// 低 4 位为闰月月份（0 表示无闰月），高 13 位为该年各月大小（bit i = 1 表示 30 天，0 表示 29 天）。
// 起始基准：1990 年农历正月初一 = 公历 1990-01-27（距 1990-01-01 偏移 26 天）。
const LUNAR_BASE_YEAR = 1990;
const LUNAR_BASE_UTC_DAY = Math.floor(Date.UTC(1990, 0, 27) / 86400000);
const LUNAR_CODES_1990_2060: readonly number[] = [
  0x1e925, 0x0e920, 0x0d260, 0x0a563, 0x0a570, 0x14d68, 0x035a0, 0x06d50, 0x0ec95, 0x07490,
  0x06930, 0x152b4, 0x052b0, 0x0a5b0, 0x155a2, 0x056a0, 0x1b557, 0x0ba40, 0x0b490, 0x1a935,
  0x0a950, 0x052d0, 0x0a6d4, 0x0ab50, 0x15aa9, 0x05d20, 0x0da50, 0x1d4a6, 0x0e4a0, 0x0c950,
  0x152e4, 0x05560, 0x0ab50, 0x15b22, 0x06d20, 0x0ea56, 0x0f250, 0x064a0, 0x0c975, 0x04ab0,
  0x055b0, 0x0ad63, 0x0b690, 0x1752b, 0x0b520, 0x0b250, 0x1a4b6, 0x0a4b0, 0x04ab0, 0x055b5,
  0x05ad0, 0x0b6a0, 0x1b522, 0x0d920, 0x1d257, 0x0d250, 0x0a550, 0x14ad5, 0x04b60, 0x05b50,
  0x0daa3, 0x0ec90, 0x1e928, 0x0e920, 0x0d260, 0x0a566, 0x0a570, 0x04d60, 0x06d54, 0x07550,
  0x07490,
];

const LUNAR_MONTH_NAMES = [
  '', '正月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '冬月', '腊月',
];
const LUNAR_DAY_PREFIX = ['初', '十', '廿', '三'];
const LUNAR_DIGITS = ['十', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

function formatLunarDay(day: number): string {
  if (day === 10) return '初十';
  if (day === 20) return '二十';
  if (day === 30) return '三十';
  const tens = Math.floor(day / 10);
  const ones = day % 10;
  return `${LUNAR_DAY_PREFIX[tens] ?? ''}${LUNAR_DIGITS[ones] ?? ''}`;
}

function buildLunarInfo(year: number, month: number, day: number, isLeap: boolean): LunarDateInfo {
  const monthLabel = `${isLeap ? '闰' : ''}${LUNAR_MONTH_NAMES[month] ?? `${month}月`}`;
  const dayLabel = formatLunarDay(day);
  return { year, month, day, isLeap, monthLabel, dayLabel, label: `${monthLabel}${dayLabel}` };
}

/**
 * 公历日期转中国农历（1990–2060 精确查表，超范围按朔望月近似兜底）
 */
export function gregorianToLunar(date: Date = new Date()): LunarDateInfo {
  const utcDay = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  let offset = utcDay - LUNAR_BASE_UTC_DAY;

  if (offset >= 0) {
    for (let yi = 0; yi < LUNAR_CODES_1990_2060.length; yi++) {
      const code = LUNAR_CODES_1990_2060[yi];
      if (code === undefined) continue;
      const leapMonth = code & 0x0f;
      const mask = code >> 4;
      const monthCount = leapMonth > 0 ? 13 : 12;

      let yearDays = 0;
      for (let slot = 0; slot < monthCount; slot++) {
        yearDays += (mask & (1 << slot)) !== 0 ? 30 : 29;
      }
      if (offset < yearDays) {
        let curMonth = 1;
        let seenLeap = false;
        for (let slot = 0; slot < monthCount; slot++) {
          const isLeap = leapMonth > 0 && !seenLeap && curMonth === leapMonth + 1;
          const mNum = isLeap ? leapMonth : curMonth;
          const len = (mask & (1 << slot)) !== 0 ? 30 : 29;
          if (offset < len) {
            return buildLunarInfo(LUNAR_BASE_YEAR + yi, mNum, offset + 1, isLeap);
          }
          offset -= len;
          if (isLeap) {
            seenLeap = true;
          } else {
            curMonth++;
          }
        }
      }
      offset -= yearDays;
    }
  }

  // 超出查表年份范围时按近似朔望月兜底
  const approxAge = (((utcDay - LUNAR_BASE_UTC_DAY) % SYNODIC_MONTH_DAYS) + SYNODIC_MONTH_DAYS) % SYNODIC_MONTH_DAYS;
  const approxDay = clamp(Math.floor(approxAge) + 1, 1, 30);
  const approxMonth = ((date.getMonth() + 11) % 12) + 1;
  return buildLunarInfo(date.getFullYear(), approxMonth, approxDay, false);
}

/**
 * 估算未来 24 小时内下一次月出时刻（北京时间小数小时）
 */
function findNextMoonriseHour(date: Date, startLocalHour: number): number | null {
  const stepHours = 0.5;
  let prevAlt: number | null = null;
  for (let i = 0; i <= 48; i++) {
    const h = startLocalHour + i * stepHours;
    const dayShift = Math.floor(h / 24);
    const hInDay = ((h % 24) + 24) % 24;
    const jd = toJulianDay(
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate() + dayShift,
      hInDay - DAMING_COORDS.tzOffsetHours,
    );
    const sol = computeSolarCore(jd);
    const lun = computeLunarCore(sol.d, sol.lonDeg, sol.epsRad, sol.lstDeg);
    if (prevAlt !== null && prevAlt <= 0 && lun.altRad > 0) {
      const frac = -prevAlt / (lun.altRad - prevAlt + 1e-6);
      return (((startLocalHour + (i - 1 + frac) * stepHours) % 24) + 24) % 24;
    }
    prevAlt = lun.altRad;
  }
  return null;
}

/**
 * 计算济南大明湖在指定日期时刻的完整天文快照（昼长夜短、太阳位置、月相月出、节气农历）
 */
export function computeJinanAstronomy(
  date: Date = new Date(),
  overrideLocalHour?: number,
): JinanAstronomySnapshot {
  const { jd, localHour } = dateToJinanJD(date, overrideLocalHour);

  // 用当日正午估算当日的太阳赤纬与均时差，得到稳定的日出日落与昼长
  const jdNoon = toJulianDay(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
    12 - DAMING_COORDS.tzOffsetHours,
  );
  const noonSol = computeSolarCore(jdNoon);
  const solarNoonHour =
    12 + (DAMING_COORDS.tzOffsetHours * 15 - DAMING_COORDS.lonDeg) / 15 - noonSol.eotMin / 60;
  const sinHor = Math.sin(-0.833 * DEG2RAD);
  const cosH0 = clamp(
    (sinHor - SIN_LAT * Math.sin(noonSol.decRad)) / (COS_LAT * Math.cos(noonSol.decRad)),
    -1,
    1,
  );
  const halfDayHours = (Math.acos(cosH0) * RAD2DEG) / 15;
  const sunriseHour = solarNoonHour - halfDayHours;
  const sunsetHour = solarNoonHour + halfDayHours;
  const dayLengthHours = halfDayHours * 2;
  const nightLengthHours = 24 - dayLengthHours;

  // 超然楼真实亮灯时间随日落浮动（日落后约 15 分钟），22:00 常规熄灯
  const chaoranLightOnHour = clamp(sunsetHour + 0.25, 17.0, 20.0);
  const chaoranLightOffHour = 22.0;

  // 当前时刻的瞬时太阳与月球位置
  const curSol = computeSolarCore(jd);
  const sunHor = equatorialToHorizontal(curSol.raDeg, curSol.decRad, curSol.lstDeg);
  const sunDir = altAzToWorldDir(sunHor.altRad, sunHor.azRad);

  const curLun = computeLunarCore(curSol.d, curSol.lonDeg, curSol.epsRad, curSol.lstDeg);
  const moonDir = altAzToWorldDir(curLun.altRad, curLun.azRad);
  const moonAltitudeDeg = curLun.altRad * RAD2DEG;
  const moonAzimuthDeg = mod360(curLun.azRad * RAD2DEG);
  const isMoonUp = moonAltitudeDeg > -1.0;
  const moonPhaseKey = classifyMoonPhase(curLun.phase);

  return {
    localHour,
    sunDir,
    sunAltitudeDeg: sunHor.altRad * RAD2DEG,
    sunAzimuthDeg: mod360(sunHor.azRad * RAD2DEG),
    sunDeclinationDeg: curSol.decRad * RAD2DEG,
    sunLongitudeDeg: curSol.lonDeg,
    sunriseHour,
    solarNoonHour,
    sunsetHour,
    dayLengthHours,
    nightLengthHours,
    chaoranLightOnHour,
    chaoranLightOffHour,
    moonDir,
    moonAltitudeDeg,
    moonAzimuthDeg,
    isMoonUp,
    nextMoonriseHour: isMoonUp ? null : findNextMoonriseHour(date, localHour),
    moonPhase: curLun.phase,
    moonAgeDays: curLun.phase * SYNODIC_MONTH_DAYS,
    moonIllumination: curLun.illumination,
    moonPhaseKey,
    moonPhaseLabel: MOON_PHASE_LABELS[moonPhaseKey],
    solarTerm: getSolarTermFromLongitude(curSol.lonDeg),
    shichen: getShichen(localHour),
    lunar: gregorianToLunar(date),
  };
}

/**
 * 根据手动指定的月相档位，构造最佳观赏仰角的月亮方向与对应虚拟日照方向，
 * 确保手动选景或中秋满月时月亮稳悬湖上绝不藏在地平线下，且亮面阴影物理正确。
 */
export function buildShowcaseMoonVectors(phaseKey: MoonPhaseKey): {
  moonDir: [number, number, number];
  moonLightDir: [number, number, number];
  phase: number;
  illumination: number;
} {
  const phaseMap: Record<MoonPhaseKey, number> = {
    new: 0.0,
    waxing_crescent: 0.14,
    first_quarter: 0.25,
    waxing_gibbous: 0.38,
    full: 0.5,
    waning_gibbous: 0.62,
    last_quarter: 0.75,
    waning_crescent: 0.86,
  };
  const phase = phaseMap[phaseKey] ?? 0.5;
  const elongationRad = phase * Math.PI * 2;
  const illumination = (1 - Math.cos(elongationRad)) * 0.5;

  // 将展示月亮放在大明湖南偏东高空（仰角 32°，方位 148°，从北岸与超然楼西岸均极佳入镜！）
  const moonDir = altAzToWorldDir(32 * DEG2RAD, 148 * DEG2RAD);
  // 构造正交基底以绕月亮旋转太阳光照方向，使 N·L 精确呈现盈亏圆缺且上弦亮西(右)、下弦亮东(左)
  const mx = moonDir[0];
  const my = moonDir[1];
  const mz = moonDir[2];
  // right = normalize(cross(moonDir, worldUp)) -> 北半球面南仰望月亮时的右侧（西侧）
  let rx = -mz;
  let ry = 0;
  let rz = mx;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  // phase=0.5(满月): 光源从观察者背后直射月亮 => moonLightDir = -moonDir（但在着色器中从月心指向太阳，满月时太阳在地球背后即 -moonDir）
  // phase=0(新月): 太阳在月亮背后 => moonLightDir = +moonDir
  // phase=0.25(上弦): 太阳在月亮右侧(西侧) => moonLightDir = +right
  // phase=0.75(下弦): 太阳在月亮左侧(东侧) => moonLightDir = -right
  const c = Math.cos(elongationRad);
  const s = Math.sin(elongationRad);
  const lx = mx * c + rx * s;
  const ly = my * c + ry * s;
  const lz = mz * c + rz * s;
  const lLen = Math.hypot(lx, ly, lz) || 1;

  return {
    moonDir,
    moonLightDir: [lx / lLen, ly / lLen, lz / lLen],
    phase,
    illumination,
  };
}

export function formatHourHM(hour: number): string {
  const norm = ((hour % 24) + 24) % 24;
  const totalMin = Math.round(norm * 60) % (24 * 60);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatDurationHM(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60));
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${hh}时${String(mm).padStart(2, '0')}分`;
}

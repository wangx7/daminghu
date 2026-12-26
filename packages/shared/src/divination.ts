import type { TimePeriodKey } from './environment';
import type { SeasonKey } from './skins';

export type DivinationMethod = 'liuyao' | 'meihua' | 'xiaoliuren' | 'cezi' | 'bazi';
export type DivinationTopic = 'overall' | 'study' | 'career' | 'love' | 'travel';
export type FiveElement = '金' | '木' | '水' | '火' | '土';
export type FortuneLevel = '上上签' | '上吉' | '中吉' | '中平' | '下签转运';

export interface DivinationTopicMeta {
  id: DivinationTopic;
  label: string;
  icon: string;
  desc: string;
}

export const DIVINATION_TOPICS: DivinationTopicMeta[] = [
  { id: 'overall', label: '今日运势', icon: '☯️', desc: '观今日气机顺逆与宜忌' },
  { id: 'study', label: '学业考试', icon: '📜', desc: '问功名、考运与进修' },
  { id: 'career', label: '事业财运', icon: '🪙', desc: '问谋事、求财与机遇' },
  { id: 'love', label: '情缘人际', icon: '🪷', desc: '问姻缘、贵人与和合' },
  { id: 'travel', label: '出行平安', icon: '🧭', desc: '问远行、迁徙与顺遂' },
];

export interface TrigramInfo {
  /** 先天八卦数 1..8：1乾 2兑 3离 4震 5巽 6坎 7艮 8坤 */
  index: number;
  name: string;
  nature: string;
  symbol: string;
  /** 自下而上三爻：1 为阳，0 为阴 */
  bits: [0 | 1, 0 | 1, 0 | 1];
  element: FiveElement;
  direction: string;
  remedyHint: string;
}

export const TRIGRAMS: TrigramInfo[] = [
  {
    index: 1,
    name: '乾',
    nature: '天',
    symbol: '☰',
    bits: [1, 1, 1],
    element: '金',
    direction: '西北',
    remedyHint: '宜衣着素净整洁、早起纳清气，处事当刚健守正、果断立言',
  },
  {
    index: 2,
    name: '兑',
    nature: '泽',
    symbol: '☱',
    bits: [1, 1, 0],
    element: '金',
    direction: '正西',
    remedyHint: '宜多行善言、以笑颜待人，多饮清茶润燥，和气自能生财纳喜',
  },
  {
    index: 3,
    name: '离',
    nature: '火',
    symbol: '☲',
    bits: [1, 0, 1],
    element: '火',
    direction: '正南',
    remedyHint: '宜向阳处静读或点一盏暖灯明心，戒急戒躁，守中庸则光华常在',
  },
  {
    index: 4,
    name: '震',
    nature: '雷',
    symbol: '☳',
    bits: [1, 0, 0],
    element: '木',
    direction: '正东',
    remedyHint: '宜早起舒展筋骨、亲近草木青绿之色，顺生发之气破除迟疑',
  },
  {
    index: 5,
    name: '巽',
    nature: '风',
    symbol: '☴',
    bits: [0, 1, 1],
    element: '木',
    direction: '东南',
    remedyHint: '宜开窗通风、理清案头杂物，凡事柔中带韧、循序渐进最见奇效',
  },
  {
    index: 6,
    name: '坎',
    nature: '水',
    symbol: '☵',
    bits: [0, 1, 0],
    element: '水',
    direction: '正北',
    remedyHint: '宜静坐调息、以静制动，遇事多思三步，如深水缓流方能化险为夷',
  },
  {
    index: 7,
    name: '艮',
    nature: '山',
    symbol: '☶',
    bits: [0, 0, 1],
    element: '土',
    direction: '东北',
    remedyHint: '宜当止则止、固本培元，暂缓无谓奔忙，稳如磐石则转机自现',
  },
  {
    index: 8,
    name: '坤',
    nature: '地',
    symbol: '☷',
    bits: [0, 0, 0],
    element: '土',
    direction: '西南',
    remedyHint: '宜厚德载物、多予人方便，以包容笃实之心积攒暗福',
  },
];

export function getTrigramByIndex(index: number): TrigramInfo {
  const norm = (((index - 1) % 8) + 8) % 8;
  return TRIGRAMS[norm] ?? TRIGRAMS[0]!;
}

export function getTrigramByBits(b0: 0 | 1, b1: 0 | 1, b2: 0 | 1): TrigramInfo {
  const found = TRIGRAMS.find((t) => t.bits[0] === b0 && t.bits[1] === b1 && t.bits[2] === b2);
  return found ?? TRIGRAMS[0]!;
}

/** 根据玩家自由输入的问题自动归类所问方向 */
export function detectTopicFromQuestion(question: string): DivinationTopic {
  const q = question.trim();
  if (!q) return 'overall';
  if (/考|学|成绩|录取|毕业|论文|上岸|读书|面试|升学|学校|证书/.test(q)) return 'study';
  if (/工作|事业|跳槽|升职|加薪|财|赚钱|投资|股票|基金|生意|创业|项目|老板|求职|发财|买房/.test(q)) {
    return 'career';
  }
  if (/爱|恋|姻缘|桃花|对象|喜欢|表白|复合|和好|结婚|感情|朋友|人际|贵人|小人|相亲|分手/.test(q)) {
    return 'love';
  }
  if (/出行|旅游|远行|出差|搬家|开车|航班|路上|平安|出国|去哪/.test(q)) return 'travel';
  return 'overall';
}

/** 传统「心念测字」取数法：将心念文字转为三组自然数，供梅花易数与小六壬起卦 */
export function textToDivinationNumbers(text: string): [number, number, number] {
  const clean = text.trim();
  if (!clean) return [1, 1, 1];
  let sum1 = 0;
  let sum2 = 0;
  const mid = Math.max(1, Math.ceil(clean.length / 2));
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const val = (code % 29) + 1;
    if (i < mid) sum1 += val;
    else sum2 += val;
  }
  if (sum2 === 0) sum2 = clean.length * 7 + (clean.charCodeAt(0) % 13) + 1;
  const sum3 = sum1 + sum2 + clean.length;
  return [sum1, sum2, sum3];
}

export interface HexagramInfo {
  number: number;
  name: string;
  shortName: string;
  /** 上卦（先天数 1..8） */
  upper: number;
  /** 下卦（先天数 1..8） */
  lower: number;
  fortune: FortuneLevel;
  guaCi: string;
  summary: string;
  yi: [string, string];
  ji: [string, string];
}

// 完整《周易》六十四卦（key: `${upper}-${lower}`）
const RAW_HEXAGRAMS: Array<[number, string, string, number, number, FortuneLevel, string, string, [string, string], [string, string]]> = [
  [1, '乾为天', '乾', 1, 1, '上上签', '元亨利贞，飞龙在天。', '刚健中正，气势如虹，宜主动担当、大展宏图。', ['谋划大事', '主动进取'], ['刚愎自用', '轻言放弃']],
  [2, '坤为地', '坤', 8, 8, '上吉', '厚德载物，先迷后得主。', '柔顺包容，蓄力待时，借众人之力可成稳固之局。', ['踏实积累', '与人和善'], ['急功近利', '独断专行']],
  [3, '水雷屯', '屯', 6, 4, '中平', '云雷屯，利建侯，勿用有攸往。', '万事开头难，嫩芽破土之时宜打牢根基，不宜冒进。', ['夯实基础', '请教前辈'], ['盲目扩张', '心浮气躁']],
  [4, '山水蒙', '蒙', 7, 6, '中平', '山下出泉，蒙以养正。', '迷雾初开之象，虚心求教、多学多问便能拨云见日。', ['读书问学', '复盘反思'], ['固步自封', '听信谣言']],
  [5, '水天需', '需', 6, 1, '中吉', '云上于天，饮食宴乐，利涉大川。', '时机将熟未熟，静候东风、养精蓄锐则水到渠成。', ['耐心等待', '调养身心'], ['焦躁催促', '半途而废']],
  [6, '天水讼', '讼', 1, 6, '下签转运', '天与水违行，终凶，利见大人。', '易生意见分歧，退一步海阔天空，以和为贵可化僵局。', ['冷静沟通', '寻求调解'], ['意气争执', '逞强斗胜']],
  [7, '地水师', '师', 8, 6, '中吉', '地中有水，容民畜众，贞丈人吉。', '需要章法与纪律，统筹有序、听从良策方能克敌制胜。', ['制定计划', '团队协作'], ['散漫无序', '临阵怯场']],
  [8, '水地比', '比', 6, 8, '上吉', '地上有水，亲比无间，原筮元永贞。', '人和气顺，易得贵人挚友相助，合作共赢正当时。', ['结交同好', '坦诚相待'], ['犹豫猜忌', '错失良缘']],
  [9, '风天小畜', '小畜', 5, 1, '中吉', '密云不雨，自我西郊，懿文德。', '小有积累而未大发，精修内功、点滴成溪终见大成。', ['修身精进', '整理旧务'], ['好高骛远', '铺张浪费']],
  [10, '天泽履', '履', 1, 2, '中吉', '履虎尾，不咥人，亨。', '虽行险路而心存敬畏，守礼慎行自可安然过关。', ['谨言慎行', '按规办事'], ['掉以轻心', '越界冒失']],
  [11, '地天泰', '泰', 8, 1, '上上签', '天地交而万物通，小往大来，吉亨。', '阴阳交泰、上下通达，诸事顺遂，乃不可多得之佳运。', ['把握良机', '推进合作'], ['得意忘形', '懈怠疏忽']],
  [12, '天地否', '否', 1, 8, '下签转运', '天地不交，俭德辟难，不可荣以禄。', '气机暂阻、否极泰来之前奏，宜藏锋守拙、静待转机。', ['收敛锋芒', '修心读书'], ['强行硬闯', '盲目投资']],
  [13, '天火同人', '同人', 1, 3, '上吉', '同人于野，亨，利涉大川。', '志同道合、敞开心扉，与伙伴齐心协力必有佳绩。', ['广结善缘', '开放交流'], ['拉帮结派', '心胸狭隘']],
  [14, '火天大有', '大有', 3, 1, '上上签', '火在天上，元亨，顺天休命。', '日丽中天、收获丰厚，财禄与名望俱旺，忌骄奢。', ['乘势而为', '分享喜悦'], ['居功自傲', '疏于守成']],
  [15, '地山谦', '谦', 8, 7, '上上签', '地中有山，谦尊而光，君子有终。', '六十四卦唯谦六爻皆吉，低调务实则万事无往不利。', ['谦虚待人', '低调行事'], ['炫耀张扬', '轻视他人']],
  [16, '雷地豫', '豫', 4, 8, '上吉', '雷出地奋，先王以作乐崇德。', '春雷振奋、心情舒畅，顺势而动且居安思危则长乐。', ['顺势启新', '舒缓心境'], ['沉迷享乐', '忘乎所以']],
  [17, '泽雷随', '随', 2, 4, '中吉', '泽中有雷，随时之义大矣哉。', '随机应变、从善如流，顺应大势比固执己见更省力。', ['顺势调整', '听取建议'], ['随波逐流', '优柔寡断']],
  [18, '山风蛊', '蛊', 7, 5, '中平', '山下有风，振民育德，先甲三日。', '旧弊待除、革故鼎新之时，直面问题方能重焕生机。', ['清理积弊', '推陈出新'], ['敷衍拖延', '回避矛盾']],
  [19, '地泽临', '临', 8, 2, '上吉', '泽上有地，教思无穷，元亨利贞。', '阳气渐长、喜事临门，主动关照大局可稳步上升。', ['主动担当', '拓展视野'], ['居高临下', '虎头蛇尾']],
  [20, '风地观', '观', 5, 8, '中吉', '风行地上，省方观民设教。', '宜登高观局、审时度势，看清脉络后再出手更稳妥。', ['冷静观察', '周密调研'], ['盲目跟风', '草率表态']],
  [21, '火雷噬嗑', '噬嗑', 3, 4, '中平', '雷电噬嗑，明罚敕法，利用狱。', '眼前有梗阻须果断咬合化解，明辨是非则通道自开。', ['果断决断', '理清权责'], ['姑息养奸', '冲动鲁莽']],
  [22, '山火贲', '贲', 7, 3, '中吉', '山下有火，明庶政，小利有攸往。', '文采斐然、锦上添花，注重仪态表达但莫失本真。', ['润色作品', '注重礼仪'], ['华而不实', '过度包装']],
  [23, '山地剥', '剥', 7, 8, '下签转运', '山附于地，厚下安宅，不利有攸往。', '外强中虚、渐进剥落之象，宜固本培元、暂缓大动作。', ['休养生息', '守住底线'], ['孤注一掷', '轻信外人']],
  [24, '地雷复', '复', 8, 4, '上吉', '雷在地中，一阳来复，出入无疾。', '寒冬已尽、一阳初生，运势触底反弹，生机重现！', ['重新出发', '修复关系'], ['旧错重犯', '急于求成']],
  [25, '天雷无妄', '无妄', 1, 4, '中吉', '天下雷行，物与无妄，其匪正有眚。', '守正无私则吉，切忌心存侥幸或投机取巧。', ['坚守本心', '诚实守信'], ['妄想捷径', '侥幸冒进']],
  [26, '山天大畜', '大畜', 7, 1, '上吉', '天在山中，多识前言往行，利涉大川。', '厚积薄发、才学与实力渐丰，正是蓄势冲关之时。', ['深耕专研', '储蓄实力'], ['急于显摆', '半途松懈']],
  [27, '山雷颐', '颐', 7, 4, '中吉', '山下有雷，慎言语，节饮食。', '养生养德之卦，管住嘴、养好神，自给自足方得安宁。', ['规律作息', '谨言慎行'], ['暴饮暴食', '口无遮拦']],
  [28, '泽风大过', '大过', 2, 5, '下签转运', '泽灭木，独立不惧，栋挠利有攸往。', '负荷偏重、压力临顶，宜及时减负求助，莫硬撑。', ['量力而行', '寻求帮手'], ['过度透支', '一意孤行']],
  [29, '坎为水', '坎', 6, 6, '下签转运', '水洊至，习坎，有孚维心亨。', '重重险阻如行深水，唯守定力与诚信方能渡过难关。', ['沉着应对', '步步为营'], ['惊慌失措', '心存畏惧']],
  [30, '离为火', '离', 3, 3, '上吉', '明两作，大人以继明照于四方。', '光明炽盛、才华显露，需有所依托方能长久明亮。', ['展示才华', '明确目标'], ['情绪急躁', '三分钟热度']],
  [31, '泽山咸', '咸', 2, 7, '上上签', '山上有泽，以虚受人，取女吉。', '心有灵犀、感应相通，情缘人际与合作皆甚为融洽。', ['坦诚表意', '以心换心'], ['患得患失', '三心二意']],
  [32, '雷风恒', '恒', 4, 5, '上吉', '雷风恒，立不易方，利有攸往。', '持之以恒、细水长流，守住既定方向终能开花结果。', ['坚持日常', '稳扎稳打'], ['朝秦暮楚', '轻言放弃']],
  [33, '天山遁', '遁', 1, 7, '中平', '天下有山，远小人，不恶而严。', '适时退避并非怯懦，以退为进、避开消耗方为智者。', ['抽身止损', '远离是非'], ['恋战纠缠', '硬碰硬']],
  [34, '雷天大壮', '大壮', 4, 1, '中吉', '雷在天上，非礼弗履，利贞。', '声势壮大、精力充沛，但须以理节制，防过犹不及。', ['积极进取', '守正发力'], ['鲁莽冲动', '恃强凌弱']],
  [35, '火地晋', '晋', 3, 8, '上上签', '明出地上，自昭明德，昼日三接。', '旭日东升、步步高升，易受赏识与提拔，大放异彩。', ['主动争取', '展现成果'], ['怯于表现', '骄矜懈怠']],
  [36, '地火明夷', '明夷', 8, 3, '下签转运', '明入地中，莅众用晦而明，利艰贞。', '光明暂藏于地下，宜韬光养晦、外柔内明以待天明。', ['低调潜修', '保全实力'], ['锋芒毕露', '意气用事']],
  [37, '风火家人', '家人', 5, 3, '上吉', '风自火出，言有物而行有恒。', '家和万事兴，先把身边事与亲友关系理顺，诸事自安。', ['关爱家人', '整顿内务'], ['忽略亲友', '言行不一']],
  [38, '火泽睽', '睽', 3, 2, '中平', '上火下泽，君子以同而异，小事吉。', '所见略异、易生小误会，求同存异可成小事，大事宜缓。', ['换位思考', '处理小事'], ['强求一致', '钻牛角尖']],
  [39, '水山蹇', '蹇', 6, 7, '下签转运', '山上有水，反身修德，利西南。', '前路多阻如涉险滩，停步反躬自省、绕道借力更佳。', ['反思调整', '借力贵人'], ['死磕硬撞', '怨天尤人']],
  [40, '雷水解', '解', 4, 6, '上吉', '雷雨作，赦过宥罪，夙吉。', '春雷化雨、冰释前嫌，困扰已久之事迎来豁然开朗！', ['化解误会', '趁早行动'], ['纠结旧怨', '错失良机']],
  [41, '山泽损', '损', 7, 2, '中平', '山下有泽，惩忿窒欲，有孚元吉。', '先损后益，舍去枝节冗余反而轻装上阵，忌贪多求全。', ['做减法', '克制欲望'], ['贪心不足', '情绪失控']],
  [42, '风雷益', '益', 5, 4, '上上签', '风雷益，见善则迁，利有攸往。', '天时助力、增益明显，果断行动、乐于助人更添福报。', ['果断推进', '见贤思齐'], ['犹豫错失', '吝啬计较']],
  [43, '泽天夬', '夬', 2, 1, '中吉', '泽上于天，扬于王庭，决而和。', '积弊已到决断之时，光明正大地做决定，切忌拖泥带水。', ['当机立断', '坦荡直言'], ['优柔寡断', '偏激过火']],
  [44, '天风姤', '姤', 1, 5, '中平', '天下有风，后以施命诰四方。', '不期而遇、偶发变数，面对突发机会或诱惑宜保持清醒。', ['审慎甄别', '以静制动'], ['草率轻信', '一时冲动']],
  [45, '泽地萃', '萃', 2, 8, '上吉', '泽上于地，聚以正也，利见大人。', '菁英荟萃、人气汇聚，适合聚会交流、整合资源成大事。', ['广聚人脉', '整合资源'], ['各自为战', '疏于防备']],
  [46, '地风升', '升', 8, 5, '上吉', '地中生木，顺德积小以高大。', '如竹拔节、循序渐进，一步一个脚印自会登临高处。', ['稳步进阶', '拜访良师'], ['拔苗助长', '急躁跳步']],
  [47, '泽水困', '困', 2, 6, '下签转运', '泽无水，致命遂志，有言不信。', '一时受困、解释徒劳，唯有以实际行动与定力走出低谷。', ['默默积蓄', '少说多做'], ['空口争辩', '自暴自弃']],
  [48, '水风井', '井', 6, 5, '中吉', '木上有水，劳民劝相，改邑不改井。', '源泉常在、润泽不绝，深耕专业与口碑必能细水长流。', ['深耕本业', '温故知新'], ['浅尝辄止', '半途弃井']],
  [49, '泽火革', '革', 2, 3, '中吉', '泽中有火，治历明时，巳日乃孚。', '顺时变革、推陈出新，打破旧习惯才能迎来全新局面。', ['革故鼎新', '换个思路'], ['墨守成规', '仓促盲动']],
  [50, '火风鼎', '鼎', 3, 5, '上上签', '木上有火，正位凝命，元吉亨。', '稳重如鼎、化生万物，根基稳固且易成标杆佳作。', ['精雕细琢', '立定格局'], ['敷衍了事', '朝令夕改']],
  [51, '震为雷', '震', 4, 4, '中平', '洊雷震，恐惧修省，笑言哑哑。', '偶有惊澜震动，处变不惊、趁机警醒反而有惊无险。', ['居安思危', '沉心定气'], ['自乱阵脚', '一惊一乍']],
  [52, '艮为山', '艮', 7, 7, '中平', '兼山艮，思不出其位，行其庭不见其人。', '当止则止、静如泰山，此刻停下来歇息思考胜过盲跑。', ['静心独处', '适可而止'], ['执念过深', '强行推进']],
  [53, '风山渐', '渐', 5, 7, '上吉', '山上有木，居贤德善俗，女归吉。', '鸿雁渐进、不疾不徐，按部就班最易收获圆满结局。', ['循序渐进', '稳健经营'], ['急于求成', '跳过步骤']],
  [54, '雷泽归妹', '归妹', 4, 2, '下签转运', '泽上有雷，永终知敝，征凶无攸利。', '名不正或时机未妥，切莫凭一时热忱草率许诺或行动。', ['冷静权衡', '明确边界'], ['冲动签约', '主次不分']],
  [55, '雷火丰', '丰', 4, 3, '上吉', '雷电皆至，折狱致刑，宜日中。', '丰盛光明、声势正旺，宜趁势把握当下，莫待月盈则亏。', ['把握高峰', '大方展现'], ['乐极生悲', '铺张失度']],
  [56, '火山旅', '旅', 3, 7, '中平', '山上有火，明慎用刑，小亨旅贞吉。', '羁旅漂泊之象，出门在外宜谦和柔顺，小事可成。', ['轻装出行', '随遇而安'], ['锋芒招妒', '留恋不决']],
  [57, '巽为风', '巽', 5, 5, '中吉', '随风巽，申命行事，小亨利有攸往。', '春风化雨、柔韧渗透，以柔和婉转的方式推进最见效。', ['委婉沟通', '灵活变通'], ['优柔寡断', '反复无常']],
  [58, '兑为泽', '兑', 2, 2, '上吉', '丽泽兑，朋友讲习，亨利贞。', '双泽相映、笑语欢颜，适合交友论道、轻松化解难题。', ['呼朋引伴', '分享交流'], ['口舌是非', '沉溺逸乐']],
  [59, '风水涣', '涣', 5, 6, '中吉', '风行水上，先王以享于帝立庙。', '微风散冰、阴霾渐消，把心结与困扰放开，天地自宽。', ['舒展身心', '化解心结'], ['人心涣散', '缺乏主心骨']],
  [60, '水泽节', '节', 6, 2, '中吉', '泽上有水，制数度，议德行。', '张弛有度、节制合宜，不过分苛刻也不放纵，最得安康。', ['合理规划', '劳逸结合'], ['过度苛责', '挥霍无度']],
  [61, '风泽中孚', '中孚', 5, 2, '上上签', '泽上有风，豚鱼吉，利涉大川。', '至诚感通、信守承诺，以一颗赤诚之心足以打动天地。', ['以诚待人', '兑现诺言'], ['虚情假意', '猜疑动摇']],
  [62, '雷山小过', '小过', 4, 7, '中平', '山上有雷，行过乎恭，可小事不可大事。', '飞鸟遗音、宜下不宜上，踏实办好手头小事最为稳妥。', ['做好细节', '谦恭待人'], ['好大喜功', '冒进登高']],
  [63, '水火既济', '既济', 6, 3, '上吉', '水在火上，思患而预防之，初吉终乱。', '水火相济、大功初成，此时最贵守成与居安思危。', ['验收成果', '防微杜渐'], ['功成骄怠', '虎头蛇尾']],
  [64, '火水未济', '未济', 3, 6, '中吉', '火在水上，慎辨物居方，小狐汔济。', '尚未完结正蕴无限可能，临门一脚切莫松懈，终能渡河。', ['审慎收尾', '保持希望'], ['临阵大意', '半途而废']],
];

export const HEXAGRAMS_64: HexagramInfo[] = /*#__PURE__*/ RAW_HEXAGRAMS.map(
  ([number, name, shortName, upper, lower, fortune, guaCi, summary, yi, ji]) => ({
    number,
    name,
    shortName,
    upper,
    lower,
    fortune,
    guaCi,
    summary,
    yi,
    ji,
  }),
);

let hexagramLookup: Map<string, HexagramInfo> | null = null;
function getHexagramLookup(): Map<string, HexagramInfo> {
  if (!hexagramLookup) {
    hexagramLookup = new Map<string, HexagramInfo>();
    for (const h of HEXAGRAMS_64) {
      hexagramLookup.set(`${h.upper}-${h.lower}`, h);
    }
  }
  return hexagramLookup;
}

export function getHexagramByTrigrams(upper: number, lower: number): HexagramInfo {
  const u = (((upper - 1) % 8) + 8) % 8 + 1;
  const l = (((lower - 1) % 8) + 8) % 8 + 1;
  return getHexagramLookup().get(`${u}-${l}`) ?? HEXAGRAMS_64[0]!;
}

export function getHexagramByBits(bits: Array<0 | 1>): HexagramInfo {
  const lower = getTrigramByBits(bits[0] ?? 1, bits[1] ?? 1, bits[2] ?? 1);
  const upper = getTrigramByBits(bits[3] ?? 1, bits[4] ?? 1, bits[5] ?? 1);
  return getHexagramByTrigrams(upper.index, lower.index);
}

// 五行生克关系
export type ElementRelation = '用生体' | '体克用' | '比和' | '体生用' | '用克体';

const GENERATES: Record<FiveElement, FiveElement> = {
  木: '火',
  火: '土',
  土: '金',
  金: '水',
  水: '木',
};

const OVERCOMES: Record<FiveElement, FiveElement> = {
  木: '土',
  土: '水',
  水: '火',
  火: '金',
  金: '木',
};

export function evaluateTiYong(ti: FiveElement, yong: FiveElement): {
  relation: ElementRelation;
  verdict: string;
  score: number;
} {
  if (ti === yong) {
    return { relation: '比和', verdict: '体用比和，气机相投，顺遂平稳', score: 2 };
  }
  if (GENERATES[yong] === ti) {
    return { relation: '用生体', verdict: '用卦生体，事来就我，大吉得助', score: 3 };
  }
  if (OVERCOMES[ti] === yong) {
    return { relation: '体克用', verdict: '体卦克用，虽费心力，终可掌握', score: 1 };
  }
  if (GENERATES[ti] === yong) {
    return { relation: '体生用', verdict: '体卦生用，付出略多，宜守节度', score: -1 };
  }
  return { relation: '用克体', verdict: '用卦克体，阻力偏大，宜缓宜慎', score: -2 };
}

function buildTopicAdvice(topic: DivinationTopic, fortune: FortuneLevel, element: FiveElement): string {
  const positive = fortune === '上上签' || fortune === '上吉' || fortune === '中吉';
  const map: Record<DivinationTopic, [string, string]> = {
    overall: [
      `今日气机偏旺（喜${element}），按本心稳步推进即可，顺手行善更添福气。`,
      `今日气机宜静不宜躁（调${element}），放慢脚步、先理顺手头要事便是上策。`,
    ],
    study: [
      '文思通畅、悟性甚佳，适合攻克难点或梳理脉络，考运亦显明朗。',
      '切忌心浮气躁或临时抱佛脚，先把根基与旧错复盘透彻，稳住心神自然过关。',
    ],
    career: [
      '谋事易得贵人搭把手，有良策不妨大方推进，务实笃行易见回报。',
      '眼下宜守成打磨方案，莫被浮华表象牵动，待局势明朗再出手更稳。',
    ],
    love: [
      '人际磁场温和相吸，主动一句问候或一次坦诚长谈，最能拉近彼此距离。',
      '沟通宜多听少辩、留三分余地，莫因一时揣测平添隔阂，顺其自然为佳。',
    ],
    travel: [
      '风和日丽、一路顺畅，按计划启程多半顺遂平安，途中亦易遇善缘。',
      '出行宜早作准备、留足余量，看清天时路况，不贪快便能一路安稳。',
    ],
  };
  return positive ? map[topic][0] : map[topic][1];
}

// ============================================================================
// 算法 1：铜钱六爻（金钱卦）
// ============================================================================
export interface CoinThrow {
  /** 三枚铜钱：1 为背（阳=3），0 为字（阴=2） */
  coins: [0 | 1, 0 | 1, 0 | 1];
  sum: 6 | 7 | 8 | 9;
  isYang: boolean;
  isMoving: boolean;
  label: '老阴' | '少阳' | '少阴' | '老阳';
}

export function throwThreeCoins(rng: () => number = Math.random): CoinThrow {
  const c0: 0 | 1 = rng() >= 0.5 ? 1 : 0;
  const c1: 0 | 1 = rng() >= 0.5 ? 1 : 0;
  const c2: 0 | 1 = rng() >= 0.5 ? 1 : 0;
  const sum = (2 + c0 + 2 + c1 + 2 + c2) as 6 | 7 | 8 | 9;
  const isYang = sum === 7 || sum === 9;
  const isMoving = sum === 6 || sum === 9;
  const label = sum === 6 ? '老阴' : sum === 7 ? '少阳' : sum === 8 ? '少阴' : '老阳';
  return { coins: [c0, c1, c2], sum, isYang, isMoving, label };
}

export interface DivinationResult {
  id: string;
  timestamp: number;
  method: DivinationMethod;
  methodLabel: string;
  topic: DivinationTopic;
  topicLabel: string;
  /** 玩家亲口所问的具体心愿/问题（可选） */
  question?: string;
  title: string;
  subtitle: string;
  fortune: FortuneLevel;
  poem: string;
  summary: string;
  analysis: string;
  topicAdvice: string;
  yi: string[];
  ji: string[];
  /** 纯传统开运指引：喜用五行、吉方与化解心法 */
  luckyElement: FiveElement;
  luckyDirection: string;
  remedyHint: string;
  /** 六爻排盘（自下而上 6 爻：0 阴 / 1 阳） */
  primaryBits?: Array<0 | 1>;
  changedBits?: Array<0 | 1>;
  movingLines?: number[];
  primaryName?: string;
  mutualName?: string;
  changedName?: string;
  /** 小六壬三传路径 */
  palacePath?: string[];
  /** 铜钱六次原始投掷记录 */
  coinThrows?: CoinThrow[];
  /** 梅花报数记录 */
  meihuaInputs?: { num1: number; num2: number; shichenLabel: string };
  /** 随心测字详情 */
  ceziInfo?: {
    char: string;
    element: FiveElement;
    radicalNote: string;
    relatedHexagram: string;
  };
  /** 四柱八字命盘详情 */
  baziInfo?: {
    yearPillar: string;
    monthPillar: string;
    dayPillar: string;
    hourPillar: string;
    zodiac: string;
    dayMaster: string;
    dayMasterElement: FiveElement;
    strength: '偏旺' | '中和' | '偏弱';
    elementCounts: Record<FiveElement, number>;
    flowYearPillar: string;
    genderLabel: string;
  };
}

export function castLiuYao(
  topic: DivinationTopic,
  providedThrows?: CoinThrow[],
  rng: () => number = Math.random,
  question?: string,
): DivinationResult {
  const throws: CoinThrow[] =
    providedThrows && providedThrows.length === 6
      ? providedThrows
      : Array.from({ length: 6 }, () => throwThreeCoins(rng));

  const primaryBits = throws.map((t): 0 | 1 => (t.isYang ? 1 : 0));
  const movingLines: number[] = [];
  const changedBits = throws.map((t, idx): 0 | 1 => {
    if (t.isMoving) {
      movingLines.push(idx + 1);
      return t.isYang ? 0 : 1;
    }
    return t.isYang ? 1 : 0;
  });

  const primary = getHexagramByBits(primaryBits);
  const hasChange = movingLines.length > 0;
  const changed = hasChange ? getHexagramByBits(changedBits) : null;

  const upperTri = getTrigramByIndex(primary.upper);
  const lowerTri = getTrigramByIndex(primary.lower);
  const tiYong = evaluateTiYong(lowerTri.element, upperTri.element);

  let analysis = `本卦「${primary.name}」（上${upperTri.name}${upperTri.nature}·${upperTri.element}，下${lowerTri.name}${lowerTri.nature}·${lowerTri.element}）。`;
  if (!hasChange) {
    analysis += `六爻皆静，以本卦卦辞断之：${tiYong.verdict}。`;
  } else if (changed) {
    const posNames = movingLines.map((n) => ['初', '二', '三', '四', '五', '上'][n - 1] + '爻').join('、');
    analysis += `${posNames}发动，化出变卦「${changed.name}」。初看本卦势态，终局趋向「${changed.shortName}」之象：${changed.summary}`;
  }

  const topicMeta = DIVINATION_TOPICS.find((t) => t.id === topic) ?? DIVINATION_TOPICS[0]!;
  const luckyTri = changed ? getTrigramByIndex(changed.upper) : upperTri;
  const fortune: FortuneLevel = changed && movingLines.length >= 3 ? changed.fortune : primary.fortune;

  return {
    id: `ly_${Date.now()}_${Math.floor(rng() * 10000)}`,
    timestamp: Date.now(),
    method: 'liuyao',
    methodLabel: '铜钱六爻',
    topic,
    topicLabel: topicMeta.label,
    question: question?.trim() || undefined,
    title: changed ? `${primary.name} → ${changed.name}` : primary.name,
    subtitle: `第 ${primary.number} 卦 · ${upperTri.symbol}${lowerTri.symbol} ${hasChange ? `动爻 ${movingLines.join('、')}` : '六爻皆静'}`,
    fortune,
    poem: primary.guaCi,
    summary: primary.summary,
    analysis,
    topicAdvice: buildTopicAdvice(topic, fortune, luckyTri.element),
    yi: [...primary.yi],
    ji: [...primary.ji],
    luckyElement: luckyTri.element,
    luckyDirection: luckyTri.direction,
    remedyHint: luckyTri.remedyHint,
    primaryBits,
    changedBits: hasChange ? changedBits : undefined,
    movingLines,
    primaryName: primary.name,
    changedName: changed?.name,
    coinThrows: throws,
  };
}

// ============================================================================
// 算法 2：梅花易数（报数 / 心念测字 / 时辰起卦 + 本互变三卦 + 体用五行生克）
// ============================================================================
const SHICHEN_NAMES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

export function getShichenIndex(date: Date = new Date()): { index: number; label: string } {
  const hour = date.getHours();
  const idx0 = Math.floor(((hour + 1) % 24) / 2);
  return { index: idx0 + 1, label: `${SHICHEN_NAMES[idx0]}时` };
}

export function castMeiHua(
  topic: DivinationTopic,
  num1Input?: number,
  num2Input?: number,
  date: Date = new Date(),
  question?: string,
): DivinationResult {
  const shichen = getShichenIndex(date);
  const num1 =
    Number.isFinite(num1Input) && (num1Input as number) > 0
      ? Math.floor(num1Input as number)
      : date.getFullYear() + (date.getMonth() + 1) + date.getDate();
  const num2 =
    Number.isFinite(num2Input) && (num2Input as number) > 0
      ? Math.floor(num2Input as number)
      : date.getMonth() + 1 + date.getDate() + shichen.index;

  const upperIdx = (((num1 - 1) % 8) + 8) % 8 + 1;
  const lowerIdx = (((num2 - 1) % 8) + 8) % 8 + 1;
  const movingLine = (((num1 + num2 + shichen.index - 1) % 6) + 6) % 6 + 1;

  const upperTri = getTrigramByIndex(upperIdx);
  const lowerTri = getTrigramByIndex(lowerIdx);
  const primaryBits: Array<0 | 1> = [...lowerTri.bits, ...upperTri.bits];
  const primary = getHexagramByTrigrams(upperIdx, lowerIdx);

  const mutualLower = getTrigramByBits(primaryBits[1] ?? 1, primaryBits[2] ?? 1, primaryBits[3] ?? 1);
  const mutualUpper = getTrigramByBits(primaryBits[2] ?? 1, primaryBits[3] ?? 1, primaryBits[4] ?? 1);
  const mutual = getHexagramByTrigrams(mutualUpper.index, mutualLower.index);

  const changedBits = primaryBits.map((b, i): 0 | 1 => (i + 1 === movingLine ? (b === 1 ? 0 : 1) : b));
  const changed = getHexagramByBits(changedBits);
  const changedUpper = getTrigramByIndex(changed.upper);
  const changedLower = getTrigramByIndex(changed.lower);

  const tiIsUpper = movingLine <= 3;
  const tiTri = tiIsUpper ? upperTri : lowerTri;
  const yongPrimaryTri = tiIsUpper ? lowerTri : upperTri;
  const yongChangedTri = tiIsUpper ? changedLower : changedUpper;

  const initEval = evaluateTiYong(tiTri.element, yongPrimaryTri.element);
  const finalEval = evaluateTiYong(tiTri.element, yongChangedTri.element);

  let fortune: FortuneLevel;
  const totalScore = initEval.score + finalEval.score;
  if (totalScore >= 5) fortune = '上上签';
  else if (totalScore >= 3) fortune = '上吉';
  else if (totalScore >= 1) fortune = '中吉';
  else if (totalScore >= -1) fortune = '中平';
  else fortune = '下签转运';

  const trend =
    finalEval.score > initEval.score
      ? '先难后易，越走越顺'
      : finalEval.score < initEval.score
        ? '初时平顺，后段需防松懈'
        : '始终如一，走势平稳';

  const analysis =
    `体卦「${tiTri.name}·${tiTri.element}」，用卦「${yongPrimaryTri.name}·${yongPrimaryTri.element}」（${initEval.relation}），` +
    `互卦「${mutual.name}」示过程，变卦用「${yongChangedTri.name}·${yongChangedTri.element}」（${finalEval.relation}）。` +
    `综合五行生克：${trend}，${finalEval.verdict}。`;

  const topicMeta = DIVINATION_TOPICS.find((t) => t.id === topic) ?? DIVINATION_TOPICS[0]!;

  return {
    id: `mh_${Date.now()}_${num1}_${num2}`,
    timestamp: Date.now(),
    method: 'meihua',
    methodLabel: '梅花易数',
    topic,
    topicLabel: topicMeta.label,
    question: question?.trim() || undefined,
    title: `${primary.name} → ${changed.name}`,
    subtitle: `体${tiTri.name}(${tiTri.element}) · 用${yongPrimaryTri.name}(${yongPrimaryTri.element}) · 动${movingLine}爻`,
    fortune,
    poem: primary.guaCi,
    summary: primary.summary,
    analysis,
    topicAdvice: buildTopicAdvice(topic, fortune, tiTri.element),
    yi: [...primary.yi],
    ji: [...primary.ji],
    luckyElement: tiTri.element,
    luckyDirection: tiTri.direction,
    remedyHint: tiTri.remedyHint,
    primaryBits,
    changedBits,
    movingLines: [movingLine],
    primaryName: primary.name,
    mutualName: mutual.name,
    changedName: changed.name,
    meihuaInputs: { num1, num2, shichenLabel: shichen.label },
  };
}

// ============================================================================
// 算法 3：小六壬（掌上六宫掐指速断）
// ============================================================================
export interface XiaoLiuRenPalace {
  name: string;
  element: FiveElement;
  direction: string;
  fortune: FortuneLevel;
  poem: string;
  summary: string;
  yi: [string, string];
  ji: [string, string];
  remedyHint: string;
}

export const XIAOLIUREN_PALACES: XiaoLiuRenPalace[] = [
  {
    name: '大安',
    element: '木',
    direction: '正东',
    fortune: '上吉',
    poem: '大安事事昌，求谋在东方；失物去不远，宅舍保安康。',
    summary: '身不动、心自安，诸事平稳无虞，贵人多在近处或东方。',
    yi: ['稳中求进', '静心谋事'],
    ji: ['折腾折返', '无端生疑'],
    remedyHint: '守静安居即是福，切莫庸人自扰，往东方行事尤易得助',
  },
  {
    name: '留连',
    element: '水',
    direction: '正北',
    fortune: '中平',
    poem: '留连事难成，求谋日未明；官事只宜缓，去者未回程。',
    summary: '事情尚在酝酿牵绊之中，宜缓不宜急，多些耐心自会明朗。',
    yi: ['耐心守候', '查漏补缺'],
    ji: ['焦躁催促', '盲目换道'],
    remedyHint: '凡事多给三分缓冲期，静候水落石出，忌急切逼问',
  },
  {
    name: '速喜',
    element: '火',
    direction: '正南',
    fortune: '上上签',
    poem: '速喜喜来临，求财向南行；失物申未午，逢人路上寻。',
    summary: '喜讯将至、立见成效！趁势而为，莫要犹豫耽搁良机。',
    yi: ['立即行动', '南向纳喜'],
    ji: ['瞻前顾后', '错失风口'],
    remedyHint: '吉时已到，当机立断莫迟疑，午时前后尤利好消息传至',
  },
  {
    name: '赤口',
    element: '金',
    direction: '正西',
    fortune: '下签转运',
    poem: '赤口主口舌，官非切要防；失物急去寻，行人有惊慌。',
    summary: '易起口角是非或小波折，管住脾气、谨言慎行即可逢凶化吉。',
    yi: ['少言多思', '以和为贵'],
    ji: ['逞口舌快', '冲动争辩'],
    remedyHint: '遇事默数三息再开口，退一步海阔天空，口舌自消',
  },
  {
    name: '小吉',
    element: '水',
    direction: '西南',
    fortune: '上吉',
    poem: '小吉最吉昌，路上好商量；阴人来报喜，失物在坤方。',
    summary: '和合顺遂、一路有商有量，小喜不断，贵人暗中相助。',
    yi: ['结伴同行', '坦诚商议'],
    ji: ['闭门造车', '拒人千里'],
    remedyHint: '多与良友商议借力，西南方向易遇和合善缘',
  },
  {
    name: '空亡',
    element: '土',
    direction: '中宫',
    fortune: '下签转运',
    poem: '空亡事不祥，阴人多乖张；求财无利益，行人有灾殃。',
    summary: '期望容易落空，今日宜放空执念、退一步休整，反得自在清净。',
    yi: ['休整放空', '复盘蓄力'],
    ji: ['执念强求', '贪心冒险'],
    remedyHint: '不贪不求即不落空，今日宜静坐读书、整理旧账，静待新机',
  },
];

export function castXiaoLiuRen(
  topic: DivinationTopic,
  n1Input?: number,
  n2Input?: number,
  n3Input?: number,
  date: Date = new Date(),
  question?: string,
): DivinationResult {
  const shichen = getShichenIndex(date);
  const n1 = Number.isFinite(n1Input) && (n1Input as number) > 0 ? Math.floor(n1Input as number) : date.getMonth() + 1;
  const n2 = Number.isFinite(n2Input) && (n2Input as number) > 0 ? Math.floor(n2Input as number) : date.getDate();
  const n3 = Number.isFinite(n3Input) && (n3Input as number) > 0 ? Math.floor(n3Input as number) : shichen.index;

  const idx1 = (((n1 - 1) % 6) + 6) % 6;
  const idx2 = (((idx1 + n2 - 1) % 6) + 6) % 6;
  const idx3 = (((idx2 + n3 - 1) % 6) + 6) % 6;

  const p1 = XIAOLIUREN_PALACES[idx1] ?? XIAOLIUREN_PALACES[0]!;
  const p2 = XIAOLIUREN_PALACES[idx2] ?? XIAOLIUREN_PALACES[0]!;
  const p3 = XIAOLIUREN_PALACES[idx3] ?? XIAOLIUREN_PALACES[0]!;

  const topicMeta = DIVINATION_TOPICS.find((t) => t.id === topic) ?? DIVINATION_TOPICS[0]!;

  return {
    id: `xlr_${Date.now()}_${n1}_${n2}_${n3}`,
    timestamp: Date.now(),
    method: 'xiaoliuren',
    methodLabel: '小六壬',
    topic,
    topicLabel: topicMeta.label,
    question: question?.trim() || undefined,
    title: `落宫 · ${p3.name}`,
    subtitle: `初传 ${p1.name} → 中传 ${p2.name} → 末传 ${p3.name}（五行属${p3.element}）`,
    fortune: p3.fortune,
    poem: p3.poem,
    summary: p3.summary,
    analysis: `老夫掐指三步：初起「${p1.name}」看缘起，中转「${p2.name}」观过程，终落「${p3.name}」定归宿（五行属${p3.element}）。`,
    topicAdvice: buildTopicAdvice(topic, p3.fortune, p3.element),
    yi: [...p3.yi],
    ji: [...p3.ji],
    luckyElement: p3.element,
    luckyDirection: p3.direction,
    remedyHint: p3.remedyHint,
    palacePath: [p1.name, p2.name, p3.name],
  };
}

// ============================================================================
// 解卦后自由追问交流引擎（结合当前卦象实时回应）
// ============================================================================
export function answerFollowUpQuestion(result: DivinationResult, rawInput: string): string {
  const q = rawInput.trim();
  const isGood = result.fortune === '上上签' || result.fortune === '上吉' || result.fortune === '中吉';
  const hasChange = !!result.changedName;

  if (/什么时候|几时|多久|时间|应期|快慢/.test(q)) {
    const moveHint = result.movingLines?.length
      ? `此卦动在${result.movingLines.map((n) => ['初', '二', '三', '四', '五', '上'][n - 1]).join('、')}爻，`
      : '此卦静守本宫，';
    return `${moveHint}应期多与「${result.luckyElement}」旺之日相应——若问近事，三七日内可见端倪；若问长远，待节气一转便有回音，莫急于一时。`;
  }

  if (/能不能|成不成|好不好|行不行|结果|成功|通过|机会/.test(q)) {
    if (isGood) {
      return `既得「${result.title}」（${result.fortune}），${hasChange ? `终局归于「${result.changedName}」，` : ''}成算占了七八分！只要谨记「${result.yi[0]}」、避开「${result.ji[0]}」，放手去做便是。`;
    }
    return `眼前卦象为「${result.fortune}」，并非无望，而是提醒你时机尚欠火候。若硬闯恐徒耗心力，不如先「${result.yi[0]}」，待变数一过，方能反败为胜。`;
  }

  if (/注意|风险|忌|小人|坑|避开|防/.test(q)) {
    return `老夫最要叮嘱你的，便是切忌「${result.ji.join('」与「')}」。${result.summary}凡事留三分清醒，不贪一时之快，便能稳立不败。`;
  }

  if (/化解|改运|开运|怎么办|建议|破局|方位/.test(q)) {
    return `此卦喜「${result.luckyElement}」，吉方在「${result.luckyDirection}」。${result.remedyHint}。心定则气顺，气顺则运开。`;
  }

  if (/变卦|动爻|互卦|五行|细说|解释/.test(q)) {
    return `听老夫再拆解一遍：${result.analysis} 卦辞云「${result.poem}」，你细品其中进退分寸，自有豁然开朗之处。`;
  }

  if (/主动|等|退|进|行动|放弃/.test(q)) {
    return isGood
      ? `卦气正旺，宜「${result.yi[0]}」，该出手时莫要犹豫！往「${result.luckyDirection}」方向行事或主动沟通，往往能占得先机。`
      : `此时宜守不宜攻，以退为进方是上策。先把自身根基修稳（「${result.yi[0]}」），切莫因「${result.ji[0]}」而自乱阵脚。`;
  }

  return `小友问及「${q}」，仍当紧扣这支「${result.title}」来观：${result.topicAdvice} 谨守「${result.yi.join('、')}」，远离「${result.ji.join('、')}」，吉方在${result.luckyDirection}。`;
}

// ============================================================================
// 青云道长 · 纯传统时空迎客台词
// ============================================================================
export type FortuneGreetingSlot = 'night' | 'dawn' | 'day';

export function classifyFortuneGreetingSlot(ctx: {
  timePeriod?: TimePeriodKey;
  timeLabel?: string;
}): FortuneGreetingSlot {
  if (ctx.timePeriod === 'evening' || ctx.timePeriod === 'midnight') return 'night';
  if (ctx.timePeriod === 'dawn') return 'dawn';
  if (ctx.timePeriod) return 'day';
  const label = ctx.timeLabel ?? '';
  if (
    label.includes('夜') ||
    label.includes('亥') ||
    label.includes('戌') ||
    label.includes('子') ||
    label.includes('丑') ||
    label.includes('星河')
  ) {
    return 'night';
  }
  if (label.includes('晨') || label.includes('卯') || label.includes('破晓')) {
    return 'dawn';
  }
  return 'day';
}

export function getFortuneNpcGreeting(ctx: {
  season: SeasonKey;
  timeLabel: string;
  timePeriod?: TimePeriodKey;
}): { title: string; line: string } {
  const { season, timeLabel, timePeriod } = ctx;
  const slot = classifyFortuneGreetingSlot({ timePeriod, timeLabel });

  if (slot === 'night') {
    return {
      title: '青云道长 · 卜算术士',
      line: '无事不占，一念起卦。夜静星垂，小友此刻寻来，莫非心中尚有未决之惑？请坐，不妨与老夫道来。',
    };
  }
  if (slot === 'dawn') {
    return {
      title: '青云道长 · 卜算术士',
      line: '无事不占，一念起卦。晨露未晞，一阳初生，清早最得天地灵机——小友今日想问何事？',
    };
  }
  if (season === 'winter') {
    return {
      title: '青云道长 · 卜算术士',
      line: '无事不占，一念起卦。寒极而阳生，静中可见真机，小友既是有缘人，任择一法问卜便是。',
    };
  }
  if (season === 'autumn') {
    return {
      title: '青云道长 · 卜算术士',
      line: '无事不占，一念起卦。秋高气肃，万物归藏，最宜静心观局。小友有何心事，尽可道与老夫听。',
    };
  }
  if (season === 'spring') {
    return {
      title: '青云道长 · 卜算术士',
      line: '无事不占，一念起卦。春风化雨，万物生发，观小友眉宇清朗，可是想趁此良辰问上一卦？',
    };
  }
  return {
    title: '青云道长 · 卜算术士',
    line: '无事不占，一念起卦。小友远来，若心中有惑，不妨坐下择一古法问个明白。',
  };
}


// ============================================================================
// 算法 4：随心测字（一字观心 · 拆字象意 + 五行生克 + 衍生卦象）
// ============================================================================
interface CeZiLexiconEntry {
  element: FiveElement;
  radicalNote: string;
  poem: string;
  summary: string;
  fortune: FortuneLevel;
}

const CEZI_LEXICON: Record<string, CeZiLexiconEntry> = {
  安: { element: '土', radicalNote: '宝盖覆女，静室安居之象', poem: '安居静守心自定，风波不入宝盖门。', summary: '心安则事顺，眼下以稳字当头，切莫自乱阵脚。', fortune: '上吉' },
  福: { element: '水', radicalNote: '示旁配一口田，衣食丰足之象', poem: '一口良田承天佑，暗福渐生润无声。', summary: '福泽深厚、顺遂添喜，多行善念更易得意外之助。', fortune: '上上签' },
  顺: { element: '水', radicalNote: '川流配页，顺水行舟之象', poem: '三川汇流归大海，轻舟已过万重山。', summary: '气机通畅无阻，顺势而为事半功倍，忌逆势硬拗。', fortune: '上上签' },
  财: { element: '金', radicalNote: '贝旁配才，以才生财之象', poem: '有才自能招贝至，脚踏实地库自丰。', summary: '财帛须凭真本事与信用得来，正财稳健，切忌贪险。', fortune: '上吉' },
  爱: { element: '火', radicalNote: '爪覆心友，用心呵护之象', poem: '以心相照情方久，细水长流暖意深。', summary: '情意真挚可感人，重在坦诚付出与双向奔赴。', fortune: '上吉' },
  缘: { element: '木', radicalNote: '绞丝牵缘，千里一线之象', poem: '丝缕暗牵前世约，花开自有时节来。', summary: '善缘已在暗中酝酿，不急不躁，顺其自然便能相逢。', fortune: '中吉' },
  学: { element: '木', radicalNote: '觉头护子，启蒙开智之象', poem: '灯火寒窗勤问道，云开雾散见青天。', summary: '文昌气旺、悟性提升，专心深耕必有亮眼收获。', fortune: '上吉' },
  成: { element: '金', radicalNote: '戊戈合局，收功定鼎之象', poem: '百炼千锤终成器，一朝功就名自扬。', summary: '历经打磨终迎收成之期，临门一脚稳住便能大成。', fortune: '上上签' },
  进: { element: '木', radicalNote: '井旁走之，步步登高之象', poem: '足下生风向前去，莫恋旧途看新程。', summary: '进取正当其时，果断迈出第一步便能打开新局。', fortune: '上吉' },
  退: { element: '土', radicalNote: '艮山配走之，知止而退之象', poem: '退步原来是向前，避开锋芒自安然。', summary: '以退为进乃上乘智慧，暂避损耗反而保全胜机。', fortune: '中平' },
  心: { element: '火', radicalNote: '三点如星拱月，本心明照之象', poem: '万法唯心一念起，心定波平月自明。', summary: '答案其实早已在你心中，听从本心莫受杂音干扰。', fortune: '中吉' },
  明: { element: '火', radicalNote: '日月同辉，朗照乾坤之象', poem: '日月并行阴霾散，前路昭然不复迷。', summary: '迷雾尽散、前景明朗，正宜坦荡行事、展现才华。', fortune: '上上签' },
  好: { element: '水', radicalNote: '女子相合，阴阳和美之象', poem: '阴阳相济百事顺，笑语盈门喜气来。', summary: '和合吉祥、人际顺心，合作与情缘皆甚为美满。', fortune: '上上签' },
  喜: { element: '火', radicalNote: '吉下承口，笑口常开之象', poem: '双吉临门传佳音，眉开眼笑事称心。', summary: '近期易有令人欣喜的消息或小确幸，宜大方接纳。', fortune: '上上签' },
  和: { element: '木', radicalNote: '禾口相依，温饱祥和之象', poem: '家和人和万事兴，退让三分天地宽。', summary: '以和为贵最能破局，切忌意气之争，合作共赢。', fortune: '上吉' },
  变: { element: '火', radicalNote: '亦下承又，手推革新之象', poem: '穷则思变通则久，旧壳褪去见新生。', summary: '变数已至，不必畏惧改变，顺势革新反得转机。', fortune: '中吉' },
  定: { element: '土', radicalNote: '宝盖止足，立定脚跟之象', poem: '心定如山风不动，一诺千金局自成。', summary: '最忌摇摆不定，一旦立定目标便坚持到底。', fortune: '上吉' },
  梦: { element: '木', radicalNote: '林下夕照，心驰神往之象', poem: '林深夕影藏远志，脚踏实地梦可圆。', summary: '心怀远大憧憬，须把宏愿拆成眼下小步方能落地。', fortune: '中平' },
  行: { element: '水', radicalNote: '双人步道，迈步启程之象', poem: '千里之行始足下，风顺帆张正启程。', summary: '空想不如行动，动起来之后阻力自会迎刃而解。', fortune: '中吉' },
  得: { element: '金', radicalNote: '双人寸日，拾级有获之象', poem: '一分耕耘一分获，暗室明珠终入怀。', summary: '付出终见回报，切忌贪多求快，守正而得最久长。', fortune: '上吉' },
  空: { element: '土', radicalNote: '穴下承工，虚怀若谷之象', poem: '杯空方能纳新茶，放下执念天地宽。', summary: '暂有落空或虚浮之感，实则提醒你清空杂念、轻装重启。', fortune: '下签转运' },
  新: { element: '木', radicalNote: '亲斤相合，革故鼎新之象', poem: '旧岁尘埃一朝扫，春芽破土气象新。', summary: '新局开启、生机勃勃，非常适合开启新计划或新阶段。', fortune: '上吉' },
  光: { element: '火', radicalNote: '火居儿上，光芒初绽之象', poem: '一点灵光破长夜，前途渐亮莫迟疑。', summary: '希望之光已现，保持热忱与正向信念必能突围。', fortune: '上吉' },
};

const ELEMENT_BY_CHAR_HINT: Array<[RegExp, FiveElement, string]> = [
  [/[水江河海湖清流源游润冰雨雪泽溪波泉深沈涵]/, '水', '字带水势，主灵动变通、暗流蓄力'],
  [/[木林森松柏柳竹花草春芽荣青东仁梦果茶]/, '木', '字含木气，主生发向上、仁和条达'],
  [/[火日明阳暖光炎热照星灿夏南心恋情志烈]/, '火', '字蕴火象，主光明炽盛、礼智通达'],
  [/[金玉银钱财锐锋剑钟铭秋西刚成决义]/, '金', '字具金质，主刚毅果断、收敛成器'],
  [/[土山石田地安稳城坤垣中厚信定基峰岳]/, '土', '字呈土德，主厚重笃实、承载万物'],
];

const ELEMENTS_CYCLE: FiveElement[] = ['木', '火', '土', '金', '水'];

const ELEMENT_DIRECTION: Record<FiveElement, { direction: string; remedy: string }> = {
  木: { direction: '正东', remedy: '宜亲近草木青绿之色、早起舒展筋骨，顺生发之气破除迟疑' },
  火: { direction: '正南', remedy: '宜向阳处静读明心、保持热忱而戒急躁，光华自能长明' },
  土: { direction: '西南', remedy: '宜固本培元、笃实守信，以静制动方能稳如磐石' },
  金: { direction: '正西', remedy: '宜衣着素净整洁、当机立断，去繁就简最易成器' },
  水: { direction: '正北', remedy: '宜静坐调息、多饮清茶，如深水缓流方能润物化险' },
};

export function castCeZi(
  rawChar: string,
  topic: DivinationTopic,
  date: Date = new Date(),
  question?: string,
): DivinationResult {
  const trimmed = rawChar.trim();
  const cjkMatch = trimmed.match(/[\u4e00-\u9fff]/);
  const firstSymbol = Array.from(trimmed)[0];
  const char = cjkMatch ? cjkMatch[0] : (firstSymbol || '安');
  const code = char.codePointAt(0) ?? char.charCodeAt(0);
  const shichen = getShichenIndex(date);

  const lex = CEZI_LEXICON[char];
  let element: FiveElement;
  let radicalNote: string;
  let poem: string;
  let summary: string;
  let fortune: FortuneLevel;

  // 以字码 + 时辰推演对应周易本卦，使测字与易理相通
  const upperIdx = ((code % 8) + 1);
  const lowerIdx = (((Math.floor(code / 7) + shichen.index) % 8) + 1);
  const hex = getHexagramByTrigrams(upperIdx, lowerIdx);

  if (lex) {
    element = lex.element;
    radicalNote = lex.radicalNote;
    poem = lex.poem;
    summary = lex.summary;
    fortune = lex.fortune;
  } else {
    const matched = ELEMENT_BY_CHAR_HINT.find(([re]) => re.test(char));
    if (matched) {
      element = matched[1];
      radicalNote = matched[2];
    } else {
      element = ELEMENTS_CYCLE[code % 5] ?? '土';
      radicalNote = `观「${char}」字笔势结体，气归「${element}」行，藏进退之机`;
    }
    poem = hex.guaCi;
    summary = hex.summary;
    fortune = hex.fortune;
  }

  // 字五行与当前时辰五行（按十二地支）做生克参断
  const shichenElements: FiveElement[] = ['水', '土', '木', '木', '土', '火', '火', '土', '金', '金', '土', '水'];
  const timeEl = shichenElements[(shichen.index - 1) % 12] ?? '水';
  const evalRel = evaluateTiYong(element, timeEl);
  const topicMeta = DIVINATION_TOPICS.find((t) => t.id === topic) ?? DIVINATION_TOPICS[0]!;
  const dirInfo = ELEMENT_DIRECTION[element];

  return {
    id: `cz_${Date.now()}_${code}`,
    timestamp: Date.now(),
    method: 'cezi',
    methodLabel: '随心测字',
    topic,
    topicLabel: topicMeta.label,
    question: question?.trim() || undefined,
    title: `测「${char}」字 · 象合${hex.shortName}`,
    subtitle: `字属${element}行 · ${shichen.label}(${timeEl}) · ${evalRel.relation}`,
    fortune,
    poem,
    summary,
    analysis: `「${char}」字${radicalNote}，五行属${element}；合于当下${shichen.label}（${timeEl}），${evalRel.verdict}，暗合周易「${hex.name}」之象。`,
    topicAdvice: buildTopicAdvice(topic, fortune, element),
    yi: [...hex.yi],
    ji: [...hex.ji],
    luckyElement: element,
    luckyDirection: dirInfo.direction,
    remedyHint: dirInfo.remedy,
    ceziInfo: {
      char,
      element,
      radicalNote,
      relatedHexagram: hex.name,
    },
  };
}

// ============================================================================
// 算法 5：四柱八字排盘（真实干支历 · 年月日时四柱 + 五行强弱 + 流年运势）
// ============================================================================
const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
const STEM_ELEMENTS: FiveElement[] = ['木', '木', '火', '火', '土', '土', '金', '金', '水', '水'];

const EARTHLY_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;
const BRANCH_ELEMENTS: FiveElement[] = ['水', '土', '木', '木', '土', '火', '火', '土', '金', '金', '土', '水'];
const ZODIACS = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'] as const;

const DAY_MASTER_PROFILES: Record<string, { image: string; trait: string }> = {
  甲: { image: '参天乔木', trait: '性情正直有担当，具领袖与开创之气，唯须防过于刚直不知转圜' },
  乙: { image: '幽兰柔藤', trait: '心思细腻善变通，韧性极强且富审美情致，借势借力最易成事' },
  丙: { image: '中天丽日', trait: '热情豁达、光明磊落，自带感染力与贵人缘，忌一时急躁耗神' },
  丁: { image: '星火明灯', trait: '外柔内明、洞察入微，擅长专注深耕与幕后谋划，思虑宜莫过重' },
  戊: { image: '巍峨城墙', trait: '沉稳厚重、一诺千金，抗压与包容力极佳，偶须主动求变破局' },
  己: { image: '沃野田园', trait: '温和务实、善解人意，精于统筹与细节经营，忌过度操劳内耗' },
  庚: { image: '百炼刀剑', trait: '果敢讲义气、执行力强，越经磨砺越显锋芒，处事留三分柔情更佳' },
  辛: { image: '温润珠玉', trait: '清雅自爱、追求精致，直觉敏锐且口才不俗，莫为琐事过分挑剔' },
  壬: { image: '浩荡江河', trait: '胸怀宽广、机敏善变，适应力与格局俱佳，唯须立定航向防散漫' },
  癸: { image: '春夜甘露', trait: '温润含蓄、聪慧灵动，润物无声而暗藏韧劲，宜多展露自信锋芒' },
};

/** 格里高利历转儒略日（JDN），用于 1900–2100 精准推算干支日柱 */
function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/** 近似节气月地支序（0=寅月立春起 .. 11=丑月小寒） */
function getSolarMonthOffset(month: number, day: number): number {
  // 各月节气交节大致公历日：小寒6、立春4、惊蛰6、清明5、立夏6、芒种6、小暑7、立秋8、白露8、寒露8、立冬7、大雪7
  const boundaries = [6, 4, 6, 5, 6, 6, 7, 8, 8, 8, 7, 7];
  // 2月立春为寅月(0)，依次类推
  let idx = month - 2;
  if (day < (boundaries[month - 1] ?? 6)) idx -= 1;
  return ((idx % 12) + 12) % 12;
}

export interface BaZiInput {
  year: number;
  month: number;
  day: number;
  /** 出生时辰 1..12（1=子时 23:00-01:00 .. 12=亥时 21:00-23:00） */
  shichenIndex: number;
  gender: 'male' | 'female';
}

export const SHICHEN_OPTIONS: Array<{ index: number; label: string }> = [
  { index: 1, label: '子时 (23-01点)' },
  { index: 2, label: '丑时 (01-03点)' },
  { index: 3, label: '寅时 (03-05点)' },
  { index: 4, label: '卯时 (05-07点)' },
  { index: 5, label: '辰时 (07-09点)' },
  { index: 6, label: '巳时 (09-11点)' },
  { index: 7, label: '午时 (11-13点)' },
  { index: 8, label: '未时 (13-15点)' },
  { index: 9, label: '申时 (15-17点)' },
  { index: 10, label: '酉时 (17-19点)' },
  { index: 11, label: '戌时 (19-21点)' },
  { index: 12, label: '亥时 (21-23点)' },
];

export function castBaZi(input: BaZiInput, now: Date = new Date()): DivinationResult {
  const rawYear = Number.isFinite(input.year) ? Math.floor(input.year) : 1995;
  const rawMonth = Number.isFinite(input.month) ? Math.floor(input.month) : 1;
  const rawDay = Number.isFinite(input.day) ? Math.floor(input.day) : 1;
  const rawShichen = Number.isFinite(input.shichenIndex) ? Math.floor(input.shichenIndex) : 7;
  const year = Math.max(1920, Math.min(2099, rawYear));
  const month = Math.max(1, Math.min(12, rawMonth));
  const maxDay = new Date(year, month, 0).getDate();
  const day = Math.max(1, Math.min(maxDay, rawDay));
  const shichenIdx0 = (((rawShichen - 1) % 12) + 12) % 12;

  // 1. 年柱（立春约 2/4 换年）
  const effectiveYear = month < 2 || (month === 2 && day < 4) ? year - 1 : year;
  const yearStemIdx = (((effectiveYear - 4) % 10) + 10) % 10;
  const yearBranchIdx = (((effectiveYear - 4) % 12) + 12) % 12;

  // 2. 月柱（五虎遁：甲己丙作首，乙庚戊为头，丙辛寻庚起，丁壬壬位流，戊癸甲寅求）
  const solarMonthOffset = getSolarMonthOffset(month, day); // 0=寅 .. 11=丑
  const monthBranchIdx = (2 + solarMonthOffset) % 12;
  const firstMonthStemTable = [2, 4, 6, 8, 0]; // 丙戊庚壬甲
  const monthStemIdx = ((firstMonthStemTable[yearStemIdx % 5] ?? 2) + solarMonthOffset) % 10;

  // 3. 日柱（基准 2000-01-01 = JDN 2451545 = 戊午日 idx 54）
  const jdn = gregorianToJdn(year, month, day);
  const dayGzIdx = (((jdn - 2451545 + 54) % 60) + 60) % 60;
  const dayStemIdx = dayGzIdx % 10;
  const dayBranchIdx = dayGzIdx % 12;

  // 4. 时柱（五鼠遁：甲己还加甲，乙庚丙作初，丙辛从戊起，丁壬庚子居，戊癸壬子途）
  const hourBranchIdx = shichenIdx0;
  const firstHourStemTable = [0, 2, 4, 6, 8]; // 甲丙戊庚壬
  const hourStemIdx = ((firstHourStemTable[dayStemIdx % 5] ?? 0) + hourBranchIdx) % 10;

  const yearPillar = `${HEAVENLY_STEMS[yearStemIdx] ?? '甲'}${EARTHLY_BRANCHES[yearBranchIdx] ?? '子'}`;
  const monthPillar = `${HEAVENLY_STEMS[monthStemIdx] ?? '甲'}${EARTHLY_BRANCHES[monthBranchIdx] ?? '子'}`;
  const dayPillar = `${HEAVENLY_STEMS[dayStemIdx] ?? '甲'}${EARTHLY_BRANCHES[dayBranchIdx] ?? '子'}`;
  const hourPillar = `${HEAVENLY_STEMS[hourStemIdx] ?? '甲'}${EARTHLY_BRANCHES[hourBranchIdx] ?? '子'}`;

  // 五行分布统计
  const elementCounts: Record<FiveElement, number> = { 金: 0, 木: 0, 水: 0, 火: 0, 土: 0 };
  for (const s of [yearStemIdx, monthStemIdx, dayStemIdx, hourStemIdx]) {
    const stemEl = STEM_ELEMENTS[s];
    if (stemEl) elementCounts[stemEl] += 1;
  }
  for (const b of [yearBranchIdx, monthBranchIdx, dayBranchIdx, hourBranchIdx]) {
    const branchEl = BRANCH_ELEMENTS[b];
    if (branchEl) elementCounts[branchEl] += 1;
  }

  const dayMaster = HEAVENLY_STEMS[dayStemIdx] ?? '甲';
  const dayMasterElement: FiveElement = STEM_ELEMENTS[dayStemIdx] ?? '木';
  const zodiac = ZODIACS[yearBranchIdx] ?? '鼠';
  const profile = DAY_MASTER_PROFILES[dayMaster] ?? DAY_MASTER_PROFILES['甲']!;

  // 同党（同我 + 生我）评估身强弱，定喜用神
  const resourceElement = (Object.keys(GENERATES) as FiveElement[]).find((k) => GENERATES[k] === dayMasterElement) ?? '水';
  const sameParty = elementCounts[dayMasterElement] + elementCounts[resourceElement];
  let strength: '偏旺' | '中和' | '偏弱';
  let luckyElement: FiveElement;
  if (sameParty >= 5) {
    strength = '偏旺';
    // 身旺宜泄（我生）或克
    luckyElement = GENERATES[dayMasterElement];
  } else if (sameParty <= 2) {
    strength = '偏弱';
    // 身弱宜生扶（生我印星）
    luckyElement = resourceElement;
  } else {
    strength = '中和';
    // 中和取命盘最稀缺之行调候
    const sorted = (Object.keys(elementCounts) as FiveElement[]).sort((a, b) => elementCounts[a] - elementCounts[b]);
    luckyElement = sorted[0] ?? '水';
  }

  // 今年流年干支（按立春 2/4 换年）与日主生克（结合身旺/身弱喜用神综合断吉凶）
  const nowMonth = now.getMonth() + 1;
  const nowDay = now.getDate();
  const curYear = nowMonth < 2 || (nowMonth === 2 && nowDay < 4) ? now.getFullYear() - 1 : now.getFullYear();
  const flowStemIdx = (((curYear - 4) % 10) + 10) % 10;
  const flowBranchIdx = (((curYear - 4) % 12) + 12) % 12;
  const flowYearPillar = `${HEAVENLY_STEMS[flowStemIdx] ?? '甲'}${EARTHLY_BRANCHES[flowBranchIdx] ?? '子'}`;
  const flowEl: FiveElement = STEM_ELEMENTS[flowStemIdx] ?? '木';
  const flowEval = evaluateTiYong(dayMasterElement, flowEl);

  let flowScore = flowEval.score;
  let flowVerdict = flowEval.verdict;
  if (strength === '偏旺') {
    if (flowEl === luckyElement) {
      flowScore = 3;
      flowVerdict = '流年正合喜用神泄秀，才思畅达、大吉得助';
    } else if (OVERCOMES[dayMasterElement] === flowEl) {
      flowScore = 2;
      flowVerdict = '流年财气耗旺，顺势进取、回报丰厚';
    } else if (OVERCOMES[flowEl] === dayMasterElement) {
      flowScore = 1;
      flowVerdict = '流年官杀制衡身旺，虽有压力反成格局';
    } else if (flowEl === dayMasterElement) {
      flowScore = 0;
      flowVerdict = '流年比劫助旺，宜谦和协力、忌刚愎自用';
    } else {
      flowScore = -2;
      flowVerdict = '身旺复逢印星生扶，易显满盈滞塞，宜以退为进、静心蓄势';
    }
  } else if (strength === '中和' && flowEl === luckyElement) {
    flowScore = Math.max(flowEval.score, 2);
    flowVerdict = `流年正补命盘所缺「${luckyElement}」气，调候得宜，顺遂增福`;
  }

  let fortune: FortuneLevel;
  if (flowScore >= 3) fortune = '上上签';
  else if (flowScore >= 2) fortune = '上吉';
  else if (flowScore >= 1) fortune = '中吉';
  else if (flowScore >= -1) fortune = '中平';
  else fortune = '下签转运';

  const dirInfo = ELEMENT_DIRECTION[luckyElement];
  const genderLabel = input.gender === 'male' ? '乾造（男）' : '坤造（女）';

  return {
    id: `bz_${Date.now()}_${year}_${month}_${day}`,
    timestamp: Date.now(),
    method: 'bazi',
    methodLabel: '四柱八字',
    topic: 'overall',
    topicLabel: '命盘流年',
    title: `${dayMaster}${dayMasterElement}日主 · ${profile.image}`,
    subtitle: `${genderLabel} · 属${zodiac} · ${curYear}${flowYearPillar}流年`,
    fortune,
    poem: `四柱既立观阴阳，${dayMaster}${dayMasterElement}命主逢${flowYearPillar}，${strength === '偏旺' ? '喜泄秀以生光华' : strength === '偏弱' ? '喜印比以固根基' : '中和调候百福长'}。`,
    summary: `命主为「${dayMaster}${dayMasterElement}」（${profile.image}），${profile.trait}。`,
    analysis:
      `四柱排得：${yearPillar}年、${monthPillar}月、${dayPillar}日、${hourPillar}时。` +
      `命局日主${strength}，五行金${elementCounts.金}木${elementCounts.木}水${elementCounts.水}火${elementCounts.火}土${elementCounts.土}，喜用「${luckyElement}」。` +
      `逢${curYear}「${flowYearPillar}」流年（主${flowEl}），与日主呈「${flowEval.relation}」之势：${flowVerdict}。`,
    topicAdvice: `今年流年重点在顺应「${luckyElement}」气，往${dirInfo.direction}方向发展或结交喜${luckyElement}之贵人，行事更易得心应手。`,
    yi: [`补益${luckyElement}气`, `${dirInfo.direction}谋事`],
    ji: ['逆势硬拗', '透支心神'],
    luckyElement,
    luckyDirection: dirInfo.direction,
    remedyHint: dirInfo.remedy,
    baziInfo: {
      yearPillar,
      monthPillar,
      dayPillar,
      hourPillar,
      zodiac,
      dayMaster,
      dayMasterElement,
      strength,
      elementCounts,
      flowYearPillar,
      genderLabel,
    },
  };
}

/**
 * v5.1.0 记忆宫殿 · 实体规格书引擎（离线确定性）
 *
 * 设计来源：记忆宫殿「世界观设计」——
 *   ① 具体度决定实体化路径：高→直接实体，中→隐喻转译，低→场景/关系/符号
 *   ② 按词性分流：名词=实体物件，动词=动作瞬间，形容词=材质/对比，
 *      介词=空间关系，连词/功能词=连接器，副词=动画参数
 *   ③ AI 不直接生成 3D，而是输出「实体规格书」JSON，引擎按规格渲染（可控/可缓存/可降级）
 *   ④ 五级渲染预算 L0–L4，跟着记忆强度升降
 *
 * 本文件是**纯函数、零依赖**的判定层：不配 AI、断网，也给得出可渲染的规格书。
 */
'use strict';

/* ============================ 一、词性与首义项 ============================ */

const POS_NOUN = 'noun', POS_VERB = 'verb', POS_ADJ = 'adj', POS_ADV = 'adv',
  POS_PREP = 'prep', POS_CONJ = 'conj', POS_PRON = 'pron', POS_NUM = 'num';

const POS_ABBR = {
  n: POS_NOUN, u: POS_NOUN, c: POS_NOUN,
  v: POS_VERB, vt: POS_VERB, vi: POS_VERB,
  a: POS_ADJ, adj: POS_ADJ,
  ad: POS_ADV, adv: POS_ADV,
  prep: POS_PREP, conj: POS_CONJ, pron: POS_PRON, num: POS_NUM,
};

const SENSE_SPLIT = /[,，;；]/;

/**
 * ECDICT 一个词条有若干行，每行 `词性. 释义1, 释义2`。
 * 拆成 [{pos, posRaw, primary, body}]，primary = 该行第一个义项（最关键：后面常是引申义，
 * 拿整行去匹配关键词会把词判错，例如 shoulder 的「衣肩」会命中「衣」变成器物）。
 */
function parseSenses(translation) {
  const lines = String(translation || '').split('\n').map(s => s.trim()).filter(Boolean)
    .filter(l => !/^\[[^\]]{1,6}\]/.test(l));
  const out = [];
  for (const line of lines) {
    const m = line.match(/^([a-z]{1,5})\.\s*(.+)$/i);
    const posRaw = m ? m[1].toLowerCase() : '';
    const body = String(m ? m[2] : line).replace(/\s+/g, ' ').trim();
    if (!body) continue;
    out.push({
      pos: POS_ABBR[posRaw] || '',
      posRaw,
      primary: String(body.split(SENSE_SPLIT)[0] || '').trim(),
      body,
    });
  }
  return out;
}

/** 兼容旧调用：返回首义项视角的 {pos, posRaw, body, primary} */
function parseGloss(translation) {
  const senses = parseSenses(translation);
  const first = senses[0] || { pos: '', posRaw: '', primary: '', body: '' };
  return { pos: first.pos, posRaw: first.posRaw, body: first.body, primary: first.primary, senses };
}

/* ============================ 二、具体度 ============================ */

/** 可被五感直接感知的中文名物（在「首义项」上匹配才算数） */
const CONCRETE_ANCHORS = [
  '鸟', '鱼', '犬', '狗', '猫', '马', '牛', '羊', '猪', '兽', '虫', '蛇', '鹿', '兔', '鸡', '鸭', '鹅',
  '鹰', '狮', '虎', '熊', '象', '鲸', '鼠', '蜂', '蚂蚁', '蝴蝶', '狼', '狐', '猴', '蛙', '龟', '蟹', '虾',
  '树', '花', '草', '叶', '根', '种子', '果实', '藤', '灌木', '蘑菇', '枝', '芽', '松', '柳', '玫瑰', '烟草',
  '面包', '肉', '水果', '蔬菜', '饭', '酒', '茶', '咖啡', '糖', '盐', '奶', '蛋', '饼', '汤', '面粉', '蜂蜜',
  '房屋', '建筑', '楼', '塔', '桥', '门', '墙', '庙', '教堂', '城堡', '厅', '室', '厂', '仓库', '棚',
  '宫殿', '庭院', '码头', '车站', '屋顶', '楼梯', '走廊', '阳台', '地下室',
  '刀', '锤', '斧', '箱', '盒', '桶', '绳', '篮', '灯', '钟', '钥匙', '锁', '镜', '伞', '帽', '鞋',
  '衣服', '瓶', '杯', '碗', '盘', '书', '笔', '纸', '地图', '旗', '鼓', '铃', '轮', '剑', '盾', '梯',
  '床', '椅', '桌', '针', '剪刀', '钉子', '锯', '犁', '网', '袋', '扇', '蜡烛', '钢琴', '吉他', '相机', '电话',
  '车', '船', '舟', '飞机', '铁路', '马车', '卡车', '自行车', '火车', '汽车', '轮船',
  '人', '者', '员', '师', '学生', '儿童', '父亲', '母亲', '兄弟', '姐妹', '朋友', '敌人', '国王', '女王',
  '士兵', '医生', '律师', '学者', '作家', '诗人', '农夫', '商人', '仆人', '客人', '英雄', '王子', '公主',
  '头', '手', '足', '脚', '眼', '耳', '鼻', '口', '嘴', '心', '血', '骨', '臂', '腿', '背', '胸', '皮肤',
  '头发', '牙', '舌', '喉', '肩', '膝', '脸', '胃', '肺', '脑', '神经',
  '山', '河', '海', '湖', '天', '云', '雨', '雪', '风', '火', '光', '石', '土', '沙', '星', '月', '日',
  '水', '空气', '谷', '岸', '岛', '森林', '沙漠', '草地', '太阳', '月亮', '泉', '瀑布', '雾', '冰', '浪',
  '地方', '地点', '场所', '地区', '国家', '城市', '村', '镇', '街', '市场', '学校', '医院', '图书馆',
  '公园', '花园', '田', '农场', '港口', '法庭', '监狱', '银行', '商店', '机场', '广场', '剧院', '博物馆',
];

const ABSTRACT_ANCHORS = [
  '抽象', '概念', '性质', '状态', '过程', '关系', '程度', '方式', '方法', '原则', '理论', '学说',
  '主义', '思想', '观念', '意识', '精神', '心理', '逻辑', '意义', '含义', '价值', '能力', '权力',
  '权利', '自由', '义务', '责任', '命运', '机会', '可能性', '必要性', '重要性', '影响', '作用',
  '效果', '结果', '原因', '理由', '目的', '目标', '计划', '策略', '制度', '体系', '规则', '标准',
  '态度', '情感', '情绪', '感觉', '印象', '判断', '意见', '建议', '决定', '结论', '证据', '证明',
];

/**
 * 锚点匹配：把释义按顿号/逗号切成词元，再拿锚点去比。
 * 单字锚点（口 / 手 / 人 / 门）**只认词元全等**——否则「进口货」会命中「口」变成身体，
 * 「人口」会命中「人」变成人物。「口」「嘴」这类本来就是独立词元，全等匹配足够。
 */
function matchAnchor(text, anchors) {
  const tokens = String(text || '').split(SENSE_SPLIT).map(t => t.trim()).filter(Boolean);
  if (!tokens.length) return '';
  const sorted = [...anchors].sort((a, b) => b.length - a.length);
  for (const a of sorted) {
    for (const t of tokens) {
      if (t === a) return a;
      if (a.length >= 2 && t.startsWith(a)) return a;
      if (a.length >= 2 && t.includes(a)) return a;
    }
  }
  return '';
}

/** 首义项是否「看得见摸得着」 */
function concretenessOf(primary, pos) {
  const s = String(primary || '');
  if (!s) return 0.15;
  let hit = 0;
  for (const a of CONCRETE_ANCHORS) if (matchAnchor(s, [a])) hit++;
  let abs = 0;
  for (const a of ABSTRACT_ANCHORS) if (matchAnchor(s, [a])) abs++;
  let score = Math.min(1, hit * 0.55);
  score -= Math.min(0.7, abs * 0.4);
  if (pos === POS_PREP || pos === POS_CONJ || pos === POS_PRON || pos === POS_NUM) score = Math.min(score, 0.1);
  if (pos === POS_VERB) score = Math.min(0.6, score * 0.8);
  if (pos === POS_ADJ) score = Math.min(0.5, score * 0.65);
  if (pos === POS_ADV) score = Math.min(0.35, score * 0.4);
  return Math.max(0, Math.min(1, Number(score.toFixed(2))));
}

/* ============================ 三、名词形态 ============================ */

const NOUN_SHAPE_RULES = [
  ['animal', ['鸟', '鱼', '犬', '狗', '猫', '马', '牛', '羊', '猪', '兽', '虫', '蛇', '鹿', '兔', '鸡', '鸭', '鹅', '鹰', '狮', '虎', '熊', '象', '鲸', '鼠', '蜂', '蚂蚁', '蝴蝶', '狼', '狐', '猴', '蛙', '龟', '蟹', '虾', '动物', '家畜', '牲畜', '禽', '鸽', '鸦', '雀', '燕', '骆驼', '驴', '豹', '鲨', '海豚', '昆虫']],
  ['plant', ['树', '花', '草', '叶', '植物', '种子', '果实', '藤', '灌木', '庄稼', '农作物', '玫瑰', '橡', '松', '柳', '杨', '苔', '蕨', '蘑菇', '枝', '芽', '烟草', '棉', '稻', '麦', '蔬菜']],
  ['food', ['食物', '面包', '肉', '水果', '饭', '餐', '酒', '茶', '咖啡', '糖', '盐', '奶', '蛋', '饼', '汤', '面粉', '黄油', '蜂蜜', '巧克力', '糖果', '糕', '粥', '饮料', '菜']],
  ['building', ['房屋', '建筑', '楼', '塔', '桥', '门', '墙', '庙', '寺', '教堂', '城堡', '厅', '室', '厂', '仓库', '棚', '宫殿', '庭院', '码头', '车站', '屋顶', '地板', '楼梯', '走廊', '阳台', '地下室', '钟楼', '灯塔']],
  ['tool', ['工具', '器具', '器械', '刀', '锤', '斧', '箱', '盒', '桶', '绳', '篮', '灯', '钟', '钥匙', '锁', '镜', '伞', '帽', '鞋', '衣服', '瓶', '杯', '碗', '盘', '书', '笔', '纸', '地图', '旗', '鼓', '铃', '轮', '剑', '盾', '梯', '床', '椅', '桌', '针', '剪刀', '钉子', '锯', '犁', '网', '袋', '扇', '蜡烛', '钢琴', '吉他', '相机', '电话', '电脑', '机器', '引擎']],
  ['vehicle', ['车', '船', '舟', '飞机', '铁路', '舰', '筏', '马车', '卡车', '自行车', '火车', '汽车', '轮船', '潜艇', '直升机']],
  ['person', ['人', '者', '员', '师', '学生', '儿童', '父亲', '母亲', '兄弟', '姐妹', '朋友', '敌人', '国王', '女王', '士兵', '医生', '律师', '学者', '作家', '诗人', '农夫', '商人', '仆人', '客人', '英雄', '小偷', '王子', '公主', '主人', '邻居', '顾客', '乘客', '司机', '水手', '猎人', '木匠', '铁匠', '厨师', '护士', '教师', '教授', '法官', '警察', '囚犯', '乞丐', '寡妇', '孤儿', '婴儿', '青年', '老人']],
  ['body', ['头', '手', '足', '脚', '眼', '耳', '鼻', '口', '嘴', '心', '血', '骨', '臂', '腿', '背', '胸', '皮肤', '头发', '牙', '舌', '喉', '肩', '膝', '腹', '胃', '肺', '肝', '肾', '脑', '神经', '指甲']],
  ['nature', ['山', '河', '海', '湖', '天', '云', '雨', '雪', '风', '火', '光', '石', '土', '沙', '星', '月', '日', '水', '空气', '谷', '岸', '岛', '森林', '沙漠', '草地', '太阳', '月亮', '泉', '瀑布', '雾', '冰', '浪', '火山', '悬崖', '洞穴', '彩虹']],
  ['place', ['地方', '地点', '场所', '地区', '国家', '城市', '村', '镇', '街', '市场', '学校', '医院', '图书馆', '公园', '花园', '田', '农场', '矿井', '港口', '法庭', '监狱', '银行', '商店', '工厂', '机场', '广场', '剧院', '博物馆', '校园', '实验室', '办公室', '餐厅', '旅馆']],
];

function nounShapeOf(primary, body) {
  for (const src of [primary, body]) {
    const s = String(src || '');
    for (const [shape, keys] of NOUN_SHAPE_RULES) {
      const hit = matchAnchor(s, keys);
      if (hit) return shape;
    }
  }
  return 'stele';
}

/* ============================ 四、词性优先判定 ============================ */

/**
 * 选出「主词性」。
 *
 * 不能简单按行序：ECDICT 里 axe 的动词义「削减」排在名词义「斧」前面，
 * 直接取第一行会把一件实物判成动词。也不能让名词无条件优先：pour 的 n. 义「流出」
 * 会让动词消失、整片动作坪空掉。
 *
 * 折中规则（实测在 6045 个考纲词上分布最合理）：
 *   ① 介词 / 连词 / 代词 / 数词 —— 纯功能词，直接上位
 *   ② 有**具体**名词义（concreteness ≥ 0.4）→ 名词（axe 走这条，判成斧）
 *   ③ 否则有动词义 → 动词（pour / abandon / hesitate 走这条）
 *   ④ 形容词 → 形容词；⑤ 副词；⑥ 最后回落到第一行
 */
function pickSense(senses) {
  if (!senses.length) return { pos: '', posRaw: '', primary: '', body: '', senses };
  const prep = senses.find(s => s.pos === POS_PREP);
  if (prep) return prep;
  const conj = senses.find(s => [POS_CONJ, POS_PRON, POS_NUM].includes(s.pos));
  if (conj) return conj;
  // 具体名词：取「最具体」的那条名词义，而不是行序第一条
  const nouns = senses.filter(s => s.pos === POS_NOUN)
    .map(s => ({ ...s, c: concretenessOf(s.primary, POS_NOUN) }))
    .filter(s => s.c >= 0.4)
    .sort((a, b) => b.c - a.c);
  if (nouns.length) return nouns[0];
  const verb = senses.find(s => s.pos === POS_VERB);
  if (verb) return verb;
  const adj = senses.find(s => s.pos === POS_ADJ);
  if (adj) return adj;
  const adv = senses.find(s => s.pos === POS_ADV);
  if (adv) return adv;
  return senses[0];
}

/* ============================ 五、动词/形容词/介词/连词 ============================ */

const VERB_SCENES = {
  pour: { scene: '茶壶倾斜，一线水正落进杯子', shape: 'pour' },
  break: { scene: '碎了一地的杯子', shape: 'break' },
  melt: { scene: '半融化的雪人', shape: 'melt' },
  climb: { scene: '小人攀在梯子中段', shape: 'climb' },
  throw: { scene: '一只手刚把球掷出，球悬在半空', shape: 'throw' },
  fall: { scene: '落叶正从半空坠下', shape: 'fall' },
  run: { scene: '一个刚起步奔跑的小人，身后带风线', shape: 'run' },
  sit: { scene: '一个人坐在石凳上', shape: 'sit' },
  carry: { scene: '一个人正扛着箱子', shape: 'carry' },
  dig: { scene: '一把铲子插进土里，土块飞起', shape: 'dig' },
  swim: { scene: '一个人在水面上划臂', shape: 'swim' },
  fly: { scene: '一只鸟刚离地，翅膀半张', shape: 'fly' },
  build: { scene: '半成的砖墙与脚手架', shape: 'build' },
  cut: { scene: '一把刀正切开木头，木屑飞出', shape: 'cut' },
  burn: { scene: '木头在火里烧着，冒起细烟', shape: 'burn' },
};

const ADJ_STATES = {
  wet: { state: '滴水的石头', shape: 'wet' },
  dry: { state: '干裂的石头', shape: 'dry' },
  bright: { state: '一盏很亮的灯', shape: 'bright' },
  dim: { state: '一盏昏黄的灯', shape: 'dim' },
  enormous: { state: '巨型苹果（对比装置）', shape: 'huge' },
  tiny: { state: '一粒米大小的苹果', shape: 'tiny' },
  heavy: { state: '压弯了的木架', shape: 'heavy' },
  light: { state: '被风托起的羽毛', shape: 'light' },
  cold: { state: '结霜的铁块', shape: 'cold' },
  hot: { state: '冒热气的石头', shape: 'hot' },
  old: { state: '斑驳开裂的木门', shape: 'old' },
  new: { state: '刚刨好的木门', shape: 'new' },
};

const PREP_RELATIONS = {
  on: { relation: '鹦鹉站在钟的上方', layout: 'on' },
  under: { relation: '鹦鹉在钟的下方', layout: 'under' },
  beside: { relation: '鹦鹉在钟的旁边', layout: 'beside' },
  between: { relation: '鹦鹉夹在两个钟之间', layout: 'between' },
  behind: { relation: '鹦鹉躲在钟的后面', layout: 'behind' },
  above: { relation: '鹦鹉悬在钟的上空', layout: 'above' },
  below: { relation: '鹦鹉在钟的底下', layout: 'below' },
  across: { relation: '一条横跨小河的木板', layout: 'across' },
  through: { relation: '一条穿过山体的隧道', layout: 'through' },
  around: { relation: '绕着树桩的一圈脚印', layout: 'around' },
  along: { relation: '沿河岸排开的一列石子', layout: 'along' },
  near: { relation: '紧挨着钟的一只鹦鹉', layout: 'beside' },
};

const FAMILY_PREFIXES = [
  ['port', '港口家族'], ['spect', '观看家族'], ['tract', '拉扯家族'], ['form', '形状家族'],
  ['struct', '建造家族'], ['dict', '言说家族'], ['duc', '引导家族'], ['ject', '投掷家族'],
  ['mit', '送出发族'], ['pos', '放置家族'], ['grad', '行走家族'], ['cred', '相信家族'],
  ['scrib', '书写家族'], ['vis', '看见家族'], ['man', '手作家族'], ['bio', '生命家族'],
  ['geo', '大地家族'], ['tele', '远方家族'], ['auto', '自身家族'], ['micro', '微小家族'],
];

function familyOf(word) {
  const w = String(word || '').toLowerCase();
  for (const [pre, name] of FAMILY_PREFIXES) if (w.length > pre.length + 3 && w.startsWith(pre)) return name;
  return '';
}

/* ============================ 六、五级渲染预算 ============================ */

function tierOf({ concreteness, pos, lapses = 0, mastery = 0, hasImage = false, type }) {
  let base = 2;
  if (type === 'billboard' || type === 'plaque') base = 1;
  if (lapses >= 3) base = 4;
  else if (lapses >= 1) base = Math.min(4, base + 1);
  if (mastery >= 3 && lapses === 0) base = Math.max(0, base - 1);
  if (hasImage && base < 3) base = 3;
  return 'L' + Math.max(0, Math.min(4, base));
}

/* ============================ 七、规格书 ============================ */

const CLUSTER_OF = {
  animal: '兽径', plant: '林圃', food: '集市', building: '旧镇', tool: '作坊',
  vehicle: '渡口', person: '街市', body: '医馆', nature: '山野', place: '城镇',
  stele: '碑林', action: '动作坪', material: '色石滩', relation: '关系庭院',
  connector: '逻辑桥', abstract: '隐喻塔', plaque: '碑林',
};

function buildSpec(input) {
  const word = String(input.word || '').trim();
  const translation = String(input.translation || '');
  const senses = parseSenses(translation);
  const picked = pickSense(senses);
  const pos = picked.pos || '';
  const primary = picked.primary || '';
  const body = picked.body || '';
  const concreteness = concretenessOf(primary, pos);

  let type = 'plaque';
  let shape = 'stele';
  let caption = primary.slice(0, 60);
  let extra = {};

  if (pos === POS_PREP) {
    type = 'relation';
    const rel = PREP_RELATIONS[word.toLowerCase()];
    shape = rel ? rel.layout : 'beside';
    caption = rel ? rel.relation : `${primary}（空间关系）`;
    extra = { relation: caption };
  } else if (pos === POS_CONJ || pos === POS_PRON || pos === POS_NUM) {
    type = 'connector';
    shape = 'link';
    caption = `${primary}（连接 / 指代）`;
  } else if (pos === POS_VERB) {
    type = 'animation';
    const vs = VERB_SCENES[word.toLowerCase()];
    shape = vs ? vs.shape : 'action_generic';
    caption = vs ? vs.scene : `正在「${primary}」的定格`;
    extra = { motion: 'frozen' };
  } else if (pos === POS_ADJ) {
    type = 'material';
    const st = ADJ_STATES[word.toLowerCase()];
    shape = st ? st.shape : 'material_generic';
    caption = st ? st.state : `${primary}（性状）`;
  } else if (pos === POS_ADV) {
    type = 'material';
    shape = 'speed';
    caption = `${primary}（程度 / 方式）`;
  } else if (pos === POS_NOUN || !pos) {
    if (concreteness >= 0.4) {
      type = 'entity';
      shape = nounShapeOf(primary, body);
      caption = primary.slice(0, 60);
    } else {
      type = 'billboard';
      shape = 'abstract';
      caption = `${primary}（抽象概念 · 待联想）`;
    }
  }

  const family = familyOf(word);
  const cluster = family || CLUSTER_OF[shape] || CLUSTER_OF[type] || '碑林';
  const tier = tierOf({ concreteness, pos, lapses: input.lapses, mastery: input.mastery, hasImage: input.hasImage, type });
  if (tier === 'L0') { type = 'plaque'; shape = 'stele'; }

  return {
    word,
    pos: pos || 'unknown',
    posRaw: picked.posRaw || '',
    concreteness,
    tier,
    family,
    cluster,
    spec: { type, shape, caption, ...extra },
    gloss: body.slice(0, 80),
    primary: primary.slice(0, 40),
    phonetic: String(input.phonetic || ''),
    tags: String(input.tag || '').split(/\s+/).filter(t => ['ky', 'cet6', 'cet4', 'gk'].includes(t)),
  };
}

module.exports = {
  matchAnchor,
  POS_NOUN, POS_VERB, POS_ADJ, POS_ADV, POS_PREP, POS_CONJ,
  CLUSTER_OF, VERB_SCENES, ADJ_STATES, PREP_RELATIONS, FAMILY_PREFIXES,
  parseSenses, parseGloss, pickSense, concretenessOf, nounShapeOf, familyOf, tierOf, buildSpec,
};


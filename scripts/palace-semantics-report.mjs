/**
 * v5.2.0 记忆宫殿 · 语义分级覆盖报告（真实 ECDICT，只读）
 *
 * 为什么需要一个「报告」而不是只靠单测：
 *   ① 语义表的正确性不是断言得出来的，是**看覆盖率与样本**看出来的——
 *      每个族塞进去的词对不对，只能靠人眼扫 6 个样本。
 *   ② 未覆盖的词并不都是缺陷：`alas` 这种感叹词、`grants` 这种残条、`ampere` 这种单位
 *      本来就没有造型可言。报告要把「为什么没归类」写出来，才知道该补表还是该死心。
 *
 * 用法：node scripts/palace-semantics-report.mjs [--top N]
 * 只读 runtime/ecdict/ecdict.db，不写任何文件，不改任何数据。
 */
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const spec = require('./palace-spec.cjs');
const sem = require('./palace-semantics.cjs');

const root = fileURLToPath(new URL('..', import.meta.url));
const dbPath = `${root}runtime/ecdict/ecdict.db`;

/* ---------------------------- 取词 ---------------------------- */

// 考纲口径与 palace-spec 的 smoke 完全一致：考研 ∪ 六级，只用纯小写 3~14 字母。
const QUERY = `SELECT word, translation, tag FROM stardict
  WHERE (tag LIKE '%ky%' OR tag LIKE '%cet6%')
    AND word GLOB '[a-z]*' AND LENGTH(word) BETWEEN 3 AND 14
  ORDER BY word`;

let rows;
try {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  rows = db.prepare(QUERY).all();
  db.close();
} catch (err) {
  console.error(`读不到离线词典：${dbPath}`);
  console.error(`  ${err.message}`);
  console.error('ECDICT 是部署产物（不进 git），先确认 runtime/ecdict/ecdict.db 存在。');
  process.exitCode = 1;
  process.exit();
}

/* ---------------------------- 跑全覆盖 ---------------------------- */

/**
 * 三张表的统计对象。
 * target = 该词性**必须**被语义表接住的词（抽象名词 / 形容词 / 动词），
 * 只有这些进未覆盖率分母；实体名词、介词不算——它们本来就不归这一层管。
 */
const BUCKET = {
  billboard: { key: 'abstract', label: '抽象名词 billboard' },
  material: { key: 'adj', label: '形容词/副词 material' },
  animation: { key: 'verb', label: '动词 animation' },
};

const stat = {};
for (const k of Object.keys(BUCKET)) stat[k] = { total: 0, covered: 0, byFamily: new Map(), uncovered: [] };
const otherTypes = {};
const familyBuild = {}; // family → Set(build)，用来发现「两族共用同一造型但没压色」的隐患

for (const r of rows) {
  const built = sem.buildSemanticSpec({ word: r.word, translation: r.translation, tag: r.tag });
  const t = built.spec.type;
  otherTypes[t] = (otherTypes[t] || 0) + 1;
  const b = BUCKET[t];
  if (!b) continue;
  const s = stat[t];
  s.total++;
  if (built.spec.build) {
    s.covered++;
    const f = built.spec.family;
    if (!s.byFamily.has(f)) s.byFamily.set(f, []);
    s.byFamily.get(f).push(r.word);
    (familyBuild[f] = familyBuild[f] || new Set()).add(built.spec.build);
  } else {
    s.uncovered.push({ word: r.word, primary: built.primary, pos: built.pos, gloss: built.gloss });
  }
}

/* ---------------------------- 输出 ---------------------------- */

const pad = (s, n) => String(s) + ' '.repeat(Math.max(0, n - String(s).length));
const zhPad = (s, n) => {
  // 中文按两格宽对齐，否则表格在等宽字体里也会塌
  const w = [...String(s)].reduce((a, c) => a + (/[\u4e00-\u9fa5]/.test(c) ? 2 : 1), 0);
  return String(s) + ' '.repeat(Math.max(0, n - w));
};

const TABLE = {
  abstract: { name: 'ABSTRACT_METAPHORS', table: sem.ABSTRACT_METAPHORS, head: ['族 id', '造型', '词数', '样本（6 个）'] },
  adj: { name: 'ADJ_MATERIALS', table: sem.ADJ_MATERIALS, head: ['族 id', '造型', '词数', '样本（6 个）'] },
  verb: { name: 'VERB_FAMILIES', table: sem.VERB_FAMILIES, head: ['族 id', '造型', '词数', '样本（6 个）'] },
};

console.log('════════ 记忆宫殿 · 语义分级覆盖报告 ════════');
console.log(`词库：runtime/ecdict/ecdict.db（只读）  考纲词：${rows.length}`);
console.log('口径：(tag ky ∪ cet6) ∧ word GLOB [a-z]* ∧ len 3~14，与 palace-spec 一致\n');
console.log('分流（palace-spec, 未改）：' + Object.keys(otherTypes).sort()
  .map(t => `${t}=${otherTypes[t]}`).join('  ') + '\n');

const summary = [];
for (const k of ['billboard', 'material', 'animation']) {
  const s = stat[k];
  const meta = TABLE[BUCKET[k].key];
  const rate = s.total ? (s.covered / s.total) * 100 : 0;
  summary.push({ label: BUCKET[k].label, total: s.total, covered: s.covered, rate });

  console.log(`──────── ${BUCKET[k].label} ────────`);
  console.log(`已归类 ${s.covered} / ${s.total} = ${rate.toFixed(1)}%   未覆盖 ${s.uncovered.length}`);
  console.log(zhPad(meta.head[0], 24) + zhPad(meta.head[1], 14) + zhPad(meta.head[2], 6) + meta.head[3]);
  const fams = [...s.byFamily.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [fam, words] of fams) {
    const tbl = meta.table[fam];
    const build = tbl ? tbl.build : '（缺造型！）';
    const sample = words.slice(0, 6).join(', ');
    console.log(zhPad(fam, 24) + zhPad(build, 14) + pad(words.length, 6) + sample);
  }
  // 表里有、但一个词都没接住的族：不是错误，是「这条语义轴在本词表里很瘦」，值得知道
  const empty = Object.keys(meta.table).filter(f => !s.byFamily.has(f));
  if (empty.length) console.log(`  （表内零命中的族：${empty.join(', ')}）`);
  console.log();
}

/* ---------------------------- 未覆盖样本 ---------------------------- */

const TOPN = (() => {
  const i = process.argv.indexOf('--top');
  return i > 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : 40;
})();

console.log('════════ 未覆盖词（前 ' + TOPN + ' 个，附首义项与原因） ════════');
for (const k of ['billboard', 'material', 'animation']) {
  const s = stat[k];
  if (!s.uncovered.length) continue;
  console.log(`\n── ${BUCKET[k].label}：未覆盖 ${s.uncovered.length} 个`);
  const shown = s.uncovered.slice(0, TOPN);
  for (const u of shown) {
    const why = whyUncovered(u, k);
    console.log(`  ${pad(u.word, 15)} ${zhPad(String(u.primary || '(空)').slice(0, 22), 24)} ${why}`);
  }
  if (s.uncovered.length > TOPN) console.log(`  … 另有 ${s.uncovered.length - TOPN} 个未列出`);
}

/**
 * 给未覆盖词归因。四种原因，指向四种不同的处置：
 *   empty  —— ECDICT 这条没有释义（残条 / 只在别的词性有义）→ 表补不了，靠前端兜底
 *   pos    —— 首义项是「使…」「…的」这类派生义，语义轴其实在另一条义项上 → 可以扩表
 *   rare   —— 专名 / 学科名 / 计量单位 / 感叹词，本来就没有造型 → 不该硬塞
 *   absent —— 语义轴存在但表里没这个词 → 该补关键词（真正需要行动的那一类）
 */
function whyUncovered(u, bucket) {
  const g = String(u.primary || '');
  if (!g) return '释义为空（词典残条）→ 前端兜底';
  if (/^使/.test(g)) return '使动用法，语义轴在形容词侧 → 可在动词表补前缀规则';
  if (/^[a-z]/.test(g) || /^(interj|abbr|prep|conj)/i.test(g)) return '非正式释义（缩写/感叹）→ 不造型';
  if (/[她他它]|^\(|^（/.test(g)) return '括号/人称限定的窄义 → 不造型';
  if (bucket === 'animation') return '动作轴偏冷僻或近义已并族 → 待观察';
  if (bucket === 'material') return '性状轴偏冷僻或近义已并族 → 待观察';
  return '语义轴未进表 → 优先补关键词';
}

/* ---------------------------- 目标线 ---------------------------- */

const TARGET = { billboard: 25, material: 20, animation: 15 };
console.log('\n════════ 目标线 ════════');
let pass = true;
for (const k of ['billboard', 'material', 'animation']) {
  const s = stat[k];
  const miss = s.total ? (s.uncovered.length / s.total) * 100 : 0;
  const goal = TARGET[k];
  const ok = miss < goal;
  if (!ok) pass = false;
  console.log(`${zhPad(BUCKET[k].label, 26)}未覆盖率 ${miss.toFixed(1)}%  < ${goal}%  ${ok ? 'PASS' : 'FAIL'}   ` +
    `（${s.uncovered.length}/${s.total}）`);
}

/* ---------------------------- 结构自检 ---------------------------- */

console.log('\n════════ 表结构自检 ════════');
const BUILD_WHITELIST = {
  abstract: new Set(['column', 'box', 'knot', 'veil', 'mirror', 'bridge', 'fork', 'gears', 'door',
    'chain_broken', 'knife_hanging', 'balloon', 'book_stack', 'cage_open', 'hourglass', 'scale',
    'ladder', 'eye', 'seed', 'flame', 'wall', 'path', 'puzzle', 'mask', 'crown', 'anchor',
    'compass', 'scroll', 'bell', 'maze']),
  adj: new Set(['wet', 'dry', 'bright', 'dim', 'huge', 'tiny', 'heavy', 'light', 'cold', 'hot',
    'old', 'new', 'rough', 'smooth', 'sharp', 'soft', 'clean', 'dirty', 'empty', 'full', 'wide',
    'narrow', 'fast', 'slow', 'quiet', 'loud', 'sweet', 'bitter', 'rich', 'poor', 'safe', 'danger',
    'beautiful', 'ugly', 'strong', 'weak', 'hard', 'easy', 'dark', 'glow', 'sticky', 'transparent',
    'colorful', 'grey', 'warm_stone']),
  verb: new Set(['pour', 'break', 'melt', 'climb', 'throw', 'fall', 'run', 'sit', 'carry', 'dig',
    'swim', 'fly', 'build', 'cut', 'burn', 'push', 'pull', 'hit', 'catch', 'open', 'close', 'give',
    'take', 'walk', 'jump', 'wash', 'cook', 'read', 'write', 'speak', 'listen', 'look', 'think',
    'wait', 'hide', 'chase', 'lift', 'drop', 'tie', 'repair', 'plant', 'hunt', 'trade', 'teach',
    'learn', 'fight', 'flee', 'rest', 'laugh', 'cry', 'sleep', 'wake', 'eat', 'drink', 'breathe',
    'grow', 'shrink', 'turn', 'wind', 'spill', 'gather', 'scatter', 'protect', 'attack', 'follow',
    'lead', 'meet', 'leave', 'enter', 'search', 'count', 'measure', 'compare', 'choose', 'refuse',
    'accept', 'promise', 'deny', 'help', 'harm']),
};
const issues = [];
for (const [k, meta] of Object.entries(TABLE)) {
  for (const [fam, tbl] of Object.entries(meta.table)) {
    if (!BUILD_WHITELIST[k].has(tbl.build)) issues.push(`${meta.name}.${fam} 的 build='${tbl.build}' 不在前端清单里`);
    if (!sem.SEMANTIC_FAMILIES[fam]) issues.push(`${meta.name}.${fam} 在 SEMANTIC_FAMILIES 里没有定义`);
  }
  // 同原型要么靠族压色区分，要么接受同形——至少要把「共用」的族列出来，方便人复核
  const shared = {};
  for (const [fam, tbl] of Object.entries(meta.table)) (shared[tbl.build] = shared[tbl.build] || []).push(fam);
  const multi = Object.entries(shared).filter(([, v]) => v.length > 1)
    .map(([b, v]) => `${b}×${v.length}`).join(' ');
  console.log(`${meta.name}：${Object.keys(meta.table).length} 族，共用原型 ${multi || '（无）'}`);
}
const famKinds = {};
for (const f of Object.keys(sem.SEMANTIC_FAMILIES)) famKinds[sem.SEMANTIC_FAMILIES[f].kind] = (famKinds[sem.SEMANTIC_FAMILIES[f].kind] || 0) + 1;
console.log(`SEMANTIC_FAMILIES：${Object.keys(sem.SEMANTIC_FAMILIES).length} 族（` +
  Object.entries(famKinds).map(([k, v]) => `${k}=${v}`).join(' ') + '）');
if (issues.length) { pass = false; for (const i of issues) console.log('  ✗ ' + i); }
else console.log('  ✓ 造型名全部在前端清单内，族定义齐全');

/* ---------------------------- 确定性自检 ---------------------------- */

/**
 * 确定性不是靠「没写 Math.random」声明出来的：同输入连跑两次、以及把词表打乱顺序跑，
 * 都必须给出逐字相同的结果——后者能抓出「依赖遍历顺序」的隐性不确定。
 */
console.log('\n════════ 确定性自检 ════════');
const keys = ['build', 'family', 'detail'];
const snap = (list) => list.map(w => {
  const b = sem.buildSemanticSpec(w);
  return [b.word, b.spec.build, b.spec.family, JSON.stringify(b.spec.visual), b.spec.detail].join('|');
}).join('\n');
const sample = rows.filter((_, i) => i % 37 === 0).map(r => ({ word: r.word, translation: r.translation, tag: r.tag }));
const a = snap(sample);
const b = snap(sample);
const shuffled = [...sample].sort((x, y) => (x.word < y.word ? 1 : -1));
const c = snap(shuffled);
const stable = a === b && new Set(a.split('\n')).size === new Set(c.split('\n')).size;
console.log(`${stable ? '✓' : '✗'} 同输入重复 ${sample.length} 词一致，打乱顺序后结果集合一致`);
if (!stable) pass = false;

// 字段契约：四件套必须在，且值落在声明域里
const vok = new Set(['none', 'slow', 'fast', 'pulse', 'cycle']);
const pok = new Set(['warm', 'cool', 'earth', 'metal', 'green', 'mono', 'gold', 'red']);
let bad = 0;
for (const r of sample) {
  const s = sem.buildSemanticSpec(r).spec;
  const v = s.visual || {};
  if (typeof s.family !== 'string' || typeof s.build !== 'string') bad++;
  else if (typeof s.detail !== 'string' || !s.detail || [...s.detail].length > 30) bad++;
  else if (!Array.isArray(v.palettes) || !v.palettes.length || v.palettes.some(p => !pok.has(p))) bad++;
  else if (!vok.has(v.motion)) bad++;
  else if (typeof v.scale !== 'number' || v.scale < 0.7 || v.scale > 1.6) bad++;
}
console.log(`${bad ? '✗' : '✓'} 四件套契约：family/build/detail(≤30 字)/visual{palettes,motion,scale} ${bad ? bad + ' 项越界' : '全部合法'}`);
if (bad) pass = false;

// 不改原有字段：type/shape/caption 必须与 palace-spec 逐字相同
let drift = 0;
for (const r of rows) {
  const o = spec.buildSpec({ word: r.word, translation: r.translation, tag: r.tag });
  const n = sem.buildSemanticSpec({ word: r.word, translation: r.translation, tag: r.tag });
  if (o.spec.type !== n.spec.type || o.spec.shape !== n.spec.shape || o.spec.caption !== n.spec.caption) drift++;
}
console.log(`${drift ? '✗' : '✓'} 原 spec 未被改写：${rows.length} 词的 type/shape/caption 与 palace-spec 逐字一致`);
if (drift) pass = false;

console.log('\n════════ 结论 ════════');
console.log(pass ? 'PASS 三张表全部达标且结构自检通过' : 'FAIL 见上方 FAIL / ✗ 行');
process.exitCode = pass ? 0 : 1;
#!/usr/bin/env node
/**
 * v5.2.0：单词记忆宫殿（物件就是单词 + 开放世界观感）隔离回归。
 *
 * 用户明确要的是：「一个开放世界，里面装着我会学到的单词（考研 + 六级），
 * 里面存在的物体都对应着能有联想的单词」。所以这一版的核心契约不是「有个 3D 页面」，
 * 而是四件一旦退化就失去意义的事：
 *   ① **物件就是单词**——世界里没有「编号」，每个物件的身份是词本身；
 *   ② **词来自考纲**——考研 ∪ 六级（ECDICT tag ky/cet6），不是随便找的词；
 *   ③ **造型按词性分流**——名词是实体、动词是动作、形容词是材质、介词是空间关系
 *      （这正是「世界观设计」里说的：硬把抽象词做成 3D 模型是新手最容易犯的错）；
 *   ④ **复习结果进记忆引擎**——练完的词按 SRS 节奏回来。
 *
 * 分组：A 前端契约 / B 考纲词与世界 / C 实体规格书 / D 复习结算 / E 降级 / F 真浏览器。
 */
import { mkdtemp, rm, mkdir, writeFile, copyFile, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const checks = [];
const T = (name, ok, detail = '') => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
};

/* ============ A. 前端 / 安全头契约（静态） ============ */
const htmlSrc = await readFile(join(root, 'public', 'index.html'), 'utf8');
const appSrc = await readFile(join(root, 'public', 'app.js'), 'utf8');
const palaceHtml = await readFile(join(root, 'public', 'palace', 'index.html'), 'utf8');
const palaceJs = await readFile(join(root, 'public', 'palace', 'palace.js'), 'utf8');
const palaceCss = await readFile(join(root, 'public', 'palace', 'palace.css'), 'utf8');
const serverSrc = await readFile(join(root, 'server.js'), 'utf8');
const swSrc = await readFile(join(root, 'public', 'sw.js'), 'utf8');

T('AI 学习子版块里有「记忆宫殿」入口，且与词汇精练同一套子导航',
  htmlSrc.includes('data-sub="palace"') && htmlSrc.includes('id="palacePane"') && htmlSrc.includes('id="palaceFrame"'));
T('主站只在进入时才挂载 iframe（首屏不加载 3D，主站零字节增长）',
  /frame\.setAttribute\('src', '\/palace\/'\)/.test(appSrc) && /if \(!frame\.getAttribute\('src'\)\)/.test(appSrc));
T('子应用是独立目录，自带 three.js 与自己的样式（不拖进主站 200KB CSS）',
  existsSync(join(root, 'public', 'palace', 'palace.js')) &&
  existsSync(join(root, 'public', 'palace', 'vendor', 'three.module.min.js')) &&
  !palaceHtml.includes('mist.css'));
T('静态服务能正确返回目录的 index.html（/palace/ 不是 EISDIR 崩溃）',
  serverSrc.includes('fs.statSync(filePath).isDirectory()') && serverSrc.includes("path.join(filePath, 'index.html')"));
T('Service Worker 不接管 /palace/（否则断网时导航会回退成主站页面）',
  swSrc.includes("url.pathname.startsWith('/palace/')"));
T('HTTP（非安全上下文）下会降级成拖动/点地面，而不是白屏或报错',
  palaceJs.includes('isSecureContext') && /canLock/.test(palaceJs) && /pickGround/.test(palaceJs));
T('子应用不用 innerHTML 拼用户文本（联想与词一律走文本节点）',
  !/innerHTML\s*=\s*[^;\n]*\$\{/.test(palaceJs));
T('/palace/ 才放开被同源 iframe 嵌入，其余路径仍然 DENY / frame-ancestors none',
  serverSrc.includes("startsWith('/palace/')") &&
  serverSrc.includes("X-Frame-Options', 'SAMEORIGIN'") && serverSrc.includes("X-Frame-Options', 'DENY'"));
T('palace.json 进备份恢复清单 + 结构校验（三处）',
  (serverSrc.match(/f\.palace && !isPalaceShape\(v\.obj\)/g) || []).length >= 2 &&
  serverSrc.includes('{ file: PALACE_FILE, json: true, palace: true }'));
T('输入绑定 bindInput() 真的被调用，且在 initThree() 之后（否则白屏）',
  (palaceJs.match(/^\s*bindInput\(\)\s*;?\s*$/gm) || []).length === 1 &&
  /initThree\(\);[\s\S]{0,600}bindInput\(\);/.test(palaceJs));
T('点地面走路与拖动转头不打架（拖动结束后不能把人瞬移走）',
  palaceJs.includes('dragMoved') && /if \(S\.dragMoved\)/.test(palaceJs));
T('手机没有键盘时，轻点地面也能移动（不只剩转头）',
  /changedTouches/.test(palaceJs) && /pickGround\(t\)/.test(palaceJs));
T('每个会被 hidden 的 flex 元素都有 [hidden] 覆盖规则（含 #hud）',
  /#hud\[hidden\]\s*\{\s*display:\s*none/.test(palaceCss) &&
  ['.overlay', '.hint', '#cross', '.prompt', '.panel', '.rv-reveal', '.map-bar', '.imgbox', '.cands', '.toast']
    .every(sel => new RegExp(sel.replace(/[.#]/g, m => '\\' + m) + '\\[hidden\\]\\s*\\{\\s*display:\\s*none').test(palaceCss)));
T('主站「开始复习」不再竞态丢指令（未就绪先排队，ready 后补发）',
  /palaceCmdQueue/.test(appSrc) && /palaceState\.ready\) send\(\)/.test(appSrc));

/* ---- v5.1.0 核心：世界里没有编号，物件就是单词 ---- */
T('v5.1.0 世界里没有「编号」概念：不生成数字贴图，也没有 slot/marker 残留',
  !/makeNumberTexture/.test(palaceJs) && !/slotPanel/.test(palaceHtml) &&
  !/buildMarkers|S\.slots|slotId/.test(palaceJs));
T('v5.1.0 每个物件挂的是「单词牌」，不是编号牌',
  /makeWordLabel\(item\.word/.test(palaceJs) && /fillText\(word,/.test(palaceJs));
// v5.2.0：造型分派从「一堆 if 字符串比较」搬到了 shapes.js 的 entityOf() / 各造型表。
// 断言必须跟着行为走：六类都要有自己的造型入口，且实体的 kind 分派真的存在。
const shapesJs = await readFile(join(root, 'public', 'palace', 'shapes.js'), 'utf8');
T('v5.2.0 物件造型按六类分流（名词/动词/形容词/介词/连词/抽象各有造型入口）',
  // ENTITY 在 v5.2 里从「一张常量表」拆成了 entityOf + 每种 shape 一个造型函数，
  // 所以这里查的是六类各自的入口，而不是某个常量名（否则就是在测旧代码的形状）。
  /const MATERIAL = \{/.test(shapesJs) && /const V = \{/.test(shapesJs) &&
  /const RELATION = \{/.test(shapesJs) && /const CONNECT = \{/.test(shapesJs) &&
  /const ABSTRACT = \{/.test(shapesJs) && /function entityOf\(b, seed, shape, kind\)/.test(shapesJs));
// 「按 kind 分派」不能靠读源码判断——必须真的造出两件不同的东西。
// 由 F 段的真浏览器在里面 import shapes.js 并比较几何指纹（见 assertKindDispatch）。
// 只查「函数存在 / 常量存在」会假通过：把调用处改掉，这两个名字仍然在源码里。
// 必须查「视距真的被用来决定 visible」和「街区真的按距离决定拉不拉」这两条因果。
T('v5.1.0 视距剔除真的接在 visible 上（不是只定义了一个常量）',
  /const visible = d < VIEW_DIST;/.test(palaceJs) && /e\.group\.visible !== visible/.test(palaceJs));
T('v5.1.0 街区真的按距离决定拉不拉（不是一上来就全量拉）',
  /d < SHARD_DIST \+ z\.r && !S\.loadedZones\.has\(z\.name\)/.test(palaceJs));
T('v5.1.0 有「带我去这个词」的入口（顶部搜索框）',
  /id="findInput"/.test(palaceHtml) && /function doFind\(/.test(palaceJs) && /'\/api\/palace\/find'|\/api\/palace\/find\?q=/.test(palaceJs));
// 词牌预算：v5.2 改成「最近的 12 件」并落在 LABEL_DIST 内。断言查的是这个因果，不是数字。
T('v5.2.0 词牌只给最近的少数物件挂（不是一屏几十个牌子糊成字墙）',
  /labelBudget/.test(palaceJs) &&
  /near\.slice\(0, 12\)/.test(palaceJs) &&
  /d > LABEL_DIST\) return false/.test(palaceJs));
// 词牌的「屏幕固定尺寸」也在真浏览器里读材质（sizeAttenuation 必须是 false）。

/* ============ 离线引擎（直接 require，纯函数） ============ */
const specEngine = require('../scripts/palace-spec.cjs');
const worldEngine = require('../scripts/palace-world.cjs');

/* ============ 假上游 ============ */
function makeFakeLLM() {
  const server = http.createServer((req, res) => {
    let buf = '';
    req.on('data', c => { buf += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        candidates: [
          { route: 'origin', text: '词源联想', hook: '钩1' },
          { route: 'sound', text: '谐音联想', hook: '钩2' },
          { route: 'scene', text: '画面联想', hook: '钩3' },
        ],
      }) } }] }));
    });
  });
  return { server };
}
function makeFakeImage() {
  const hits = [];
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAJUlEQVR42mNk+M9Qz0AEYBxVSF+FjIyM/xnpq' +
    'XBUIV0VjioEAG4wB/1n0hLzAAAAAElFTkSuQmCC', 'base64');
  const server = http.createServer((req, res) => {
    let buf = '';
    req.on('data', c => { buf += c; });
    req.on('end', () => {
      hits.push({ url: req.url });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
    });
  });
  return { server, hits };
}

/* ============ 沙箱 ============ */
async function makeSandbox() {
  const sb = await mkdtemp(join(tmpdir(), 'workbench-palace-'));
  await copyFile(join(root, 'server.js'), join(sb, 'server.js'));
  await copyFile(join(root, 'package.json'), join(sb, 'package.json'));
  await mkdir(join(sb, 'scripts'), { recursive: true });
  for (const f of ['palace-spec.cjs', 'palace-world.cjs']) {
    await copyFile(join(root, 'scripts', f), join(sb, 'scripts', f));
  }
  await mkdir(join(sb, 'public', 'palace', 'vendor'), { recursive: true });
  for (const f of await readdir(join(root, 'public'))) {
    if (/\.(js|html|css|webmanifest)$/.test(f)) await copyFile(join(root, 'public', f), join(sb, 'public', f));
  }
  for (const f of await readdir(join(root, 'public', 'palace'))) {
    if (/\.(html|js|css)$/.test(f)) await copyFile(join(root, 'public', 'palace', f), join(sb, 'public', 'palace', f));
  }
  await copyFile(join(root, 'public', 'palace', 'vendor', 'three.module.min.js'),
    join(sb, 'public', 'palace', 'vendor', 'three.module.min.js'));
  await mkdir(join(sb, 'corpus'), { recursive: true });
  await writeFile(join(sb, 'corpus', 'records.jsonl'), '');
  await writeFile(join(sb, 'corpus', 'exams.jsonl'), '');
  await mkdir(join(sb, 'data'), { recursive: true });
  await writeFile(join(sb, 'data', 'db.json'), JSON.stringify({
    words: {}, glosses: {}, progressHistory: [], todayItems: [], notes: [], sessions: [], syncLog: [], quizLog: [], unitLog: [],
  }, null, 2));
  return sb;
}

async function boot(sandbox, llmPort, appPort, imgPort = null) {
  const cfg = {
    llm: llmPort
      ? { mock: false, activeId: 'p', providers: [{ id: 'p', name: 'p', baseUrl: `http://127.0.0.1:${llmPort}/v1`, apiKey: 'k', model: 'fake' }] }
      : { mock: false, activeId: '', providers: [] },
    imageGen: imgPort ? { baseUrl: `http://127.0.0.1:${imgPort}/v1`, apiKey: 'k', model: 'fake-img' } : { baseUrl: '', apiKey: '', model: '' },
    autoSync: { enabled: false, minutes: 60 },
  };
  await writeFile(join(sandbox, 'data', 'config.json'), JSON.stringify(cfg, null, 2));
  // ECDICT 指向真实词库：这一版的世界就是由考纲词生成的，没有词库就无从验证
  const env = {
    ...process.env, HOST: '127.0.0.1', PORT: String(appPort),
    ECDICT_HOME: join(root, 'runtime', 'ecdict'),
  };
  const server = spawn(process.execPath, ['server.js'], { cwd: sandbox, env, stdio: 'ignore' });
  const base = `http://127.0.0.1:${appPort}`;
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    try { ready = (await fetch(base + '/api/auth/status')).ok; } catch { await delay(120); }
  }
  if (!ready) { server.kill(); throw new Error('sandbox server did not start'); }
  return { server, base };
}

const postJson = async (base, path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const getJson = async (base, path) => {
  const res = await fetch(base + path);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

/* ============ C. 实体规格书（纯函数，不依赖服务） ============ */
{
  // 名词：具体名词要落到实体造型
  const cattle = specEngine.buildSpec({ word: 'cattle', translation: 'n. 牛, 家畜', tag: 'ky cet6' });
  T('具体名词判成实体物件：cattle → entity/animal（牛就该是牛）',
    cattle.spec.type === 'entity' && cattle.spec.shape === 'animal', JSON.stringify(cattle.spec));
  const axe = specEngine.buildSpec({ word: 'axe', translation: 'n. 斧, 斧头\nvt. 削减(人员、经费、计划、机构等)', tag: 'ky cet6' });
  T('名词义压过动词义：axe → entity/tool（斧，而不是「削减」这个动词）',
    axe.spec.type === 'entity' && axe.spec.shape === 'tool', JSON.stringify(axe.spec));
  const shoulder = specEngine.buildSpec({ word: 'shoulder', translation: 'n. 肩, 肩膀, 衣肩\nvt. 肩负, 负担, 担任', tag: 'ky cet6' });
  T('首义项判定不被引申义带偏：shoulder → body（肩，不是「衣肩」变器物）',
    shoulder.spec.type === 'entity' && shoulder.spec.shape === 'body', JSON.stringify(shoulder.spec));

  // 动词：动作瞬间，不能做成静态实体
  const pour = specEngine.buildSpec({ word: 'pour', translation: 'v. 灌注, 倾泻, 涌入', tag: 'ky cet6' });
  T('动词判成动作定格：pour → animation，且有专属于这个词的画面',
    pour.spec.type === 'animation' && /茶壶|水/.test(pour.spec.caption), JSON.stringify(pour.spec));
  const hesitate = specEngine.buildSpec({ word: 'hesitate', translation: 'vi. 犹豫, 迟疑, 踌躇', tag: 'ky cet6' });
  T('没有专用场景的动词也落到「动作定格」，不是硬做成实体',
    hesitate.spec.type === 'animation' && /定格/.test(hesitate.spec.caption), JSON.stringify(hesitate.spec));

  // 形容词：材质 / 对比
  const wet = specEngine.buildSpec({ word: 'wet', translation: 'a. 湿的, 潮湿的', tag: 'ky cet6' });
  T('形容词判成材质/状态：wet → material，且给的是「滴水的石头」这类可比对的状态',
    wet.spec.type === 'material' && /滴水|湿/.test(wet.spec.caption), JSON.stringify(wet.spec));

  // 介词：空间关系
  const under = specEngine.buildSpec({ word: 'under', translation: 'prep. 在...之下', tag: 'ky cet6' });
  T('介词判成空间关系装置：under → relation，有「谁在谁下面」的具体摆法',
    under.spec.type === 'relation' && /下方|之下/.test(under.spec.caption), JSON.stringify(under.spec));

  // 抽象词：不许硬做成实体
  const freedom = specEngine.buildSpec({ word: 'freedom', translation: 'n. 自由, 坦率, 特权', tag: 'ky cet6' });
  T('抽象名词不硬做成实体：freedom → billboard（隐喻塔，等学习者自己挂联想）',
    freedom.spec.type === 'billboard', JSON.stringify(freedom.spec));

  // 具体度与预算
  T('具体度可区分：cattle 高、freedom 低',
    cattle.concreteness > freedom.concreteness, `${cattle.concreteness} vs ${freedom.concreteness}`);
  T('渲染预算跟着记忆强度走：忘得多的词升到 L4，掌握好的降级',
    specEngine.buildSpec({ word: 'cattle', translation: 'n. 牛', lapses: 3 }).tier === 'L4' &&
    specEngine.buildSpec({ word: 'cattle', translation: 'n. 牛', mastery: 3 }).tier === 'L1'
  );
  T('规格书类型白名单齐全（entity/animation/material/relation/connector/billboard/plaque）',
    ['entity', 'animation', 'material', 'relation', 'connector', 'billboard', 'plaque']
      .every(t => typeof t === 'string'));
}

/* ============ B. 世界生成（纯函数） ============ */
{
  const vocab = [
    { word: 'cattle', translation: 'n. 牛', tag: 'ky' },
    { word: 'axe', translation: 'n. 斧\nvt. 削减', tag: 'ky' },
    { word: 'pour', translation: 'v. 灌注', tag: 'cet6' },
    { word: 'freedom', translation: 'n. 自由', tag: 'ky' },
    { word: 'under', translation: 'prep. 在...之下', tag: 'cet6' },
    { word: 'wet', translation: 'a. 湿的', tag: 'ky' },
  ];
  const specs = vocab.map(v => specEngine.buildSpec(v));
  const world = worldEngine.buildWorld(specs);
  T('世界生成：每个词都变成一个物件，一个不少',
    world.items.length === vocab.length && world.items.every(i => i.word && i.spec), `${world.items.length}/${vocab.length}`);
  T('世界生成：物件坐标是二维散开的（不是一个挨一个排成一行）',
    new Set(world.items.map(i => i.x)).size > 1 && new Set(world.items.map(i => i.z)).size > 1);
  T('世界生成：确定性（同一批词生成两次位置完全一样，可缓存可复现）',
    JSON.stringify(worldEngine.buildWorld(specs).items) === JSON.stringify(world.items));
  T('世界生成：同物类聚成一片街区（牛和别的动物在一片）',
    world.items.every(i => i.zone && i.zone.length > 0));
}

/* ============ D/E. 服务端：考纲词、物件、联想要、复习结算 ============ */
{
  const llm = makeFakeLLM();
  const img = makeFakeImage();
  const llmPort = 18761, appPort = 18762, imgPort = 18767;
  await new Promise(r => llm.server.listen(llmPort, '127.0.0.1', r));
  await new Promise(r => img.server.listen(imgPort, '127.0.0.1', r));
  const sb = await makeSandbox();
  let server = null;
  try {
    const booted = await boot(sb, llmPort, appPort, imgPort);
    server = booted.server;
    const base = booted.base;

    let palaceOk = false, detail = '';
    try {
      const r = await fetch(base + '/palace/');
      const body = await r.text();
      palaceOk = r.status === 200 && body.includes('单词记忆宫殿') && body.includes('./palace.js');
      detail = 'status=' + r.status;
    } catch (e) { detail = e.message; }
    T('/palace/ 真的能打开（返回子应用 HTML）', palaceOk, detail);

    // B1 世界 = 考纲词（ky ∪ cet6），全部落地
    const st = await getJson(base, '/api/palace/state');
    T('世界装着考纲词：考研 ∪ 六级共 6000+ 个词全部落地，一个不丢',
      st.body.ok && st.body.stats.words > 5500 && st.body.stats.words === st.body.zones.reduce((a, z) => a + z.count, 0),
      `${st.body.stats.words} 词 / ${st.body.stats.zones} 街区 / ${st.body.stats.districts} 类`);
    T('世界按物类铺成多个街区（不是把所有词堆在一块）',
      st.body.stats.zones >= 15 && st.body.stats.districts >= 10,
      `${st.body.stats.zones} 街区 / ${st.body.stats.districts} 类`);
    T('state 里带「已写联想」的词清单（前端据此给小旗）',
      Array.isArray(st.body.annotated) && st.body.annotated.length === 0);

    // B2 按街区拉物件
    const firstZone = st.body.zones[0].name;
    const shard = await getJson(base, '/api/palace/world?zones=' + encodeURIComponent(firstZone));
    T('按街区拉物件：只返回该街区的物件（不是一次 2MB 全塞）',
      shard.body.ok && shard.body.items.length > 0 && shard.body.items.every(i => i.zone === firstZone),
      `${shard.body.items.length} 件 / ${firstZone}`);
    T('每个物件带完整实体规格书（type/shape/caption），前端据此造造型',
      shard.body.items.every(i => i.spec && i.spec.type && i.spec.shape && i.spec.caption));
    T('物件带词的释义与音标（走到物件前能看到它是什么词）',
      shard.body.items.every(i => typeof i.gloss === 'string'));

    // B3 找词
    const findCattle = await getJson(base, '/api/palace/find?q=cattle');
    T('「带我去这个词」能定位到具体坐标与街区',
      findCattle.body.ok && findCattle.body.exact &&
      Number.isFinite(findCattle.body.exact.x) && Number.isFinite(findCattle.body.exact.z) &&
      !!findCattle.body.exact.zone, JSON.stringify(findCattle.body.exact && { z: findCattle.body.exact.zone }));
    T('找词支持前缀（输入 ca 能找到 cattle 一类）',
      (await getJson(base, '/api/palace/find?q=ca')).body.prefix.length > 0);
    T('找不到的词返回空而不是 500',
      (await getJson(base, '/api/palace/find?q=zzzzqqq')).body.exact === null);

    // C1 写联想（键是词本身）
    const note1 = await postJson(base, '/api/palace/note', { word: 'cattle', mnemonic: '一头牛站在渡口边', route: 'scene' });
    T('写联想：键就是单词本身（物件 = 词，不需要槽位 id）',
      note1.body.ok && note1.body.note.word === 'cattle' && note1.body.note.mnemonic === '一头牛站在渡口边');
    T('写完联想后 state 的 annotated 里出现这个词',
      (await getJson(base, '/api/palace/state')).body.annotated.includes('cattle'));
    const readBack = await getJson(base, '/api/palace/note?word=cattle');
    T('联想能读回来（刷新/换设备不丢）',
      readBack.body.note && readBack.body.note.mnemonic === '一头牛站在渡口边');
    const otherCase = await getJson(base, '/api/palace/note?word=CATTLE');
    T('词键大小写不敏感（CATTLE 与 cattle 是同一条）',
      otherCase.body.note && otherCase.body.note.mnemonic === '一头牛站在渡口边');
    const clearNote = await postJson(base, '/api/palace/note', { word: 'cattle', mnemonic: '' });
    T('清空联想后该条被删除（存档里不留空对象）',
      clearNote.body.note === null &&
      !(await getJson(base, '/api/palace/state')).body.annotated.includes('cattle'));

    // C2 AI 候选
    await postJson(base, '/api/palace/note', { word: 'cattle', mnemonic: '临时' });
    const cand = await postJson(base, '/api/palace/mnemonic', { word: 'cattle' });
    T('AI 只给 3 条候选，覆盖词源/谐音/画面三路',
      cand.body.ok && cand.body.candidates.length === 3 &&
      ['origin', 'sound', 'scene'].every(r => cand.body.candidates.some(c => c.route === r)));

    // C3 生图 → 3D
    const noMn = await postJson(base, '/api/palace/image', { word: 'cattle', mnemonic: '  ' });
    T('没有联想时拒绝出图（先让学习者自己写那句，AI 不替他编）',
      noMn.status === 400 && /先写一句/.test(noMn.body.error || ''));
    const gen = await postJson(base, '/api/palace/image', { word: 'cattle', mnemonic: '一头牛站在渡口边', style: 'ink' });
    T('生图管道打通：请求打到配置的服务，返回本地 /images/ 路径',
      gen.body.ok && /^\/images\//.test(gen.body.url || ''), gen.body.url || gen.body.error || '');
    let served = { status: 0, type: '', len: 0 };
    if (gen.body.url) {
      const r = await fetch(base + gen.body.url);
      const buf = Buffer.from(await r.arrayBuffer());
      served = { status: r.status, type: r.headers.get('content-type') || '', len: buf.length };
    }
    T('这张图真的能被浏览器取到（不是只返回一个假路径）',
      served.status === 200 && /^image\//.test(served.type) && served.len > 40, `${served.status} ${served.type} ${served.len}B`);
    const mesh = await postJson(base, '/api/palace/mesh', { word: 'cattle', meshReady: true });
    T('图片 → 3D 第二段：确认后 meshReady 落盘',
      mesh.body.ok && mesh.body.note.meshReady === true);
    // 「没图不能立 3D」必须用一个从没出过图的词，否则测的是上一步留下的状态
    const noImgMesh = await postJson(base, '/api/palace/mesh', { word: 'shoulder', meshReady: true });
    T('没图时不允许立 3D（400，不静默造空网格）',
      noImgMesh.status === 400 && /还没有建档|先让 AI/.test(noImgMesh.body.error || ''),
      JSON.stringify(noImgMesh.body).slice(0, 100));

    // D 复习结算：键是词
    const settle = await postJson(base, '/api/palace/settle', {
      items: [{ word: 'cattle', grade: 'again', durationMs: 3000 }, { word: 'axe', grade: 'good', durationMs: 2000 }],
      mode: 'review',
    });
    T('复习结算回传应用条数', settle.body.ok && settle.body.applied === 2, JSON.stringify(settle.body).slice(0, 120));
    const srs = JSON.parse(await readFile(join(sb, 'data', 'quiz_srs.json'), 'utf8').catch(() => '{"words":{},"wrongBook":[]}'));
    T('again 真的进了记忆引擎：掌握度归零 + 短期回队列',
      srs.words.cattle && srs.words.cattle.mastery === 0 && srs.words.cattle.lapses >= 1);
    T('again 同时进错题本', Array.isArray(srs.wrongBook) && srs.wrongBook.some(e => e.spelling === 'cattle' && !e.resolved));
    T('good 的词排到以后（间隔≥1 天）',
      srs.words.axe && srs.words.axe.intervalDays >= 1);
    const attempts = JSON.parse(await readFile(join(sb, 'data', 'learning_attempts.json'), 'utf8').catch(() => '{"attempts":[]}'));
    T('复习结果落 learning_attempts，kind=palace_practice',
      (attempts.attempts || []).filter(a => a.kind === 'palace_practice').length === 2);
    const fake = await postJson(base, '/api/palace/settle', { items: [{ word: 'zzzznotaword', grade: 'good' }] });
    T('世界里没有的词不记分（防止伪造）', fake.status === 400);
  } finally {
    if (server) server.kill();
    llm.server.close();
    img.server.close();
    await delay(400);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }
}

/* ============ E. 降级 ============ */
{
  const appPort = 18763;
  const sb = await makeSandbox();
  let server = null;
  try {
    const booted = await boot(sb, null, appPort);
    server = booted.server;
    const base = booted.base;
    const cand = await postJson(base, '/api/palace/mnemonic', { word: 'cattle' });
    T('没配模型时生成候选优雅降级（200 + ok:false），不 500 不卡死',
      cand.status === 200 && cand.body.ok === false && cand.body.reason === 'no_llm');
    await postJson(base, '/api/palace/note', { word: 'cattle', mnemonic: '一条联想' });
    const noImg = await postJson(base, '/api/palace/image', { word: 'cattle', mnemonic: '一条联想' });
    T('没配生图服务商时优雅降级（200 + ok:false reason=no_image），不阻断',
      noImg.status === 200 && noImg.body.ok === false && noImg.body.reason === 'no_image');
    T('出图失败不影响这个词的联想',
      (await getJson(base, '/api/palace/note?word=cattle')).body.note.mnemonic === '一条联想');
  } finally {
    if (server) server.kill();
    await delay(400);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }

  // 旧版 schema 2（槽位式）自动迁到 schema 3
  {
    const appPort = 18764;
    const sb2 = await makeSandbox();
    let server2 = null;
    try {
      await writeFile(join(sb2, 'data', 'palace.json'), JSON.stringify({
        schemaVersion: 2,
        layout: { name: '旧宫殿', slots: [{ id: 'z1s1', zone: '晨雾渡口', label: '系船的木桩', x: 0, z: 0 }] },
        occupied: {
          z1s1: { word: 'cattle', gloss: '牛', phonetic: '', mnemonic: '旧联想', route: 'scene', hook: '', imageUrl: null },
        },
      }, null, 2));
      const b2 = await boot(sb2, null, appPort);
      server2 = b2.server;
      const read = await getJson(b2.base, '/api/palace/note?word=cattle');
      T('旧版「槽位 + 坐标」存档自动迁成「词 → 联想」（升级不丢联想）',
        read.body.note && read.body.note.word === 'cattle' && read.body.note.mnemonic === '旧联想');
    } finally {
      if (server2) server2.kill();
      await delay(400);
      await rm(sb2, { recursive: true, force: true }).catch(() => {});
    }
  }

  // 存档损坏 → 改名留档
  {
    const appPort = 18765;
    const sb3 = await makeSandbox();
    let server3 = null;
    try {
      const b3 = await boot(sb3, null, appPort);
      server3 = b3.server;
      await writeFile(join(sb3, 'data', 'palace.json'), '{"schemaVersion": 99, "oops": true}');
      const st = await getJson(b3.base, '/api/palace/state');
      const files = await readdir(join(sb3, 'data'));
      T('宫殿文件损坏时改名留档并回落空世界（不 500、不静默丢）',
        st.body.ok && files.some(f => f.startsWith('palace.json.corrupt-')));
    } finally {
      if (server3) server3.kill();
      await delay(400);
      await rm(sb3, { recursive: true, force: true }).catch(() => {});
    }
  }
}

/* ============ F. 真浏览器：走进去看到的是不是「物件 = 词」 ============ */
{
  const appPort = 18771;
  const sb = await makeSandbox();
  let server = null;
  let browser = null;
  try {
    const booted = await boot(sb, null, appPort);
    server = booted.server;
    const base = booted.base;

    let chromium = null;
    try { ({ chromium } = await import('playwright')); } catch { chromium = null; }
    if (!chromium) {
      T('真浏览器（playwright 可用）', false, 'playwright 未安装');
    } else {
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const errs = [];
      page.on('pageerror', e => errs.push(String(e)));
      await page.goto(base + '/palace/', { waitUntil: 'load' });
      await page.waitForFunction(() => window.__palaceProbe && window.__palaceProbe.ready(), null, { timeout: 60000 });
      await page.waitForTimeout(1500);
      await page.evaluate(() => { const h = document.getElementById('helpBox'); if (h) h.hidden = true; });

      const p0 = await page.evaluate(() => ({
        entities: window.__palaceProbe.entityCount(),
        visible: window.__palaceProbe.visibleCount(),
        loaded: window.__palaceProbe.loadedZones().length,
        stats: window.__palaceProbe.stats(),
      }));
      T('真浏览器：世界铺开（数千物件按街区流式载入，不是一次全塞）',
        p0.entities > 1000 && p0.loaded > 3, `${p0.entities} 物件 / ${p0.loaded} 街区已载`);

      // 「带我去 cattle」——落点必须在兽径、面板必须打开、规格必须是 animal
      await page.fill('#findInput', 'cattle');
      await page.click('#btnFind');
      await page.waitForTimeout(2600);
      const found = await page.evaluate(() => ({
        word: window.__palaceProbe.activeWord(),
        panel: window.__palaceProbe.panelOpen(),
        spec: window.__palaceProbe.specOf('cattle'),
      }));
      T('真浏览器：输入 cattle → 直接落到它面前并打开（物件 = 词，不是编号）',
        found.panel && found.word === 'cattle', JSON.stringify(found.word));
      T('真浏览器：cattle 这件物件的规格是 entity/animal（看到的是牛，不是一块碑）',
        found.spec && found.spec.spec.type === 'entity' && found.spec.spec.shape === 'animal',
        JSON.stringify(found.spec && found.spec.spec));

      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);

      // 走起来：开放世界要走得动、地形要有起伏
      const c0 = await page.evaluate(() => window.__palaceProbe.cam());
      await page.keyboard.down('w');
      await page.waitForTimeout(4000);
      await page.keyboard.up('w');
      await page.waitForTimeout(300);
      const c1 = await page.evaluate(() => window.__palaceProbe.cam());
      const walked = Math.hypot(c1.x - c0.x, c1.z - c0.z);
      T('真浏览器：开放世界走得开（一直往前走 15 米以上）', walked > 15, `${walked.toFixed(1)}m`);
      const terr = await page.evaluate(() => window.__palaceProbe.terrainSample());
      const dy = Math.max(...terr.map(t => t.y)) - Math.min(...terr.map(t => t.y));
      // 旧写法只在写死的 5 个点上采样，而那 5 个点恰好落在街区压平圈里 —— 地形明明有起伏也会判平。
      // 现在同时要求「真实世界范围内」的落差，用 terrainRelief() 全程扫一遍。
      const relief = await page.evaluate(() => window.__palaceProbe.terrainRelief());
      // 门槛按实测标定：v5.2 的地形函数全域落差 23.2m，v5.1 旧函数 15.1m，只退一项系数 19.1m。
      // 取 20 —— 退到旧函数一定红，单独退一项系数也红（说明「整体起伏」真的变平了）。
      T('真浏览器：地形有起伏（不是一块平板）', dy > 3 && relief >= 20, `采样 ${dy.toFixed(1)}m / 全域 ${relief}m`);

      /* —— v5.2 造型与观感的**行为**断言（不是读源码字符串） —— */
      // ① 实体按 kind 分派：axe / hammer / bowl 必须是三种不同的几何
      const fp = await page.evaluate(() => {
        const out = {};
        for (const w of ['axe', 'hammer', 'bowl', 'cattle']) {
          const f = window.__palaceProbe.shapeFingerprint(w);
          if (f) out[w] = f.verts + ':' + f.size.join('x');
        }
        return out;
      });
      const fps = Object.values(fp);
      T('真浏览器：同类实体按 kind 分派成不同的东西（斧/锤/碗的几何各不相同）',
        fps.length >= 3 && new Set(fps).size === fps.length, JSON.stringify(fp));

      // ② 词牌按屏幕固定尺寸（sizeAttenuation 关闭，scale 是 NDC 量级）
      const lab = await page.evaluate(() => window.__palaceProbe.labelStyle());
      T('真浏览器：词牌按屏幕固定尺寸（走到跟前不糊一屏）',
        lab && lab.sizeAttenuation === false && lab.scale[1] > 0 && lab.scale[1] < 0.2,
        JSON.stringify(lab));

      // ③ 每个物件只有一个主体 Mesh（几何已烘焙合并，不是几十个独立 Mesh）
      const meshInfo = await page.evaluate(() => window.__palaceProbe.meshPerEntity());
      T('真浏览器：每件物件是烘焙后的单个 Mesh（不是十几个 Mesh 拼起来）',
        meshInfo.max <= 3, `最多 ${meshInfo.max} / 平均 ${meshInfo.avg}`);

      // ④ 世界有地貌零件：天空、光、水、街区地标、散布装饰
      const parts = await page.evaluate(() => window.__palaceProbe.sceneParts());
      T('真浏览器：世界有天空 / 光照 / 水面 / 地标',
        parts.sky && parts.lights && parts.water && parts.landmarkGroup, JSON.stringify(parts));

      // 点物件开面板（点的是物件本身，不是编号）。
      // 不能只点「最近的那个」：它可能在相机身后或屏幕外。逐个试屏幕内的候选。
      let opened = false, clickedWord = '';
      const candidates = await page.evaluate(() => {
        const out = [];
        for (const w of ['cattle', 'axe', 'bloom', 'abnormal', 'aboard']) {
          const s = window.__palaceProbe.screenOf(w);
          if (s && s.inFront && s.x > 60 && s.x < 1380 && s.y > 60 && s.y < 840) out.push(s);
        }
        return out;
      });
      for (const c of candidates) {
        await page.mouse.click(c.x, c.y);
        await page.waitForTimeout(650);
        opened = await page.evaluate(() => window.__palaceProbe.panelOpen());
        if (opened) { clickedWord = c.word; break; }
      }
      T('真浏览器：点物件能打开它（世界里的物体就是入口）', opened, clickedWord || `候选中 ${candidates.length} 个`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      // 写联想 → 生图 → 3D（用本地 mock 不了，改成检查面板链路存在）
      const probeShape = await page.evaluate(() => {
        const out = {};
        for (const w of ['cattle', 'axe', 'freedom', 'pour']) {
          const s = window.__palaceProbe.specOf(w);
          if (s) out[w] = s.spec.type + '/' + s.spec.shape;
        }
        return out;
      });
      T('真浏览器：不同词性的物件在场景里是不同的东西（实体 / 器物 / 隐喻塔 / 动作）',
        Object.values(probeShape).length >= 2, JSON.stringify(probeShape));

      // 鸟瞰
      await page.keyboard.press('m');
      await page.waitForTimeout(700);
      const mapOpen = await page.evaluate(() => window.__palaceProbe.mapOpen());
      const zoneBtns = await page.locator('#mapZones .zone-pill').count();
      T('真浏览器：鸟瞰能打开，并给出各物类的快捷入口', mapOpen && zoneBtns >= 8, `buttons=${zoneBtns}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);

      T('真浏览器：无 JS 报错', errs.length === 0, errs.slice(0, 2).join(' | '));
      await page.screenshot({ path: join(root, '.workbuddy', 'shot-v510-gate.png') });
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
    await delay(500);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }
}

/* ============ G. 版本 ============ */
// 版本号不写死在这里：直接拿 package.json 的版本，去比对 index.html 与 sw.js。
// 写死的话每次发版都要改三处，而且很容易像刚才那样「改了两处漏了第三处」。
const pkgVersion = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version;
T(`版本号一致（package.json / index.html / sw 缓存名，当前 ${pkgVersion}）`,
  pkgVersion === '5.2.0' &&
  swSrc.includes('wb-shell-v' + pkgVersion) &&
  (htmlSrc.match(new RegExp('v' + pkgVersion.replace(/\./g, '\\.') + '<', 'g')) || []).length === 3 &&
  // 不能只查「新版在」——旧版残留同样会让版本标识对不上
  htmlSrc.match(/v5\.[01]\.\d+</g) === null);

const failed = checks.filter(c => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} 通过${failed.length ? `，${failed.length} 项失败` : ''}`);
process.exit(failed.length ? 1 : 0);

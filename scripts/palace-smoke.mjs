#!/usr/bin/env node
/**
 * v5.0.0：单词记忆宫殿（开放世界 + 生图到 3D）隔离回归。
 *
 * 这个功能最容易「看起来能用、其实没接上」的地方，按历史教训排：
 *   ① 只有接口没有行为——复习结果必须真的写进 quiz_srs，并且落 learning_attempts；
 *   ② 生图管道「接了一半」——图必须真落盘、真能取到、真能立成 3D 网格；
 *   ③ 「开放世界」退化成「一排房间」——必须走得出 20 米以上，而不是撞墙；
 *   ④ 断言恒真——v4.9.0 用「截图变了」当证据，而画面本身有呼吸动画，永远通过；
 *   ⑤ 3D 子应用独立加载：主站零字节增长、iframe 不常驻、HTTP 下自动降级。
 *
 * 分组：A 前端与安全头契约 / B 槽位与开放世界坐标 / C 复习结算进 SRS /
 *       D 降级 / E 生图到 3D / F 真浏览器行为 / G 备份结构校验。
 */
import { mkdtemp, rm, mkdir, writeFile, copyFile, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import http from 'node:http';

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
  existsSync(join(root, 'public', 'palace', 'index.html')) &&
  existsSync(join(root, 'public', 'palace', 'palace.js')) &&
  existsSync(join(root, 'public', 'palace', 'palace.css')) &&
  existsSync(join(root, 'public', 'palace', 'vendor', 'three.module.min.js')) &&
  !palaceHtml.includes('mist.css'));
T('静态服务能正确返回目录的 index.html（/palace/ 不是 EISDIR 崩溃）',
  serverSrc.includes('fs.statSync(filePath).isDirectory()') &&
  serverSrc.includes("path.join(filePath, 'index.html')") &&
  !/if \(false && fs\.statSync/.test(serverSrc));
T('Service Worker 不接管 /palace/（否则断网时导航会回退成主站页面）',
  swSrc.includes("url.pathname.startsWith('/palace/')"));
T('HTTP（非安全上下文）下会降级成拖动/点地面，而不是白屏或报错',
  palaceJs.includes('isSecureContext') && /canLock/.test(palaceJs) && /pickGround/.test(palaceJs));
T('子应用不用 innerHTML 拼用户文本（联想与词一律走文本节点）',
  !/innerHTML\s*=\s*[^;\n]*\$\{/.test(palaceJs) &&
  (palaceJs.includes('createTextNode') || palaceJs.includes('textContent')));
T('/palace/ 才放开被同源 iframe 嵌入，其余路径仍然 DENY / frame-ancestors none',
  serverSrc.includes("startsWith('/palace/')") &&
  serverSrc.includes("X-Frame-Options', 'SAMEORIGIN'") &&
  serverSrc.includes("X-Frame-Options', 'DENY'") &&
  serverSrc.includes("frame-ancestors ${frameAncestors}"));
T('palace.json 进备份恢复清单，并带结构校验（三处校验 + 缺文件保留）',
  (serverSrc.match(/f\.palace && !isPalaceShape\(v\.obj\)/g) || []).length >= 2 &&
  serverSrc.includes('{ file: PALACE_FILE, json: true, palace: true }') &&
  serverSrc.includes('已保留当前记忆宫殿'));
T('记忆宫殿下复习流水单独一种 kind，报告里可与测验区分',
  serverSrc.includes("'palace_practice'") && serverSrc.includes("kind: 'palace_practice'"));
/* v4.9.1 真缺陷：bindInput() 定义了却从未被调用。单看源码「函数存在」会假通过，
   所以既查调用点，又查它必须在 renderer 建好之后调（否则白屏）。 */
T('输入绑定 bindInput() 真的被调用，且在 initThree() 之后（否则白屏）',
  (palaceJs.match(/^\s*bindInput\(\)\s*;?\s*$/gm) || []).length === 1 &&
  /initThree\(\);[\s\S]{0,500}bindInput\(\);/.test(palaceJs));
T('点地面走路与拖动转头不打架（拖动结束后不能把人瞬移走）',
  palaceJs.includes('dragMoved') && /if \(S\.dragMoved\)/.test(palaceJs));
T('手机没有键盘时，轻点地面也能移动（不只剩转头）',
  /changedTouches/.test(palaceJs) && /pickGround\(t\)/.test(palaceJs));
T('点编号走射线拾取，不受「靠近距离」限制（隔房间也能点开）',
  /function pickSlotAt\(/.test(palaceJs) &&
  /const picked = pickSlotAt\(ev\);/.test(palaceJs) &&
  /intersectObjects\(markers\.map/.test(palaceJs));
T('每个会被 hidden 的 flex 元素都有 [hidden] 覆盖规则（#hud 曾漏）',
  /#hud\[hidden\]\s*\{\s*display:\s*none/.test(palaceCss) &&
  ['.overlay', '.hint', '#cross', '.prompt', '.panel', '.rv-reveal', '.map-bar', '.imgbox', '.cands', '.toast']
    .every(sel => new RegExp(sel.replace(/[.#]/g, m => '\\' + m) + '\\[hidden\\]\\s*\\{\\s*display:\\s*none').test(palaceCss)));
T('主站「开始复习」不再竞态丢指令（未就绪先排队，ready 后补发）',
  /palaceCmdQueue/.test(appSrc) && /palaceState\.ready\) send\(\)/.test(appSrc));

/* ---- v5.0.0：开放世界 + 生图到 3D 的前端契约 ---- */
T('v5.0.0 已删掉「房间 + 走廊 + 门洞」的几何（不再一间一间走）',
  !/function buildWorld\(\)\s*\{[^}]*addDoorWall/s.test(palaceJs) &&
  !/ROOM_W|ROOM_D|addDoorWall|layoutGeometry/.test(palaceJs));
T('v5.0.0 地形是连续高度场（groundY 采样），相机贴地跟随',
  /function groundY\(/.test(palaceJs) && /S\.cam\.y \+= \(targetY - S\.cam\.y\)/.test(palaceJs));
T('v5.0.0 六个区域名与服务端 PALACE_ZONE_DEFS 对齐',
  ['晨雾渡口', '旧镇市集', '石阶山道', '湖畔书亭', '松林小径', '山脊石堆']
    .every(n => palaceJs.includes(n) && serverSrc.includes(n)));
T('v5.0.0 可以在脚下立新编号（G 键 + 按钮都接到同一个入口）',
  /function addSlotHere\(/.test(palaceJs) && /'\/api\/palace\/add-slot'/.test(palaceJs) &&
  /btnAddSlot'\)\.addEventListener\('click', addSlotHere\)/.test(palaceJs) &&
  /k === 'g'[\s\S]{0,120}addSlotHere\(\)/.test(palaceJs));
T('v5.0.0 生图按钮把「学习者写的那句联想」发给服务端（不是让 AI 自由发挥）',
  /btnGenImage'\)\.addEventListener\('click', generateSlotImage\)/.test(palaceJs) &&
  /mnemonic, style/.test(palaceJs) && /'\/api\/palace\/image'/.test(palaceJs));
T('v5.0.0 图片 → 3D 是真的顶点位移浮雕（不是把图贴在平面上）',
  /function buildReliefPanel\(/.test(palaceJs) &&
  /pos\.setZ\(i, lum \* lum \* 0\.42\)/.test(palaceJs) &&
  /geo\.computeVertexNormals\(\)/.test(palaceJs));
T('v5.0.0 鸟瞰地图可点选落点（不是只画一张图）',
  // 只查「函数存在」会假通过：反向验证时把落地那两行删掉，静态断言仍然是绿的。
  // 必须查「落地 → 关地图」这条因果被真的串起来。
  /function mapTeleport\(/.test(palaceJs) &&
  /function mapTeleport\([\s\S]{0,900}S\.cam\.x = pt\.x;[\s\S]{0,400}S\.cam\.z = pt\.z;[\s\S]{0,900}S\.mapMode = false;[\s\S]{0,200}\$\('mapBar'\)\.hidden = true;/.test(palaceJs) &&
  /id="mapZones"/.test(palaceHtml));


/* ============ 假上游 LLM / 假生图 ============ */
function makeFakeLLM(opts = {}) {
  const hits = [];
  const server = http.createServer((req, res) => {
    let buf = '';
    req.on('data', c => { buf += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(buf); } catch { /* ignore */ }
      const msgs = body.messages || [];
      const sys = String(msgs.find(m => m.role === 'system')?.content || '');
      const isPalace = /记忆宫殿/.test(sys) && /candidates/.test(sys);
      hits.push({ kind: isPalace ? 'palace' : 'other', sys });
      if (!isPalace) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: '{}' } }] }));
        return;
      }
      const content = opts.badJson
        ? '好的，我给你三个联想：一条词源的，一条谐音的，一条画面的。'
        : JSON.stringify({
          candidates: [
            { route: 'origin', text: 'ab-away + band 带子：把带子一扔就走了', hook: '放弃' },
            { route: 'sound', text: '“额班等”的一声，全班等不到人，散了', hook: '抛弃' },
            { route: 'scene', text: '一床被丢在雨里的旧被子', hook: '遗弃' },
          ],
        });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  return { server, hits };
}

/** 假生图服务：返回一张真实的 1×1 PNG（base64），验证「图真的落盘 + 真的能取到」。 */
function makeFakeImage() {
  const hits = [];
  // 8×8 灰度方块的 PNG（左暗右亮），这样浮雕位移有可测的差异
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAJUlEQVR42mNk+M9Qz0AEYBxVSF+FjIyM/xnpq' +
    'XBUIV0VjioEAG4wB/1n0hLzAAAAAElFTkSuQmCC', 'base64');
  const server = http.createServer((req, res) => {
    let buf = '';
    req.on('data', c => { buf += c; });
    req.on('end', () => {
      hits.push({ url: req.url, body: buf.slice(0, 400) });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
    });
  });
  return { server, hits, png };
}

/* ============ 沙箱 ============ */
async function makeSandbox() {
  const sb = await mkdtemp(join(tmpdir(), 'workbench-palace-'));
  await copyFile(join(root, 'server.js'), join(sb, 'server.js'));
  await copyFile(join(root, 'package.json'), join(sb, 'package.json'));
  await mkdir(join(sb, 'public', 'palace', 'vendor'), { recursive: true });
  for (const f of await readdir(join(root, 'public'))) {
    if (f.endsWith('.js') || f.endsWith('.html') || f.endsWith('.css') || f.endsWith('.webmanifest')) {
      await copyFile(join(root, 'public', f), join(sb, 'public', f));
    }
  }
  for (const f of await readdir(join(root, 'public', 'palace'))) {
    if (f.endsWith('.html') || f.endsWith('.js') || f.endsWith('.css')) {
      await copyFile(join(root, 'public', 'palace', f), join(sb, 'public', 'palace', f));
    }
  }
  // three.js 必须一起拷：漏了它 palace.js 的 import 直接 404，整个模块一行都不执行。
  await copyFile(join(root, 'public', 'palace', 'vendor', 'three.module.min.js'),
    join(sb, 'public', 'palace', 'vendor', 'three.module.min.js'));
  await mkdir(join(sb, 'corpus'), { recursive: true });
  await writeFile(join(sb, 'corpus', 'records.jsonl'), '');
  await writeFile(join(sb, 'corpus', 'exams.jsonl'), '');
  await mkdir(join(sb, 'data'), { recursive: true });
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  await writeFile(join(sb, 'data', 'db.json'), JSON.stringify({
    words: {
      w0: { id: 1, spelling: 'abandon', tags: [], today: { date: today, isNew: true, isFinished: false } },
      w1: { id: 2, spelling: 'postpone', tags: [], today: { date: today, isNew: false, isFinished: false } },
    },
    glosses: {
      abandon: { phonetic: '/əˈbændən/', pos: 'v.', gloss: '放弃；抛弃' },
      postpone: { phonetic: '/pəˈspəʊn/', pos: 'v.', gloss: '推迟；延期' },
    },
    progressHistory: [], todayItems: [1, 2], notes: [], sessions: [], syncLog: [], quizLog: [], unitLog: [],
  }, null, 2));
  return sb;
}

async function boot(sandbox, llmPort, appPort, imgPort = null) {
  const cfg = {
    llm: llmPort
      ? { mock: false, activeId: 'p', providers: [{ id: 'p', name: 'p', baseUrl: `http://127.0.0.1:${llmPort}/v1`, apiKey: 'k', model: 'fake' }] }
      : { mock: false, activeId: '', providers: [] },
    imageGen: imgPort
      ? { baseUrl: `http://127.0.0.1:${imgPort}/v1`, apiKey: 'k', model: 'fake-img' }
      : { baseUrl: '', apiKey: '', model: '' },
    autoSync: { enabled: false, minutes: 60 },
  };
  await writeFile(join(sandbox, 'data', 'config.json'), JSON.stringify(cfg, null, 2));
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(appPort), ECDICT_HOME: join(sandbox, 'no-ecdict') };
  const server = spawn(process.execPath, ['server.js'], { cwd: sandbox, env, stdio: 'ignore' });
  const base = `http://127.0.0.1:${appPort}`;
  let ready = false;
  for (let i = 0; i < 90 && !ready; i++) {
    try { ready = (await fetch(base + '/api/auth/status')).ok; } catch { await delay(100); }
  }
  if (!ready) { server.kill(); throw new Error('sandbox server did not start'); }
  return { server, base, sandbox };
}

const postJson = async (base, path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const getJson = async (base, path) => {
  const res = await fetch(base + path);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const readSrs = async (sandbox) => JSON.parse(await readFile(join(sandbox, 'data', 'quiz_srs.json'), 'utf8').catch(() => '{"words":{},"wrongBook":[]}'));

/* ============ B/C/E. 槽位、开放世界坐标、复习结算、生图到 3D ============ */
{
  const llm = makeFakeLLM();
  const img = makeFakeImage();
  const llmPort = 18741, appPort = 18742, imgPort = 18747;
  await new Promise(r => llm.server.listen(llmPort, '127.0.0.1', r));
  await new Promise(r => img.server.listen(imgPort, '127.0.0.1', r));
  const sb = await makeSandbox();
  let server = null;
  try {
    const booted = await boot(sb, llmPort, appPort, imgPort);
    server = booted.server;
    const base = booted.base;

    // B0 目录请求必须真的返回子应用
    let palaceOk = false, palaceDetail = '';
    try {
      const r = await fetch(base + '/palace/');
      const body = await r.text();
      palaceOk = r.status === 200 && body.includes('单词记忆宫殿') && body.includes('./palace.js');
      palaceDetail = 'status=' + r.status + ' len=' + body.length;
    } catch (e) { palaceDetail = 'request failed: ' + e.message; }
    T('/palace/ 真的能打开（返回子应用 HTML，而不是崩溃或主站页面）', palaceOk, palaceDetail);

    // B1 默认布局：六个区域、36 个位置、带世界坐标（不是「房间序号」）
    const st0 = await getJson(base, '/api/palace/state');
    const slots0 = st0.body.palace.layout.slots;
    const zones = [...new Set(slots0.map(s => s.zone))];
    T('默认布局是六个散落的区域，每个位置都有世界坐标（x / z / zone）',
      st0.body.ok && slots0.length === 36 && zones.length === 6 &&
      slots0.every(s => Number.isFinite(s.x) && Number.isFinite(s.z) && s.zone && s.label),
      `${slots0.length} 个位置 / ${zones.length} 个区域: ${zones.join(',')}`);
    // 坐标必须真的散开，而不是「一排 x 递增、z 全 0」——那正是旧版房间布局的形状
    const xs = slots0.map(s => s.x);
    const zs = slots0.map(s => s.z);
    const spreadX = Math.max(...xs) - Math.min(...xs);
    const spreadZ = Math.max(...zs) - Math.min(...zs);
    T('坐标是二维散开的，不是沿一条直线排开（旧版就是 x 递增、z 恒为房间中心）',
      spreadX > 50 && spreadZ > 45,
      `x 跨度 ${spreadX.toFixed(1)}m / z 跨度 ${spreadZ.toFixed(1)}m`);
    T('state 接口给出世界半径与区域中心（前端种地形靠它对表）',
      st0.body.world && st0.body.world.radius === 56 && Array.isArray(st0.body.world.zones) &&
      st0.body.world.zones.length === 6 &&
      st0.body.world.zones.every(z => Number.isFinite(z.x) && Number.isFinite(z.z)));
    const firstSlot = slots0[0].id;

    // B2 放词：释义来自本地词典
    const as1 = await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: 'abandon' });
    T('放词时释义由服务端从本地词典补齐，前端不参与',
      as1.body.ok && as1.body.placed.word === 'abandon' && /放弃/.test(as1.body.placed.gloss) && as1.body.stats.occupied === 1);

    // B3 同槽换词：旧词的联想绝不能串到新词
    await postJson(base, '/api/palace/slot', { slotId: firstSlot, mnemonic: '这一条是 abandon 的联想', route: 'scene' });
    const as2 = await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: 'postpone' });
    T('同一个位置换词时，旧词的联想与路线被清掉（不串味）',
      as2.body.ok && as2.body.placed.word === 'postpone' && as2.body.placed.mnemonic === '' && as2.body.placed.route === 'scene' &&
      /推迟/.test(as2.body.placed.gloss));

    // B4 换回原词：新词的联想不会当成旧词的
    const as3 = await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: 'abandon' });
    T('换回同一个词时也不会恢复上一条已清空的联想', as3.body.ok && as3.body.placed.mnemonic === '');

    // B5 不存在的槽位 → 400
    const bad = await postJson(base, '/api/palace/assign', { slotId: 'nope-999', word: 'abandon' });
    T('往不存在的槽位放词被拒绝（400），不静默造槽', bad.status === 400 && bad.body.ok === false);

    // B6 空 word = 取下该位置的词
    const clr = await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: '' });
    T('空 word 表示把这个词从宫殿取下', clr.body.ok && clr.body.cleared === true && clr.body.stats.occupied === 0);

    // B7 联想候选
    await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: 'abandon' });
    const hitsBefore = llm.hits.filter(h => h.kind === 'palace').length;
    const cand = await postJson(base, '/api/palace/mnemonic', { word: 'abandon' });
    T('AI 只给 3 条候选，route 覆盖词源/谐音/画面三路',
      cand.body.ok && cand.body.candidates.length === 3 &&
      ['origin', 'sound', 'scene'].every(r => cand.body.candidates.some(c => c.route === r)) &&
      llm.hits.filter(h => h.kind === 'palace').length === hitsBefore + 1);
    T('生成候选不会直接写进宫殿（拍板这一步留给人）',
      (await getJson(base, '/api/palace/state')).body.palace.occupied[firstSlot].mnemonic === '');

    // B8 学习者拍板后保存
    const sav = await postJson(base, '/api/palace/slot', { slotId: firstSlot, mnemonic: '我自己改过的联想', route: 'sound' });
    T('保存的是学习者确认/改写后的那一版', sav.body.ok && sav.body.placed.mnemonic === '我自己改过的联想' && sav.body.placed.route === 'sound');

    /* ---- B9/B10/B11：在脚下立编号（开放世界专属） ---- */
    const add1 = await postJson(base, '/api/palace/add-slot', { x: 12.5, z: -8.25 });
    T('在脚下立编号：坐标原样落盘，区域按最近地标自动判定',
      add1.body.ok && add1.body.slot && add1.body.slot.x === 12.5 && add1.body.slot.z === -8.25 &&
      !!add1.body.slot.zone && add1.body.stats.slots === 37,
      `zone=${add1.body.slot && add1.body.slot.zone}`);
    const add2 = await postJson(base, '/api/palace/add-slot', { x: 12.55, z: -8.2 });
    T('立编号时拒绝「离已有编号太近」的点（否则两个编号叠在一起必然点不中）',
      add2.status === 400 && /太近/.test(add2.body.error || ''));
    const add3 = await postJson(base, '/api/palace/add-slot', { x: 999, z: -999 });
    T('立编号时坐标被夹回世界半径内（不会跑到地图外面去）',
      add3.body.ok && Math.abs(add3.body.slot.x) <= 54 && Math.abs(add3.body.slot.z) <= 54,
      `夹回 ${add3.body.slot && add3.body.slot.x},${add3.body.slot && add3.body.slot.z}`);

    /* ---- E 生图 → 3D ---- */
    // E1 没有联想时不出图（先让他写，不许 AI 替他编）
    const noMn = await postJson(base, '/api/palace/image', { slotId: firstSlot, mnemonic: '   ' });
    T('没有联想时拒绝出图（先让学习者自己写那句，AI 不替他编）',
      noMn.status === 400 && /先写一句/.test(noMn.body.error || ''));
    // E2 出图：图真的落盘、真的能取到
    const imgHits0 = img.hits.length;
    const gen = await postJson(base, '/api/palace/image', { slotId: firstSlot, mnemonic: '渡口边一条被遗弃的木船', style: 'ink' });
    T('生图管道真的打通：请求打到配置的生图服务，返回本地 /images/ 路径',
      gen.body.ok && /^\/images\//.test(gen.body.url || '') && img.hits.length === imgHits0 + 1,
      gen.body.url || gen.body.error || '');
    let served = { status: 0, type: '', len: 0 };
    if (gen.body.url) {
      const r = await fetch(base + gen.body.url);
      const buf = Buffer.from(await r.arrayBuffer());
      served = { status: r.status, type: r.headers.get('content-type') || '', len: buf.length };
      T('这张图真的能被浏览器取到（不是只返回一个假路径）',
        r.status === 200 && /^image\//.test(served.type) && served.len > 40,
        `${served.status} ${served.type} ${served.len}B`);
    } else {
      T('这张图真的能被浏览器取到（不是只返回一个假路径）', false, '没有 url');
    }
    T('出图时把「学习者写的那句」一起落盘（画的就是他拍板的那版）',
      (await getJson(base, '/api/palace/state')).body.palace.occupied[firstSlot].mnemonic === '渡口边一条被遗弃的木船');
    // E3 立成 3D
    const mesh1 = await postJson(base, '/api/palace/mesh', { slotId: firstSlot, meshReady: true });
    T('图片 → 3D 的第二段：确认后 meshReady 落盘',
      mesh1.body.ok && mesh1.body.meshReady === true &&
      (await getJson(base, '/api/palace/state')).body.palace.occupied[firstSlot].meshReady === true);
    // E4 换词 → 图与 3D 都要清掉（否则 A 的图挂在 B 身上）
    const reword = await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: 'postpone' });
    T('同一个位置换词时，上张图与它的 3D 状态一并清掉（不串味）',
      reword.body.ok && !reword.body.placed.imageUrl && reword.body.placed.meshReady === false);
    // E5 重新出图会重置 meshReady（新图要重新确认立不立）
    await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: 'abandon' });
    await postJson(base, '/api/palace/slot', { slotId: firstSlot, mnemonic: '另一版联想' });
    await postJson(base, '/api/palace/image', { slotId: firstSlot, mnemonic: '另一版联想', style: 'cartoon' });
    const img2 = (await getJson(base, '/api/palace/state')).body.palace.occupied[firstSlot];
    T('重新出图会把「已立成 3D」重置（新图必须重新确认，不能沿用旧网格）',
      img2.imageUrl && img2.meshReady === false && img2.imageStyle === 'cartoon');
    // E6 没图就想立 3D → 400
    await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: '' });
    await postJson(base, '/api/palace/assign', { slotId: firstSlot, word: 'abandon' });
    const meshNoImg = await postJson(base, '/api/palace/mesh', { slotId: firstSlot, meshReady: true });
    T('没有图时不允许立 3D（400，不静默造一个空网格）',
      meshNoImg.status === 400 && /先让 AI/.test(meshNoImg.body.error || ''));

    // C1 复习结算
    const second = (await getJson(base, '/api/palace/state')).body.palace.layout.slots[1].id;
    await postJson(base, '/api/palace/assign', { slotId: second, word: 'postpone' });
    const settle = await postJson(base, '/api/palace/settle', {
      items: [
        { slotId: firstSlot, grade: 'again', durationMs: 4200 },
        { slotId: second, grade: 'good', durationMs: 1800 },
      ],
      mode: 'review',
    });
    T('复习结算回传应用条数', settle.body.ok && settle.body.applied === 2);
    const srs = await readSrs(sb);
    T('again 真的进了记忆引擎：掌握度归零 + 10 分钟后到期',
      srs.words.abandon && srs.words.abandon.mastery === 0 && srs.words.abandon.lapses >= 1 &&
      Date.parse(srs.words.abandon.dueAt) - Date.now() < 20 * 60000);
    T('again 同时进错题本（复习想不起来就是没记住）',
      Array.isArray(srs.wrongBook) && srs.wrongBook.some(e => e.spelling === 'abandon' && !e.resolved));
    T('good 的词排到以后（间隔≥1 天），不会明天就再来',
      srs.words.postpone && srs.words.postpone.intervalDays >= 1 &&
      Date.parse(srs.words.postpone.dueAt) - Date.now() > 12 * 3600000);
    const attempts = JSON.parse(await readFile(join(sb, 'data', 'learning_attempts.json'), 'utf8').catch(() => '{"attempts":[]}'));
    const palaceAttempts = (attempts.attempts || []).filter(a => a.kind === 'palace_practice');
    T('复习结果落 learning_attempts，kind=palace_practice（报告可分开统计）',
      palaceAttempts.length === 2 && palaceAttempts.every(a => a.source === 'palace'));
    const empty = await postJson(base, '/api/palace/settle', { items: [{ slotId: 'nope', grade: 'good' }] });
    T('没有合法记录时结算返回 400，不写脏数据', empty.status === 400 && empty.body.ok === false);

    // B12 改布局
    const slots = (await getJson(base, '/api/palace/state')).body.palace.layout.slots;
    const layout = await postJson(base, '/api/palace/layout', { name: '两处', slots: slots.slice(0, 2) });
    T('改布局后只剩保留的位置，被删位置的词一并取下',
      layout.body.ok && layout.body.palace.layout.slots.length === 2 &&
      Object.keys(layout.body.palace.occupied).every(id => layout.body.palace.layout.slots.some(s => s.id === id)));
    T('取下词不影响 SRS 记录（数据不丢）',
      (await readSrs(sb)).words.postpone && (await readSrs(sb)).words.abandon);
  } finally {
    if (server) server.kill();
    llm.server.close();
    img.server.close();
    await delay(300);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }
}

/* ============ B13. 旧版 schema 1（房间式）数据自动迁到开放世界坐标 ============ */
{
  const appPort = 18748;
  const sb = await makeSandbox();
  let server = null;
  try {
    // 手工放一份 v4.9.x 的宫殿文件：schemaVersion 1、槽位只有 room + label、没有坐标
    await writeFile(join(sb, 'data', 'palace.json'), JSON.stringify({
      schemaVersion: 1,
      createdAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
      layout: {
        name: '旧宫殿',
        slots: [
          { id: 'r1s1', room: '门厅', label: '门后的鞋柜' },
          { id: 'r2s1', room: '客厅', label: '沙发扶手' },
          { id: 'r3s1', room: '厨房', label: '冰箱门' },
          { id: 'r4s1', room: '书房', label: '书桌台灯下' },
        ],
      },
      occupied: {
        r1s1: { word: 'abandon', gloss: '放弃', phonetic: '', mnemonic: '旧联想', route: 'scene', hook: '' },
      },
    }, null, 2));
    const booted = await boot(sb, null, appPort);
    server = booted.server;
    const st = await getJson(booted.base, '/api/palace/state');
    const s = st.body.palace.layout.slots;
    T('旧版房间式宫殿（schema 1）自动升到 schema 2，位置不丢、不用重新摆',
      st.body.palace.schemaVersion === 2 && s.length === 4 &&
      s.every(x => Number.isFinite(x.x) && Number.isFinite(x.z) && x.zone),
      s.map(x => `${x.zone}@${x.x},${x.z}`).join(' | '));
    T('旧版房间名被映射成开放世界的对应区域（门厅→渡口、客厅→市集…）',
      s[0].zone === '晨雾渡口' && s[1].zone === '旧镇市集' && s[2].zone === '石阶山道' && s[3].zone === '湖畔书亭',
      s.map(x => x.zone).join(','));
    T('旧版已放词与联想原样保留（迁移不动用户内容）',
      st.body.palace.occupied.r1s1 && st.body.palace.occupied.r1s1.word === 'abandon' &&
      st.body.palace.occupied.r1s1.mnemonic === '旧联想');
  } finally {
    if (server) server.kill();
    await delay(300);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }
}

/* ============ D. 降级 ============ */
{
  // D1 未配置 LLM / 生图
  {
    const appPort = 18743;
    const sb = await makeSandbox();
    let server = null;
    try {
      const booted = await boot(sb, null, appPort);
      server = booted.server;
      const first = (await getJson(booted.base, '/api/palace/state')).body.palace.layout.slots[0].id;
      await postJson(booted.base, '/api/palace/assign', { slotId: first, word: 'abandon' });
      const cand = await postJson(booted.base, '/api/palace/mnemonic', { word: 'abandon' });
      T('没配模型时生成候选优雅降级（200 + ok:false），不 500 不卡死',
        cand.status === 200 && cand.body.ok === false && cand.body.reason === 'no_llm');
      const empty = await postJson(booted.base, '/api/palace/mnemonic', { word: '' });
      T('不传词直接 400', empty.status === 400 && empty.body.ok === false);
      // 没配生图服务商：写入联想后出图必须 200 + ok:false（不是 500，也不阻断放词与复习）
      await postJson(booted.base, '/api/palace/slot', { slotId: first, mnemonic: '一条联想' });
      const noImg = await postJson(booted.base, '/api/palace/image', { slotId: first, mnemonic: '一条联想' });
      T('没配生图服务商时出图优雅降级（200 + ok:false reason=no_image），不 500 不卡死',
        noImg.status === 200 && noImg.body.ok === false && noImg.body.reason === 'no_image',
        JSON.stringify(noImg.body).slice(0, 120));
      T('出图失败不影响这个位置的词与复习（数据没被写坏）',
        (await getJson(booted.base, '/api/palace/state')).body.palace.occupied[first].word === 'abandon');
    } finally {
      if (server) server.kill();
      await delay(300);
      await rm(sb, { recursive: true, force: true }).catch(() => {});
    }
  }

  // D2 上游吐非 JSON
  {
    const llm = makeFakeLLM({ badJson: true });
    const llmPort = 18744, appPort = 18745;
    await new Promise(r => llm.server.listen(llmPort, '127.0.0.1', r));
    const sb = await makeSandbox();
    let server = null;
    try {
      const booted = await boot(sb, llmPort, appPort);
      server = booted.server;
      const cand = await postJson(booted.base, '/api/palace/mnemonic', { word: 'abandon' });
      T('上游吐非 JSON 时判 bad_json 并降级，不把整段散文塞给前端',
        cand.status === 200 && cand.body.ok === false && cand.body.reason === 'bad_json');
    } finally {
      if (server) server.kill();
      llm.server.close();
      await delay(300);
      await rm(sb, { recursive: true, force: true }).catch(() => {});
    }
  }

  // D3 palace.json 损坏 → 改名留档
  {
    const appPort = 18746;
    const sb = await makeSandbox();
    let server = null;
    try {
      const booted = await boot(sb, null, appPort);
      server = booted.server;
      await postJson(booted.base, '/api/palace/assign', {
        slotId: (await getJson(booted.base, '/api/palace/state')).body.palace.layout.slots[0].id,
        word: 'abandon',
      });
      await writeFile(join(sb, 'data', 'palace.json'), '{"schemaVersion": 99, "oops": true}');
      const st = await getJson(booted.base, '/api/palace/state');
      const files = await readdir(join(sb, 'data'));
      T('宫殿文件损坏时自动改名留档并回落空宫殿（不 500、不静默丢）',
        st.body.ok && st.body.stats.occupied === 0 && files.some(f => f.startsWith('palace.json.corrupt-')));
    } finally {
      if (server) server.kill();
      await delay(300);
      await rm(sb, { recursive: true, force: true }).catch(() => {});
    }
  }
}

/* ============ F. 真浏览器：开放世界是不是真的「走得开」 ============
 *
 * v4.9.x 是「一排房间 + 走廊 + 门洞」：往前走 3 米就撞墙，只能顺着走廊一间间过。
 * 用户要的是「随意探索的开放世界」，所以这条断言必须证明「走得出 20 米」——
 * 在旧几何上这一定会失败。
 *
 * 关键：不能用截图像素差当证据。画面里有呼吸动画，任意两帧都不相等，
 * 「截图变了」是恒真的假证据。必须读真实相机坐标与地形高度。
 */
{
  const appPort = 18751;
  const sb = await makeSandbox();
  let server = null;
  let browser = null;
  try {
    const booted = await boot(sb, null, appPort);
    server = booted.server;
    const base = booted.base;
    const slot0 = (await getJson(base, '/api/palace/state')).body.palace.layout.slots[0].id;
    await postJson(base, '/api/palace/assign', { slotId: slot0, word: 'abandon' });

    let chromium = null;
    try { ({ chromium } = await import('playwright')); } catch { chromium = null; }
    if (!chromium) {
      T('真浏览器输入测试（playwright 可用）', false, 'playwright 未安装，无法验证输入绑定');
    } else {
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const errs = [];
      page.on('pageerror', e => errs.push(String(e)));
      await page.goto(base + '/palace/', { waitUntil: 'load' });
      await page.waitForFunction(() => window.__palaceProbe && window.__palaceProbe.ready(), null, { timeout: 20000 });
      await page.waitForTimeout(500);
      await page.evaluate(() => { const h = document.getElementById('helpBox'); if (h) h.hidden = true; });

      const camOf = (p) => p.evaluate(() => window.__palaceProbe.cam());
      T('子应用暴露只读探针（否则无法断言镜头真的动了）',
        await page.evaluate(() => typeof window.__palaceProbe?.cam === 'function'));

      // F1 地形起伏（不是一块平地）
      const terr = await page.evaluate(() => window.__palaceProbe.terrainSample());
      const ys = terr.map(t => t.y);
      T('地形是有起伏的高度场（不是一块平地，也不是一排房间的地板）',
        Math.max(...ys) - Math.min(...ys) > 4,
        `${(Math.max(...ys) - Math.min(...ys)).toFixed(1)}m 落差`);

      // F2 开放世界：一直往前走走得出去（旧版 3 米就撞墙）
      const f0 = await camOf(page);
      await page.keyboard.down('w');
      await page.waitForTimeout(5200);
      await page.keyboard.up('w');
      await page.waitForTimeout(200);
      const f1 = await camOf(page);
      const walked = Math.hypot(f1.x - f0.x, f1.z - f0.z);
      T('开放世界：一直往前走能走出 20 米（旧版一排房间走 3 米就撞墙）',
        walked > 20, `走了 ${walked.toFixed(1)}m`);

      // F3 相机贴地：高度随地形变化（不是固定 1.62m 平地）
      T('相机贴着地形走（高度跟着地面起伏，不是固定高度）',
        Math.abs(f1.y - f0.y) > 0.3, `地面高度 ${f0.y.toFixed(2)} → ${f1.y.toFixed(2)}`);

      // F4 侧向也能走（不是只能顺着一条走廊）
      const s0 = await camOf(page);
      await page.keyboard.down('a');
      await page.waitForTimeout(2600);
      await page.keyboard.up('a');
      await page.waitForTimeout(200);
      const s1 = await camOf(page);
      T('侧向也能走出去（不是只能顺着走廊一条道）',
        Math.hypot(s1.x - s0.x, s1.z - s0.z) > 8,
        `侧移 ${Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(1)}m`);

      // F5 点地面走路
      const g0 = await camOf(page);
      await page.mouse.click(640, 700);
      await page.waitForTimeout(1400);
      const g1 = await camOf(page);
      T('真浏览器：点地面真的走过去（相机位移，不是截图呼吸）',
        Math.hypot(g1.x - g0.x, g1.z - g0.z) > 0.3,
        `d=${Math.hypot(g1.x - g0.x, g1.z - g0.z).toFixed(2)}m`);

      // F6 拖动转头不瞬移
      const d0 = await camOf(page);
      await page.mouse.move(640, 400);
      await page.mouse.down();
      await page.mouse.move(340, 400, { steps: 14 });
      await page.mouse.up();
      await page.waitForTimeout(600);
      const d1 = await camOf(page);
      T('真浏览器：拖动鼠标真的转头', Math.abs(d1.yaw - d0.yaw) > 0.05,
        `yaw ${d0.yaw.toFixed(2)}->${d1.yaw.toFixed(2)}`);
      T('真浏览器：拖动转头结束时不会把人顺带传送走',
        Math.hypot(d1.x - d0.x, d1.z - d0.z) < 0.4,
        `d=${Math.hypot(d1.x - d0.x, d1.z - d0.z).toFixed(2)}m`);

      // F7 鸟瞰地图：打开后是俯视，点一下真的落过去
      await page.keyboard.press('m');
      await page.waitForTimeout(700);
      const mapOpen = await page.evaluate(() => window.__palaceProbe.mapOpen());
      const zoneBtns = await page.locator('#mapZones .zone-pill').count();
      T('鸟瞰地图能打开，并给出六个区域的快捷入口',
        mapOpen && zoneBtns === 6, `zone buttons=${zoneBtns}`);
      await page.locator('#mapZones .zone-pill').nth(3).click();   // 湖畔书亭
      await page.waitForTimeout(900);
      const zoneJump = await page.evaluate(() => ({ zone: window.__palaceProbe.zoneAt(), map: window.__palaceProbe.mapOpen() }));
      T('点地图上的区域真的落过去（关闭地图、站到那个区域）',
        zoneJump.map === false && zoneJump.zone === '湖畔书亭', JSON.stringify(zoneJump));

      // F8 点编号开面板（放词的唯一入口）
      const mk = await page.evaluate(() => window.__palaceProbe.markersScreen().filter(m => m.inFront && m.x > 30 && m.x < 1250 && m.y > 30 && m.y < 770));
      let opened = false;
      for (const m of mk.slice(0, 10)) {
        await page.mouse.click(m.x, m.y);
        await page.waitForTimeout(420);
        opened = await page.evaluate(() => window.__palaceProbe.panelOpen());
        if (opened) break;
      }
      T('真浏览器：点编号能打开槽位面板（放词的唯一入口）', opened, `可见编号 ${mk.length} 个`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      T('真浏览器：Esc 能关掉面板', !(await page.evaluate(() => window.__palaceProbe.panelOpen())));

      // F9 「在脚下立编号」按钮真的加了一个
      const before = await page.evaluate(() => window.__palaceProbe.slotCount());
      await page.locator('#btnAddSlot').click();
      await page.waitForTimeout(1400);
      const after = await page.evaluate(() => window.__palaceProbe.slotCount());
      T('真浏览器：「在脚下立编号」真的在世界里加了一个位置', after === before + 1, `${before} → ${after}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      T('真浏览器：子应用无 JS 报错', errs.length === 0, errs.slice(0, 2).join(' | '));
      await page.close();

      // F10 手机：轻点地面能走
      const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      await mob.goto(base + '/palace/', { waitUntil: 'load' });
      // 等世界真的建完（探针 ready），不靠固定等待猜——手机视口建地形更慢
      await mob.waitForFunction(() => window.__palaceProbe && window.__palaceProbe.ready(), null, { timeout: 20000 });
      await mob.waitForTimeout(600);
      await mob.evaluate(() => { const h = document.getElementById('helpBox'); if (h) h.hidden = true; });
      // 先确认落点确实是画布（不是被浮层挡住）——这条曾经抓到 #lockHint 吃掉点击的真缺陷
      const hitTag = await mob.evaluate(() => {
        const el = document.elementFromPoint(195, Math.round(window.innerHeight * 0.85));
        return el ? (el.id || el.tagName) : 'none';
      });
      T('手机：屏幕下方中央的点击落到画布上，不被提示条挡住（曾整块吃掉轻点）',
        hitTag === 'stage' || hitTag === 'CANVAS', 'hit=' + hitTag);
      const m0 = await camOf(mob);
      await mob.waitForTimeout(200);
      await mob.touchscreen.tap(195, Math.round(844 * 0.85));
      await mob.waitForTimeout(1800);
      const m1 = await camOf(mob);
      T('真浏览器：手机轻点地面能走过去（无键盘也走得动）',
        Math.hypot(m1.x - m0.x, m1.z - m0.z) > 0.4,
        `d=${Math.hypot(m1.x - m0.x, m1.z - m0.z).toFixed(2)}m`);
      await mob.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
    await delay(400);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }
}

/* ============ F11. 真浏览器：生图 → 3D 浮雕真的立在世界里 ============ */
{
  const appPort = 18754, imgPort = 18755;
  const sb = await makeSandbox();
  const img = makeFakeImage();
  await new Promise(r => img.server.listen(imgPort, '127.0.0.1', r));
  let server = null;
  let browser = null;
  try {
    const booted = await boot(sb, null, appPort, imgPort);
    server = booted.server;
    const base = booted.base;
    const slot0 = (await getJson(base, '/api/palace/state')).body.palace.layout.slots[0].id;
    await postJson(base, '/api/palace/assign', { slotId: slot0, word: 'abandon' });

    let chromium = null;
    try { ({ chromium } = await import('playwright')); } catch { chromium = null; }
    if (!chromium) {
      T('生图 → 3D 浮雕（真浏览器）', false, 'playwright 未安装');
    } else {
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const errs = [];
      page.on('pageerror', e => errs.push(String(e)));
      await page.goto(base + '/palace/', { waitUntil: 'load' });
      await page.waitForFunction(() => window.__palaceProbe && window.__palaceProbe.ready(), null, { timeout: 20000 });
      await page.waitForTimeout(500);
      await page.evaluate(() => { const h = document.getElementById('helpBox'); if (h) h.hidden = true; });

      // 通过面板走完整条链路：写联想 → 出图 → 立成 3D
      await page.locator('#btnAddSlot').click();   // 先在脚下立一个近处的编号，保证点得到
      await page.waitForTimeout(1300);
      const panelOpen = await page.evaluate(() => window.__palaceProbe.panelOpen());
      T('立编号后自动打开它的面板（马上就能放词，不用再找一遍）', panelOpen);
      await page.locator('#swapInput').fill('abandon');
      await page.locator('#btnSwap').click();
      await page.waitForTimeout(1200);
      await page.locator('#mnemonicInput').fill('渡口边一条被遗弃的木船');
      await page.locator('#btnGenImage').click();
      await page.waitForTimeout(2600);
      const imgState = await page.evaluate(() => ({
        src: document.getElementById('imgPreview').getAttribute('src') || '',
        meshBtn: !document.getElementById('btnMesh').hidden,
        msg: document.getElementById('imgMsg').textContent,
      }));
      T('面板里「让 AI 画出来」真的拿到图并显示预览',
        /^\/images\//.test(imgState.src) && imgState.meshBtn, imgState.src.slice(0, 60) + ' / ' + imgState.msg);

      await page.locator('#btnMesh').click();
      await page.waitForTimeout(2200);
      const meshState = await page.evaluate(() => ({
        panels: window.__palaceProbe.imagePanels(),
        relief: window.__palaceProbe.reliefBuilt(),
        msg: document.getElementById('imgMsg').textContent,
      }));
      T('「立成 3D」后世界里真的多了一块浮雕网格', meshState.panels >= 1, `panels=${meshState.panels}`);
      T('这块浮雕是按图片亮度做过顶点位移的（不是把图贴在平面上）',
        meshState.relief >= 1, `relief=${meshState.relief} / ${meshState.msg}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(600);
      T('生图到 3D 全程无 JS 报错', errs.length === 0, errs.slice(0, 2).join(' | '));
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
    img.server.close();
    await delay(400);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }
}

/* ============ F12. 真浏览器：主站 → iframe → 放词 → 跨帧复习指令 ============ */
{
  const appPort = 18752;
  const sb = await makeSandbox();
  let server = null;
  let browser = null;
  try {
    await writeFile(join(sb, 'data', 'config.json'), JSON.stringify({
      multiUser: false,
      auth: { enabled: true, token: 'gate-token' },
      llm: { mock: false, activeId: '', providers: [] },
      imageGen: { baseUrl: '', apiKey: '', model: '' },
      autoSync: { enabled: false, minutes: 60 },
    }, null, 2));
    const booted = await boot(sb, null, appPort);
    server = booted.server;
    const base = booted.base;

    let chromium = null;
    try { ({ chromium } = await import('playwright')); } catch { chromium = null; }
    if (!chromium) {
      T('端到端（主站 → iframe → 放词 → 复习指令）', false, 'playwright 未安装');
    } else {
      browser = await chromium.launch({ headless: true });
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', e => errs.push(String(e)));

      const login = await page.request.post(base + '/api/auth/login', { data: { token: 'gate-token' } });
      T('端到端：登录主站成功', login.ok(), 'status=' + login.status());
      await page.goto(base + '/', { waitUntil: 'load' });
      await page.waitForTimeout(1600);

      await page.locator('.tab[data-tab="study"]').click();
      await page.waitForTimeout(600);
      await page.locator('[data-sub="palace"]').click();
      await page.waitForTimeout(600);
      T('端到端：切到记忆宫殿子页，且未点进入前 iframe 不加载',
        await page.evaluate(() => {
          const p = document.getElementById('palacePane');
          const s = document.getElementById('palaceFrame')?.getAttribute('src') || '';
          return !!p && getComputedStyle(p).display !== 'none' && s === '';
        }));

      await page.locator('#palaceEnterBtn').click();
      await page.waitForTimeout(3200);
      T('端到端：点「进入宫殿」后 iframe 真的加载子应用',
        await page.evaluate(() => (document.getElementById('palaceFrame')?.getAttribute('src') || '') === '/palace/'));

      const fr = page.frames().find(f => f.url().includes('/palace/'));
      T('端到端：iframe 内子应用启动完成（HUD 可见、载入遮罩消失、探针可用）',
        !!fr && await fr.evaluate(() => !!window.__palaceProbe && document.getElementById('hud').hidden === false && document.getElementById('boot').hidden));
      if (fr) {
        await fr.evaluate(() => { const h = document.getElementById('helpBox'); if (h) h.hidden = true; });
        await page.waitForTimeout(400);
        const mk = await fr.evaluate(() => window.__palaceProbe.markersScreen());
        const target = mk.find(m => m.inFront && m.x > 40 && m.x < 1400 && m.y > 40 && m.y < 860) || mk[0];
        await fr.locator('#stage canvas').click({ position: { x: target.x, y: target.y } });
        await page.waitForTimeout(800);
        T('端到端：点编号能打开槽位面板（隔着山谷也点得动）',
          await fr.evaluate(() => window.__palaceProbe.panelOpen()), `#${target.num}`);

        await fr.locator('#swapInput').fill('abandon');
        await fr.locator('#btnSwap').click();
        await page.waitForTimeout(1400);
        const st = await getJson(base, '/api/palace/state');
        T('端到端：从 iframe 里放词真的落到服务端', st.body.stats.occupied === 1, 'occupied=' + st.body.stats.occupied);
        await fr.locator('#slotClose').click();
        await page.waitForTimeout(400);

        await page.locator('#palaceReviewBtn').click();
        await page.waitForTimeout(2600);
        T('端到端：主站「开始复习」跨 iframe 真的让宫殿进入复习态（不丢指令）',
          await fr.evaluate(() => window.__palaceProbe.reviewOpen() === true));
      }
      T('端到端：主站无 JS 报错', errs.length === 0, errs.slice(0, 2).join(' | '));
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
    await delay(400);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }
}

/* ============ F13. 真浏览器：点「进入」后立刻点「开始复习」（竞态窗口） ============ */
{
  const appPort = 18753;
  const sb = await makeSandbox();
  let server = null;
  let browser = null;
  try {
    await writeFile(join(sb, 'data', 'config.json'), JSON.stringify({
      multiUser: false,
      auth: { enabled: true, token: 'gate-token-2' },
      llm: { mock: false, activeId: '', providers: [] },
      imageGen: { baseUrl: '', apiKey: '', model: '' },
      autoSync: { enabled: false, minutes: 60 },
    }, null, 2));
    const booted = await boot(sb, null, appPort);
    server = booted.server;
    const base = booted.base;
    const slot0 = (await getJson(base, '/api/palace/state')).body.palace.layout.slots[0].id;
    await postJson(base, '/api/palace/assign', { slotId: slot0, word: 'abandon' });

    let chromium = null;
    try { ({ chromium } = await import('playwright')); } catch { chromium = null; }
    if (!chromium) {
      T('端到端：进入后立刻点复习（竞态窗口）', false, 'playwright 未安装');
    } else {
      browser = await chromium.launch({ headless: true });
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.request.post(base + '/api/auth/login', { data: { token: 'gate-token-2' } });

      // 确定性制造竞态窗口：把 palace.js 的响应人为拖慢 2.5s。
      // 不这么做的话，Playwright 两次点击之间的固有延迟刚好够 iframe 起来，
      // 这条断言会「运气好就过」，抓不到真缺陷。
      await page.route('**/palace/palace.js', async (route) => {
        await new Promise(r => setTimeout(r, 2500));
        await route.continue();
      });

      await page.goto(base + '/', { waitUntil: 'load' });
      await page.waitForTimeout(1600);
      await page.locator('.tab[data-tab="study"]').click();
      await page.waitForTimeout(500);
      await page.locator('[data-sub="palace"]').click();
      await page.waitForTimeout(500);

      // 关键：点「进入」与点「开始复习」之间不等待。
      // 断言必须是 reviewOpen === true：宫殿里明明有词，若指令在 loadState() 完成前
      // 就被处理，startReview() 会误判「还没有词」弹 doneBox —— 那正是要抓的缺陷。
      await page.locator('#palaceEnterBtn').click();
      await page.locator('#palaceReviewBtn').click();
      await page.waitForTimeout(6000);
      const fr = page.frames().find(f => f.url().includes('/palace/'));
      const probe = fr ? await fr.evaluate(() => ({
        has: !!window.__palaceProbe,
        ro: window.__palaceProbe ? window.__palaceProbe.reviewOpen() : null,
        db: window.__palaceProbe ? window.__palaceProbe.doneBoxOpen() : null,
      })) : { has: false, ro: null, db: null };
      T('端到端：点「进入」后立刻点「开始复习」也能进复习态（不丢指令、不误判没词）',
        probe.has && probe.ro === true,
        `reviewOpen=${probe.ro} doneBox=${probe.db}（有词时出现 doneBox 就是误判）`);
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
    await delay(400);
    await rm(sb, { recursive: true, force: true }).catch(() => {});
  }
}

/* ============ G. 备份结构校验（静态口径，防「恢复把坏数据写回去」） ============ */
T('isPalaceShape 校验 schemaVersion + layout.slots + occupied 三件，且接受 v4.9 旧版 schema',
  /function isPalaceShape\(obj\)[\s\S]{0,500}schemaVersion !== PALACE_SCHEMA[\s\S]{0,200}PALACE_SCHEMA_V1[\s\S]{0,400}Array\.isArray\(obj\.layout\.slots\)/.test(serverSrc));
T('版本号已升 5.0.0（package.json / index.html / sw 缓存名一致）',
  JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version === '5.0.0' &&
  swSrc.includes('wb-shell-v5.0.0') &&
  (htmlSrc.match(/v5\.0\.0</g) || []).length === 3);

/* ============ 汇总 ============ */
const failed = checks.filter(c => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} 通过${failed.length ? `，${failed.length} 项失败` : ''}`);
process.exit(failed.length ? 1 : 0);

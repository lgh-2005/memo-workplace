/* 单词记忆宫殿 · 3D 子应用（v5.2.0 · 一个有地貌有地标的开放世界）
 *
 * 版本口径：
 *  - v4.9 是「房间 + 编号」；v5.0 换成开放世界但装的还是编号；
 *  - v5.1 让每件物件就是一个考纲词（6045 个），但用户反馈「太简陋、太抽象、太难看」；
 *  - v5.2 做的是**场景本身**：色调映射与暖阳光照、起伏地貌与积水、远山天际线、
 *    每街区一座地标（钟楼/熔炉/栈桥/喷泉/方尖碑…）、碎石路连通、万物单次 draw call。
 *
 * 三块地基（都能单独测）：
 *   kit.js     造型工具箱：几何烘焙成单 Mesh、人形骨架、常用素材
 *   shapes.js  造型库：抽象 30 原型 / 形容词 44 材质 / 动词 80 动作 / 实体 11 类多变体
 *   world.js   世界层：天空、光照、远山、地形、道路、地标、散布
 *
 * 为什么按区拉物件：6045 个物件的完整布局约 1.9MB。一次全塞给浏览器会卡；
 * 所以按街区（zone）分片拉，走远了再拉下一片，视距外的不渲染。
 */

import * as THREE from './vendor/three.module.min.js';
import { buildShape } from './shapes.js';
import { Buf, C, shade, rndOf, cyl, sph, panel, contactShadow, finish } from './kit.js';
import {
  buildSky, buildLights, buildFarHills, buildTerrain, buildRoads,
  buildLandmark, buildGate, scatterDecor,
} from './world.js';

/* ============================ 常量 ============================ */
const EYE = 1.68;
const SPEED = 4.8;
const RUN_MULT = 2.0;
const TURN_DRAG = 0.0032;
const NEAR_DIST = 3.6;             // 「靠近提示」距离
const VIEW_DIST = 92;              // 视距：更远的物件不建网格（合并后开销大降，可以放宽）
const LABEL_DIST = 30;             // 词牌只给这个距离内的最近几件挂
const SHARD_DIST = 130;            // 距这个距离内的街区才拉数据
const LANDMARK_DIST = 165;         // 距这个距离内的街区才立地标（几何大，走近再建）
const GRADE_ORDER = ['again', 'hard', 'good'];

/* ============================ 状态 ============================ */
const S = {
  stats: null,
  zones: [],            // [{name,kind,cluster,x,z,r,base,hint,count}]
  items: [],            // [{word,zone,x,z,spec:{type,shape,caption},gloss,...}]
  loadedZones: new Set(),
  meshes: new Map(),    // word → {group, label}
  notes: {},            // word → 用户的联想/图
  annotated: new Set(),
  reviewQueue: [],
  reviewIdx: 0,
  reviewLog: [],
  reviewOpen: false,
  revealed: false,
  reviewStartedAt: 0,
  activeWord: null,
  canLock: false,
  locked: false,
  dragging: false,
  dragMoved: false,
  keys: new Set(),
  running: false,
  cam: { x: 0, z: 0, y: 0, yaw: 0, pitch: 0 },
  walkTarget: null,
  tween: null,
  mapMode: false,
  labelsMode: 'word',  // 'word' | 'none'
  nearest: null,
  imagePanels: [],
  booted: false,
  landmarkZones: new Set(),   // 已经立过地标的街区
  labelBudget: null,          // 当前该挂词牌的物件集合
};

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);

/* ============================ 地形 ============================ */
/** 世界地形高度（米）。街区中心压平，让物件有站立面。
 *  比 v5.1 起伏更明显：有台地、有河谷，走起来才有「地貌」而不是「毯子」。 */
function groundY(x, z) {
  // 起伏比 v5.1 更大：低幅长波给「盆地/台地」，短波给「土包」，
  // 这样即使在街区之间的空地，地面也不是一块平板。
  let h =
    Math.sin(x * 0.028) * Math.cos(z * 0.024) * 4.6 +
    Math.sin((x + z) * 0.014) * 2.8 +
    Math.cos(x * 0.008 - z * 0.010) * 5.6 +
    Math.sin(x * 0.071 + 0.4) * Math.cos(z * 0.063) * 0.85 +
    Math.sin(x * 0.155) * Math.sin(z * 0.132) * 0.45;
  // 一条从西北向东南的低谷（河流/道路的走向），让地形有方向感
  const valley = Math.abs((x * 0.72 + z * 0.69) - 20);
  h -= Math.max(0, 1 - valley / 46) ** 2 * 3.4;
  // 外圈抬高，形成盆地感（视线边界不会被地平线切断）
  const rr = Math.hypot(x, z);
  if (rr > 210) h += (rr - 210) * 0.14;
  // 街区压平
  for (const zone of S.zones) {
    const d = Math.hypot(x - zone.x, z - zone.z);
    if (d > zone.r + 10) continue;
    const k = smooth(clamp(1 - d / (zone.r + 10), 0, 1));
    h = h * (1 - k * 0.92) + (zone.base || 0) * (k * 0.92);
  }
  return h;
}

/* ============================ three 基础 ============================ */
let renderer, scene, camera, clock;
let terrainMesh = null, waterMesh = null, sky = null, lights = null;
let entityGroup, labelGroup, landmarkGroup, decor = null;
const entities = [];        // {word, group, label, item, dist}
const landmarks = [];       // {mesh, height, x, z, radius, zone}
let hovered = null;

/** 世界渲染质量：像素比上限 1.6（合并几何后仍要照顾集显），
 *  同时开 ACES 色调映射——旧版没有色调映射，暖阳照在灰绿地面上一片发闷。 */
const PIXEL_RATIO_MAX = 1.6;
const WATER_LEVEL = -1.8;

function hasSecureContext() {
  return (typeof window.isSecureContext === 'boolean')
    ? window.isSecureContext
    : (location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));
}

function initThree() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO_MAX));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // 色调映射 + 曝光：这一条决定了「有光」还是「灰蒙蒙」
  // 色调映射实测（同视角截图采样）：AgX 饱和度只有 0.19、ACES 0.31、Linear 0.32 但高光会爆。
  // 选 ACES + 1.12 曝光：草地与物件都保得住颜色，天空也不会过曝。
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  $('stage').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  // 雾与天际线同色（c4c2b2），远山不会被雾切成「贴片」
  scene.fog = new THREE.FogExp2(0xd6cfba, 0.0021);
  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 1600);

  clock = new THREE.Clock();
  lights = buildLights(scene, new THREE.Vector3(-0.42, 0.62, -0.66).normalize());

  entityGroup = new THREE.Group();
  labelGroup = new THREE.Group();
  landmarkGroup = new THREE.Group();
  scene.add(entityGroup);
  scene.add(labelGroup);
  scene.add(landmarkGroup);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

/* ============================ 物件造型 ============================ */
/* 造型本体在 shapes.js（抽象 30 / 形容词 44 / 动词 80 / 实体 11 类）。
 * 这里只负责三件事：按规格书造、挂词牌、按记忆强度分级可见。 */

/**
 * 造一件物件：由 shapes.js 烘焙成一个 Mesh（1 次 draw call），
 * 再挂词牌、联想旗、接触阴影。
 * @returns {{group: THREE.Group, height: number, label: THREE.Sprite}}
 */
function buildEntity(item) {
  const built = buildShape(item);
  const g = new THREE.Group();
  g.add(built.mesh);

  // 接触阴影：让物件「站在」地上，而不是飘着。不做实时阴影贴图——上千件物件扛不住。
  g.add(contactShadow(Math.max(0.34, built.footprint * 1.25), 0.3));

  // 词牌：立在物件上方，永远面向镜头
  const label = makeWordLabel(item.word, item.tier);
  label.position.set(0, built.height + 0.5, 0);
  g.add(label);

  // 已写联想的：在物件旁插一面小旗
  if (S.annotated.has(item.word)) addFlag(g, built.height);

  g.position.set(item.x, groundY(item.x, item.z), item.z);
  g.rotation.y = item.rot || 0;
  const sc = item.scale || 1;
  g.scale.setScalar(sc);
  g.userData.word = item.word;
  const height = built.height * sc;
  return { group: g, height, label };
}

/** 联想旗：一根细杆 + 一面布。写联想后立刻插上（refreshAnnotatedFlag 用） */
function addFlag(g, h) {
  const b = new Buf(160);
  const poleH = Math.max(0.9, h * 0.72);
  cyl(b, 0.028, 0.036, poleH, C.woodDark, { x: 0.78, y: poleH / 2, seg: 5 });
  sph(b, 0.05, C.gold, { x: 0.78, y: poleH + 0.03, seg: 6 });
  panel(b, 0.52, 0.34, C.clothRed, { x: 1.05, y: poleH * 0.82, z: 0.02, ry: 0.16 });
  const mesh = finish(b, { rough: 0.9 });
  mesh.userData.flag = true;
  g.add(mesh);
}

/** 词牌贴图：单词 + 记忆强度着色。
 *  v5.1 用深色圆角块，一屏挂十几个就是「一块块黑牌子压在物件上」；
 *  v5.2 改成羊皮纸小牌（纸底 + 细描边 + 朱红点），物件本身才是主角。 */
function makeWordLabel(word, tier) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const fs = 54;
  g.font = 'bold ' + fs + 'px Georgia, "Songti SC", serif';
  const tw = Math.ceil(g.measureText(word).width);
  const w = Math.max(150, tw + 64);
  const h = 96;
  cv.width = w; cv.height = h;
  const gg = cv.getContext('2d');
  const hot = tier === 'L3' || tier === 'L4';
  const paper = hot ? '#f6e2c8' : '#f2ead8';
  const ink = hot ? '#7d2f1e' : '#332c22';
  gg.beginPath();
  if (gg.roundRect) gg.roundRect(2, 2, w - 4, h - 4, 10); else gg.rect(2, 2, w - 4, h - 4);
  gg.fillStyle = paper; gg.fill();
  gg.lineWidth = 3;
  gg.strokeStyle = hot ? 'rgba(125,47,30,0.9)' : 'rgba(90,74,52,0.75)';
  gg.stroke();
  // 左端朱红小点：记忆强度越高越红，远处一眼能看出「这个词我该多看一眼」
  gg.beginPath();
  gg.arc(22, h / 2, 7, 0, Math.PI * 2);
  gg.fillStyle = hot ? '#a3402c' : '#8a6b48';
  gg.fill();
  gg.font = 'bold ' + fs + 'px Georgia, "Songti SC", serif';
  gg.fillStyle = ink;
  gg.textAlign = 'center';
  gg.textBaseline = 'middle';
  gg.fillText(word, w / 2 + 8, h / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthTest: true, depthWrite: false,
    // 关掉尺寸衰减：牌子按**屏幕像素**恒定大小，走到跟前不会糊一屏、
    // 走远了也不会缩成一个点（旧版固定世界尺寸，近处必然占半个屏幕）。
    sizeAttenuation: false,
  }));
  // sizeAttenuation:false 时 scale 的单位是 NDC（-1..1 对应整个视口）
  const hNdc = 0.038;                       // 屏幕高度的约 3.8%
  sp.scale.set((w / h) * hNdc, hNdc, 1);
  sp.userData.isLabel = true;
  return sp;
}
/* ============================ 数据 ============================ */
async function api(path, opts) {
  const res = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' }, opts || {}));
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ok === false) {
    const msg = (data && (data.error || data.reason)) || ('请求失败 (' + res.status + ')');
    throw new Error(msg);
  }
  return data;
}

async function loadState() {
  const data = await api('/api/palace/state', { method: 'GET' });
  S.stats = data.stats;
  S.zones = (data.zones || []).map(z => ({ ...z }));
  S.annotated = new Set(data.annotated || []);
  updateHud();
  return data;
}

/** 拉一片街区的物件（只拉一次） */
/** 正在拉的街区（防止同一帧内重复请求）；拉到才算 loaded。 */
const pendingZones = new Set();

async function loadZone(zoneName) {
  if (!zoneName) return;
  if (S.loadedZones.has(zoneName) || pendingZones.has(zoneName)) return;
  pendingZones.add(zoneName);
  try {
    const data = await api('/api/palace/world?zones=' + encodeURIComponent(zoneName), { method: 'GET' });
    for (const it of (data.items || [])) {
      if (S.meshes.has(it.word)) continue;
      S.items.push(it);
      spawnEntity(it);
    }
    S.loadedZones.add(zoneName);          // 只有真拉到才标记
    updateHud();
  } catch (e) {
    console.warn('zone load failed', zoneName, e.message);
  } finally {
    pendingZones.delete(zoneName);
  }
}

function spawnEntity(item) {
  if (S.meshes.has(item.word)) return;
  const { group, height, label } = buildEntity(item);
  entityGroup.add(group);
  const rec = { word: item.word, group, label, item, height };
  S.meshes.set(item.word, rec);
  entities.push(rec);
}

/** 按视距剔除 + 按需拉街区。
 *  物件几何已合并成单 Mesh，视距可以放宽到 92m（v5.1 是 46m）——视野里物件多了，
 *  才像「一片世界」而不是「十几件东西围着你」。 */
function streamWorld() {
  const cx = S.cam.x, cz = S.cam.z;
  // 1) 哪些街区该拉
  for (const z of S.zones) {
    const d = Math.hypot(z.x - cx, z.z - cz);
    if (d < SHARD_DIST + z.r && !S.loadedZones.has(z.name)) loadZone(z.name);
  }
  // 2) 视距剔除 + 词牌预算
  const near = [];
  for (const e of entities) {
    const dx = e.item.x - cx, dz = e.item.z - cz;
    const d = Math.sqrt(dx * dx + dz * dz);
    e.dist = d;
    const visible = d < VIEW_DIST;
    if (e.group.visible !== visible) e.group.visible = visible;
    if (visible && d < LABEL_DIST) near.push(e);
  }
  // 词牌只挂最近的 12 件：远处那一片牌子既看不清又糊成一堵墙
  near.sort((a, b) => a.dist - b.dist);
  S.labelBudget = new Set(near.slice(0, 12).map(x => x.word));
  for (const e of entities) {
    if (!e.label) continue;
    const want = videoLabelShouldShow(e, e.dist);
    if (e.label.visible !== want) e.label.visible = want;
  }
}

/** 词牌只在「最近的几个物件」上显示：一屏几十个牌子会糊成一堵字墙。
 *  靠近谁，才看见谁的名字——这也更接近「走到物件前认词」的用法。 */
function videoLabelShouldShow(e, d) {
  if (S.labelsMode === 'none') return false;
  if (d > LABEL_DIST) return false;
  return S.labelBudget && S.labelBudget.has(e.word);
}
function updateHud() {
  const st = S.stats || { words: 0, zones: 0, annotated: 0, due: 0 };
  $('hudCount').textContent = `${st.annotated} / ${st.words} 词已写联想`;
  $('hudDue').textContent = `${st.due} 词到期`;
  $('hudNear').textContent = `${entities.length} 个物件已载入`;
}

/* ============================ 移动 ============================ */
function clampToWorld() {
  // 不设硬墙：世界坐标本身就是边界，走出很远就只是没东西可看
}

function applyCamera() {
  if (S.mapMode) {
    camera.position.set(S.cam.x, 190, S.cam.z + 1);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = 0;
    camera.rotation.x = -Math.PI / 2;
    return;
  }
  camera.position.set(S.cam.x, S.cam.y + EYE, S.cam.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = S.cam.yaw;
  camera.rotation.x = S.cam.pitch;
}

function forwardDir() {
  return { x: -Math.sin(S.cam.yaw), z: -Math.cos(S.cam.yaw) };
}

function stepMove(moveDt, dt) {
  // moveDt = 真实经过时间（积分位移）；dt = 封顶后的小步长（用于插值/平滑）
  dt = dt === undefined ? moveDt : dt;
  if (S.tween) {
    const t = clamp((performance.now() - S.tween.t0) / S.tween.dur, 0, 1);
    const k = smooth(t);
    S.cam.x = S.tween.fromX + (S.tween.toX - S.tween.fromX) * k;
    S.cam.z = S.tween.fromZ + (S.tween.toZ - S.tween.fromZ) * k;
    S.cam.yaw = S.tween.fromYaw + (S.tween.toYaw - S.tween.fromYaw) * k;
    S.cam.pitch = S.tween.fromPitch + (S.tween.toPitch - S.tween.fromPitch) * k;
    if (t >= 1) S.tween = null;
    S.cam.y = groundY(S.cam.x, S.cam.z);
    return;
  }
  if (S.mapMode) return;
  if (S.walkTarget) {
    const dx = S.walkTarget.x - S.cam.x;
    const dz = S.walkTarget.z - S.cam.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.2) S.walkTarget = null;
    else {
      const v = Math.min(SPEED * moveDt, dist);
      S.cam.x += (dx / dist) * v;
      S.cam.z += (dz / dist) * v;
      S.cam.yaw = Math.atan2(-dx, -dz);
    }
  } else {
    const k = S.keys;
    let mx = 0, mz = 0;
    const f = forwardDir();
    const r = { x: -f.z, z: f.x };
    if (k.has('w')) { mx += f.x; mz += f.z; }
    if (k.has('s')) { mx -= f.x; mz -= f.z; }
    if (k.has('a')) { mx -= r.x; mz -= r.z; }
    if (k.has('d')) { mx += r.x; mz += r.z; }
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      const sp = SPEED * (S.running ? RUN_MULT : 1) * moveDt;
      S.cam.x += (mx / len) * sp;
      S.cam.z += (mz / len) * sp;
    }
  }
  const ty = groundY(S.cam.x, S.cam.z);
  S.cam.y += (ty - S.cam.y) * Math.min(1, dt * 12);
}

/** 视线前方最近的物件（E 键 / 靠近提示） */
function entityInSight() {
  const f = forwardDir();
  let best = null, bestScore = -Infinity;
  for (const e of entities) {
    if (!e.group.visible) continue;
    const dx = e.item.x - S.cam.x, dz = e.item.z - S.cam.z;
    const dist = Math.hypot(dx, dz);
    if (dist > NEAR_DIST + 2.5) continue;
    const dot = (dx / (dist || 1)) * f.x + (dz / (dist || 1)) * f.z;
    if (dot < 0.45) continue;
    const score = dot * 2 - dist * 0.25;
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}

/** 射线拾取：点物件本体或它的词牌都算点中，与距离无关 */
function pickEntityAt(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const targets = [];
  for (const e of entities) {
    if (!e.group.visible) continue;
    e.group.traverse(o => { if (o.isMesh || o.isSprite) targets.push(o); });
  }
  const hits = ray.intersectObjects(targets, false);
  if (!hits.length) return null;
  let node = hits[0].object;
  while (node && !node.userData.word) node = node.parent;
  if (node && node.userData.word) return S.meshes.get(node.userData.word) || null;
  // 物件网格没有 userData 时，按最近的物件兜底
  const p = hits[0].point;
  let best = null, bd = Infinity;
  for (const e of entities) {
    if (!e.group.visible) continue;
    const d = Math.hypot(e.item.x - p.x, e.item.z - p.z);
    if (d < bd) { bd = d; best = e; }
  }
  return bd < 6 ? best : null;
}

/** 找一个离目标 (tx,tz) 约 dist 米、且不压在别的物件里的落脚点。
 *  世界有 6000 件物件，直接落到「目标 + 3.4m」很容易正好站在另一件物件里，
 *  实测就会出现「被一块碑贴脸挡住整个视野」。绕一圈挑最空的点。 */
function findClearSpot(tx, tz, dist, zoneName) {
  const avoid = 1.2;
  // 只在这一圈里挑「不压物件」的点，并且优先挑 z 方向偏南（相机面向 -z，正好看着目标）。
  // 第一版允许整圈任意方位，结果经常站在目标背后，画面里根本看不到它。
  let best = null, bestScore = -Infinity;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const x = tx + Math.cos(a) * dist;
    const z = tz + Math.sin(a) * dist;
    let clear = Infinity;
    for (const e of entities) {
      if (!e.group.visible) continue;
      // 只避让「同一个街区」的物件：跨街区避让会把相机推到几百米外的碑林里
      if (zoneName && e.item.zone !== zoneName) continue;
      const d = Math.hypot(e.item.x - x, e.item.z - z);
      if (d < clear) clear = d;
    }
    // 站在目标南侧（z 更大）时，相机朝 -z 就能看到目标；偏离南侧越多扣分越多
    const southBias = (z - tz) / dist;         // -1..1
    const score = Math.min(clear, 5) * 10 + southBias * 8;
    if (clear > avoid && score > bestScore) { bestScore = score; best = { x, z }; }
  }
  return best || { x: tx, z: tz + dist };
}

function pickGround(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObject(terrainMesh, false);
  if (hits.length) return { x: hits[0].point.x, z: hits[0].point.z };
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pt = new THREE.Vector3();
  if (!ray.ray.intersectPlane(plane, pt)) return null;
  return { x: pt.x, z: pt.z };
}

/* ============================ 物件面板 ============================ */
async function openEntity(rec) {
  if (!rec) return;
  S.activeWord = rec.word;
  closeReview();
  $('entityPanel').hidden = false;
  const it = rec.item;
  $('entWord').textContent = it.word;
  $('entWhere').textContent = `${it.zone} · ${typeLabel(it.spec.type)}`;
  $('entGloss').textContent = [it.phonetic, it.gloss].filter(Boolean).join('  ');
  $('entSpec').textContent = it.spec.caption || '';
  $('mnemonicInput').value = '';
  $('mnemonicCount').textContent = '0 / 300';
  $('slotRoute').textContent = '';
  $('candBox').hidden = true;
  $('candBox').innerHTML = '';
  $('imgPreview').hidden = true;
  $('imgPreview').removeAttribute('src');
  $('btnMesh').hidden = true;
  $('imgMsg').textContent = '';
  $('entMsg').textContent = '';
  try {
    const data = await api('/api/palace/note?word=' + encodeURIComponent(rec.word));
    S.notes[rec.word] = data.note;
    if (data.note) {
      $('mnemonicInput').value = data.note.mnemonic || '';
      $('mnemonicCount').textContent = `${$('mnemonicInput').value.length} / 300`;
      $('slotRoute').textContent = routeLabel(data.note.route);
      if (data.note.imageUrl) {
        $('imgPreview').src = data.note.imageUrl;
        $('imgPreview').hidden = false;
        $('btnMesh').hidden = false;
        $('btnMesh').textContent = data.note.meshReady ? '已立成 3D · 收起' : '立成 3D';
        $('imgMsg').textContent = data.note.meshReady ? '这块浮雕已经立在物件旁了。' : '图有了，点「立成 3D」把它立到物件旁。';
      }
    }
  } catch (e) {
    $('entMsg').textContent = '读取联想失败：' + e.message;
  }
}

function closeEntity() {
  S.activeWord = null;
  $('entityPanel').hidden = true;
}

function typeLabel(t) {
  return { entity: '实体物件', animation: '动作定格', material: '材质 / 性状', relation: '空间关系', connector: '连接器', billboard: '隐喻塔', plaque: '石碑' }[t] || '物件';
}

function routeLabel(r) {
  return { origin: '词源', sound: '谐音', scene: '画面' }[r] || '';
}

async function saveMnemonic() {
  const word = S.activeWord;
  if (!word) return;
  const text = $('mnemonicInput').value.trim();
  try {
    const data = await api('/api/palace/note', { method: 'POST', body: JSON.stringify({ word, mnemonic: text }) });
    S.notes[word] = data.note;
    if (data.note && data.note.mnemonic) S.annotated.add(word); else S.annotated.delete(word);
    refreshAnnotatedFlag(word);
    S.stats = data.stats || S.stats;
    updateHud();
    $('entMsg').textContent = '已保存';
  } catch (e) {
    $('entMsg').textContent = '保存失败：' + e.message;
  }
}

/** 写完联想后，物件旁那面小旗要立刻出现 / 消失。
 *  v5.1 只处理了「移除」，插旗得刷新页面才看得见——写了联想却没反馈，用户会以为没生效。 */
function refreshAnnotatedFlag(word) {
  const rec = S.meshes.get(word);
  if (!rec) return;
  const has = S.annotated.has(word);
  const existing = rec.group.children.filter(c => c.userData.flag);
  if (has && !existing.length) addFlag(rec.group, rec.height);
  else if (!has && existing.length) existing.forEach(c => rec.group.remove(c));
}

async function generateCandidates() {
  const word = S.activeWord;
  if (!word) return;
  const box = $('candBox');
  const btn = $('btnGenCand');
  btn.disabled = true;
  btn.textContent = '生成中…';
  try {
    const data = await api('/api/palace/mnemonic', { method: 'POST', body: JSON.stringify({ word }) });
    box.hidden = false;
    box.innerHTML = '';
    if (!data.ok) {
      const d = document.createElement('div');
      d.className = 'msg';
      d.textContent = data.reason === 'no_llm' ? '还没配置 AI 服务商，先自己想一条也行。' : '这次没生成出来，可以再点一次。';
      box.appendChild(d);
      return;
    }
    data.candidates.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cand';
      const route = document.createElement('span');
      route.className = 'cand-route';
      route.textContent = routeLabel(c.route) || '候选';
      b.appendChild(route);
      b.appendChild(document.createTextNode(c.text));
      if (c.hook) {
        const h = document.createElement('span');
        h.className = 'cand-hook';
        h.textContent = '钩住：' + c.hook;
        b.appendChild(h);
      }
      b.addEventListener('click', () => {
        $('mnemonicInput').value = c.text;
        $('mnemonicCount').textContent = `${c.text.length} / 300`;
        $('slotRoute').textContent = routeLabel(c.route);
        $('mnemonicInput').focus();
      });
      box.appendChild(b);
    });
  } catch (e) {
    box.hidden = false;
    box.innerHTML = '';
    const d = document.createElement('div');
    d.className = 'msg';
    d.textContent = '生成失败：' + e.message;
    box.appendChild(d);
  } finally {
    btn.disabled = false;
    btn.textContent = 'AI 出 3 条候选';
  }
}

async function generateEntityImage() {
  const word = S.activeWord;
  if (!word) return;
  const mnemonic = $('mnemonicInput').value.trim();
  if (!mnemonic) { $('imgMsg').textContent = '先写下你为这个词想的画面，再让 AI 画——它只画你写的那句。'; return; }
  const btn = $('btnGenImage');
  btn.disabled = true;
  btn.textContent = '画图中…';
  $('imgMsg').textContent = '正在渲染，通常十几秒…';
  try {
    const style = $('imgStyle') ? $('imgStyle').value : 'ink';
    const data = await api('/api/palace/image', { method: 'POST', body: JSON.stringify({ word, mnemonic, style }) });
    S.notes[word] = data.note;
    $('imgPreview').src = data.note.imageUrl;
    $('imgPreview').hidden = false;
    $('btnMesh').hidden = false;
    $('btnMesh').textContent = '立成 3D';
    $('imgMsg').textContent = '图出来了。确认像你写的那句，再点「立成 3D」。';
    S.annotated.add(word);
    S.stats = { ...S.stats, annotated: S.annotated.size };
    updateHud();
  } catch (e) {
    $('imgMsg').textContent = '画图失败：' + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = '重画一张';
  }
}

async function toggleMesh() {
  const word = S.activeWord;
  if (!word) return;
  const cur = S.notes[word];
  const want = !(cur && cur.meshReady);
  try {
    const data = await api('/api/palace/mesh', { method: 'POST', body: JSON.stringify({ word, meshReady: want }) });
    S.notes[word] = data.note;
    $('btnMesh').textContent = want ? '已立成 3D · 收起' : '立成 3D';
    $('imgMsg').textContent = want ? '立起来了——就在物件旁边。' : '已收起浮雕。';
    const rec = S.meshes.get(word);
    if (rec) { rebuildRelief(rec); }
  } catch (e) {
    $('imgMsg').textContent = '操作失败：' + e.message;
  }
}

function rebuildRelief(rec) {
  if (rec.relief) { rec.group.remove(rec.relief); rec.relief = null; }
  const note = S.notes[rec.word];
  if (note && note.imageUrl && note.meshReady) {
    rec.relief = buildRelief(note.imageUrl, rec.height);
    rec.group.add(rec.relief);
    S.imagePanels.push({ word: rec.word, group: rec.relief });
  }
}

/** 图片 → 3D：用图片亮度做顶点位移，生成真正起伏的浮雕 */
function buildRelief(url, h) {
  const size = 1.7;
  const seg = 40;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  const material = new THREE.MeshStandardMaterial({ color: 0xf3ece0, roughness: 0.82, metalness: 0.06, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, material);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(size + 0.14, size + 0.14, 0.07), mat(0x7a5a3e));
  frame.position.z = -0.05;
  const g = new THREE.Group();
  g.add(frame); g.add(mesh);
  g.position.set(1.35, h * 0.5 + 0.7, 0.2);
  g.userData.billboard = true;
  const loader = new THREE.TextureLoader();
  loader.load(url, (tex) => { tex.colorSpace = THREE.SRGBColorSpace; material.map = tex; material.color.set(0xffffff); material.needsUpdate = true; });
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 96;
      const c2 = cv.getContext('2d');
      c2.drawImage(img, 0, 0, 96, 96);
      const data = c2.getImageData(0, 0, 96, 96).data;
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const u = clamp(pos.getX(i) / size + 0.5, 0, 1);
        const v = clamp(pos.getY(i) / size + 0.5, 0, 1);
        const px = Math.min(95, Math.round(u * 95));
        const py = Math.min(95, Math.round((1 - v) * 95));
        const idx = (py * 96 + px) * 4;
        const lum = (data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114) / 255;
        pos.setZ(i, lum * lum * 0.4);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      g.userData.relief = true;
    } catch { /* 拿不到像素就保留平面 */ }
  };
  img.src = url;
  return g;
}

/* ============================ 复习 ============================ */
function startReview() {
  if (!entities.length) {
    $('doneBox').hidden = false;
    $('doneTitle').textContent = '这个世界还在铺开';
    $('doneSub').textContent = '先走两步，让附近的物件载入；再按 R 开始复习。';
    return;
  }
  // 优先复习「写过联想」的词；没有就复习最近的一批
  let pool = entities.filter(e => S.annotated.has(e.word));
  if (!pool.length) {
    const cx = S.cam.x, cz = S.cam.z;
    pool = [...entities].sort((a, b) => Math.hypot(a.item.x - cx, a.item.z - cz) - Math.hypot(b.item.x - cx, b.item.z - cz)).slice(0, 20);
  }
  S.reviewQueue = pool.map(e => e.word);
  S.reviewIdx = 0;
  S.reviewLog = [];
  S.reviewOpen = true;
  S.mapMode = false;
  S.activeWord = null;
  $('entityPanel').hidden = true;
  $('reviewPanel').hidden = false;
  showReviewStep();
}

function currentReviewRec() {
  const w = S.reviewQueue[S.reviewIdx];
  return w ? S.meshes.get(w) : null;
}

function moveTo(rec) {
  const dx = S.cam.x - rec.item.x, dz = S.cam.z - rec.item.z;
  const d = Math.hypot(dx, dz) || 1;
  const back = 3.2;
  const toX = rec.item.x + (dx / d) * back;
  const toZ = rec.item.z + (dz / d) * back;
  S.tween = {
    fromX: S.cam.x, fromZ: S.cam.z, fromYaw: S.cam.yaw, fromPitch: S.cam.pitch,
    toX, toZ,
    toYaw: Math.atan2(-(rec.item.x - toX), -(rec.item.z - toZ)),
    toPitch: -0.05,
    t0: performance.now(), dur: 640,
  };
}

function showReviewStep() {
  const rec = currentReviewRec();
  if (!rec) return finishReview();
  S.revealed = false;
  S.reviewStartedAt = performance.now();
  moveTo(rec);
  $('rvWord').textContent = rec.word;
  $('rvWhere').textContent = `${rec.item.zone} · ${typeLabel(rec.item.spec.type)}`;
  $('rvProgress').textContent = `${S.reviewIdx + 1} / ${S.reviewQueue.length}`;
  $('rvCue').textContent = '看清这个物件，先在心里回想它是什么词。';
  $('rvReveal').hidden = true;
  $('rvGrades').hidden = true;
  $('btnReveal').hidden = false;
  $('rvFoot').textContent = '';
}

function revealAnswer() {
  const rec = currentReviewRec();
  if (!rec || S.revealed) return;
  S.revealed = true;
  $('rvWord').textContent = rec.word;
  $('rvGloss').textContent = [rec.item.phonetic, rec.item.gloss].filter(Boolean).join('  ');
  const note = S.notes[rec.word];
  $('rvMnemonic').textContent = (note && note.mnemonic) || '（这个词还没写联想）';
  $('rvReveal').hidden = false;
  $('btnReveal').hidden = true;
  $('rvGrades').hidden = false;
  $('rvFoot').textContent = '想得起来 → 顺畅；想起来了但很费劲 → 费劲；想不起来 → 会排到明天再考。';
}

function gradeCurrent(grade) {
  const rec = currentReviewRec();
  if (!rec) return;
  const elapsed = Math.round(performance.now() - S.reviewStartedAt);
  S.reviewLog.push({ word: rec.word, grade, startedAt: new Date(Date.now() - elapsed).toISOString(), durationMs: elapsed });
  S.reviewIdx += 1;
  showReviewStep();
}

async function finishReview() {
  const items = S.reviewLog.slice();
  S.reviewOpen = false;
  $('reviewPanel').hidden = true;
  if (!items.length) { $('doneBox').hidden = false; $('doneTitle').textContent = '这一轮没记分'; $('doneSub').textContent = ''; return; }
  try {
    const data = await api('/api/palace/settle', { method: 'POST', body: JSON.stringify({ items, mode: 'review' }) });
    const again = items.filter(i => i.grade === 'again').length;
    const hard = items.filter(i => i.grade === 'hard').length;
    const good = items.filter(i => i.grade === 'good').length;
    $('doneBox').hidden = false;
    $('doneTitle').textContent = '这一轮复习完成';
    $('doneSub').textContent = `共 ${items.length} 个词：顺畅 ${good} · 费劲 ${hard} · 想不起来 ${again}\n`
      + (again ? '想不起来的词明天会回到复习队列，错题本也会记一笔。' : '全部想起来了，明天按记忆节奏再见。');
    await loadState();
  } catch (e) {
    $('doneBox').hidden = false;
    $('doneTitle').textContent = '成绩没记上';
    $('doneSub').textContent = e.message;
  }
}

function closeReview() { S.reviewOpen = false; $('reviewPanel').hidden = true; }

/* ============================ 鸟瞰 ============================ */
function toggleMap() {
  S.mapMode = !S.mapMode;
  $('mapBar').hidden = !S.mapMode;
  if (S.mapMode) {
    closeEntity();
    S.walkTarget = null;
    S.tween = null;
    $('mapStat').textContent = `${S.stats.annotated} / ${S.stats.words} 词已写联想 · ${S.stats.due} 词到期`;
    renderMapDistricts();
  }
}

function renderMapDistricts() {
  const box = $('mapZones');
  if (!box || box.dataset.ready === '1') return;
  box.dataset.ready = '1';
  const seen = new Set();
  for (const z of S.zones) {
    if (seen.has(z.cluster)) continue;
    seen.add(z.cluster);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill zone-pill';
    b.textContent = `${z.cluster}（${S.zones.filter(x => x.cluster === z.cluster).reduce((a, c) => a + c.count, 0)}）`;
    b.addEventListener('click', () => {
      S.cam.x = z.x; S.cam.z = z.z + 12;
      S.cam.y = groundY(S.cam.x, S.cam.z);
      S.cam.yaw = Math.PI;
      S.mapMode = false;
      $('mapBar').hidden = true;
      toastLine('已落在「' + z.cluster + '」');
    });
    box.appendChild(b);
  }
}

function mapTeleport(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pt = new THREE.Vector3();
  if (!ray.ray.intersectPlane(plane, pt)) return;
  S.cam.x = pt.x; S.cam.z = pt.z;
  S.cam.y = groundY(pt.x, pt.z);
  S.cam.pitch = -0.04;
  S.mapMode = false;
  $('mapBar').hidden = true;
  toastLine('已落地');
}

/* ============================ 输入 ============================ */
function bindInput() {
  const el = renderer.domElement;

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const k = e.key.toLowerCase();
    if (e.key === 'Shift') S.running = true;
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      const map = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd' };
      S.keys.add(map[k] || k);
      S.walkTarget = null; S.tween = null;
      e.preventDefault();
      return;
    }
    if (k === 'e') {
      const rec = entityInSight();
      if (rec) openEntity(rec); else if (!S.reviewOpen) closeEntity();
      e.preventDefault();
    } else if (k === 'r') {
      if (!S.reviewOpen) startReview();
      e.preventDefault();
    } else if (k === 'm') { toggleMap(); e.preventDefault(); }
    else if (k === 'v') {
      S.labelsMode = S.labelsMode === 'word' ? 'none' : 'word';
      toastLine(S.labelsMode === 'word' ? '显示词牌' : '隐藏词牌');
      e.preventDefault();
    } else if (k === 'escape') {
      if (S.mapMode) { S.mapMode = false; $('mapBar').hidden = true; }
      closeEntity(); closeReview();
      $('helpBox').hidden = true; $('doneBox').hidden = true;
      e.preventDefault();
    }
  });

  window.addEventListener('keyup', (e) => {
    const map = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd' };
    if (e.key.toLowerCase() === 'shift') S.running = false;
    S.keys.delete(map[e.key.toLowerCase()] || e.key.toLowerCase());
  });

  el.addEventListener('click', (ev) => {
    if (S.dragMoved) { S.dragMoved = false; return; }
    if (S.mapMode) { mapTeleport(ev); return; }
    if (S.reviewOpen || !$('entityPanel').hidden) return;
    const rec = pickEntityAt(ev);
    if (rec) { openEntity(rec); return; }
    const near = entityInSight();
    if (near) { openEntity(near); return; }
    const hit = pickGround(ev);
    if (hit) { S.walkTarget = hit; S.tween = null; return; }
    if (S.canLock && !S.locked) requestLock();
  });

  document.addEventListener('pointerlockchange', () => {
    S.locked = document.pointerLockElement === el;
    $('cross').hidden = !S.locked;
    $('lockHint').hidden = S.locked || !S.canLock;
  });

  document.addEventListener('mousemove', (e) => {
    if (S.mapMode) return;
    if (S.locked) {
      S.cam.yaw -= e.movementX * 0.0022;
      S.cam.pitch = clamp(S.cam.pitch - e.movementY * 0.0022, -1.35, 1.35);
    } else if (S.dragging) {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) S.dragMoved = true;
      S.cam.yaw -= e.movementX * TURN_DRAG;
      S.cam.pitch = clamp(S.cam.pitch - e.movementY * TURN_DRAG, -1.35, 1.35);
    }
  });

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && !S.locked) { S.dragging = true; S.dragMoved = false; }
  });
  window.addEventListener('pointerup', () => { S.dragging = false; });

  let tx = 0, ty = 0, moved = false;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    tx = e.touches[0].clientX; ty = e.touches[0].clientY; moved = false;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
    S.cam.yaw -= dx * 0.004;
    S.cam.pitch = clamp(S.cam.pitch - dy * 0.004, -1.35, 1.35);
    tx = t.clientX; ty = t.clientY;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (moved) return;
    const t = e.changedTouches && e.changedTouches[0];
    if (S.mapMode) { if (t) mapTeleport(t); return; }
    if (t) { const rec = pickEntityAt(t); if (rec) { openEntity(rec); return; } }
    const near = entityInSight();
    if (near) { openEntity(near); return; }
    if (t) { const hit = pickGround(t); if (hit) { S.walkTarget = hit; S.tween = null; } }
  }, { passive: true });
}

async function requestLock() {
  try {
    const p = renderer.domElement.requestPointerLock();
    if (p && typeof p.then === 'function') await p;
  } catch {
    S.canLock = false;
    $('lockHint').hidden = true;
  }
}

/* ============================ 主循环 ============================ */
function tick() {
  // 移动按**真实经过时间**积分：低帧率时每帧 dt 变大、步长同比变大，
  // 总位移仍等于 SPEED×秒数。旧版靠每帧固定 dt 累加，headless 15fps 下
  // 按 W 4 秒只走 6m（应为 19m），门禁因此判「走不开」。
  // 上限 0.25 只防「切后台回来一帧跳很远」。
  const rawDt = clock.getDelta();
  // 移动用 rawDt（最多 1s，仅防切后台跳远）；渲染/插值用封顶 0.25 的 dt。
  // 实测 headless 约 1.5fps：rawDt≈0.6s，若两者共用 0.25 上限，
  // 按 W 4 秒只走 6m（应为 19m）——「走不开」就是这么来的。
  const dt = Math.min(rawDt, 0.25);
  stepMove(Math.min(rawDt, 1.0), dt);
  applyCamera();
  streamWorld();
  // 地标按视距按需补建（几何大，走进一片再建一片）
  if (S.landmarkZones.size < S.zones.length) buildNearbyLandmarks();
  // 云在天上慢慢飘；水面起伏靠一张极低频的位移（省掉反射开销）
  if (sky) sky.tick(dt);
  if (waterMesh) waterMesh.position.y = WATER_LEVEL + Math.sin(clock.elapsedTime * 0.55) * 0.045;
  // 浮雕面板永远正面朝人
  for (const p of S.imagePanels) {
    if (p.group && p.group.parent) p.group.rotation.y = Math.atan2(S.cam.x - p.group.getWorldPosition(new THREE.Vector3()).x, S.cam.z - p.group.getWorldPosition(new THREE.Vector3()).z);
  }

  if (!S.mapMode) {
    const near = entityInSight();
    if (near && !S.reviewOpen && $('entityPanel').hidden) {
      $('proximity').hidden = false;
      $('proxWord').textContent = near.word;
      $('proxLabel').textContent = near.item.spec.caption || '';
    } else $('proximity').hidden = true;
    // 最近物件 + 当前街区
    let best = null, bd = Infinity;
    for (const e of entities) {
      if (!e.group.visible) continue;
      const d = e.dist === undefined ? Math.hypot(e.item.x - S.cam.x, e.item.z - S.cam.z) : e.dist;
      if (d < bd) { bd = d; best = e; }
    }
    S.nearest = best ? { word: best.word, d: bd, zone: best.item.zone } : null;
    if (best) $('hudNear').textContent = `最近 ${best.word} ${bd.toFixed(0)}m`;
    if (best && $('hudRoom').textContent !== best.item.zone) $('hudRoom').textContent = best.item.zone;
  }

  frameCount++;
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

let frameCount = 0;

/* ============================ 启动 ============================ */
async function boot() {
  try {
    initThree();
    bindInput();
    await loadState();

    // 世界基础：天空、光、地形、远山、道路、街区底座与散布
    sky = buildSky(scene);
    terrainMesh = buildTerrain(scene, groundY, S.zones, { waterLevel: WATER_LEVEL });
    waterMesh = terrainMesh.water;
    buildFarHills(scene, groundY);
    buildRoads(scene, S.zones, groundY);
    decor = scatterDecor(scene, groundY, S.zones, nearAnyItem);

    // 出生点：正对世界中心，一条路从脚下延伸出去
    S.cam.x = 6; S.cam.z = 96;   // 站在世界南侧的坡上：一眼能看到远山、道路与整片街区
    S.cam.y = groundY(S.cam.x, S.cam.z);
    S.cam.yaw = Math.PI;         // 朝 -z（世界中心在南边视线里）
    S.cam.pitch = -0.03;
    // 门柱放在出生点**背后**（z 更大是南），人朝 -z 看世界，抬头不会撞到一根横梁
    buildGate(scene, groundY, 4, S.cam.z + 7, 0);
    applyCamera();

    // 街区地标：先只建近处的，走远了再补——地标几何比物件大，不能一次全建
    buildNearbyLandmarks();

    await loadZone(S.zones[0] ? S.zones[0].name : '山野');
    // 附近几片一起预载
    const near = [...S.zones]
      .sort((a, b) => Math.hypot(a.x - S.cam.x, a.z - S.cam.z) - Math.hypot(b.x - S.cam.x, b.z - S.cam.z))
      .slice(0, 6);
    for (const z of near) loadZone(z.name);

    S.canLock = hasSecureContext();
    $('boot').hidden = true;
    $('hud').hidden = false;
    if (!S.canLock) {
      $('lockHintText').textContent = '当前是 HTTP：拖动画面转头，点地面走过去。';
      $('btnLock').hidden = true;
      $('lockHint').hidden = false;
    } else {
      $('lockHintText').textContent = '点一下画面进入第一人称（也可直接拖动）';
      $('btnLock').hidden = false;
      $('lockHint').hidden = false;
    }
    S.booted = true;
    if (!S.annotated.size) $('helpBox').hidden = false;
    requestAnimationFrame(() => { clock.start(); tick(); });
    try {
      if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'palace:ready', stats: S.stats }, location.origin);
    } catch { /* 忽略 */ }
  } catch (e) {
    $('bootMsg').textContent = e.message === 'UNAUTHORIZED'
      ? '登录已过期，请回到主站重新登录后再打开宫殿。'
      : ('打开失败：' + e.message);
  }
}

/** 判断一个坐标附近有没有物件（散布装饰要避开它们） */
function nearAnyItem(x, z, r) {
  const r2 = r * r;
  for (const e of entities) {
    const dx = e.item.x - x, dz = e.item.z - z;
    if (dx * dx + dz * dz < r2) return true;
  }
  return false;
}

/** 只给「走进视距」的街区立地标：地标几何比物件大一个量级，一次全建会卡首屏 */
const landmarkPending = new Set();
function buildNearbyLandmarks() {
  for (const z of S.zones) {
    if (S.landmarkZones.has(z.name) || landmarkPending.has(z.name)) continue;
    const d = Math.hypot(z.x - S.cam.x, z.z - S.cam.z);
    if (d > LANDMARK_DIST + z.r) continue;
    landmarkPending.add(z.name);
    // 放到下一个宏任务里，避免一帧内建太多
    setTimeout(() => {
      let ok = false;
      try {
        const lm = buildLandmark(landmarkGroup, z, groundY);
        if (lm) {
          lm.zone = z.name;
          lm.mesh.position.y = groundY(lm.x, lm.z);
          landmarks.push(lm);
          pushItemsAwayFrom(lm);
          ok = true;
        }
      } catch (err) {
        console.warn('landmark failed', z.name, err.message);
      } finally {
        // 成功才记「已建」；失败（造型函数缺件）必须能被下一帧重试，
        // 否则一次异常就把这个街区永久标成完成——和 v5.1 那个 loadZone 的坑一模一样。
        if (ok) S.landmarkZones.add(z.name);
        landmarkPending.delete(z.name);
      }
    }, 0);
  }
}

/** 地标脚下清空：把落在它半径内的物件沿径向推开，避免「钟楼里埋着一只桶」 */
function pushItemsAwayFrom(lm) {
  if (!lm || !lm.radius) return;
  for (const e of entities) {
    const dx = e.item.x - lm.x, dz = e.item.z - lm.z;
    const d = Math.hypot(dx, dz);
    if (d > lm.radius || d < 0.01) continue;
    const push = (lm.radius - d) + 0.6;
    e.item.x += (dx / d) * push;
    e.item.z += (dz / d) * push;
    e.group.position.set(e.item.x, groundY(e.item.x, e.item.z), e.item.z);
  }
}
function toastLine(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastLine._t);
  toastLine._t = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ============================ 界面事件 ============================ */
function bindUI() {
  $('entClose').addEventListener('click', closeEntity);
  $('btnSaveMnemonic').addEventListener('click', saveMnemonic);
  $('btnGenCand').addEventListener('click', generateCandidates);
  $('btnGenImage').addEventListener('click', generateEntityImage);
  $('btnMesh').addEventListener('click', toggleMesh);
  $('mnemonicInput').addEventListener('input', () => {
    $('mnemonicCount').textContent = `${$('mnemonicInput').value.length} / 300`;
  });
  $('btnReview').addEventListener('click', () => { if (!S.reviewOpen) startReview(); });
  $('btnReveal').addEventListener('click', revealAnswer);
  $('rvQuit').addEventListener('click', closeReview);
  document.querySelectorAll('#rvGrades .grade').forEach(b => b.addEventListener('click', () => gradeCurrent(b.dataset.grade)));
  $('btnHelp').addEventListener('click', () => { $('helpBox').hidden = false; });
  $('btnHelpClose').addEventListener('click', () => { $('helpBox').hidden = true; });
  $('btnDoneBack').addEventListener('click', () => { $('doneBox').hidden = true; });
  $('btnLock').addEventListener('click', requestLock);
  $('btnMap').addEventListener('click', toggleMap);
  $('btnMapExit').addEventListener('click', () => { S.mapMode = false; $('mapBar').hidden = true; });

  $('btnFind').addEventListener('click', doFind);
  $('findInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) doFind(); });
  // 帮助遮罩会挡住顶部搜索框的点击（实测点不到「带我去」）：
  // 一碰搜索框就收起帮助，别让一个说明层拦住功能。
  $('findInput').addEventListener('focus', () => { $('helpBox').hidden = true; });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && S.reviewOpen && !S.revealed) {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      revealAnswer();
      e.preventDefault();
    }
  });

  window.addEventListener('message', (ev) => {
    if (ev.origin !== location.origin) return;
    const d = ev.data || {};
    if (d.type === 'palace:command' && d.command === 'review') startReview();
  });
}

/** 「带我去这个词」：查词落在哪个区，直接落过去并打开它 */
async function doFind() {
  const q = $('findInput').value.trim();
  if (!q) return;
  try {
    const data = await api('/api/palace/find?q=' + encodeURIComponent(q));
    const hit = data.exact || (data.prefix && data.prefix[0]);
    if (!hit) { toastLine('世界里没有这个词'); return; }
    await loadZone(hit.zone);
    // 物件可能还没建出来（街区是异步拉的）：再等一小会儿，仍没有就补拉一次
    for (let i = 0; i < 40 && !S.meshes.has(hit.word); i++) await new Promise(r => setTimeout(r, 100));
    if (!S.meshes.has(hit.word)) await loadZone(hit.zone);
    for (let i = 0; i < 40 && !S.meshes.has(hit.word); i++) await new Promise(r => setTimeout(r, 100));
    // 落点要退到一个空处：直接落在 (x, z+3.4) 可能正站在别的物件里（实测被一块碑贴脸挡住）
    const spot = findClearSpot(hit.x, hit.z, 3.6, hit.zone);
    S.cam.x = spot.x; S.cam.z = spot.z;
    S.cam.y = groundY(S.cam.x, S.cam.z);
    S.cam.yaw = Math.atan2(-(hit.x - S.cam.x), -(hit.z - S.cam.z));
    S.mapMode = false;
    const rec = S.meshes.get(hit.word);
    if (rec) openEntity(rec);
    toastLine('已到「' + hit.word + '」');
  } catch (e) {
    toastLine(e.message);
  }
}

bindUI();
boot();

/* 只读调试探针 */
window.__palaceProbe = {
  ready: () => S.booted && !!terrainMesh && $('boot').hidden === true,
  /* 造型自检：这件物件的几何指纹（顶点数 + 包围盒），用来证明「斧不是桶」。
   * 门禁直接比较不同 kind 的指纹，而不是读源码字符串。 */
  shapeFingerprint: (word) => {
    const rec = S.meshes.get(word);
    if (!rec) return null;
    const mesh = rec.group.children.find(c => c.isMesh && !c.userData.flag);
    if (!mesh) return null;
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    return {
      word,
      verts: pos.count,
      size: [+(bb.max.x - bb.min.x).toFixed(3), +(bb.max.y - bb.min.y).toFixed(3), +(bb.max.z - bb.min.z).toFixed(3)],
      height: +(rec.height || 0).toFixed(3),
    };
  },
  /* 词牌的尺寸策略：尺寸衰减必须关掉，且 scale 要落在屏幕量级（< 0.2 NDC） */
  labelStyle: () => {
    for (const e of entities) {
      if (!e.label) continue;
      const m = e.label.material;
      return { sizeAttenuation: !!m.sizeAttenuation, scale: [+e.label.scale.x.toFixed(4), +e.label.scale.y.toFixed(4)] };
    }
    return null;
  },
  /* 地形起伏：在**整个可达世界**采样（不是写死的 5 个点——那 5 个点可能在街区压平区里） */
  terrainRelief: () => {
    let min = Infinity, max = -Infinity;
    for (let x = -200; x <= 200; x += 13) {
      for (let z = -200; z <= 200; z += 13) {
        const y = groundY(x, z);
        if (y < min) min = y;
        if (y > max) max = y;
      }
    }
    return +(max - min).toFixed(2);
  },
  cam: () => ({ x: S.cam.x, z: S.cam.z, y: S.cam.y, yaw: S.cam.yaw, pitch: S.cam.pitch }),
  stats: () => S.stats,
  zones: () => S.zones.map(z => ({ name: z.name, cluster: z.cluster, count: z.count, x: z.x, z: z.z })),
  loadedZones: () => [...S.loadedZones],
  entityCount: () => entities.length,
  visibleCount: () => entities.filter(e => e.group.visible).length,
  panelOpen: () => $('entityPanel').hidden === false,
  activeWord: () => S.activeWord,
  reviewOpen: () => S.reviewOpen,
  doneBoxOpen: () => $('doneBox').hidden === false,
  mapOpen: () => S.mapMode,
  labelsMode: () => S.labelsMode,
  annotated: () => [...S.annotated],
  reliefBuilt: () => entities.filter(e => e.relief && e.relief.userData.relief).length,
  groundY: (x, z) => groundY(x, z),
  // 某片区里前 N 个物件的屏幕坐标（门禁用：精确点击）
  screenOf: (word) => {
    const rec = S.meshes.get(word);
    if (!rec) return null;
    const v = new THREE.Vector3(rec.item.x, groundY(rec.item.x, rec.item.z) + rec.height * 0.6, rec.item.z).project(camera);
    return {
      word, x: Math.round((v.x * 0.5 + 0.5) * window.innerWidth),
      y: Math.round((-v.y * 0.5 + 0.5) * window.innerHeight), inFront: v.z < 1,
    };
  },
  nearestWord: () => (S.nearest ? S.nearest.word : null),
  // 地形样本：证明不是平地
  terrainSample: () => {
    const pts = [[0, 0], [80, 40], [-80, -40], [4, 10], [-120, 60]];
    return pts.map(([x, z]) => ({ x, z, y: Number(groundY(x, z).toFixed(2)) }));
  },
  // 每个物件的 spec：门禁用来看「牛是不是真的是牛」
  specOf: (word) => {
    const rec = S.meshes.get(word);
    return rec ? { word, spec: rec.item.spec, pos: rec.item.pos, zone: rec.item.zone, gloss: rec.item.gloss } : null;
  },
  /* —— v5.2 世界观感探针：门禁直接读这些数字，不靠截图「看着不一样」 —— */
  landmarks: () => landmarks.map(l => ({ zone: l.zone, x: l.x, z: l.z, h: l.height })),
  landmarkCount: () => landmarks.length,
  decor: () => (decor ? { tufts: decor.tufts.count, rocks: decor.rocks.count, trees: decor.trunks.count, pads: decor.pads.length } : null),
  // 每个物件是不是真的合并成 1 个 Mesh（旧版每件 10~20 个 Mesh）
  meshPerEntity: () => {
    let max = 0, sum = 0;
    for (const e of entities) {
      const n = e.group.children.filter(c => c.isMesh && !c.userData.flag).length;
      sum += n;
      if (n > max) max = n;
    }
    return { max, avg: entities.length ? +(sum / entities.length).toFixed(2) : 0 };
  },
  // 渲染开销：draw call / 三角形 / 帧数
  perf: () => ({
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    frames: frameCount,
    exposure: renderer.toneMappingExposure,
    toneMapping: renderer.toneMapping === THREE.ACESFilmicToneMapping,
  }),
  // 光照与天空是否真的建立了（不是「有光就算」）
  sceneParts: () => ({
    sky: !!sky, lights: !!lights, water: !!waterMesh, landmarkGroup: !!landmarkGroup,
    ocean: !!waterMesh, pads: decor ? decor.pads.length : 0,
  }),
  // 只读调试：摆相机（取景台与门禁的截图用，不参与游戏逻辑）
  setCam: (o) => {
    if (!o) return;
    if (typeof o.x === 'number') S.cam.x = o.x;
    if (typeof o.z === 'number') S.cam.z = o.z;
    if (typeof o.yaw === 'number') S.cam.yaw = o.yaw;
    if (typeof o.pitch === 'number') S.cam.pitch = o.pitch;
    S.cam.y = groundY(S.cam.x, S.cam.z);
    S.walkTarget = null; S.tween = null;
    applyCamera();
  },
};

/* 色调映射调试钩子（取景台用来扫参数；不参与游戏逻辑，也不改状态） */
window.__palaceThree = THREE;
window.__palaceTone = (mode, exposure) => {
  const map = {
    ACES: THREE.ACESFilmicToneMapping,
    AgX: THREE.AgXToneMapping,
    Linear: THREE.LinearToneMapping,
    Reinhard: THREE.ReinhardToneMapping,
  };
  if (map[mode] !== undefined) renderer.toneMapping = map[mode];
  if (typeof exposure === 'number') renderer.toneMappingExposure = exposure;
};

/* 可见性诊断：距离分桶 + 视锥判定。用来解释「已载 900 件但画面只看到 40 件」。 */
window.__palaceDistances = () => {
  const cx = S.cam.x, cz = S.cam.z;
  const buckets = [0, 10, 20, 30, 45, 60, 92, 140, 220, Infinity];
  const hist = new Array(buckets.length - 1).fill(0);
  let inFrustum = 0;
  const frustum = new THREE.Frustum();
  const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(m);
  const v = new THREE.Vector3();
  for (const e of entities) {
    const d = Math.hypot(e.item.x - cx, e.item.z - cz);
    for (let i = 0; i < buckets.length - 1; i++) {
      if (d >= buckets[i] && d < buckets[i + 1]) { hist[i]++; break; }
    }
    if (!e.group.visible) continue;
    v.set(e.item.x, e.group.position.y + e.height * 0.5, e.item.z);
    if (frustum.containsPoint(v)) inFrustum++;
  }
  return { buckets: buckets.slice(0, -1), hist, inFrustum, viewDist: VIEW_DIST, labelDist: LABEL_DIST };
};

/* 单词记忆宫殿 · 3D 子应用（v5.1.0 · 物件就是单词）
 *
 * 为什么是「物件就是单词」而不是「编号 + 空槽位」：
 *  - v4.9 是房间 + 编号，v5.0 是开放世界但还是「编号飘在空地上」。用户明确指出：
 *    要的是一个装着**我要学的词**的开放世界，里面的物体都对应一个能联想的词。
 *  - 所以本版世界里**没有编号**：每块地、每棵树、每头牲口、每把斧、每座亭子，
 *    本身就是某个考纲词（考研 ∪ 六级，6045 个），词刻在物件上。
 *    走进去看到的是「牛」，不是「③」。
 *
 * 物件怎么长：服务端下发「实体规格书」（spec.type / spec.shape），
 * 这里是它的渲染器——animal 长成四足、tool 长成器物、building 长成屋宇、
 * animation 是定格的动作瞬间、material 是材质对比、relation 是空间关系装置。
 * 规格书由 scripts/palace-spec.cjs 离线生成，AI 只做增强，不参与地基。
 *
 * 为什么按区拉物件：6045 个物件的完整布局约 1.9MB。一次全塞给浏览器会卡；
 * 所以按街区（zone）分片拉，走远了再拉下一片，视距外的不渲染。
 */

import * as THREE from './vendor/three.module.min.js';

/* ============================ 常量 ============================ */
const EYE = 1.62;
const SPEED = 4.6;
const RUN_MULT = 2.0;
const TURN_DRAG = 0.0032;
const NEAR_DIST = 3.2;             // 「靠近提示」距离
const VIEW_DIST = 46;              // 视距：更远的物件不建网格
const SHARD_DIST = 72;             // 距这个距离内的街区才拉数据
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
};

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);

/* ============================ 地形 ============================ */
/** 世界地形高度（米）。街区中心压平，让物件有站立面。 */
function groundY(x, z) {
  let h =
    Math.sin(x * 0.031) * Math.cos(z * 0.028) * 2.4 +
    Math.sin((x + z) * 0.017) * 1.6 +
    Math.cos(x * 0.009 - z * 0.011) * 3.4;
  // 街区压平
  for (const zone of S.zones) {
    const d = Math.hypot(x - zone.x, z - zone.z);
    if (d > zone.r + 8) continue;
    const k = smooth(clamp(1 - d / (zone.r + 8), 0, 1));
    h = h * (1 - k * 0.9) + (zone.base || 0) * (k * 0.9);
  }
  return h;
}

function buildTerrain() {
  const R = 300;
  const geo = new THREE.PlaneGeometry(R * 2, R * 2, 200, 200);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0x7d9257);
  const cDry = new THREE.Color(0x9a9a60);
  const cEarth = new THREE.Color(0x7a6a50);
  const cRock = new THREE.Color(0x8d8677);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = -pos.getY(i);
    const h = groundY(x, z);
    pos.setZ(i, h);
    const hx = groundY(x + 1.5, z) - groundY(x - 1.5, z);
    const hz = groundY(x, z + 1.5) - groundY(x, z - 1.5);
    const slope = Math.min(1, Math.hypot(hx, hz) / 3.2);
    tmp.copy(cGrass).lerp(cDry, clamp((Math.sin(x * 0.05) * Math.cos(z * 0.04) + 1) / 2, 0, 1) * 0.5);
    tmp.lerp(cEarth, slope * 0.7);
    tmp.lerp(cRock, clamp((h - 5) / 4, 0, 1) * 0.5);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
  mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);
  return mesh;
}

function buildSky() {
  const cv = document.createElement('canvas');
  cv.width = 8; cv.height = 256;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#6f8fa8');
  grad.addColorStop(0.30, '#9db2be');
  grad.addColorStop(0.55, '#cfcec0');
  grad.addColorStop(0.75, '#e8d9c1');
  grad.addColorStop(1.0, '#c0a98c');
  g.fillStyle = grad; g.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(700, 32, 24),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false })
  ));
}

/* ============================ three 基础 ============================ */
let renderer, scene, camera, clock;
let terrainMesh = null;
let entityGroup, labelGroup;
const entities = [];        // {word, group, label, item, dist}
let hovered = null;

function hasSecureContext() {
  return (typeof window.isSecureContext === 'boolean')
    ? window.isSecureContext
    : (location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));
}

function initThree() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  $('stage').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc3c6bb, 0.0042);
  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.08, 900);

  clock = new THREE.Clock();
  scene.add(new THREE.HemisphereLight(0xf3ead8, 0x4d5340, 1.95));
  const sun = new THREE.DirectionalLight(0xffe9c4, 1.35);
  sun.position.set(60, 90, 30);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9fb4d8, 0.4);
  fill.position.set(-60, 40, -50);
  scene.add(fill);

  entityGroup = new THREE.Group();
  labelGroup = new THREE.Group();
  scene.add(entityGroup);
  scene.add(labelGroup);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

/* ============================ 造型工具 ============================ */
function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? 0.9, metalness: opts.metal ?? 0,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1,
    flatShading: !!opts.flat, transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
  });
}
function mbox(w, h, d, color, o = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, o));
  m.position.set(o.x || 0, o.y || 0, o.z || 0);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  return m;
}
function mcyl(rt, rb, h, color, o = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, o.seg || 10), mat(color, o));
  m.position.set(o.x || 0, o.y || 0, o.z || 0);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  return m;
}
function msph(r, color, o = {}) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, o.seg || 12, o.seg2 || 10), mat(color, o));
  m.position.set(o.x || 0, o.y || 0, o.z || 0);
  if (o.sx || o.sy || o.sz) m.scale.set(o.sx || 1, o.sy || 1, o.sz || 1);
  return m;
}
function mcone(r, h, color, o = {}) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, o.seg || 8), mat(color, o));
  m.position.set(o.x || 0, o.y || 0, o.z || 0);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  return m;
}

/* ============================ 物件造型（按 spec.shape） ============================
 * 这里不再有「编号」。每个 shape 对应一件看得懂的立体物，words 刻在它表面或头顶的牌子上。
 */

/** 走兽：躯干 + 颈 + 头 + 四条腿 + 尾，按词哈希在「牛羊鹿马」的体量之间变化。
 *  第一版是一个压扁的球+一个小球，从侧面看只是一坨棕色肉团，完全认不出是牛。 */
function shapeAnimal(g, s) {
  const h = (s && s._h) || 0;
  const hide = [0x8a6b4a, 0x6f5539, 0x9a7b58, 0x7a6448][h % 4];
  const dark = [0x5b4630, 0x4e3f2e, 0x6a5540, 0x54432f][h % 4];
  const sizeK = 0.85 + (h % 3) * 0.18;         // 体量变化
  const legH = 0.62 * sizeK;
  const bodyY = legH + 0.38 * sizeK;
  // 躯干：长椭球，沿 x 轴（头朝 +x）
  g.add(msph(0.52 * sizeK, hide, { y: bodyY, sx: 1.75, sy: 0.92, sz: 0.95 }));
  // 颈 + 头：向前上方伸出去，轮廓才像牲口
  g.add(mcyl(0.17 * sizeK, 0.24 * sizeK, 0.5 * sizeK, hide, { x: 0.72 * sizeK, y: bodyY + 0.28 * sizeK, rz: -0.55 }));
  g.add(msph(0.27 * sizeK, hide, { x: 1.02 * sizeK, y: bodyY + 0.5 * sizeK, sz: 0.92, sy: 0.9 }));
  // 口鼻
  g.add(msph(0.13 * sizeK, dark, { x: 1.24 * sizeK, y: bodyY + 0.42 * sizeK, sy: 0.8 }));
  // 耳
  for (const dz of [-0.18, 0.18]) g.add(mbox(0.1, 0.16, 0.04, hide, { x: 0.95 * sizeK, y: bodyY + 0.7 * sizeK, z: dz * sizeK, rz: 0.4 }));
  // 四条腿（前后两对）
  for (const dx of [-0.42, 0.4]) for (const dz of [-0.3, 0.3]) {
    g.add(mcyl(0.085 * sizeK, 0.075 * sizeK, legH, dark, { x: dx * sizeK, y: legH / 2, z: dz * sizeK }));
  }
  // 尾
  g.add(mcyl(0.05 * sizeK, 0.07 * sizeK, 0.5 * sizeK, dark, { x: -0.9 * sizeK, y: bodyY + 0.1 * sizeK, rz: 0.9 }));
  // 犄角（部分品种才有）
  if (h % 2 === 0) for (const dz of [-0.14, 0.14]) g.add(mcone(0.07 * sizeK, 0.22 * sizeK, 0xd8c7a8, { x: 0.98 * sizeK, y: bodyY + 0.78 * sizeK, z: dz * sizeK, rx: dz > 0 ? 0.3 : -0.3 }));
  return bodyY + 0.9 * sizeK;
}

function shapePlant(g, s) {
  const green = 0x4a6a45, trunk = 0x5b4630;
  g.add(mcyl(0.13, 0.22, 1.4, trunk, { y: 0.7 }));
  g.add(mcone(1.05, 1.7, green, { y: 1.85, flat: true }));
  g.add(mcone(0.82, 1.5, 0x557a4f, { y: 2.72, flat: true }));
  g.add(mcone(0.55, 1.2, 0x628a55, { y: 3.42, flat: true }));
  return 4.2;
}

function shapeFood(g, s) {
  g.add(mbox(1.0, 0.18, 0.8, 0x8a6b4a, { y: 0.55 }));                   // 摊板
  g.add(mcyl(0.34, 0.3, 0.42, 0xb5563c, { y: 0.86 }));                  // 果
  g.add(mcyl(0.26, 0.22, 0.34, 0xc99a4b, { x: 0.42, y: 0.82 }));
  g.add(mcyl(0.24, 0.2, 0.3, 0x7d8f5a, { x: -0.4, y: 0.8 }));
  for (const dx of [-0.42, 0.42]) g.add(mcyl(0.06, 0.07, 0.55, 0x6e5a42, { x: dx, y: 0.28 }));
  return 1.3;
}

function shapeBuilding(g, s) {
  const wall = 0xb9a98f, roof = 0x8a4a3a;
  g.add(mbox(2.0, 1.7, 1.7, wall, { y: 0.85 }));
  g.add(mbox(2.3, 0.16, 2.0, roof, { y: 1.78 }));
  g.add(mbox(2.0, 0.9, 1.4, roof, { y: 2.2, rz: 0.42, ry: Math.PI / 4 }));  // 坡顶
  g.add(mbox(0.42, 0.9, 0.06, 0x5b4630, { y: 0.45, z: 0.86 }));              // 门
  g.add(mbox(0.34, 0.34, 0.06, 0x9fc4d0, { x: -0.6, y: 1.2, z: 0.86, emissive: 0x6a8a96 }));
  return 2.9;
}

function shapeTool(g, s) {
  // 一把立起来的斧头（最典型的器物），其它器物按同构做
  g.add(mcyl(0.07, 0.09, 1.5, 0x7a5a3e, { y: 0.75 }));                  // 柄
  g.add(mbox(0.7, 0.5, 0.12, 0x9aa2a8, { x: 0.28, y: 1.5, metal: 0.55, rough: 0.35 }));  // 斧刃
  g.add(mbox(0.16, 0.42, 0.16, 0x7a5a3e, { y: 1.42 }));
  return 1.9;
}

function shapeVehicle(g, s) {
  g.add(mbox(1.5, 0.35, 2.8, 0x6b563f, { y: 0.4 }));                    // 船体
  g.add(mbox(1.7, 0.16, 3.0, 0x7d6448, { y: 0.62 }));
  for (const dx of [-0.76, 0.76]) g.add(mbox(0.12, 0.4, 2.9, 0x8a7154, { x: dx, y: 0.84 }));
  g.add(mcyl(0.05, 0.06, 2.2, 0x6e5a42, { y: 1.6 }));                    // 桅杆
  g.add(mbox(1.6, 1.1, 0.04, 0xd8cbb0, { x: 0.8, y: 2.0, rz: 0.05 }));   // 帆
  return 2.6;
}

function shapePerson(g, s) {
  const skin = 0xd8b08a, cloth = 0x6a7a8a;
  g.add(mcyl(0.18, 0.26, 0.9, cloth, { y: 0.95 }));                     // 身
  g.add(msph(0.22, skin, { y: 1.62 }));                                 // 头
  for (const dx of [-0.24, 0.24]) g.add(mcyl(0.07, 0.07, 0.7, cloth, { x: dx, y: 0.35 }));
  for (const dx of [-0.28, 0.28]) g.add(mcyl(0.06, 0.06, 0.62, skin, { x: dx, y: 1.05, rz: dx > 0 ? -0.25 : 0.25 }));
  return 2.1;
}

function shapeBody(g, s) {
  // 身体部位：一颗心脏的抽象造型（可辨识、不吓人）
  g.add(msph(0.5, 0xa8433f, { y: 1.0, sx: 1.15, sy: 1.1, sz: 0.9, rough: 0.6 }));
  g.add(mcyl(0.16, 0.2, 0.6, 0x8a3835, { x: -0.28, y: 1.55, rz: 0.35 }));
  g.add(mcyl(0.16, 0.2, 0.6, 0x8a3835, { x: 0.28, y: 1.55, rz: -0.35 }));
  return 1.7;
}

function shapeNature(g, s) {
  const rock = 0x8b857a;
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 0), mat(rock, { flat: true })).translateY(0.9));
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), mat(0x9a9384, { flat: true })).translateX(0.85).translateY(0.5));
  g.add(mcone(0.9, 1.9, 0x4a6a45, { y: 2.2, flat: true }));             // 山的意思
  return 3.0;
}

function shapePlace(g, s) {
  g.add(mbox(2.4, 0.1, 2.4, 0x9a9384, { y: 0.5 }));                     // 广场
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mcyl(0.1, 0.12, 1.1, 0x7a5a3e, { x: dx, y: 0.9, z: dz }));
  g.add(mbox(2.6, 0.12, 2.6, 0xb9a98f, { y: 1.5 }));                    // 顶棚
  return 2.2;
}

/** 动词：定格的动作瞬间 */
function shapeAction(g, s, shape) {
  if (shape === 'pour') {
    // 茶壶：整只壶装进一个 group，再整体倾斜——不这么做的话壶嘴、把手、壶身会各自旋转，
    // 散成一堆碎片（第一版就是这个毛病）。壶嘴朝 +x，水柱垂直落到杯里。
    const pot = new THREE.Group();
    const clay = 0x9a6a4e;
    const lid = 0xb98a6a;
    pot.add(msph(0.25, clay, { y: 0.30, sx: 1.15, sy: 0.82, sz: 1.0 }));     // 壶身
    pot.add(mcyl(0.11, 0.15, 0.08, lid, { y: 0.57 }));                       // 壶盖
    pot.add(msph(0.045, lid, { y: 0.63 }));                                  // 盖钮
    pot.add(mcyl(0.038, 0.065, 0.34, clay, { x: 0.31, y: 0.4, rz: -0.95 })); // 壶嘴
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 14, Math.PI * 1.3), mat(clay, { rough: 0.85 }));
    handle.position.set(-0.26, 0.36, 0);
    handle.rotation.z = -0.4;
    pot.add(handle);
    pot.rotation.z = -0.42;             // 整体倾斜 = 正在倒
    pot.position.set(-0.42, 0.26, 0);
    g.add(pot);
    // 杯子
    g.add(mcyl(0.19, 0.15, 0.34, 0xe8dfc9, { x: 0.44, y: 0.17 }));
    // 水柱：从壶嘴垂到杯口（竖直，不跟着壶倾斜）
    g.add(mcyl(0.022, 0.016, 0.5, 0x8fb4c6, { x: 0.36, y: 0.44, transparent: true, opacity: 0.7 }));
    return 1.35;
  }
  if (shape === 'break') {
    for (let i = 0; i < 7; i++) {
      const a = i * 1.1;
      g.add(mbox(0.22, 0.06, 0.22, 0xe8dfc9, { x: Math.cos(a) * (0.3 + i * 0.12), y: 0.06, z: Math.sin(a) * (0.3 + i * 0.12), ry: a }));
    }
    return 0.9;
  }
  if (shape === 'melt') {
    g.add(msph(0.42, 0xeef2f4, { y: 1.0 }));
    g.add(msph(0.3, 0xeef2f4, { y: 1.5 }));
    g.add(mcyl(0.5, 0.62, 0.18, 0xcfe0e8, { y: 0.1, transparent: true, opacity: 0.8 }));
    return 1.8;
  }
  if (shape === 'climb') {
    g.add(mbox(0.9, 2.4, 0.1, 0x7a5a3e, { y: 1.2 }));
    for (let i = 0; i < 5; i++) g.add(mbox(0.7, 0.07, 0.07, 0x8a6b4a, { y: 0.4 + i * 0.5 }));
    g.add(msph(0.2, 0xd8b08a, { x: 0.2, y: 1.5 }));
    return 2.5;
  }
  // 通用动作：**动作碑**——一块斜插的石碑 + 一道动势弧线 + 动作痕迹。
  // 故意不做成人形：两千多个动词若都长成人，走进去像一片复制人，反而记不住。
  // 具体动词（pour / break / melt / climb…）另有专用造型，见 VERB_SCENES。
  const h = s._h || 0;
  const stone = [0xa9a294, 0x9a9384, 0xb3aa9a][h % 3];
  // 主碑：略微倾斜
  const tilt = 0.12 + (h % 5) * 0.05;
  g.add(mbox(0.78, 1.7, 0.22, stone, { y: 0.95, rz: tilt }));
  g.add(mbox(0.9, 0.16, 0.5, 0x8d8677, { y: 0.08 }));
  // 碑面上的刻痕：条数、方向、颜色都随词变，别让两千块碑长得一模一样。
  // 用「词性 + 词义首字」的哈希决定刻痕风格，视觉上能区分开。
  const notchColor = [0xd9a24a, 0xc9714f, 0x8fa6b8, 0x9ab08a][h % 4];
  const notchN = 2 + (h % 3);
  for (let i = 0; i < notchN; i++) {
    const a = ((h >> (i * 3)) % 11) * 0.28 + i * 0.55;
    g.add(mbox(0.28 + (i % 2) * 0.12, 0.045, 0.03, notchColor, {
      x: Math.cos(a) * 0.22, y: 0.9 + i * 0.24, z: 0.12, rz: Math.sin(a) * 0.55,
      emissive: notchColor, emissiveIntensity: 0.35,
    }));
  }
  // 顶部小饰件：让每块碑有个「认得出的头」
  const capKind = (h >> 8) % 4;
  if (capKind === 0) g.add(msph(0.11, notchColor, { y: 2.02, emissive: notchColor, emissiveIntensity: 0.5 }));
  else if (capKind === 1) g.add(mbox(0.3, 0.06, 0.06, notchColor, { y: 2.02, ry: 0.6 }));
  else if (capKind === 2) g.add(mcyl(0.14, 0.14, 0.05, notchColor, { y: 2.02 }));
  // 动势弧线：方向与高度随词变
  const curve = new THREE.Mesh(
    new THREE.TorusGeometry(0.26 + (h % 3) * 0.05, 0.022, 6, 14, Math.PI * (0.7 + (h % 4) * 0.1)),
    mat(0xd9a24a, { emissive: 0x6a4a10, emissiveIntensity: 0.5 })
  );
  curve.position.set((h % 2 ? 0.44 : -0.44), 1.5 + (h % 3) * 0.18, 0.1);
  curve.rotation.z = -0.4 + (h % 5) * 0.16;
  g.add(curve);
  // 动作痕迹：脚下一小片痕迹
  g.add(new THREE.Mesh(new THREE.CircleGeometry(0.5, 12), mat(0x8a7a5c, { transparent: true, opacity: 0.32 })).rotateX(-Math.PI / 2).translateY(0.02));
  return 2.1;
}

/** 形容词：材质 / 对比 */
function shapeMaterial(g, s, shape) {
  if (shape === 'bright' || shape === 'dim') {
    const lit = shape === 'bright';
    g.add(mcyl(0.1, 0.14, 1.6, 0x5b4630, { y: 0.8 }));
    g.add(msph(0.3, lit ? 0xfff2c0 : 0x8a7a55, { y: 1.75, emissive: lit ? 0xffd76a : 0x3a3018, emissiveIntensity: lit ? 1.6 : 0.4 }));
    return 2.1;
  }
  if (shape === 'huge' || shape === 'tiny') {
    const r = shape === 'huge' ? 1.15 : 0.18;
    g.add(msph(r, 0xb5563c, { y: r + 0.05 }));
    g.add(mcyl(0.03, 0.04, r * 1.2, 0x5b4630, { y: r * 2.1 }));
    return r * 2.4;
  }
  // 通用性状：一块材质石
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), mat(0x8b857a, { flat: true })).translateY(0.7));
  return 1.6;
}

/** 介词：空间关系装置（两个参照物 + 主体） */
function shapeRelation(g, s, layout) {
  // 钟
  g.add(mbox(0.7, 1.6, 0.5, 0x7a5a3e, { y: 0.8 }));
  g.add(mcyl(0.32, 0.32, 0.06, 0xe8dfc9, { y: 1.3, rx: Math.PI / 2, z: 0.28 }));
  const y = layout === 'under' || layout === 'below' ? 0.25 : layout === 'on' || layout === 'above' ? 2.2 : 1.3;
  const x = layout === 'beside' ? 1.1 : layout === 'behind' ? 0 : 0;
  const z = layout === 'behind' ? -0.7 : 0.9;
  g.add(msph(0.26, 0x3f5a3e, { x, y, z, sz: 0.9 }));       // 鹦鹉
  g.add(msph(0.12, 0x7a9a5a, { x: x + 0.22, y: y + 0.14, z }));
  return 2.4;
}

/** 连词 / 功能词：发光连接器 */
function shapeConnector(g, s) {
  const m = mat(0xd9a24a, { emissive: 0xb8802a, emissiveIntensity: 0.9, metal: 0.4, rough: 0.4 });
  g.add(mbox(1.7, 0.14, 0.14, 0xd9a24a, { y: 1.1, emissive: 0xb8802a, emissiveIntensity: 0.9, metal: 0.4 }));
  const a = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), m); a.position.set(-0.85, 1.1, 0); g.add(a);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), m); b.position.set(0.85, 1.1, 0); g.add(b);
  return 1.5;
}

/** 抽象词：隐喻塔（一根短柱 + 顶上的发光球，等学习者自己挂联想图）。
 *  第一版做到 3.7m 高、1891 根挤在一条街上，看上去像一片巨型蘑菇林，把天际线全挡住了。
 *  现在压到 1.9m 左右，并按词哈希在四种塔形之间变体，让它们像「一排小灯」而不是「一片巨塔」。 */
function shapeAbstract(g, s) {
  const h = s._h || 0;
  const variant = h % 4;
  const stone = [0xb9a98f, 0xa89e8c, 0xc4b9a5, 0x9a9384][h % 4];
  const glow = [0xfff2c0, 0xffe0a8, 0xd8e8ff, 0xffd0c0][(h >> 3) % 4];
  g.add(mcyl(0.34, 0.5, 0.28, 0x8d8677, { y: 0.14, seg: 8, flat: true }));
  if (variant === 0) {
    // 细柱 + 顶球
    g.add(mcyl(0.14, 0.2, 1.25, stone, { y: 0.85, seg: 8 }));
    g.add(msph(0.2, glow, { y: 1.62, emissive: glow, emissiveIntensity: 0.9 }));
    return 1.9;
  }
  if (variant === 1) {
    // 粗短柱 + 顶球（敦实）
    g.add(mcyl(0.24, 0.3, 0.95, stone, { y: 0.7, seg: 8 }));
    g.add(msph(0.26, glow, { y: 1.3, emissive: glow, emissiveIntensity: 0.9 }));
    return 1.6;
  }
  if (variant === 2) {
    // 三棱小塔
    g.add(mcone(0.32, 1.35, stone, { y: 0.9, seg: 3 }));
    g.add(msph(0.17, glow, { y: 1.62, emissive: glow, emissiveIntensity: 0.9 }));
    return 1.85;
  }
  // 双柱门（像一座小拱）
  for (const dx of [-0.22, 0.22]) g.add(mcyl(0.09, 0.11, 1.15, stone, { x: dx, y: 0.78, seg: 6 }));
  g.add(mbox(0.62, 0.1, 0.14, stone, { y: 1.38 }));
  g.add(msph(0.16, glow, { y: 1.55, emissive: glow, emissiveIntensity: 0.9 }));
  return 1.8;
}

/** 石碑（兜底）。碑林里有 2000+ 个概念词，若全用同一块灰石板，
 *  走进去就是一片一模一样的墓碑——这正是「丑陋」的来源。
 *  按词的哈希在 5 种碑形之间变体，并改变高度、宽度、石材颜色与刻痕。 */
function shapeStele(g, s) {
  const h = s._h || 0;
  const variant = h % 5;
  const stone = [0xa9a294, 0x9a9384, 0xb3aa9a, 0x8f8878, 0xbdb4a2][h % 5];
  const baseY = 0.09;
  g.add(mbox(0.86 + (h % 3) * 0.12, 0.16, 0.56, 0x8d8677, { y: baseY }));

  if (variant === 0) {
    // 方碑（略高）
    const hh = 1.45 + (h % 7) * 0.09;
    g.add(mbox(0.62, hh, 0.22, stone, { y: baseY + hh / 2 + 0.08 }));
    g.add(mbox(0.68, 0.1, 0.26, stone, { y: baseY + hh + 0.13 }));
    return baseY + hh + 0.2;
  }
  if (variant === 1) {
    // 圆头碑
    const hh = 1.5;
    g.add(mbox(0.58, hh, 0.22, stone, { y: baseY + hh / 2 + 0.08 }));
    g.add(mcyl(0.29, 0.29, 0.22, stone, { y: baseY + hh + 0.08, rx: Math.PI / 2 }));
    return baseY + hh + 0.38;
  }
  if (variant === 2) {
    // 尖顶碑（像一支石笔）
    const hh = 1.7;
    g.add(mbox(0.5, hh, 0.2, stone, { y: baseY + hh / 2 + 0.08 }));
    g.add(mcone(0.34, 0.5, stone, { y: baseY + hh + 0.32, seg: 4 }));
    return baseY + hh + 0.6;
  }
  if (variant === 3) {
    // 叠石（三块石头摞起来，最矮最敦实）
    const s1 = 0.52 + (h % 4) * 0.05;
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(s1, 0), mat(stone, { flat: true })).translateY(baseY + s1 * 0.7));
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(s1 * 0.72, 0), mat(stone, { flat: true })).translateY(baseY + s1 * 1.7).translateX(0.1));
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(s1 * 0.5, 0), mat(stone, { flat: true })).translateY(baseY + s1 * 2.4).translateX(-0.08));
    return baseY + s1 * 3;
  }
  // 残碑（断了一半，斜插在地里）
  const hh = 0.95 + (h % 5) * 0.08;
  g.add(mbox(0.6, hh, 0.22, stone, { y: baseY + hh / 2, rz: 0.08 + (h % 4) * 0.03 }));
  g.add(mbox(0.42, 0.16, 0.19, stone, { x: 0.22, y: baseY + hh * 0.55, rz: -0.22, z: 0.02 }));
  return baseY + hh + 0.2;
}

/**
 * 造一件物件：按 spec.type / spec.shape 分流。
 * @returns {{group: THREE.Group, height: number}}
 */
function buildEntity(item) {
  const g = new THREE.Group();
  const spec = item.spec || {};
  const type = spec.type || 'plaque';
  const shape = spec.shape || 'stele';
  // 词的确定性哈希：让同类物件也各有姿态，不长得一模一样
  let hh = 2166136261 >>> 0;
  for (let i = 0; i < item.word.length; i++) { hh ^= item.word.charCodeAt(i); hh = Math.imul(hh, 16777619) >>> 0; }
  spec._h = hh;
  let height = 2;

  if (type === 'entity') {
    switch (shape) {
      case 'animal': height = shapeAnimal(g, spec); break;
      case 'plant': height = shapePlant(g, spec); break;
      case 'food': height = shapeFood(g, spec); break;
      case 'building': height = shapeBuilding(g, spec); break;
      case 'tool': height = shapeTool(g, spec); break;
      case 'vehicle': height = shapeVehicle(g, spec); break;
      case 'person': height = shapePerson(g, spec); break;
      case 'body': height = shapeBody(g, spec); break;
      case 'nature': height = shapeNature(g, spec); break;
      case 'place': height = shapePlace(g, spec); break;
      default: height = shapeStele(g); break;
    }
  } else if (type === 'animation') {
    height = shapeAction(g, spec, shape);
  } else if (type === 'material') {
    height = shapeMaterial(g, spec, shape);
  } else if (type === 'relation') {
    height = shapeRelation(g, spec, shape);
  } else if (type === 'connector') {
    height = shapeConnector(g, spec);
  } else if (type === 'billboard') {
    height = shapeAbstract(g, spec);
  } else {
    height = shapeStele(g, spec);
  }

  // 词牌：立在物件上方，永远面向镜头；物件本身就是这个词
  const label = makeWordLabel(item.word, item.tier);
  label.position.set(0, height + 0.42, 0);
  g.add(label);

  // 已写联想的：在物件旁插一面小旗，表示这里被「点亮」过
  if (S.annotated.has(item.word)) {
    g.add(mcyl(0.035, 0.04, height * 0.7, 0xa34a32, { x: 0.8, y: height * 0.35 }));
    g.add(mbox(0.5, 0.32, 0.03, 0xa34a32, { x: 1.05, y: height * 0.66, ry: 0.1 }));
  }

  // 物件按自身尺寸留出间距，避免叠在一起
  g.position.set(item.x, groundY(item.x, item.z), item.z);
  g.rotation.y = item.rot || 0;
  const sc = item.scale || 1;
  g.scale.setScalar(sc);
  return { group: g, height: height * sc, label };
}

/** 词牌贴图：单词 + 音标/首义，按 tier 上色 */
function makeWordLabel(word, tier) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const fs = 52;
  g.font = `bold ${fs}px Georgia, "Songti SC", serif`;
  const tw = Math.ceil(g.measureText(word).width);
  cv.width = Math.max(128, tw + 44);
  cv.height = 86;
  const gg = cv.getContext('2d');
  const color = tier === 'L3' || tier === 'L4' ? 'rgba(163,74,50,0.9)' : 'rgba(40,36,30,0.78)';
  gg.fillStyle = color;
  const r = 22;
  gg.beginPath();
  if (gg.roundRect) gg.roundRect(0, 0, cv.width, cv.height, r); else gg.rect(0, 0, cv.width, cv.height);
  gg.fill();
  gg.font = `bold ${fs}px Georgia, "Songti SC", serif`;
  gg.fillStyle = '#fff6ea';
  gg.textAlign = 'center';
  gg.textBaseline = 'middle';
  gg.fillText(word, cv.width / 2, cv.height / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true }));
  // 词牌不能压过物件本身：按屏幕尺寸固定，不随物件缩放放大
  const w = cv.width / 86 * 0.42;
  sp.scale.set(w, 0.42, 1);
  sp.userData.isLabel = true;
  return sp;
}

/* ============================ 地形散布（树/石/草，纯装饰） ============================ */
function rand(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
/** 每个街区铺一块地面底座：颜色略有差别，让「一片一片」看得出来，而不是所有物件混成一片。 */
function buildDistrictPads() {
  const palette = [0x6f7f52, 0x77805a, 0x6a7a52, 0x7d8260, 0x6e7a58, 0x748055];
  S.zones.forEach((z, i) => {
    const geo = new THREE.CircleGeometry(z.r + 3, 40);
    const m = new THREE.Mesh(geo, mat(palette[i % palette.length], { rough: 1 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(z.x, groundY(z.x, z.z) + 0.04, z.z);
    m.renderOrder = -1;
    scene.add(m);
  });
}

function scatterTerrain() {
  const rnd = rand(20261129);
  const rockMat = mat(0x8b857a, { flat: true });
  for (let i = 0; i < 520; i++) {
    const x = (rnd() * 2 - 1) * 280;
    const z = (rnd() * 2 - 1) * 280;
    if (S.items.some(it => Math.hypot(it.x - x, it.z - z) < 4)) continue;
    if (S.zones.some(zz => Math.hypot(zz.x - x, zz.z - z) < 3)) continue;
    const r = 0.4 + rnd() * 1.4;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), rockMat);
    m.position.set(x, groundY(x, z) + r * 0.3, z);
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.scale.set(1, 0.6 + rnd() * 0.5, 1);
    scene.add(m);
  }
  const tuft = new THREE.ConeGeometry(0.1, 0.6, 4);
  const gm = mat(0x7d8f56, { flat: true });
  const N = 4000;
  const inst = new THREE.InstancedMesh(tuft, gm, N);
  const d = new THREE.Object3D();
  let n = 0;
  for (let i = 0; i < N * 2 && n < N; i++) {
    const x = (rnd() * 2 - 1) * 270;
    const z = (rnd() * 2 - 1) * 270;
    d.position.set(x, groundY(x, z) + 0.22, z);
    d.rotation.y = rnd() * Math.PI;
    d.scale.setScalar(0.6 + rnd() * 0.9);
    d.updateMatrix();
    inst.setMatrixAt(n++, d.matrix);
  }
  inst.count = n;
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);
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

/** 按视距剔除 + 按需拉街区 */
function streamWorld() {
  const cx = S.cam.x, cz = S.cam.z;
  // 1) 哪些街区该拉
  for (const z of S.zones) {
    const d = Math.hypot(z.x - cx, z.z - cz);
    if (d < SHARD_DIST + z.r && !S.loadedZones.has(z.name)) loadZone(z.name);
  }
  // 2) 视距剔除，同时挑出「最近的 N 个物件」给它们挂词牌
  const near = [];
  for (const e of entities) {
    const d = Math.hypot(e.item.x - cx, e.item.z - cz);
    const visible = d < VIEW_DIST;
    if (e.group.visible !== visible) e.group.visible = visible;
    if (visible && d < 26) near.push({ e, d });
  }
  near.sort((a, b) => a.d - b.d);
  S.labelBudget = new Set(near.slice(0, 10).map(x => x.e.word));
  for (const e of entities) {
    if (!e.label) continue;
    const d = Math.hypot(e.item.x - cx, e.item.z - cz);
    const want = videoLabelShouldShow(e, d);
    if (e.label.visible !== want) e.label.visible = want;
  }
}

/** 词牌只在「最近的几个物件」上显示：一屏几十个牌子会糊成一堵字墙。
 *  靠近谁，才看见谁的名字——这也更接近「走到物件前认词」的用法。 */
function videoLabelShouldShow(e, d) {
  if (S.labelsMode === 'none') return false;
  if (d > 26) return false;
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

function stepMove(dt) {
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
      const v = Math.min(SPEED * dt, dist);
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
      const sp = SPEED * (S.running ? RUN_MULT : 1) * dt;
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

/** 写完联想后，物件旁那面小旗要立刻出现 / 消失 */
function refreshAnnotatedFlag(word) {
  const rec = S.meshes.get(word);
  if (!rec) return;
  const has = S.annotated.has(word);
  if (!has && rec.item) {
    rec.group.children.filter(c => c.userData.flag).forEach(c => rec.group.remove(c));
  }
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
  // 不用 Math.min 硬压 dt：headless / 掉帧时 dt 被削到 50ms 会让走速变成 1/4，
  // 实测走了 4 秒只前进 6.7m（应为 18m）。这里只防「切后台回来一帧跳很远」。
  const dt = Math.min(clock.getDelta(), 0.25);
  stepMove(dt);
  applyCamera();
  streamWorld();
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
      const d = Math.hypot(e.item.x - S.cam.x, e.item.z - S.cam.z);
      if (d < bd) { bd = d; best = e; }
    }
    S.nearest = best ? { word: best.word, d: bd, zone: best.item.zone } : null;
    if (best) $('hudNear').textContent = `最近 ${best.word} ${bd.toFixed(0)}m`;
    if (best && $('hudRoom').textContent !== best.item.zone) $('hudRoom').textContent = best.item.zone;
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

/* ============================ 启动 ============================ */
async function boot() {
  try {
    initThree();
    bindInput();
    await loadState();
    terrainMesh = buildTerrain();
    buildSky();
    buildDistrictPads();
    scatterTerrain();
    // 出生点：山野附近，先拉这一片
    S.cam.x = 4; S.cam.z = 10;
    S.cam.y = groundY(S.cam.x, S.cam.z);
    S.cam.yaw = Math.PI * 0.85;
    S.cam.pitch = -0.02;
    applyCamera();
    await loadZone(S.zones[0] ? S.zones[0].name : '山野');
    // 附近几片一起预载
    const near = [...S.zones].sort((a, b) => Math.hypot(a.x - S.cam.x, a.z - S.cam.z) - Math.hypot(b.x - S.cam.x, b.z - S.cam.z)).slice(0, 4);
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
};

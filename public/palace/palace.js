/* 单词记忆宫殿 · 3D 子应用（v5.0.0 开放世界）
 *
 * 为什么是一个「子应用」而不是主站的一个页签：
 *  - 它要 three.js（约 700KB 未压缩 / 170KB gzip），而主站首屏现在是 195KB gzip。
 *    挂成独立的 /palace/ 之后，主站只多一个 iframe 与一条 API，字节零增长。
 *
 * 为什么是**开放世界**而不是「一间一间的房间」：
 *  - v4.9.x 把宫殿做成一排房间 + 走廊，用户明确不认可——记忆宫殿要的是「能随意走」，
 *    不是「按顺序进房间看编号」。本版改成一整座连续的谷地（半径 56 米）：起伏地形、
 *    六个散落的地标区域、树石散布、雾与天空。想去哪就去哪，编号是「走到哪记到哪」。
 *
 * 为什么用程序化几何而不是 GLB：
 *  - 原项目要求先在 Blender 建好房子导出 .glb，对「背单词」是纯负担；这里地形与地标
 *    全部程序化生成，零素材秒开，坐标也天然稳定（世界坐标，不依赖模型重导出）。
 *
 * 生图 → 3D：
 *  - 把学习者自己那版联想渲染成图（服务端 /api/palace/image），确认后这里用这张图的
 *    亮度做顶点位移，生成一块真正起伏的浮雕网格立在编号旁。图片只渲染「他拍板的话」。
 */

import * as THREE from './vendor/three.module.min.js';

/* ============================ 常量 ============================ */
const EYE = 1.62;                 // 视高（米）
const SPEED = 4.2;                // 走速（米/秒），开放世界比房间稍快
const RUN_MULT = 1.9;             // Shift 加速
const WORLD_R = 56;               // 世界半径（与服务端 PALACE_WORLD_RADIUS 一致）
const TURN_DRAG = 0.0032;
const NEAR_DIST = 2.4;            // 「靠近提示」的距离
const GRADE_ORDER = ['again', 'hard', 'good'];

/* 六个地标区域：坐标与名称必须与服务端 PALACE_ZONE_DEFS 对齐（区域只是地标，不是墙）。 */
const ZONES = [
  { name: '晨雾渡口', x: -26, z: 18, baseH: -0.9, kind: 'dock' },
  { name: '旧镇市集', x: 3, z: 27, baseH: 0.25, kind: 'market' },
  { name: '石阶山道', x: 31, z: 11, baseH: 3.4, kind: 'stairs' },
  { name: '湖畔书亭', x: 27, z: -21, baseH: -0.55, kind: 'pavilion' },
  { name: '松林小径', x: -7, z: -29, baseH: 0.7, kind: 'pines' },
  { name: '山脊石堆', x: -33, z: -13, baseH: 4.8, kind: 'cairn' },
];
const LAKE = { x: 33, z: -27, r: 13, y: -0.35 };

/* ============================ 状态 ============================ */
const S = {
  palace: null,
  stats: null,
  slots: [],            // [{id, zone, label, num, x, z, word, occ, y}]
  gradeQueue: [],
  gradeIdx: 0,
  gradeLog: [],
  canLock: false,
  locked: false,
  dragging: false,
  dragMoved: false,
  keys: new Set(),
  running: false,
  activeSlot: null,
  reviewOpen: false,
  cam: { x: 0, z: 0, y: 0, yaw: 0, pitch: 0 },
  walkTarget: null,
  tween: null,          // {fromX,fromZ,fromYaw,fromPitch,toX,toZ,toYaw,toPitch,t0,dur}
  lastT: 0,
  revealed: false,
  reviewStartedAt: 0,
  mapMode: false,
  labelsMode: 'num',    // 'num' | 'word'
  imagePanels: [],
  nearest: null,
};

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);

/* ============================ 地形 ============================ */
/** 世界地形高度（米）。区域中心附近压平，让地标与编号有站立面。 */
function groundY(x, z) {
  let h =
    Math.sin(x * 0.055) * Math.cos(z * 0.048) * 2.5 +
    Math.sin((x + z) * 0.031) * 1.7 +
    Math.cos(x * 0.017 - z * 0.021) * 2.7 +
    Math.sin(x * 0.011 + z * 0.014) * 3.6;
  // 外圈抬成谷壁，中间是盆地：走远了会爬坡，不是一望无际的平板
  const r = Math.hypot(x, z);
  h += smooth(clamp((r - 30) / 26, 0, 1)) * 9.5;
  for (const zone of ZONES) {
    const d = Math.hypot(x - zone.x, z - zone.z);
    const k = smooth(clamp(1 - d / 16, 0, 1));
    h = h * (1 - k * 0.94) + zone.baseH * (k * 0.94);
  }
  // 湖盆：湖心往下压，岸边平滑过渡
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  const lk = smooth(clamp(1 - dl / (LAKE.r + 4), 0, 1));
  h = h * (1 - lk * 0.85) + (LAKE.y - 2.4) * (lk * 0.85);
  return h;
}

function buildTerrain() {
  const seg = 150;
  const geo = new THREE.PlaneGeometry(WORLD_R * 2.14, WORLD_R * 2.14, seg, seg);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0x6f7f52);
  const cGrassDry = new THREE.Color(0x8b8a5c);
  const cEarth = new THREE.Color(0x7a6a50);
  const cRock = new THREE.Color(0x8d8677);
  const cSand = new THREE.Color(0xa2957a);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = -pos.getY(i);              // 旋转 -90° 后，局部 y → 世界 -z
    const h = groundY(x, z);
    pos.setZ(i, h);
    // 坡度：用附近采样估一个斜率，陡的地方露岩
    const hx = groundY(x + 1.2, z) - groundY(x - 1.2, z);
    const hz = groundY(x, z + 1.2) - groundY(x, z - 1.2);
    const slope = Math.min(1, Math.hypot(hx, hz) / 3.4);
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    const wet = clamp(1 - dl / (LAKE.r + 3), 0, 1);
    tmp.copy(cGrass).lerp(cGrassDry, clamp((Math.sin(x * 0.07) * Math.cos(z * 0.05) + 1) / 2, 0, 1) * 0.55);
    tmp.lerp(cEarth, slope * 0.75);
    tmp.lerp(cRock, clamp((h - 3.6) / 3.2, 0, 1) * 0.6);
    tmp.lerp(cSand, wet * 0.8);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = false;
  scene.add(mesh);
  return mesh;
}

function buildWater() {
  const geo = new THREE.CircleGeometry(LAKE.r + 2.5, 64);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x4f6d78, roughness: 0.18, metalness: 0.35,
    transparent: true, opacity: 0.82,
  });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(LAKE.x, LAKE.y, LAKE.z);
  scene.add(m);
  return m;
}

/** 区域之间的土路：给开放世界一点「往哪走」的方向感，也方便记住编号在哪条路边。
 *  用一条贴着地形的带状网格铺（不是一堆平面片），否则会像补丁一样浮在草坡上。 */
function buildPaths() {
  const links = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [1, 4]];
  const mat = new THREE.MeshStandardMaterial({
    color: 0x9c8a68, roughness: 0.98, transparent: true, opacity: 0.55,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false,
  });
  const W = 1.9;
  for (const [a, b] of links) {
    const A = ZONES[a], B = ZONES[b];
    const segs = 40;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const mx = (A.x + B.x) / 2 + (A.z - B.z) * 0.16;
      const mz = (A.z + B.z) / 2 - (A.x - B.x) * 0.16;
      const x = (1 - t) * (1 - t) * A.x + 2 * (1 - t) * t * mx + t * t * B.x;
      const z = (1 - t) * (1 - t) * A.z + 2 * (1 - t) * t * mz + t * t * B.z;
      pts.push({ x, z });
    }
    const verts = [];
    const idx = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      let dx = pNext.x - pPrev.x, dz = pNext.z - pPrev.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const nx = -dz, nz = dx;
      // 两端收窄，像被走出来的小路
      const edge = Math.min(1, Math.min(i, pts.length - 1 - i) / 6);
      const w = (W / 2) * (0.45 + 0.55 * edge);
      for (const sgn of [-1, 1]) {
        const vx = p.x + nx * w * sgn;
        const vz = p.z + nz * w * sgn;
        verts.push(vx, groundY(vx, vz) + 0.06, vz);
      }
      if (i < pts.length - 1) {
        const o = i * 2;
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    propGroup.add(new THREE.Mesh(geo, mat));
  }
}

/** 远处的山脊剪影：一圈低多边形山，给地平线一点深度。 */
function buildRidges() {
  const rnd = rand(777);
  const mat = new THREE.MeshStandardMaterial({ color: 0x6d7a72, roughness: 1, flatShading: true });
  const matFar = new THREE.MeshStandardMaterial({ color: 0x8d958c, roughness: 1, flatShading: true });
  for (let ring = 0; ring < 2; ring++) {
    const R = 92 + ring * 40;
    const count = ring === 0 ? 26 : 22;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rnd() * 0.12;
      const h = (ring === 0 ? 16 : 26) + rnd() * (ring === 0 ? 16 : 24);
      const r = (ring === 0 ? 13 : 20) + rnd() * 9;
      const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5 + Math.floor(rnd() * 3)), ring === 0 ? mat : matFar);
      c.position.set(Math.cos(a) * R, h / 2 - 8, Math.sin(a) * R);
      c.rotation.y = rnd() * Math.PI;
      scene.add(c);
    }
  }
}

function buildSky() {
  const cv = document.createElement('canvas');
  cv.width = 8; cv.height = 256;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#6f8fa8');
  grad.addColorStop(0.28, '#9db2be');
  grad.addColorStop(0.52, '#cfcec0');
  grad.addColorStop(0.72, '#e8d9c1');
  grad.addColorStop(1.0, '#c0a98c');
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 32, 24),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false })
  );
  scene.add(sky);
  // 太阳：一枚低垂的暖白圆盘
  const sunCv = document.createElement('canvas');
  sunCv.width = sunCv.height = 128;
  const sg = sunCv.getContext('2d');
  const rg = sg.createRadialGradient(64, 64, 4, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,252,240,1)');
  rg.addColorStop(0.34, 'rgba(255,244,214,0.86)');
  rg.addColorStop(1, 'rgba(255,236,196,0)');
  sg.fillStyle = rg;
  sg.fillRect(0, 0, 128, 128);
  const sunTex = new THREE.CanvasTexture(sunCv);
  sunTex.colorSpace = THREE.SRGBColorSpace;
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false }));
  sun.scale.set(58, 58, 1);
  sun.position.set(-120, 92, -230);
  scene.add(sun);
  return sky;
}

/* ============================ 基础 ============================ */
let renderer, scene, camera, clock;
let terrainMesh = null;
let markerGroup, propGroup, labelGroup;
let hoveredMarker = null;
const markers = [];     // {slot, sprite, ring}
const imageGroups = [];

function hasSecureContext() {
  return (typeof window.isSecureContext === 'boolean')
    ? window.isSecureContext
    : (location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));
}

function initThree() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0xc9cbc0, 1);
  $('stage').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc3c6bb, 0.0075);

  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.08, 620);
  camera.position.set(0, EYE, 0);

  clock = new THREE.Clock();

  const hemi = new THREE.HemisphereLight(0xf3ead8, 0x4d5340, 2.0);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe9c4, 1.35);
  sun.position.set(28, 40, 14);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9fb4d8, 0.42);
  fill.position.set(-30, 18, -24);
  scene.add(fill);

  markerGroup = new THREE.Group();
  propGroup = new THREE.Group();
  labelGroup = new THREE.Group();
  scene.add(markerGroup);
  scene.add(propGroup);
  scene.add(labelGroup);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

/* ---------- 通用小工具 ---------- */
function box(w, h, d, color, opts = {}) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.9, metalness: opts.metal ?? 0, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1 })
  );
  m.position.set(opts.x || 0, opts.y || 0, opts.z || 0);
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.rz) m.rotation.z = opts.rz;
  return m;
}
function cyl(rTop, rBottom, h, color, opts = {}) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBottom, h, opts.seg || 10),
    new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.9, metalness: opts.metal ?? 0, emissive: opts.emissive ?? 0x000000 })
  );
  m.position.set(opts.x || 0, opts.y || 0, opts.z || 0);
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.rz) m.rotation.z = opts.rz;
  return m;
}

/* ---------- 地标：六个区域各不相同，才有「记位置」的抓手 ---------- */
function makeDock(zone) {
  const g = new THREE.Group();
  const wood = 0x7a6147, dark = 0x5d4a36, rope = 0xb9a887;
  // 栈桥：木桩扎进水里/地里，桥面抬高到水面之上，不然会埋进地形
  const deckY = 0.55;
  for (let i = 0; i < 9; i++) g.add(box(3.2, 0.14, 0.46, wood, { x: 0, y: deckY, z: i * 0.5 - 2 }));
  for (const dz of [-2, 1.6]) for (const dx of [-1.45, 1.45]) g.add(cyl(0.11, 0.13, 1.9, dark, { x: dx, y: deckY - 0.55, z: dz }));
  g.add(cyl(0.16, 0.2, 0.95, rope, { x: 1.5, y: deckY + 0.45, z: -1.9 }));   // 系船桩
  // 小船：船底 + 船舷 + 船头，做成一个能认出来的形状
  const boat = new THREE.Group();
  boat.add(box(1.35, 0.26, 3.3, 0x6b563f, { y: 0.13 }));
  boat.add(box(1.5, 0.14, 3.4, 0x7d6448, { y: 0.32 }));
  for (const dx of [-0.66, 0.66]) boat.add(box(0.12, 0.34, 3.2, 0x8a7154, { x: dx, y: 0.52 }));
  boat.add(box(1.3, 0.3, 0.14, 0x8a7154, { y: 0.5, z: 1.62 }));
  boat.add(box(1.05, 0.16, 1.4, 0x4e3f2e, { y: 0.44, z: -0.3 }));   // 舱板
  boat.position.set(-3.6, 0.05, 1.1);
  boat.rotation.y = 0.4;
  boat.rotation.z = 0.04;
  g.add(boat);
  // 灯柱
  g.add(cyl(0.07, 0.09, 3.0, dark, { x: 1.7, y: 1.5, z: -2.3 }));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffd79a, emissive: 0xffb44d, emissiveIntensity: 1.4 }));
  lamp.position.set(1.7, 3.05, -2.3);
  g.add(lamp);
  g.position.set(zone.x, groundY(zone.x, zone.z) + 0.42, zone.z);
  return g;
}

function makeMarket(zone) {
  const g = new THREE.Group();
  const wood = 0x8a6b4a, clothA = 0xa34a32, clothB = 0xc8b48f, dark = 0x5d4a36;
  for (let i = 0; i < 3; i++) {
    const stall = new THREE.Group();
    stall.add(box(2.6, 0.14, 1.5, wood, { y: 0.9 }));
    for (const dx of [-1.15, 1.15]) for (const dz of [-0.6, 0.6]) stall.add(cyl(0.07, 0.08, 1.9, dark, { x: dx, y: 0.95, z: dz }));
    // 棚顶
    stall.add(box(3.0, 0.1, 1.9, i % 2 ? clothB : clothA, { y: 2.0, rz: 0.06 }));
    // 摊上的货
    for (let k = 0; k < 4; k++) stall.add(box(0.3, 0.26, 0.3, [0xb5563c, 0xc99a4b, 0x7d8f5a, 0xa9694f][k], { x: -0.9 + k * 0.6, y: 1.1, z: 0.2 }));
    stall.position.set(Math.cos(i * 2.1) * 6.4, 0, Math.sin(i * 2.1) * 6.4);
    stall.rotation.y = -i * 2.1 + Math.PI;
    g.add(stall);
  }
  // 石井
  const well = new THREE.Group();
  well.add(cyl(1.05, 1.15, 0.9, 0x8d8677, { y: 0.45, seg: 16 }));
  well.add(cyl(0.85, 0.85, 0.1, 0x2f3a3c, { y: 0.86, seg: 16 }));
  well.add(cyl(0.07, 0.07, 1.6, dark, { x: -0.9, y: 1.5, z: 0 }));
  well.add(cyl(0.07, 0.07, 1.6, dark, { x: 0.9, y: 1.5, z: 0 }));
  well.add(box(2.0, 0.1, 0.12, dark, { y: 2.3 }));
  well.position.set(0, 0, 0);
  g.add(well);
  // 风铃架
  g.add(cyl(0.06, 0.07, 2.4, dark, { x: 7.6, y: 1.2, z: -2.2 }));
  g.add(cyl(0.06, 0.07, 2.4, dark, { x: 9.0, y: 1.2, z: -2.2 }));
  g.add(box(1.8, 0.07, 0.07, dark, { x: 8.3, y: 2.4, z: -2.2 }));
  for (let i = 0; i < 5; i++) g.add(box(0.05, 0.42, 0.05, 0xc9b06a, { x: 7.6 + i * 0.35, y: 2.15, z: -2.2 }));
  g.position.set(zone.x, groundY(zone.x, zone.z), zone.z);
  return g;
}

function makeStairs(zone) {
  const g = new THREE.Group();
  const stone = 0x9a9384, dark = 0x6e6a5e;
  for (let i = 0; i < 14; i++) {
    g.add(box(3.0 - i * 0.04, 0.3, 0.62, i % 2 ? stone : 0xa7a091, { x: 0, y: 0.15 + i * 0.3, z: -i * 0.62 }));
    if (i % 4 === 0) {
      g.add(cyl(0.08, 0.09, 1.0, dark, { x: -1.7, y: 0.5 + i * 0.3, z: -i * 0.62 }));
      g.add(cyl(0.08, 0.09, 1.0, dark, { x: 1.7, y: 0.5 + i * 0.3, z: -i * 0.62 }));
    }
  }
  // 界碑
  const st = box(0.6, 1.5, 0.28, 0x8b8378, { x: -2.6, y: 0.75, z: 1.4, ry: 0.2 });
  g.add(st);
  g.add(box(0.64, 0.16, 0.32, 0x6b6357, { x: -2.6, y: 1.55, z: 1.4, ry: 0.2 }));
  // 石凳
  g.add(box(1.5, 0.18, 0.5, stone, { x: 2.8, y: 0.5, z: 0.6 }));
  g.add(box(0.3, 0.4, 0.4, dark, { x: 2.2, y: 0.2, z: 0.6 }));
  g.add(box(0.3, 0.4, 0.4, dark, { x: 3.4, y: 0.2, z: 0.6 }));
  g.position.set(zone.x, groundY(zone.x, zone.z), zone.z);
  g.rotation.y = -0.5;
  return g;
}

function makePavilion(zone) {
  const g = new THREE.Group();
  const post = 0x7a5a3e, roof = 0x4c5a52, stone = 0x9a9384;
  for (const dx of [-2.3, 2.3]) for (const dz of [-2.3, 2.3]) g.add(cyl(0.13, 0.15, 3.0, post, { x: dx, y: 1.5, z: dz }));
  // 四角攒尖顶
  const cone = new THREE.Mesh(new THREE.ConeGeometry(4.0, 1.5, 4), new THREE.MeshStandardMaterial({ color: roof, roughness: 0.85 }));
  cone.position.set(0, 3.7, 0);
  cone.rotation.y = Math.PI / 4;
  g.add(cone);
  g.add(box(5.5, 0.16, 5.5, 0x6b6459, { y: 3.02 }));
  // 石桌与摊开的书
  g.add(cyl(0.9, 0.95, 0.14, stone, { y: 0.85, seg: 16 }));
  g.add(cyl(0.22, 0.26, 0.8, 0x6e6a5e, { y: 0.42 }));
  g.add(box(0.62, 0.06, 0.44, 0xe8dfc9, { x: -0.1, y: 0.96, z: 0, ry: 0.3 }));
  g.add(box(0.06, 0.02, 0.44, 0xa34a32, { x: -0.1, y: 0.99, z: 0, ry: 0.3 }));
  // 晒书竹架
  g.add(box(0.07, 1.6, 0.07, 0x8a7b5c, { x: 3.4, y: 0.8, z: 3.0 }));
  g.add(box(0.07, 1.6, 0.07, 0x8a7b5c, { x: 5.0, y: 0.8, z: 3.0 }));
  g.add(box(1.7, 0.06, 0.06, 0x8a7b5c, { x: 4.2, y: 1.55, z: 3.0 }));
  for (let i = 0; i < 3; i++) g.add(box(0.42, 0.03, 0.3, 0xe4dac4, { x: 3.7 + i * 0.42, y: 1.58, z: 3.0, rz: 0.02 }));
  // 芦苇
  for (let i = 0; i < 8; i++) {
    const a = i * 0.8;
    g.add(cyl(0.02, 0.03, 1.5 + (i % 3) * 0.3, 0x7f8a5a, { x: Math.cos(a) * 6.2, y: 0.75, z: Math.sin(a) * 6.2 }));
  }
  g.position.set(zone.x, groundY(zone.x, zone.z), zone.z);
  return g;
}

function makePines(zone) {
  const g = new THREE.Group();
  g.position.set(zone.x, groundY(zone.x, zone.z), zone.z);
  return g;   // 松树在 scatterWorld 里统一种（数量多）
}

function makeCairn(zone) {
  const g = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8677, roughness: 0.95, flatShading: true });
  let y = 0.35;
  for (let i = 0; i < 6; i++) {
    const r = 1.15 - i * 0.16;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), rockMat);
    m.position.set((i % 2 ? 0.12 : -0.1), y, (i % 3 ? -0.08 : 0.1));
    m.rotation.set(i * 0.7, i * 1.3, i * 0.4);
    m.scale.set(1, 0.62, 1);
    g.add(m);
    y += r * 0.85;
  }
  // 布条木杆
  g.add(cyl(0.06, 0.08, 4.2, 0x6b5a44, { x: 2.6, y: 2.1, z: 0.6 }));
  g.add(box(1.2, 0.5, 0.03, 0xa34a32, { x: 3.2, y: 3.6, z: 0.6, rz: -0.1 }));
  g.add(box(0.9, 0.36, 0.03, 0xd8c7a8, { x: 3.0, y: 3.05, z: 0.6, rz: 0.08 }));
  // 崖边石台
  g.add(box(3.4, 0.4, 2.4, 0x9a9384, { x: -3.6, y: 0.2, z: 1.2, ry: 0.3 }));
  g.position.set(zone.x, groundY(zone.x, zone.z), zone.z);
  return g;
}

/* ---------- 世界散布：松树 / 石头 / 草 ---------- */
function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makePineTree(scale = 1) {
  const g = new THREE.Group();
  const trunk = 0x5b4630;
  g.add(cyl(0.13 * scale, 0.2 * scale, 2.2 * scale, trunk, { y: 1.1 * scale }));
  const needle = 0x3f5a3e;
  for (let i = 0; i < 3; i++) {
    const r = (1.5 - i * 0.36) * scale;
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, 1.9 * scale, 8), new THREE.MeshStandardMaterial({ color: i === 2 ? 0x4a6a45 : needle, roughness: 0.9, flatShading: true }));
    c.position.y = (2.0 + i * 1.05) * scale;
    g.add(c);
  }
  return g;
}

function scatterWorld() {
  const rnd = rand(20261129);
  // 松林区域密一些
  for (let i = 0; i < 130; i++) {
    let x, z;
    if (i < 60) {
      const a = rnd() * Math.PI * 2, r = rnd() * 12;
      x = -7 + Math.cos(a) * r; z = -29 + Math.sin(a) * r;
    } else {
      x = (rnd() * 2 - 1) * (WORLD_R - 6);
      z = (rnd() * 2 - 1) * (WORLD_R - 6);
    }
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 3) continue;
    if (ZONES.some(zz => Math.hypot(x - zz.x, z - zz.z) < 9)) continue;
    if (Math.hypot(x, z) < 14) continue;    // 出生点留空
    const t = makePineTree(0.8 + rnd() * 0.7);
    t.position.set(x, groundY(x, z) - 0.05, z);
    t.rotation.y = rnd() * Math.PI * 2;
    propGroup.add(t);
  }
  // 石头
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8b857a, roughness: 0.95, flatShading: true });
  for (let i = 0; i < 90; i++) {
    const x = (rnd() * 2 - 1) * (WORLD_R - 4);
    const z = (rnd() * 2 - 1) * (WORLD_R - 4);
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r) continue;
    if (ZONES.some(zz => Math.hypot(x - zz.x, z - zz.z) < 7)) continue;
    const r = 0.3 + rnd() * 1.1;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), rockMat);
    m.position.set(x, groundY(x, z) + r * 0.35, z);
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.scale.set(1, 0.62 + rnd() * 0.5, 1);
    propGroup.add(m);
  }
  // 草丛（InstancedMesh，一次 draw）
  const tuft = new THREE.ConeGeometry(0.09, 0.55, 4);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x7d8f56, roughness: 1, flatShading: true });
  const count = 1600;
  const inst = new THREE.InstancedMesh(tuft, grassMat, count);
  const dummy = new THREE.Object3D();
  let n = 0;
  for (let i = 0; i < count * 2 && n < count; i++) {
    const x = (rnd() * 2 - 1) * (WORLD_R - 2);
    const z = (rnd() * 2 - 1) * (WORLD_R - 2);
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.y + LAKE.r) continue;
    dummy.position.set(x, groundY(x, z) + 0.2, z);
    dummy.rotation.y = rnd() * Math.PI;
    dummy.scale.setScalar(0.6 + rnd() * 0.8);
    dummy.updateMatrix();
    inst.setMatrixAt(n++, dummy.matrix);
  }
  inst.count = n;
  inst.instanceMatrix.needsUpdate = true;
  propGroup.add(inst);
}

function buildWorld() {
  terrainMesh = buildTerrain();
  buildWater();
  buildSky();
  buildRidges();
  // 地标
  propGroup.add(makeDock(ZONES[0]));
  propGroup.add(makeMarket(ZONES[1]));
  propGroup.add(makeStairs(ZONES[2]));
  propGroup.add(makePavilion(ZONES[3]));
  propGroup.add(makePines(ZONES[4]));
  propGroup.add(makeCairn(ZONES[5]));
  buildPaths();
  scatterWorld();
  // 区域名牌
  ZONES.forEach(z => {
    const spr = makeTextSprite(z.name, { size: 44, color: '#f7f0e2', bg: 'rgba(40,36,30,0.42)', pad: 18 });
    spr.scale.set(5.0, 1.25, 1);
    spr.position.set(z.x, groundY(z.x, z.z) + 7.4, z.z);
    labelGroup.add(spr);
  });
}

/* ============================ 文字贴图 ============================ */
function makeTextSprite(text, { size = 64, color = '#fff6ea', bg = null, pad = 14 } = {}) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = `bold ${size}px Georgia, "Songti SC", serif`;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + pad * 2;
  cv.width = Math.max(64, w);
  cv.height = size + pad * 2;
  const gg = cv.getContext('2d');
  if (bg) {
    gg.fillStyle = bg;
    const r = cv.height / 2;
    gg.beginPath();
    gg.roundRect ? gg.roundRect(0, 0, cv.width, cv.height, r) : gg.rect(0, 0, cv.width, cv.height);
    gg.fill();
  }
  gg.font = font;
  gg.fillStyle = color;
  gg.textAlign = 'center';
  gg.textBaseline = 'middle';
  gg.fillText(text, cv.width / 2, cv.height / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  return new THREE.Sprite(mat);
}

function makeNumberTexture(num) {
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, size, size);
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
  g.fillStyle = 'rgba(163,74,50,0.94)';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = 'rgba(255,241,226,0.92)';
  g.stroke();
  g.fillStyle = '#fff6ea';
  g.font = 'bold 62px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(num), size / 2, size / 2 + 3);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  S.palace = data.palace;
  S.stats = data.stats;
  S.world = data.world || null;
  rebuildSlots();
  updateHud();
}

/** 把 palace.slots 摊平成「带世界坐标与序号的编号」。服务端给的就是绝对坐标（米）。 */
function rebuildSlots() {
  S.slots = S.palace.layout.slots.map((s, idx) => {
    const occ = S.palace.occupied[s.id];
    const y = groundY(s.x, s.z);
    return {
      id: s.id, zone: s.zone, label: s.label, num: idx + 1,
      x: s.x, z: s.z, y,
      word: occ ? occ.word : '',
      occ: occ || null,
    };
  });
}

function zoneAt(x, z) {
  let best = ZONES[0], bestD = Infinity;
  for (const zz of ZONES) {
    const d = Math.hypot(zz.x - x, zz.z - z);
    if (d < bestD) { bestD = d; best = zz; }
  }
  return best;
}

function updateHud() {
  const st = S.stats || { occupied: 0, slots: 0, due: 0 };
  $('hudCount').textContent = `${st.occupied} / ${st.slots}`;
  $('hudDue').textContent = `${st.due} 词到期`;
  const z = zoneAt(S.cam.x, S.cam.z);
  if (z) $('hudRoom').textContent = z.name;
}

/* ============================ 编号与图片浮雕 ============================ */
function buildMarkers() {
  while (markerGroup.children.length) markerGroup.remove(markerGroup.children[0]);
  markers.length = 0;
  imageGroups.length = 0;
  S.imagePanels = [];

  S.slots.forEach((slot) => {
    const tex = makeNumberTexture(slot.num);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.52, 0.52, 0.52);
    sprite.position.set(slot.x, slot.y + EYE + 0.02, slot.z);
    markerGroup.add(sprite);

    const ringGeo = new THREE.RingGeometry(0.26, 0.36, 40);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xa34a32, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(slot.x, slot.y + 0.04, slot.z);
    ring.rotation.x = -Math.PI / 2;
    markerGroup.add(ring);

    // 词标签（V 键切换才显示）
    let wordLabel = null;
    if (slot.word) {
      wordLabel = makeTextSprite(`${slot.num} · ${slot.word}`, { size: 40, color: '#fff6ea', bg: 'rgba(46,42,36,0.62)', pad: 14 });
      wordLabel.scale.set(3.6, 0.9, 1);
      wordLabel.position.set(slot.x, slot.y + EYE + 0.62, slot.z);
      wordLabel.visible = S.labelsMode === 'word';
      markerGroup.add(wordLabel);
    }

    markers.push({ slot, sprite, ring, wordLabel });

    // 图片 → 3D 浮雕
    if (slot.occ && slot.occ.imageUrl && slot.occ.meshReady) {
      buildReliefPanel(slot);
    }
  });
}

/** 图片 → 3D：用这张图的亮度做顶点位移，生成一块真正起伏的浮雕，立在编号旁边。 */
function buildReliefPanel(slot) {
  const URL_ = slot.occ.imageUrl;
  const size = 1.9;
  const seg = 56;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  const mat = new THREE.MeshStandardMaterial({ color: 0xf3ece0, roughness: 0.82, metalness: 0.06, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(size + 0.16, size + 0.16, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x7a5a3e, roughness: 0.8 })
  );
  frame.position.z = -0.06;
  const group = new THREE.Group();
  group.add(frame);
  group.add(mesh);
  // 立在编号旁边、面朝编号来的方向
  const ang = Math.atan2(slot.x, slot.z);              // 从世界中心指向编号
  group.position.set(slot.x + Math.cos(ang + 1.4) * 1.35, slot.y + 1.5, slot.z + Math.sin(ang + 1.4) * 1.35);
  group.userData.billboard = true;
  markerGroup.add(group);
  imageGroups.push(group);
  S.imagePanels.push({ slotId: slot.id, group, mesh, url: URL_ });

  // 贴图
  const loader = new THREE.TextureLoader();
  loader.load(URL_, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    mat.map = tex;
    mat.color.set(0xffffff);
    mat.needsUpdate = true;
  }, undefined, () => { /* 图片取不到就保留素坯，不报错 */ });

  // 亮度 → 顶点位移（真浮雕，不是贴图）
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 96;
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0, 96, 96);
      const data = g.getImageData(0, 0, 96, 96).data;
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const u = clamp(pos.getX(i) / size + 0.5, 0, 1);
        const v = clamp(pos.getY(i) / size + 0.5, 0, 1);
        const px = Math.min(95, Math.round(u * 95));
        const py = Math.min(95, Math.round((1 - v) * 95));
        const idx = (py * 96 + px) * 4;
        const lum = (data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114) / 255;
        pos.setZ(i, lum * lum * 0.42);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      group.userData.relief = true;
    } catch { /* 跨域/读不到像素时保留平面，不影响使用 */ }
  };
  img.src = URL_;
}

function refreshMarkerLook() {
  const now = performance.now();
  markers.forEach(({ slot, sprite, ring, wordLabel }) => {
    const filled = !!slot.word;
    if (filled) {
      sprite.material.opacity = 1;
      sprite.material.color.setHex(0xffffff);
      ring.material.color.setHex(0xa34a32);
      ring.material.opacity = 0.72;
      sprite.scale.setScalar(0.52 + Math.sin(now / 700 + slot.num) * 0.016);
    } else {
      sprite.material.opacity = 0.4;
      sprite.material.color.setHex(0xd8d2c6);
      ring.material.color.setHex(0x9b9488);
      ring.material.opacity = 0.38;
      sprite.scale.setScalar(0.42);
    }
    if (wordLabel) wordLabel.visible = S.labelsMode === 'word';
    const active = S.activeSlot && S.activeSlot.id === slot.id;
    ring.scale.setScalar(active ? 1.55 : 1);
  });
  // 浮雕面板永远正面朝人（否则从背面看是一块板）
  for (const g of imageGroups) {
    g.rotation.y = Math.atan2(S.cam.x - g.position.x, S.cam.z - g.position.z);
  }
}

/* ============================ 移动与转向 ============================ */
function clampToWorld() {
  const r = Math.hypot(S.cam.x, S.cam.z);
  if (r > WORLD_R - 2) {
    const k = (WORLD_R - 2) / r;
    S.cam.x *= k;
    S.cam.z *= k;
  }
}

function applyCamera() {
  if (S.mapMode) {
    camera.position.set(0, 95, 0.01);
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
  // 复习时相机补间（平滑走到编号前，不一帧瞬移）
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
    if (dist < 0.15) { S.walkTarget = null; }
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
  // 贴地：高度随地形平滑跟随
  const targetY = groundY(S.cam.x, S.cam.z);
  S.cam.y += (targetY - S.cam.y) * Math.min(1, dt * 12);
}

/** 视线前方最近的编号（E 键 / 靠近提示用；点击另有射线拾取） */
function slotInSight() {
  const f = forwardDir();
  let best = null, bestScore = -Infinity;
  for (const s of S.slots) {
    const dx = s.x - S.cam.x;
    const dz = s.z - S.cam.z;
    const dist = Math.hypot(dx, dz);
    if (dist > NEAR_DIST + 1.4) continue;
    const dot = (dx / (dist || 1)) * f.x + (dz / (dist || 1)) * f.z;
    if (dot < 0.5) continue;
    const score = dot * 2 - dist * 0.25;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return best;
}

/** 鼠标/手指点在编号上：射线真的打中编号贴图就算，跟距离无关。 */
function pickSlotAt(ev) {
  if (!markers.length) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(markers.map(m => m.sprite), false);
  if (!hits.length) return null;
  const m = markers.find(x => x.sprite === hits[0].object);
  return m ? m.slot : null;
}

/** 点地面：射线打地形网格（不是平面），山坡上也能走对地方。 */
function pickGround(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  if (terrainMesh) {
    const hits = ray.intersectObject(terrainMesh, false);
    if (hits.length) {
      const p = hits[0].point;
      if (Math.hypot(p.x, p.z) <= WORLD_R - 2) return { x: p.x, z: p.z };
      return null;
    }
  }
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pt = new THREE.Vector3();
  if (!ray.ray.intersectPlane(plane, pt)) return null;
  if (Math.hypot(pt.x, pt.z) > WORLD_R - 2) return null;
  return { x: pt.x, z: pt.z };
}

/* ============================ 面板 ============================ */
function openSlot(slot) {
  S.activeSlot = slot;
  closeReview();
  $('slotPanel').hidden = false;
  $('slotWhere').textContent = `${slot.zone} · ${slot.label} · 第 ${slot.num} 个位置`;
  $('slotWord').textContent = slot.word || '（空位）';
  $('slotGloss').textContent = slot.occ ? [slot.occ.phonetic, slot.occ.gloss].filter(Boolean).join('  ') : '把今天要记的词放进来';
  $('mnemonicInput').value = slot.occ ? slot.occ.mnemonic || '' : '';
  $('mnemonicCount').textContent = `${$('mnemonicInput').value.length} / 300`;
  $('slotRoute').textContent = slot.occ ? routeLabel(slot.occ.route) : '';
  $('swapInput').value = slot.word || '';
  $('swapMsg').textContent = '';
  $('candBox').hidden = true;
  $('candBox').innerHTML = '';
  $('btnClearSlot').disabled = !slot.occ;
  renderImageSection(slot);
  refreshMarkerLook();
}

function renderImageSection(slot) {
  const occ = slot.occ;
  const box = $('imgBox');
  const prev = $('imgPreview');
  const status = $('imgMsg');
  const btnMesh = $('btnMesh');
  const btnImg = $('btnGenImage');
  const sel = $('imgStyle');
  if (!box) return;
  box.hidden = !occ;
  if (!occ) return;
  if (occ.imageUrl) {
    prev.src = occ.imageUrl;
    prev.hidden = false;
    btnMesh.hidden = false;
    btnMesh.textContent = occ.meshReady ? '已立成 3D · 收起' : '立成 3D';
    status.textContent = occ.meshReady ? '这块浮雕已经立在编号旁边了。' : '图有了，点「立成 3D」把它立到编号旁。';
  } else {
    prev.hidden = true;
    prev.removeAttribute('src');
    btnMesh.hidden = true;
    status.textContent = '把上面那句联想画成图，再立成 3D 立在编号旁。';
  }
  btnImg.disabled = false;
  btnImg.textContent = occ.imageUrl ? '重画一张' : '让 AI 画出来';
  if (sel && occ.imageStyle) sel.value = occ.imageStyle;
}

function closeSlot() {
  S.activeSlot = null;
  $('slotPanel').hidden = true;
  refreshMarkerLook();
}

function routeLabel(r) {
  return { origin: '词源', sound: '谐音', scene: '画面' }[r] || '';
}

async function saveMnemonic() {
  const slot = S.activeSlot;
  if (!slot || !slot.occ) return;
  const text = $('mnemonicInput').value.trim();
  try {
    const data = await api('/api/palace/slot', {
      method: 'POST',
      body: JSON.stringify({ slotId: slot.id, mnemonic: text }),
    });
    slot.occ = data.placed;
    slot.word = data.placed.word;
    $('swapMsg').textContent = '已保存';
  } catch (e) {
    $('swapMsg').textContent = '保存失败：' + e.message;
  }
}

async function generateCandidates() {
  const slot = S.activeSlot;
  if (!slot || !slot.word) { $('swapMsg').textContent = '这个位置还没有词'; return; }
  const box = $('candBox');
  const btn = $('btnGenCand');
  btn.disabled = true;
  btn.textContent = '生成中…';
  try {
    const data = await api('/api/palace/mnemonic', { method: 'POST', body: JSON.stringify({ word: slot.word }) });
    if (!data.ok) {
      box.hidden = false;
      box.innerHTML = '';
      const d = document.createElement('div');
      d.className = 'msg';
      d.textContent = data.reason === 'no_llm' ? '还没配置 AI 服务商，先自己想一条也行。' : '这次没生成出来，可以再点一次。';
      box.appendChild(d);
      return;
    }
    box.hidden = false;
    box.innerHTML = '';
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

async function swapWord() {
  const slot = S.activeSlot;
  if (!slot) return;
  const word = $('swapInput').value.trim();
  if (!word) return;
  try {
    const data = await api('/api/palace/assign', { method: 'POST', body: JSON.stringify({ slotId: slot.id, word }) });
    S.stats = data.stats;
    await loadState();
    const again = S.slots.find(s => s.id === slot.id);
    buildMarkers();
    openSlot(again);
    updateHud();
    $('swapMsg').textContent = data.placed.gloss ? '已放入' : '已放入（本地词库没有这个词的释义）';
  } catch (e) {
    $('swapMsg').textContent = '放入失败：' + e.message;
  }
}

async function clearSlot() {
  const slot = S.activeSlot;
  if (!slot || !slot.occ) return;
  try {
    const data = await api('/api/palace/assign', { method: 'POST', body: JSON.stringify({ slotId: slot.id, word: '' }) });
    S.stats = data.stats;
    await loadState();
    const again = S.slots.find(s => s.id === slot.id);
    buildMarkers();
    openSlot(again);
    updateHud();
    $('swapMsg').textContent = '已取下（词的复习记录不受影响）';
  } catch (e) {
    $('swapMsg').textContent = '取下失败：' + e.message;
  }
}

/* ---------- 生图 → 3D ---------- */
async function generateSlotImage() {
  const slot = S.activeSlot;
  if (!slot || !slot.occ) { $('imgMsg').textContent = '这个位置还没有词'; return; }
  const btn = $('btnGenImage');
  const status = $('imgMsg');
  const mnemonic = $('mnemonicInput').value.trim();
  if (!mnemonic) {
    status.textContent = '先在上面写一句联想，再让 AI 画——它只画你写的那句。';
    return;
  }
  btn.disabled = true;
  btn.textContent = '画图中…';
  status.textContent = '正在让服务端渲染这张图，通常十几秒…';
  try {
    const style = $('imgStyle') ? $('imgStyle').value : 'ink';
    const data = await api('/api/palace/image', {
      method: 'POST',
      body: JSON.stringify({ slotId: slot.id, mnemonic, style }),
    });
    slot.occ = data.placed;
    slot.word = data.placed.word;
    renderImageSection(slot);
    status.textContent = '图出来了。确认像你写的那句，再点「立成 3D」。';
  } catch (e) {
    status.textContent = '画图失败：' + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = slot.occ && slot.occ.imageUrl ? '重画一张' : '让 AI 画出来';
  }
}

async function toggleMesh() {
  const slot = S.activeSlot;
  if (!slot || !slot.occ) return;
  const want = !slot.occ.meshReady;
  try {
    const data = await api('/api/palace/mesh', { method: 'POST', body: JSON.stringify({ slotId: slot.id, meshReady: want }) });
    slot.occ = data.placed;
    await loadState();
    const again = S.slots.find(s => s.id === slot.id);
    buildMarkers();
    openSlot(again);
    $('imgMsg').textContent = want ? '立起来了——就在编号旁边。' : '已收起浮雕。';
  } catch (e) {
    $('imgMsg').textContent = '操作失败：' + e.message;
  }
}

/* ---------- 在脚下立编号 ---------- */
async function addSlotHere() {
  const btn = $('btnAddSlot');
  if (btn) btn.disabled = true;
  const zone = zoneAt(S.cam.x, S.cam.z);
  try {
    const data = await api('/api/palace/add-slot', {
      method: 'POST',
      body: JSON.stringify({
        x: Math.round(S.cam.x * 10) / 10,
        z: Math.round(S.cam.z * 10) / 10,
        zone: zone.name,
      }),
    });
    S.stats = data.stats;
    await loadState();
    buildMarkers();
    updateHud();
    const added = S.slots.find(s => s.id === data.slot.id);
    if (added) openSlot(added);
    toastLine(`已在「${zone.name}」立了第 ${S.slots.length} 个编号`);
  } catch (e) {
    toastLine(e.message);
  } finally {
    if (btn) btn.disabled = false;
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

/* ============================ 复习 ============================ */
function startReview() {
  const filled = S.slots.filter(s => s.word);
  if (!filled.length) {
    $('proxLabel').textContent = '';
    closeSlot();
    $('doneBox').hidden = false;
    $('doneTitle').textContent = '宫殿里还没有词';
    $('doneSub').textContent = '走到任意编号位置，点一下，把今天要记的词放进去。也可以按「在脚下立编号」自己加一个。';
    return;
  }
  S.gradeQueue = filled.map(s => ({ slotId: s.id }));
  S.gradeIdx = 0;
  S.gradeLog = [];
  S.reviewOpen = true;
  S.mapMode = false;
  $('slotPanel').hidden = true;
  S.activeSlot = null;
  $('reviewPanel').hidden = false;
  showReviewStep();
}

function currentReviewSlot() {
  const q = S.gradeQueue[S.gradeIdx];
  if (!q) return null;
  return S.slots.find(s => s.id === q.slotId) || null;
}

/** 复习时平滑走到编号前方（不是一帧瞬移），保留方位感。 */
function moveToSlot(slot) {
  const fromX = S.cam.x, fromZ = S.cam.z;
  const dx = fromX - slot.x;
  const dz = fromZ - slot.z;
  const d = Math.hypot(dx, dz) || 1;
  const back = 2.0;
  const toX = slot.x + (dx / d) * back;
  const toZ = slot.z + (dz / d) * back;
  const toYaw = Math.atan2(-(slot.x - toX), -(slot.z - toZ));
  S.tween = {
    fromX, fromZ, fromYaw: S.cam.yaw, fromPitch: S.cam.pitch,
    toX, toZ, toYaw, toPitch: -0.06,
    t0: performance.now(), dur: 620,
  };
}

function showReviewStep() {
  const slot = currentReviewSlot();
  if (!slot) return finishReview();
  S.revealed = false;
  S.reviewStartedAt = performance.now();
  moveToSlot(slot);
  $('rvWhere').textContent = `${slot.zone} · ${slot.label} · 第 ${slot.num} 个位置`;
  $('rvProgress').textContent = `${S.gradeIdx + 1} / ${S.gradeQueue.length}`;
  $('rvCue').textContent = '看清这个位置，先在心里回想放了什么。';
  $('rvReveal').hidden = true;
  $('rvGrades').hidden = true;
  $('btnReveal').hidden = false;
  $('rvFoot').textContent = '';
}

function revealAnswer() {
  const slot = currentReviewSlot();
  if (!slot || S.revealed) return;
  S.revealed = true;
  $('rvWord').textContent = slot.word;
  $('rvGloss').textContent = [slot.occ?.phonetic, slot.occ?.gloss].filter(Boolean).join('  ');
  $('rvMnemonic').textContent = slot.occ?.mnemonic || '（这个位置还没写联想）';
  $('rvReveal').hidden = false;
  $('btnReveal').hidden = true;
  $('rvGrades').hidden = false;
  $('rvFoot').textContent = '想得起来 → 顺畅；想起来了但很费劲 → 费劲；想不起来 → 会排到明天再考。';
}

function gradeCurrent(grade) {
  const slot = currentReviewSlot();
  if (!slot) return;
  const elapsed = Math.round(performance.now() - S.reviewStartedAt);
  S.gradeLog.push({ slotId: slot.id, grade, startedAt: new Date(Date.now() - elapsed).toISOString(), durationMs: elapsed });
  S.gradeIdx += 1;
  showReviewStep();
}

async function finishReview() {
  const items = S.gradeLog.slice();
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
    $('doneSub').textContent = `共 ${items.length} 个位置：顺畅 ${good} · 费劲 ${hard} · 想不起来 ${again}\n`
      + (again ? '想不起来的词明天会回到复习队列，错题本也会记一笔。' : '全部想起来了，明天按记忆节奏再见。');
    await loadState();
    buildMarkers();
    refreshMarkerLook();
    updateHud();
  } catch (e) {
    $('doneBox').hidden = false;
    $('doneTitle').textContent = '成绩没记上';
    $('doneSub').textContent = e.message;
  }
}

function closeReview() {
  S.reviewOpen = false;
  $('reviewPanel').hidden = true;
}

/* ============================ 地图 ============================ */
function toggleMap() {
  S.mapMode = !S.mapMode;
  $('mapBar').hidden = !S.mapMode;
  if (S.mapMode) {
    closeSlot();
    S.walkTarget = null;
    S.tween = null;
    const st = S.stats || { occupied: 0, slots: 0, due: 0 };
    $('mapStat').textContent = `${st.occupied} / ${st.slots} 个位置已放词 · ${st.due} 词到期`;
    renderMapZones();
  }
}

/** 鸟瞰条上的区域快捷入口：点一个区域直接落过去，手机上也点得到。 */
function renderMapZones() {
  const box = $('mapZones');
  if (!box) return;
  if (box.dataset.ready === '1') return;
  box.dataset.ready = '1';
  ZONES.forEach((z) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill zone-pill';
    b.textContent = z.name;
    b.addEventListener('click', () => {
      S.cam.x = z.x;
      S.cam.z = z.z + 7;
      S.cam.y = groundY(S.cam.x, S.cam.z);
      // 面朝区域中心（不是背对）：yaw 由「从脚下指向地标」的方向反推
      const dx = z.x - S.cam.x;
      const dz = z.z - S.cam.z;
      S.cam.yaw = Math.atan2(-dx, -dz);
      S.cam.pitch = -0.04;
      S.mapMode = false;
      $('mapBar').hidden = true;
      toastLine('已落在「' + z.name + '」');
    });
    box.appendChild(b);
  });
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
  if (Math.hypot(pt.x, pt.z) > WORLD_R - 2) return;
  S.cam.x = pt.x;
  S.cam.z = pt.z;
  S.cam.y = groundY(pt.x, pt.z);
  const z = zoneAt(pt.x, pt.z);
  const dx = z.x - S.cam.x, dz = z.z - S.cam.z;
  if (Math.hypot(dx, dz) > 1.5) S.cam.yaw = Math.atan2(-dx, -dz);
  S.cam.pitch = -0.04;
  S.mapMode = false;
  $('mapBar').hidden = true;
  toastLine('已落在「' + z.name + '」');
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
      S.walkTarget = null;
      S.tween = null;
      e.preventDefault();
      return;
    }
    if (k === 'e') {
      const s = slotInSight();
      if (s) openSlot(s);
      else if (!S.reviewOpen) closeSlot();
      e.preventDefault();
    } else if (k === 'r') {
      if (!S.reviewOpen) startReview();
      e.preventDefault();
    } else if (k === 'm') {
      toggleMap();
      e.preventDefault();
    } else if (k === 'v') {
      S.labelsMode = S.labelsMode === 'num' ? 'word' : 'num';
      toastLine(S.labelsMode === 'word' ? '显示词名' : '只显示编号');
      e.preventDefault();
    } else if (k === 'g') {
      addSlotHere();
      e.preventDefault();
    } else if (k === 'escape') {
      if (S.mapMode) { S.mapMode = false; $('mapBar').hidden = true; }
      closeSlot(); closeReview();
      $('helpBox').hidden = true;
      $('doneBox').hidden = true;
      e.preventDefault();
    }
  });

  window.addEventListener('keyup', (e) => {
    const map = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd' };
    const k = e.key.toLowerCase();
    if (k === 'shift') S.running = false;
    S.keys.delete(map[k] || k);
  });

  el.addEventListener('click', async (ev) => {
    if (S.dragMoved) { S.dragMoved = false; return; }
    // 地图模式：点哪落哪
    if (S.mapMode) { mapTeleport(ev); return; }
    if (S.reviewOpen || !$('slotPanel').hidden) return;
    const picked = pickSlotAt(ev);
    if (picked) { openSlot(picked); return; }
    const s = slotInSight();
    if (s) { openSlot(s); return; }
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
      S.cam.pitch = clamp(S.cam.pitch - e.movementY * 0.0022, -1.2, 1.2);
    } else if (S.dragging) {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) S.dragMoved = true;
      S.cam.yaw -= e.movementX * TURN_DRAG;
      S.cam.pitch = clamp(S.cam.pitch - e.movementY * TURN_DRAG, -1.2, 1.2);
    }
  });

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && !S.locked) { S.dragging = true; S.dragMoved = false; }
  });
  window.addEventListener('pointerup', () => { S.dragging = false; });

  let touchX = 0, touchY = 0, touchMoved = false;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    touchX = e.touches[0].clientX; touchY = e.touches[0].clientY; touchMoved = false;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - touchX, dy = t.clientY - touchY;
    if (Math.abs(dx) + Math.abs(dy) > 8) touchMoved = true;
    S.cam.yaw -= dx * 0.004;
    S.cam.pitch = clamp(S.cam.pitch - dy * 0.004, -1.2, 1.2);
    touchX = t.clientX; touchY = t.clientY;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (touchMoved) return;
    const t = e.changedTouches && e.changedTouches[0];
    if (S.mapMode) { if (t) mapTeleport(t); return; }
    if (t) { const picked = pickSlotAt(t); if (picked) { openSlot(picked); return; } }
    const s = slotInSight();
    if (s) { openSlot(s); return; }
    if (t) {
      const hit = pickGround(t);
      if (hit) { S.walkTarget = hit; S.tween = null; }
    }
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
  const dt = Math.min(clock.getDelta(), 0.05);
  stepMove(dt);
  clampToWorld();
  applyCamera();
  refreshMarkerLook();

  // 靠近提示 + HUD 最近编号
  if (!S.mapMode) {
    const near = slotInSight();
    if (near && !S.reviewOpen && $('slotPanel').hidden) {
      $('proximity').hidden = false;
      $('proxNum').textContent = String(near.num);
      $('proxLabel').textContent = near.word ? `${near.label}` : `${near.label}（空位）`;
    } else {
      $('proximity').hidden = true;
    }
    let best = null, bestD = Infinity;
    for (const s of S.slots) {
      const d = Math.hypot(s.x - S.cam.x, s.z - S.cam.z);
      if (d < bestD) { bestD = d; best = s; }
    }
    S.nearest = best ? { num: best.num, d: bestD, word: best.word } : null;
    if (best) {
      const f = forwardDir();
      const dx = best.x - S.cam.x, dz = best.z - S.cam.z;
      const ang = Math.atan2(dx * f.z - dz * f.x, dx * f.x + dz * f.z);
      const arrow = Math.abs(ang) < 0.4 ? '↑' : (ang > 2.4 || ang < -2.4 ? '↓' : (ang > 0 ? '→' : '←'));
      $('hudNear').textContent = `最近 #${best.num} ${arrow} ${bestD.toFixed(0)}m`;
    }
    const z = zoneAt(S.cam.x, S.cam.z);
    if (z && $('hudRoom').textContent !== z.name) $('hudRoom').textContent = z.name;
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

/* ============================ 启动 ============================ */
async function boot() {
  try {
    initThree();
    // bindInput() 依赖 renderer.domElement，必须在 initThree() 之后绑定
    bindInput();
    await loadState();
    buildWorld();
    buildMarkers();
    refreshMarkerLook();

    // 出生点：旧镇市集的南口，面朝 +z（市集方向），一眼看到编号与地标
    S.cam.x = 3;
    S.cam.z = 17;
    S.cam.y = groundY(S.cam.x, S.cam.z);
    S.cam.yaw = Math.PI;
    S.cam.pitch = -0.02;
    applyCamera();

    S.canLock = hasSecureContext();
    $('boot').hidden = true;
    $('hud').hidden = false;
    if (!S.canLock) {
      $('lockHintText').textContent = '当前是 HTTP 访问：拖动画面转头，点地面走过去。';
      $('btnLock').hidden = true;
      $('lockHint').hidden = false;
    } else {
      $('lockHintText').textContent = '点一下画面进入第一人称（也可直接拖动）';
      $('btnLock').hidden = false;
      $('lockHint').hidden = false;
    }

    if (!S.stats || !S.stats.occupied) $('helpBox').hidden = false;

    requestAnimationFrame(() => { clock.start(); tick(); });

    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'palace:ready', stats: S.stats }, location.origin);
      }
    } catch { /* 忽略 */ }
  } catch (e) {
    $('bootMsg').textContent = e.message === 'UNAUTHORIZED'
      ? '登录已过期，请回到主站重新登录后再打开宫殿。'
      : ('打开失败：' + e.message);
  }
}

/* ============================ 界面事件 ============================ */
function bindUI() {
  $('slotClose').addEventListener('click', closeSlot);
  $('btnSaveMnemonic').addEventListener('click', saveMnemonic);
  $('btnGenCand').addEventListener('click', generateCandidates);
  $('btnClearSlot').addEventListener('click', clearSlot);
  $('btnSwap').addEventListener('click', swapWord);
  $('swapInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) swapWord(); });
  $('mnemonicInput').addEventListener('input', () => {
    $('mnemonicCount').textContent = `${$('mnemonicInput').value.length} / 300`;
  });
  $('btnGenImage').addEventListener('click', generateSlotImage);
  $('btnMesh').addEventListener('click', toggleMesh);

  $('btnReview').addEventListener('click', () => { if (!S.reviewOpen) startReview(); });
  $('btnReveal').addEventListener('click', revealAnswer);
  $('rvQuit').addEventListener('click', () => { closeReview(); });
  document.querySelectorAll('#rvGrades .grade').forEach((b) => {
    b.addEventListener('click', () => gradeCurrent(b.dataset.grade));
  });

  $('btnHelp').addEventListener('click', () => { $('helpBox').hidden = false; });
  $('btnHelpClose').addEventListener('click', () => { $('helpBox').hidden = true; });
  $('btnDoneBack').addEventListener('click', () => { $('doneBox').hidden = true; });
  $('btnLock').addEventListener('click', requestLock);
  $('btnAddSlot').addEventListener('click', addSlotHere);
  $('btnMap').addEventListener('click', toggleMap);
  $('btnMapExit').addEventListener('click', () => { S.mapMode = false; $('mapBar').hidden = true; });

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
    if (d.type === 'palace:command' && d.command === 'map') toggleMap();
  });
}

bindUI();
boot();

/* 只读调试探针：供门禁用真实浏览器断言「镜头真的动了 / 开放世界真的连成一片」。
   写 window 上的只读快照，不暴露任何写入口，也不参与业务逻辑。 */
window.__palaceProbe = {
  ready: () => !!S.palace && markers.length > 0 && $('boot').hidden === true,
  cam: () => ({ x: S.cam.x, z: S.cam.z, y: S.cam.y, yaw: S.cam.yaw, pitch: S.cam.pitch }),
  slotCount: () => S.slots.length,
  activeSlotId: () => (S.activeSlot ? S.activeSlot.id : null),
  panelOpen: () => $('slotPanel').hidden === false,
  reviewOpen: () => S.reviewOpen,
  doneBoxOpen: () => $('doneBox').hidden === false,
  mapOpen: () => S.mapMode,
  zoneAt: () => zoneAt(S.cam.x, S.cam.z).name,
  groundY: (x, z) => groundY(x, z),
  imagePanels: () => S.imagePanels.length,
  reliefBuilt: () => S.imagePanels.filter(p => p.group.userData.relief).length,
  labelsMode: () => S.labelsMode,
  nearest: () => S.nearest,
  markersScreen: () => {
    const out = [];
    const v = new THREE.Vector3();
    for (const m of markers) {
      v.set(m.slot.x, m.slot.y + EYE + 0.02, m.slot.z).project(camera);
      out.push({
        id: m.slot.id,
        num: m.slot.num,
        x: Math.round((v.x * 0.5 + 0.5) * window.innerWidth),
        y: Math.round((-v.y * 0.5 + 0.5) * window.innerHeight),
        inFront: v.z < 1,
      });
    }
    return out;
  },
  // 地形高度采样：证明「不是平地、不是一排房间」
  terrainSample: () => {
    const pts = [[0, 0], [26, 18], [-30, -14], [31, 11], [-7, -29], [12, -6]];
    return pts.map(([x, z]) => ({ x, z, y: Number(groundY(x, z).toFixed(2)) }));
  },
};

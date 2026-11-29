/* 世界层（v5.2.0）：地形、天空、道路、街区地标、散布装饰
 *
 * 旧版的问题不是「东西少」，而是**没有地方感**：
 *   地面是一整块单色绿，天空是一张渐变图，街区之间只有一圈更绿的圆盘，
 *   走进去分不清自己在哪。用户说「太简陋」就是这个意思。
 *
 * 这一层解决三件事：
 *   ① 有光：ACES 色调映射 + 暖阳 + 冷补光 + 与天际线同色的雾，画面不再灰绿一片。
 *   ② 有地貌：起伏 + 坡面露岩 + 低洼积水 + 远山剪影 + 云影。
 *   ③ 有地标：每个街区造一座 8~20m 的地标（兽径的角门、旧镇的钟楼、作坊的熔炉…），
 *      远远看见就知道走到哪了；街区之间有碎石路连着，不再是「荒地上撒物件」。
 *
 * 所有装饰都用 InstancedMesh 或合并几何，避免上千个 draw call。
 */

import * as THREE from './vendor/three.module.min.js';
import { Buf, C, shade, rndOf, box, cyl, cylT, cone, sph, ico, torus, disc, panel, limb, finish, tree, rock } from './kit.js';

/* ============================ 天空与光 ============================ */

/** 天空：渐变穹顶 + 太阳 + 几层云带。
 *  旧版只有一个 8×256 的竖向渐变贴图，看上去像一张灰蓝色壁纸。 */
export function buildSky(scene) {
  const cv = document.createElement('canvas');
  cv.width = 16; cv.height = 512;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.00, '#4e7fa6');
  grad.addColorStop(0.20, '#6f9dc0');
  grad.addColorStop(0.40, '#a3bccb');
  grad.addColorStop(0.56, '#cfd6cb');
  grad.addColorStop(0.70, '#e6ddc6');
  grad.addColorStop(0.84, '#f0e3c8');
  grad.addColorStop(1.00, '#d7c6a6');
  g.fillStyle = grad; g.fillRect(0, 0, 16, 512);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(900, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false })
  );
  scene.add(dome);

  // 太阳：一枚柔和的圆盘（不画天空盒贴图，避免在不同角度出现接缝）
  const sunCv = document.createElement('canvas');
  sunCv.width = sunCv.height = 128;
  const sg = sunCv.getContext('2d');
  const rg = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  rg.addColorStop(0, 'rgba(255,252,235,1)');
  rg.addColorStop(0.35, 'rgba(255,242,200,0.75)');
  rg.addColorStop(1, 'rgba(255,236,190,0)');
  sg.fillStyle = rg; sg.fillRect(0, 0, 128, 128);
  const sunTex = new THREE.CanvasTexture(sunCv);
  sunTex.colorSpace = THREE.SRGBColorSpace;
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  sun.scale.set(150, 150, 1);
  sun.position.set(-320, 240, -520);
  scene.add(sun);

  // 云：几片低对比的横带，缓慢飘
  const clouds = [];
  const cloudTex = makeCloudTexture();
  for (let i = 0; i < 7; i++) {
    const r = rndOf(9137, i);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.26 + r * 0.16, depthWrite: false, fog: false }));
    const w = 190 + rndOf(9137, 10 + i) * 260;
    sp.scale.set(w, w * 0.42, 1);
    sp.position.set((r - 0.5) * 1100, 150 + rndOf(9137, 20 + i) * 80, (rndOf(9137, 30 + i) - 0.5) * 1100);
    scene.add(sp);
    clouds.push({ sp, speed: 0.35 + r * 0.5 });
  }

  return {
    dome, sun, clouds,
    sunDir: new THREE.Vector3(-0.42, 0.62, -0.66).normalize(),
    tick(dt) {
      for (const c of clouds) {
        c.sp.position.x += c.speed * dt;
        if (c.sp.position.x > 700) c.sp.position.x = -700;
      }
    },
  };
}

function makeCloudTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d');
  for (let i = 0; i < 14; i++) {
    const x = 40 + rndOf(4471, i) * 176;
    const y = 50 + rndOf(4471, 20 + i) * 40;
    const r = 22 + rndOf(4471, 40 + i) * 34;
    const rg = g.createRadialGradient(x, y, 1, x, y, r);
    rg.addColorStop(0, 'rgba(255,253,246,0.85)');
    rg.addColorStop(1, 'rgba(255,250,240,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 光照：暖阳 + 天光 + 冷补光。旧版只有一盏半球光和一盏方向光，颜色偏灰。 */
export function buildLights(scene, sunDir) {
  // 天光：上方偏冷、下方反弹暖土色（旧版下半球是暗橄榄，草地因此发闷）
  const hemi = new THREE.HemisphereLight(0xe8f2fb, 0x8d7a55, 1.9);
  scene.add(hemi);
  // 主光：午后暖阳，强度给足，斜面才有层次
  const sun = new THREE.DirectionalLight(0xfff0cf, 2.6);
  sun.position.copy(sunDir).multiplyScalar(160);
  scene.add(sun);
  // 补光：不再是冷蓝（那会把草压成灰绿），改成偏暖的中性反光
  const fill = new THREE.DirectionalLight(0xcfd8ff, 0.42);
  fill.position.set(74, 46, 96);
  scene.add(fill);
  // 一点点环境光，避免背光面全黑
  scene.add(new THREE.AmbientLight(0x7d8a6a, 0.34));
  return { hemi, sun, fill };
}

/** 远山：三圈不同距离的低多边形山脊剪影，给地平线层次。
 *  旧版地平线就是一块绿毯直接切到天空，看起来像未完成的场景。 */
export function buildFarHills(scene, groundY) {
  // 三层远山：近的偏青绿、远的偏雾蓝，明度逐层抬 —— 天际线才有「纵深」
  const rings = [
    { r: 430, h: 54, color: 0x7d9184, n: 26, jag: 0.55 },
    { r: 620, h: 78, color: 0x93a6a6, n: 22, jag: 0.45 },
    { r: 820, h: 104, color: 0xa9bcc0, n: 18, jag: 0.35 },
  ];
  // 远山是三圈**宽缓的坡面**，不是一排锥。
  // 关键在宽度：每座峰的半径要接近它的高度（h*1.6~2.2），才会像山不像尖刺；
  // 峰与峰之间留鞍部，靠低频正弦给每条山脊不同的起伏。
  rings.forEach((ring, ri) => {
    const b = new Buf(3600);
    const base = -10;
    const N = ring.n;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + ri * 0.7;
      const rr = ring.r + Math.sin(a * 1.7 + ri * 2.1) * ring.r * 0.06;
      // 低频起伏：相邻两峰高度差控制在 40% 以内，山脊才连贯
      const k = 0.72 + 0.22 * Math.sin(a * 1.9 + ri * 1.3) + 0.12 * Math.sin(a * 3.7 + ri * 0.4);
      const hgt = ring.h * k;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      // 坡很宽：半径 ≈ 高度的 1.9 倍，压出「山麓」而不是「锥尖」
      const rad = hgt * 1.9;
      cone(b, rad, hgt, shade(ring.color, 0.97 + k * 0.05), { x, y: base + hgt / 2, z, seg: 5, ry: a });
      // 次峰：矮一半、偏一侧，补出山的层次，但不比主峰更尖
      const h2 = hgt * (0.45 + rndOf(7717, ri * 40 + i) * 0.25);
      const a2 = a + (rndOf(7717, ri * 60 + i) - 0.5) * 0.16;
      cone(b, h2 * 1.8, h2, shade(ring.color, 1.03), { x: Math.cos(a2) * (rr - rad * 0.22), y: base + h2 / 2, z: Math.sin(a2) * (rr - rad * 0.22), seg: 5, ry: a2 });
    }
    const mesh = finish(b, { rough: 1 });
    mesh.material.fog = true;
    scene.add(mesh);
  });
}

/* ============================ 地形 ============================ */

/** 地形：顶点色 + 坡面露岩 + 低洼积水 + 细碎色斑。
 *  旧版只有三色（草/枯草/土）按斜率混合，远看是一整块均匀绿。 */
export function buildTerrain(scene, groundY, zones, opts = {}) {
  const R = opts.radius || 300;
  const SEG = opts.segments || 190;
  const geo = new THREE.PlaneGeometry(R * 2, R * 2, SEG, SEG);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  // 草地整体提亮一级：旧版 0x6d8348 在色调映射后几乎变成灰绿，
  // 这正是用户说的「简陋」——远看只是一块闷色毯子。
  const cGrass = new THREE.Color(0x86994f);
  const cGrass2 = new THREE.Color(0x9dab61);
  const cDry = new THREE.Color(0xb8a468);
  const cEarth = new THREE.Color(0x8f7550);
  const cRock = new THREE.Color(0x9d9587);
  const cMud = new THREE.Color(0x6b6040);
  const cWaterEdge = new THREE.Color(0x6d8a76);
  const tmp = new THREE.Color();
  const waterLevel = opts.waterLevel === undefined ? -1.6 : opts.waterLevel;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = -pos.getY(i);
    const h = groundY(x, z);
    pos.setZ(i, h);
    // 坡度：越陡越露岩
    const hx = groundY(x + 1.6, z) - groundY(x - 1.6, z);
    const hz = groundY(x, z + 1.6) - groundY(x, z - 1.6);
    const slope = Math.min(1, Math.hypot(hx, hz) / 3.0);
    // 低频色斑 + 高频颗粒：两层叠加，避免大面积纯色
    const low = (Math.sin(x * 0.037 + 1.2) * Math.cos(z * 0.029 - 0.7) + 1) / 2;
    const high = (Math.sin(x * 0.61) * Math.cos(z * 0.53) + 1) / 2;
    tmp.copy(cGrass).lerp(cGrass2, low * 0.85);
    tmp.lerp(cDry, clampNum(low * 0.55 + high * 0.18, 0, 1) * 0.55);
    tmp.lerp(cEarth, slope * 0.8);
    tmp.lerp(cRock, clampNum((slope - 0.45) * 2.2, 0, 1) * 0.75);
    // 高处偏岩、低处偏湿泥；接近水面的一圈发青
    tmp.lerp(cRock, clampNum((h - 7) / 6, 0, 1) * 0.4);
    if (h < waterLevel + 0.35) tmp.lerp(cMud, clampNum((waterLevel + 0.35 - h) * 1.6, 0, 1) * 0.8);
    if (h < waterLevel + 1.4) tmp.lerp(cWaterEdge, clampNum((waterLevel + 1.4 - h) / 1.2, 0, 1) * 0.35);
    // 极细的颤动，破掉「规则网格」感
    const jit = 0.94 + high * 0.12;
    // 航空透视：远处地面往雾色靠 12%，近处保持饱和 —— 世界显得更深，不是一整片平绿
    const far = Math.min(1, Math.hypot(x, z) / 320) * 0.12;
    tmp.lerp(new THREE.Color(0xd6cfba), far);
    colors[i * 3] = tmp.r * jit; colors[i * 3 + 1] = tmp.g * jit; colors[i * 3 + 2] = tmp.b * jit;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);

  // 水面：一张半透明平面，只在地形低洼处露出来（不做反射，省开销）
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(R * 2, R * 2, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x3f6274, transparent: true, opacity: 0.82, roughness: 0.22, metalness: 0.16 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = waterLevel;
  scene.add(water);

  return { mesh, water, waterLevel };
}

function clampNum(v, a, b) { return Math.max(a, Math.min(b, v)); }

/* ============================ 道路 ============================ */

/** 街区之间的碎石路。用一条折线铺面片，整条路合并成一个几何体。 */
export function buildRoads(scene, zones, groundY) {
  if (!zones.length) return null;
  // 以最近的邻居两两相连，形成一张稀疏路网
  const edges = [];
  const seen = new Set();
  for (const z of zones) {
    const near = zones
      .filter(o => o !== z)
      .map(o => ({ o, d: Math.hypot(o.x - z.x, o.z - z.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    for (const n of near) {
      const key = [z.name, n.o.name].sort().join('|');
      if (seen.has(key) || n.d > 190) continue;
      seen.add(key);
      edges.push([z, n.o]);
    }
  }
  const b = new Buf(6000);
  const W = 1.5;
  for (const [a, c] of edges) {
    const dx = c.x - a.x, dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const steps = Math.max(4, Math.round(len / 3));
    // 轻微弯曲，避免所有路都是直线（直线路网看着像工程图）
    const bend = ((rndOf(3319, Math.round(a.x + c.z)) - 0.5) * 0.22);
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const p0 = roadPoint(a, c, t0, bend), p1 = roadPoint(a, c, t1, bend);
      const mx = (p0.x + p1.x) / 2, mz = (p0.z + p1.z) / 2;
      const ang = Math.atan2(p1.z - p0.z, p1.x - p0.x);
      const seg = Math.hypot(p1.x - p0.x, p1.z - p0.z) + 0.12;
      const y = (groundY(p0.x, p0.z) + groundY(p1.x, p1.z)) / 2;
      // 路面：微微高出地面，避免 z-fighting
      const tone = shade(C.dust, 0.9 + rndOf(3319, i) * 0.18);
      b.add(PLANE, mat4(mx, y + 0.045, mz, W, seg, 1, -Math.PI / 2, -ang, 0), tone);
      // 路边石：每隔一段放两颗
      if (i % 2 === 0) {
        for (const side of [-1, 1]) {
          const ox = Math.cos(ang + Math.PI / 2) * (W * 0.62) * side;
          const oz = Math.sin(ang + Math.PI / 2) * (W * 0.62) * side;
          b.add(ICO, mat4(mx + ox, y + 0.12, mz + oz, 0.16, 0.11, 0.16, 0, rndOf(3319, i + side * 7) * 3, 0), shade(C.stone, 1.0));
        }
      }
    }
  }
  if (!b.verts) return null;
  const mesh = finish(b, { rough: 0.98 });
  mesh.renderOrder = 0;
  scene.add(mesh);
  return mesh;
}

function roadPoint(a, c, t, bend) {
  const dx = c.x - a.x, dz = c.z - a.z;
  const nx = -dz, nz = dx;
  const len = Math.hypot(dx, dz) || 1;
  const k = Math.sin(t * Math.PI) * bend * len;
  return { x: a.x + dx * t + (nx / len) * k, z: a.z + dz * t + (nz / len) * k };
}

const PLANE = new THREE.PlaneGeometry(1, 1, 1, 1).toNonIndexed();
const ICO = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
const _m = new THREE.Matrix4(), _q2 = new THREE.Quaternion(), _e2 = new THREE.Euler(), _v2 = new THREE.Vector3(), _s2 = new THREE.Vector3();
function mat4(x, y, z, sx, sy, sz, rx, ry, rz) {
  _e2.set(rx || 0, ry || 0, rz || 0, 'YXZ');
  _q2.setFromEuler(_e2);
  _v2.set(x, y, z); _s2.set(sx, sy, sz);
  return _m.compose(_v2, _q2, _s2);
}

/* ============================ 街区地标 ============================ */
/*
 * 每类街区一座「一看就知道在哪」的大件。这是「开放世界」和「荒地上撒物件」的分界：
 * 远远看见熔炉的烟，就知道作坊到了；看见钟楼，就知道进了旧镇。
 */

const LANDMARKS = {
  beast(b, s) {
    // 兽径：两根兽角架起的木门 + 骨堆
    for (const x of [-2.6, 2.6]) cylT(b, 0.28, 0.4, 4.2, C.woodDark, { x, y: 2.1, seg: 7 });
    box(b, 6.0, 0.4, 0.5, C.wood, { y: 4.3 });
    for (const x of [-2.6, 2.6]) {
      cone(b, 0.34, 1.5, C.paperDark, { x: x * 0.8, y: 5.2, z: 0, rz: x > 0 ? -0.5 : 0.5, seg: 5 });
      cone(b, 0.22, 1.0, C.paper, { x: x * 0.6, y: 4.9, z: 0.3, rz: x > 0 ? -0.8 : 0.8, seg: 4 });
    }
    for (let i = 0; i < 5; i++) limb(b, -1.6 + i * 0.8, 0.1, 1.2, -1.2 + i * 0.8, 0.5, 1.4, 0.06, C.paperDark);
    return 5.6;
  },
  grove(b, s) {
    // 林圃：一棵格外大的树 + 一圈矮树
    cylT(b, 0.55, 0.85, 4.6, C.bark, { y: 2.3, seg: 8 });
    limb(b, 0, 3.2, 0, 1.8, 4.4, 1.2, 0.3, C.bark);
    limb(b, 0, 3.6, 0, -1.6, 4.8, -1.0, 0.26, C.bark);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      sph(b, 2.1 - i * 0.16, shade(C.leaf, 0.94 + i * 0.03), { x: Math.cos(a) * 1.9, y: 5.4 + (i % 3) * 0.7, z: Math.sin(a) * 1.9, sy: 0.8, seg: 9 });
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28;
      tree(b, s + i * 13, { leaf: shade(C.leaf, 0.95) });
      // 一圈矮树：这里用简化版（只画树干与树冠）
    }
    return 8.2;
  },
  market(b, s) {
    // 集市：三个带遮阳布的木摊
    for (let k = 0; k < 3; k++) {
      const ox = (k - 1) * 4.0;
      box(b, 3.0, 0.16, 1.8, C.wood, { x: ox, y: 1.0 });
      for (const dz of [-0.72, 0.72]) for (const dx of [-1.3, 1.3]) cylT(b, 0.07, 0.09, 1.0, C.woodDark, { x: ox + dx, y: 0.5, z: dz, seg: 5 });
      for (let i = 0; i < 3; i++) panel(b, 1.1, 1.9, shade([C.clothRed, C.paper, C.moss][(k + i) % 3], 1.0), { x: ox + (i - 1) * 1.05, y: 1.9, z: 0, rx: -0.42, ry: 0.06 * i });
      for (let i = 0; i < 5; i++) sph(b, 0.14, shade([C.accent, C.gold, C.leaf][i % 3], 1.0), { x: ox - 1 + i * 0.5, y: 1.16, z: (i % 2 ? 0.3 : -0.3), seg: 7 });
    }
    return 2.6;
  },
  town(b, s) {
    // 旧镇：一座钟楼
    box(b, 2.6, 6.5, 2.6, shade(C.stoneLight, 0.98), { y: 3.25 });
    box(b, 3.0, 0.36, 3.0, shade(C.stone, 1.05), { y: 6.6 });
    cylT(b, 1.2, 1.35, 1.5, shade(C.stoneLight, 1.04), { y: 7.5, seg: 8 });
    cone(b, 1.5, 2.2, shade(C.cloth, 0.85), { y: 9.3, seg: 8 });
    // 钟面
    disc(b, 0.8, C.paper, { y: 7.8, z: 1.26, rx: 0 });
    disc(b, 0.68, shade(C.ink, 1.35), { y: 7.8, z: 1.29, rx: 0 });
    limb(b, 0, 7.8, 1.32, 0, 8.28, 1.32, 0.05, C.paper);
    limb(b, 0, 7.8, 1.32, 0.36, 7.62, 1.32, 0.045, C.paper);
    for (const x of [-0.8, 0.8]) for (const z of [-0.8, 0.8]) box(b, 0.5, 1.1, 0.5, shade(C.stone, 0.95), { x, y: 0.55, z });
    return 10.4;
  },
  workshop(b, s) {
    // 作坊：熔炉 + 烟囱 + 铁砧
    box(b, 3.4, 2.6, 3.0, shade(C.stoneDark, 1.05), { y: 1.3 });
    cylT(b, 1.2, 1.5, 1.4, shade(C.stone, 0.95), { x: 1.1, y: 2.8, seg: 8 });
    cylT(b, 0.36, 0.5, 3.6, shade(C.stoneDark, 0.92), { x: 1.1, y: 5.0, seg: 7 });
    // 炉口火光
    box(b, 1.1, 0.8, 0.2, shade(C.accent, 1.15), { y: 0.85, z: 1.52 });
    for (let i = 0; i < 3; i++) cone(b, 0.4 - i * 0.08, 0.9, shade(C.paper, 1.06), { x: 1.1 + i * 0.1, y: 6.8 + i * 0.5, rz: i * 0.2 });
    box(b, 1.4, 0.5, 0.7, shade(C.iron, 1.0), { x: -2.4, y: 0.52 });
    box(b, 0.7, 0.35, 0.5, shade(C.iron, 0.9), { x: -2.4, y: 0.9 });
    return 7.6;
  },
  dock(b, s) {
    // 渡口：栈桥 + 系船柱 + 一条小船
    for (let i = 0; i < 9; i++) box(b, 3.2, 0.14, 0.6, shade(C.wood, 0.94 + i * 0.015), { z: -5 + i * 1.2, y: 0.42 });
    for (const x of [-1.4, 1.4]) for (let i = 0; i < 4; i++) cylT(b, 0.15, 0.2, 1.3, C.woodDark, { x, z: -5 + i * 3.4, y: 0.65, seg: 6 });
    for (const x of [-1.4, 1.4]) box(b, 0.16, 0.16, 10, C.wood, { x, y: 1.3, z: -0.4 });
    // 小船
    box(b, 1.5, 0.45, 3.2, shade(C.wood, 0.9), { x: 3.4, y: 0.3, z: 1.2, ry: 0.2 });
    box(b, 1.7, 0.16, 3.4, shade(C.woodLight, 1.0), { x: 3.4, y: 0.56, z: 1.2, ry: 0.2 });
    cylT(b, 0.06, 0.08, 2.6, C.woodDark, { x: 3.4, y: 1.9, z: 1.2, seg: 5 });
    panel(b, 1.3, 1.8, shade(C.paper, 0.98), { x: 3.4, y: 2.2, z: 1.2, rz: 0.04 });
    return 3.2;
  },
  street(b, s) {
    // 街市：喷泉 + 长凳
    cylT(b, 1.9, 2.2, 0.7, shade(C.stone, 1.0), { y: 0.35, seg: 12 });
    disc(b, 1.7, shade(C.water, 1.0), { y: 0.68 });
    cylT(b, 0.4, 0.6, 1.9, shade(C.stoneLight, 1.02), { y: 1.6, seg: 8 });
    cylT(b, 1.0, 0.7, 0.3, shade(C.stoneLight, 1.06), { y: 2.5, seg: 10 });
    disc(b, 0.9, shade(C.waterLight, 1.05), { y: 2.66 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.28;
      limb(b, Math.cos(a) * 1.0, 2.5, Math.sin(a) * 1.0, Math.cos(a) * 1.45, 0.75, Math.sin(a) * 1.45, 0.03, shade(C.waterLight, 1.08));
    }
    for (const x of [-3.4, 3.4]) {
      box(b, 2.4, 0.14, 0.6, C.wood, { x, y: 0.6 });
      for (const dz of [-0.24, 0.24]) box(b, 0.12, 0.6, 0.12, C.woodDark, { x: x - 1.0, z: dz, y: 0.3 });
    }
    return 2.9;
  },
  clinic(b, s) {
    // 医馆：药圃 + 石药臼 + 晾药架
    for (let i = 0; i < 5; i++) {
      const a = i * 1.25;
      cylT(b, 0.06, 0.08, 0.7, C.woodDark, { x: Math.cos(a) * 1.6, y: 0.35, z: Math.sin(a) * 1.6, seg: 4 });
      box(b, 1.2, 0.06, 1.2, shade(C.soil, 0.95), { x: Math.cos(a) * 1.6, y: 0.03, z: Math.sin(a) * 1.6 });
      for (let j = 0; j < 4; j++) sph(b, 0.12, shade([C.leaf, C.grassLight, C.moss][j % 3], 1.0), { x: Math.cos(a) * 1.6 + (rndOf(5519, i * 4 + j) - 0.5) * 0.8, y: 0.16, z: Math.sin(a) * 1.6 + (rndOf(5519, 30 + i * 4 + j) - 0.5) * 0.8, sy: 0.7, seg: 6 });
    }
    cylT(b, 0.7, 0.5, 0.6, shade(C.stoneLight, 1.02), { y: 0.3, seg: 10 });
    sph(b, 0.34, shade(C.stone, 0.95), { y: 0.6, sy: 0.6, seg: 8 });
    for (const x of [-1.6, 1.6]) cylT(b, 0.07, 0.09, 2.2, C.wood, { x, y: 1.1, z: 2.4, seg: 5 });
    box(b, 3.2, 0.06, 0.06, C.wood, { y: 2.1, z: 2.4 });
    for (let i = 0; i < 5; i++) box(b, 0.32, 0.4, 0.02, shade(C.moss, 0.95 + i * 0.03), { x: -1.2 + i * 0.6, y: 1.7, z: 2.4, rz: (i % 2 ? 0.08 : -0.08) });
    return 2.4;
  },
  wild(b, s) {
    // 山野：一圈立石 + 中间的火塘
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28;
      const h = 2.2 + rndOf(8821, i) * 1.6;
      ico(b, 0.55, shade(C.rock, 0.92 + rndOf(8821, 10 + i) * 0.2), { x: Math.cos(a) * 3.4, y: h / 2, z: Math.sin(a) * 3.4, sy: h / 1.2, sx: 0.7, sz: 0.55, ry: a });
    }
    cylT(b, 1.0, 1.2, 0.3, shade(C.stoneDark, 0.95), { y: 0.15, seg: 10 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.28;
      rock(b, 2200 + i, 0.26, { x: Math.cos(a) * 1.1, y: 0.3, z: Math.sin(a) * 1.1, color: C.stone });
    }
    cone(b, 0.5, 1.2, shade(C.accent, 1.2), { y: 0.9 });
    cone(b, 0.3, 0.7, shade(C.gold, 1.25), { y: 1.1, rz: 0.1 });
    return 4.0;
  },
  city(b, s) {
    // 城镇：拱门 + 石铺地面
    for (const x of [-2.2, 2.2]) box(b, 1.4, 4.4, 1.4, shade(C.stoneLight, 0.98), { x, y: 2.2 });
    box(b, 6.4, 1.0, 1.6, shade(C.stone, 1.02), { y: 4.9 });
    // 拱
    for (let i = 0; i < 7; i++) {
      const a = Math.PI - (i / 6) * Math.PI;
      box(b, 0.42, 0.7, 1.2, shade(C.stone, 1.05), { x: Math.cos(a) * 2.0, y: 3.3 + Math.sin(a) * 1.2, rz: -a + Math.PI / 2 });
    }
    for (let i = 0; i < 4; i++) box(b, 0.5, 0.6, 0.5, shade(C.stone, 1.06), { x: -2.9 + i * 1.9, y: 5.6 });
    disc(b, 2.4, shade(C.dust, 0.95), { y: 0.03 });
    return 5.6;
  },
  stele(b, s) {
    // 碑林：三座高低错落的方尖碑 + 一圈残碑
    const hs = [7.2, 5.0, 6.2];
    hs.forEach((h, i) => {
      const x = (i - 1) * 2.6, z = (i % 2 ? 1.2 : -0.8);
      box(b, 1.1, h, 0.7, shade(C.stoneLight, 0.94 + i * 0.04), { x, y: h / 2, z, rz: (i - 1) * 0.04 });
      cone(b, 0.78, 0.9, shade(C.stoneLight, 1.05), { x, y: h + 0.45, z, seg: 4, ry: Math.PI / 4 });
      box(b, 1.5, 0.3, 1.1, shade(C.stone, 0.92), { x, y: 0.15, z });
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28;
      box(b, 0.5, 1.2 + rndOf(6613, i) * 0.8, 0.24, shade(C.stone, 0.9 + rndOf(6613, 10 + i) * 0.2), { x: Math.cos(a) * 4.2, y: 0.7, z: Math.sin(a) * 4.2, rz: (rndOf(6613, 20 + i) - 0.5) * 0.2, ry: a });
    }
    return 8.4;
  },
  tower(b, s) {
    // 隐喻塔：一座盘旋向上的塔，塔身有发光孔
    for (let i = 0; i < 5; i++) {
      const y = 0.8 + i * 1.5;
      const r = 1.7 - i * 0.24;
      cylT(b, r, r + 0.16, 1.45, shade(C.stoneLight, 0.93 + i * 0.04), { y, seg: 8 });
      if (i % 2 === 0) sph(b, 0.18, shade(C.glow, 1.2), { x: 0, y: y + 0.3, z: r + 0.06, seg: 8 });
    }
    cylT(b, 0.6, 0.9, 1.0, shade(C.stoneLight, 1.1), { y: 8.3, seg: 8 });
    sph(b, 0.42, shade(C.glow, 1.25), { y: 9.0, seg: 10 });
    return 9.4;
  },
  court(b, s) {
    // 关系庭院：一圈石柱围出的圆庭
    disc(b, 5.0, shade(C.stoneLight, 0.96), { y: 0.04 });
    disc(b, 3.2, shade(C.dust, 1.0), { y: 0.06 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28;
      cylT(b, 0.26, 0.34, 3.2, shade(C.stoneLight, 0.95 + (i % 3) * 0.04), { x: Math.cos(a) * 4.4, y: 1.6, z: Math.sin(a) * 4.4, seg: 7 });
      box(b, 0.8, 0.2, 0.8, shade(C.stone, 1.04), { x: Math.cos(a) * 4.4, y: 3.3, z: Math.sin(a) * 4.4 });
    }
    cylT(b, 0.5, 0.7, 1.4, shade(C.stone, 1.0), { y: 0.7, seg: 8 });
    sph(b, 0.36, shade(C.gold, 1.1), { y: 1.5, seg: 10 });
    return 3.6;
  },
  bridge(b, s) {
    // 逻辑桥：一座真正的小桥
    for (let i = 0; i < 11; i++) {
      const t = i / 10;
      const y = 0.5 + Math.sin(t * Math.PI) * 1.5;
      box(b, 0.7, 0.16, 3.2, shade(C.wood, 0.94 + (i % 3) * 0.03), { x: -4 + i * 0.8, y, rz: 0 });
      if (i % 2 === 0) for (const z of [-1.5, 1.5]) cylT(b, 0.06, 0.07, 0.9, C.woodDark, { x: -4 + i * 0.8, y: y + 0.5, z, seg: 4 });
    }
    for (const z of [-1.5, 1.5]) {
      for (let i = 0; i < 10; i++) {
        const t0 = i / 10, t1 = (i + 1) / 10;
        limb(b, -4 + t0 * 8, 0.5 + Math.sin(t0 * Math.PI) * 1.5 + 0.9, z, -4 + t1 * 8, 0.5 + Math.sin(t1 * Math.PI) * 1.5 + 0.9, z, 0.05, C.woodLight);
      }
    }
    for (const x of [-4, 4]) box(b, 1.0, 1.2, 3.6, shade(C.stone, 0.98), { x, y: 0.5 });
    return 2.6;
  },
  beach(b, s) {
    // 色石滩：一堆被水磨圆的彩色石头 + 浮木
    for (let i = 0; i < 14; i++) {
      const a = rndOf(7741, i) * 6.28, r = rndOf(7741, 20 + i) * 4.2;
      ico(b, 0.3 + rndOf(7741, 40 + i) * 0.6, shade([C.sand, C.stone, C.rust, C.moss, C.paper][i % 5], 0.95 + rndOf(7741, 60 + i) * 0.2), {
        x: Math.cos(a) * r, y: 0.2 + rndOf(7741, 80 + i) * 0.2, z: Math.sin(a) * r, sy: 0.6, ry: a,
      });
    }
    limb(b, -3, 0.4, -2, 2.6, 0.7, 1.4, 0.16, C.woodDark);
    for (let i = 0; i < 3; i++) ico(b, 0.22, shade(C.sand, 1.1), { x: -2.6 + i * 1.4, y: 0.16, z: -1.6 + i * 0.8, sy: 0.4 });
    return 1.6;
  },
  action(b, s) {
    // 动作坪：一圈围栏 + 中央高台
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.28;
      cylT(b, 0.1, 0.12, 1.2, C.wood, { x: Math.cos(a) * 5.4, y: 0.6, z: Math.sin(a) * 5.4, seg: 4 });
      limb(b, Math.cos(a) * 5.4, 1.1, Math.sin(a) * 5.4, Math.cos(a + 0.52) * 5.4, 1.1, Math.sin(a + 0.52) * 5.4, 0.05, C.woodLight);
    }
    disc(b, 3.4, shade(C.dust, 1.02), { y: 0.05 });
    cylT(b, 2.2, 2.6, 0.4, shade(C.stone, 1.0), { y: 0.2, seg: 12 });
    cylT(b, 0.4, 0.5, 0.9, shade(C.stoneLight, 1.05), { y: 0.65, seg: 8 });
    sph(b, 0.3, shade(C.glow, 1.15), { y: 1.2, seg: 10 });
    return 2.2;
  },
};

/** 在街区中心立一座地标，并清出空地 */
export function buildLandmark(scene, zone, groundY) {
  const fn = LANDMARKS[zone.kind];
  if (!fn) return null;
  const b = new Buf(1400);
  const h = fn(b, Math.round(Math.abs(zone.x * 7 + zone.z * 3)) % 97);
  const mesh = finish(b, { rough: 0.9 });
  // 地标放在街区中心偏一点，不挡住主视线
  const ang = (rndOf(6023, Math.round(zone.x)) - 0.5) * 0.9;
  const px = zone.x + Math.cos(ang) * 0.12 * zone.r;
  const pz = zone.z + Math.sin(ang) * 0.12 * zone.r;
  mesh.position.set(px, groundY(px, pz), pz);
  mesh.rotation.y = ang + Math.PI * 0.25;
  mesh.userData.landmark = zone.name;
  scene.add(mesh);
  return { mesh, height: h, x: px, z: pz, radius: Math.max(2.2, h * 0.42) };
}

/* ============================ 散布装饰 ============================ */

/** 树、石、草。全部用 InstancedMesh，几万个实例也只有 3 次 draw call。 */
export function scatterDecor(scene, groundY, zones, isNearItem) {
  const rnd = (seed, i) => rndOf(seed, i);
  const RANGE = 285;
  const waterLevel = -1.6;

  // —— 草丛 ——
  const tuftGeo = makeTuftGeometry();
  const tuftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  const TUFTS = 14000;
  const TUFTS_RANGE = 110;   // 草只铺近处；中远景靠贴片与地形色带，避免「一屏尖刺」
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, TUFTS);
  const d = new THREE.Object3D();
  let n = 0;
  for (let i = 0; i < TUFTS * 2 && n < TUFTS; i++) {
    const x = (rnd(911, i * 4) * 2 - 1) * TUFTS_RANGE;
    const z = (rnd(911, i * 4 + 1) * 2 - 1) * TUFTS_RANGE;
    const y = groundY(x, z);
    if (y < waterLevel + 0.2) continue;
    d.position.set(x, y, z);
    d.rotation.y = rnd(911, i * 4 + 2) * 6.28;
    d.scale.setScalar(0.7 + rnd(911, i * 4 + 3) * 0.9);
    d.updateMatrix();
    tufts.setMatrixAt(n++, d.matrix);
  }
  tufts.count = n;
  tufts.instanceMatrix.needsUpdate = true;
  scene.add(tufts);

  // —— 石头 ——
  const rockGeo = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  const rockMat = new THREE.MeshStandardMaterial({ color: C.rock, roughness: 1, flatShading: true });
  const ROCKS = 620;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
  let rn = 0;
  for (let i = 0; i < ROCKS * 2 && rn < ROCKS; i++) {
    const x = (rnd(733, i * 3) * 2 - 1) * RANGE;
    const z = (rnd(733, i * 3 + 1) * 2 - 1) * RANGE;
    const y = groundY(x, z);
    if (y < waterLevel + 0.1) continue;
    const r = 0.3 + rnd(733, i * 3 + 2) * 1.5;
    d.position.set(x, y + r * 0.34, z);
    d.rotation.set(rnd(733, i * 3 + 2) * 3, rnd(733, i * 3 + 1) * 3, 0);
    d.scale.set(r, r * (0.5 + rnd(733, i * 3) * 0.5), r * (0.7 + rnd(733, i * 3 + 1) * 0.5));
    d.updateMatrix();
    rocks.setMatrixAt(rn++, d.matrix);
  }
  rocks.count = rn;
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);

  // —— 树：树干与树冠分两次实例化 ——
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1, 6, 1).toNonIndexed();
  const trunkMat = new THREE.MeshStandardMaterial({ color: C.bark, roughness: 0.95 });
  const crownGeo = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x54703a, roughness: 0.92, flatShading: true });
  const TREES = 340;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREES);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, TREES * 2);
  let tn = 0, cn = 0;
  for (let i = 0; i < TREES * 4 && tn < TREES; i++) {
    const x = (rnd(517, i * 5) * 2 - 1) * RANGE;
    const z = (rnd(517, i * 5 + 1) * 2 - 1) * RANGE;
    const y = groundY(x, z);
    if (y < waterLevel + 0.6) continue;
    // 树不进街区内部，但**贴着街区外缘成片**：这是中景的绿色过渡带。
    // 旧版只要不在街区里就随机撒，结果是草地上零星几棵，中间全是空的。
    const inStreet = zones.some(zz => {
      const d = Math.hypot(zz.x - x, zz.z - z);
      return d < zz.r * 0.94;
    });
    if (inStreet) continue;
    if (isNearItem && isNearItem(x, z, 4)) continue;
    const h = 2.4 + rnd(517, i * 5 + 2) * 2.6;
    d.position.set(x, y + h / 2, z);
    d.rotation.set(0, rnd(517, i * 5 + 3) * 6.28, 0);
    d.scale.set(1, h, 1);
    d.updateMatrix();
    trunks.setMatrixAt(tn, d.matrix);
    const cr = 1.1 + rnd(517, i * 5 + 4) * 0.9;
    for (let k = 0; k < 2; k++) {
      d.position.set(x + (rnd(517, i * 5 + k) - 0.5) * cr * 0.7, y + h - cr * 0.2 + k * cr * 0.6, z + (rnd(517, i * 5 + k + 2) - 0.5) * cr * 0.7);
      d.rotation.set(0, rnd(517, i * 5 + k + 1) * 6.28, 0);
      d.scale.set(cr * (0.9 + rnd(517, i) * 0.3), cr * (0.7 + rnd(517, i * 3) * 0.3), cr * (0.9 + rnd(517, i * 7) * 0.3));
      d.updateMatrix();
      crowns.setMatrixAt(cn++, d.matrix);
    }
    tn++;
  }
  trunks.count = tn;
  crowns.count = cn;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  scene.add(trunks);
  scene.add(crowns);

  // —— 街区底座：不再是「更绿的圆盘」，而是压平的石土广场边缘 ——
  const pads = [];
  for (const z of zones) {
    const geo = new THREE.CircleGeometry(z.r + 2.2, 44);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: padColor(z.kind), roughness: 1, transparent: true, opacity: 0.55, depthWrite: false,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(z.x, groundY(z.x, z.z) + 0.03, z.z);
    m.renderOrder = -1;
    scene.add(m);
    pads.push(m);
  }

  // 前景花丛：只在出生点附近铺，近处有细节、远处不浪费实例
  const FLOWERS = 700;
  const flowerGeo = new THREE.IcosahedronGeometry(0.11, 0).toNonIndexed();
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, FLOWERS);
  const fcol = new THREE.Color();
  let fn = 0;
  for (let i = 0; i < FLOWERS * 3 && fn < FLOWERS; i++) {
    const a = rnd(8681, i * 3) * 6.28, r = 8 + rnd(8681, i * 3 + 1) * 52;
    const x = 6 + Math.cos(a) * r, z = 96 + Math.sin(a) * r;
    const y = groundY(x, z);
    if (y < waterLevel + 0.2) continue;
    d.position.set(x, y + 0.2, z);
    d.rotation.set(rnd(8681, i * 3 + 2) * 3, rnd(8681, i * 3) * 3, 0);
    const s2 = 0.6 + rnd(8681, i * 3 + 2) * 0.7;
    d.scale.set(s2, s2, s2);
    d.updateMatrix();
    flowers.setMatrixAt(fn, d.matrix);
    fcol.set([0xf2e6c0, 0xd8905f, 0xc06a8a, 0xe8d070, 0xd6d2c0][i % 5]);
    flowers.setColorAt(fn, fcol);
    fn++;
  }
  flowers.count = fn;
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  scene.add(flowers);

  // —— 草皮斑块：贴地的小面片，把「一整块纯色草地」打碎 ——
  // 这是最便宜的地面细节：一次 draw call，两万片，近处地面立刻有肌理。
  const PATCHES = 26000;
  const patchGeo = new THREE.CircleGeometry(1, 9).toNonIndexed();
  const patchMat = new THREE.MeshStandardMaterial({ vertexColors: false, color: 0xffffff, roughness: 1, flatShading: true });
  const patches = new THREE.InstancedMesh(patchGeo, patchMat, PATCHES);
  const pcol = new THREE.Color();
  let pn = 0;
  for (let i = 0; i < PATCHES * 2 && pn < PATCHES; i++) {
    const a = rnd(4409, i * 4) * 6.28;
    const r = Math.sqrt(rnd(4409, i * 4 + 1)) * 165;
    const x = 6 + Math.cos(a) * r, z = 96 + Math.sin(a) * r;
    const y = groundY(x, z);
    if (y < waterLevel + 0.25) continue;
    d.position.set(x, y + 0.02, z);
    d.rotation.set(-Math.PI / 2, 0, rnd(4409, i * 4 + 2) * 6.28);
    // 半径 0.3~0.85m：小片密铺才不会显出一块块地砖；长宽比随机避免圆点感
    const s2 = 0.3 + rnd(4409, i * 4 + 2) * 0.55;
    d.scale.set(s2, s2 * (0.7 + rnd(4409, i * 4 + 3) * 0.7), 1);
    d.updateMatrix();
    patches.setMatrixAt(pn, d.matrix);
    // 深浅交错：偏黄 / 偏绿两组，交替铺出花斑草地的感觉
    // 色差只留 4% 以内：目标是「地面有肌理」，不是「地面是拼图」
    pcol.set([0x8d9c55, 0x8a9952, 0x909f58, 0x87964f, 0x939f57][i % 5]);
    patches.setColorAt(pn, pcol);
    pn++;
  }
  patches.count = pn;
  patches.instanceMatrix.needsUpdate = true;
  if (patches.instanceColor) patches.instanceColor.needsUpdate = true;
  patches.renderOrder = -1;
  scene.add(patches);

  return { tufts, rocks, trunks, crowns, pads, flowers, patches };
}

function padColor(kind) {
  return {
    beast: 0x6a7a44, grove: 0x56703c, market: 0x9c8558, town: 0x9a8f76, workshop: 0x8a7c66,
    dock: 0x6f7f7c, street: 0x94886c, clinic: 0x6d8158, wild: 0x71805a, city: 0x9b917a,
    stele: 0xa09a8c, tower: 0x8f8a9c, court: 0xa39a86, bridge: 0x8e8a74, beach: 0xb0a586,
    action: 0x9b8d6c,
  }[kind] || 0x7d8460;
}

function makeTuftGeometry() {
  const b = new Buf(90);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.28;
    // 0.22m 高、0.02m 粗：脚边的细草，不是插在地上的三角锥
    cone(b, 0.02, 0.22, shade(C.grass, 0.9 + i * 0.07), { x: Math.cos(a) * 0.04, y: 0.11, z: Math.sin(a) * 0.04, rz: Math.cos(a) * 0.3, rx: Math.sin(a) * 0.3, seg: 3 });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(b.pos.slice(0, b.n * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(b.nor.slice(0, b.n * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(b.col.slice(0, b.n * 3), 3));
  geo.computeBoundingSphere();
  return geo;
}

/** 入口门柱：两根石柱 + 一道横梁。
 *  第一版做到 4.4m 高、离出生点 6m，仰头就是一根压满上半屏的黑梁（实测截图里像一道裂缝）。
 *  第二版又有两处朝向错误：横梁 ry 多转了 90°（横梁指向柱外，飘在半空像根断木），
 *  且外层的 yaw 又被拿去算柱位、又被拿去转横梁。现在改成**局部空间搭好、整体旋转一次**。 */
export function buildGate(scene, groundY, x, z, yaw) {
  const b = new Buf(700);
  const HALF = 2.4;
  for (const side of [-1, 1]) {
    const ox = side * HALF;
    cylT(b, 0.2, 0.26, 2.6, shade(C.stoneLight, 0.98), { x: ox, y: 1.3, seg: 7 });
    box(b, 0.62, 0.18, 0.62, shade(C.stone, 1.05), { x: ox, y: 2.68 });
    sph(b, 0.16, shade(C.gold, 1.05), { x: ox, y: 2.86, seg: 9 });
    for (let i = 0; i < 3; i++) ico(b, 0.15 + i * 0.04, shade(C.stone, 0.94 + i * 0.05), { x: ox + (i - 1) * 0.28, y: 0.08, z: i % 2 ? 0.22 : -0.18 });
  }
  // 横梁沿 x 轴、两端正好落在柱子上（不再额外旋转，避免指向柱外）
  box(b, HALF * 2 + 0.5, 0.18, 0.26, shade(C.woodDark, 1.06), { y: 2.5 });
  for (const side of [-1, 1]) panel(b, 0.42, 0.28, C.clothRed, { x: side * 1.0, y: 2.2, z: 0.06 });
  // 门柱外侧各一丛灌木、几块碎石：出生点前景不至于空空一片
  for (const side of [-1, 1]) {
    const bx = side * (HALF + 1.0);
    for (let i = 0; i < 3; i++) sph(b, 0.34 - i * 0.05, shade(C.leaf, 0.94 + i * 0.05), { x: bx, y: 0.3 + i * 0.12, z: 0.4 - i * 0.2, sy: 0.8, seg: 8 });
    for (let i = 0; i < 4; i++) ico(b, 0.11 + (i % 2) * 0.06, shade(C.stone, 0.96 + (i % 3) * 0.04), { x: bx + (i - 1.5) * 0.34, y: 0.06, z: -0.7 + (i % 2) * 0.3, ry: i });
  }
  const mesh = finish(b, { rough: 0.9 });
  mesh.position.set(x, groundY(x, z), z);
  mesh.rotation.y = yaw;          // 只在这里旋转一次
  scene.add(mesh);
  return mesh;
}
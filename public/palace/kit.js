/* 造型工具箱（v5.2.0）
 *
 * 为什么要有这一层：
 *  - 旧版每件物件由 10~20 个 Mesh 拼成，1400 件可见物件 = 上万个 draw call，
 *    headless 实测只有 8 fps。现在把整件物件**烘焙成一个 BufferGeometry**
 *    （顶点色 + 顶点法线），一件物件 = 1 次 draw call。
 *  - 一个 Mesh 只能有一个材质，所以颜色只能走顶点色。这也顺带让「同一件物件上
 *    的木头、铁、布」可以是不同颜色，而不再需要多个材质。
 *  - 几何体统一转成 non-indexed 三角汤再合并：BoxGeometry/SphereGeometry 等
 *    在 three 核心就能 toNonIndexed()，不需要 BufferGeometryUtils（vendored
 *    的 three.module.min.js 不含 addons）。
 *
 * 所有造型函数只往 Buf 里「加件」，最后由 finish() 吐一个 Mesh。
 */

import * as THREE from './vendor/three.module.min.js';

/* ============================ 调色板 ============================ */

/** 世界统一色系：土、木、石、草、水、金。造型里只从这里取色，避免出现荧光色。 */
export const C = {
  // 土石
  soil: 0x6d5a42, soilDark: 0x4e3f2e, sand: 0xc2b08a, dust: 0x9c8f77,
  stone: 0x8d8578, stoneDark: 0x6b6459, stoneLight: 0xb6ad9c, rock: 0x7a7368,
  // 木
  bark: 0x53412c, wood: 0x7a5a3a, woodLight: 0xa07c54, woodDark: 0x3f3021,
  // 草叶
  grass: 0x5c7038, grassDark: 0x44552a, grassLight: 0x7d9048, leaf: 0x4a6b34,
  leafLight: 0x6c8c42, moss: 0x53663a,
  // 水天
  water: 0x3f6b7d, waterLight: 0x6d97a6, sky: 0x9fb8c8, mist: 0xc8ccbf,
  // 金属
  iron: 0x6f7378, ironLight: 0x9aa0a6, steel: 0xb3b9bf, rust: 0x8a5a3c, gold: 0xb08a3c,
  // 布料纸墨
  cloth: 0x7c6a56, clothRed: 0x9c4230, paper: 0xd9cdb4, paperDark: 0xbfae90, ink: 0x2e2a24,
  // 生物
  hide: 0x8a6b4a, hideDark: 0x5e472f, hideLight: 0xa88459, skin: 0xc79a74, skinDark: 0x9c6f4e,
  // 强调（只在少量引导物上使用）
  accent: 0xc06a3c, glow: 0xffd98a,
};

/** 深浅微调：k>1 变亮，k<1 变暗。用来在同一色系里制造层次，避免整块死色。 */
export function shade(hex, k) {
  const c = new THREE.Color(hex);
  if (k >= 1) c.lerp(new THREE.Color(0xffffff), Math.min(0.9, k - 1));
  else c.multiplyScalar(Math.max(0.05, k));
  return c.getHex();
}

/** 确定性伪随机（同一件物件每次生成一致，不用 Math.random） */
export function hashOf(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
export function rndOf(h, salt = 0) {
  let x = (h ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0;
  return x / 4294967296;
}

/* ============================ 几何累加器 ============================ */

const _m4 = new THREE.Matrix4();
const _m3 = new THREE.Matrix3();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);

/** 复用的几何原型：整件物件里所有同类都共用同一份顶点数据，只做变换后追加。 */
const G = {
  box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8, 1).toNonIndexed(),
  cyl12: new THREE.CylinderGeometry(1, 1, 1, 12, 1).toNonIndexed(),
  cone6: new THREE.ConeGeometry(1, 1, 6, 1).toNonIndexed(),
  cone10: new THREE.ConeGeometry(1, 1, 10, 1).toNonIndexed(),
  sph: new THREE.SphereGeometry(1, 12, 9).toNonIndexed(),
  sphLo: new THREE.SphereGeometry(1, 8, 6).toNonIndexed(),
  ico: new THREE.IcosahedronGeometry(1, 0).toNonIndexed(),
  ico1: new THREE.IcosahedronGeometry(1, 1).toNonIndexed(),
  torus: new THREE.TorusGeometry(1, 0.22, 6, 14).toNonIndexed(),
  plane: new THREE.PlaneGeometry(1, 1, 1, 1).toNonIndexed(),
  disc: new THREE.CircleGeometry(1, 14).toNonIndexed(),
};

export class Buf {
  constructor(est = 900) {
    this.pos = new Float32Array(est * 3);
    this.nor = new Float32Array(est * 3);
    this.col = new Float32Array(est * 3);
    this.n = 0;
  }
  _grow(need) {
    if (this.n + need <= this.pos.length / 3) return;
    let cap = this.pos.length;
    while (cap / 3 < this.n + need) cap *= 2;
    const p2 = new Float32Array(cap), n2 = new Float32Array(cap), c2 = new Float32Array(cap);
    p2.set(this.pos); n2.set(this.nor); c2.set(this.col);
    this.pos = p2; this.nor = n2; this.col = c2;
  }
  /** 追加一份几何：geo 的顶点先按 matrix 变换，再整份染成 color。 */
  add(geo, matrix, color) {
    const src = geo.attributes.position.array;
    const srcN = geo.attributes.normal.array;
    const cnt = src.length / 3;
    this._grow(cnt);
    const c = new THREE.Color(color);
    _m3.getNormalMatrix(matrix);
    const e = matrix.elements, ne = _m3.elements;
    let o = this.n * 3;
    for (let i = 0; i < cnt; i++) {
      const x = src[i * 3], y = src[i * 3 + 1], z = src[i * 3 + 2];
      this.pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      this.pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      this.pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = srcN[i * 3], ny = srcN[i * 3 + 1], nz = srcN[i * 3 + 2];
      let tx = ne[0] * nx + ne[3] * ny + ne[6] * nz;
      let ty = ne[1] * nx + ne[4] * ny + ne[7] * nz;
      let tz = ne[2] * nx + ne[5] * ny + ne[8] * nz;
      const l = Math.hypot(tx, ty, tz) || 1;
      this.nor[o] = tx / l; this.nor[o + 1] = ty / l; this.nor[o + 2] = tz / l;
      this.col[o] = c.r; this.col[o + 1] = c.g; this.col[o + 2] = c.b;
      o += 3;
    }
    this.n += cnt;
  }
  /** 打印用：目前顶点数 */
  get verts() { return this.n; }
}

/** 把变换写成矩阵：位置 + 欧拉角（YXZ，与建模习惯一致）+ 三轴缩放 */
function trs(x, y, z, sx, sy, sz, rx, ry, rz) {
  _e.set(rx || 0, ry || 0, rz || 0, 'YXZ');
  _q.setFromEuler(_e);
  _v.set(x || 0, y || 0, z || 0);
  _s.set(sx, sy, sz);
  return _m4.compose(_v, _q, _s);
}

/* —— 造型函数统一用这些「加件」快捷方式 —— */

export function box(b, w, h, d, color, o = {}) {
  b.add(G.box, trs(o.x, o.y, o.z, w, h, d, o.rx, o.ry, o.rz), color);
}
/** 锥台：用「三小段圆柱」近似。段数少反而更像手作器物，比精确锥台更耐看，
 *  也不必额外维护一份带缩放的 CylinderGeometry。 */
export function cylT(b, rTop, rBot, h, color, o = {}) {
  const g = (o.seg || 8) > 9 ? G.cyl12 : G.cyl8;
  const steps = Math.abs(rTop - rBot) < 0.02 ? 1 : 3;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps;
    const r = rBot + (rTop - rBot) * (t0 + t1) / 2;
    const y = (o.y || 0) - h / 2 + h * (t0 + t1) / 2;
    b.add(g, trs(o.x, y, o.z, r, h / steps, r, o.rx, o.ry, o.rz), color);
  }
}
export function cyl(b, rTop, rBot, h, color, o = {}) { return cylT(b, rTop, rBot, h, color, o); }
export function cone(b, r, h, color, o = {}) {
  b.add((o.seg || 8) > 8 ? G.cone10 : G.cone6, trs(o.x, o.y, o.z, r, h, r, o.rx, o.ry, o.rz), color);
}
export function sph(b, r, color, o = {}) {
  const g = (o.seg || 12) > 8 ? G.sph : G.sphLo;
  b.add(g, trs(o.x, o.y, o.z, r * (o.sx || 1), r * (o.sy || 1), r * (o.sz || 1), o.rx, o.ry, o.rz), color);
}
export function ico(b, r, color, o = {}) {
  b.add(o.detail ? G.ico1 : G.ico, trs(o.x, o.y, o.z, r * (o.sx || 1), r * (o.sy || 1), r * (o.sz || 1), o.rx, o.ry, o.rz), color);
}
export function torus(b, r, thick, color, o = {}) {
  b.add(G.torus, trs(o.x, o.y, o.z, r, r, r * (o.sz || 1), o.rx, o.ry, o.rz), color);
}
export function disc(b, r, color, o = {}) {
  b.add(G.disc, trs(o.x, o.y, o.z, r, r, 1, o.rx === undefined ? -Math.PI / 2 : o.rx, o.ry, o.rz), color);
}

/** 两点之间画一根「棍」：肢体、绳、柄、链都用它。r 是半径。 */
export function limb(b, ax, ay, az, bx, by, bz, r, color, rB) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 0.001;
  _v.set(dx / len, dy / len, dz / len);
  _q.setFromUnitVectors(_up, _v);
  _m4.compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _q, _s.set((r + (rB === undefined ? r : rB)) / 2, len, (r + (rB === undefined ? r : rB)) / 2));
  b.add(G.cyl8, _m4, color);
}

/** 一片竖直的面（牌子、帆、旗、帘） */
export function panel(b, w, h, color, o = {}) {
  b.add(G.plane, trs(o.x, o.y, o.z, w, h, 1, o.rx, o.ry, o.rz), color);
}

/* ============================ 人形骨架 ============================ */
/*
 * 旧版动词是「斜插的石碑 + 刻痕」——两千多个动词长成同一块碑，
 * 用户看到的就是一片石头。动词在 3D 里本该是最强的一类：一个定格的姿势就能说明动作。
 *
 * 这里做一副可摆姿的小人：躯干 1 段 + 头 + 两臂各 2 段 + 两腿各 2 段，
 * 共 15 个部件。姿势用「关节角」描述（矢状面），左右可分别设置。
 * 关键是**不做骨骼动画**：只算一次最终关节位置，直接画棍，静态烘焙进几何体。
 */

const P = {
  hipY: 0.82, hipX: 0.115,
  torso: 0.50, neck: 0.05, head: 0.125,
  upperArm: 0.30, foreArm: 0.28,
  thigh: 0.40, shin: 0.38,
};

function limbChain(b, joints, color, radius) {
  for (let i = 0; i + 1 < joints.length; i++) {
    const a = joints[i], c = joints[i + 1];
    limb(b, a[0], a[1], a[2], c[0], c[1], c[2], radius, color, radius * 0.86);
    // 关节球，避免拐角处出现断口
    sph(b, radius * 1.06, color, { x: c[0], y: c[1], z: c[2], seg: 6 });
  }
}

/**
 * 摆一个人。
 * @param {object} pose 关节角（弧度，矢状面：正 = 向前）
 *   lean 躯干前倾；head 头部俯仰；turn 头部左右转；
 *   armL/armR = [肩俯仰, 肘弯]；legL/legR = [髋俯仰, 膝弯]；
 *   x/z/y 整体平移；scale 体量；cloth 衣服色；skin 肤色；hair 发色
 */
export function figure(b, pose = {}) {
  const sc = pose.scale || 1;
  const lean = pose.lean || 0;
  const px = (pose.x || 0), pz = (pose.z || 0), py = (pose.y || 0);
  const skin = pose.skin || C.skin;
  const cloth = pose.cloth || C.cloth;
  const hair = pose.hair || C.ink;
  const trouser = pose.trouser || shade(cloth, 0.78);
  // 体量按老人/小孩的胖瘦略作变化，但始终是「有厚度」的成人比例：
  // 初版四肢半径 0.042、躯干 0.062，从远处看就是一根火柴棍，认不出是人。
  const thick = pose.thick === undefined ? 1 : pose.thick;
  const rTorso = 0.085 * thick, rArm = 0.058 * thick, rLeg = 0.072 * thick;

  const s = (v) => v * sc;
  const hipY = py + s(P.hipY);
  // 躯干：从髋到肩（略呈锥形，肩宽髋窄才像人）
  const shoulderY = hipY + Math.cos(lean) * s(P.torso);
  const shoulderX = px + Math.sin(lean) * s(P.torso);
  limb(b, px, hipY, pz, shoulderX, shoulderY, pz, s(rTorso), cloth, s(rTorso * 1.18));
  // 肩球 + 一小段腰，让侧面轮廓不是直筒
  sph(b, s(rTorso * 1.25), cloth, { x: shoulderX, y: shoulderY, z: pz, sy: 0.82 });
  sph(b, s(rTorso * 1.1), shade(cloth, 0.92), { x: px, y: hipY, z: pz, sy: 0.9 });

  // 头
  const neckX = shoulderX + Math.sin(lean) * s(P.neck) * 0.6;
  const neckY = shoulderY + Math.cos(lean) * s(P.neck);
  limb(b, shoulderX, shoulderY, pz, neckX, neckY, pz, s(rTorso * 0.46), skin);
  const headPitch = lean + (pose.head || 0);
  const hx = neckX + Math.sin(headPitch) * s(P.head) * 0.92;
  const hy = neckY + Math.cos(headPitch) * s(P.head) * 0.92;
  sph(b, s(P.head), skin, { x: hx, y: hy, z: pz, sy: 1.12 });
  // 头发：扣在头顶后侧，顺带给出朝向（后脑勺无发、面部无发）
  sph(b, s(P.head) * 1.02, hair, { x: hx - Math.sin(headPitch) * s(0.014), y: hy + Math.cos(headPitch) * s(0.026), z: pz, sy: 0.74, sz: 1.0 });
  // 鼻尖：朝向由 headPitch + turn 决定
  const turn = pose.turn || 0;
  const fx = Math.sin(headPitch) * Math.cos(turn), fz = Math.sin(turn);
  sph(b, s(0.024), shade(skin, 0.9), { x: hx + fx * s(P.head) * 0.98, y: hy + 0.006 * sc, z: pz + fz * s(P.head) * 0.98, seg: 6 });

  // 两臂
  for (const [side, key] of [[-1, 'armL'], [1, 'armR']]) {
    const a = pose[key] || [0, 0];
    const sx = shoulderX + Math.sin(lean) * s(0.02), sy = shoulderY - s(0.03), sz = pz + side * s(0.098);
    const a1 = a[0] - lean;
    const ex = sx + Math.sin(a1) * s(P.upperArm);
    const ey = sy - Math.cos(a1) * s(P.upperArm);
    const a2 = a1 + a[1];
    const wx = ex + Math.sin(a2) * s(P.foreArm);
    const wy = ey - Math.cos(a2) * s(P.foreArm);
    // 上臂穿短袖（衣服色），前臂露肤：远看也能读出「有胳膊有手」
    limbChain(b, [[sx, sy, sz], [ex, ey, sz]], cloth, s(rArm));
    limbChain(b, [[ex, ey, sz], [wx, wy, sz]], skin, s(rArm * 0.92));
    // 手：扁一点，别是小球
    sph(b, s(rArm * 1.05), shade(skin, 0.95), { x: wx, y: wy, z: sz, sy: 1.1, sz: 0.72 });
  }

  // 两腿
  for (const [side, key] of [[-1, 'legL'], [1, 'legR']]) {
    const a = pose[key] || [0, 0];
    const hx2 = px, hy2 = hipY, hz2 = pz + side * s(P.hipX);
    const kx = hx2 + Math.sin(a[0]) * s(P.thigh);
    const ky = hy2 - Math.cos(a[0]) * s(P.thigh);
    const a2 = a[0] - a[1];
    const fx2 = kx + Math.sin(a2) * s(P.shin);
    const fy2 = ky - Math.cos(a2) * s(P.shin);
    limbChain(b, [[hx2, hy2, hz2], [kx, ky, hz2]], trouser, s(rLeg));
    limbChain(b, [[kx, ky, hz2], [fx2, fy2, hz2]], trouser, s(rLeg * 0.9));
    // 鞋：朝前的小块，有它人才站得住
    box(b, s(0.1), s(0.05), s(0.17), C.woodDark, { x: fx2 + s(0.025), y: fy2 + s(0.025), z: hz2, ry: 0 });
  }
  return { headY: hy + s(P.head), scale: sc, hipY, shoulderY, shoulderX };
}

/* ============================ 常用素材 ============================ */

/** 一棵树：树干 + 3~4 层树冠，按 seed 变化高矮胖瘦 */
export function tree(b, seed, o = {}) {
  const h = 1.6 + rndOf(seed, 1) * 1.5;
  const trunkR = 0.10 + rndOf(seed, 2) * 0.05;
  const leaf = o.leaf || C.leaf;
  cylT(b, trunkR * 0.7, trunkR, h, C.bark, { y: h / 2, seg: 6 });
  // 主枝两根，让轮廓不是一根直杆
  const a1 = rndOf(seed, 3) * 1.6 + 0.6;
  limb(b, 0, h * 0.55, 0, Math.cos(a1) * 0.5, h * 0.8, Math.sin(a1) * 0.5, trunkR * 0.45, C.bark);
  const tiers = 2 + (seed % 2);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = (0.85 - t * 0.45) * (0.8 + rndOf(seed, 4 + i) * 0.4);
    const y = h * (0.78 + t * 0.42);
    const tone = shade(leaf, 0.92 + rndOf(seed, 8 + i) * 0.22);
    if (o.needle) cone(b, r, 0.9 + t * 0.5, tone, { y, seg: 7 });
    else sph(b, r, tone, { y, sy: 0.82 + t * 0.2, sx: 1 + (rndOf(seed, 12) - 0.5) * 0.25, seg: 8 });
  }
  return h + 1.0;
}

/** 一块石头：低多边形 + 微变形，不用同一个 ico 反复出现 */
export function rock(b, seed, r, o = {}) {
  const tone = o.color || C.rock;
  ico(b, r, shade(tone, 0.9 + rndOf(seed, 1) * 0.2), {
    x: o.x, y: o.y === undefined ? r * 0.55 : o.y, z: o.z,
    sy: 0.55 + rndOf(seed, 2) * 0.4, sx: 0.8 + rndOf(seed, 3) * 0.5, sz: 0.8 + rndOf(seed, 4) * 0.4,
    ry: rndOf(seed, 5) * 3,
  });
  if (r > 0.6) ico(b, r * 0.45, shade(tone, 1.06), { x: (o.x || 0) + r * 0.5, y: (o.y || r * 0.55) * 0.5, z: (o.z || 0) - r * 0.4, ry: rndOf(seed, 6) * 3 });
}

/** 草丛：一小簇锥片，围成扇形 */
export function tuft(b, seed, o = {}) {
  const n = 3 + (seed % 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rndOf(seed, i) * 0.7;
    const hgt = 0.16 + rndOf(seed, 10 + i) * 0.16;
    cone(b, 0.045, hgt, shade(C.grass, 0.9 + rndOf(seed, 20 + i) * 0.35), {
      x: (o.x || 0) + Math.cos(a) * 0.05, y: hgt / 2, z: (o.z || 0) + Math.sin(a) * 0.05,
      rx: (rndOf(seed, 30 + i) - 0.5) * 0.4, rz: (rndOf(seed, 40 + i) - 0.5) * 0.4, seg: 4,
    });
  }
}

/** 一摞东西（书、砖、石片）：按 seed 变错落 */
export function stack(b, seed, n, w, h, d, color, o = {}) {
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(1, n);
    box(b, w * (1 - t * 0.18), h, d * (1 - rndOf(seed, i) * 0.15), shade(color, 0.88 + rndOf(seed, 20 + i) * 0.26), {
      x: (o.x || 0) + (rndOf(seed, 30 + i) - 0.5) * 0.07,
      y: (o.y || 0) + h / 2 + i * h * 0.98,
      z: (o.z || 0) + (rndOf(seed, 40 + i) - 0.5) * 0.07,
      ry: (rndOf(seed, 50 + i) - 0.5) * 0.5,
    });
  }
  return (o.y || 0) + n * h;
}

/** 顶上一盏会发光的球（隐喻装置的「眼」） */
export function glowOrb(b, x, y, z, r, color) {
  sph(b, r, color, { x, y, z, seg: 10 });
  sph(b, r * 0.55, shade(color, 1.35), { x, y, z, seg: 8 });
}

/**
 * 把 Buf 收成一个 Mesh。vertexColors 让一件物件上的木头/铁/布各自有色。
 */
export function finish(b, opts = {}) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(b.pos.slice(0, b.n * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(b.nor.slice(0, b.n * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(b.col.slice(0, b.n * 3), 3));
  geo.computeBoundingSphere();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: opts.rough === undefined ? 0.86 : opts.rough,
    metalness: opts.metal || 0,
    flatShading: !!opts.flat,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/** 接触阴影：一块贴地的暗色圆片，让物件「站」在地上而不是飘着。
 *  不用实时阴影贴图——世界里上千件物件，阴影贴图的开销不可接受。 */
export function contactShadow(r, strength = 0.34) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(r, 14),
    new THREE.MeshBasicMaterial({ color: 0x1d2216, transparent: true, opacity: strength, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.035;
  m.renderOrder = 1;
  return m;
}

export { THREE };
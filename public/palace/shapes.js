/* 造型库（v5.2.0）
 *
 * 这里的每个函数产出「一件看得懂的东西」。规格书（scripts/palace-semantics.cjs）
 * 只负责说「这个词属于哪一族、该用哪个原型」，具体长什么样在下面。
 *
 * 三层分工，改的时候别串：
 *   ① 语义层：词 → family / build 名（离线确定性，服务端算好随物件下发）
 *   ② 造型层：build 名 → 几何（本文件，纯前端，烘焙成单 Mesh）
 *   ③ 世界层：物件 → 位置、街区、道路、地标（world.js / palace.js）
 *
 * 颜色只从 kit.js 的调色板与规格书的 visual.palettes 取，避免出现「一片塑料灰」。
 */

import {
  Buf, C, shade, rndOf,
  box, cyl, cylT, cone, sph, ico, torus, disc, limb, panel,
  figure, tree, rock, tuft, stack, glowOrb, finish,
} from './kit.js';

/* ============================ 调色板 ============================ */

const PAL = {
  warm: [0xb99a6a, 0x8a6b4a, 0xd9c8a4],
  cool: [0x8aa3ad, 0x5a7480, 0xc4d4d9],
  earth: [0x8d7a5c, 0x5e4b34, 0xb0a184],
  metal: [0x8d9299, 0x5d6167, 0xc0c6cc],
  green: [0x6c8a4c, 0x44592c, 0x9cae74],
  mono: [0x9a958c, 0x6b665e, 0xc0bbb0],
  gold: [0xb08a3c, 0x7d5f24, 0xe0c274],
  red: [0x9c4230, 0x6d2c1f, 0xc47a60],
};

function palOf(visual) {
  const name = (visual && visual.palettes && visual.palettes[0]) || 'earth';
  const p = PAL[name] || PAL.earth;
  return { a: p[0], b: p[1], c: p[2], name };
}

/* ============================ 一、抽象名词 → 隐喻装置 ============================ */
/*
 * 1924 个抽象词。旧版全做成「一根柱子顶着个发光球」，走进去像一片蘑菇田。
 * 下面是 30 个语义原型，每个原型对应一类抽象概念，形态本身就是那个概念的隐喻：
 * 「关系」是连着两头的小桥，「原因」是齿轮组，「约束」是紧绳结。
 */

const ABSTRACT = {
  /** 中性：庙廊下的石柱，柱身刻痕 */
  column(b, s, p) {
    cylT(b, 0.24, 0.30, 0.22, p.b, { y: 0.11, seg: 8 });
    cylT(b, 0.15, 0.20, 1.35, p.a, { y: 0.78, seg: 8 });
    box(b, 0.34, 0.07, 0.34, p.c, { y: 1.48 });
    for (let i = 0; i < 3; i++) box(b, 0.22, 0.035, 0.035, shade(p.a, 0.8), { z: 0.17, y: 0.45 + i * 0.3 });
    return 1.6;
  },
  /** 被围住 / 说不清的领域：一只封住的标本箱 */
  box(b, s, p) {
    box(b, 0.62, 0.5, 0.62, p.a, { y: 0.25 });
    box(b, 0.68, 0.06, 0.68, p.b, { y: 0.53 });
    box(b, 0.10, 0.22, 0.10, p.c, { y: 0.66, ry: 0.6 });
    for (const dz of [-0.28, 0.28]) box(b, 0.64, 0.05, 0.06, p.b, { y: 0.42, z: dz });
    return 0.8;
  },
  /** 纠缠 / 复杂 / 难解：一根越拉越紧的绳结 */
  knot(b, s, p) {
    cylT(b, 0.05, 0.06, 0.9, p.b, { y: 0.45, seg: 6 });        // 立桩
    torus(b, 0.26, 0.09, p.a, { y: 0.86, rx: 0.4, ry: 0.3 });
    torus(b, 0.21, 0.075, shade(p.a, 1.12), { y: 0.86, rx: 1.5, ry: 0.9 });
    limb(b, -0.3, 0.62, 0, 0.34, 0.5, 0.1, 0.045, p.b);
    limb(b, 0.3, 0.62, 0, -0.26, 0.98, -0.12, 0.045, p.b);
    return 1.15;
  },
  /** 隐藏 / 掩盖：一块垂下来的厚布，布下鼓着东西 */
  veil(b, s, p) {
    box(b, 0.9, 0.06, 0.9, p.b, { y: 0.03 });
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) cylT(b, 0.035, 0.045, 0.95, C.wood, { x, y: 0.48, z, seg: 5 });
    const top = 0.95, w = 1.2, drop = 0.72;
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      panel(b, w, drop, shade(p.a, 0.94 + i * 0.05), { y: top - drop / 2, z: -0.42 + t * 0.28, rx: 0.06 - t * 0.1 });
    }
    sph(b, 0.26, p.b, { y: 0.42, z: 0.06, sy: 1.1 });          // 布下的鼓包
    return 1.1;
  },
  /** 认识 / 自省 / 真相：一面立在原野的铜镜 */
  mirror(b, s, p) {
    cylT(b, 0.07, 0.09, 0.9, C.wood, { y: 0.45, seg: 6 });
    torus(b, 0.34, 0.06, p.b, { y: 1.1, rx: Math.PI / 2 * 0 + 0.12 });
    disc(b, 0.3, shade(p.a, 1.2), { y: 1.1, z: 0.03, rx: 0.12 });
    disc(b, 0.3, p.b, { y: 1.1, z: -0.03, rx: 0.12 });
    return 1.35;
  },
  /** 联系 / 关系 / 中介：一道窄木桥，两头各有一个人 */
  bridge(b, s, p) {
    for (const x of [-0.62, 0.62]) box(b, 0.2, 0.42, 0.66, p.b, { x, y: 0.21 });
    for (let i = 0; i < 6; i++) box(b, 0.24, 0.05, 0.62, shade(C.wood, 0.92 + i * 0.03), { x: -0.55 + i * 0.22, y: 0.48 });
    for (const x of [-0.6, 0.6]) limb(b, x, 0.5, -0.3, x, 0.78, -0.3, 0.035, C.wood);
    figure(b, { x: -0.62, y: 0.42, scale: 0.42, cloth: p.a, armR: [0.5, 0.3], legL: [0.12, 0], legR: [-0.12, 0] });
    figure(b, { x: 0.62, y: 0.42, scale: 0.42, cloth: shade(p.c, 0.95), armL: [0.5, 0.3], turn: -0.3 });
    return 1.5;
  },
  /** 选择 / 分岔 / 方向：一条走到岔口的小径 */
  fork(b, s, p) {
    disc(b, 0.62, shade(C.dust, 0.95), { y: 0.02 });
    for (const a of [-0.6, 0.55]) {
      box(b, 0.22, 0.05, 1.0, shade(C.dust, 1.05), { x: Math.sin(a) * 0.42, z: 0.12 + Math.cos(a) * 0.42, y: 0.04, ry: a });
    }
    cylT(b, 0.045, 0.05, 1.0, C.wood, { x: -0.1, y: 0.5, z: -0.22, seg: 5 });
    box(b, 0.4, 0.14, 0.04, C.paper, { x: -0.1, y: 1.0, z: -0.22, ry: 0.3 });
    box(b, 0.32, 0.12, 0.04, C.paperDark, { x: 0.16, y: 0.84, z: -0.2, ry: -0.5 });
    return 1.2;
  },
  /** 因果 / 机制 / 关联：两组齿轮由同一根轴连着 */
  gears(b, s, p) {
    box(b, 0.7, 0.1, 0.24, p.b, { y: 0.05 });
    box(b, 0.1, 0.55, 0.1, p.b, { x: -0.18, y: 0.32 });
    box(b, 0.1, 0.32, 0.1, p.b, { x: 0.2, y: 0.22 });
    for (const [x, y, r, n] of [[-0.18, 0.66, 0.3, 9], [0.24, 0.46, 0.22, 7]]) {
      disc(b, r, p.a, { x, y, z: 0.08, rx: 0, ry: 0, rz: 0 });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        box(b, 0.08, 0.09, 0.1, shade(p.a, 0.9), { x: x + Math.cos(a) * (r + 0.02), y: y + Math.sin(a) * (r + 0.02), z: 0.08, rz: a });
      }
      cylT(b, 0.05, 0.05, 0.12, p.c, { x, y, z: 0.13, rx: Math.PI / 2 });
    }
    return 1.05;
  },
  /** 条件 / 门槛：一扇需要钥匙的石门 */
  door(b, s, p) {
    box(b, 0.12, 1.25, 0.3, p.b, { x: -0.42, y: 0.63 });
    box(b, 0.12, 1.25, 0.3, p.b, { x: 0.42, y: 0.63 });
    box(b, 1.06, 0.12, 0.34, p.b, { y: 1.3 });
    box(b, 0.66, 1.1, 0.09, p.a, { y: 0.6, z: 0.02, rz: 0.06 });
    sph(b, 0.06, C.gold, { x: 0.24, y: 0.6, z: 0.1 });
    torus(b, 0.1, 0.028, C.gold, { x: 0.34, y: 1.02, z: 0.16, rx: 1.2 });
    return 1.5;
  },
  /** 解脱 / 自由 / 打破：一条锈断的链子 */
  chain_broken(b, s, p) {
    disc(b, 0.4, shade(C.dust, 0.9), { y: 0.02 });
    for (let i = 0; i < 4; i++) {
      torus(b, 0.13, 0.038, shade(C.iron, 0.9 + i * 0.05), { x: -0.5 + i * 0.2, y: 0.16 + i * 0.03, z: 0.06 * i, rx: 1.53 + i * 0.1, ry: i * 0.2 });
    }
    for (let i = 0; i < 3; i++) {
      torus(b, 0.12, 0.036, shade(C.rust, 1 + i * 0.06), { x: 0.32 + i * 0.17, y: 0.3 + i * 0.11, z: -0.1 - i * 0.07, rx: 1.3, ry: i * 0.35 });
    }
    cylT(b, 0.03, 0.03, 0.34, C.iron, { x: 0.05, y: 0.22, z: 0.12, rz: 0.8 });
    return 0.8;
  },
  /** 期限 / 压力 / 威胁：一柄刀悬在绳上 */
  knife_hanging(b, s, p) {
    for (const x of [-0.34, 0.34]) cylT(b, 0.04, 0.05, 1.5, C.wood, { x, y: 0.75, seg: 5 });
    box(b, 0.86, 0.08, 0.12, C.wood, { y: 1.52 });
    limb(b, 0, 1.5, 0, 0, 1.16, 0, 0.012, C.paper);
    limb(b, 0, 1.16, 0, 0, 1.02, 0, 0.028, C.iron);
    box(b, 0.1, 0.06, 0.1, C.iron, { y: 1.03 });
    // 刀刃朝下，斜着
    box(b, 0.2, 0.5, 0.03, C.steel, { y: 0.79, rz: 0.22 });
    box(b, 0.2, 0.14, 0.03, shade(C.steel, 1.1), { x: 0.045, y: 0.56, rz: 0.22 });
    return 1.6;
  },
  /** 膨胀 / 夸大 / 不可持续：一只系在木桩上、正往上挣的气球 */
  balloon(b, s, p) {
    cylT(b, 0.06, 0.08, 0.34, C.wood, { y: 0.17, seg: 5 });
    limb(b, 0, 0.34, 0, -0.1, 1.06, 0.04, 0.008, C.paperDark);
    sph(b, 0.34, p.a, { x: -0.12, y: 1.44, sy: 1.15, seg: 12 });
    cone(b, 0.1, 0.16, shade(p.a, 0.9), { x: -0.11, y: 1.22, rx: Math.PI });
    for (const dx of [-0.16, 0.05]) limb(b, dx, 1.5, 0.2, dx + 0.02, 1.72, 0.28, 0.006, C.paperDark);
    return 1.95;
  },
  /** 知识 / 学习 / 学术：一摞越堆越歪的书 */
  book_stack(b, s, p) {
    let y = 0;
    const n = 5;
    for (let i = 0; i < n; i++) {
      const w = 0.46 - i * 0.02, h = 0.09, d = 0.34;
      box(b, w, h, d, shade([p.a, C.clothRed, C.cloth, shade(p.c, 0.9)][i % 4], 0.95 + rndOf(s, i) * 0.12), {
        y: y + h / 2, x: (rndOf(s, 10 + i) - 0.5) * 0.1, z: (rndOf(s, 20 + i) - 0.5) * 0.1, ry: (rndOf(s, 30 + i) - 0.5) * 0.5,
      });
      y += h;
    }
    box(b, 0.3, 0.14, 0.3, shade(p.b, 0.9), { y: y + 0.07, ry: 0.4 });
    rock(b, s, 0.1, { x: 0.02, y: y + 0.24, z: 0, color: p.c });
    return y + 0.4;
  },
  /** 机会 / 可能 / 释放：一只开着的鸟笼 */
  cage_open(b, s, p) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      limb(b, Math.cos(a) * 0.22, 0.06, Math.sin(a) * 0.22, Math.cos(a) * 0.2, 0.78, Math.sin(a) * 0.2, 0.012, C.iron);
    }
    disc(b, 0.26, shade(C.iron, 0.9), { y: 0.05 });
    torus(b, 0.22, 0.022, C.iron, { y: 0.78, rx: Math.PI / 2 });
    // 门开着：一扇细栅栏斜翻在外
    box(b, 0.26, 0.5, 0.02, C.iron, { x: 0.3, y: 0.44, z: 0.12, rz: -0.9, ry: 0.5 });
    cylT(b, 0.02, 0.02, 0.16, C.iron, { y: 0.86 });
    sph(b, 0.035, C.gold, { y: 0.95 });
    // 飞走的小鸟影子
    for (const x of [-0.34, 0.34]) box(b, 0.14, 0.012, 0.05, shade(C.ink, 1.4), { x, y: 1.16, rz: 0.3 });
    return 1.15;
  },
  /** 时间 / 阶段 / 短暂：上半的沙快漏完的沙漏 */
  hourglass(b, s, p) {
    box(b, 0.42, 0.08, 0.42, p.b, { y: 0.04 });
    box(b, 0.42, 0.08, 0.42, p.b, { y: 0.86 });
    for (const [dx, dz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) limb(b, dx, 0.08, dz, dx, 0.86, dz, 0.016, C.wood);
    cone(b, 0.15, 0.36, p.c, { y: 0.64, rx: Math.PI });
    cone(b, 0.15, 0.36, shade(p.c, 0.96), { y: 0.28 });
    cone(b, 0.1, 0.2, shade(C.sand, 1.1), { y: 0.68, rx: Math.PI });
    cone(b, 0.08, 0.1, C.sand, { y: 0.13 });
    limb(b, 0, 0.44, 0, 0, 0.6, 0, 0.012, shade(C.sand, 0.95));
    return 1.05;
  },
  /** 公正 / 权衡 / 判断：一架正在称量的天平 */
  scale(b, s, p) {
    cylT(b, 0.06, 0.09, 0.16, p.b, { y: 0.08, seg: 8 });
    cylT(b, 0.032, 0.045, 1.1, p.b, { y: 0.62, seg: 6 });
    box(b, 1.0, 0.05, 0.05, p.a, { y: 1.18, rz: 0.06 });
    for (const [x, y] of [[-0.48, 1.17], [0.48, 1.23]]) {
      limb(b, x, y, 0, x, y - 0.34, 0, 0.006, C.paperDark);
      disc(b, 0.2, shade(C.iron, 1.05), { x, y: y - 0.4, rx: -Math.PI / 2 + 0.05 });
      torus(b, 0.2, 0.018, C.iron, { x, y: y - 0.4, rx: Math.PI / 2 });
    }
    sph(b, 0.1, p.c, { x: -0.48, y: 1.12, sy: 0.7 });
    for (let i = 0; i < 3; i++) rock(b, s + i, 0.055, { x: 0.44 + i * 0.03, y: 1.0 + i * 0.09, z: 0.03, color: C.stoneDark });
    return 1.55;
  },
  /** 能力 / 成长 / 成就：一架够到高处才收得住的梯子 */
  ladder(b, s, p) {
    const lean = 0.16;
    for (const dz of [-0.18, 0.18]) limb(b, -0.3, 0, dz, 0.3, 1.85, dz, 0.035, C.wood);
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      box(b, 0.62, 0.035, 0.4, shade(C.woodLight, 0.95 + i * 0.02), { x: -0.3 + t * 0.6, y: 0.16 + t * 1.6, rz: lean });
    }
    // 顶端空着的那一级 + 一只伸上去的手
    sph(b, 0.06, p.c, { x: 0.34, y: 1.95 });
    limb(b, 0.42, 1.5, 0.1, 0.34, 1.9, 0.08, 0.038, C.skin);
    return 2.05;
  },
  /** 观察 / 注意 / 洞察：一只悬在半空的眼 */
  eye(b, s, p) {
    cylT(b, 0.09, 0.11, 0.62, p.b, { y: 0.31, seg: 6 });
    sph(b, 0.3, p.c, { y: 0.94, sz: 0.72, seg: 12 });       // 眼白
    sph(b, 0.15, p.a, { y: 0.94, z: 0.16, sz: 0.6, seg: 10 });   // 虹膜
    sph(b, 0.07, C.ink, { y: 0.94, z: 0.23, sz: 0.7, seg: 8 });   // 瞳
    for (const sy of [-1, 1]) {
      limb(b, -0.28, 0.94 + sy * 0.22, 0, 0.28, 0.94 + sy * 0.2, 0, 0.025, shade(p.a, 0.85));
    }
    return 1.3;
  },
  /** 起源 / 原因 / 潜力：一粒半埋在土里的种子 */
  seed(b, s, p) {
    disc(b, 0.42, shade(C.soil, 0.9), { y: 0.02 });
    sph(b, 0.14, shade(p.a, 0.9), { y: 0.18, sy: 1.25, sz: 0.9, seg: 8 });
    // 幼芽从缝里顶出来
    limb(b, -0.03, 0.2, 0, -0.06, 0.5, 0.02, 0.022, C.grassLight);
    limb(b, -0.06, 0.5, 0.02, 0.1, 0.62, 0.04, 0.016, C.leaf);
    for (const [x, z] of [[-0.28, 0.16], [0.24, -0.12], [0.1, 0.3]]) rock(b, s + x * 10, 0.08, { x, y: 0.06, z, color: C.stoneDark });
    return 0.72;
  },
  /** 热情 / 愤怒 / 动机：石缝里一小簇火苗 */
  flame(b, s, p) {
    cylT(b, 0.3, 0.36, 0.14, C.stoneDark, { y: 0.07, seg: 8 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      rock(b, s + i, 0.12, { x: Math.cos(a) * 0.26, y: 0.1, z: Math.sin(a) * 0.26, color: C.stone });
    }
    cone(b, 0.16, 0.46, p.a, { y: 0.36 });
    cone(b, 0.11, 0.34, shade(p.a, 1.2), { y: 0.42, rz: 0.1 });
    cone(b, 0.06, 0.2, shade(p.c, 1.25), { y: 0.46, rz: -0.14 });
    return 0.85;
  },
  /** 障碍 / 界限 / 隔离：一道半人高的石墙，墙顶插着碎瓦 */
  wall(b, s, p) {
    for (let i = 0; i < 7; i++) {
      box(b, 0.24, 0.3 + (i % 3) * 0.08, 0.34, shade(C.stone, 0.9 + rndOf(s, i) * 0.2), { x: -0.7 + i * 0.23, y: 0.15 + (i % 3) * 0.04, z: (rndOf(s, 10 + i) - 0.5) * 0.06, ry: (rndOf(s, 20 + i) - 0.5) * 0.2 });
    }
    for (let i = 0; i < 3; i++) {
      box(b, 0.16, 0.22, 0.03, shade(p.b, 0.9 + i * 0.1), { x: 0.28 + i * 0.06, y: 0.62, z: 0.14, rz: 0.3 - i * 0.2 });
    }
    return 0.95;
  },
  /** 方法 / 过程 / 道路：一条走过的小径，两侧插着记号 */
  path(b, s, p) {
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      box(b, 0.34, 0.04, 0.22, shade(C.dust, 0.92 + rndOf(s, i) * 0.16), { x: Math.sin(t * 2.2) * 0.3, z: -0.6 + t * 1.3, y: 0.02, ry: Math.cos(t * 2.2) * 0.3 });
    }
    for (const [x, z] of [[-0.42, -0.3], [0.44, 0.1], [-0.3, 0.5]]) {
      cylT(b, 0.025, 0.03, 0.42, C.wood, { x, y: 0.21, z, seg: 4 });
      box(b, 0.14, 0.09, 0.02, p.c, { x, y: 0.44, z, ry: rndOf(s, 3) });
    }
    return 0.6;
  },
  /** 完整 / 缺陷 / 组合：一副缺了一块的拼图 */
  puzzle(b, s, p) {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        if (i === 2 && j === 1) continue;                        // 缺口
        box(b, 0.2, 0.07, 0.2, shade([p.a, p.b, p.c][(i + j) % 3], 0.94 + rndOf(s, i * 4 + j) * 0.14), {
          x: -0.3 + i * 0.21, z: -0.3 + j * 0.21, y: 0.04 + Math.abs(i - 1.5) * 0.02 * 0,
        });
      }
    }
    box(b, 0.2, 0.071, 0.2, shade(C.ink, 1.5), { x: 0.12, y: 0.04, z: -0.09 });  // 缺口底
    sph(b, 0.09, shade(p.c, 1.2), { x: 0.5, y: 0.1, z: 0.42, sy: 0.6 });        // 掉在外面的一块
    return 0.45;
  },
  /** 伪装 / 欺骗 / 表面：一张彩绘面具 */
  mask(b, s, p) {
    cylT(b, 0.03, 0.04, 0.7, C.wood, { y: 0.35, seg: 5 });
    sph(b, 0.28, p.a, { y: 1.02, sy: 1.15, sz: 0.5, seg: 12 });
    for (const dx of [-0.11, 0.11]) sph(b, 0.055, C.paper, { x: dx, y: 1.08, z: 0.13, sz: 0.5 });
    for (const dx of [-0.11, 0.11]) sph(b, 0.026, C.ink, { x: dx, y: 1.08, z: 0.16, sz: 0.5, seg: 6 });
    limb(b, -0.08, 0.92, 0.13, 0.08, 0.94, 0.13, 0.02, shade(p.b, 0.8));      // 嘴
    for (const dx of [-0.1, 0.1]) box(b, 0.06, 0.16, 0.03, shade(p.c, 0.9), { x: dx, y: 1.22, z: 0.02, rz: dx > 0 ? 0.3 : -0.3 });
    return 1.35;
  },
  /** 权力 / 荣誉 / 地位：一顶金冠放在石台上 */
  crown(b, s, p) {
    cylT(b, 0.34, 0.4, 0.22, C.stone, { y: 0.11, seg: 10 });
    torus(b, 0.2, 0.05, C.gold, { y: 0.28, rx: Math.PI / 2 });
    cylT(b, 0.2, 0.2, 0.12, shade(C.gold, 1.1), { y: 0.36, seg: 10 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      cone(b, 0.05, 0.16, C.gold, { x: Math.cos(a) * 0.19, y: 0.48, z: Math.sin(a) * 0.19, seg: 5 });
      sph(b, 0.028, shade(p.c, 1.1), { x: Math.cos(a) * 0.19, y: 0.57, z: Math.sin(a) * 0.19 });
    }
    return 0.72;
  },
  /** 稳定 / 依凭 / 根基：一只铁锚半埋在石缝里 */
  anchor(b, s, p) {
    disc(b, 0.44, shade(C.dust, 0.88), { y: 0.02 });
    limb(b, -0.26, 0.05, 0, -0.2, 0.58, 0.1, 0.04, C.iron);
    limb(b, -0.2, 0.58, 0.1, 0.24, 0.7, -0.06, 0.045, C.iron);
    box(b, 0.34, 0.05, 0.05, C.iron, { x: -0.26, y: 0.62, rz: 0.3 });
    torus(b, 0.1, 0.03, C.iron, { y: 0.86, rx: 0.5 });
    limb(b, 0.24, 0.7, -0.06, 0.26, 0.46, -0.1, 0.035, C.iron);
    for (const a of [0.6, 2.5]) cone(b, 0.06, 0.14, shade(C.iron, 0.9), { x: 0.26 + Math.cos(a) * 0.1, y: 0.46, z: -0.1 + Math.sin(a) * 0.1, rz: Math.cos(a) * 0.8 });
    return 1.0;
  },
  /** 方向 / 目标 / 引导：一只指针颤着的罗盘 */
  compass(b, s, p) {
    cylT(b, 0.42, 0.46, 0.16, p.b, { y: 0.08, seg: 12 });
    disc(b, 0.36, shade(p.c, 1.1), { y: 0.17 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      box(b, 0.03, 0.012, 0.08, C.ink, { x: Math.cos(a) * 0.26, y: 0.175, z: Math.sin(a) * 0.26, ry: -a });
    }
    // 指针：红头白尾，偏着指（正在犹豫）
    box(b, 0.06, 0.02, 0.3, p.a, { y: 0.19, rz: 0, ry: 0.5, x: 0.03, z: 0.08 });
    box(b, 0.06, 0.02, 0.26, C.paper, { y: 0.19, ry: 0.5, x: -0.02, z: -0.07 });
    sph(b, 0.045, C.gold, { y: 0.2 });
    return 0.3;
  },
  /** 记录 / 历史 / 文书：一卷半展开的画轴 */
  scroll(b, s, p) {
    box(b, 0.72, 0.05, 0.34, p.b, { y: 0.03 });
    for (const dz of [-0.18, 0.18]) cylT(b, 0.05, 0.05, 0.66, C.wood, { z: dz, y: 0.34, rz: Math.PI / 2, seg: 6 });
    for (let i = 0; i < 4; i++) {
      box(b, 0.62, 0.012, 0.3 - i * 0.01, shade(C.paper, 0.96 + i * 0.02), { y: 0.1 + i * 0.035, z: -0.02 + i * 0.02, ry: (i - 1.5) * 0.02 });
    }
    for (let i = 0; i < 3; i++) box(b, 0.4, 0.008, 0.012, C.ink, { y: 0.13 + i * 0.035, z: 0.1, ry: 0.02 });
    return 0.42;
  },
  /** 提醒 / 消息 / 警示：一口悬在梁上的铜钟 */
  bell(b, s, p) {
    for (const x of [-0.36, 0.36]) cylT(b, 0.05, 0.06, 1.45, C.wood, { x, y: 0.73, seg: 5 });
    box(b, 0.92, 0.09, 0.14, C.wood, { y: 1.47 });
    limb(b, 0, 1.44, 0, 0, 1.3, 0, 0.014, C.iron);
    cone(b, 0.24, 0.42, p.a, { y: 1.08, seg: 10 });
    sph(b, 0.1, shade(p.a, 1.15), { y: 1.3 });
    limb(b, 0, 1.06, 0, 0, 0.92, 0, 0.022, C.iron);
    sph(b, 0.045, C.ironLight, { y: 0.9 });
    for (let i = 0; i < 2; i++) torus(b, 0.24 + i * 0.12, 0.008, shade(p.c, 1.1), { y: 1.1 + i * 0.08, rx: Math.PI / 2 - 0.2 });
    return 1.55;
  },
  /** 困惑 / 复杂 / 无解：一块迷宫小样 */
  maze(b, s, p) {
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      box(b, 0.5 - t * 0.06, 0.32, 0.06, shade(p.a, 0.9 + rndOf(s, i) * 0.18), { x: -0.2 + t * 0.4, y: 0.16, z: -0.28 + t * 0.1, ry: (rndOf(s, 10 + i) - 0.5) * 0.3 });
    }
    for (let i = 0; i < 4; i++) box(b, 0.06, 0.3, 0.46, shade(p.b, 0.92 + rndOf(s, 20 + i) * 0.16), { x: -0.3 + i * 0.2, y: 0.15, z: 0.16, ry: (rndOf(s, 30 + i) - 0.5) * 0.2 });
    tuft(b, s, { x: 0.3, z: 0.28 });
    return 0.34;
  },
};

/* ============================ 二、形容词 → 材质 / 对比装置 ============================ */
/*
 * 1285 个形容词。旧版是「一块低多边形石头」，1282 件一模一样。
 * 现在每族一个材质语言：湿的是滴水石、粗糙的是坑洼石、巨大的配一个巨型苹果对照米粒。
 */

const MATERIAL = {
  wet(b, s, p) {
    rock(b, s, 0.34, { color: p.b, y: 0.26 });
    disc(b, 0.46, shade(C.water, 0.95), { y: 0.025, sz: 0.9 });
    for (let i = 0; i < 7; i++) {
      const a = rndOf(s, i) * 6.28, r = 0.18 + rndOf(s, 10 + i) * 0.16;
      sph(b, 0.035 + rndOf(s, 20 + i) * 0.02, shade(C.waterLight, 1.05), { x: Math.cos(a) * r, y: 0.34 + rndOf(s, 30 + i) * 0.26, z: Math.sin(a) * r * 0.9, sy: 1.5, seg: 6 });
    }
    lower(b, 0.06);
    return 0.72;
  },
  dry(b, s, p) {
    rock(b, s, 0.34, { color: shade(p.b, 1.05), y: 0.25 });
    for (let i = 0; i < 5; i++) {
      const a = rndOf(s, i) * 6.28;
      box(b, 0.02, 0.22, 0.02, shade(C.soilDark, 1.2), { x: Math.cos(a) * 0.14, y: 0.3, z: Math.sin(a) * 0.14, rz: Math.cos(a) * 0.5, rx: Math.sin(a) * 0.4 });
    }
    disc(b, 0.42, shade(C.sand, 0.92), { y: 0.02 });
    return 0.68;
  },
  bright(b, s, p) {
    cylT(b, 0.05, 0.08, 1.3, C.wood, { y: 0.65, seg: 5 });
    box(b, 0.1, 0.08, 0.1, shade(C.iron, 1.2), { y: 1.3 });
    sph(b, 0.22, 0xfff0c0, { y: 1.5, seg: 12 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28;
      box(b, 0.03, 0.16, 0.03, 0xffe9a8, { x: Math.cos(a) * 0.3, y: 1.5 + Math.sin(a) * 0.3, z: Math.sin(a) * 0.0, rz: a });
    }
    for (let i = 0; i < 5; i++) cone(b, 0.28 + i * 0.05, 0.02, shade(C.grass, 0.88 + i * 0.05), { y: 0.02, rx: Math.PI * 0 });
    return 1.75;
  },
  dim(b, s, p) {
    cylT(b, 0.05, 0.08, 1.3, C.wood, { y: 0.65, seg: 5 });
    box(b, 0.1, 0.08, 0.1, shade(C.iron, 1.2), { y: 1.3 });
    sph(b, 0.2, shade(C.paperDark, 0.9), { y: 1.5, seg: 10 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28;
      box(b, 0.02, 0.05, 0.02, shade(C.paperDark, 0.75), { x: Math.cos(a) * 0.26, y: 1.5 + Math.sin(a) * 0.26, rz: a });
    }
    return 1.72;
  },
  huge(b, s, p) {
    // 巨型苹果 + 旁边一粒米做对照：对比装置比单块石头更能说明「巨大」
    sph(b, 0.72, shade(C.accent, 0.85), { y: 0.74, sy: 0.92, seg: 12 });
    limb(b, 0, 1.4, 0, 0.06, 1.62, 0, 0.03, C.woodDark);
    box(b, 0.12, 0.1, 0.02, p.a, { x: 0.14, y: 1.5, rz: 0.5 });
    sph(b, 0.035, C.paper, { x: 0.62, y: 0.03, sy: 0.7, seg: 6 });
    return 1.72;
  },
  tiny(b, s, p) {
    for (let i = 0; i < 3; i++) box(b, 0.26, 0.26, 0.26, shade(p.b, 0.9 + i * 0.08), { x: -0.3, y: 0.11, z: 0.3 * i, ry: i * 0.1 });
    sph(b, 0.055, shade(C.accent, 0.85), { x: 0.26, y: 0.06, sy: 0.92, seg: 8 });
    return 0.3;
  },
  heavy(b, s, p) {
    cylT(b, 0.42, 0.46, 0.42, shade(C.stone, 0.9), { y: 0.14, seg: 10 });
    cylT(b, 0.3, 0.34, 0.3, C.stone, { y: 0.36, seg: 8 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.28 + 0.6;
      box(b, 0.06, 0.06, 0.16, shade(C.stoneDark, 0.9), { x: Math.cos(a) * 0.2, y: 0.7 + i * 0.03, z: Math.sin(a) * 0.2, rz: 0.5 });
    }
    disc(b, 0.5, shade(C.soilDark, 0.85), { y: 0.02 });
    return 0.5;
  },
  light(b, s, p) {
    // 被风托起、几乎离地的羽毛
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      box(b, 0.04, 0.02, 0.34 - t * 0.08, shade(C.paper, 0.94 + t * 0.05), { x: t * 0.16, y: 0.5 + t * 0.14, z: Math.sin(t * 3) * 0.1, rz: -0.4 - t * 0.2, ry: Math.sin(t * 4) * 0.3 });
    }
    limb(b, -0.02, 0.62, 0, 0.3, 0.68, 0.06, 0.008, C.paperDark);
    return 0.8;
  },
  cold(b, s, p) {
    rock(b, s, 0.32, { color: shade(C.iron, 1.12), y: 0.26 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28;
      box(b, 0.05, 0.24, 0.02, p.c, { x: Math.cos(a) * 0.3, y: 0.22, z: Math.sin(a) * 0.3, ry: -a });
    }
    for (let i = 0; i < 4; i++) cone(b, 0.08, 0.1, shade(p.c, 1.1), { x: (rndOf(s, i) - 0.5) * 0.4, y: 0.5, z: (rndOf(s, 9 + i) - 0.5) * 0.4 });
    return 0.7;
  },
  hot(b, s, p) {
    rock(b, s, 0.3, { color: shade(C.rust, 1.1), y: 0.24 });
    for (let i = 0; i < 5; i++) {
      const a = rndOf(s, i) * 6.28;
      cone(b, 0.05, 0.16 + rndOf(s, 5 + i) * 0.14, shade(C.paper, 0.95 + i * 0.02), { x: Math.cos(a) * 0.16, y: 0.56 + i * 0.05, z: Math.sin(a) * 0.16, rz: (rndOf(s, 15 + i) - 0.5) * 0.4 });
    }
    disc(b, 0.3, shade(C.accent, 1.15), { y: 0.02, ry: 0, sz: 1 });
    return 0.95;
  },
  old(b, s, p) {
    // 斑驳开裂的木门
    box(b, 0.62, 1.05, 0.08, shade(C.wood, 0.9), { y: 0.55 });
    for (let i = 0; i < 4; i++) box(b, 0.58, 0.02, 0.1, shade(C.woodDark, 0.9), { y: 0.2 + i * 0.26, rz: (rndOf(s, i) - 0.5) * 0.06 });
    for (let i = 0; i < 3; i++) box(b, 0.02, 0.3, 0.02, C.moss, { x: -0.2 + i * 0.2, y: 0.3 + i * 0.14, z: 0.055, rz: 0.3 });
    sph(b, 0.04, shade(C.iron, 0.85), { x: 0.2, y: 0.6, z: 0.06 });
    return 1.15;
  },
  new(b, s, p) {
    box(b, 0.62, 1.05, 0.08, shade(C.woodLight, 1.08), { y: 0.55 });
    for (let i = 0; i < 4; i++) box(b, 0.58, 0.014, 0.1, shade(C.woodLight, 1.16), { y: 0.2 + i * 0.26 });
    sph(b, 0.045, C.gold, { x: 0.2, y: 0.6, z: 0.06 });
    for (let i = 0; i < 6; i++) box(b, 0.14, 0.006, 0.02, shade(C.paper, 1.05), { x: (rndOf(s, i) - 0.5) * 0.5, y: 0.02, z: (rndOf(s, 9 + i) - 0.5) * 0.5, ry: rndOf(s, 5) });
    return 1.15;
  },
  rough(b, s, p) {
    ico(b, 0.38, p.a, { y: 0.3, sy: 0.8, sx: 1.1, sz: 0.9, ry: rndOf(s, 1) * 3 });
    for (let i = 0; i < 9; i++) {
      const a = rndOf(s, i) * 6.28, e = rndOf(s, 10 + i) * 1.2;
      ico(b, 0.05 + rndOf(s, 20 + i) * 0.05, shade(p.a, 1.12), { x: Math.cos(a) * 0.36, y: 0.14 + e * 0.3, z: Math.sin(a) * 0.3, ry: a });
    }
    return 0.8;
  },
  smooth(b, s, p) {
    sph(b, 0.34, shade(p.a, 1.1), { y: 0.32, sy: 0.82, sx: 1.1, seg: 14 });
    sph(b, 0.12, shade(p.a, 1.3), { x: 0.1, y: 0.42, z: 0.24, sy: 0.6, seg: 10 });
    torus(b, 0.36, 0.02, shade(p.c, 1.05), { y: 0.3, rx: Math.PI / 2 });
    return 0.72;
  },
  sharp(b, s, p) {
    rock(b, s, 0.26, { color: shade(p.b, 1.05), y: 0.18 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.28 + 0.4;
      cone(b, 0.06, 0.42 + i * 0.05, shade(C.steel, 0.95), { x: Math.cos(a) * 0.1, y: 0.34, z: Math.sin(a) * 0.1, rz: Math.cos(a) * 0.35, rx: Math.sin(a) * 0.35, seg: 4 });
    }
    return 0.58;
  },
  soft(b, s, p) {
    sph(b, 0.38, shade(p.a, 1.05), { y: 0.3, sy: 0.68, sz: 0.95, seg: 12 });
    for (let i = 0; i < 3; i++) sph(b, 0.16, shade(p.c, 0.98), { x: -0.2 + i * 0.2, y: 0.16, z: 0.18, sy: 0.7, seg: 8 });
    return 0.6;
  },
  clean(b, s, p) {
    box(b, 0.6, 0.06, 0.4, shade(C.stoneLight, 1.08), { y: 0.03 });
    cylT(b, 0.16, 0.18, 0.24, shade(p.a, 1.15), { y: 0.18, seg: 10 });
    for (let i = 0; i < 5; i++) box(b, 0.02, 0.4, 0.02, shade(p.c, 0.95), { x: -0.2 + i * 0.1, y: 0.3, z: 0.18 });
    return 0.45;
  },
  dirty(b, s, p) {
    rock(b, s, 0.3, { color: shade(C.soilDark, 1.0), y: 0.22 });
    for (let i = 0; i < 6; i++) {
      const a = rndOf(s, i) * 6.28;
      sph(b, 0.06 + rndOf(s, 10 + i) * 0.05, shade(C.soil, 0.85), { x: Math.cos(a) * 0.24, y: 0.12 + rndOf(s, 20 + i) * 0.2, z: Math.sin(a) * 0.2, sy: 0.6, seg: 6 });
    }
    limb(b, 0.1, 0.4, 0.1, 0.24, 0.52, 0.18, 0.012, shade(C.soilDark, 0.9));
    return 0.62;
  },
  empty(b, s, p) {
    cylT(b, 0.32, 0.26, 0.36, shade(C.stone, 1.0), { y: 0.18, seg: 10 });
    disc(b, 0.26, C.stoneDark, { y: 0.34 });
    for (let i = 0; i < 4; i++) box(b, 0.12, 0.012, 0.1, shade(C.leaf, 0.9), { x: (rndOf(s, i) - 0.5) * 0.24, y: 0.35, z: (rndOf(s, 9 + i) - 0.5) * 0.2, ry: rndOf(s, 5) * 3 });
    return 0.42;
  },
  full(b, s, p) {
    cylT(b, 0.32, 0.26, 0.36, shade(C.wood, 0.95), { y: 0.18, seg: 10 });
    for (let i = 0; i < 10; i++) sph(b, 0.055, shade([C.sand, C.leafLight, C.rust][i % 3], 1), { x: (rndOf(s, i) - 0.5) * 0.4, y: 0.34 + rndOf(s, 10 + i) * 0.06, z: (rndOf(s, 20 + i) - 0.5) * 0.4, sy: 0.8, seg: 6 });
    sph(b, 0.06, C.sand, { x: 0.1, y: 0.06, z: 0.26 });
    return 0.45;
  },
  wide(b, s, p) {
    box(b, 1.3, 0.1, 0.9, shade(C.stoneLight, 1.0), { y: 0.05 });
    for (const x of [-0.58, 0.58]) for (const z of [-0.36, 0.36]) sph(b, 0.06, shade(C.stone, 0.9), { x, y: 0.12, z, sy: 0.6 });
    for (let i = 0; i < 4; i++) box(b, 0.9 - i * 0.12, 0.02, 0.03, shade(C.dust, 1.1), { y: 0.13 + i * 0.035, z: (i - 1.5) * 0.2 });
    return 0.2;
  },
  narrow(b, s, p) {
    for (const x of [-0.14, 0.14]) box(b, 0.16, 0.95, 0.34, shade(p.b, 0.95), { x, y: 0.48 });
    box(b, 0.44, 0.12, 0.36, shade(p.b, 0.9), { y: 1.02 });
    disc(b, 0.22, C.dust, { y: 0.02, sz: 1.6 });
    return 1.1;
  },
  fast(b, s, p) {
    rock(b, s, 0.24, { color: p.a, y: 0.2 });
    for (let i = 0; i < 6; i++) {
      box(b, 0.5 + i * 0.06, 0.02, 0.02, shade(p.c, 0.92), { x: 0.2 + i * 0.06, y: 0.16 + i * 0.07, rz: 0.22 });
    }
    return 0.6;
  },
  slow(b, s, p) {
    disc(b, 0.4, shade(C.dust, 0.85), { y: 0.02 });
    cylT(b, 0.06, 0.2, 0.5, shade(p.a, 1.05), { y: 0.27, seg: 10 });
    torus(b, 0.3, 0.05, shade(p.b, 1.0), { y: 0.06, rx: Math.PI / 2 });
    for (let i = 0; i < 3; i++) torus(b, 0.2 + i * 0.08, 0.015, shade(p.c, 0.9), { y: 0.3 + i * 0.1, rx: Math.PI / 2 });
    return 0.62;
  },
  quiet(b, s, p) {
    box(b, 0.5, 0.3, 0.4, shade(C.stoneLight, 0.96), { y: 0.15 });
    for (let i = 0; i < 5; i++) box(b, 0.1, 0.012, 0.06, shade(C.leaf, 0.85), { x: (rndOf(s, i) - 0.5) * 0.5, y: 0.31, z: (rndOf(s, 9 + i) - 0.5) * 0.4, ry: rndOf(s, 3) * 3 });
    return 0.35;
  },
  loud(b, s, p) {
    cylT(b, 0.28, 0.1, 0.4, shade(C.gold, 1.0), { y: 0.2, seg: 10 });
    sph(b, 0.2, shade(p.a, 1.0), { y: 0.4, sy: 0.6, seg: 10 });
    for (let i = 0; i < 3; i++) torus(b, 0.3 + i * 0.12, 0.02, shade(p.c, 1.1), { y: 0.36 + i * 0.05, rx: 0.1, ry: 0, rz: 0 });
    return 0.6;
  },
  sweet(b, s, p) {
    box(b, 0.44, 0.1, 0.3, shade(C.woodLight, 1.0), { y: 0.05 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.28;
      sph(b, 0.1, shade(C.sand, 1.1 + i * 0.02), { x: Math.cos(a) * 0.16, y: 0.16, z: Math.sin(a) * 0.14, sy: 0.8, seg: 8 });
    }
    sph(b, 0.12, shade(C.accent, 1.2), { y: 0.26, seg: 8 });
    for (let i = 0; i < 4; i++) limb(b, 0, 0.34, 0, (rndOf(s, i) - 0.5) * 0.4, 0.44 + rndOf(s, 4 + i) * 0.1, (rndOf(s, 8 + i) - 0.5) * 0.3, 0.004, shade(C.sand, 1.2));
    return 0.45;
  },
  bitter(b, s, p) {
    cylT(b, 0.16, 0.2, 0.3, shade(C.soilDark, 1.1), { y: 0.15, seg: 10 });
    for (let i = 0; i < 5; i++) sph(b, 0.05, shade(C.moss, 0.85), { x: (rndOf(s, i) - 0.5) * 0.2, y: 0.32, z: (rndOf(s, 9 + i) - 0.5) * 0.16, sy: 0.6, seg: 6 });
    for (let i = 0; i < 3; i++) cone(b, 0.05, 0.12, shade(C.leaf, 0.85), { x: -0.2 + i * 0.14, y: 0.42, z: 0.16, rz: (i - 1) * 0.4 });
    return 0.5;
  },
  rich(b, s, p) {
    box(b, 0.58, 0.34, 0.44, shade(C.clothRed, 0.95), { y: 0.17 });
    for (let i = 0; i < 4; i++) box(b, 0.6, 0.02, 0.46, C.gold, { y: 0.32 + i * 0.012, z: 0 });
    sph(b, 0.12, C.gold, { y: 0.42, seg: 10 });
    for (let i = 0; i < 6; i++) sph(b, 0.03, C.gold, { x: Math.cos(i * 1.1) * 0.3, y: 0.4 + Math.sin(i) * 0.1, z: Math.sin(i * 1.1) * 0.24 });
    return 0.5;
  },
  poor(b, s, p) {
    rock(b, s, 0.26, { color: shade(C.sand, 0.85), y: 0.2 });
    box(b, 0.16, 0.2, 0.16, shade(C.wood, 0.8), { x: 0.28, y: 0.1, ry: 0.3 });
    tuft(b, s, { x: -0.26, z: 0.1 });
    return 0.56;
  },
  safe(b, s, p) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.28;
      cylT(b, 0.03, 0.035, 0.3, shade(C.wood, 0.95), { x: Math.cos(a) * 0.38, y: 0.15, z: Math.sin(a) * 0.38, seg: 4 });
    }
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * 6.28;
      limb(b, Math.cos(a) * 0.38, 0.3, Math.sin(a) * 0.38, Math.cos(a + 0.8) * 0.38, 0.3, Math.sin(a + 0.8) * 0.38, 0.018, C.woodLight);
    }
    sph(b, 0.18, shade(p.a, 1.1), { y: 0.18, sy: 0.8, seg: 10 });
    return 0.42;
  },
  danger(b, s, p) {
    rock(b, s, 0.3, { color: shade(C.rust, 0.85), y: 0.22 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.28 + 0.3;
      cone(b, 0.05, 0.3, shade(C.accent, 1.15), { x: Math.cos(a) * 0.12, y: 0.4, z: Math.sin(a) * 0.12, rz: Math.cos(a) * 0.4, rx: Math.sin(a) * 0.4, seg: 4 });
    }
    torus(b, 0.26, 0.02, shade(C.accent, 0.8), { y: 0.6, rx: Math.PI / 2, ry: 0.2 });
    return 0.75;
  },
  beautiful(b, s, p) {
    cylT(b, 0.18, 0.22, 0.36, shade(C.stoneLight, 1.05), { y: 0.18, seg: 10 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28;
      torus(b, 0.1 + i * 0.012, 0.02, shade(p.c, 1.05 + i * 0.02), { x: Math.cos(a) * 0.12, y: 0.42 + i * 0.04, z: Math.sin(a) * 0.12, rx: 1.2, ry: a });
    }
    for (let i = 0; i < 3; i++) sph(b, 0.04, shade(p.a, 1.2), { x: (rndOf(s, i) - 0.5) * 0.3, y: 0.66 + i * 0.05, z: (rndOf(s, 9 + i) - 0.5) * 0.24 });
    return 0.78;
  },
  ugly(b, s, p) {
    for (let i = 0; i < 4; i++) {
      ico(b, 0.16 + rndOf(s, i) * 0.1, shade([p.b, C.soilDark, C.moss][i % 3], 0.9 + rndOf(s, 4 + i) * 0.3), {
        x: Math.cos(i * 1.7) * 0.2, y: 0.12 + i * 0.09, z: Math.sin(i * 1.7) * 0.18, ry: i, sy: 0.8 + rndOf(s, 8 + i) * 0.5,
      });
    }
    return 0.5;
  },
  strong(b, s, p) {
    for (let i = 0; i < 3; i++) box(b, 0.34 - i * 0.06, 0.34, 0.34 - i * 0.04, shade(C.stone, 0.86 + i * 0.09), { y: 0.17 + i * 0.34, ry: i * 0.15 });
    box(b, 0.5, 0.06, 0.5, shade(C.stoneDark, 0.9), { y: 0.03 });
    return 1.06;
  },
  weak(b, s, p) {
    for (let i = 0; i < 3; i++) {
      ico(b, 0.2, shade(p.b, 0.95 + i * 0.06), { x: (rndOf(s, i) - 0.5) * 0.2, y: 0.1 + i * 0.12, z: (rndOf(s, 9 + i) - 0.5) * 0.2, sy: 0.55, ry: rndOf(s, 4 + i) * 3 });
    }
    for (let i = 0; i < 5; i++) ico(b, 0.04, shade(p.b, 0.8), { x: (rndOf(s, 20 + i) - 0.5) * 0.6, y: 0.02, z: (rndOf(s, 30 + i) - 0.5) * 0.6 });
    return 0.4;
  },
  hard(b, s, p) {
    box(b, 0.4, 0.34, 0.4, shade(C.iron, 0.95), { y: 0.17 });
    box(b, 0.44, 0.05, 0.44, shade(C.iron, 1.1), { y: 0.36 });
    for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) sph(b, 0.035, shade(C.steel, 1.1), { x, y: 0.39, z });
    return 0.42;
  },
  easy(b, s, p) {
    for (let i = 0; i < 5; i++) box(b, 0.5, 0.06, 0.26, shade(C.stoneLight, 0.96 + i * 0.02), { y: 0.06 + i * 0.06, z: -i * 0.16, ry: i * 0.04 });
    for (let i = 0; i < 4; i++) box(b, 0.3, 0.012, 0.16, shade(C.dust, 1.1), { y: 0.07 + i * 0.06, z: -i * 0.16 });
    return 0.36;
  },
  dark(b, s, p) {
    ico(b, 0.36, shade(C.ink, 1.35), { y: 0.3, sy: 0.9, sz: 0.9, ry: rndOf(s, 1) * 3 });
    for (let i = 0; i < 4; i++) {
      const a = rndOf(s, i) * 6.28;
      limb(b, Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3, Math.cos(a) * 0.44, 0.5, Math.sin(a) * 0.44, 0.02, shade(C.ink, 1.2));
    }
    return 0.72;
  },
  glow(b, s, p) {
    sph(b, 0.28, shade(p.c, 1.25), { y: 0.44, seg: 12 });
    sph(b, 0.34, shade(p.a, 1.1), { y: 0.44, sy: 0.9, seg: 12 });
    cylT(b, 0.08, 0.14, 0.24, shade(C.stone, 1.1), { y: 0.12, seg: 8 });
    return 0.82;
  },
  sticky(b, s, p) {
    sph(b, 0.3, shade(C.sand, 1.0), { y: 0.26, sy: 0.7, sz: 1.05, seg: 12 });
    for (let i = 0; i < 6; i++) {
      const a = rndOf(s, i) * 6.28;
      limb(b, Math.cos(a) * 0.24, 0.22, Math.sin(a) * 0.22, Math.cos(a) * 0.34, 0.02, Math.sin(a) * 0.34, 0.016, shade(C.sand, 1.15));
    }
    box(b, 0.1, 0.02, 0.08, shade(C.accent, 1.2), { x: 0.12, y: 0.4, z: 0.1 });
    return 0.5;
  },
  transparent(b, s, p) {
    for (let i = 0; i < 3; i++) {
      box(b, 0.3 - i * 0.03, 0.34, 0.3 - i * 0.03, shade(p.c, 1.1), { y: 0.17 + i * 0.2, ry: i * 0.5 });
    }
    ico(b, 0.1, shade(C.paper, 1.1), { x: 0.16, y: 0.2, z: 0.1 });
    box(b, 0.24, 0.02, 0.24, shade(p.a, 0.95), { y: 0.3, y: 0.3 });
    return 0.6;
  },
  colorful(b, s, p) {
    const cols = [C.clothRed, C.sand, C.leaf, C.water, C.gold, C.moss];
    for (let i = 0; i < 6; i++) {
      box(b, 0.14, 0.34, 0.14, shade(cols[i], 1.05), { x: -0.35 + i * 0.14, y: 0.17 + (i % 2) * 0.06, z: (i % 3 - 1) * 0.12, ry: i * 0.2 });
    }
    return 0.4;
  },
  grey(b, s, p) {
    rock(b, s, 0.34, { color: shade(C.stoneDark, 1.0), y: 0.24 });
    for (let i = 0; i < 3; i++) rock(b, s + i * 7, 0.12, { x: (rndOf(s, i) - 0.5) * 0.6, y: 0.1, z: (rndOf(s, 9 + i) - 0.5) * 0.5, color: shade(C.stone, 1.05) });
    return 0.62;
  },
  warm_stone(b, s, p) {
    ico(b, 0.34, shade(C.sand, 1.0), { y: 0.28, sy: 0.85, ry: rndOf(s, 1) * 3 });
    for (let i = 0; i < 3; i++) cone(b, 0.02, 0.14, shade(C.paper, 1.2), { x: (rndOf(s, i) - 0.5) * 0.4, y: 0.5 + i * 0.05, z: (rndOf(s, 9 + i) - 0.5) * 0.3, rz: (rndOf(s, 5 + i) - 0.5) * 0.5 });
    return 0.64;
  },
};

/** 把地台压低一点：有些材质要坐在地上而不是浮着 */
function lower(b, dy) { /* 造型内部已按地面放好，这里只保留接口 */ }

/* ============================ 三、动词 → 动作定格 ============================ */
/*
 * 2413 个动词。旧版是「斜插石碑 + 三道刻痕」——两千块碑，用户看到的是一片石头。
 * 动词在 3D 里是最有优势的一类：一个姿势就能说明动作。
 *
 * 每个 build 都画一个摆好姿的小人 + 必要的道具，动作朝向默认 +x（面朝右），
 * 物件随机旋转由世界层负责。
 */

const V = {
  // —— 位移与姿态 ——
  pour(b, s, p) { b.addPotPoured(s, p); return 1.15; },
  break(b, s, p) {
    for (let i = 0; i < 8; i++) {
      const a = i * 1.1, r = 0.22 + i * 0.06;
      box(b, 0.14, 0.035, 0.14, shade(C.paper, 0.95 + (i % 2) * 0.08), { x: Math.cos(a) * r, y: 0.03 + (i % 3) * 0.01, z: Math.sin(a) * r, ry: a, rz: (i % 3 - 1) * 0.2 });
    }
    cone(b, 0.12, 0.16, shade(C.paper, 1.02), { x: -0.1, y: 0.08 });
    return 0.3;
  },
  melt(b, s, p) {
    for (let i = 0; i < 3; i++) sph(b, 0.22 - i * 0.05, shade(C.paper, 1.0 - i * 0.02), { y: 0.2 + i * 0.26, seg: 10 });
    disc(b, 0.42, shade(C.water, 1.05), { y: 0.02, sz: 1 });
    sph(b, 0.06, shade(C.paper, 0.95), { x: 0.34, y: 0.03, z: 0.1, sy: 0.4, seg: 6 });
    return 0.7;
  },
  climb(b, s, p) {
    for (const dz of [-0.2, 0.2]) limb(b, -0.28, 0, dz, 0.04, 1.5, dz, 0.03, C.wood);
    for (let i = 0; i < 5; i++) box(b, 0.34, 0.03, 0.4, shade(C.woodLight, 0.95 + i * 0.02), { x: -0.26 + i * 0.07, y: 0.28 + i * 0.28 });
    figure(b, {
      x: 0.1, y: 0.62, scale: 0.62, lean: 0.22, cloth: p.a,
      armL: [1.1, 0.9], armR: [0.7, 0.6], legL: [0.9, 0.7], legR: [0.2, 0.4], turn: -0.4,
    });
    return 1.6;
  },
  throw(b, s, p) {
    figure(b, { scale: 0.86, lean: 0.16, cloth: p.a, armR: [-1.5, -0.35], armL: [0.7, 0.9], legL: [-0.2, 0.1], legR: [0.3, 0.2] });
    sph(b, 0.1, shade(p.c, 1.05), { x: 0.66, y: 1.3, z: 0.1, seg: 9 });
    for (let i = 0; i < 4; i++) box(b, 0.2, 0.014, 0.014, shade(p.c, 0.9), { x: 0.78 + i * 0.12, y: 1.24 + i * 0.06, rz: 0.2 });
    return 1.9;
  },
  fall(b, s, p) {
    for (let i = 0; i < 7; i++) {
      const a = i * 1.3;
      box(b, 0.18, 0.02, 0.1, shade([C.leaf, C.leafLight, C.rust][i % 3], 1.0), { x: Math.cos(a) * 0.4, y: 0.5 + (i % 4) * 0.28, z: Math.sin(a) * 0.3, rz: a * 0.6, rx: 0.3 });
    }
    disc(b, 0.36, shade(C.leaf, 0.9), { y: 0.02 });
    return 1.55;
  },
  run(b, s, p) {
    figure(b, { scale: 0.9, lean: 0.28, cloth: p.a, armL: [1.0, 1.1], armR: [-0.9, 1.0], legL: [0.85, 0.5], legR: [-0.6, 0.9] });
    for (let i = 0; i < 5; i++) box(b, 0.5 + i * 0.04, 0.016, 0.016, shade(p.c, 0.9), { x: -0.34 - i * 0.1, y: 0.9 + i * 0.06, rz: 0.08 });
    return 1.9;
  },
  sit(b, s, p) {
    box(b, 0.5, 0.08, 0.4, shade(C.wood, 0.95), { y: 0.42 });
    for (const x of [-0.2, 0.2]) box(b, 0.07, 0.42, 0.07, shade(C.wood, 0.85), { x, y: 0.21 });
    figure(b, { y: 0.46, scale: 0.82, cloth: p.a, armL: [0.6, 0.7], armR: [0.5, 0.8], legL: [1.5, -1.4], legR: [1.45, -1.35], lean: 0.06 });
    return 1.5;
  },
  carry(b, s, p) {
    figure(b, { scale: 0.88, lean: 0.1, cloth: p.a, armL: [1.35, -0.5], armR: [1.35, -0.5], legL: [0.2, 0.2], legR: [-0.2, 0.2] });
    box(b, 0.34, 0.3, 0.34, shade(C.wood, 0.98), { y: 1.24, x: 0.06, rz: 0.05 });
    return 1.7;
  },
  dig(b, s, p) {
    disc(b, 0.3, shade(C.soilDark, 0.9), { y: 0.02 });
    limb(b, 0.1, 0.1, 0, 0.34, 0.86, 0.06, 0.025, C.wood);       // 铲柄
    box(b, 0.22, 0.24, 0.04, shade(C.iron, 1.0), { x: 0.08, y: 0.12, rz: 0.2 });
    figure(b, { x: -0.3, scale: 0.8, lean: 0.34, cloth: p.a, armL: [1.2, 0.3], armR: [1.0, 0.4], legL: [0.4, 0.3], legR: [-0.3, 0.2] });
    for (let i = 0; i < 4; i++) ico(b, 0.05, shade(C.soil, 1.1), { x: 0.16 + i * 0.06, y: 0.3 + i * 0.1, z: (i % 2) * 0.1, ry: i });
    return 1.5;
  },
  swim(b, s, p) {
    for (let i = 0; i < 3; i++) torus(b, 0.34, 0.014, shade(C.waterLight, 1.02), { y: 0.06 + i * 0.06, rx: Math.PI / 2, sz: 1.1 });
    disc(b, 0.48, shade(C.water, 0.95), { y: 0.02 });
    figure(b, { y: 0.06, scale: 0.7, lean: 1.45, cloth: shade(C.water, 1.1), armL: [1.2, 0.4], armR: [-0.6, 0.8], legL: [-0.4, 0.4], legR: [0.3, 0.5] });
    return 0.95;
  },
  fly(b, s, p) {
    // 一只鸟刚离枝：身体 + 双翼半张 + 尾
    sph(b, 0.2, shade(p.a, 1.0), { y: 1.0, sx: 1.4, sy: 0.9, seg: 10 });
    sph(b, 0.11, shade(p.a, 1.08), { x: 0.24, y: 1.1, seg: 8 });
    cone(b, 0.03, 0.1, C.sand, { x: 0.34, y: 1.1, rz: -1.57 });
    for (const sz of [-1, 1]) {
      box(b, 0.34, 0.02, 0.26, shade(p.c, 1.0), { x: -0.02, y: 1.06, z: sz * 0.2, rz: 0.12, ry: sz * 0.5 });
    }
    for (let i = 0; i < 3; i++) box(b, 0.2 - i * 0.04, 0.015, 0.1, shade(p.a, 0.95), { x: -0.32 - i * 0.02, y: 1.0 - i * 0.02, z: 0 });
    cylT(b, 0.05, 0.07, 0.9, C.wood, { x: -0.38, y: 0.45, seg: 5 });
    return 1.35;
  },
  build(b, s, p) {
    for (let i = 0; i < 3; i++) box(b, 0.7, 0.12, 0.3, shade(C.stoneLight, 0.96 + i * 0.03), { y: 0.06 + i * 0.13, ry: 0.02 * i });
    for (const x of [-0.36, 0.36]) limb(b, x, 0.4, 0.2, x, 1.3, 0.2, 0.025, C.wood);
    box(b, 0.8, 0.05, 0.06, C.wood, { y: 1.3, z: 0.2 });
    box(b, 0.4, 0.1, 0.24, shade(C.stoneLight, 1.05), { y: 1.42, z: 0.16, ry: 0.06 });
    figure(b, { x: 0.3, scale: 0.66, lean: 0.1, cloth: p.a, armR: [1.3, -0.3], armL: [0.4, 0.5] });
    return 1.62;
  },
  cut(b, s, p) {
    box(b, 0.42, 0.14, 0.24, C.wood, { y: 0.07 });
    box(b, 0.24, 0.1, 0.2, C.woodLight, { x: 0.24, y: 0.06, ry: 0.2 });
    limb(b, 0.02, 0.2, 0, 0.26, 0.62, 0.06, 0.02, C.wood);
    box(b, 0.3, 0.02, 0.08, C.steel, { x: 0.32, y: 0.66, rz: -0.5 });
    for (let i = 0; i < 4; i++) box(b, 0.1, 0.012, 0.03, shade(C.woodLight, 1.05), { x: 0.32 + i * 0.08, y: 0.14 + i * 0.05, rz: 0.4 + i * 0.1 });
    return 0.75;
  },
  burn(b, s, p) {
    for (let i = 0; i < 4; i++) {
      cylT(b, 0.06, 0.08, 0.34, shade(C.bark, 0.9 + i * 0.05), { x: (rndOf(s, i) - 0.5) * 0.3, y: 0.1, z: (rndOf(s, 9 + i) - 0.5) * 0.2, rz: (rndOf(s, 4 + i) - 0.5) * 0.9, rx: (rndOf(s, 14 + i) - 0.5) * 0.6, seg: 5 });
    }
    for (let i = 0; i < 5; i++) {
      const a = rndOf(s, i) * 6.28;
      cone(b, 0.08 + rndOf(s, 10 + i) * 0.04, 0.3 + rndOf(s, 20 + i) * 0.2, shade([C.accent, C.gold][i % 2], 1.15), { x: Math.cos(a) * 0.12, y: 0.3, z: Math.sin(a) * 0.12, rz: Math.cos(a) * 0.2 });
    }
    return 0.62;
  },
  // —— 手部动作 ——
  push(b, s, p) {
    box(b, 0.5, 0.6, 0.5, shade(C.stoneDark, 1.0), { x: 0.42, y: 0.3 });
    figure(b, { x: -0.22, scale: 0.8, lean: 0.42, cloth: p.a, armL: [1.5, -0.1], armR: [1.5, -0.1], legL: [0.5, 0.2], legR: [-0.45, 0.2] });
    disc(b, 0.24, shade(C.soilDark, 1.05), { x: -0.22, y: 0.02, sz: 0.6 });
    return 1.35;
  },
  pull(b, s, p) {
    figure(b, { x: 0.1, scale: 0.8, lean: -0.3, cloth: p.a, armL: [1.4, 0.5], armR: [1.4, 0.5], legL: [0.5, 0.3], legR: [-0.4, 0.3], turn: 0 });
    limb(b, -0.1, 0.95, 0, -0.62, 0.9, 0, 0.016, C.paperDark);
    box(b, 0.2, 0.2, 0.2, shade(C.wood, 0.95), { x: -0.72, y: 0.88, rz: 0.2 });
    return 1.4;
  },
  hit(b, s, p) {
    figure(b, { scale: 0.82, lean: 0.24, cloth: p.a, armR: [-1.9, -0.3], armL: [0.5, 0.8], legL: [0.3, 0.2], legR: [-0.3, 0.1] });
    box(b, 0.3, 0.28, 0.3, shade(C.stone, 1.05), { x: 0.6, y: 0.14 });
    for (let i = 0; i < 4; i++) box(b, 0.06, 0.014, 0.014, shade(C.stoneLight, 1.1), { x: 0.62 + i * 0.07, y: 0.34 + i * 0.05, rz: 0.5 });
    return 1.4;
  },
  catch(b, s, p) {
    figure(b, { scale: 0.84, cloth: p.a, armL: [1.9, -0.5], armR: [1.9, -0.5], legL: [0.15, 0.2], legR: [-0.15, 0.2] });
    sph(b, 0.12, shade(p.c, 1.1), { x: 0.14, y: 1.15, z: 0.24, seg: 9 });
    for (let i = 0; i < 3; i++) box(b, 0.18, 0.012, 0.012, shade(p.c, 0.9), { x: 0.2 + i * 0.1, y: 1.3 - i * 0.06, rz: -0.4 });
    return 1.35;
  },
  open(b, s, p) {
    box(b, 0.12, 1.2, 0.3, shade(C.wood, 0.9), { x: -0.42, y: 0.6 });
    box(b, 0.4, 1.16, 0.07, shade(C.woodLight, 1.0), { x: -0.1, y: 0.58, ry: 0.7, rz: 0.02 });
    for (let i = 0; i < 3; i++) box(b, 0.06, 0.9, 0.02, shade(C.paper, 1.2), { x: 0.16 + i * 0.06, y: 0.7, z: 0.1 - i * 0.08, rz: 0.16 });
    return 1.3;
  },
  close(b, s, p) {
    box(b, 0.12, 1.2, 0.3, shade(C.wood, 0.9), { x: -0.42, y: 0.6 });
    box(b, 0.12, 1.2, 0.3, shade(C.wood, 0.9), { x: 0.42, y: 0.6 });
    box(b, 0.72, 1.14, 0.08, shade(C.woodLight, 0.96), { y: 0.57, ry: 0.1 });
    limb(b, 0.3, 0.58, 0.1, 0.46, 0.58, 0.1, 0.03, C.iron);
    return 1.28;
  },
  give(b, s, p) {
    figure(b, { x: -0.22, scale: 0.84, cloth: p.a, armR: [1.5, -0.3], armL: [0.3, 0.6], legL: [0.1, 0.1], legR: [-0.1, 0.1] });
    sph(b, 0.1, shade(p.c, 1.15), { x: -0.06, y: 1.02, z: 0.3, seg: 9 });
    return 1.4;
  },
  take(b, s, p) {
    box(b, 0.34, 0.3, 0.34, shade(C.wood, 1.0), { y: 0.15 });
    figure(b, { x: 0.26, scale: 0.8, cloth: p.a, armL: [1.35, -0.9], armR: [1.2, -0.7], legL: [0.1, 0.2], legR: [-0.1, 0.2], lean: 0.2 });
    sph(b, 0.055, shade(p.c, 1.1), { x: 0.3, y: 1.1, z: 0 });
    return 1.36;
  },
  lift(b, s, p) {
    figure(b, { scale: 0.84, lean: 0.06, cloth: p.a, armL: [-2.4, -0.2], armR: [-2.4, -0.2], legL: [0.1, 0.1], legR: [-0.1, 0.1] });
    box(b, 0.3, 0.24, 0.3, shade(C.stone, 1.0), { y: 1.72, x: 0.02 });
    return 1.9;
  },
  drop(b, s, p) {
    figure(b, { x: -0.2, scale: 0.84, cloth: p.a, armR: [1.1, -0.2], armL: [0.2, 0.4], legL: [0.1, 0.1], legR: [-0.1, 0.1] });
    sph(b, 0.09, shade(p.c, 1.1), { x: 0.1, y: 0.72, z: 0.16, seg: 8 });
    for (let i = 0; i < 3; i++) box(b, 0.02, 0.1, 0.02, shade(p.c, 0.9), { x: 0.06, y: 1.1 + i * 0.1, z: 0.16 });
    return 1.35;
  },
  tie(b, s, p) {
    cylT(b, 0.06, 0.08, 1.0, C.bark, { x: 0.2, y: 0.5, seg: 6 });
    for (let i = 0; i < 4; i++) torus(b, 0.12, 0.022, shade(C.paperDark, 0.95 + i * 0.04), { x: 0.2, y: 0.32 + i * 0.14, rx: Math.PI / 2 + (i % 2 ? 0.2 : -0.2) });
    figure(b, { x: -0.15, scale: 0.76, cloth: p.a, armR: [1.5, -0.3], armL: [1.2, -0.2], legL: [0.1, 0.1], legR: [-0.1, 0.1], lean: 0.1 });
    return 1.15;
  },
  repair(b, s, p) {
    for (const dz of [-0.18, 0.18]) box(b, 0.3, 0.5, 0.16, shade(C.paper, 0.98), { z: dz, y: 0.25, rz: 0.04 });
    box(b, 0.06, 0.5, 0.3, shade(C.paper, 0.94), { y: 0.25 });
    limb(b, -0.3, 0.42, 0.3, 0.3, 0.42, -0.3, 0.016, C.paperDark);
    for (let i = 0; i < 4; i++) box(b, 0.1, 0.012, 0.05, shade(C.paperDark, 1.1), { x: -0.2 + i * 0.12, y: 0.5, rz: 0.6 });
    return 0.62;
  },
  wash(b, s, p) {
    cylT(b, 0.32, 0.28, 0.26, shade(C.stoneLight, 1.02), { y: 0.13, seg: 10 });
    disc(b, 0.28, shade(C.water, 1.0), { y: 0.24 });
    for (let i = 0; i < 5; i++) sph(b, 0.05, shade(C.waterLight, 1.1), { x: (rndOf(s, i) - 0.5) * 0.4, y: 0.3 + rndOf(s, 5 + i) * 0.1, z: (rndOf(s, 9 + i) - 0.5) * 0.4, sy: 1.4, seg: 6 });
    box(b, 0.2, 0.1, 0.16, shade(C.cloth, 0.95), { x: 0.1, y: 0.3, rz: 0.2 });
    return 0.55;
  },
  cook(b, s, p) {
    disc(b, 0.24, shade(C.rust, 0.9), { y: 0.02 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.28;
      cylT(b, 0.03, 0.04, 0.2, shade(C.stoneDark, 1.0), { x: Math.cos(a) * 0.22, y: 0.1, z: Math.sin(a) * 0.22, seg: 4 });
    }
    cylT(b, 0.24, 0.2, 0.2, shade(C.iron, 0.95), { y: 0.3, seg: 10 });
    for (let i = 0; i < 4; i++) cone(b, 0.1, 0.26 + i * 0.04, shade(C.paper, 1.05), { y: 0.5 + i * 0.1, rz: (rndOf(s, i) - 0.5) * 0.5 });
    return 0.95;
  },
  // —— 视听读思 ——
  read(b, s, p) {
    figure(b, { scale: 0.8, lean: 0.1, cloth: p.a, armL: [1.35, -0.6], armR: [1.35, -0.6], legL: [0.1, 0.1], legR: [-0.1, 0.1], head: 0.34 });
    box(b, 0.3, 0.02, 0.22, shade(C.paper, 1.05), { x: 0.16, y: 1.06, rz: 0.1 });
    box(b, 0.26, 0.008, 0.18, shade(C.ink, 1.6), { x: 0.15, y: 1.08, rz: 0.1 });
    return 1.4;
  },
  write(b, s, p) {
    box(b, 0.6, 0.06, 0.34, C.wood, { y: 0.7 });
    for (const [x, z] of [[-0.24, -0.12], [0.24, -0.12], [-0.24, 0.12], [0.24, 0.12]]) box(b, 0.05, 0.7, 0.05, shade(C.wood, 0.85), { x, y: 0.35, z });
    box(b, 0.34, 0.01, 0.24, shade(C.paper, 1.08), { y: 0.74, ry: 0.06 });
    figure(b, { x: -0.9, scale: 0.76, cloth: p.a, armR: [1.4, -0.9], legL: [0.1, 0.1] });
    limb(b, -0.62, 1.1, 0.2, -0.2, 0.78, 0.1, 0.012, C.ink);
    return 1.35;
  },
  speak(b, s, p) {
    figure(b, { scale: 0.82, cloth: p.a, armR: [1.2, -0.5], armL: [0.3, 0.6], head: -0.1 });
    for (let i = 0; i < 3; i++) torus(b, 0.16 + i * 0.1, 0.012, shade(p.c, 1.05), { x: 0.34 + i * 0.06, y: 1.6, rx: 0.2, ry: 1.4 });
    return 1.4;
  },
  listen(b, s, p) {
    figure(b, { scale: 0.82, cloth: p.a, turn: 0.9, armL: [0.4, 0.4], head: -0.06 });
    for (let i = 0; i < 3; i++) torus(b, 0.18 + i * 0.09, 0.012, shade(p.c, 1.05), { x: 0.34 + i * 0.05, y: 1.62, rx: 0.2, ry: -1.6 });
    return 1.4;
  },
  look(b, s, p) {
    figure(b, { scale: 0.82, cloth: p.a, turn: 1.0, armL: [1.1, -1.6], head: -0.2 });
    cylT(b, 0.05, 0.06, 1.6, C.wood, { x: 0.5, y: 0.8, seg: 5 });
    box(b, 0.34, 0.06, 0.06, C.wood, { x: 0.5, y: 1.58 });
    sph(b, 0.1, shade(p.c, 1.1), { x: 0.66, y: 1.58 });
    return 1.62;
  },
  think(b, s, p) {
    figure(b, { scale: 0.84, lean: 0.05, cloth: p.a, head: -0.24, turn: 0.6, armR: [2.2, -1.9], armL: [0.3, 0.6], legL: [0.1, 0.1], legR: [-0.1, 0.1] });
    for (let i = 0; i < 3; i++) sph(b, 0.045 + i * 0.02, shade(p.c, 1.1), { x: 0.28 + i * 0.1, y: 1.78 + i * 0.08, z: 0.06 + i * 0.05, seg: 7 });
    return 1.45;
  },
  wait(b, s, p) {
    cylT(b, 0.06, 0.08, 1.15, C.wood, { x: -0.42, y: 0.57, seg: 5 });
    figure(b, { x: -0.24, scale: 0.8, lean: -0.06, cloth: p.a, armL: [0.2, 0.3], armR: [0.2, 0.5], turn: 0.6, head: 0.1 });
    return 1.4;
  },
  hide(b, s, p) {
    box(b, 0.7, 1.0, 0.24, shade(C.stone, 0.95), { y: 0.5, rz: 0.03 });
    figure(b, { x: 0.34, scale: 0.74, lean: 0.4, cloth: p.a, armL: [0.6, 0.9], armR: [0.5, 0.9], legL: [0.9, 1.1], legR: [0.8, 1.0], turn: -0.8, y: -0.0 });
    sph(b, 0.05, shade(C.ink, 1.6), { x: 0.5, y: 1.15, z: 0.16, seg: 6 });
    return 1.05;
  },
  chase(b, s, p) {
    figure(b, { x: -0.3, scale: 0.78, lean: 0.3, cloth: p.a, armL: [1.1, 1.0], armR: [-0.8, 0.9], legL: [0.8, 0.5], legR: [-0.5, 0.8] });
    figure(b, { x: 0.55, scale: 0.7, lean: 0.26, cloth: shade(p.c, 0.95), armL: [0.9, 0.9], armR: [-0.6, 0.8], legL: [0.6, 0.5], legR: [-0.4, 0.7] });
    for (let i = 0; i < 3; i++) box(b, 0.16, 0.014, 0.014, shade(C.dust, 1.1), { x: -0.5 - i * 0.1, y: 0.2 + i * 0.05 });
    return 1.7;
  },
  fight(b, s, p) {
    figure(b, { x: -0.32, scale: 0.8, lean: 0.2, cloth: p.a, armR: [-1.7, -0.4], armL: [1.2, -0.6], legL: [0.5, 0.3], legR: [-0.4, 0.2] });
    figure(b, { x: 0.34, scale: 0.8, lean: 0.16, cloth: shade(p.c, 0.9), armR: [-1.3, -0.7], armL: [1.4, -0.5], legL: [-0.4, 0.3], legR: [0.5, 0.2], turn: Math.PI });
    for (let i = 0; i < 3; i++) box(b, 0.1, 0.012, 0.012, shade(C.gold, 1.1), { x: (rndOf(s, i) - 0.5) * 0.2, y: 1.0 + i * 0.12, rz: rndOf(s, 5) * 2 });
    return 1.7;
  },
  flee(b, s, p) {
    figure(b, { x: 0.1, scale: 0.8, lean: 0.34, cloth: p.a, armL: [1.2, 1.2], armR: [-1.0, 1.1], legL: [0.9, 0.4], legR: [-0.7, 1.0], turn: -0.4 });
    for (let i = 0; i < 4; i++) box(b, 0.4 + i * 0.05, 0.014, 0.014, shade(p.c, 0.9), { x: -0.34 - i * 0.1, y: 0.86 + i * 0.05 });
    return 1.6;
  },
  rest(b, s, p) {
    box(b, 0.6, 0.3, 0.4, shade(C.wood, 0.9), { x: -0.34, y: 0.15 });
    figure(b, { x: -0.1, y: 0.02, scale: 0.8, lean: -0.5, cloth: p.a, armL: [-0.4, 0.3], armR: [-0.3, 0.2], legL: [1.2, 0.9], legR: [1.1, 1.0], head: 0.3 });
    return 1.35;
  },
  laugh(b, s, p) {
    figure(b, { scale: 0.84, lean: -0.16, cloth: p.a, armR: [0.6, 1.4], armL: [0.4, 1.2], head: -0.5, legL: [0.1, 0.1], legR: [-0.1, 0.1] });
    for (let i = 0; i < 3; i++) box(b, 0.12, 0.03, 0.012, shade(p.c, 1.1), { x: 0.3 + i * 0.1, y: 1.72 - i * 0.06, rz: 0.4 });
    return 1.4;
  },
  cry(b, s, p) {
    figure(b, { scale: 0.84, lean: 0.2, cloth: p.a, armL: [2.1, -1.7], armR: [2.0, -1.6], head: 0.3, legL: [0.1, 0.1], legR: [-0.1, 0.1] });
    for (let i = 0; i < 4; i++) sph(b, 0.03, shade(C.waterLight, 1.2), { x: 0.16 + i * 0.02, y: 1.42 - i * 0.14, z: 0.1, sy: 1.6, seg: 6 });
    return 1.4;
  },
  sleep(b, s, p) {
    box(b, 0.7, 0.12, 0.36, shade(C.cloth, 0.9), { y: 0.08 });
    figure(b, { x: -0.1, y: -0.4, scale: 0.78, lean: 1.5, cloth: p.a, armL: [2.6, 0.6], armR: [2.5, 0.5], legL: [0.1, 0.2], legR: [-0.1, 0.3], head: 0.4 });
    for (let i = 0; i < 3; i++) box(b, 0.1 + i * 0.03, 0.025, 0.012, shade(C.paper, 1.15), { x: 0.62 + i * 0.1, y: 0.6 + i * 0.14, rz: 0.2 });
    return 0.75;
  },
  wake(b, s, p) {
    box(b, 0.5, 0.1, 0.34, shade(C.cloth, 0.9), { y: 0.05 });
    figure(b, { y: 0.02, scale: 0.8, lean: -0.2, cloth: p.a, armL: [-1.6, -0.4], armR: [-1.5, -0.3], head: -0.4, legL: [0.6, 0.6], legR: [0.5, 0.5] });
    for (let i = 0; i < 4; i++) box(b, 0.02, 0.12, 0.02, shade(C.gold, 1.2), { x: 0.3 + i * 0.1, y: 1.5 + i * 0.1, rz: 0.6 });
    return 1.55;
  },
  eat(b, s, p) {
    figure(b, { scale: 0.8, cloth: p.a, armR: [1.6, -0.9], armL: [1.2, -1.0], head: 0.3 });
    sph(b, 0.1, shade(p.c, 1.1), { x: 0.28, y: 1.24, z: 0.1, seg: 8 });
    box(b, 0.24, 0.1, 0.2, shade(C.paper, 1.0), { x: 0.1, y: 0.95 });
    return 1.35;
  },
  drink(b, s, p) {
    figure(b, { scale: 0.8, cloth: p.a, armR: [2.3, -1.9], armL: [0.3, 0.5], head: 0.16 });
    cylT(b, 0.06, 0.05, 0.16, shade(C.paper, 1.06), { x: 0.22, y: 1.52, z: 0.1, seg: 8 });
    return 1.4;
  },
  breathe(b, s, p) {
    figure(b, { scale: 0.8, lean: -0.06, cloth: p.a, armL: [0.1, 0.4], armR: [0.1, 0.4], head: -0.12 });
    for (let i = 0; i < 4; i++) torus(b, 0.07 + i * 0.06, 0.012, shade(p.c, 1.1), { x: 0.3 + i * 0.04, y: 1.46, rx: 0.3, ry: 1.2 });
    return 1.35;
  },
  grow(b, s, p) {
    for (let i = 0; i < 3; i++) cylT(b, 0.06 - i * 0.012, 0.08 - i * 0.012, 0.5, shade(C.grass, 0.9 + i * 0.08), { x: i * 0.16, y: 0.25 + i * 0.1, seg: 5 });
    for (let i = 0; i < 5; i++) sph(b, 0.09 + i * 0.03, shade(C.leafLight, 0.92 + i * 0.04), { x: Math.cos(i * 1.4) * 0.24, y: 0.5 + i * 0.16, z: Math.sin(i * 1.4) * 0.2, sy: 0.8, seg: 8 });
    disc(b, 0.3, shade(C.soil, 0.95), { y: 0.02 });
    return 1.28;
  },
  shrink(b, s, p) {
    for (let i = 0; i < 4; i++) box(b, 0.4 - i * 0.08, 0.06, 0.4 - i * 0.08, shade(p.a, 1.0 - i * 0.03), { y: 0.04 + i * 0.09 });
    for (let i = 0; i < 3; i++) box(b, 0.03, 0.16, 0.012, shade(p.c, 1.05), { x: -0.24 - i * 0.04, y: 0.34, rz: -0.3 });
    return 0.42;
  },
  turn(b, s, p) {
    for (let i = 0; i < 3; i++) box(b, 0.5 - i * 0.08, 0.3, 0.2, shade(p.a, 0.94 + i * 0.05), { y: 0.15 + i * 0.3, ry: i * 0.7 });
    torus(b, 0.34, 0.02, shade(p.c, 1.1), { y: 0.72, rx: Math.PI / 2, ry: 0.3 });
    return 1.0;
  },
  wind(b, s, p) {
    limb(b, 0, 0.02, 0, 0, 0.9, 0, 0.05, shade(C.iron, 0.95));
    for (let i = 0; i < 5; i++) torus(b, 0.22 - i * 0.02, 0.028, shade(C.iron, 1.02 + i * 0.02), { y: 0.2 + i * 0.17, rx: Math.PI / 2 });
    limb(b, 0, 0.9, 0, 0.34, 1.0, 0.08, 0.028, shade(C.iron, 1.1));
    return 1.12;
  },
  spill(b, s, p) {
    cylT(b, 0.22, 0.16, 0.3, shade(C.wood, 0.95), { rz: 1.4, x: 0.16, y: 0.18, seg: 10 });
    disc(b, 0.42, shade(C.water, 0.95), { y: 0.02, sz: 1.2 });
    for (let i = 0; i < 5; i++) cylT(b, 0.02, 0.02, 0.3, shade(C.waterLight, 1.05), { x: -0.1 - i * 0.07, y: 0.12, rz: 1.5, seg: 5 });
    return 0.45;
  },
  gather(b, s, p) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28;
      sph(b, 0.07, shade([C.sand, C.stone, C.rust][i % 3], 1.0), { x: Math.cos(a) * 0.26, y: 0.07, z: Math.sin(a) * 0.26, sy: 0.7, seg: 7 });
    }
    for (let i = 0; i < 4; i++) box(b, 0.28, 0.012, 0.012, shade(p.c, 0.95), { x: -0.3 - i * 0.06, y: 0.2 + i * 0.1, rz: 0.6 });
    return 0.34;
  },
  scatter(b, s, p) {
    for (let i = 0; i < 10; i++) {
      const a = rndOf(s, i) * 6.28, r = 0.16 + rndOf(s, 10 + i) * 0.42;
      sph(b, 0.06, shade([C.sand, C.stoneLight][i % 2], 1.0), { x: Math.cos(a) * r, y: 0.03 + rndOf(s, 20 + i) * 0.16, z: Math.sin(a) * r, ry: a, seg: 6 });
    }
    return 0.24;
  },
  protect(b, s, p) {
    box(b, 0.4, 0.62, 0.06, shade(C.wood, 0.92), { x: 0.34, y: 0.4, rz: -0.1 });
    box(b, 0.44, 0.08, 0.08, C.iron, { x: 0.32, y: 0.75, rz: -0.1 });
    figure(b, { x: -0.1, scale: 0.8, lean: 0.2, cloth: p.a, armR: [1.8, -0.9], armL: [0.6, 1.0], legL: [0.3, 0.3], legR: [-0.3, 0.2], turn: 0.3 });
    return 1.35;
  },
  attack(b, s, p) {
    figure(b, { x: -0.2, scale: 0.82, lean: 0.3, cloth: p.a, armR: [-1.4, -0.6], armL: [1.4, -0.4], legL: [0.6, 0.2], legR: [-0.5, 0.3] });
    for (let i = 0; i < 4; i++) box(b, 0.18 + i * 0.04, 0.014, 0.014, shade(C.accent, 1.0), { x: 0.3 + i * 0.1, y: 1.3 - i * 0.05, rz: 0.6 });
    return 1.35;
  },
  follow(b, s, p) {
    figure(b, { x: -0.4, scale: 0.8, lean: 0.1, cloth: p.a, armL: [0.4, 0.6], armR: [0.3, 0.5], legL: [0.4, 0.3], legR: [-0.4, 0.2] });
    figure(b, { x: 0.34, scale: 0.76, lean: 0.14, cloth: shade(p.c, 0.95), armL: [0.5, 0.5], armR: [0.4, 0.4], legL: [0.5, 0.3], legR: [-0.5, 0.2] });
    for (let i = 0; i < 4; i++) box(b, 0.1, 0.012, 0.06, shade(C.dust, 1.1), { x: -0.16 + i * 0.12, y: 0.02, z: 0.06 });
    return 1.62;
  },
  lead(b, s, p) {
    figure(b, { x: 0.2, scale: 0.82, lean: 0.14, cloth: p.a, armR: [-2.0, -0.5], armL: [0.3, 0.4], legL: [0.4, 0.3], legR: [-0.4, 0.2] });
    figure(b, { x: -0.44, scale: 0.72, cloth: shade(p.c, 0.95), armL: [0.4, 0.4], legL: [0.3, 0.2] });
    return 1.62;
  },
  meet(b, s, p) {
    figure(b, { x: -0.34, scale: 0.8, cloth: p.a, armR: [1.6, -0.5], turn: 0.8 });
    figure(b, { x: 0.36, scale: 0.8, cloth: shade(p.c, 0.95), armL: [1.6, -0.5], turn: -0.8 });
    box(b, 0.06, 0.02, 0.06, shade(C.gold, 1.1), { x: 0.01, y: 1.04 });
    return 1.6;
  },
  leave(b, s, p) {
    figure(b, { x: 0.2, scale: 0.8, lean: 0.16, cloth: p.a, armL: [0.5, 0.6], legL: [0.6, 0.4], legR: [-0.5, 0.3], turn: -1.0 });
    for (const x of [-0.34, -0.18]) box(b, 0.1, 0.9, 0.14, shade(C.wood, 0.9), { x, y: 0.45 });
    box(b, 0.4, 0.1, 0.18, C.wood, { x: -0.26, y: 0.94 });
    return 1.4;
  },
  enter(b, s, p) {
    figure(b, { x: -0.1, scale: 0.8, lean: 0.2, cloth: p.a, armL: [0.6, 0.4], legL: [0.7, 0.4], legR: [-0.3, 0.3] });
    for (const x of [0.1, 0.44]) box(b, 0.1, 1.1, 0.14, shade(C.wood, 0.9), { x, y: 0.55 });
    box(b, 0.46, 0.1, 0.16, C.wood, { x: 0.27, y: 1.15 });
    box(b, 0.5, 0.02, 0.2, shade(C.stoneLight, 1.0), { x: 0.27, y: 0.02 });
    return 1.32;
  },
  search(b, s, p) {
    figure(b, { x: -0.2, scale: 0.8, lean: 0.36, cloth: p.a, armR: [1.5, -0.6], armL: [0.8, 0.3], legL: [0.4, 0.3], legR: [-0.3, 0.2], head: 0.3 });
    tuft(b, s, { x: 0.3, z: 0.16 });
    tuft(b, s + 3, { x: 0.42, z: -0.1 });
    sph(b, 0.06, shade(p.c, 1.1), { x: 0.34, y: 0.12, z: 0.02 });
    return 1.35;
  },
  count(b, s, p) {
    box(b, 0.6, 0.06, 0.3, shade(C.stoneLight, 1.0), { y: 0.5, rz: -0.2 });
    for (let i = 0; i < 5; i++) box(b, 0.08, 0.02, 0.02, shade(C.ink, 1.4), { x: -0.22 + i * 0.11, y: 0.52 - i * 0.004, z: 0.06, rz: -0.2 });
    for (let i = 0; i < 3; i++) sph(b, 0.055, shade(p.a, 1.0), { x: 0.2 + i * 0.1, y: 0.08, z: 0.16, seg: 7 });
    return 0.66;
  },
  measure(b, s, p) {
    box(b, 0.8, 0.03, 0.12, shade(C.woodLight, 1.02), { y: 0.4, rz: -0.1 });
    for (let i = 0; i < 7; i++) box(b, 0.012, i % 2 ? 0.04 : 0.07, 0.014, shade(C.ink, 1.5), { x: -0.36 + i * 0.11, y: 0.4 + ((i % 2 ? 0.02 : 0.035)) * 1, z: 0.06, rz: -0.1 });
    box(b, 0.3, 0.14, 0.2, shade(C.stone, 1.0), { x: 0.2, y: 0.07, ry: 0.2 });
    return 0.5;
  },
  compare(b, s, p) {
    for (const [x, h] of [[-0.24, 0.9], [0.26, 0.5]]) {
      box(b, 0.2, h, 0.2, shade(p.a, 1.0), { x, y: h / 2 });
      box(b, 0.24, 0.04, 0.24, shade(p.c, 1.0), { x, y: h + 0.02 });
    }
    for (let i = 0; i < 3; i++) box(b, 0.1, 0.014, 0.014, shade(C.paperDark, 1.1), { x: 0.02, y: 0.5 + i * 0.1, rz: 0.2 });
    return 1.0;
  },
  choose(b, s, p) {
    figure(b, { x: -0.26, scale: 0.8, lean: 0.1, cloth: p.a, armR: [1.5, -0.9], armL: [0.4, 0.5], head: 0.1 });
    for (const x of [-0.02, 0.3]) {
      box(b, 0.2, 0.26, 0.2, shade(p.a, 0.95), { x, y: 0.13 });
      box(b, 0.16, 0.02, 0.16, shade(p.c, 1.05), { x, y: 0.28 });
    }
    return 1.35;
  },
  refuse(b, s, p) {
    figure(b, { scale: 0.82, lean: -0.08, cloth: p.a, armL: [1.6, -0.9], armR: [1.4, -0.8], turn: -0.6, head: 0.1 });
    sph(b, 0.08, shade(p.c, 1.1), { x: 0.36, y: 1.1, z: 0.2, seg: 7 });
    return 1.35;
  },
  accept(b, s, p) {
    figure(b, { scale: 0.82, lean: 0.06, cloth: p.a, armL: [1.9, -0.7], armR: [1.8, -0.7] });
    box(b, 0.2, 0.18, 0.2, shade(p.c, 1.05), { x: 0.06, y: 1.16, z: 0.1 });
    return 1.34;
  },
  promise(b, s, p) {
    figure(b, { scale: 0.82, cloth: p.a, armR: [2.0, -0.6], armL: [0.3, 0.4], head: -0.1 });
    limb(b, -0.2, 0.1, -0.2, 0.34, 1.3, 0.1, 0.012, shade(C.paper, 1.05));
    box(b, 0.16, 0.1, 0.02, shade(C.paper, 1.1), { x: 0.34, y: 1.2, rz: -0.2 });
    return 1.35;
  },
  deny(b, s, p) {
    figure(b, { scale: 0.8, lean: -0.1, cloth: p.a, armL: [2.0, -1.1], armR: [1.9, -1.0], turn: -0.4, head: 0.12 });
    return 1.3;
  },
  help(b, s, p) {
    figure(b, { x: -0.3, scale: 0.78, lean: 0.2, cloth: p.a, armR: [1.9, -1.1], armL: [0.5, 0.4] });
    figure(b, { x: 0.2, y: -0.42, scale: 0.66, lean: 1.0, cloth: shade(p.c, 0.9), armL: [-1.4, -0.4], legL: [0.2, 0.6], legR: [-0.2, 0.4] });
    return 1.4;
  },
  harm(b, s, p) {
    figure(b, { x: -0.26, scale: 0.8, lean: 0.24, cloth: p.a, armR: [-1.6, -0.5], armL: [1.2, -0.6] });
    ico(b, 0.26, shade(p.b, 1.0), { x: 0.28, y: 0.28, ry: 0.4 });
    for (let i = 0; i < 3; i++) box(b, 0.02, 0.16, 0.02, shade(C.accent, 1.0), { x: 0.3 + i * 0.04, y: 0.4 + i * 0.03, rz: 0.4 });
    return 1.34;
  },
  plant(b, s, p) {
    disc(b, 0.3, shade(C.soil, 0.95), { y: 0.02 });
    figure(b, { x: -0.28, scale: 0.78, lean: 0.4, cloth: p.a, armR: [1.4, -0.5], armL: [1.2, -0.4], legL: [0.4, 0.3], legR: [-0.3, 0.2] });
    limb(b, 0.06, 0.1, 0, 0.06, 0.4, 0.04, 0.02, C.grassLight);
    sph(b, 0.06, shade(C.leaf, 1.05), { x: 0.1, y: 0.42, z: 0.05, sy: 0.6, seg: 7 });
    return 1.3;
  },
  hunt(b, s, p) {
    figure(b, { x: -0.2, scale: 0.74, lean: 0.5, cloth: p.a, armL: [1.6, -0.3], armR: [1.4, -0.2], legL: [0.9, 1.2], legR: [-0.2, 0.5], head: -0.2 });
    torus(b, 0.16, 0.014, C.wood, { x: 0.3, y: 1.0, rx: 0.4, ry: 1.5 });
    tuft(b, s, { x: 0.6, z: 0.2 });
    tuft(b, s + 2, { x: 0.7, z: -0.1 });
    return 1.2;
  },
  trade(b, s, p) {
    figure(b, { x: -0.34, scale: 0.78, cloth: p.a, armR: [1.7, -0.8], turn: 0.6 });
    figure(b, { x: 0.36, scale: 0.78, cloth: shade(p.c, 0.92), armL: [1.7, -0.8], turn: -0.6 });
    box(b, 0.2, 0.16, 0.2, shade(C.wood, 1.0), { x: 0.0, y: 1.0 });
    for (let i = 0; i < 3; i++) cylT(b, 0.05, 0.05, 0.02, C.gold, { x: -0.06 + i * 0.06, y: 1.12, seg: 8 });
    return 1.5;
  },
  teach(b, s, p) {
    figure(b, { x: -0.3, scale: 0.82, lean: 0.08, cloth: p.a, armR: [-1.9, -0.4], armL: [0.4, 0.5], turn: 0.4 });
    box(b, 0.34, 0.5, 0.05, shade(C.paper, 1.02), { x: 0.1, y: 0.9, ry: -0.3, rz: 0.04 });
    for (let i = 0; i < 3; i++) box(b, 0.22, 0.02, 0.008, shade(C.ink, 1.5), { x: 0.1, y: 0.94 + i * 0.1, z: 0.03, ry: -0.3 });
    return 1.4;
  },
  learn(b, s, p) {
    figure(b, { x: 0.02, scale: 0.8, lean: 0.16, cloth: p.a, armR: [1.6, -1.0], armL: [1.5, -0.9], head: 0.34 });
    box(b, 0.26, 0.02, 0.2, shade(C.paper, 1.06), { x: 0.12, y: 1.06, rz: 0.14 });
    box(b, 0.2, 0.008, 0.14, shade(C.ink, 1.7), { x: 0.12, y: 1.08, rz: 0.14 });
    return 1.35;
  },
  // —— 生活 ——
  cook2(b, s, p) { return V.cook(b, s, p); },
  wash2(b, s, p) { return V.wash(b, s, p); },
  repair2(b, s, p) { return V.repair(b, s, p); },
  breathe2(b, s, p) { return V.breathe(b, s, p); },
};

/** 茶壶倾倒：壶是一个整体，整体倾斜才不会散架（旧版把壶身、壶嘴、把手各自旋转，散成一堆） */
Buf.prototype.addPotPoured = function (s, p) {
  const b = this;
  const R = 0.4, tilt = 0.5;
  const cx = -0.34, cy = 0.62;
  const put = (gen) => gen((dx, dy, dz) => {
    const c = Math.cos(tilt), sn = Math.sin(tilt);
    return [cx + dx * c - dy * sn, cy + dx * sn + dy * c, dz];
  });
  put((T) => { const q = T(0, 0, 0); sph(b, 0.24, C.cloth, { x: q[0], y: q[1], z: q[2], sx: 1.2, sy: 0.9, rx: 0, rz: -tilt, seg: 12 }); });
  put((T) => { const q = T(0, 0.2, 0); cylT(b, 0.11, 0.13, 0.06, shade(C.cloth, 1.15), { x: q[0], y: q[1], z: q[2], rz: -tilt, seg: 10 }); });
  put((T) => { const q = T(0, 0.26, 0); sph(b, 0.04, shade(C.cloth, 1.2), { x: q[0], y: q[1], z: q[2] }); });
  put((T) => { const q0 = T(0.16, 0.06, 0), q1 = T(0.42, 0.2, 0); limb(b, q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], 0.045, C.cloth); });
  put((T) => { const q0 = T(-0.2, 0.05, 0), q1 = T(-0.34, 0.14, 0); limb(b, q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], 0.026, C.cloth); });
  put((T) => { const q0 = T(-0.2, 0.05, 0), q1 = T(-0.3, -0.04, 0); limb(b, q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], 0.026, C.cloth); });
  // 水柱：从壶嘴垂直落到杯子（水柱不跟着壶转）
  const spout = [-0.34 + 0.42 * Math.cos(tilt) - 0.2 * Math.sin(tilt), 0.62 + 0.42 * Math.sin(tilt) + 0.2 * Math.cos(tilt), 0];
  limb(b, spout[0] + 0.02, spout[1], 0, spout[0] + 0.02, 0.34, 0, 0.018, shade(C.waterLight, 1.05));
  // 杯子 + 杯里的水
  cylT(b, 0.15, 0.12, 0.22, shade(C.paper, 1.06), { x: spout[0] + 0.04, y: 0.11, seg: 10 });
  disc(b, 0.12, shade(C.water, 1.1), { x: spout[0] + 0.04, y: 0.2 });
  // 几点溅出的水
  for (let i = 0; i < 3; i++) sph(b, 0.018, shade(C.waterLight, 1.1), { x: spout[0] - 0.1 + i * 0.06, y: 0.42 + i * 0.1, z: 0.04, seg: 5 });
  return 1.05;
};

/* ============================ 四、具体名词 → 实体（按 kind 分派） ============================ */
/*
 * 这一层是「物件就是单词」的核心：**斧必须是斧，不能按哈希随机成一只桶**。
 * 规格书服务端已经判出 spec.kind（axe / hammer / bowl / barrel …），这里按 kind 画。
 *
 * 424 个 kind 不可能各写一个函数，所以按「形体族」分组：
 *   同族共享骨架，族内用 seed 变体（牛有角/鹿有角/羊有卷毛），
 *   而族与族之间差异非常大（斧头是柄+刃，桶是有箍的圆柱，碗是浅口）。
 *
 * 拿不到 kind 时退回 shape 级造型（旧行为），仍然是有做工的东西，不是空物件。
 */

/* —— 动物族：36 个 kind 各有一套轮廓与配色 ——
 * 旧版按 seed 在 6 种毛色间变化，36 个动物看起来是同一头牲口换皮。
 * 现在按 kind 定「体型 + 角 + 耳 + 颈 + 尾 + 毛色」，牛有角、鹿有叉角、象有长鼻、
 * 狮有鬃、鲸是纺锤、鸟有翼、蛛有八足。 */

/** 每类动物的外形参数：体型、毛色、角、耳、颈、尾 */
const ANIMAL_LOOK = {
  cattle: { g: 'quad', hide: C.hide, horn: 'horn', ear: 'side', tail: 'tuft', k: 1.0 },
  horse: { g: 'long', hide: C.hideDark, horn: '', ear: 'point', tail: 'hair', k: 1.15 },
  sheep: { g: 'wool', hide: shade(C.paper, 0.96), horn: 'curl', ear: 'side', tail: 'short', k: 0.9 },
  goat: { g: 'quad', hide: shade(C.paperDark, 1.02), horn: 'curl', ear: 'side', tail: 'short', k: 0.85 },
  pig: { g: 'round', hide: shade(C.skin, 0.92), horn: '', ear: 'flop', tail: 'curl', k: 0.8 },
  deer: { g: 'quad', hide: shade(C.hideLight, 1.0), horn: 'antler', ear: 'side', tail: 'short', k: 1.0 },
  dog: { g: 'small', hide: shade(C.rust, 0.9), horn: '', ear: 'flop', tail: 'up', k: 0.85 },
  cat: { g: 'small', hide: shade(C.dust, 0.92), horn: '', ear: 'point', tail: 'up', k: 0.7 },
  wolf: { g: 'small', hide: shade(C.ink, 1.35), horn: '', ear: 'point', tail: 'down', k: 0.95 },
  fox: { g: 'small', hide: shade(C.accent, 0.86), horn: '', ear: 'point', tail: 'bush', k: 0.8 },
  lion: { g: 'quad', hide: shade(C.gold, 1.05), horn: 'mane', ear: 'side', tail: 'tuft', k: 1.1 },
  tiger: { g: 'quad', hide: shade(C.gold, 1.15), horn: 'stripe', ear: 'side', tail: 'hair', k: 1.1 },
  bear: { g: 'round', hide: shade(C.woodDark, 1.25), horn: '', ear: 'round', tail: 'short', k: 1.15 },
  elephant: { g: 'quad', hide: shade(C.stone, 1.0), horn: 'trunk', ear: 'big', tail: 'short', k: 1.3 },
  monkey: { g: 'small', hide: shade(C.hide, 0.95), horn: '', ear: 'round', tail: 'long', k: 0.8 },
  rabbit: { g: 'small', hide: shade(C.dust, 1.08), horn: '', ear: 'long', tail: 'puff', k: 0.62 },
  mouse: { g: 'small', hide: shade(C.stone, 1.06), horn: '', ear: 'round', tail: 'thin', k: 0.4 },
  bird: { g: 'bird', hide: shade(C.dust, 1.0), horn: '', k: 0.85 },
  eagle: { g: 'bird', hide: shade(C.hideDark, 0.9), horn: '', k: 1.0 },
  owl: { g: 'bird', hide: shade(C.dust, 0.92), horn: '', k: 0.9 },
  duck: { g: 'bird', hide: shade(C.paper, 1.02), horn: '', k: 0.75 },
  hen: { g: 'bird', hide: shade(C.paperDark, 1.04), horn: '', k: 0.7 },
  fish: { g: 'fish', hide: shade(C.waterLight, 0.92), horn: '', k: 0.75 },
  snake: { g: 'serpent', hide: shade(C.moss, 1.1), horn: '', k: 0.9 },
  frog: { g: 'crouch', hide: shade(C.leaf, 1.15), horn: '', k: 0.55 },
  turtle: { g: 'shell', hide: shade(C.moss, 0.95), horn: '', k: 0.7 },
  whale: { g: 'fish', hide: shade(C.water, 1.0), horn: '', k: 1.6 },
  shark: { g: 'fish', hide: shade(C.iron, 1.1), horn: '', k: 1.2 },
  insect: { g: 'bug', hide: shade(C.moss, 0.9), horn: '', k: 0.45 },
  bee: { g: 'bug', hide: shade(C.gold, 1.1), horn: '', k: 0.5 },
  ant: { g: 'bug', hide: shade(C.rust, 0.9), horn: '', k: 0.35 },
  butterfly: { g: 'wing', hide: shade(C.accent, 1.15), horn: '', k: 0.6 },
  spider: { g: 'bug', hide: shade(C.ink, 1.4), horn: '', k: 0.55 },
  worm: { g: 'serpent', hide: shade(C.skin, 0.98), horn: '', k: 0.35 },
  shrimp: { g: 'curl', hide: shade(C.accent, 1.05), horn: '', k: 0.45 },
  crab: { g: 'wide', hide: shade(C.rust, 1.12), horn: '', k: 0.55 },
};

function animalBody(b, seed, kind) {
  const L = ANIMAL_LOOK[kind] || ANIMAL_LOOK.cattle;
  const s = seed;
  const K = L.k * (0.94 + (s % 3) * 0.06);
  const hide = L.hide;
  const dark = shade(hide, 0.7);
  const light = shade(hide, 1.2);
  const g = L.g;

  /* —— 蛇形：一条盘着的长身 —— */
  if (g === 'serpent') {
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const a = t * 5.2;
      sph(b, 0.13 * K * (1 - t * 0.45), shade(hide, 0.94 + t * 0.1), {
        x: Math.sin(a) * 0.38 * K, y: 0.11 * K + Math.sin(t * 3) * 0.03, z: -0.3 * K + t * 0.7 * K, seg: 8,
      });
    }
    sph(b, 0.13 * K, hide, { x: Math.sin(5.2) * 0.38 * K, y: 0.16 * K, z: 0.4 * K, sy: 0.9, seg: 8 });
    for (const dz of [-0.05, 0.05]) sph(b, 0.022 * K, C.ink, { x: Math.sin(5.2) * 0.38 * K + 0.1 * K, y: 0.2 * K, z: 0.42 * K + dz, seg: 5 });
    return 0.32 * K;
  }

  /* —— 蜷曲（虾）：一张弯着的背 —— */
  if (g === 'curl') {
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      sph(b, 0.1 * K * (1 - t * 0.4), shade(hide, 0.94 + t * 0.12), {
        x: -0.26 * K + Math.cos(t * 2.6) * 0.3 * K, y: 0.12 * K + Math.sin(t * 2.6) * 0.2 * K, z: 0, seg: 7,
      });
    }
    for (let i = 0; i < 3; i++) limb(b, 0.18 * K, 0.1 * K, 0, 0.34 * K + i * 0.03, 0.2 * K, (i - 1) * 0.06, 0.008, dark);
    return 0.36 * K;
  }

  /* —— 宽体（蟹）：扁圆身 + 两侧螯 —— */
  if (g === 'wide') {
    sph(b, 0.26 * K, hide, { y: 0.14 * K, sx: 1.4, sy: 0.5, sz: 0.9, seg: 10 });
    for (const side of [-1, 1]) {
      limb(b, side * 0.34 * K, 0.16 * K, 0, side * 0.5 * K, 0.24 * K, 0.1 * K, 0.03 * K, shade(hide, 1.1));
      sph(b, 0.09 * K, shade(hide, 1.15), { x: side * 0.52 * K, y: 0.26 * K, z: 0.1 * K, sy: 0.7, seg: 6 });
      for (let i = 0; i < 3; i++) limb(b, side * 0.24 * K, 0.1 * K, (i - 1) * 0.12, side * 0.44 * K, 0.02, (i - 1) * 0.18, 0.014, dark);
    }
    for (const dx of [-0.08, 0.08]) sph(b, 0.03 * K, C.ink, { x: dx * K, y: 0.22 * K, z: 0.16 * K, seg: 4 });
    return 0.3 * K;
  }

  /* —— 蹲姿（蛙）：后腿折叠 —— */
  if (g === 'crouch') {
    sph(b, 0.24 * K, hide, { y: 0.18 * K, sx: 1.15, sy: 0.8, seg: 10 });
    sph(b, 0.16 * K, hide, { x: 0.22 * K, y: 0.26 * K, sy: 0.85, seg: 9 });
    for (const dz of [-0.09, 0.09]) sph(b, 0.05 * K, light, { x: 0.3 * K, y: 0.34 * K, z: dz * K, seg: 6 });
    for (const side of [-1, 1]) {
      limb(b, -0.1 * K, 0.16 * K, side * 0.18 * K, -0.26 * K, 0.06 * K, side * 0.3 * K, 0.05 * K, shade(hide, 0.92));
      limb(b, 0.16 * K, 0.1 * K, side * 0.16 * K, 0.3 * K, 0.02, side * 0.24 * K, 0.035 * K, shade(hide, 0.92));
    }
    return 0.4 * K;
  }

  /* —— 龟：龟背拱 + 头尾四肢 —— */
  if (g === 'shell') {
    sph(b, 0.3 * K, shade(C.moss, 0.9), { y: 0.16 * K, sy: 0.62, sx: 1.15, seg: 12 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.28;
      box(b, 0.1 * K, 0.03 * K, 0.1 * K, shade(C.moss, 1.12), { x: Math.cos(a) * 0.14 * K, y: 0.28 * K, z: Math.sin(a) * 0.1 * K, ry: a });
    }
    sph(b, 0.09 * K, shade(C.leaf, 1.1), { x: 0.36 * K, y: 0.12 * K, sy: 0.85, seg: 7 });
    for (const dz of [-0.12, 0.12]) {
      sph(b, 0.07 * K, shade(C.leaf, 1.0), { x: 0.2 * K, y: 0.05, z: dz * K, sy: 0.6, seg: 6 });
      sph(b, 0.07 * K, shade(C.leaf, 1.0), { x: -0.2 * K, y: 0.05, z: dz * K, sy: 0.6, seg: 6 });
    }
    limb(b, -0.3 * K, 0.1 * K, 0, -0.4 * K, 0.08 * K, 0, 0.04 * K, shade(C.leaf, 0.95));
    return 0.4 * K;
  }

  /* —— 虫：头胸腹三段 + 六足（蛛八足） —— */
  if (g === 'bug') {
    const bodyR = 0.1 * K;
    sph(b, bodyR * 1.5, shade(hide, 1.06), { x: -0.14 * K, y: 0.12 * K, sy: 0.85, seg: 9 });
    sph(b, bodyR * 1.1, shade(hide, 0.96), { y: 0.11 * K, sy: 0.8, seg: 8 });
    sph(b, bodyR, hide, { x: 0.14 * K, y: 0.12 * K, sy: 0.85, seg: 7 });
    for (const dz of [-0.03, 0.03]) sph(b, 0.018 * K, C.ink, { x: 0.2 * K, y: 0.15 * K, z: dz * K, seg: 4 });
    const legs = kind === 'spider' ? 4 : 3;
    for (const side of [-1, 1]) for (let i = 0; i < legs; i++) {
      const t = i / Math.max(1, legs - 1);
      limb(b, (0.06 - t * 0.2) * K, 0.09 * K, side * 0.05 * K, (0.14 - t * 0.42) * K, 0.02, side * 0.26 * K, 0.008, dark);
    }
    if (kind === 'bee') {
      for (let i = 0; i < 3; i++) box(b, 0.04 * K, 0.06 * K, 0.14 * K, shade(C.ink, 1.5), { x: -0.1 * K + i * 0.09 * K, y: 0.12 * K, ry: 0 });
      for (const side of [-1, 1]) panel(b, 0.12 * K, 0.05 * K, shade(C.paper, 1.1), { y: 0.18 * K, z: side * 0.1 * K, rx: -0.6, ry: side * 0.6 });
    }
    if (kind === 'ant') {
      for (const side of [-1, 1]) limb(b, 0.18 * K, 0.14 * K, side * 0.02, 0.3 * K, 0.24 * K, side * 0.1 * K, 0.006, dark);
    }
    return 0.26 * K;
  }

  /* —— 蝶：竖起的双翅是它的全部 —— */
  if (g === 'wing') {
    cylT(b, 0.02 * K, 0.026 * K, 0.2 * K, shade(C.ink, 1.4), { y: 0.1 * K, seg: 5 });
    for (const side of [-1, 1]) {
      panel(b, 0.3 * K, 0.34 * K, hide, { x: 0, y: 0.26 * K, z: side * 0.06 * K, rx: -0.5, ry: side * 0.7 });
      panel(b, 0.22 * K, 0.2 * K, shade(hide, 1.18), { x: 0.1 * K, y: 0.16 * K, z: side * 0.08 * K, rx: -0.4, ry: side * 0.5 });
      sph(b, 0.04 * K, shade(C.gold, 1.2), { z: side * 0.1 * K, y: 0.28 * K, seg: 6 });
    }
    return 0.5 * K;
  }

  /* —— 鱼 / 鲸：纺锤身 + 尾鳍 + 背鳍 —— */
  if (g === 'fish') {
    const len = kind === 'whale' ? 2.4 : kind === 'shark' ? 1.9 : 1.4;
    sph(b, 0.2 * K, hide, { y: 0.2 * K, sx: len, sy: 0.85, sz: 0.8, seg: 12 });
    // 尾鳍
    for (const side of [-1, 1]) cone(b, 0.16 * K, 0.34 * K, shade(hide, 0.9), { x: -len * 0.95 * K, y: 0.2 * K, z: side * 0.1 * K, rz: 1.9, rx: side * 0.5, seg: 4 });
    // 背鳍
    cone(b, 0.14 * K, 0.28 * K, shade(hide, 0.94), { x: -0.1 * K, y: 0.42 * K, seg: 4 });
    // 眼 + 嘴
    sph(b, 0.03 * K, C.ink, { x: len * 0.72 * K, y: 0.24 * K, z: 0.1 * K, seg: 5 });
    sph(b, 0.02 * K, C.ink, { x: len * 0.72 * K, y: 0.24 * K, z: -0.1 * K, seg: 5 });
    if (kind === 'shark') limb(b, 0.55 * K, 0.14 * K, 0, 0.72 * K, 0.16 * K, 0, 0.05 * K, hide);
    return 0.5 * K;
  }

  /* —— 鸟：椭身 + 双翼 + 喙 + 尾羽 —— */
  if (g === 'bird') {
    sph(b, 0.2 * K, hide, { y: 0.3 * K, sx: 1.35, sy: 0.95, seg: 11 });
    sph(b, 0.14 * K, hide, { x: 0.24 * K, y: 0.46 * K, seg: 9 });
    cone(b, 0.055 * K, 0.14 * K, kind === 'duck' ? C.gold : shade(C.gold, 1.1), { x: 0.4 * K, y: 0.44 * K, rz: -Math.PI / 2, seg: 5 });
    for (const dz of [-0.06, 0.06]) sph(b, 0.022 * K, C.ink, { x: 0.31 * K, y: 0.5 * K, z: dz * K, seg: 4 });
    for (const side of [-1, 1]) panel(b, 0.28 * K, 0.2 * K, shade(hide, 0.9), { x: -0.02 * K, y: 0.33 * K, z: side * 0.14 * K, rz: 0.1, ry: side * 0.5 });
    for (let i = 0; i < 3; i++) box(b, 0.18 * K - i * 0.03, 0.02 * K, 0.09 * K, shade(hide, 0.94), { x: -0.34 * K - i * 0.03, y: 0.3 * K, z: 0 });
    for (const dz of [-0.05, 0.05]) limb(b, -0.02 * K, 0.2 * K, dz * K, -0.02 * K, 0.02, dz * K, 0.014 * K, shade(C.gold, 0.9));
    return 0.62 * K;
  }

  /* —— 其余四足 —— */
  const legH = 0.5 * K;
  const bodyY = legH + 0.3 * K;
  const slim = g === 'small' ? 0.78 : 1;
  sph(b, 0.44 * K, hide, { y: bodyY, sx: g === 'wool' ? 1.5 : 1.65, sy: (g === 'round' ? 0.98 : 0.86) * slim, sz: (g === 'round' ? 1.05 : 0.86) * slim, seg: 12 });

  // 羊毛：一团团叠上去
  if (g === 'wool') {
    for (let i = 0; i < 8; i++) sph(b, 0.16 * K, shade(hide, 1.02 + (i % 2) * 0.06), {
      x: -0.55 * K + i * 0.16 * K, y: bodyY + 0.16 * K, z: ((i % 3) - 1) * 0.16 * K, seg: 7,
    });
  }
  // 虎纹
  if (L.horn === 'stripe') {
    for (let i = 0; i < 5; i++) box(b, 0.03 * K, 0.22 * K, 0.62 * K, shade(C.ink, 1.5), { x: -0.4 * K + i * 0.2 * K, y: bodyY + 0.2 * K, rz: 0.1 });
  }

  // 颈与头
  if (g === 'long') {
    limb(b, 0.56 * K, bodyY + 0.12 * K, 0, 0.8 * K, bodyY + 0.5 * K, 0, 0.16 * K, hide, 0.13 * K);
    sph(b, 0.18 * K, hide, { x: 0.9 * K, y: bodyY + 0.62 * K, sx: 1.45, sy: 0.78, seg: 10 });
    sph(b, 0.085 * K, dark, { x: 1.12 * K, y: bodyY + 0.56 * K, seg: 8 });
  } else if (g === 'round') {
    sph(b, 0.23 * K, hide, { x: 0.82 * K, y: bodyY + 0.1 * K, sy: 0.92, seg: 10 });
    sph(b, 0.1 * K, dark, { x: 1.0 * K, y: bodyY + 0.06 * K, sx: 1.2, sy: 0.8, seg: 7 });
  } else {
    limb(b, 0.58 * K, bodyY + 0.08 * K, 0, 0.88 * K, bodyY + 0.3 * K, 0, 0.17 * K, hide, 0.13 * K);
    sph(b, 0.21 * K, hide, { x: 0.96 * K, y: bodyY + 0.36 * K, sy: 0.9, sz: 0.88, seg: 10 });
    sph(b, 0.1 * K, dark, { x: 1.14 * K, y: bodyY + 0.3 * K, sy: 0.8, seg: 8 });
  }
  // 眼
  for (const dz of [-0.1, 0.1]) sph(b, 0.032 * K, C.ink, { x: (g === 'long' ? 0.94 : 1.02) * K, y: bodyY + 0.46 * K, z: dz * K, seg: 5 });

  // 角 / 长鼻 / 鬃
  if (L.horn === 'horn') {
    for (const dz of [-0.13, 0.13]) cone(b, 0.05 * K, 0.19 * K, C.paper, { x: 0.94 * K, y: bodyY + 0.56 * K, z: dz * K, rz: dz > 0 ? -0.4 : 0.4, seg: 5 });
  } else if (L.horn === 'curl') {
    for (const dz of [-0.12, 0.12]) {
      torus(b, 0.09 * K, 0.03 * K, C.paperDark, { x: 0.9 * K, y: bodyY + 0.54 * K, z: dz * K, rx: 0.4, ry: dz > 0 ? 0.5 : -0.5, sz: 0.8 });
    }
  } else if (L.horn === 'antler') {
    for (const dz of [-0.09, 0.09]) {
      limb(b, 0.9 * K, bodyY + 0.5 * K, dz * K, 0.88 * K, bodyY + 0.86 * K, dz * 1.5 * K, 0.028 * K, C.woodDark);
      limb(b, 0.88 * K, bodyY + 0.8 * K, dz * 1.4 * K, 1.02 * K, bodyY + 0.96 * K, dz * 1.8 * K, 0.018 * K, C.woodDark);
      limb(b, 0.89 * K, bodyY + 0.66 * K, dz * 1.25 * K, 1.04 * K, bodyY + 0.74 * K, dz * 1.6 * K, 0.016 * K, C.woodDark);
    }
  } else if (L.horn === 'trunk') {
    limb(b, 1.06 * K, bodyY + 0.34 * K, 0, 1.18 * K, bodyY - 0.26 * K, 0, 0.08 * K, hide, 0.045 * K);
    for (const dz of [-0.2, 0.2]) sph(b, 0.15 * K, shade(hide, 0.92), { x: 0.9 * K, y: bodyY + 0.34 * K, z: dz * K, sy: 1.5, sx: 0.5, seg: 8 });
    for (const dz of [-0.1, 0.1]) cone(b, 0.035 * K, 0.14 * K, C.paper, { x: 1.02 * K, y: bodyY + 0.24 * K, z: dz * K, rz: -0.8, seg: 4 });
  } else if (L.horn === 'mane') {
    for (let i = 0; i < 7; i++) sph(b, 0.14 * K, shade(C.woodDark, 1.15), { x: 0.6 * K + i * 0.06 * K, y: bodyY + 0.5 * K - i * 0.02, z: ((i % 3) - 1) * 0.1 * K, sy: 0.75, seg: 6 });
  }

  // 耳
  const earX = g === 'long' ? 0.92 : 0.92;
  if (L.ear === 'side') {
    for (const dz of [-0.17, 0.17]) box(b, 0.13 * K, 0.07 * K, 0.03 * K, hide, { x: earX * K, y: bodyY + 0.5 * K, z: dz * K, rz: 0.34, ry: dz > 0 ? -0.4 : 0.4 });
  } else if (L.ear === 'point') {
    for (const dz of [-0.1, 0.1]) cone(b, 0.06 * K, 0.15 * K, shade(hide, 0.92), { x: 0.9 * K, y: bodyY + 0.56 * K, z: dz * K, seg: 4 });
  } else if (L.ear === 'flop') {
    for (const dz of [-0.15, 0.15]) panel(b, 0.14 * K, 0.18 * K, shade(hide, 0.94), { x: 0.88 * K, y: bodyY + 0.4 * K, z: dz * K, rx: 0.3, ry: dz > 0 ? -0.6 : 0.6 });
  } else if (L.ear === 'round') {
    for (const dz of [-0.16, 0.16]) sph(b, 0.08 * K, shade(hide, 0.94), { x: 0.86 * K, y: bodyY + 0.5 * K, z: dz * K, sz: 0.5, seg: 7 });
  } else if (L.ear === 'big') {
    for (const dz of [-0.24, 0.24]) panel(b, 0.3 * K, 0.36 * K, shade(hide, 0.9), { x: 0.78 * K, y: bodyY + 0.34 * K, z: dz * K, rx: 0.2, ry: dz > 0 ? -0.8 : 0.8 });
  } else if (L.ear === 'long') {
    for (const dz of [-0.08, 0.08]) {
      cylT(b, 0.03 * K, 0.04 * K, 0.3 * K, hide, { x: 0.88 * K, y: bodyY + 0.66 * K, z: dz * K, rz: -0.18, seg: 5 });
      cylT(b, 0.016 * K, 0.028 * K, 0.22 * K, shade(C.skin, 1.1), { x: 0.9 * K, y: bodyY + 0.92 * K, z: dz * K, rz: -0.18, seg: 4 });
    }
  }

  // 四肢
  const legsX = g === 'small' ? [-0.32, 0.34] : g === 'round' ? [-0.3, 0.32] : [-0.4, 0.4];
  for (const dx of legsX) for (const dz of [-0.24, 0.24]) {
    cylT(b, 0.058 * K, 0.07 * K, legH, dark, { x: dx * K, y: legH / 2, z: dz * K, seg: 5 });
    box(b, 0.1 * K, 0.055 * K, 0.1 * K, C.ink, { x: dx * K, y: 0.028, z: dz * K });
  }
  // 尾
  if (L.tail === 'hair' || L.tail === 'up') {
    limb(b, -0.72 * K, bodyY + 0.12 * K, 0, -0.92 * K, bodyY + (L.tail === 'up' ? 0.42 : 0.02) * K, 0, 0.04 * K, dark);
  } else if (L.tail === 'tuft') {
    limb(b, -0.72 * K, bodyY + 0.12 * K, 0, -0.9 * K, bodyY - 0.1 * K, 0, 0.035 * K, dark);
    sph(b, 0.07 * K, dark, { x: -0.92 * K, y: bodyY - 0.16 * K, sy: 1.4, seg: 6 });
  } else if (L.tail === 'curl') {
    torus(b, 0.07 * K, 0.016 * K, shade(dark, 1.1), { x: -0.74 * K, y: bodyY + 0.2 * K, rx: 0.2, ry: 0.5, sz: 0.8 });
  } else if (L.tail === 'bush') {
    for (let i = 0; i < 4; i++) sph(b, 0.09 * K - i * 0.014, shade(hide, 1.1), { x: -0.76 * K - i * 0.12 * K, y: bodyY + 0.2 * K - i * 0.02, seg: 6 });
  } else if (L.tail === 'long') {
    for (let i = 0; i < 5; i++) sph(b, 0.035 * K, dark, { x: -0.72 * K - i * 0.08 * K, y: bodyY + 0.24 * K + Math.sin(i * 0.8) * 0.1 * K, seg: 5 });
  } else if (L.tail === 'thin') {
    limb(b, -0.7 * K, bodyY + 0.06 * K, 0, -1.0 * K, bodyY - 0.02, 0, 0.014 * K, dark);
  } else if (L.tail === 'puff') {
    sph(b, 0.08 * K, shade(hide, 1.15), { x: -0.74 * K, y: bodyY + 0.16 * K, seg: 7 });
  } else {
    limb(b, -0.7 * K, bodyY + 0.1 * K, 0, -0.84 * K, bodyY - 0.06, 0, 0.026 * K, dark);
  }
  return bodyY + 0.5 * K;
}

/* —— 器物族 —— */
function toolOf(b, seed, kind) {
  const s = seed;
  const steel = shade(C.iron, 1.08);
  const wood = C.wood;
  switch (TOOL_FAMILY[kind] || 'generic') {
    case 'axe': {
      cylT(b, 0.045, 0.055, 1.2, wood, { y: 0.6, rz: 0.06, seg: 5 });
      box(b, 0.3, 0.32, 0.06, steel, { x: 0.18, y: 1.12, rz: 0.06, ry: 0.1 });
      cone(b, 0.16, 0.22, steel, { x: 0.36, y: 1.13, rz: -Math.PI / 2, seg: 4 });
      box(b, 0.1, 0.13, 0.1, shade(wood, 0.9), { y: 0.96 });
      return 1.32;
    }
    case 'hammer': {
      cylT(b, 0.04, 0.05, 0.92, wood, { y: 0.46, seg: 5 });
      box(b, 0.34, 0.15, 0.15, steel, { y: 0.96, rz: 0.06 });
      for (const x of [-0.17, 0.17]) box(b, 0.05, 0.16, 0.16, shade(steel, 1.12), { x, y: 0.96, rz: 0.06 });
      return 1.05;
    }
    case 'blade': {
      // 刀 / 剑：竖插在地上
      box(b, 0.06, 0.22, 0.06, shade(wood, 0.9), { y: 0.62 });
      box(b, 0.34, 0.05, 0.09, C.gold, { y: 0.76 });
      box(b, 0.09, 0.8, 0.03, steel, { y: 1.18 });
      cone(b, 0.05, 0.22, steel, { y: 1.66, seg: 4 });
      for (let i = 0; i < 3; i++) box(b, 0.03, 0.5, 0.01, shade(steel, 1.2), { x: -0.01 + i * 0.02, y: 1.15, z: 0.02 });
      return 1.8;
    }
    case 'shield': {
      for (let i = 0; i < 5; i++) box(b, 0.5 - i * 0.07, 0.12, 0.06, shade(wood, 0.94 + i * 0.04), { y: 0.1 + i * 0.11, ry: 0.02 * i });
      torus(b, 0.16, 0.028, C.iron, { y: 0.34, z: 0.06, rx: 0.2 });
      sph(b, 0.1, C.iron, { y: 0.34, z: 0.08, sz: 0.6 });
      for (let i = 0; i < 4; i++) sph(b, 0.03, shade(C.iron, 1.15), { x: Math.cos(i * 1.6) * 0.2, y: 0.34 + Math.sin(i * 1.6) * 0.2, z: 0.07 });
      return 0.62;
    }
    case 'bow': {
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const a = (t - 0.5) * 2.1;
        box(b, 0.05, 0.16, 0.04, shade(wood, 0.96), { x: Math.sin(a) * 0.3, y: 0.16 + t * 0.9, rz: -Math.cos(a) * 0.3 });
      }
      limb(b, Math.sin(-1.05) * 0.3, 0.16, 0, Math.sin(1.05) * 0.3, 1.06, 0, 0.008, C.paperDark);
      for (let i = 0; i < 3; i++) limb(b, -0.02 + i * 0.06, 1.06 - i * 0.2, 0, 0.2, 1.3 - i * 0.18, 0, 0.006, C.woodDark);
      return 1.2;
    }
    case 'arrow': {
      cylT(b, 0.012, 0.014, 0.9, C.woodLight, { y: 0.45, rx: 0.16, seg: 4 });
      cone(b, 0.045, 0.14, C.steel || steel, { y: 0.94, rx: -Math.PI / 2 + 0.16, seg: 4 });
      for (let i = 0; i < 3; i++) box(b, 0.1, 0.06, 0.005, C.paper, { x: 0.04, y: 0.12 + i * 0.02, rx: 0.16, ry: i * 1.05 });
      box(b, 0.08, 0.16, 0.04, C.iron, { y: 0.06 });
      return 0.95;
    }
    case 'gun': {
      cylT(b, 0.028, 0.032, 0.62, steel, { y: 0.3, seg: 6 });
      box(b, 0.09, 0.2, 0.09, shade(wood, 0.9), { y: 0.14, z: 0.06, rx: 0.1 });
      box(b, 0.06, 0.1, 0.14, C.woodDark, { y: 0.2, z: -0.06 });
      for (const z of [-0.05, 0.05]) box(b, 0.05, 0.06, 0.02, C.ink, { y: 0.34, z });
      return 0.55;
    }
    case 'helmet': {
      cylT(b, 0.16, 0.2, 0.14, steel, { y: 0.12, seg: 10 });
      sph(b, 0.2, shade(steel, 1.04), { y: 0.3, sy: 0.9, seg: 12 });
      box(b, 0.06, 0.16, 0.02, shade(steel, 1.16), { y: 0.3, z: 0.18 });
      for (const x of [-0.16, 0.16]) box(b, 0.03, 0.14, 0.14, shade(steel, 0.94), { x, y: 0.22 });
      return 0.5;
    }
    case 'ring': {
      torus(b, 0.14, 0.024, C.gold, { y: 0.16, rx: Math.PI / 2 });
      sph(b, 0.035, shade(C.gold, 1.25), { y: 0.24, z: 0.1 });
      box(b, 0.1, 0.06, 0.1, shade(C.clothRed, 0.95), { y: 0.03 });
      return 0.2;
    }
    case 'clock': {
      box(b, 1.1, 1.6, 0.34, shade(wood, 0.92), { y: 0.8 });
      box(b, 1.2, 0.16, 0.4, shade(wood, 0.84), { y: 1.62 });
      cylT(b, 0.3, 0.3, 0.06, C.paper, { y: 1.18, z: 0.18, rx: Math.PI / 2, seg: 12 });
      limb(b, 0, 1.18, 0.21, 0, 1.38, 0.21, 0.018, C.ink);
      limb(b, 0, 1.18, 0.21, 0.14, 1.1, 0.21, 0.016, C.ink);
      limb(b, 0, 0.8, 0.19, 0, 0.4, 0.19, 0.008, C.iron);
      sph(b, 0.05, C.gold, { y: 0.38, z: 0.19 });
      for (const x of [-0.4, 0.4]) box(b, 0.14, 0.2, 0.14, shade(wood, 0.86), { x, y: 0.1 });
      return 1.75;
    }
    case 'light': {
      cylT(b, 0.06, 0.09, 0.14, shade(C.iron, 0.95), { y: 0.07, seg: 8 });
      cylT(b, 0.035, 0.035, 0.5, C.paper, { y: 0.4, seg: 6 });
      sph(b, 0.13, shade(C.glow, 1.15), { y: 0.72, sy: 1.25, seg: 10 });
      cone(b, 0.16, 0.1, shade(C.iron, 0.9), { y: 0.86, rx: Math.PI });
      return 0.9;
    }
    case 'lock': {
      box(b, 0.3, 0.24, 0.1, shade(C.iron, 1.0), { y: 0.12 });
      torus(b, 0.13, 0.025, shade(C.iron, 1.1), { y: 0.34, rx: Math.PI / 2 });
      sph(b, 0.03, C.ink, { y: 0.14, z: 0.06 });
      box(b, 0.05, 0.07, 0.03, C.ink, { y: 0.1, z: 0.06 });
      return 0.45;
    }
    case 'key': {
      limb(b, 0, 0.06, 0, 0.34, 0.06, 0, 0.022, C.gold);
      torus(b, 0.07, 0.022, C.gold, { y: 0.06, x: -0.02, rx: Math.PI / 2 });
      box(b, 0.04, 0.1, 0.03, C.gold, { x: 0.36, y: 0.02 });
      box(b, 0.03, 0.07, 0.03, C.gold, { x: 0.28, y: 0.03 });
      return 0.16;
    }
    case 'container_round': {
      // 桶 / 缸：上大下小 + 铁箍
      cylT(b, 0.25, 0.2, 0.52, shade(wood, 0.98), { y: 0.26, seg: 10 });
      for (const y of [0.12, 0.4]) torus(b, 0.23, 0.018, shade(C.iron, 0.98), { y, rx: Math.PI / 2 });
      disc(b, 0.23, shade(wood, 0.86), { y: 0.52 });
      return 0.57;
    }
    case 'container_open': {
      // 篮 / 网袋：开口的浅筐
      cylT(b, 0.24, 0.18, 0.26, shade(C.woodLight, 1.0), { y: 0.13, seg: 10 });
      torus(b, 0.24, 0.02, shade(C.wood, 0.92), { y: 0.26, rx: Math.PI / 2 });
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05;
        limb(b, Math.cos(a) * 0.2, 0.26, Math.sin(a) * 0.2, Math.cos(a) * 0.32, 0.42, Math.sin(a) * 0.32, 0.016, shade(C.wood, 0.9));
      }
      return 0.32;
    }
    case 'bowl': {
      cylT(b, 0.22, 0.12, 0.16, shade(C.paper, 1.04), { y: 0.08, seg: 12 });
      torus(b, 0.22, 0.014, shade(C.paper, 1.12), { y: 0.16, rx: Math.PI / 2 });
      cylT(b, 0.1, 0.09, 0.03, shade(C.stone, 1.1), { y: 0.02, seg: 8 });
      return 0.2;
    }
    case 'cup': {
      cylT(b, 0.09, 0.07, 0.14, shade(C.paper, 1.06), { y: 0.07, seg: 10 });
      torus(b, 0.09, 0.01, shade(C.paper, 1.14), { y: 0.14, rx: Math.PI / 2 });
      torus(b, 0.05, 0.012, shade(C.paper, 1.0), { x: 0.1, y: 0.08, ry: Math.PI / 2 });
      disc(b, 0.075, shade(C.water, 1.1), { y: 0.125 });
      return 0.16;
    }
    case 'plate': {
      cylT(b, 0.24, 0.2, 0.03, shade(C.paper, 1.06), { y: 0.015, seg: 14 });
      cylT(b, 0.18, 0.18, 0.012, shade(C.paper, 0.98), { y: 0.032, seg: 12 });
      return 0.05;
    }
    case 'spoon': {
      limb(b, 0, 0.02, 0, 0.22, 0.02, 0, 0.014, C.iron);
      sph(b, 0.06, shade(C.iron, 1.12), { x: -0.04, y: 0.03, sy: 0.4, sz: 0.8 });
      return 0.1;
    }
    case 'fork': {
      limb(b, 0.26, 0.02, 0, 0.04, 0.02, 0, 0.014, C.iron);
      for (let i = 0; i < 3; i++) limb(b, 0.04, 0.02, 0, -0.03, 0.02, (i - 1) * 0.02, 0.008, shade(C.iron, 1.1));
      return 0.08;
    }
    case 'cook_pot': {
      cylT(b, 0.24, 0.22, 0.22, shade(C.iron, 0.98), { y: 0.11, seg: 12 });
      torus(b, 0.24, 0.016, shade(C.iron, 1.12), { y: 0.22, rx: Math.PI / 2 });
      for (const x of [-0.26, 0.26]) torus(b, 0.07, 0.014, shade(C.iron, 1.05), { x, y: 0.16, ry: Math.PI / 2 });
      for (let i = 0; i < 3; i++) cone(b, 0.08, 0.3, C.paper, { x: -0.06 + i * 0.06, y: 0.4 + i * 0.06, rz: (i - 1) * 0.3 });
      return 0.26;
    }
    case 'kettle': {
      sph(b, 0.22, shade(C.iron, 1.04), { y: 0.24, sx: 1.1, sy: 0.85, seg: 12 });
      cylT(b, 0.09, 0.11, 0.05, shade(C.iron, 1.14), { y: 0.44, seg: 8 });
      sph(b, 0.035, shade(C.ferro || C.iron, 1.2), { y: 0.48 });
      limb(b, 0.16, 0.3, 0, 0.4, 0.42, 0, 0.03, shade(C.iron, 1.08));
      limb(b, -0.14, 0.34, 0, -0.3, 0.5, 0, 0.022, shade(C.iron, 1.0));
      return 0.52;
    }
    case 'furniture_chair': {
      box(b, 0.42, 0.05, 0.42, shade(wood, 0.98), { y: 0.4 });
      for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) box(b, 0.05, 0.4, 0.05, shade(wood, 0.88), { x, y: 0.2, z });
      box(b, 0.42, 0.36, 0.05, shade(wood, 1.0), { y: 0.6, z: -0.18 });
      return 0.8;
    }
    case 'furniture_bed': {
      box(b, 0.9, 0.16, 1.5, shade(wood, 0.92), { y: 0.34 });
      box(b, 0.86, 0.12, 1.4, shade(C.paper, 1.02), { y: 0.48 });
      box(b, 0.8, 0.1, 0.9, shade(C.cloth, 0.96), { y: 0.56, z: 0.2 });
      box(b, 0.5, 0.12, 0.26, shade(C.paper, 1.1), { y: 0.6, z: -0.5 });
      for (const z of [-0.7, 0.7]) for (const x of [-0.42, 0.42]) box(b, 0.09, 0.3, 0.09, shade(wood, 0.86), { x, y: 0.15, z });
      box(b, 0.9, 0.5, 0.06, shade(wood, 0.9), { y: 0.62, z: -0.76 });
      return 0.85;
    }
    case 'furniture_table': {
      box(b, 0.8, 0.06, 0.66, shade(wood, 1.0), { y: 0.72 });
      for (const [x, z] of [[-0.32, -0.26], [0.32, -0.26], [-0.32, 0.26], [0.32, 0.26]]) box(b, 0.06, 0.72, 0.06, shade(wood, 0.88), { x, y: 0.36, z });
      box(b, 0.7, 0.03, 0.56, shade(wood, 0.94), { y: 0.2 });
      return 0.75;
    }
    case 'furniture_shelf': {
      for (const x of [-0.42, 0.42]) box(b, 0.06, 1.3, 0.34, shade(wood, 0.9), { x, y: 0.65 });
      for (let i = 0; i < 4; i++) {
        box(b, 0.9, 0.04, 0.34, shade(wood, 0.98), { y: 0.2 + i * 0.34 });
        for (let k = 0; k < 3; k++) box(b, 0.1, 0.2, 0.2, shade([C.clothRed, C.cloth, C.moss][k % 3], 0.96), { x: -0.28 + k * 0.28, y: 0.32 + i * 0.34, ry: 0.1 });
      }
      return 1.35;
    }
    case 'ladder': {
      for (const dz of [-0.2, 0.2]) limb(b, -0.24, 0, dz, 0.2, 1.7, dz, 0.032, wood);
      for (let i = 0; i < 5; i++) box(b, 0.44, 0.035, 0.4, shade(C.woodLight, 0.95 + i * 0.02), { x: -0.22 + i * 0.1, y: 0.3 + i * 0.33 });
      return 1.72;
    }
    case 'fabric': {
      // 布 / 衣服：铺展示台
      box(b, 0.6, 0.1, 0.42, shade(wood, 0.94), { y: 0.05 });
      for (let i = 0; i < 3; i++) box(b, 0.5 - i * 0.06, 0.03, 0.34 - i * 0.02, shade([C.clothRed, C.cloth, C.paper][i % 3], 1.0), { y: 0.12 + i * 0.04, ry: i * 0.1 });
      sph(b, 0.08, shade(C.cloth, 1.08), { y: 0.28, sx: 1.4, sy: 0.5 });
      return 0.34;
    }
    case 'book': {
      box(b, 0.3, 0.07, 0.24, shade(C.clothRed, 0.95), { y: 0.035, ry: 0.08 });
      box(b, 0.3, 0.07, 0.24, shade(C.cloth, 1.0), { y: 0.105, ry: -0.06 });
      box(b, 0.28, 0.06, 0.22, shade(C.moss, 0.98), { y: 0.17, ry: 0.12 });
      box(b, 0.02, 0.05, 0.2, shade(C.paper, 1.1), { x: 0.15, y: 0.1 });
      return 0.22;
    }
    case 'pen': {
      limb(b, -0.14, 0.05, 0, 0.1, 0.05, 0, 0.016, C.ink);
      cone(b, 0.016, 0.06, shade(C.gold, 1.1), { x: 0.13, y: 0.05, rz: -Math.PI / 2, seg: 4 });
      box(b, 0.16, 0.02, 0.12, shade(C.paper, 1.08), { y: 0.01 });
      return 0.1;
    }
    case 'tool_flat': {
      // 铲 / 耙 / 锄 / 锯
      cylT(b, 0.035, 0.04, 0.9, wood, { y: 0.45, seg: 5 });
      box(b, 0.22, 0.24, 0.03, shade(C.iron, 1.05), { y: 0.12, rz: 0.06 });
      box(b, 0.08, 0.1, 0.08, shade(wood, 0.9), { y: 0.9 });
      return 0.95;
    }
    case 'machine': {
      box(b, 0.6, 0.5, 0.44, shade(C.iron, 0.96), { y: 0.25 });
      for (const x of [-0.3, 0.3]) cylT(b, 0.22, 0.22, 0.06, shade(C.iron, 1.12), { x, y: 0.3, rx: Math.PI / 2, z: 0.24, seg: 12 });
      box(b, 0.4, 0.1, 0.3, shade(C.iron, 0.88), { y: 0.54 });
      for (let i = 0; i < 3; i++) cylT(b, 0.03, 0.03, 0.16, shade(C.iron, 1.08), { x: -0.16 + i * 0.16, y: 0.62, seg: 6 });
      return 0.8;
    }
    case 'music': {
      // 鼓 / 钟 / 拨弦
      if (kind === 'bell' || kind === 'drum') {
        cylT(b, 0.26, 0.2, 0.34, shade(wood, 0.94), { y: 0.17, seg: 12 });
        torus(b, 0.26, 0.024, shade(C.paper, 1.06), { y: 0.34, rx: Math.PI / 2 });
        for (let i = 0; i < 6; i++) limb(b, Math.cos(i * 1.05) * 0.24, 0.34, Math.sin(i * 1.05) * 0.24, Math.cos(i * 1.05) * 0.24, 0.06, Math.sin(i * 1.05) * 0.24, 0.008, C.paperDark);
        return 0.36;
      }
      box(b, 0.3, 0.36, 0.08, shade(C.wood, 1.0), { y: 0.24, rz: 0.1 });
      limb(b, 0, 0.4, 0, 0, 0.86, 0, 0.03, C.woodDark);
      box(b, 0.36, 0.12, 0.1, shade(C.wood, 0.9), { y: 0.88 });
      for (let i = 0; i < 3; i++) limb(b, -0.12 + i * 0.12, 0.84, 0.06, -0.1 + i * 0.12, 0.4, 0.06, 0.004, C.paper);
      return 0.95;
    }
    case 'gear': {
      cylT(b, 0.3, 0.3, 0.08, shade(C.iron, 1.02), { y: 0.2, rx: Math.PI / 2, seg: 14 });
      for (let i = 0; i < 10; i++) box(b, 0.09, 0.09, 0.1, shade(C.iron, 1.1), { y: 0.2 + Math.sin(i / 10 * 6.28) * 0.32, z: Math.cos(i / 10 * 6.28) * 0.32, rz: i / 10 * 6.28 });
      cylT(b, 0.05, 0.05, 0.14, C.ink, { y: 0.2, rx: Math.PI / 2 });
      return 0.62;
    }
    case 'wrap': {
      // 绳 / 线 / 布卷
      for (let i = 0; i < 5; i++) torus(b, 0.16, 0.03, shade(C.paperDark, 0.95 + i * 0.03), { y: 0.03 + i * 0.035, rx: Math.PI / 2, sz: 0.9 });
      limb(b, 0.15, 0.12, 0, 0.36, 0.08, 0.1, 0.02, C.paperDark);
      return 0.2;
    }
    case 'gear_generic':
    default: {
      // 通用器物：木工台上一件金属工具，仍然看得出「这是个东西」
      box(b, 0.46, 0.12, 0.34, shade(wood, 0.96), { y: 0.06 });
      for (const x of [-0.16, 0.16]) cylT(b, 0.028, 0.03, 0.5, shade(C.iron, 1.05), { x, y: 0.35, rz: (x > 0 ? -0.18 : 0.18), seg: 6 });
      box(b, 0.3, 0.06, 0.06, shade(C.iron, 1.12), { y: 0.58 });
      return 0.62;
    }
  }
}

const TOOL_FAMILY = (() => {
  const f = {};
  const put = (fam, list) => list.split(' ').forEach(k => { f[k] = fam; });
  put('axe', 'axe');
  put('hammer', 'hammer');
  put('blade', 'knife sword spear');
  put('shield', 'shield armor');
  put('bow', 'bow');
  put('arrow', 'arrow');
  put('gun', 'gun');
  put('helmet', 'helmet');
  put('ring', 'ring necklace watch');
  put('clock', 'clock');
  put('light', 'candle lamp lantern torch');
  put('lock', 'lock key');
  put('container_round', 'barrel bucket pot');
  put('container_open', 'basket net');
  put('bowl', 'bowl plate dish');
  put('cup', 'cup');
  put('cook_pot', 'pan kettle oven stove fridge');
  put('spoon', 'spoon');
  put('fork', 'fork needle scissors nail screw saw drill spade rake plough chain');
  put('furniture_chair', 'chair bench sofa');
  put('furniture_bed', 'bed');
  put('furniture_table', 'table desk');
  put('furniture_shelf', 'cupboard shelf drawer');
  put('ladder', 'ladder stair');
  put('fabric', 'cloth silk wool leather garment coat hat shoe boot glove scarf sock towel blanket curtain pillow carpet soap');
  put('book', 'book note letter paper map');
  put('pen', 'pen pencil ruler brush comb');
  put('tool_flat', 'spade rake');
  put('machine', 'machine engine computer phone camera wheel pipe wire');
  put('music', 'drum bell piano guitar violin');
  put('gear', 'gear');
  put('wrap', 'rope thread');
  put('container_open', 'bag box wallet');
  put('flag', 'flag');
  put('mirror', 'mirror');
  put('umbrella', 'umbrella');
  return f;
})();

/* 少量专属造型（族里只有一件，值得单独画） */
const TOOL_SPECIAL = {
  flag(b, s) {
    cylT(b, 0.035, 0.045, 1.4, C.wood, { y: 0.7, seg: 5 });
    panel(b, 0.9, 0.55, C.clothRed, { x: 0.46, y: 1.12, z: 0.02, ry: 0.05 });
    for (let i = 0; i < 3; i++) box(b, 0.7, 0.02, 0.01, shade(C.clothRed, 0.86), { x: 0.46, y: 1.0 + i * 0.14, z: 0.03 });
    sph(b, 0.05, C.gold, { y: 1.43 });
    return 1.45;
  },
  mirror(b, s) {
    cylT(b, 0.05, 0.07, 0.9, C.wood, { y: 0.45, seg: 6 });
    torus(b, 0.28, 0.05, shade(C.woodDark, 1.1), { y: 1.1, rx: 0.1 });
    disc(b, 0.25, shade(C.iron, 1.3), { y: 1.1, z: 0.03, rx: 0.1 });
    return 1.4;
  },
  umbrella(b, s) {
    cylT(b, 0.02, 0.025, 0.8, C.woodDark, { y: 0.4, seg: 5 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28;
      panel(b, 0.4, 0.5, shade([C.clothRed, C.paper][i % 2], 1.0), { x: Math.cos(a) * 0.2, y: 0.9, z: Math.sin(a) * 0.2, ry: a, rz: -0.5, rx: 0.4 });
    }
    limb(b, 0, 0.8, 0, 0, 1.1, 0, 0.012, C.woodDark);
    torus(b, 0.07, 0.012, C.woodDark, { y: 0.04, x: 0.06, ry: Math.PI / 2 });
    return 1.1;
  },
};

/* —— 其余 shape 级造型（无 kind 时用） —— */
function entityByShape(b, seed, shape) {
  switch (shape) {
    case 'animal': return animalBody(b, seed, 'cattle');
    case 'plant': return plantOf(b, seed, 'tree');
    case 'food': return foodOf(b, seed, 'fruit');
    case 'building': return buildingOf(b, seed, 'house');
    case 'tool': return toolOf(b, seed, 'generic');
    case 'vehicle': return vehicleOf(b, seed, 'car');
    case 'person': return personOf(b, seed, 'man');
    case 'body': return bodyOf(b, seed, 'heart');
    case 'nature': return natureOf(b, seed, 'mountain');
    case 'place': return placeOf(b, seed, 'place');
    default: return stele(b, seed, { a: C.stone, b: C.stoneDark, c: C.stoneLight });
  }
}

/* —— 植物 —— */
function plantOf(b, seed, kind) {
  const tone = shade(C.leaf, 0.9 + (seed % 5) * 0.05);
  switch (PLANT_FAMILY[kind] || 'tree') {
    case 'tree': return tree(b, seed, { leaf: tone });
    case 'pine': return tree(b, seed, { needle: true, leaf: shade(C.moss, 1.0) });
    case 'bush': {
      for (let i = 0; i < 4; i++) sph(b, 0.3 + (i % 2) * 0.1, shade(tone, 0.92 + i * 0.04), { x: (i - 1.5) * 0.24, y: 0.32 + (i % 2) * 0.14, z: ((i % 2) - 0.5) * 0.24, sy: 0.85, seg: 8 });
      tuft(b, seed, { x: 0.1, z: 0.1 });
      return 0.62;
    }
    case 'flower': {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 6.28, r = 0.1 + rndOf(seed, i) * 0.14;
        const hh = 0.5 + rndOf(seed, 10 + i) * 0.35;
        limb(b, Math.cos(a) * r, 0.02, Math.sin(a) * r, Math.cos(a) * r * 1.3, hh, Math.sin(a) * r * 1.3, 0.012, C.grassDark);
        const col = [C.accent, C.paper, shade(C.gold, 1.15), shade(C.clothRed, 1.2)][i % 4];
        sph(b, 0.07, col, { x: Math.cos(a) * r * 1.3, y: hh, z: Math.sin(a) * r * 1.3, seg: 7 });
        sph(b, 0.03, shade(col, 1.25), { x: Math.cos(a) * r * 1.3, y: hh + 0.03, z: Math.sin(a) * r * 1.3, seg: 5 });
      }
      tuft(b, seed, { x: 0.1, z: 0.1 });
      return 0.9;
    }
    case 'grass': {
      for (let i = 0; i < 9; i++) tuft(b, seed + i * 7, { x: (rndOf(seed, i) - 0.5) * 0.5, z: (rndOf(seed, 9 + i) - 0.5) * 0.5 });
      return 0.4;
    }
    case 'leaf': {
      for (let i = 0; i < 4; i++) panel(b, 0.18, 0.3, shade(tone, 0.96 + i * 0.04), { x: (rndOf(seed, i) - 0.5) * 0.3, y: 0.3, z: (rndOf(seed, 9 + i) - 0.5) * 0.3, rx: -1.0, ry: rndOf(seed, 3) * 3 });
      limb(b, 0, 0.02, 0, 0.1, 0.4, 0.1, 0.012, C.grassDark);
      return 0.45;
    }
    case 'seed': case 'sprout': {
      disc(b, 0.34, shade(C.soil, 0.95), { y: 0.02 });
      sph(b, 0.12, shade(C.sand, 0.94), { y: 0.12, sy: 1.2, seg: 8 });
      limb(b, -0.02, 0.16, 0, -0.04, 0.46, 0.02, 0.02, C.grassLight);
      sph(b, 0.07, shade(C.leaf, 1.08), { x: 0.06, y: 0.48, z: 0.03, sy: 0.5, seg: 7 });
      return 0.55;
    }
    case 'mushroom': {
      cylT(b, 0.06, 0.08, 0.3, C.paperDark, { y: 0.15, seg: 6 });
      cone(b, 0.3, 0.24, shade(C.rust, 1.0), { y: 0.42, seg: 9 });
      for (let i = 0; i < 4; i++) sph(b, 0.04, shade(C.paper, 1.06), { x: (rndOf(seed, i) - 0.5) * 0.34, y: 0.44, z: (rndOf(seed, 9 + i) - 0.5) * 0.34, sy: 0.4, seg: 6 });
      return 0.6;
    }
    default: {
      // 藤 / 烟叶 / 作物：一排立杆 + 叶片
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 0.26;
        cylT(b, 0.02, 0.026, 0.9, C.grassDark, { x, y: 0.45, seg: 4 });
        for (let k = 0; k < 3; k++) panel(b, 0.14, 0.22, shade(tone, 0.94 + k * 0.05), { x: x + 0.08, y: 0.35 + k * 0.22, z: 0.02 * k, rx: -0.7, ry: k * 1.2 });
      }
      return 0.95;
    }
  }
}
const PLANT_FAMILY = {
  tree: 'tree', pine: 'pine', bush: 'bush', flower: 'flower', rose: 'flower', grass: 'grass',
  leaf: 'leaf', seed: 'seed', sprout: 'sprout', mushroom: 'mushroom', vine: 'crop', tobacco: 'crop', crop: 'crop',
};

/* —— 建筑：52 个 kind 各有轮廓 ——
 * 上一版 castle / palace / temple / church / cathedral 全是同一种柱廊盒子。
 * 这一版：城堡有塔楼与垛口、宫殿有对称双翼、教堂有尖塔与玫瑰窗、
 * 大教堂有双塔、民居有坡顶、码头有栈桥、灯塔是细高带灯。 */
function buildingOf(b, seed, kind) {
  const wall = shade([C.stoneLight, C.sand, C.paperDark, C.stone][seed % 4], 0.97);
  const wall2 = shade(wall, 1.06);
  const roof = [shade(C.clothRed, 0.9), shade(C.woodDark, 1.1), shade(C.moss, 1.0)][seed % 3];

  switch (kind) {
    /* —— 军事 / 巨型 —— */
    case 'castle': case 'fortress': {
      box(b, 2.0, 1.1, 1.8, wall, { y: 0.55 });
      for (const [x, z] of [[-1.0, -0.9], [1.0, -0.9], [-1.0, 0.9], [1.0, 0.9]]) {
        cylT(b, 0.36, 0.42, 1.9, wall2, { x, y: 0.95, z, seg: 8 });
        cone(b, 0.48, 0.6, roof, { x, y: 2.15, z, seg: 8 });
        for (let i = 0; i < 5; i++) box(b, 0.14, 0.16, 0.14, wall2, { x: x + Math.cos(i * 1.25) * 0.36, y: 1.86, z: z + Math.sin(i * 1.25) * 0.36 });
      }
      for (let i = 0; i < 6; i++) box(b, 0.16, 0.2, 0.16, wall2, { x: -0.7 + i * 0.28, y: 1.18, z: 0.9 });
      box(b, 0.5, 0.7, 0.08, shade(C.woodDark, 1.0), { y: 0.35, z: 0.92 });
      return 2.7;
    }
    case 'palace': {
      box(b, 1.7, 1.2, 1.3, wall, { y: 0.6 });
      for (const side of [-1, 1]) {
        box(b, 0.7, 1.5, 1.0, wall2, { x: side * 1.15, y: 0.75, z: 0.1 });
        for (const dz of [-0.4, 0.4]) box(b, 0.78, 0.1, 0.5, roof, { x: side * 1.15, y: 1.54, z: 0.1 + dz, rx: dz > 0 ? -0.42 : 0.42 });
      }
      for (const dz of [-0.5, 0.5]) box(b, 1.9, 0.1, 0.6, roof, { y: 1.26, z: dz, rx: dz > 0 ? -0.4 : 0.4 });
      for (let i = 0; i < 4; i++) cylT(b, 0.09, 0.11, 1.0, wall2, { x: -0.6 + i * 0.4, y: 0.5, z: 0.66, seg: 7 });
      box(b, 1.5, 0.14, 0.4, wall2, { y: 1.06, z: 0.7 });
      for (const x of [-0.3, 0.3]) box(b, 0.26, 0.34, 0.04, shade(C.gold, 1.0), { x, y: 0.7, z: 0.66 });
      box(b, 0.32, 0.9, 0.08, shade(C.woodDark, 1.0), { y: 0.45, z: 0.66 });
      return 1.9;
    }
    case 'temple': {
      // 神庙：三角山花 + 斜坡屋顶 + 柱廊
      box(b, 1.5, 0.9, 1.2, wall, { y: 0.45 });
      for (let i = 0; i < 4; i++) cylT(b, 0.1, 0.12, 1.2, wall2, { x: -0.6 + i * 0.4, y: 0.6, z: 0.62, seg: 7 });
      box(b, 1.7, 0.14, 1.4, wall2, { y: 1.22 });
      for (const side of [-1, 1]) box(b, 1.7, 0.08, 0.8, roof, { y: 1.45, z: side * 0.34, rx: side * 0.62 });
      // 山花：正面三角形
      for (let i = 0; i < 5; i++) box(b, 0.1, 0.5 - i * 0.08, 0.1, wall2, { x: -0.3 + i * 0.15, y: 1.3 + i * 0.03, z: 0.72 });
      box(b, 0.3, 0.6, 0.06, shade(C.woodDark, 1.05), { y: 0.3, z: 0.62 });
      return 1.85;
    }
    case 'church': case 'cathedral': {
      // 教堂：主殿 + 尖塔 + 玫瑰窗（大教堂双塔）
      box(b, 1.5, 1.2, 2.0, wall, { y: 0.6 });
      for (const dz of [-0.5, 0.5]) box(b, 1.62, 0.1, 1.1, roof, { y: 1.42, z: dz, rx: dz > 0 ? -0.5 : 0.5 });
      const towers = kind === 'cathedral' ? [-0.62, 0.62] : [0.62];
      for (const x of towers) {
        box(b, 0.5, 2.6, 0.5, wall2, { x, y: 1.3, z: 0.85 });
        cone(b, 0.4, 1.3, roof, { x, y: 3.2, z: 0.85, seg: 8 });
        for (const dz of [-0.14, 0.14]) box(b, 0.1, 0.34, 0.04, shade(C.ink, 1.7), { x, y: 1.9, z: 1.11 + dz });
      }
      // 玫瑰窗 + 门
      disc(b, 0.24, shade(C.water, 1.15), { x: 0, y: 0.95, z: 1.02, rx: 0 });
      for (let i = 0; i < 6; i++) box(b, 0.04, 0.44, 0.02, shade(C.ink, 1.6), { x: 0, y: 0.95, z: 1.04, rz: i * 0.52 });
      box(b, 0.4, 0.7, 0.06, shade(C.woodDark, 1.05), { y: 0.35, z: 1.02 });
      return 3.9;
    }
    /* —— 塔类 —— */
    case 'tower': {
      cylT(b, 0.44, 0.56, 1.5, wall, { y: 0.75, seg: 8 });
      cylT(b, 0.36, 0.44, 1.1, wall2, { y: 2.05, seg: 8 });
      for (let i = 0; i < 3; i++) box(b, 0.16, 0.24, 0.05, shade(C.ink, 1.7), { y: 0.7 + i * 0.9, z: 0.5 - i * 0.06 });
      cone(b, 0.52, 0.9, roof, { y: 3.05, seg: 8 });
      cylT(b, 0.03, 0.04, 0.4, C.gold, { y: 3.6, seg: 4 });
      return 3.9;
    }
    case 'lighthouse': {
      for (let i = 0; i < 4; i++) {
        const r = 0.44 - i * 0.07;
        cylT(b, r - 0.04, r, 0.8, i % 2 ? C.paper : shade(C.clothRed, 1.0), { y: 0.4 + i * 0.8, seg: 8 });
      }
      cylT(b, 0.26, 0.3, 0.16, shade(C.iron, 1.0), { y: 3.3, seg: 8 });
      sph(b, 0.16, shade(C.glow, 1.2), { y: 3.5, seg: 9 });
      cone(b, 0.22, 0.3, shade(C.iron, 0.92), { y: 3.75, seg: 8 });
      for (let i = 0; i < 4; i++) limb(b, Math.cos(i * 1.57) * 0.24, 3.32, Math.sin(i * 1.57) * 0.24, Math.cos(i * 1.57) * 0.34, 3.42, Math.sin(i * 1.57) * 0.34, 0.012, C.iron);
      return 3.95;
    }
    /* —— 墙 / 门 / 桥 —— */
    case 'bridge': {
      for (let i = 0; i < 9; i++) box(b, 0.2, 0.06, 0.78, shade(C.wood, 0.94 + (i % 3) * 0.03), { x: -0.8 + i * 0.2, y: 0.42 + Math.sin(i / 8 * Math.PI) * 0.14 });
      for (let i = 0; i < 4; i++) for (const dz of [-0.36, 0.36]) cylT(b, 0.028, 0.034, 0.32, C.wood, { x: -0.66 + i * 0.44, y: 0.6, z: dz, seg: 4 });
      for (const dz of [-0.36, 0.36]) {
        for (let i = 0; i < 8; i++) limb(b, -0.8 + i * 0.2, 0.52 + Math.sin(i / 8 * Math.PI) * 0.14 + 0.36, dz, -0.8 + (i + 1) * 0.2, 0.52 + Math.sin((i + 1) / 8 * Math.PI) * 0.14 + 0.36, dz, 0.026, C.woodLight);
      }
      for (const x of [-0.8, 0.8]) box(b, 0.22, 0.44, 0.8, shade(C.stone, 1.0), { x, y: 0.22 });
      return 1.0;
    }
    case 'wall': case 'gate': case 'roof': case 'floor': case 'ceiling': {
      if (kind === 'roof') {
        for (const side of [-1, 1]) box(b, 1.3, 0.08, 0.9, roof, { y: 0.42, z: side * 0.3, rx: side * 0.5 });
        box(b, 1.4, 0.1, 0.12, shade(roof, 0.9), { y: 0.62 });
        for (let i = 0; i < 6; i++) box(b, 0.16, 0.06, 0.7, shade(roof, 0.94 + (i % 2) * 0.08), { x: -0.6 + i * 0.24, y: 0.4, z: 0.3, rx: 0.5 });
        return 0.7;
      }
      if (kind === 'floor') {
        for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) box(b, 0.44, 0.05, 0.44, shade(C.woodLight, 0.94 + ((i + k) % 2) * 0.08), { x: (i - 1.5) * 0.46, y: 0.03, z: (k - 1) * 0.46, ry: ((i + k) % 2) * 0.02 });
        return 0.08;
      }
      // 墙 / 门 / 天花板
      for (let i = 0; i < 7; i++) box(b, 0.3, 0.6 + (i % 3) * 0.12, 0.4, shade(C.stone, 0.92 + rndOf(seed, i) * 0.18), { x: -0.9 + i * 0.3, y: 0.3 + (i % 3) * 0.06, z: 0 });
      if (kind === 'gate') {
        for (const x of [-0.8, 0.8]) box(b, 0.22, 1.1, 0.34, shade(C.stone, 1.06), { x, y: 0.55 });
        for (let i = 0; i < 3; i++) box(b, 1.9, 0.12, 0.4, shade(C.stone, 1.1), { y: 1.06 + i * 0.13 });
        for (let i = 0; i < 4; i++) box(b, 0.1, 0.4, 0.1, shade(C.stone, 1.08), { x: -0.66 + i * 0.44, y: 1.3 });
        return 1.5;
      }
      for (let i = 0; i < 3; i++) box(b, 0.2, 0.2, 0.2, shade(C.stone, 1.1), { x: -0.6 + i * 0.6, y: 1.16 });
      return 1.2;
    }
    /* —— 公共 / 纪念 —— */
    case 'museum': case 'library': case 'school': case 'hospital': case 'prison': case 'bank': case 'office': case 'lab': case 'classroom': case 'dormitory': case 'theater': {
      // 纪念性建筑：台基 + 柱廊 + 檐 + 山花
      box(b, 2.3, 0.16, 1.7, shade(C.stone, 0.94), { y: 0.08 });
      box(b, 1.9, 1.2, 1.3, wall, { y: 0.76 });
      for (let i = 0; i < 4; i++) cylT(b, 0.1, 0.12, 1.2, wall2, { x: -0.66 + i * 0.44, y: 0.88, z: 0.72, seg: 7 });
      box(b, 2.2, 0.16, 1.6, wall2, { y: 1.5 });
      for (const side of [-1, 1]) box(b, 2.2, 0.1, 0.9, roof, { y: 1.7, z: side * 0.4, rx: side * 0.45 });
      const mark = { museum: C.gold, library: C.paper, school: C.grassLight, hospital: C.clothRed, prison: C.ink, bank: C.gold, office: C.water, lab: C.waterLight, classroom: C.moss, dormitory: C.cloth, theater: C.clothRed }[kind] || C.gold;
      sph(b, 0.11, shade(mark, 1.1), { y: 1.72, seg: 8 });
      if (kind === 'prison') for (let i = 0; i < 4; i++) limb(b, -0.6 + i * 0.4, 0.2, 0.78, -0.6 + i * 0.4, 1.2, 0.78, 0.014, C.iron);
      if (kind === 'hospital') for (let i = 0; i < 2; i++) box(b, 0.06 + i * 0.16, 0.06, 0.03, C.clothRed, { y: 1.9, ry: i * 1.57 });
      return 1.95;
    }
    /* —— 商业 / 民居 —— */
    case 'shop': case 'market': case 'restaurant': case 'stall': {
      box(b, 1.5, 1.0, 1.2, wall, { y: 0.5 });
      for (let i = 0; i < 5; i++) panel(b, 0.34, 0.9, i % 2 ? C.clothRed : C.paper, { x: -0.62 + i * 0.31, y: 1.24, z: 0.66, rx: -0.5 });
      box(b, 1.66, 0.1, 0.7, roof, { y: 1.06, z: 0.36 });
      box(b, 1.1, 0.4, 0.06, shade(C.paper, 1.04), { y: 0.62, z: 0.62 });
      for (let i = 0; i < 2; i++) box(b, 0.7, 0.03, 0.02, shade(C.ink, 1.5), { y: 0.68 + i * 0.08, z: 0.66 });
      box(b, 0.36, 0.66, 0.06, shade(C.woodDark, 1.1), { y: 0.33, z: 0.62 });
      return 1.75;
    }
    case 'house': case 'warehouse': case 'factory': case 'farm': case 'shed': case 'hotel': case 'chamber': {
      const W = 1.2 + (seed % 3) * 0.14, H = 1.0 + (seed % 4) * 0.12, D = 1.0;
      box(b, W, H, D, wall, { y: H / 2 });
      for (const side of [-1, 1]) box(b, W * 1.16, 0.1, D * 0.76, roof, { y: H + 0.18, z: side * D * 0.25, rx: side * 0.5 });
      box(b, 0.34, 0.62, 0.06, shade(C.woodDark, 1.1), { y: 0.31, z: D / 2 + 0.02 });
      for (const dx of [-0.3 * W, 0.3 * W]) box(b, 0.2, 0.2, 0.05, shade(C.ink, 1.85), { x: dx, y: H * 0.62, z: D / 2 + 0.02 });
      if (kind === 'factory' || kind === 'warehouse') {
        cylT(b, 0.14, 0.18, 0.8, shade(C.stone, 0.92), { x: W * 0.3, y: H + 0.5, z: -D * 0.2, seg: 7 });
        box(b, W * 1.1, 0.08, D * 1.1, shade(C.iron, 1.0), { y: H + 0.06 });
      }
      if (kind === 'hotel') for (let i = 0; i < 3; i++) box(b, 0.14, 0.12, 0.03, shade(C.gold, 1.1), { x: -0.4 + i * 0.38, y: 0.7, z: D / 2 + 0.03 });
      return H + 0.45;
    }
    /* —— 开放场地 —— */
    case 'dock': case 'wharf': case 'pier': case 'harbor': case 'station': case 'airport': {
      for (let i = 0; i < 6; i++) box(b, 1.5, 0.1, 0.5, shade(C.wood, 0.94 + i * 0.02), { z: -1 + i * 0.44, y: 0.05 });
      for (const x of [-0.7, 0.7]) for (let i = 0; i < 3; i++) cylT(b, 0.08, 0.1, 0.7, C.woodDark, { x, z: -0.9 + i * 0.9, y: 0.35, seg: 5 });
      for (const x of [-0.7, 0.7]) box(b, 0.1, 0.1, 2.4, C.wood, { x, y: 0.7 });
      cylT(b, 0.06, 0.08, 1.6, C.woodDark, { x: 1.1, y: 0.8, z: 0.6, seg: 5 });
      box(b, 0.1, 0.4, 0.1, shade(C.iron, 1.0), { x: 1.1, y: 1.55 });
      if (kind === 'station' || kind === 'airport') {
        box(b, 1.8, 0.1, 1.4, shade(C.iron, 0.96), { y: 1.9 });
        for (const [x, z] of [[-0.7, -0.5], [0.7, -0.5], [-0.7, 0.5], [0.7, 0.5]]) cylT(b, 0.06, 0.07, 1.85, shade(C.iron, 1.06), { x, y: 0.95, z, seg: 5 });
      }
      return 1.95;
    }
    case 'courtyard': case 'garden': case 'park': case 'square': case 'stadium': case 'zoo': case 'market_sq': {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.28;
        box(b, 0.6, 0.26, 0.14, shade(C.stone, 0.96 + (i % 3) * 0.04), { x: Math.cos(a) * 1.0, y: 0.13, z: Math.sin(a) * 1.0, ry: a });
      }
      disc(b, 0.7, shade(C.dust, 1.0), { y: 0.03 });
      if (kind === 'stadium') {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * 6.28;
          box(b, 0.5, 0.24, 0.26, shade(C.stone, 1.0), { x: Math.cos(a) * 0.72, y: 0.36, z: Math.sin(a) * 0.72, ry: a });
        }
      } else if (kind === 'zoo') {
        for (let i = 0; i < 5; i++) limb(b, Math.cos(i * 1.25) * 0.9, 0.2, Math.sin(i * 1.25) * 0.9, Math.cos(i * 1.25) * 0.9, 0.9, Math.sin(i * 1.25) * 0.9, 0.016, C.iron);
        tree(b, seed, { leaf: shade(C.leaf, 1.0) });
      } else {
        tree(b, seed, { leaf: shade(C.leaf, 1.02) });
        for (let i = 0; i < 3; i++) box(b, 0.34, 0.1, 0.12, shade(C.wood, 1.0), { x: -0.3 + i * 0.3, y: 0.28, z: 0.4 });
      }
      return 1.6;
    }
    case 'corridor': case 'balcony': case 'basement': case 'stairs': case 'stair': {
      if (kind === 'stairs' || kind === 'stair') {
        for (let i = 0; i < 5; i++) box(b, 0.7, 0.16, 0.3, shade(C.stone, 0.96 + i * 0.02), { y: 0.08 + i * 0.16, z: -0.6 + i * 0.24 });
        return 0.9;
      }
      for (let i = 0; i < 5; i++) box(b, 0.5, 0.1, 0.5, shade(C.stoneLight, 0.94 + (i % 2) * 0.06), { x: (i - 2) * 0.5, y: 0.2, z: 0 });
      for (let i = 0; i < 4; i++) for (const x of [-0.6, 0.6]) cylT(b, 0.035, 0.04, 0.5, shade(C.stone, 1.0), { x, y: 0.45, z: -1.6 + i * 0.9, seg: 4 });
      return 0.7;
    }
    default: {
      // 未知建筑：仍给一栋像样的房子，而不是坍成一堆
      const W = 1.2, H = 1.05, D = 1.0;
      box(b, W, H, D, wall, { y: H / 2 });
      for (const side of [-1, 1]) box(b, W * 1.16, 0.1, D * 0.76, roof, { y: H + 0.18, z: side * D * 0.25, rx: side * 0.5 });
      box(b, 0.34, 0.62, 0.06, shade(C.woodDark, 1.1), { y: 0.31, z: D / 2 + 0.02 });
      return H + 0.4;
    }
  }
}

/* —— 食物：41 个 kind 各有轮廓 ——
 * 上一版 cake / cheese / meat 都是「一条面包放在摊板上」，一眼分不出。
 * 这一版：面包是长椭圆带割口、蛋糕是多层带奶油、奶酪是三角楔带孔、
 * 肉是一块带骨头的肉排、蛋是椭圆双色。 */
function foodOf(b, seed, kind) {
  const boardY = 0.5;
  box(b, 0.82, 0.1, 0.58, shade(C.wood, 0.95), { y: boardY });
  for (const x of [-0.34, 0.34]) cylT(b, 0.05, 0.06, boardY, shade(C.wood, 0.85), { x, y: boardY / 2, seg: 5 });
  const top = boardY + 0.05;

  switch (kind) {
    case 'apple': case 'peach': case 'pear': case 'orange': case 'lemon': case 'berry': case 'fruit': {
      const cols = {
        apple: shade(C.accent, 0.86), peach: shade(C.accent, 1.15), pear: shade(C.leafLight, 1.05),
        orange: shade(C.accent, 1.2), lemon: shade(C.gold, 1.24), berry: shade(C.clothRed, 0.9), fruit: C.accent,
      };
      const col = cols[kind] || C.accent;
      const n = kind === 'berry' ? 6 : kind === 'fruit' ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const r = kind === 'berry' ? 0.05 : kind === 'lemon' ? 0.085 : 0.1;
        const px = n === 1 ? 0 : -0.18 + (i % 3) * 0.18, pz = n <= 3 ? (i - 1) * 0.12 : (i % 2 ? 0.1 : -0.1);
        sph(b, r, shade(col, 0.94 + (i % 3) * 0.05), { x: px, y: top + r, z: pz, sy: kind === 'pear' ? 1.25 : 0.98, seg: 9 });
        if (kind === 'apple' || kind === 'pear') {
          limb(b, px, top + r * 1.9, pz, px + 0.01, top + r * 2.4, pz, 0.008, C.woodDark);
          box(b, 0.04, 0.006, 0.02, shade(C.leaf, 1.1), { x: px + 0.03, y: top + r * 2.3, z: pz, rz: 0.4 });
        }
        if (kind === 'orange' || kind === 'lemon') {
          for (let k = 0; k < 4; k++) sph(b, 0.012, shade(col, 0.8), { x: px + (rndOf(seed, i * 4 + k) - 0.5) * r, y: top + r * 2.05, z: pz + (rndOf(seed, 30 + i * 4 + k) - 0.5) * r, seg: 4 });
        }
      }
      if (kind === 'peach') { for (const px of [-0.18, 0.18]) limb(b, px, top + 0.16, 0.05, px, top + 0.2, 0.05, 0.005, shade(C.leaf, 1.0)); }
      if (kind === 'berry') for (let i = 0; i < 6; i++) sph(b, 0.045, shade(C.moss, 1.0), { x: (rndOf(seed, i) - 0.5) * 0.3, y: top + 0.24, z: (rndOf(seed, 9 + i) - 0.5) * 0.2, seg: 6 });
      return top + 0.3;
    }
    case 'grape': case 'banana': {
      if (kind === 'banana') {
        for (let i = 0; i < 3; i++) {
          for (let k = 0; k < 5; k++) sph(b, 0.045, shade(C.gold, 1.16 + k * 0.01), { x: -0.2 + i * 0.2 + Math.cos(k * 0.3) * 0.02, y: top + 0.08 + Math.sin(k * 0.18) * 0.06, z: k * 0.02, sy: 0.7, seg: 6 });
        }
        return top + 0.2;
      }
      // 一串葡萄：倒三角堆
      for (let r = 0; r < 3; r++) for (let c = 0; c <= r; c++) {
        sph(b, 0.055, shade(C.water, 0.7 + r * 0.08), { x: (c - r / 2) * 0.1, y: top + 0.1 + (2 - r) * 0.09, z: 0.02, seg: 7 });
      }
      limb(b, 0, top + 0.32, 0, 0, top + 0.42, 0, 0.012, C.woodDark);
      return top + 0.34;
    }
    case 'vegetable': case 'cabbage': case 'carrot': case 'onion': case 'potato': case 'tomato': case 'corn': {
      if (kind === 'carrot' || kind === 'onion') {
        for (let i = 0; i < 3; i++) {
          const px = -0.16 + i * 0.16;
          cone(b, 0.06, kind === 'carrot' ? 0.4 : 0.14, kind === 'carrot' ? shade(C.accent, 1.1) : shade(C.paperDark, 1.06), { x: px, y: top + (kind === 'carrot' ? 0.2 : 0.07), rx: kind === 'carrot' ? 1.45 : 0, seg: 7 });
          for (let k = 0; k < 3; k++) limb(b, px, top + (kind === 'carrot' ? 0.3 : 0.14), 0, px + Math.cos(k * 2.1) * 0.06, top + 0.4, Math.sin(k * 2.1) * 0.06, 0.01, C.grassLight);
        }
        return top + 0.3;
      }
      // 圆叶菜 / 土豆 / 番茄 / 玉米
      for (let i = 0; i < (kind === 'cabbage' ? 4 : 3); i++) {
        const col = kind === 'tomato' ? shade(C.accent, 0.9) : kind === 'potato' ? shade(C.sand, 0.9) : shade(C.leafLight, 1.0);
        sph(b, kind === 'cabbage' ? 0.15 : 0.1, shade(col, 0.94 + i * 0.05), { x: (i - 1) * 0.16, y: top + 0.1 + (i % 2) * 0.04, z: 0.02, sy: kind === 'cabbage' ? 0.85 : 1.05, seg: 9 });
      }
      if (kind === 'tomato') for (let i = 0; i < 3; i++) box(b, 0.06, 0.01, 0.02, shade(C.leaf, 1.15), { x: -0.16 + i * 0.16, y: top + 0.2, z: 0.02, ry: i });
      if (kind === 'corn') for (let i = 0; i < 2; i++) { cylT(b, 0.06, 0.05, 0.26, shade(C.gold, 1.1), { x: -0.1 + i * 0.2, y: top + 0.13, seg: 7 }); for (let k = 0; k < 4; k++) sph(b, 0.012, shade(C.gold, 1.25), { x: -0.1 + i * 0.2, y: top + 0.06 + k * 0.06, z: 0.05, seg: 4 }); }
      return top + 0.28;
    }
    case 'bread': case 'wheat': case 'rice': case 'flour': case 'salt': case 'sugar': {
      if (kind === 'bread') {
        // 面包：长椭圆 + 三道割口
        sph(b, 0.19, shade(C.sand, 1.0), { y: top + 0.14, sx: 1.6, sy: 0.62, seg: 11 });
        for (let i = 0; i < 3; i++) box(b, 0.16, 0.014, 0.03, shade(C.sand, 0.78), { x: -0.14 + i * 0.14, y: top + 0.24, rz: 0.34 });
        return top + 0.32;
      }
      if (kind === 'wheat') {
        for (let i = 0; i < 3; i++) {
          limb(b, -0.16 + i * 0.16, top, -0.16 + i * 0.16, 0.05, top + 0.42, 0.05, 0.012, C.grassDark);
          for (let k = 0; k < 5; k++) sph(b, 0.022, shade(C.gold, 1.15), { x: -0.16 + i * 0.16, y: top + 0.24 + k * 0.04, z: 0.03, sy: 1.6, seg: 5 });
        }
        return top + 0.46;
      }
      if (kind === 'rice') {
        // 米：一袋 + 撒出来的米粒
        cylT(b, 0.18, 0.2, 0.22, shade(C.paper, 1.04), { y: top + 0.11, seg: 10 });
        sph(b, 0.15, shade(C.paper, 1.1), { y: top + 0.24, sy: 0.5, seg: 9 });
        for (let i = 0; i < 12; i++) sph(b, 0.014, shade(C.paper, 1.14), { x: (rndOf(seed, i) - 0.5) * 0.6, y: top + 0.02, z: (rndOf(seed, 20 + i) - 0.5) * 0.4, sy: 0.7, seg: 4 });
        return top + 0.3;
      }
      // 粉 / 盐 / 糖：开口麻袋 + 一撮堆 + 小勺
      const gran = kind === 'salt' ? shade(C.paper, 1.16) : kind === 'sugar' ? shade(C.paper, 1.1) : shade(C.sand, 1.06);
      cylT(b, 0.2, 0.23, 0.26, shade(C.paperDark, 1.0), { y: top + 0.13, seg: 10 });
      cone(b, 0.2, 0.16, gran, { y: top + 0.32, seg: 9 });
      for (let i = 0; i < 8; i++) sph(b, 0.012, shade(gran, 1.05), { x: (rndOf(seed, i) - 0.5) * 0.34, y: top + 0.28 + rndOf(seed, 9 + i) * 0.06, z: (rndOf(seed, 18 + i) - 0.5) * 0.24, seg: 4 });
      box(b, 0.1, 0.02, 0.07, shade(C.paperDark, 1.1), { x: 0.26, y: top + 0.02, ry: 0.4 });
      return top + 0.35;
    }
    case 'cake': case 'biscuit': {
      if (kind === 'biscuit') {
        for (let i = 0; i < 4; i++) cylT(b, 0.09, 0.09, 0.03, shade(C.sand, 1.02), { x: -0.15 + (i % 2) * 0.3, y: top + 0.03 + Math.floor(i / 2) * 0.03, z: (Math.floor(i / 2) - 0.5) * 0.2, seg: 9 });
        for (let i = 0; i < 6; i++) sph(b, 0.012, shade(C.ink, 1.5), { x: (rndOf(seed, i) - 0.5) * 0.4, y: top + 0.06, z: (rndOf(seed, 9 + i) - 0.5) * 0.2, seg: 4 });
        return top + 0.1;
      }
      // 蛋糕：三层胚 + 奶油 + 顶上的果子
      for (let i = 0; i < 3; i++) {
        cylT(b, 0.22 - i * 0.02, 0.23 - i * 0.02, 0.1, shade(C.sand, 0.98 + i * 0.04), { y: top + 0.05 + i * 0.14, seg: 12 });
        cylT(b, 0.225 - i * 0.02, 0.225 - i * 0.02, 0.03, shade(C.paper, 1.1), { y: top + 0.11 + i * 0.14, seg: 12 });
      }
      for (let i = 0; i < 5; i++) sph(b, 0.035, shade(C.accent, 1.1), { x: Math.cos(i * 1.25) * 0.14, y: top + 0.44, z: Math.sin(i * 1.25) * 0.14, seg: 6 });
      cylT(b, 0.008, 0.008, 0.08, shade(C.paperDark, 1.1), { x: 0.08, y: top + 0.5, seg: 4 });
      return top + 0.48;
    }
    case 'cheese': case 'butter': {
      if (kind === 'butter') {
        box(b, 0.22, 0.1, 0.14, shade(C.gold, 1.08), { y: top + 0.05, ry: 0.06 });
        box(b, 0.22, 0.02, 0.14, shade(C.gold, 1.2), { y: top + 0.11, ry: 0.06 });
        return top + 0.14;
      }
      // 奶酪：一块三角楔 + 孔洞
      for (let i = 0; i < 3; i++) box(b, 0.3 - i * 0.08, 0.07, 0.26 - i * 0.04, shade(C.gold, 1.06 - i * 0.02), { y: top + 0.035 + i * 0.07, x: 0.02 * i, ry: i * 0.1 });
      for (let i = 0; i < 7; i++) sph(b, 0.018 + rndOf(seed, i) * 0.012, shade(C.gold, 0.84), { x: (rndOf(seed, 9 + i) - 0.5) * 0.26, y: top + 0.06 + rndOf(seed, 20 + i) * 0.12, z: (rndOf(seed, 30 + i) - 0.5) * 0.2, seg: 4 });
      return top + 0.26;
    }
    case 'egg': {
      for (let i = 0; i < 3; i++) {
        sph(b, 0.085, shade(C.paper, 1.06), { x: -0.16 + i * 0.16, y: top + 0.1, z: (i % 2 ? 0.06 : -0.06), sy: 1.28, seg: 9 });
      }
      // 一个破开的：蛋黄 + 蛋白
      cylT(b, 0.1, 0.09, 0.03, shade(C.paper, 1.1), { x: 0.24, y: top + 0.02, seg: 9 });
      sph(b, 0.045, shade(C.gold, 1.16), { x: 0.24, y: top + 0.04, sy: 0.6, seg: 7 });
      return top + 0.24;
    }
    case 'meat': case 'fishmeat': {
      // 肉排：一块带骨 + 一条脂纹
      sph(b, 0.15, shade(C.clothRed, 1.0), { y: top + 0.09, sx: 1.5, sy: 0.6, sz: 1.1, seg: 11 });
      for (let i = 0; i < 3; i++) box(b, 0.26, 0.012, 0.03, shade(C.paper, 1.0), { x: (i - 1) * 0.05, y: top + 0.16, ry: i * 0.2 });
      if (kind === 'meat') {
        cylT(b, 0.022, 0.024, 0.3, shade(C.paper, 1.06), { x: 0.24, y: top + 0.1, rz: Math.PI / 2, seg: 6 });
        sph(b, 0.032, shade(C.paper, 1.1), { x: 0.4, y: top + 0.1, seg: 6 });
      } else {
        for (let i = 0; i < 3; i++) sph(b, 0.05, shade(C.iron, 1.1), { x: -0.2 + i * 0.2, y: top + 0.14, z: 0.06, sy: 0.5, seg: 5 });
      }
      return top + 0.22;
    }
    case 'soup': case 'meal': case 'dish': {
      cylinderBowl(b, top, 0.22, kind === 'soup' ? shade(C.rust, 1.16) : shade(C.sand, 1.04));
      if (kind !== 'soup') {
        for (let i = 0; i < 3; i++) sph(b, 0.055, shade([C.leafLight, C.accent, C.sand][i % 3], 1.04), { x: -0.1 + i * 0.1, y: top + 0.14, z: (i % 2 ? 0.05 : -0.05), sy: 0.7, seg: 6 });
      }
      for (let i = 0; i < 3; i++) cone(b, 0.05, 0.16 + i * 0.04, shade(C.paper, 1.12), { x: -0.05 + i * 0.05, y: top + 0.3 + i * 0.05, rz: (i - 1) * 0.3, seg: 5 });
      return top + 0.5;
    }
    case 'milk': case 'water': case 'tea': case 'coffee': case 'juice': case 'beer': case 'wine': case 'liquor': case 'honey': {
      const isMilk = kind === 'milk';
      const liquid = isMilk ? shade(C.paper, 1.1) : kind === 'water' ? shade(C.water, 1.1) : kind === 'tea' ? shade(C.rust, 1.3) :
        kind === 'coffee' ? shade(C.woodDark, 0.9) : kind === 'juice' ? shade(C.accent, 1.15) : kind === 'beer' ? shade(C.gold, 1.1) :
        kind === 'wine' ? shade(C.clothRed, 0.75) : kind === 'honey' ? shade(C.gold, 1.24) : shade(C.sand, 0.86);
      const tall = kind === 'wine' || kind === 'liquor' || kind === 'beer';
      if (tall) {
        // 酒瓶：长颈 + 塞 + 标签
        cylT(b, 0.1, 0.1, 0.34, shade(C.moss, 0.9), { y: top + 0.17, seg: 10 });
        cylT(b, 0.035, 0.09, 0.16, shade(C.moss, 0.86), { y: top + 0.42, seg: 8 });
        cylT(b, 0.03, 0.03, 0.04, C.wood, { y: top + 0.52, seg: 6 });
        box(b, 0.16, 0.1, 0.005, shade(C.paper, 1.06), { y: top + 0.18, z: 0.1 });
        return top + 0.56;
      }
      // 杯 / 罐
      cylT(b, 0.1, 0.08, 0.22, shade(C.paper, 1.06), { y: top + 0.11, seg: 10 });
      disc(b, 0.09, liquid, { y: top + 0.2 });
      torus(b, 0.06, 0.012, shade(C.paper, 1.0), { x: 0.12, y: top + 0.12, ry: Math.PI / 2 });
      if (kind === 'honey') box(b, 0.16, 0.05, 0.16, shade(C.gold, 1.2), { y: top + 0.02 });
      return top + 0.26;
    }
    default: {
      cylinderBowl(b, top, 0.2, shade(C.sand, 1.0));
      return top + 0.3;
    }
  }
}

function cylinderBowl(b, top, r, inner) {
  cylT(b, r, r * 0.6, 0.14, shade(C.paper, 1.04), { y: top + 0.07, seg: 12 });
  disc(b, r * 0.86, inner, { y: top + 0.13 });
  torus(b, r, 0.012, shade(C.paper, 1.12), { y: top + 0.14, rx: Math.PI / 2 });
}

/* —— 载具：18 个 kind 各有轮廓 ——
 * 上一版车与船是两套骨架轮流套用，自行车和卡车看起来是一家。 */
function vehicleOf(b, seed, kind) {
  switch (kind) {
    case 'ship': case 'vessel': case 'submarine': {
      // 大船：长船体 + 双桅 + 两片帆 + 船首楼
      box(b, 1.0, 0.34, 2.6, shade(C.wood, 0.9), { y: 0.26 });
      box(b, 1.2, 0.14, 2.8, shade(C.woodLight, 1.0), { y: 0.46 });
      cone(b, 0.5, 0.7, shade(C.wood, 0.94), { z: 1.4, y: 0.36, rx: -Math.PI / 2, seg: 4 });
      box(b, 0.66, 0.3, 0.6, shade(C.woodLight, 0.94), { y: 0.6, z: -0.9 });
      for (const dz of [-0.3, 0.6]) cylT(b, 0.04, 0.055, 2.2, C.woodDark, { y: 1.5, z: dz, seg: 5 });
      for (const dz of [-0.3, 0.6]) panel(b, 1.0, 1.5, shade(C.paper, 0.98), { x: 0.06, y: 1.7, z: dz, rz: 0.04 });
      for (let i = 0; i < 4; i++) torus(b, 0.06, 0.014, shade(C.paperDark, 0.95), { x: 0.5, y: 0.6 + i * 0.12, z: 0.4, ry: Math.PI / 2 });
      if (kind === 'submarine') {
        cylT(b, 0.34, 0.34, 1.9, shade(C.iron, 0.96), { y: 0.42, rx: Math.PI / 2, seg: 10 });
        box(b, 0.2, 0.34, 0.4, shade(C.iron, 1.06), { y: 0.82, z: 0 });
        cylT(b, 0.05, 0.05, 0.4, shade(C.iron, 1.1), { y: 0.9, z: -0.4, seg: 5 });
      }
      return 3.1;
    }
    case 'boat': case 'canoe': {
      // 小船：小艇 / 独木舟
      const long = kind === 'canoe' ? 2.2 : 1.7;
      box(b, kind === 'canoe' ? 0.5 : 0.72, 0.2, long, shade(C.wood, 0.92), { y: 0.16 });
      box(b, kind === 'canoe' ? 0.6 : 0.9, 0.1, long * 1.05, shade(C.woodLight, 1.0), { y: 0.3 });
      for (const dz of [-1, 1]) cone(b, kind === 'canoe' ? 0.25 : 0.34, 0.3, shade(C.wood, 0.88), { z: dz * long * 0.5, y: 0.22, rx: dz > 0 ? -Math.PI / 2 : Math.PI / 2, seg: 4 });
      for (let i = 0; i < 2; i++) box(b, kind === 'canoe' ? 0.44 : 0.66, 0.04, 0.1, shade(C.wood, 0.86), { z: -0.3 + i * 0.6, y: 0.34 });
      if (kind === 'canoe') { limb(b, -0.4, 0.3, 0.2, 0.42, 0.5, 0.9, 0.016, C.woodDark); }
      else { cylT(b, 0.035, 0.05, 1.6, C.woodDark, { y: 1.0, seg: 5 }); panel(b, 0.8, 1.0, shade(C.paper, 0.98), { x: 0.04, y: 1.15, rz: 0.03 }); }
      return kind === 'canoe' ? 0.55 : 1.9;
    }
    case 'plane': {
      // 飞机：机身 + 后掠翼 + 垂尾 + 双引擎
      cylT(b, 0.16, 0.1, 2.2, shade(C.paper, 1.0), { y: 0.5, rx: Math.PI / 2, seg: 10 });
      cone(b, 0.16, 0.4, shade(C.paper, 1.02), { z: 1.2, y: 0.5, rx: -Math.PI / 2, seg: 8 });
      for (const side of [-1, 1]) panel(b, 1.3, 0.06, shade(C.paper, 0.96), { x: side * 0.7, y: 0.46, z: 0.1, rz: side * 0.06, ry: side * 0.18 });
      panel(b, 0.8, 0.06, shade(C.paper, 0.94), { y: 0.66, z: -1.0, rz: 0 });
      panel(b, 0.06, 0.5, shade(C.paper, 0.98), { y: 0.78, z: -1.0 });
      for (const side of [-1, 1]) cylT(b, 0.1, 0.11, 0.3, shade(C.iron, 1.05), { x: side * 0.42, y: 0.38, z: 0.1, rx: Math.PI / 2, seg: 8 });
      for (const side of [-1, 1]) box(b, 0.14, 0.05, 0.4, shade(C.iron, 0.9), { x: side * 0.62, y: 0.4, z: 0.05 });
      for (const side of [-1, 1]) cylT(b, 0.06, 0.06, 0.06, C.ink, { x: side * 0.2, y: 0.34, z: -0.4, seg: 6 });
      return 1.1;
    }
    case 'train': case 'locomotive': {
      // 火车头：锅炉 + 烟囱 + 驾驶室 + 车轮
      cylT(b, 0.26, 0.26, 1.5, shade(C.clothRed, 0.9), { y: 0.62, rx: Math.PI / 2, seg: 10 });
      cone(b, 0.26, 0.3, shade(C.clothRed, 0.86), { z: 0.9, y: 0.62, rx: -Math.PI / 2, seg: 8 });
      cylT(b, 0.1, 0.12, 0.42, shade(C.iron, 0.9), { y: 1.0, z: 0.6, seg: 8 });
      cylT(b, 0.07, 0.09, 0.2, shade(C.iron, 1.0), { y: 1.22, z: 0.6, seg: 6 });
      box(b, 0.5, 0.66, 0.5, shade(C.clothRed, 0.94), { y: 0.9, z: -0.7 });
      box(b, 0.54, 0.1, 0.54, shade(C.iron, 0.96), { y: 1.28, z: -0.7 });
      for (let i = 0; i < 3; i++) box(b, 0.3, 0.16, 0.03, shade(C.ink, 1.7), { y: 0.94, z: -0.44, x: 0 });
      for (const dz of [-0.6, 0.1, 0.7]) for (const x of [-0.3, 0.3]) torus(b, 0.2, 0.045, shade(C.iron, 1.1), { x, y: 0.24, z: dz, rx: Math.PI / 2 });
      for (const z of [-0.9, 0.9]) box(b, 0.8, 0.08, 0.1, shade(C.woodDark, 1.1), { y: 0.08, z });
      return 1.35;
    }
    case 'bicycle': case 'motorcycle': {
      for (const z of [-0.44, 0.44]) {
        torus(b, 0.3, 0.04, shade(C.ink, 1.35), { y: 0.3, z, rx: Math.PI / 2 });
        for (let i = 0; i < 5; i++) limb(b, 0, 0.3, z, Math.cos(i * 1.25) * 0.3, 0.3 + Math.sin(i * 1.25) * 0.3, z, 0.006, shade(C.iron, 1.2));
      }
      limb(b, 0, 0.3, -0.44, 0, 0.62, 0.08, 0.022, kind === 'motorcycle' ? shade(C.iron, 1.05) : shade(C.clothRed, 1.0));
      limb(b, 0, 0.62, 0.08, 0, 0.3, 0.44, 0.022, kind === 'motorcycle' ? shade(C.iron, 1.05) : shade(C.clothRed, 1.0));
      limb(b, 0, 0.3, 0.08, 0, 0.62, 0.08, 0.018, shade(C.clothRed, 1.0));
      box(b, 0.16, 0.05, 0.26, shade(C.ink, 1.3), { y: 0.66, z: -0.16 });
      box(b, 0.06, 0.2, 0.06, C.woodDark, { y: 0.66, z: 0.44 });
      if (kind === 'motorcycle') {
        box(b, 0.26, 0.24, 0.4, shade(C.iron, 1.0), { y: 0.46, z: 0.1 });
        cylT(b, 0.06, 0.07, 0.3, shade(C.iron, 0.9), { x: 0.12, y: 0.4, z: -0.1, rx: Math.PI / 2, seg: 6 });
      }
      return 0.75;
    }
    case 'cart': case 'wagon': case 'carriage': case 'coach': {
      const two = kind === 'cart';
      box(b, 0.86, 0.36, 1.2, shade(C.wood, 0.95), { y: 0.52 });
      box(b, 0.92, 0.08, 1.26, shade(C.wood, 1.04), { y: 0.74 });
      for (const side of [-1, 1]) box(b, 0.06, 0.24, 1.2, shade(C.wood, 0.9), { x: side * 0.44, y: 0.62 });
      if (kind === 'carriage' || kind === 'coach' || kind === 'wagon') {
        box(b, 0.8, 0.4, 0.6, shade(C.clothRed, 0.96), { y: 0.86, z: -0.3 });
        for (const side of [-1, 1]) panel(b, 0.5, 0.3, shade(C.paper, 1.06), { x: side * 0.4, y: 0.9, z: -0.3, ry: side * Math.PI / 2 });
      }
      const zs = two ? [-0.5] : [-0.5, 0.5];
      for (const z of zs) for (const x of [-0.44, 0.44]) torus(b, 0.26, 0.05, shade(C.woodDark, 1.05), { x, y: 0.26, z, rx: Math.PI / 2 });
      for (const z of zs) limb(b, -0.44, 0.26, z, 0.44, 0.26, z, 0.03, shade(C.woodDark, 1.1));
      limb(b, 0, 0.6, 0.6, 0, 0.5, 1.1, 0.026, C.wood);
      limb(b, 0, 0.5, 1.1, 0, 0.4, 1.2, 0.016, C.wood);
      return 1.05;
    }
    default: {
      // 车 / 卡车 / 公交 / 坦克：轮子 + 车身 + 窗
      const isTruck = kind === 'truck', isBus = kind === 'bus', isTank = kind === 'tank';
      if (isTank) {
        box(b, 0.7, 0.26, 1.1, shade(C.moss, 0.94), { y: 0.34 });
        box(b, 0.4, 0.3, 0.5, shade(C.moss, 1.02), { y: 0.6, z: 0.1 });
        cylT(b, 0.04, 0.045, 0.5, shade(C.moss, 0.9), { y: 0.66, z: 0.5, rx: Math.PI / 2, seg: 6 });
        for (const x of [-0.36, 0.36]) box(b, 0.2, 0.24, 1.1, shade(C.ink, 1.35), { x, y: 0.2 });
        return 0.8;
      }
      const bodyH = isBus ? 0.66 : isTruck ? 0.5 : 0.4;
      const bodyL = isTruck ? 1.6 : isBus ? 1.9 : 1.3;
      box(b, 0.8, bodyH, bodyL, isTruck ? shade(C.paper, 0.98) : shade(C.cloth, 0.92), { y: 0.34 + bodyH / 2 });
      if (isTruck) box(b, 0.8, 0.34, 0.5, shade(C.clothRed, 0.94), { y: 0.6, z: bodyL / 2 - 0.24 });
      box(b, 0.74, 0.2, bodyL * 0.42, shade(C.water, 1.0), { y: 0.34 + bodyH - 0.1, z: isTruck ? bodyL / 2 - 0.3 : 0 });
      for (const z of [-bodyL / 2 + 0.34, bodyL / 2 - 0.34]) for (const x of [-0.38, 0.38]) {
        torus(b, 0.22, 0.05, shade(C.ink, 1.35), { x, y: 0.24, z, rx: Math.PI / 2 });
        cylT(b, 0.1, 0.1, 0.06, shade(C.iron, 1.2), { x, y: 0.24, z, rx: Math.PI / 2, seg: 8 });
      }
      for (const x of [-0.3, 0.3]) box(b, 0.1, 0.06, 0.05, shade(C.paper, 1.2), { x, y: 0.4, z: bodyL / 2 + 0.02 });
      return 0.34 + bodyH + 0.1;
    }
  }
}

/* —— 人 —— */
function personOf(b, seed, kind) {
  const cloth = shade(PERSON_CLOTH(kind, seed), 0.98);
  const r = figure(b, {
    scale: 0.94, cloth,
    skin: shade(C.skin, 0.94 + (seed % 3) * 0.04),
    armL: [0.16 + (seed % 3) * 0.2, 0.5], armR: [0.08 + (seed % 4) * 0.16, 0.6],
    legL: [0.08, 0.1], legR: [-0.08, 0.1],
    head: ((seed >> 2) % 5 - 2) * 0.06, turn: ((seed >> 4) % 5 - 2) * 0.12,
  });
  // 职业标识：一顶帽子 / 一把家伙，让「医生」和「木匠」不是同一个人
  const prop = PERSON_PROP[kind];
  const headY = r.headY;
  if (prop === 'hat_white') { cylT(b, 0.14, 0.14, 0.1, C.paper, { y: headY + 0.06, seg: 10 }); }
  else if (prop === 'hat_crown') { torus(b, 0.1, 0.022, C.gold, { y: headY + 0.05, rx: Math.PI / 2 }); for (let i = 0; i < 4; i++) cone(b, 0.02, 0.07, C.gold, { x: Math.cos(i * 1.57) * 0.09, y: headY + 0.1, z: Math.sin(i * 1.57) * 0.09 }); }
  else if (prop === 'helmet') { sph(b, 0.13, shade(C.iron, 1.05), { y: headY + 0.02, sy: 0.75, seg: 10 }); }
  else if (prop === 'hood') { sph(b, 0.13, shade(cloth, 0.8), { y: headY, sy: 0.9, seg: 10 }); }
  else if (prop === 'book') { box(b, 0.18, 0.05, 0.14, shade(C.clothRed, 1.0), { x: 0.16, y: 0.95 }); }
  else if (prop === 'hammer') { limb(b, 0.2, 1.0, 0.05, 0.3, 0.66, 0.05, 0.014, C.wood); box(b, 0.1, 0.06, 0.05, shade(C.iron, 1.1), { x: 0.3, y: 0.62 }); }
  else if (prop === 'pen') { limb(b, 0.14, 1.0, 0.12, 0.24, 0.86, 0.16, 0.006, C.ink); }
  else if (prop === 'sack') { sph(b, 0.13, shade(C.sand, 0.95), { x: -0.24, y: 0.9, sy: 1.2, seg: 8 }); }
  return headY + 0.2;
}
function PERSON_CLOTH(kind, seed) {
  if (['king', 'queen', 'prince', 'princess'].includes(kind)) return C.clothRed;
  if (['soldier', 'enemy', 'hunter', 'pilot'].includes(kind)) return shade(C.moss, 0.95);
  if (['doctor', 'nurse', 'dentist', 'surgeon'].includes(kind)) return C.paper;
  if (['priest', 'monk'].includes(kind)) return C.cloth;
  if (['farmer', 'worker', 'baker', 'cook', 'barber', 'hunter', 'fisher'].includes(kind)) return shade(C.dust, 1.0);
  return [C.cloth, C.clothRed, C.moss, C.dust][seed % 4];
}
const PERSON_PROP = {
  king: 'hat_crown', queen: 'hat_crown', prince: 'hat_crown', princess: 'hat_crown',
  doctor: 'hat_white', nurse: 'hat_white', dentist: 'hat_white', surgeon: 'hat_white', cook: 'hat_white', baker: 'hat_white',
  soldier: 'helmet', enemy: 'helmet', pilot: 'helmet',
  priest: 'hood', monk: 'hood', servant: 'hood',
  student: 'book', teacher: 'pen', scholar: 'book', poet: 'pen', writer: 'pen', author: 'pen', lawyer: 'pen', scientist: 'pen',
  worker: 'hammer', farmer: 'sack', merchant: 'sack', trader: 'sack', hunter: 'hammer',
};

/* —— 身体：33 个 kind 各有一个认得出的形 ——
 * 上一版 head / face / ear / nose / mouth 全是同一颗球加两点眼，
 * 而 heart / stomach / liver / nerve 又全是同一颗红球。这一版按部位给专属轮廓。 */
function bodyOf(b, seed, kind) {
  const skin = shade(C.skin, 0.98);
  const flesh = shade(C.clothRed, 1.0);
  const deep = shade(C.clothRed, 0.8);

  switch (kind) {
    case 'head': {
      sph(b, 0.27, skin, { y: 0.42, sy: 1.14, sx: 0.94, seg: 12 });
      sph(b, 0.2, skin, { x: 0.06, y: 0.3, sy: 0.9, seg: 10 });
      for (const dz of [-0.1, 0.1]) sph(b, 0.04, C.paper, { x: 0.16, y: 0.46, z: dz, sz: 0.5, seg: 6 });
      for (const dz of [-0.1, 0.1]) sph(b, 0.021, C.ink, { x: 0.2, y: 0.46, z: dz, sz: 0.5, seg: 5 });
      cone(b, 0.045, 0.1, shade(skin, 0.92), { x: 0.25, y: 0.38, z: 0, rz: -Math.PI / 2, seg: 5 });
      limb(b, 0.14, 0.28, 0, 0.2, 0.29, 0, 0.018, shade(deep, 0.9));
      // 耳朵 + 头发
      for (const dz of [-0.23, 0.23]) sph(b, 0.06, shade(skin, 0.94), { y: 0.42, z: dz, sz: 0.45, seg: 7 });
      sph(b, 0.26, shade(C.woodDark, 1.2), { y: 0.55, sy: 0.5, sx: 0.9, seg: 10 });
      return 0.75;
    }
    case 'face': {
      // 正面五官：一张明确的椭圆脸
      sph(b, 0.24, skin, { y: 0.42, sy: 1.2, sx: 0.86, sz: 0.62, seg: 12 });
      for (const dz of [-0.09, 0.09]) sph(b, 0.045, C.paper, { x: 0.05, y: 0.46, z: 0.14, sz: 0.4, seg: 6 });
      for (const dz of [-0.09, 0.09]) sph(b, 0.024, C.ink, { x: 0.07, y: 0.46, z: 0.16, sz: 0.4, seg: 5 });
      for (const dz of [-0.09, 0.09]) box(b, 0.09, 0.014, 0.02, shade(C.woodDark, 1.1), { x: 0.02, y: 0.53, z: 0.15, ry: dz * 2 });
      sphereNose(b, 0.055, 0.1, 0.42, 0.17, skin);
      limb(b, -0.06, 0.33, 0.15, 0.06, 0.34, 0.15, 0.016, shade(deep, 0.95));
      for (const dz of [-0.2, 0.2]) sph(b, 0.05, shade(skin, 0.94), { y: 0.42, z: dz, sz: 0.4, seg: 6 });
      return 0.68;
    }
    case 'eye': {
      sph(b, 0.26, C.paper, { y: 0.42, sz: 0.7, seg: 12 });
      sph(b, 0.14, shade(C.water, 1.05), { y: 0.42, z: 0.15, sz: 0.55, seg: 10 });
      sph(b, 0.07, C.ink, { y: 0.42, z: 0.21, sz: 0.6, seg: 8 });
      sph(b, 0.028, C.paper, { x: 0.04, y: 0.47, z: 0.23, seg: 4 });
      for (const sy of [-1, 1]) limb(b, -0.24, 0.42 + sy * 0.16, 0.06, 0.2, 0.42 + sy * 0.07, 0.08, 0.026, shade(skin, 0.9));
      cylT(b, 0.04, 0.05, 0.16, shade(C.ink, 1.4), { x: -0.24, y: 0.42, z: -0.06, rz: Math.PI / 2, seg: 6 });
      return 0.7;
    }
    case 'ear': {
      // 耳廓：一个 C 形软骨折过来
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const a = -0.9 + t * 2.4;
        sph(b, 0.09 - i * 0.006, shade(skin, 0.96 + i * 0.02), { x: Math.cos(a) * 0.16, y: 0.3 + Math.sin(a) * 0.18, z: 0, sz: 0.45, seg: 7 });
      }
      sph(b, 0.08, shade(skin, 0.9), { x: 0.1, y: 0.3, sy: 1.1, sz: 0.35, seg: 7 });
      limb(b, -0.05, 0.1, 0, -0.02, 0.2, 0, 0.03, shade(skin, 0.94));
      return 0.55;
    }
    case 'nose': {
      // 鼻：鼻梁 + 鼻头 + 两个鼻孔
      sph(b, 0.15, skin, { y: 0.36, sy: 1.5, sx: 0.62, seg: 10 });
      sph(b, 0.1, shade(skin, 1.02), { x: 0.1, y: 0.2, sy: 0.8, seg: 9 });
      for (const dz of [-0.04, 0.04]) sph(b, 0.024, shade(C.ink, 1.6), { x: 0.17, y: 0.18, z: dz, seg: 5 });
      for (const dz of [-0.06, 0.06]) box(b, 0.06, 0.06, 0.05, shade(skin, 1.04), { x: 0.12, y: 0.22, z: dz * 2 });
      return 0.6;
    }
    case 'mouth': {
      sph(b, 0.2, shade(flesh, 0.9), { y: 0.18, sy: 0.5, sx: 1.3, sz: 0.7, seg: 12 });
      sph(b, 0.19, shade(flesh, 1.1), { y: 0.12, sy: 0.35, sx: 1.25, sz: 0.65, seg: 12 });
      for (let i = 0; i < 7; i++) {
        const x = -0.16 + i * 0.054;
        box(b, 0.04, 0.05, 0.1, shade(C.paper, 1.05), { x, y: 0.22, sy: 1.6 });
      }
      sph(b, 0.07, shade(flesh, 0.95), { y: 0.06, sy: 1.3, seg: 8 });
      return 0.35;
    }
    case 'tooth': {
      cylT(b, 0.13, 0.15, 0.16, shade(C.paper, 1.04), { y: 0.06, seg: 9 });
      cone(b, 0.11, 0.34, shade(C.paper, 1.08), { y: 0.3, seg: 8 });
      for (const dz of [-0.06, 0.06]) cone(b, 0.04, 0.16, shade(C.paper, 0.96), { x: -0.08, y: 0.34, z: dz, rz: 0.2, seg: 4 });
      box(b, 0.2, 0.02, 0.2, shade(C.paper, 0.9), { y: 0.02 });
      return 0.52;
    }
    case 'tongue': {
      // 舌：一条伸出来的软体
      for (let i = 0; i < 5; i++) sph(b, 0.11 - i * 0.008, shade(flesh, 1.05 + i * 0.02), { x: 0.08 * i, y: 0.1 + i * 0.005, sy: 0.5, sz: 0.7, seg: 8 });
      limb(b, -0.02, 0.08, 0, 0.1, 0.06, 0, 0.04, deep);
      for (let i = 0; i < 3; i++) sph(b, 0.018, shade(C.paper, 1.1), { x: 0.16 + i * 0.06, y: 0.13, seg: 4 });
      return 0.22;
    }
    case 'hand': {
      box(b, 0.2, 0.06, 0.16, skin, { y: 0.14 });
      for (let i = 0; i < 4; i++) limb(b, -0.06 + i * 0.045, 0.15, 0.07, -0.07 + i * 0.05, 0.14, 0.22 - i * 0.01, 0.018, skin);
      limb(b, -0.1, 0.13, 0.02, -0.2, 0.16, 0.06, 0.022, skin);
      limb(b, 0.06, 0.12, -0.08, 0.14, 0.13, -0.06, 0.02, skin);
      return 0.26;
    }
    case 'finger': {
      limb(b, 0, 0.06, 0, 0.06, 0.06, 0.42, 0.045, skin, 0.038);
      for (let i = 0; i < 2; i++) sph(b, 0.044, shade(skin, 1.02), { x: 0.03 * i, y: 0.06, z: 0.14 + i * 0.14, seg: 6 });
      for (let i = 0; i < 3; i++) torus(b, 0.043, 0.006, shade(skin, 0.9), { x: 0.01, y: 0.06, z: 0.14 + i * 0.14, ry: Math.PI / 2, sz: 0.8 });
      sph(b, 0.048, shade(C.paper, 1.0), { x: 0.05, y: 0.06, z: 0.45, seg: 6 });
      return 0.2;
    }
    case 'arm': case 'leg': case 'thigh': case 'wrist': case 'neck': case 'throat': case 'foot': case 'knee': {
      // 肢体：一段圆柱 + 一端关节球 + 一端手脚
      const len = kind === 'arm' ? 0.7 : kind === 'leg' || kind === 'thigh' ? 0.8 : kind === 'neck' ? 0.4 : kind === 'wrist' ? 0.26 : 0.34;
      limb(b, 0, 0.1, 0, 0, 0.12, len, 0.075, skin, 0.065);
      if (kind === 'arm' || kind === 'wrist') {
        sph(b, 0.075, shade(skin, 1.02), { y: 0.12, z: len * 0.55, seg: 8 });
        box(b, 0.14, 0.05, 0.1, skin, { y: 0.12, z: len + 0.03 });
      } else if (kind === 'leg' || kind === 'thigh') {
        sph(b, 0.082, shade(skin, 1.02), { y: 0.12, z: len * 0.5, seg: 8 });
        sph(b, 0.07, shade(skin, 0.98), { y: 0.12, z: len + 0.02, seg: 8 });
        box(b, 0.1, 0.06, 0.2, shade(C.woodDark, 1.1), { y: 0.09, z: len + 0.1 });
      } else if (kind === 'foot') {
        box(b, 0.16, 0.07, 0.3, skin, { y: 0.05, z: 0.08 });
        for (let i = 0; i < 3; i++) sph(b, 0.03, shade(skin, 1.04), { x: -0.05 + i * 0.05, y: 0.05, z: 0.24, seg: 5 });
      } else if (kind === 'knee') {
        sph(b, 0.14, shade(skin, 1.0), { y: 0.14, sz: 0.8, seg: 10 });
        cylT(b, 0.09, 0.1, 0.26, skin, { y: -0.05, seg: 8 });
        cylT(b, 0.08, 0.09, 0.26, skin, { y: 0.3, seg: 8 });
      } else {
        cylT(b, 0.08, 0.09, len, skin, { y: 0.1 + len / 2, seg: 8 });
      }
      return len + 0.3;
    }
    case 'shoulder': case 'chest': case 'back': case 'skin': case 'hair': {
      if (kind === 'hair') {
        for (let i = 0; i < 12; i++) {
          const a = rndOf(seed, i) * 6.28;
          limb(b, Math.cos(a) * 0.06, 0.18, Math.sin(a) * 0.06, Math.cos(a) * 0.26, 0.05 + rndOf(seed, 9 + i) * 0.04, Math.sin(a) * 0.26, 0.012, shade(C.woodDark, 1.15 + rndOf(seed, 20 + i) * 0.2));
        }
        box(b, 0.2, 0.08, 0.2, shade(C.woodDark, 1.1), { y: 0.18 });
        return 0.26;
      }
      if (kind === 'skin') {
        // 一块带毛孔的皮肤切片
        for (let i = 0; i < 5; i++) box(b, 0.4, 0.03, 0.3, shade(C.skin, 0.94 + i * 0.05), { y: 0.03 + i * 0.03, ry: i * 0.04 });
        for (let i = 0; i < 12; i++) sph(b, 0.014, shade(C.skin, 0.86), { x: (rndOf(seed, i) - 0.5) * 0.34, y: 0.18, z: (rndOf(seed, 9 + i) - 0.5) * 0.24, seg: 4 });
        return 0.16;
      }
      if (kind === 'back' || kind === 'chest') {
        // 胸/背：一片带肋条的体块
        sph(b, 0.26, skin, { y: 0.3, sx: 1.25, sy: 1.1, sz: 0.55, seg: 12 });
        for (let i = 0; i < 4; i++) limb(b, -0.18 + i * 0.12, 0.3, 0.11, -0.14 + i * 0.12, 0.3, 0.11, 0.016, shade(skin, 0.9));
        return 0.6;
      }
      // 肩：球 + 一段上臂
      sph(b, 0.17, skin, { y: 0.3, sx: 1.2, seg: 10 });
      limb(b, 0.04, 0.24, 0, 0.02, 0.3, 0.26, 0.075, skin);
      return 0.55;
    }
    case 'blood': {
      // 血：一摊 + 几滴溅开的（旧版只有一个红椭球）
      sph(b, 0.34, shade(flesh, 0.86), { y: 0.06, sy: 0.16, sx: 1.1, seg: 14 });
      for (let i = 0; i < 6; i++) sph(b, 0.05 + rndOf(seed, i) * 0.04, shade(flesh, 0.9), { x: (rndOf(seed, 10 + i) - 0.5) * 0.8, y: 0.04, z: (rndOf(seed, 20 + i) - 0.5) * 0.8, sy: 0.35, seg: 6 });
      for (let i = 0; i < 3; i++) sph(b, 0.06, shade(flesh, 1.04), { x: -0.1 + i * 0.12, y: 0.24 + i * 0.02, sy: 1.4, sz: 0.6, seg: 7 });
      return 0.3;
    }
    case 'bone': {
      limb(b, -0.4, 0.14, 0, 0.4, 0.14, 0, 0.06, shade(C.paper, 1.05));
      for (const x of [-0.4, 0.4]) for (const dz of [-0.06, 0.06]) sph(b, 0.08, shade(C.paper, 1.09), { x, y: 0.14, z: dz, seg: 7 });
      box(b, 0.26, 0.03, 0.26, shade(C.paper, 0.94), { y: 0.02 });
      return 0.3;
    }
    case 'heart': {
      // 心：两瓣 + 主动脉 + 静脉，旧版只是一颗红球
      sph(b, 0.2, flesh, { x: -0.1, y: 0.4, sy: 1.1, seg: 12 });
      sph(b, 0.2, flesh, { x: 0.12, y: 0.42, sy: 1.15, seg: 12 });
      sph(b, 0.14, shade(flesh, 0.9), { x: 0, y: 0.26, sy: 0.8, seg: 10 });
      limb(b, -0.06, 0.5, 0, -0.1, 0.8, 0, 0.06, shade(flesh, 0.8), 0.045);
      limb(b, 0.08, 0.5, 0, 0.14, 0.76, 0, 0.05, shade(C.water, 0.9), 0.04);
      for (let i = 0; i < 3; i++) limb(b, -0.16 + i * 0.12, 0.3, 0.08, -0.2 + i * 0.14, 0.18, 0.14, 0.02, shade(flesh, 0.86));
      return 0.85;
    }
    case 'brain': {
      sph(b, 0.26, shade(C.skin, 0.94), { y: 0.42, sy: 0.9, sx: 1.15, seg: 12 });
      for (const side of [-1, 1]) sph(b, 0.2, shade(C.skin, 1.0), { x: side * 0.14, y: 0.42, sy: 0.85, seg: 10 });
      for (let i = 0; i < 6; i++) torus(b, 0.24 - i * 0.022, 0.016, shade(C.skin, 0.82), { y: 0.32 + i * 0.05, rx: 1.25, ry: i * 0.6, sz: 0.9 });
      limb(b, 0, 0.24, 0, 0, 0.1, 0.06, 0.05, shade(C.skin, 0.8));
      return 0.72;
    }
    case 'lung': {
      for (const side of [-1, 1]) {
        sph(b, 0.19, shade(C.paper, 0.96), { x: side * 0.17, y: 0.36, sx: 0.8, sy: 1.35, seg: 11 });
        for (let i = 0; i < 3; i++) limb(b, side * 0.1, 0.5 - i * 0.1, 0, side * 0.26, 0.44 - i * 0.08, 0.06, 0.014, shade(C.paper, 0.88));
      }
      cylT(b, 0.05, 0.06, 0.3, shade(C.paper, 0.9), { y: 0.6, seg: 7 });
      return 0.85;
    }
    case 'stomach': {
      // 胃：一个 J 形囊
      sph(b, 0.2, flesh, { y: 0.36, sx: 0.85, sy: 1.25, seg: 12 });
      sph(b, 0.14, shade(flesh, 0.92), { x: 0.14, y: 0.14, sx: 1.4, sy: 0.7, seg: 10 });
      cylT(b, 0.05, 0.06, 0.2, shade(C.paper, 0.9), { y: 0.62, seg: 7 });
      cylT(b, 0.045, 0.05, 0.16, shade(C.paper, 0.94), { x: 0.26, y: 0.1, rz: Math.PI / 2, seg: 6 });
      for (let i = 0; i < 4; i++) limb(b, -0.1 + i * 0.06, 0.42, 0.12, -0.06 + i * 0.06, 0.42, 0.12, 0.01, shade(flesh, 0.86));
      return 0.8;
    }
    case 'liver': {
      // 肝：一大一小两叶
      sph(b, 0.24, shade(flesh, 0.94), { x: -0.08, y: 0.3, sx: 1.2, sy: 0.6, sz: 0.85, seg: 12 });
      sph(b, 0.15, shade(flesh, 1.04), { x: 0.2, y: 0.26, sy: 0.55, seg: 10 });
      for (let i = 0; i < 3; i++) limb(b, -0.2 + i * 0.1, 0.14, 0.1, 0.2 + i * 0.04, 0.14, 0.1, 0.012, shade(flesh, 0.84));
      return 0.5;
    }
    case 'kidney': {
      for (const side of [-1, 1]) {
        sph(b, 0.13, shade(flesh, 1.02), { x: side * 0.2, y: 0.3, sy: 1.5, sz: 0.7, seg: 10 });
        limb(b, side * 0.2, 0.3, 0, side * 0.06, 0.06, 0, 0.026, shade(flesh, 0.84));
      }
      return 0.62;
    }
    case 'nerve': {
      // 神经：一根分叉的索取
      limb(b, 0, 0.06, 0, 0.1, 0.5, 0.1, 0.05, shade(C.gold, 1.0), 0.035);
      for (let i = 0; i < 4; i++) {
        const a = -1.2 + i * 0.8;
        limb(b, 0.1, 0.44, 0.1, 0.1 + Math.cos(a) * 0.24, 0.52 + Math.sin(a) * 0.2, 0.1 + (i % 2) * 0.1, 0.016, shade(C.gold, 1.12));
      }
      sph(b, 0.07, shade(C.gold, 1.2), { y: 0.06, seg: 8 });
      return 0.72;
    }
    case 'muscle': {
      for (let i = 0; i < 3; i++) sph(b, 0.11, shade(flesh, 0.96 + i * 0.05), { x: (i - 1) * 0.16, y: 0.26, sx: 0.7, sy: 1.5, seg: 9 });
      for (const x of [-0.26, 0.26]) cylT(b, 0.03, 0.035, 0.2, shade(C.paper, 0.95), { x, y: 0.26, rx: Math.PI / 2, z: 0.14, seg: 5 });
      for (const x of [-0.26, 0.26]) cylT(b, 0.03, 0.035, 0.2, shade(C.paper, 0.95), { x, y: 0.26, rx: Math.PI / 2, z: -0.14, seg: 5 });
      return 0.55;
    }
    default: {
      sph(b, 0.24, skin, { y: 0.3, sy: 1.1, sz: 0.85, seg: 10 });
      return 0.6;
    }
  }
}

function sphereNose(b, r, sy, y, z, color) {
  sph(b, r, shade(color, 0.94), { y, z, sy, seg: 8 });
}

/* —— 自然 —— */
function natureOf(b, seed, kind) {
  const fam = NATURE_FAMILY[kind] || 'land';
  if (fam === 'mountain') {
    for (let i = 0; i < 5; i++) ico(b, 0.6 + i * 0.16, shade(C.rock, 0.92 + i * 0.04), { x: (rndOf(seed, i) - 0.5) * 0.7, y: 0.3 + i * 0.26, z: (rndOf(seed, 9 + i) - 0.5) * 0.7, sy: 0.85, ry: rndOf(seed, 4 + i) * 3 });
    cone(b, 0.34, 0.9, C.stoneLight, { x: 0.08, y: 1.95, z: 0.08, seg: 5 });
    return 2.45;
  }
  if (fam === 'water') {
    disc(b, 0.62, shade(C.water, 0.95), { y: 0.02, sz: 0.82 });
    for (let i = 0; i < 3; i++) torus(b, 0.18 + i * 0.16, 0.012, shade(C.waterLight, 1.02), { y: 0.03, rx: Math.PI / 2, sz: 0.7 });
    for (let i = 0; i < 4; i++) rock(b, seed + i, 0.1 + rndOf(seed, i) * 0.08, { x: Math.cos(i * 1.6) * 0.6, y: 0.05, z: Math.sin(i * 1.6) * 0.44, color: C.stone });
    if (kind === 'waterfall') {
      for (let i = 0; i < 2; i++) {
        for (const x of [-0.5, 0.5]) ico(b, 0.5, shade(C.rock, 0.9), { x, y: 0.8, z: -0.2 + i * 0.2, sy: 1.6 });
        panel(b, 0.7, 1.5, shade(C.waterLight, 1.05), { y: 1.0, z: 0.1 });
      }
      return 2.0;
    }
    return 0.32;
  }
  if (fam === 'fire') {
    cylT(b, 0.3, 0.36, 0.14, C.stoneDark, { y: 0.07, seg: 8 });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.28; rock(b, seed + i, 0.12, { x: Math.cos(a) * 0.26, y: 0.1, z: Math.sin(a) * 0.26, color: C.stone }); }
    cone(b, 0.18, 0.5, shade(C.accent, 1.18), { y: 0.36 });
    cone(b, 0.11, 0.36, shade(C.gold, 1.22), { y: 0.44, rz: 0.1 });
    for (let i = 0; i < 4; i++) cone(b, 0.03, 0.16, shade(C.gold, 1.3), { x: (rndOf(seed, i) - 0.5) * 0.2, y: 0.7 + rndOf(seed, 5 + i) * 0.2, rz: (rndOf(seed, 9 + i) - 0.5) * 0.4 });
    return 0.9;
  }
  if (fam === 'sky') {
    for (let i = 0; i < 4; i++) sph(b, 0.3 + rndOf(seed, i) * 0.16, shade(C.mist, 1.02), { x: (rndOf(seed, 10 + i) - 0.5) * 0.9, y: 0.8 + rndOf(seed, 20 + i) * 0.2, z: (rndOf(seed, 30 + i) - 0.5) * 0.5, sy: 0.62, seg: 10 });
    return 1.05;
  }
  if (fam === 'metal') {
    // 矿石 / 金属锭：一组带金属光的块
    for (let i = 0; i < 3; i++) {
      const col = { gold: C.gold, silver: shade(C.iron, 1.3), copper: C.rust, iron: C.iron, steel: C.steel || C.ironLight, metal: C.ironLight }[kind] || C.ironLight;
      box(b, 0.34 - i * 0.05, 0.1, 0.24 - i * 0.03, shade(col, 0.94 + i * 0.06), { y: 0.06 + i * 0.1, ry: i * 0.2, rz: 0.02 });
    }
    rock(b, seed, 0.16, { x: 0.26, y: 0.08, z: 0.1, color: C.stoneDark });
    return 0.34;
  }
  if (fam === 'stone') {
    rock(b, seed, 0.34, { color: C.rock, y: 0.26 });
    rock(b, seed + 3, 0.16, { x: 0.3, y: 0.1, z: -0.1, color: C.stone });
    for (let i = 0; i < 4; i++) ico(b, 0.07, shade(C.stoneLight, 1.05), { x: (rndOf(seed, i) - 0.5) * 0.7, y: 0.04, z: (rndOf(seed, 9 + i) - 0.5) * 0.7 });
    return 0.6;
  }
  // 大地 / 沙 / 泥 / 草地：一块地表标本
  box(b, 0.7, 0.1, 0.5, shade(C.stoneDark, 0.96), { y: 0.05 });
  cylT(b, 0.36, 0.34, 0.12, NATURE_SOIL[kind] || C.soil, { y: 0.14, seg: 12 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28;
    sph(b, 0.06, shade(NATURE_SOIL[kind] || C.soil, 1.1), { x: Math.cos(a) * 0.26, y: 0.22, z: Math.sin(a) * 0.18, sy: 0.7, seg: 6 });
  }
  if (['field', 'lawn', 'meadow', 'forest'].includes(kind)) {
    for (let i = 0; i < 5; i++) tuft(b, seed + i * 5, { x: (rndOf(seed, i) - 0.5) * 0.6, z: (rndOf(seed, 9 + i) - 0.5) * 0.4 });
    if (kind === 'forest') tree(b, seed, { leaf: shade(C.leaf, 1.0) });
  }
  if (kind === 'ice' || kind === 'snow' || kind === 'glacier') {
    for (const x of [0, 0.2]) cone(b, 0.2, 0.4, shade(C.paper, 1.1), { x, y: 0.4, z: 0.1, rz: 0.1, seg: 4 });
  }
  return kind === 'forest' ? 1.6 : 0.4;
}
const NATURE_SOIL = { sand: C.sand, soil: C.soil, mud: C.soilDark, clay: C.dust, desert: C.sand, field: C.soil, lawn: C.grass, meadow: C.grassLight, ice: C.paper, snow: C.paper, glacier: C.paper, island: C.sand, valley: C.grass, cliff: C.rock, cave: C.stoneDark, volcano: C.rock };
const NATURE_FAMILY = {
  mountain: 'mountain', hill: 'mountain', volcano: 'mountain', cliff: 'mountain', cave: 'mountain',
  river: 'water', lake: 'water', sea: 'water', ocean: 'water', stream: 'water', pond: 'water', waterfall: 'water', wave: 'water', island: 'water',
  fire: 'fire', flame: 'fire', sun: 'fire', lightning: 'fire', star: 'fire', moon: 'fire', rainbow: 'sky', cloud: 'sky', sky: 'sky', fog: 'sky', mist: 'sky', wind: 'sky', rain: 'sky',
  metal: 'metal', iron: 'metal', steel: 'metal', gold: 'metal', silver: 'metal', copper: 'metal', glass: 'metal', concrete: 'metal', brick: 'stone', coal: 'stone', oil: 'metal', gas: 'sky',
  stone: 'stone', rock: 'stone', sand: 'land', soil: 'land', mud: 'land', clay: 'land', desert: 'land', forest: 'land', field: 'land', lawn: 'land', meadow: 'land',
  ice: 'land', snow: 'land', glacier: 'land', valley: 'land', wood_mat: 'land', water: 'water',
};

/* —— 场所 —— */
function placeOf(b, seed, kind) {
  const fam = PLACE_FAMILY[kind] || 'town';
  if (fam === 'town') {
    // 村镇 / 城市：一组房子 + 一条街
    box(b, 1.6, 0.08, 1.2, shade(C.dust, 1.0), { y: 0.04 });
    for (let i = 0; i < 3; i++) {
      const x = -0.5 + i * 0.5, h = 0.5 + (i % 2) * 0.24;
      box(b, 0.42, h, 0.4, shade(C.stoneLight, 0.96 + i * 0.04), { x, y: h / 2, z: -0.2 });
      for (const side of [-1, 1]) box(b, 0.46, 0.06, 0.24, shade(C.clothRed, 0.92), { x, y: h + 0.08, z: -0.2 + side * 0.1, rx: side * 0.5 });
      box(b, 0.1, 0.16, 0.04, shade(C.woodDark, 1.1), { x, y: 0.08, z: 0.01 });
    }
    return 1.0;
  }
  if (fam === 'land') {
    // 国家 / 地区 / 岛屿：一块带地形的底盘
    ico(b, 0.6, shade(C.grass, 0.9), { y: 0.12, sy: 0.25, sz: 0.8 });
    for (let i = 0; i < 3; i++) ico(b, 0.16 + i * 0.06, shade(C.rock, 0.95), { x: (rndOf(seed, i) - 0.5) * 0.6, y: 0.2 + i * 0.1, z: (rndOf(seed, 9 + i) - 0.5) * 0.5, ry: i });
    return 0.5;
  }
  if (fam === 'open_place') {
    // 广场 / 空地 / 遗址：一圈立柱围出的场地
    disc(b, 0.7, shade(C.stoneLight, 1.0), { y: 0.02 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28;
      cylT(b, 0.06, 0.08, 0.4 + (i % 2) * 0.2, shade(C.stone, 0.96), { x: Math.cos(a) * 0.55, y: 0.2 + (i % 2) * 0.1, z: Math.sin(a) * 0.55, seg: 5 });
    }
    return 0.5;
  }
  // 路 / 街：一小段铺好的路面 + 界石
  box(b, 0.5, 0.05, 1.5, shade(C.dust, 0.96), { y: 0.03 });
  for (let i = 0; i < 4; i++) for (const x of [-0.36, 0.36]) ico(b, 0.09, shade(C.stone, 1.02), { x, y: 0.08, z: -0.6 + i * 0.4, sy: 0.7 });
  for (let i = 0; i < 3; i++) box(b, 0.12, 0.02, 0.2, shade(C.paper, 1.1), { x: 0, y: 0.06, z: -0.4 + i * 0.4 });
  return 0.2;
}
const PLACE_FAMILY = {
  place: 'open_place', spot: 'open_place', site: 'open_place', square: 'open_place', camp: 'open_place', battlefield: 'open_place', cemetery: 'open_place', palace_area: 'open_place', temple_area: 'open_place', isolated_place: 'open_place',
  region: 'land', country: 'land', nation: 'land', city: 'town', town: 'town', village: 'town',
  street: 'road', road: 'road', path: 'road', port: 'road', harbor: 'road',
};
/* ============================ 五、关系 / 连接器 / 碑 ============================ */

const RELATION = {
  on(b, s, p) { return relationScene(b, s, p, 'on'); },
  under(b, s, p) { return relationScene(b, s, p, 'under'); },
  beside(b, s, p) { return relationScene(b, s, p, 'beside'); },
  behind(b, s, p) { return relationScene(b, s, p, 'behind'); },
  between(b, s, p) { return relationScene(b, s, p, 'between'); },
  above(b, s, p) { return relationScene(b, s, p, 'above'); },
  below(b, s, p) { return relationScene(b, s, p, 'below'); },
  across(b, s, p) {
    // 一条横跨小河的木桥
    disc(b, 0.8, shade(C.water, 0.92), { y: 0.01, sz: 0.7 });
    for (let i = 0; i < 7; i++) box(b, 0.2, 0.06, 0.7, shade(C.wood, 0.95 + i * 0.02), { x: -0.6 + i * 0.2, y: 0.4, rz: 0.02 });
    for (const z of [-0.32, 0.32]) box(b, 1.4, 0.04, 0.04, C.woodLight, { y: 0.62, z });
    for (const x of [-0.62, 0.62]) box(b, 0.14, 0.4, 0.5, shade(C.stone, 1.0), { x, y: 0.2 });
    return 0.8;
  },
  through(b, s, p) {
    // 一条穿过山体的隧道
    ico(b, 0.9, shade(C.rock, 0.95), { y: 0.7, sy: 0.9, sx: 1.2, sz: 1.0 });
    for (const z of [-0.3, 0.3]) box(b, 0.14, 0.6, 0.14, shade(C.woodDark, 1.1), { x: 0.4, y: 0.3, z });
    box(b, 1.0, 0.1, 0.7, shade(C.ink, 1.6), { x: 0.4, y: 0.62, ry: 0.1 });
    disc(b, 0.3, shade(C.ink, 1.4), { x: 0.62, y: 0.06, sz: 0.6 });
    return 1.5;
  },
  around(b, s, p) {
    cylT(b, 0.18, 0.22, 0.6, C.bark, { y: 0.3, seg: 7 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28;
      box(b, 0.08, 0.02, 0.14, shade(C.dust, 0.95), { x: Math.cos(a) * 0.44, y: 0.02, z: Math.sin(a) * 0.44, ry: -a });
    }
    return 0.65;
  },
  along(b, s, p) {
    for (let i = 0; i < 5; i++) {
      rock(b, s + i, 0.09 + (i % 3) * 0.04, { x: -0.6 + i * 0.3, y: 0.05, z: 0.16 + i * 0.03, color: C.stone });
    }
    disc(b, 0.7, shade(C.water, 0.94), { y: 0.01, sz: 0.34, z: -0.2 });
    return 0.3;
  },
};

function relationScene(b, s, p, layout) {
  // 参照钟 + 主体鹦鹉：摆法就是词义本身（这是 3D 对 2D 闪卡的降维打击）
  const clockX = -0.4, clockY = 0.95;
  box(b, 0.14, 0.9, 0.14, C.wood, { x: clockX, y: 0.45 });
  box(b, 0.44, 0.05, 0.2, C.wood, { x: clockX, y: 0.03 });
  cylT(b, 0.24, 0.24, 0.08, shade(C.paper, 1.02), { x: clockX, y: clockY, rx: Math.PI / 2, ry: 0, seg: 12 });
  limb(b, clockX, clockY, 0.06, clockX + 0.1, clockY + 0.06, 0.06, 0.012, C.ink);
  limb(b, clockX, clockY, 0.06, clockX, clockY - 0.14, 0.06, 0.01, C.ink);
  torus(b, 0.25, 0.025, shade(C.iron, 1.05), { x: clockX, y: clockY, rx: Math.PI / 2 });

  let bx = clockX + 0.5, by = 0.4, bz = 0;
  if (layout === 'under' || layout === 'below') { bx = clockX; by = 0.16; bz = 0.06; }
  else if (layout === 'on' || layout === 'above') { bx = clockX; by = clockY + 0.34; bz = 0.02; }
  else if (layout === 'behind') { bx = clockX; by = 0.9; bz = -0.34; }
  else if (layout === 'between') { bx = clockX + 0.24; by = 0.9; bz = 0; 
    box(b, 0.14, 0.9, 0.14, C.wood, { x: clockX + 0.78, y: 0.45 });
    cylT(b, 0.22, 0.22, 0.08, shade(C.paper, 1.02), { x: clockX + 0.78, y: clockY, rx: Math.PI / 2, seg: 12 });
    torus(b, 0.23, 0.025, shade(C.iron, 1.05), { x: clockX + 0.78, y: clockY, rx: Math.PI / 2 });
  }
  // 鹦鹉：身体 + 头 + 喙 + 尾
  sph(b, 0.14, shade(p.a, 1.0), { x: bx, y: by, z: bz, sx: 0.9, sy: 1.2, seg: 10 });
  sph(b, 0.1, shade(p.a, 1.1), { x: bx + 0.04, y: by + 0.2, z: bz, seg: 9 });
  cone(b, 0.04, 0.09, C.gold, { x: bx + 0.14, y: by + 0.2, z: bz, rz: -Math.PI / 2, seg: 5 });
  limb(b, bx - 0.06, by - 0.1, bz, bx - 0.2, by - 0.34, bz, 0.03, shade(p.c, 1.0));
  sph(b, 0.03, C.ink, { x: bx + 0.09, y: by + 0.24, z: bz + 0.06, seg: 5 });
  return 1.35;
}

const CONNECT = {
  link(b, s, p) {
    for (const x of [-0.62, 0.62]) {
      box(b, 0.16, 0.5, 0.16, shade(C.stone, 1.0), { x, y: 0.25 });
      sph(b, 0.1, shade(C.gold, 1.1), { x, y: 0.56, seg: 9 });
    }
    box(b, 1.24, 0.05, 0.05, C.gold, { y: 0.56 });
    for (let i = 0; i < 4; i++) torus(b, 0.09 + i * 0.02, 0.014, shade(C.glow, 1.05), { x: -0.3 + i * 0.2, y: 0.56, rx: Math.PI / 2, sz: 0.7 });
    return 0.7;
  },
};

/** 兜底：一块素面石碑。旧版 60% 的词落在这里，所以它必须做工细致，而不是糊弄。 */
function stele(b, s, p) {
  const variant = s % 4;
  const stone = shade([C.stone, C.stoneLight, C.stoneDark][s % 3], 1.0);
  box(b, 0.66, 0.12, 0.44, shade(stone, 0.9), { y: 0.06 });
  if (variant === 0) {
    const h = 1.05 + (s % 5) * 0.06;
    box(b, 0.44, h, 0.18, stone, { y: 0.12 + h / 2 });
    box(b, 0.5, 0.08, 0.22, shade(stone, 1.08), { y: 0.12 + h + 0.03 });
    for (let i = 0; i < 3; i++) box(b, 0.26, 0.03, 0.02, shade(stone, 0.78), { z: 0.1, y: 0.4 + i * 0.24 });
    return 0.12 + h + 0.1;
  }
  if (variant === 1) {
    box(b, 0.42, 1.1, 0.18, stone, { y: 0.67 });
    cylT(b, 0.21, 0.21, 0.18, stone, { y: 1.28, rx: Math.PI / 2, seg: 10 });
    return 1.4;
  }
  if (variant === 2) {
    const s1 = 0.34;
    ico(b, s1, stone, { y: 0.12 + s1 * 0.8, sy: 0.85 });
    ico(b, s1 * 0.72, shade(stone, 1.06), { y: 0.12 + s1 * 1.7, x: 0.06 });
    ico(b, s1 * 0.5, shade(stone, 0.94), { y: 0.12 + s1 * 2.3, x: -0.05 });
    return 0.12 + s1 * 2.6;
  }
  const hh = 0.72 + (s % 4) * 0.06;
  box(b, 0.44, hh, 0.18, stone, { y: 0.12 + hh / 2, rz: 0.06 });
  box(b, 0.3, 0.12, 0.16, shade(stone, 0.92), { x: 0.16, y: 0.12 + hh * 0.6, rz: -0.2 });
  return 0.12 + hh + 0.1;
}

/* ============================ 六、分派 ============================ */

/**
 * 按规格书造一件物件。
 * @param {object} item 服务端下发的物件（含 spec.type / spec.shape / spec.build / spec.detail / spec.visual）
 * @returns {{mesh: THREE.Mesh, height: number, footprint: number}}
 */
export function buildShape(item) {
  const spec = item.spec || {};
  const type = spec.type || 'plaque';
  const kind = spec.kind || '';
  const seed = hashStr(item.word || 'x');
  const p = palOf(spec.visual);
  const b = new Buf(700);
  let height = 1.2;

  if (type === 'entity') {
    // 实体：按 kind 精确分派（axe→axe、hammer→hammer），拿不到 kind 才退回 shape 级。
    // 这一条是「物件就是单词」的硬要求：同 shape 的斧和桶不能靠哈希随机长成同一个东西。
    height = entityOf(b, seed, spec.shape || 'stele', kind);
  } else if (type === 'animation') {
    const fn = V[spec.build];
    height = fn ? fn(b, seed, p) : stele(b, seed, p);
  } else if (type === 'material') {
    const fn = MATERIAL[spec.build] || MATERIAL[spec.shape];
    height = fn ? fn(b, seed, p) : MATERIAL.grey(b, seed, p);
  } else if (type === 'relation') {
    const fn = RELATION[spec.shape] || RELATION.beside;
    height = fn(b, seed, p);
  } else if (type === 'connector') {
    height = CONNECT.link(b, seed, p);
  } else if (type === 'billboard') {
    const fn = ABSTRACT[spec.build];
    height = fn ? fn(b, seed, p) : ABSTRACT.column(b, seed, p);
  } else {
    height = stele(b, seed, p);
  }

  // 兜底：造型为空（映射失败）时给一块做工过的石碑，而不是空气
  if (b.verts === 0) height = stele(b, seed, p);

  const mesh = finish(b, { rough: type === 'entity' && spec.shape === 'animal' ? 0.92 : 0.84 });
  return { mesh, height, footprint: Math.max(0.3, Math.min(1.1, height * 0.35)) };
}

/** 实体分派：kind 优先，其次 shape。两者都认不出才落石碑。 */
function entityOf(b, seed, shape, kind) {
  if (kind && TOOL_SPECIAL[kind]) return TOOL_SPECIAL[kind](b, seed);
  switch (shape) {
    case 'animal': return animalBody(b, seed, kind || 'cattle');
    case 'plant': return plantOf(b, seed, kind || 'tree');
    case 'food': return foodOf(b, seed, kind || 'fruit');
    case 'building': return buildingOf(b, seed, kind || 'house');
    case 'tool': return toolOf(b, seed, kind || '');
    case 'vehicle': return vehicleOf(b, seed, kind || 'car');
    case 'person': return personOf(b, seed, kind || 'man');
    case 'body': return bodyOf(b, seed, kind || 'heart');
    case 'nature': return natureOf(b, seed, kind || 'mountain');
    case 'place': return placeOf(b, seed, kind || 'place');
    default: return stele(b, seed, palOf(null));
  }
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
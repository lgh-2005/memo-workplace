/**
 * v5.1.0 记忆宫殿 · 世界生成器（离线确定性）
 *
 * 输入考纲词（ECDICT tag 含 ky / cet6）+ 实体规格书，输出一份**世界布局**：
 *   - 每个词是一个**实体物件**，不是编号
 *   - 同 cluster 聚成一片「街区」，走进去是一片同类（兽径 / 林圃 / 集市 / 作坊…）
 *   - 词多得装不下时，自动在周边长出新街区（词数决定世界多大），不会把词丢掉
 *   - 坐标用确定性哈希散布，同一批词每次生成的位置一致（可复现、可缓存）
 */
'use strict';

/** 32 位确定性哈希 */
function hash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** [0,1) 确定性随机 */
function rnd(str, salt = '') {
  return (hash32(str + '|' + salt) % 100000) / 100000;
}

/** 每个物件占的地面面积（m²）。
 *  26 m² ≈ 5.1m×5.1m 见方时，实测 6045 词铺成 67 个街区、直径 500m，
 *  一次看过去大半个世界是空草地——这就是「简陋」的几何来源。
 *  12 m² ≈ 3.5m×3.5m：仍然点得中、走得过去，但一个街区里能站下两倍多的物件。 */
const AREA_PER_ITEM = 12;

/** 一个街区的默认半径 */
const ZONE_R = 30;

/** 一个街区能放多少件 */
function capacityOf(r) {
  return Math.max(12, Math.round((Math.PI * r * r) / AREA_PER_ITEM));
}

/**
 * 词类 → 街区风格。cx/cz 是这类街区的主中心；词多了会绕着它长。
 * kind 决定子应用里地标与地面材质的样子。
 */
const CLUSTER_DISTRICTS = [
  { cluster: '兽径',   kind: 'beast',   cx: -78, cz: 52,  base: 0.4,  hint: '走兽飞禽' },
  { cluster: '林圃',   kind: 'grove',   cx: -18, cz: 78,  base: 1.1,  hint: '草木' },
  { cluster: '集市',   kind: 'market',  cx: 46,  cz: 74,  base: -0.4, hint: '食物' },
  { cluster: '旧镇',   kind: 'town',    cx: 96,  cz: 22,  base: 0.7,  hint: '屋宇' },
  { cluster: '作坊',   kind: 'workshop',cx: 82,  cz: -44, base: 0.2,  hint: '器物' },
  { cluster: '渡口',   kind: 'dock',    cx: 22,  cz: -80, base: -1.1, hint: '舟车' },
  { cluster: '街市',   kind: 'street',  cx: -44, cz: -70, base: 0.9,  hint: '人物' },
  { cluster: '医馆',   kind: 'clinic',  cx: -92, cz: -16, base: 1.6,  hint: '身体' },
  { cluster: '山野',   kind: 'wild',    cx: 4,   cz: 6,   base: 2.2,  hint: '山川' },
  { cluster: '城镇',   kind: 'city',    cx: 50,  cz: -6,  base: 0.5,  hint: '场所' },
  { cluster: '碑林',   kind: 'stele',   cx: -30, cz: 20,  base: 0.8,  hint: '概念与动作' },
  { cluster: '隐喻塔', kind: 'tower',   cx: 8,   cz: -30, base: 1.4,  hint: '抽象概念的隐喻' },
  { cluster: '关系庭院', kind: 'court', cx: -70, cz: 82,  base: 1.0,  hint: '空间关系' },
  { cluster: '逻辑桥', kind: 'bridge',  cx: 34,  cz: 36,  base: 0.6,  hint: '连接词' },
  { cluster: '色石滩', kind: 'beach',   cx: -96, cz: -56, base: -0.6, hint: '形容词' },
  { cluster: '动作坪', kind: 'action',  cx: 72,  cz: 96,  base: 0.3,  hint: '动词' },
];

const DISTRICT_BY_CLUSTER = new Map(CLUSTER_DISTRICTS.map(d => [d.cluster, d]));

/**
 * 把一个 cluster 的词分到若干街区：第一个用主中心，之后绕着主中心一圈圈长出来。
 * 这样词多的时候世界会长大，而不是把词丢掉。
 */
function layoutDistrict(district, count, r) {
  const cap = capacityOf(r);
  const need = Math.max(1, Math.ceil(count / cap));
  const out = [];
  // 第一个街区就在主中心
  out.push({ name: district.cluster, kind: district.kind, cx: district.cx, cz: district.cz, base: district.base, r, hint: district.hint, cap });
  const ringStep = r * 1.7;
  let placed = 1;
  let ring = 1;
  while (placed < need) {
    // 每一环的街区数 = 6 * ring（六边形式排布），保证互不重叠
    const perRing = 6 * ring;
    for (let i = 0; i < perRing && placed < need; i++) {
      const ang = (i / perRing) * Math.PI * 2 + ring * 0.35;
      const cx = Math.round((district.cx + Math.cos(ang) * ringStep * ring) * 10) / 10;
      const cz = Math.round((district.cz + Math.sin(ang) * ringStep * ring) * 10) / 10;
      out.push({
        name: `${district.cluster}·${ring}-${i + 1}`,
        kind: district.kind, cx, cz,
        base: district.base + (rnd(district.cluster + placed, 'b') - 0.5) * 0.7,
        r, hint: district.hint, cap,
      });
      placed++;
    }
    ring++;
    if (ring > 40) break;   // 安全阀，正常词量远达不到
  }
  return out;
}

/**
 * 生成世界布局。
 * @param {Array} specs buildSpec() 的产物
 * @param {{zoneRadius?:number, seedSalt?:string, maxItems?:number}} opts
 */
function buildWorld(specs, opts = {}) {
  const r = opts.zoneRadius || ZONE_R;
  const salt = opts.seedSalt || 'v510';
  const maxItems = opts.maxItems || 20000;

  // 按 cluster 归拢；tier 靠前的先落地（L2/L3/L4 优先，L1 兜底）
  const byCluster = new Map();
  for (const s of specs) {
    const cluster = DISTRICT_BY_CLUSTER.has(s.cluster) ? s.cluster : '碑林';
    if (!byCluster.has(cluster)) byCluster.set(cluster, []);
    byCluster.get(cluster).push(s);
  }
  for (const arr of byCluster.values()) {
    arr.sort((a, b) => (a.tier < b.tier ? -1 : a.tier > b.tier ? 1 : a.word < b.word ? -1 : 1));
  }

  const zones = [];
  const items = [];

  for (const district of CLUSTER_DISTRICTS) {
    const arr = byCluster.get(district.cluster) || [];
    if (!arr.length) continue;
    const zonesOfDistrict = layoutDistrict(district, arr.length, r);
    let cursor = 0;
    for (const zone of zonesOfDistrict) {
      if (cursor >= arr.length || items.length >= maxItems) break;
      const take = arr.slice(cursor, Math.min(cursor + zone.cap, arr.length));
      cursor += take.length;
      const golden = 2.399963229728653;   // 黄金角，散点均匀不结块
      take.forEach((s, i) => {
        const t = (i + 0.5) / Math.max(1, take.length);
        const ang = i * golden + rnd(s.word, 'a' + salt) * 0.5;
        // 半径从 0.35 起：不要在圆心堆一坨，让物件铺满整片街区
        const rad = zone.r * (0.42 + 0.58 * Math.sqrt(t)) * (0.86 + 0.14 * rnd(s.word, 'r' + salt));
        const x = Math.round((zone.cx + Math.cos(ang) * rad) * 100) / 100;
        const z = Math.round((zone.cz + Math.sin(ang) * rad * 0.94) * 100) / 100;
        items.push({
          id: 'w_' + s.word,
          word: s.word,
          zone: zone.name,
          kind: zone.kind,
          x, z,
          y: null,                      // 子应用按地形采样填
          scale: Math.round((0.85 + rnd(s.word, 's' + salt) * 0.45) * 100) / 100,
          rot: Math.round(rnd(s.word, 'o' + salt) * Math.PI * 2 * 100) / 100,
          spec: s.spec,
          pos: s.pos,
          tier: s.tier,
          concreteness: s.concreteness,
          gloss: s.gloss,
          phonetic: s.phonetic,
          tags: s.tags,
          family: s.family,
        });
      });
      zones.push({
        name: zone.name, kind: zone.kind, cluster: district.cluster,
        x: zone.cx, z: zone.cz, r: zone.r, base: zone.base, hint: zone.hint,
        count: take.length, capacity: zone.cap,
      });
    }
    if (cursor < arr.length) {
      zones[zones.length - 1].overflow = arr.length - cursor;
    }
  }

  const byType = {}, byTier = {}, byKind = {};
  for (const it of items) {
    byType[it.spec.type] = (byType[it.spec.type] || 0) + 1;
    byTier[it.tier] = (byTier[it.tier] || 0) + 1;
    byKind[it.kind] = (byKind[it.kind] || 0) + 1;
  }
  const xs = items.map(i => i.x), zs = items.map(i => i.z);
  const bounds = items.length ? {
    minX: Math.min(...xs), maxX: Math.max(...xs),
    minZ: Math.min(...zs), maxZ: Math.max(...zs),
  } : { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

  return {
    zones,
    items,
    bounds,
    stats: {
      words: items.length,
      zones: zones.length,
      districts: new Set(zones.map(z => z.cluster)).size,
      byType, byTier, byKind,
      truncated: specs.length - items.length,
    },
  };
}

module.exports = {
  AREA_PER_ITEM, ZONE_R, CLUSTER_DISTRICTS, DISTRICT_BY_CLUSTER,
  capacityOf, layoutDistrict, buildWorld, hash32, rnd,
};

/**
 * 把 scripts/palace-spec.cjs 与 palace-world.cjs 内联进 server.js。
 *
 * 原因是硬约束：本项目是「零依赖单文件后端」，所有测试沙箱只拷 server.js，
 * 顶层 require('./scripts/xxx') 会让每个沙箱启动即崩（study-plan-smoke 因此挂死）。
 *
 * 内联后 scripts/*.cjs 仍是「可单测的同一份代码」——由 release-check 断言内联块
 * 与文件内容一致，防止两边漂移。
 */
const fs = require('fs');

const SPEC_FILE = 'scripts/palace-spec.cjs';
const WORLD_FILE = 'scripts/palace-world.cjs';

function stripModule(file) {
  let t = fs.readFileSync(file, 'utf8');
  t = t.replace(/^'use strict';\s*/m, '');
  // 去掉 module.exports 整段
  t = t.replace(/\nmodule\.exports\s*=\s*\{[\s\S]*?\};\s*$/m, '\n');
  return t.trim();
}

const specBody = stripModule(SPEC_FILE);
const worldBody = stripModule(WORLD_FILE);

let server = fs.readFileSync('server.js', 'utf8');

const startMarker = '/* ===== PALACE_ENGINE_INLINE_START ===== */';
const endMarker = '/* ===== PALACE_ENGINE_INLINE_END ===== */';

const block = `${startMarker}
/* 本段由 scripts/palace-spec.cjs 与 scripts/palace-world.cjs 内联而来。
 * 不要在这里单独改逻辑：改那边两份文件，再跑 scripts/inline-palace-engine.cjs 重新生成。
 * release-check 会断言本段与两份文件逐字一致。 */
${specBody}

${worldBody}
${endMarker}`;

// 替换掉旧的 require 两行
const requireLines = `const palaceSpecEngine = require('./scripts/palace-spec.cjs');
const palaceWorldEngine = require('./scripts/palace-world.cjs');`;

// 已经内联过：整体替换块
if (server.includes(startMarker)) {
  const s = server.indexOf(startMarker);
  const e = server.indexOf(endMarker) + endMarker.length;
  server = server.slice(0, s) + block + server.slice(e);
} else {
  if (!server.includes(requireLines)) { console.log('REQUIRE LINES MISS'); process.exit(1); }
  server = server.replace(requireLines, block + `

/** 两个引擎的对外接口（内联后这里补出同名命名空间，调用处不用改） */
const palaceSpecEngine = { buildSpec, parseSenses, parseGloss, pickSense, concretenessOf, nounShapeOf, familyOf, tierOf, VERB_SCENES, ADJ_STATES, PREP_RELATIONS, FAMILY_PREFIXES, CLUSTER_OF };
const palaceWorldEngine = { CLUSTER_DISTRICTS, DISTRICT_BY_CLUSTER, AREA_PER_ITEM, ZONE_R, capacityOf, layoutDistrict, buildWorld, hash32, rnd };`);
}

fs.writeFileSync('server.js', server);
console.log('inlined palaces engines:', specBody.length, '+', worldBody.length, 'chars');

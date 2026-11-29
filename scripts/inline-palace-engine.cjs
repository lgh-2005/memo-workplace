/**
 * 把 scripts/palace-*.cjs 内联进 server.js —— 每个模块包在独立 IIFE 里，
 * 各自带一份伪造的 module / require，因此：
 *   · 模块之间的 require('./palace-spec.cjs') 仍然有效（走 registry）
 *   · 顶层 const 重名不会再撞（SENSE_SPLIT 在 spec 与 semantics 里各有一份）
 *
 * 为什么不简单拼接：这些文件是「可单测的同一份代码」，改它们比改拼接逻辑安全得多。
 * 强行去掉 require 去重会让模块在单测里加载不了（上一版就踩了这个坑）。
 *
 * release-check 断言内联块存在且 server.js 里没有裸 require('./scripts/...')。
 */
const fs = require('fs');

const FILES = [
  ['spec', 'scripts/palace-spec.cjs'],
  ['world', 'scripts/palace-world.cjs'],
  ['semantics', 'scripts/palace-semantics.cjs'],
  ['entity', 'scripts/palace-entity.cjs'],
];

const startMarker = '/* ===== PALACE_ENGINE_INLINE_START ===== */';
const endMarker = '/* ===== PALACE_ENGINE_INLINE_END ===== */';

const NAMESPACES = `
/** 各引擎的对外接口（内联后这里补出同名命名空间，调用处不用改） */
const palaceSpecEngine = __PALACE_MODULES.spec;
const palaceWorldEngine = __PALACE_MODULES.world;
const palaceSemanticEngine = __PALACE_MODULES.semantics;
const palaceEntityEngine = __PALACE_MODULES.entity || null;
`;

let server = fs.readFileSync('server.js', 'utf8');

const available = [];
for (const [key, file] of FILES) {
  if (!fs.existsSync(file)) {
    if (key === 'entity' || key === 'semantics') { console.warn('skip optional', file); continue; }
    console.error('MISSING', file);
    process.exit(1);
  }
  available.push([key, file]);
}

const bodies = available.map(([key, file]) => {
  const body = fs.readFileSync(file, 'utf8');
  // 反引号与 ${ 会破坏外层模板字面量，统一转义后再嵌入
  const safe = body.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return `__PALACE_DEFINE(${JSON.stringify(key)}, \`${safe}\`);`;
}).join('\n');

const block = `${startMarker}
/* 本段由 scripts/inline-palace-engine.cjs 生成，来源：
 *   ${available.map(a => a[1]).join('\n *   ')}
 * 每个模块在独立函数作用域里执行，彼此用 registry 互相 require，因此与直接
 * require() 的行为一致（模块内重名不会互相污染）。改逻辑请改源文件，再重新生成。 */
const __PALACE_MODULES = (() => {
  const registry = {};
  const cache = {};
  function __PALACE_DEFINE(id, src) {
    const mod = { exports: {} };
    const shimRequire = (p) => {
      if (p === './palace-spec.cjs') return cache.spec || (cache.spec = registry.spec);
      if (p === './palace-world.cjs') return cache.world || (cache.world = registry.world);
      if (p === './palace-semantics.cjs') return cache.semantics || (cache.semantics = registry.semantics);
      if (p === './palace-entity.cjs') return cache.entity || (cache.entity = registry.entity);
      throw new Error('inline require miss: ' + p);
    };
    // eslint-disable-next-line no-new-func
    const fn = new Function('module', 'exports', 'require', '"use strict";\\n' + src);
    fn(mod, mod.exports, shimRequire);
    registry[id] = mod.exports;
    return mod.exports;
  }
  ${bodies}
  return registry;
})();
${NAMESPACES}
${endMarker}`;

const s = server.indexOf(startMarker);
if (s >= 0) {
  const e = server.indexOf(endMarker) + endMarker.length;
  const nsEnd = server.indexOf('const PALACE_SCHEMA =', e);
  if (nsEnd < 0) { console.error('NS anchor miss'); process.exit(1); }
  server = server.slice(0, s) + block + '\n\n' + server.slice(nsEnd);
} else {
  const requireLines = `const palaceSpecEngine = require('./scripts/palace-spec.cjs');
const palaceWorldEngine = require('./scripts/palace-world.cjs');`;
  if (!server.includes(requireLines)) { console.error('REQUIRE LINES MISS'); process.exit(1); }
  server = server.replace(requireLines, block);
}

fs.writeFileSync('server.js', server);
console.log('inlined', available.map(a => a[0]).join(','), 'total', block.length, 'chars');
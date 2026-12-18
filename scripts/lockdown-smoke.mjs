#!/usr/bin/env node
/** v5.2.1：单用户收口（关闭注册 + 多用户管理接口下线）与记忆宫殿下线的隔离沙箱回归。 */
import { cp, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('..', import.meta.url));
const sandbox = await mkdtemp(join(tmpdir(), 'workbench-lockdown-'));
const adminSalt = randomBytes(16);
const adminPassword = ['admin', 'password'].join('-');
const user = (id, username, role, salt, password) => ({
  id, username, role,
  salt: salt.toString('hex'),
  hash: scryptSync(password, salt, 64).toString('hex'),
  createdAt: new Date().toISOString(),
  quotas: null,
});
let server;
try {
  await cp(join(root, 'server.js'), join(sandbox, 'server.js'));
  await cp(join(root, 'package.json'), join(sandbox, 'package.json'));
  await cp(join(root, 'public'), join(sandbox, 'public'), { recursive: true });
  await cp(join(root, 'corpus'), join(sandbox, 'corpus'), { recursive: true });
  await writeFile(join(sandbox, 'corpus', 'records.jsonl'), '');
  await writeFile(join(sandbox, 'corpus', 'exams.jsonl'), '');
  await mkdir(join(sandbox, 'data', 'users', 'admin'), { recursive: true });
  await writeFile(join(sandbox, 'data', 'config.json'), JSON.stringify({
    llm: { mock: true, activeId: 'x', providers: [{ id: 'x', name: 'x', baseUrl: '', apiKey: '', model: 'mock' }] },
    autoSync: { enabled: false, minutes: 60 },
    auth: { enabled: true, token: '' },
    multiUser: true,
  }));
  await writeFile(join(sandbox, 'data', 'users.json'), JSON.stringify({
    schemaVersion: 1, nextId: 2,
    users: { admin: user('admin', 'admin', 'admin', adminSalt, adminPassword) },
    invites: [{ code: 'INVITE-LEFTOVER', createdAt: new Date().toISOString() }],
  }));

  const port = 19000 + Math.floor(Math.random() * 500);
  server = spawn(process.execPath, ['server.js'], {
    cwd: sandbox,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), AUTH_RATE_MAX: '500' },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    try { ready = (await fetch(base + '/api/auth/status')).ok; } catch { await delay(100); }
  }
  if (!ready) throw new Error('lockdown sandbox server did not start');

  const request = async (url, opts = {}, cookie = '') => {
    const r = await fetch(base + url, {
      ...opts,
      headers: { ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(opts.headers || {}) },
    });
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = text; }
    return { response: r, status: r.status, body, text, headers: r.headers, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };

  // ① 状态：保留多用户存储（data/users/admin/）但登录形态为单个 admin 账号
  let r = await request('/api/auth/status');
  if (r.status !== 200 || r.body.multiUser !== true || r.body.enabled !== true) throw new Error('auth status contract failed: ' + r.text);

  // ② 既有 admin 用户名+密码登录仍可用
  r = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: adminPassword }) });
  if (r.status !== 200 || !r.cookie) throw new Error('admin username/password login failed: ' + r.status + ' ' + r.text);
  const adminCookie = r.cookie;
  r = await request('/api/auth/status', {}, adminCookie);
  if (r.body.authed !== true || !r.body.me || r.body.me.username !== 'admin' || r.body.me.role !== 'admin') throw new Error('admin session not recognized: ' + r.text);

  // ③ 注册永久关闭：匿名与已登录均 403 REGISTER_DISABLED，且不创建新用户
  const regBody = JSON.stringify({ username: 'intruder', password: 'password123', inviteCode: 'INVITE-LEFTOVER' });
  r = await request('/api/auth/register', { method: 'POST', body: regBody });
  if (r.status !== 403 || r.body.code !== 'REGISTER_DISABLED') throw new Error('anonymous register was not rejected with 403 REGISTER_DISABLED: ' + r.status + ' ' + r.text);
  r = await request('/api/auth/register', { method: 'POST', body: regBody }, adminCookie);
  if (r.status !== 403 || r.body.code !== 'REGISTER_DISABLED') throw new Error('authenticated register was not rejected with 403 REGISTER_DISABLED: ' + r.status + ' ' + r.text);
  r = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'intruder', password: 'password123' }) });
  if (r.status !== 401) throw new Error('closed registration still created an account: ' + r.status);

  // ④ 多用户管理接口全部下线（不再暴露邀请码 / 用户列表 / 迁移）
  for (const [path, method] of [
    ['/api/admin/invites', 'GET'], ['/api/admin/invites', 'POST'],
    ['/api/admin/users', 'GET'], ['/api/admin/users', 'DELETE'],
    ['/api/admin/migrate', 'POST'],
  ]) {
    r = await request(path, { method, body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({}) }, adminCookie);
    if (r.status !== 404) throw new Error(`${method} ${path} should be gone (404), got ${r.status}: ${r.text.slice(0, 120)}`);
  }

  // ⑤ 记忆宫殿下线：/api/palace/* 与 /palace/* 一律 404
  for (const [path, method] of [
    ['/api/palace/state', 'GET'], ['/api/palace/world?zones=x', 'GET'], ['/api/palace/find', 'POST'],
    ['/api/palace/note', 'POST'], ['/api/palace/settle', 'POST'], ['/api/palace/mesh', 'POST'],
  ]) {
    r = await request(path, { method, body: method === 'POST' ? JSON.stringify({}) : undefined }, adminCookie);
    if (r.status !== 404) throw new Error(`removed palace endpoint ${method} ${path} still responds: ${r.status}`);
  }
  for (const path of ['/palace/', '/palace/index.html', '/palace/palace.js', '/palace/world.js']) {
    r = await request(path, {}, adminCookie);
    if (r.status !== 404) throw new Error(`removed palace static asset still served: ${path} -> ${r.status}`);
  }
  if (existsSync(join(sandbox, 'public', 'palace'))) throw new Error('public/palace directory still shipped');

  // ⑥ 安全头回到最严口径：任何路径都不再有 SAMEORIGIN / frame-src
  for (const path of ['/', '/palace/', '/api/auth/status']) {
    const h = (await request(path, {}, adminCookie)).headers;
    if (h.get('x-frame-options') !== 'DENY') throw new Error(`x-frame-options not DENY on ${path}: ${h.get('x-frame-options')}`);
    const csp = h.get('content-security-policy') || '';
    if (!csp.includes("frame-ancestors 'none'")) throw new Error(`frame-ancestors not none on ${path}`);
    if (csp.includes('frame-src')) throw new Error(`frame-src still in CSP on ${path}`);
  }

  // ⑦ 前端入口：无注册标签/表单，无记忆宫殿子页签与 iframe
  r = await request('/index.html');
  if (r.status !== 200) throw new Error('index.html not served: ' + r.status);
  for (const needle of ['loginTabs', 'loginPaneRegister', 'regUsername', 'regInvite', 'palaceSubBtn', 'palacePane', 'palaceFrame', '记忆宫殿', '邀请码']) {
    if (r.text.includes(needle)) throw new Error(`index.html still contains removed entry: ${needle}`);
  }
  if (!r.text.includes('loginUsername') || !r.text.includes('loginPassword') || !r.text.includes('v5.2.1')) throw new Error('index.html missing login form or v5.2.1 marker');
  r = await request('/app.js');
  for (const needle of ['doRegister', '/api/auth/register', 'loginPaneRegister', 'setLoginTab', '/api/palace', 'palace']) {
    if (r.text.includes(needle)) throw new Error(`app.js still contains removed entry: ${needle}`);
  }
  r = await request('/sw.js');
  if (!r.text.includes("'wb-shell-v5.2.1'") || r.text.includes('/palace/')) throw new Error('sw.js cache marker or palace special-case not cleaned');

  // ⑧ 登出后会话失效
  r = await request('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) }, adminCookie);
  if (r.status !== 200) throw new Error('logout failed: ' + r.status);
  r = await request('/api/auth/status', {}, adminCookie);
  if (r.body.authed === true) throw new Error('session still valid after logout');

  console.log('lockdown / palace removal smoke: passed');
} finally {
  if (server) {
    server.kill('SIGTERM');
    await new Promise(resolve => server.once('exit', resolve));
  }
  for (let i = 0; i < 10; i++) {
    try { await rm(sandbox, { recursive: true, force: true }); break; }
    catch (err) { if (err.code !== 'EBUSY' || i === 9) throw err; await delay(100); }
  }
}

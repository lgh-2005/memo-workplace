> v5.2.1（2026-12-18）：**单用户收口 · 下线记忆宫殿**。网站改为单用户使用：保留既有 admin 账号「用户名 + 密码」登录（`data/users/admin/` 与 `config.multiUser=true` 原样保留，无需数据迁移），注册永久关闭——`POST /api/auth/register` 一律 403 `REGISTER_DISABLED`，登录框删除注册标签与表单，一次性邀请码与多用户管理接口（`/api/admin/invites`、`/api/admin/users`、`/api/admin/migrate`）全部下线。**删除记忆宫殿板块**：主站子页签与 iframe、`public/palace/` 3D 子应用、`/api/palace/*` 路由、内联规格书/世界/语义/实体引擎、`palace_*` 脚本与回归套件全部移除；安全头回到最严口径（`X-Frame-Options: DENY`、`frame-ancestors 'none'`，CSP 去掉 `frame-src`）。新增 `scripts/lockdown-smoke.mjs` 隔离回归，`release-check` 96 项、`release-gate` 36 项。无新增依赖、无 schema 迁移。

> v5.2.0（2026-11-29）：**记忆宫殿 · 物件就是单词**。上一版虽然把「一排房间」换成了开放世界，但世界里装的还是**编号 + 空槽位**，用户明确指出方向错了：「我要的是一个开放世界，里面装着我会学到的单词（考研英语一 + 六级），里面存在的物体都对应着能有联想的单词」。本版按记忆宫殿「世界观设计」重做：① **世界里没有编号**——每件物件本身就是一个考纲词（ECDICT ky 考研 ∪ cet6 六级共 **6045** 个词，一个不丢地铺进世界），词刻在物件上；② **实体规格书引擎**（scripts/palace-spec.cjs，纯离线确定性）：先判词性与首义项，再按**具体度**分流——高具体度直接实体化（cattle→牛、axe→斧、shoulder→肩）、中具体度隐喻转译、低具体度符号化；按词性拆成 entity / animation（pour→茶壶倾倒、break→碎了一地的杯子）/ material（wet→滴水的石头、enormous→巨型苹果对比装置）/ relation（under→鹦鹉在钟下方）/ connector（and→发光连接桥）/ billboard（freedom→隐喻塔）六类渲染分支；③ **五级渲染预算 L0–L4** 跟着记忆强度升降（忘 3 次升 L4、掌握度≥3 降回 L1）；④ **世界按物类聚成街区**（兽径 / 林圃 / 集市 / 旧镇 / 作坊 / 渡口 / 街市 / 医馆 / 山野 / 城镇 / 碑林 / 隐喻塔 / 关系庭院 / 逻辑桥 / 色石滩），词多自动长出新街区；⑤ **按街区流式加载 + 视距剔除**（6045 件全量约 1.9MB，不一次塞给浏览器；实测 1400 件可见、2938 件已载）；⑥ 顶部「带我去这个词」直接落到任意考纲词面前；词牌只给最近 10 件挂，避免一屏字墙。**顺带修掉一个真缺陷**：主循环用 Math.min(dt, 0.05) 硬压帧间隔，headless/掉帧时走速被削到 1/4（实测 4 秒只走 6.7m、应为 18m），改为 0.25 上限。palace-smoke.mjs **77 断言**（引擎单测 + 考纲词世界 + 词键联想 + 生图到浮雕 + 真浏览器寻词/行走/点物件/鸟瞰），反向验证 9 项逐一变红。无新增运行时依赖；存档 schema 2→3（槽位键改词键），旧存档自动迁移、联想不丢。

> v5.0.0（2026-11-29）：**记忆宫殿 · 开放世界 + 生图到 3D**。用户指出上一版仍是一间一间房间排开，且没有接入生图管道。本版把几何层重写为**一座连续的谷地**（半径 56 米）：`groundY()` 高度场 + 六个散落地标区域（晨雾渡口 / 旧镇市集 / 石阶山道 / 湖畔书亭 / 松林小径 / 山脊石堆）+ 土路 / 树石散布 / 远山 / 雾与天空，`W A S D` 可任意方向行走、相机贴地。槽位从「房间 + 标签」改为**自由世界坐标（x / z / zone）**，schema 1 旧数据自动迁移（门厅→渡口、客厅→市集…），已放词与联想原样保留；新增「在脚下立编号」（G / 按钮，服务端夹半径 + 拒绝过近）。**接上生图管道**：`POST /api/palace/image` 把学习者自己写的那版联想渲染成图（水墨 / 写实 / 卡通 / 3D 素材四种风格），落 `data/images/<user>/` 并由 `GET /images/*` 提供；`POST /api/palace/mesh` 确认后子应用用图片亮度做顶点位移，生成一块**真正起伏的浮雕网格**立在编号旁（不是贴图平面）。新增鸟瞰地图（M，可点选落点 + 六个区域快捷入口）、V 切换词名显示、HUD 最近编号方向。`palace-smoke.mjs` **58 → 95 断言**（真浏览器：走出 20 米、侧向移动、地形落差、地图落点、立编号、生图→浮雕全程；逐条反向验证 10/10 变红）。无新增运行时依赖。

> v4.9.1（2026-11-28）：本版只改前端交互与门禁，**安全姿态零变化**：iframe 仍只对 `/palace/` 放开同源嵌入（`X-Frame-Options: SAMEORIGIN` + `frame-ancestors 'self'`），其余路径保持 `DENY` / `'none'`；`palace.js` 新增的 `window.__palaceProbe` 是**只读快照**（读相机坐标与面板可见性），不暴露任何写入口、不接收外部输入、不参与业务逻辑，仅供门禁用真实浏览器断言「镜头真的动了」。点编号改为射线拾取、手机轻点地面可行走，均只影响输入处理，不新增任何网络请求或数据出口。
# v4.0.0 安全审计与敏感信息扫描记录

> v4.9.0（2026-11-28）：记忆宫殿的联想文本在子应用里一律走 `textContent` / `createTextNode`，**不拼进 `innerHTML`**；iframe 只允许**同源**嵌入（仅 `/palace/` 路径为 `X-Frame-Options: SAMEORIGIN` + `frame-ancestors 'self'`，其余路径仍 `DENY` / `'none'`，站点不可被第三方嵌），CSP 仅新增 `frame-src 'self'`。子应用请求 `/api/*` 走同源 Cookie（`credentials: same-origin`），未登录由服务端 401 拦截；`palace.json` 只记槽位、词、释义、联想与时间戳，**不记作答原文**（原文在 `learning_attempts`），损坏时改名留档。AI 只出候选、落盘由学习者确认，提示词里显式禁止色情/暴力/政治与真实人物；仍走 `fetchT` 超时护栏，无新增外部请求，未引入任何运行时依赖（three.js 为同源静态文件）。
> v4.8.0（2026-11-28）：学习方法课的作答文本只经 `mdLite` 渲染或走文本节点，**不拼进 `innerHTML` 直接插入**；回合按 `owner` 校验（跨用户拿不到别人的 roundId），过期即 `expired`、未做完不允许结算，避免未完成练习被记成答错；`method_ledger.json` 只记方法名 / 结果 / 耗时 / 词表，**不记作答原文**（原文在 `learning_attempts`），损坏时改名留证而非静默覆盖。无新增外部请求，仍走 `fetchT` 超时护栏，CSP 与静态缓存策略不变。
> v4.7.0（2026-11-28）：`setInkText` 刻意不走 `innerHTML`——状态行里混入的图标记号被逐段还原成元素，其余字符一律走文本节点，服务端错误信息不会被当 HTML 解析；水墨图标为同源静态 PNG（`/icons/ink/`，89 枚），经 `mask-image` 上色，CSP 与静态缓存策略不变；`/api/study/tasks/complete` 对已下线的 `exam_practice` 返回 400。
> v4.4.1（2026-11-27）：新页头图版与 5 张 WebP 均为同源静态资源，CSP 未放宽（仍无 `unsafe-inline` script），快捷面板与设置索引只用 DOM 事件委托。新增交互仍在本地完成，不新增出站请求，用户数据与鉴权口径不变。
> v4.4.0（2026-11-27）：首页词卡随已鉴权的 `/api/dashboard` 返回，沿用每用户隔离与 API `no-store`；只读取本地缓存与 ECDICT，不调用模型。WebP、独立 CSS 为同源静态资源，无 CSP 调整。

> v4.3.1（2026-11-26）：删除 `POST /api/speaking/session` 与 `POST /api/speaking/submit`（两条路由现返回 404），`Permissions-Policy` 由 `camera=(self), microphone=(self), geolocation=()` 收敛为 `camera=(self), geolocation=()`——麦克风权限不再声明，拍照识别所需 `camera` 保留。侧边栏折叠只涉及前端 `class` + `localStorage`，**零内联 `on*`**，CSP 仍 `script-src 'self'`、无 `unsafe-inline`。新增的一次性清理脚本只读写 `data/` 下的 JSON，写前备份、原子写，不引入网络面。

> v4.3.0：`/api/tutor/map` 增 `lesson` / `lesson_turn`，沿用同站鉴权和 64 KiB 请求体限制。回合按用户隔离、空闲 30 分钟过期，修订号和在途锁避免重复判分。模型引用语料须使用候选 ID；验证前不发送译文、参考答案或出处链接。

> v4.2.0 导图接口沿用登录、同站校验、64 KiB 请求体保护及 30 分钟用户隔离回合。大批量词由浏览器分批。模型仅可引用本组词编号和已有语料候选 ID；组题的原文、出处和空缺词由服务端提供，交卷前不返回未遮盖的原句或答案，也不会把未作复测的文章作为延伸链接。

本地预览「v4.2.0」词表悬浮球 + 词群联动（2026-11-24）：**没有新增接口，只扩展 `POST /api/tutor/drill` 的入参**，仍在同一登录闸门、同站 Origin/Referer 校验与 per-user 写串行队列内。输入收敛新增 `normalizeDrillWords`：`words` 数组逐个 trim + 限长 64 + 去重（大小写不敏感）+ 最多 5 个，非数组时回退旧的 `word` 单值，空数组/全空串直接 400——即**客户端不能靠塞一整个词表把一次请求放大**。模型输出侧新增 `normalizeDrillFocus`：`focus` 只保留逐字命中本组词表的值（最多 3 个），**组外词一律丢弃**，防止把易错统计记到无关词上。前端新增的悬浮球与浮层**零内联 `on*`**，全部走 `addEventListener` + 事件委托，CSP 仍 `script-src 'self'`、无 `unsafe-inline`；浮层用 `aria-hidden` / `aria-expanded` 标状态，关闭态 `pointer-events:none` 不可误触。

本地带练预览（2026-11-24）：**新增 1 条写接口**（`POST /api/tutor/drill`），与既有 `/api/*` 同处登录闸门内、同样走 Origin/Referer 同站校验与 per-user 写串行队列；**不放宽任何安全策略**（CSP 仍 `script-src 'self'`，新增答题卡零内联 `on*`，全部走 `#chatMessages` 事件委托）。输入侧做了白名单收敛：`word` ≤64 字符、`stage` 收敛到 0–2、`answer` ≤400 字符、回传的 `task` 经 `normalizeDrillTask` 逐字段校验（类型白名单、题干 ≤600、选项 ≤5 条各 ≤200、选择题少于 2 个选项直接 400），模型输出侧同样二次归一化，**不把上游半截结构透传给前端**。该接口不读文件、不写磁盘、不拼 SQL，仅在内存里读词表与助记笔记，无新增注入面；错误信息只回 `reason` 短码（`no_llm` / `bad_json` / `bad_task` / `llm_error`），不暴露上游响应体。

v4.0.0 定位收缩（2026-11-24）：**删除 8 条路由**（`/api/writing/*` 五条、`/api/unit/*` 三条），**新增 2 条只读接口**（`GET /api/kb/exams`、`GET /api/kb/exam/<id>`，与既有 `/api/kb/*` 同处登录闸门内），**不放宽任何安全策略**（CSP 仍 `script-src 'self'`，无 `unsafe-inline`；写请求仍走 Origin/Referer 同站校验与 per-user 串行队列）。

v3.8.2 静态资源条件请求 + 复制入口 HTTP 降级：**不新增接口、不新增鉴权面、不放宽任何安全策略**。

- **静态资源改条件请求**（`server.js` 新增 `staticFileMeta` / `serveStaticFile`）：`Cache-Control` 由 `no-store` 改为 `no-cache`（**允许存储但强制回源校验**，不是长缓存），新增 `ETag`、`Last-Modified`、`Vary: Accept-Encoding`、`Content-Length`，并支持 `If-None-Match` / `If-Modified-Since` 的 304 与 `HEAD`。
  - **为什么 `no-cache` 不放宽安全面**：响应仍每次回源校验，客户端无法在未验证的情况下复用旧响应；`no-store` 与 `no-cache` 的差别只在于「是否允许把已验证的响应存到本地」，安全性上等价，而 304 能省掉重复传输。
  - **未采用 `max-age` 长缓存**：本项目静态文件名不带内容指纹、版本号靠 `index.html` 内联文本承载，长缓存会让发版后用户停留在旧版（也会让安全修复无法及时送达），故明确排除。
  - **路径穿越防护未改动**：`isWithinDir` 校验仍在进入 `serveStaticFile` 之前执行，且 `serveStaticFile` 只接收已校验的绝对路径，不再自行拼接用户输入。
  - **`Vary: Accept-Encoding` 是正确性要求而非可选优化**：若反代同时存在 gzip/identity 两版响应而响应缺 `Vary`，客户端可能拿到压缩体却按 identity 解码（表现为乱码）。
- **`/api/*` 保持 `no-store` 不变**：`sendJSON` 未改动，前端改完立刻可见这一既有约定（经验总结坑 #3）继续成立；`scripts/static-cache-smoke.mjs` 内含断言锁死此行为，防止「顺手把 API 也改成可缓存」。
- **复制入口 `copyText`（`public/app.js`）**：先试异步 Clipboard API，失败退 `document.execCommand('copy')`。降级路径全程使用**本地临时 DOM 节点**且复制后立即移除，不写入 `localStorage`、不发网络请求；替换选区前保存并在结束后恢复用户原有 `Range`，不改变页面内容。**不涉及任何凭证、Cookie 或会话数据**。
- **错误提示变化**：复制失败提示由「复制失败」改为「复制失败，请长按选中文本手动复制」，避免用户误判为功能损坏而反复点击（不会产生额外请求或写入）。
- **助记图缓存**：`/images/*` 由无缓存头改为 `private, max-age=3600`（`private` 表示仅浏览器可缓存、不允许共享代理缓存），避免多用户环境下图片被中间层跨用户复用。

## v3.8.1 安全审计与敏感信息扫描记录（历史）

v3.8.1 词汇精练请求数收敛（三个修复 + 一处释义来源改造）：**不新增接口、不新增鉴权面、不放宽任何安全策略**，四项改动全部在既有接口内部。

- **前端请求体去重**（`public/app.js` `askAI`）：改为在写入本地历史之前取样 `history`。仅改变发给服务端的 `messages` 组成，**不改变接口契约**（仍为 `POST /api/chat`，仍只接受已登录会话）。附带效果是**减少**每次请求携带的内容（原先每回合多带一份完整用户消息），对上下文预算与潜在提示词注入面都是净减少。
- **输入法 Enter 保护**（`public/app.js` 输入框 keydown）：新增 `e.isComposing` 与 `e.keyCode === 229` 双重判定，并补 `e.preventDefault()` 避免确认候选时触发浏览器默认行为。纯客户端行为修正，无安全面变化。
- **请求在途锁**（`chatInFlight`）：同一页面同时只允许一个 `/api/chat` 在飞，成功与失败都在 `finally` 释放（**不会**因一次异常把会话永久锁死）。这是**收紧**而非放宽：此前同一会话可并发多次上游调用。
- **词表释义改走离线 ECDICT**（`server.js` `ensureGlosses`）：`/api/gloss` 的入参/出参契约不变（`{spellings:[…]}` → `{glosses:{…}}`，仍 `slice(0,60)` 上限）。新增 SQL 全部为 `db.prepare()` **参数化等值查询**，无字符串拼接、无客户端可控的表名/列名，且一律走既有唯一索引 `idx_word` 与 `idx_sw`。**刻意不使用 `COLLATE NOCASE`**——实测该写法会让 SQLite 退化为 77 万行全表扫描（`EXPLAIN QUERY PLAN` 可复现），既是性能问题也可被用作放大攻击面；改为「小写精确 → 去符号 sw 索引 → 规则还原 → lemma 变形表」的索引友好链路。
- **音标归一化的安全性**：`ecdictNormalizePhonetic` 只做**定长字符映射 + 正则替换 + `slice` 截断**，不执行动态代码、不拼接 SQL、不写文件系统；输出上限 60 字符（已包裹斜杠则 64），词库脏数据不会直接透传进 DOM（前端仍经 `esc()` / `mdInline` 渲染）。
- **降级纪律**：`ECDICT_HOME` 未安装或词库损坏时 `ecdictGlossFor` 返回 `null`，`ensureGlosses` 整段回退到 v3.8.0 的 LLM 路径，**不抛错、不阻断学习流程**；回归套件对两条路径都有断言。
- **敏感信息**：本次改动不新增任何密钥、Token、外部端点或配置文件；`data/`、`runtime/` 的既有排除口径不变。`security-audit.mjs --check` 通过。

v3.8.0 真题参考解析：新增的三个接口（`GET /api/exam/analysis/<examId>`、`/api/exam/analysis/unit/<id>`、`/api/exam/analysis/status`）均为**只读**，且与既有 `/api/*` 处于同一登录闸门内，不新增鉴权面。解析数据来自仓库内静态文件（`corpus/exam_analysis/`），**不接受任何客户端写入**；读取时按 `unitId` 白名单（目录索引内已存在的文件名）取用，不拼接任意路径，无路径穿越风险；`status` 接口只返回相对目录名与计数，**不暴露绝对文件系统路径**。响应体上限由单文件大小自然约束（单单元约 5~20KB），索引缓存按目录 mtime 失效、单文件 LRU 上限 120。

v3.8.0 同时修复一处**安全策略与产品实现冲突**导致的功能性缺陷：`script-src 'self'` 下浏览器拦截全部内联 `on*` 事件处理器，真题页原有 17 处内联处理器使「全真演练」交互实际失效。修复方式为**改结构而非放宽策略**——改为 `data-*` 标记 + `document` 级事件委托，CSP 仍为 `script-src 'self'`，**未引入 `unsafe-inline`**，并加回归断言锁死内联处理器数量为 0。

> v3.7.1 增量（仅运行时可用性，不改鉴权面）：服务端 Piper 解释器路径由硬编码 `venv/bin/python` 改为候选列表探测（`venv/bin/python` → `venv/bin/python3` → `venv/Scripts/python.exe`），在 Windows 与 ECS 上共用同一逻辑。`runtime/piper` 属部署产物目录（不进 git、不参与 `data/` 备份、发布/回滚 rsync 显式排除），语音接口沿用既有登录闸门与 500 字符文本上限，不新增出站请求（有道真人音为既有链路）。

v3.7.0 划词助手接入离线英汉词典（ECDICT，MIT）：词库是**只读共享资源**，落在部署产物目录 `runtime/ecdict/`（不进 git、不参与 `data/` 备份与恢复演练，发布/回滚 rsync 显式排除），`server.js` 以 `node:sqlite` 只读连接查询，不新增任何出站请求、不写用户数据、不扩大鉴权面。新增 `GET /api/dict/ecdict`、`/api/dict/ecdict/suggest`、`/api/dict/ecdict/status` 三接口均在同一登录闸门内；查询词长度截断 64 字符，前缀联想 limit 上限 20。词库缺失时返回 503 并优雅降级（前端隐藏释义行，不影响划词其他功能）。与韦氏 `/api/dict/lookup`（需 Key、有出站请求）相互独立，本地词库不替代也不绕过该链路。

v3.6.0 新增外刊刊物数据轨与按考试圈定语料范围：均为**只读检索过滤**（`PUBLICATION_TRACKS` 注册表 + `GET /api/kb/status` 暴露刊物清单 + 考试计划 `corpusTracks` 字段），不新增鉴权面、不写入外部数据；考试计划仍坚持「损坏拒绝覆盖」`STUDY_PLAN_CORRUPT` 契约。中国日报轨数据走既有只读外刊发布源（`managed:external`）。

v3.5.3 将服务端语音运行时（Piper venv + 模型 + 合成缓存）从 `data/` 移到 `runtime/`：它是部署产物，不进 git、不参与 `data/` 备份与恢复演练（避免 venv 符号链接破坏备份校验），发布/回滚脚本显式排除 `runtime/`。不改变鉴权、凭据存储或数据写入权限。延续 v3.5.2 的今日词表快照清理（同步以本次墨墨快照为唯一真源，仅作用于当前用户自己的 `db.json`）与 v3.5.1 的严格「今日」忘记/模糊筛选（只读筛选口径）。

v3.5.0 升级发音朗读：单词改走服务端代理有道真人发音（按内容哈希缓存），句子新增服务端 Piper 神经语音常驻工作进程。两者皆为只读合成音频，不写用户数据；同源 `/api/tts` 已在登录闸门内。CSP 补齐 `media-src` 以允许真人音源。上游仅有一次出站请求（有道），带统一超时护栏。

v3.4.3 仅调整模型服务商配置弹窗的显示、键盘导航和关闭交互；不改变凭据存储、鉴权、上游请求或数据权限。

## v3.3.6 新增接口与语音能力

- `study_plan.json` 通过既有 `ctxFilePath()` 按用户隔离，并已纳入多用户迁移清单、自动备份和备份恢复清单。
- 听说训练使用 15 分钟、按用户绑定的一次性会话；答案由服务端根据会话权威目标评分，成功提交后立即失效。请求长度、训练模式、成绩元数据和耗时均做边界校验。
- `Permissions-Policy` 将 `microphone` 限定为 `(self)`。语音识别仅在浏览器安全上下文并存在 Web Speech API 时启用；HTTP/IP 或不支持的浏览器提供手动输入。口语评分仅比较文本，不声称评估口音或音素。

## 本版审计结果

v3.4.2 修复写请求取消与响应生命周期处理，不改变鉴权、语料权限或用户数据分区；下列 v3.3.6 安全措施继续适用。外刊只读正文缓存优化属于 v3.4.1。

- `scripts/security-audit.mjs --check` 扫描 Git 跟踪及工作树中未忽略的源码和配置，检测私钥、云访问密钥、GitHub Token、Bearer Token 及高置信度明文密钥赋值；匹配时只报告文件、行号和类型，不回显敏感值。
- `scripts/release-gate.mjs` 检查版本标识、必需发布脚本、Git 空白错误，并可用 `--refs` 核对 Gitee/GitHub `master` 提交一致、用 `--online` 调用只读线上健康检查。
- `scripts/online-health.mjs` 只读取认证状态、应用外壳、Manifest、Service Worker 和安全响应头，不调用任何持久化写接口。
- `scripts/backup-restore-drill.mjs` 在隔离临时目录校验 data 备份与恢复逐文件哈希，排除运行时 `data/backups/` 和临时文件，不覆盖源目录。
- 移动端回归分为 Playwright 设备模拟和 Android ADB + Chrome DevTools 真机入口；没有物理设备时报告为 skipped，不伪造真机结果。

## 本版已处理

- 登录与注册接口增加按客户端地址的进程内频控，超过窗口后返回 `429` 和 `Retry-After`。
- 使用 Cookie 会话的 API 写请求校验 `Origin` / `Referer`，跨站浏览器写请求返回 `403 CSRF_ORIGIN`。
- 统一响应增加 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy`、`Permissions-Policy` 和 `Cross-Origin-Opener-Policy`。
- 反向代理使用 HTTPS 时，通过 `HTTPS=1`、`TRUST_PROXY=1` 或 `X-Forwarded-Proto: https` 为会话 Cookie 加 `Secure`。
- `npm test` 在隔离沙箱中验证以上行为，避免测试触碰真实 `data/`。
- 静态文件服务使用 `path.relative` 目录边界校验，路径穿越请求不再依赖字符串前缀判断。
- 响应增加基础 CSP：脚本仅允许同源，图片允许同源/data/blob，禁止被 iframe 嵌入。

## 部署边界

- 进程内频控适合单实例基础防护；公网部署仍应在 Nginx、Cloudflare 或云负载均衡层配置按 IP、路径和并发数限流。
- 生产入口必须使用 HTTPS；Node 应绑定 `127.0.0.1`，由 Nginx/Cloudflare 负责 TLS、访问日志和请求体上限。
- `TRUSTED_ORIGINS` 可配置额外可信 Origin，多个值以逗号分隔；默认只接受当前 `Host` / `X-Forwarded-Host`。
- 发布使用 `scripts/deploy.sh`，回滚使用 `scripts/rollback.sh`，不要直接在服务器执行 `git pull` 覆盖运行时数据。
- 发布脚本还会保留 ECS 上由外刊投递链路维护的 `scripts/pull_external.sh`，该脚本不属于产品代码发布范围。

## 后续审计项

- 多实例部署时将登录频控迁移到共享网关或 Redis。
- 持续检查上传文件类型、管理员接口权限和错误日志脱敏。
- 定期演练 `data/` 备份恢复，并在真实 HTTPS 入口验证 Cookie、Origin 和反代头行为。

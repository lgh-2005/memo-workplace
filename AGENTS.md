# AGENTS.md — memo bench 工作区（英语学习工作台）

> **当前交付版本：v5.2.1 · 单用户收口 · 下线记忆宫殿（2026-12-18）**：① 网站改为单用户使用——保留既有 admin 账号「用户名 + 密码」登录，`data/users/admin/` 存储不变（`config.multiUser=true` 仍用于按用户落盘），注册永久关闭（`POST /api/auth/register` → 403 `REGISTER_DISABLED`），登录遮罩删除注册标签/表单，`/api/admin/invites`、`/api/admin/users`、`/api/admin/migrate` 三条管理接口下线；② **记忆宫殿整链路删除**——`public/palace/`、`scripts/palace-*`、`scripts/inline-palace-engine.cjs`、`/api/palace/*` 八条路由、内联引擎、`palace_mnemonic` 提示词、`palace_practice` 流水、备份中的 `palace.json` 分支、主站子页签与 iframe、`mist.css` palace 样式、SW `/palace/` 特判全部移除；③ 安全头回到最严口径（`X-Frame-Options: DENY`、`frame-ancestors 'none'`、CSP 无 `frame-src`）；④ 新增 `scripts/lockdown-smoke.mjs`，`release-check` 96 项、`release-gate` 36 项、`docs-consistency` 9 项；无新增依赖、无数据迁移。

> **上一交付版本：v4.9.0 · 单词记忆宫殿 · 槽位固定词轮转（2026-11-28）**：借鉴 [memory-palaces/simon-says](https://github.com/memory-palaces/simon-says)（MIT）的骨架但**没有直接搬**——它是 Vite + TypeScript + three.js 的构建型工程、自带 9.2MB GLB 世界、要求先用 Blender 建模导出 `.glb`，且 Pointer Lock / File System Access 在线上 `http://IP`（非安全上下文，实测 `https://` 连不通）直接失效。本版改为**原生重建**：新增 `public/palace/` 独立 3D 子应用（原生 ES 模块 + 本地 vendored `three.module.min.js`，**程序化生成房间几何**、零素材秒开），主站只在「AI 学习」加一个子页、**进入时才挂 iframe，首屏字节零增长**。核心是「**槽位固定、词轮转**」：宫殿只记「这个位置现在放着哪个词」，由记忆引擎决定谁回来复习（8000+ 词对几十个槽位）。**复习结果直接折算进记忆引擎**：again（同时进错题本、10 分钟后再来）/ hard / good，复用 `applyQuizSrsSession`，落 `learning_attempts`（`kind=palace_practice`）。**联想按「AI 给料 + 人拍板」**：AI 只出 3 条候选（词源/谐音/画面），落盘永远是学习者确认或改写后的那一版。新增 `data/palace.json`（进备份恢复清单 + `isPalaceShape` 结构校验 + 损坏改名留档）；**安全头只对 `/palace/` 放开同源内嵌**，其余仍 `DENY` / `frame-ancestors none`。门禁：`release-check` 85 → **96 项**，新增 `scripts/palace-smoke.mjs` **34 断言**并入 `npm test`，`release-gate` 断言 4.9.0。无数据迁移、无新增运行时依赖、无配置项。
>
>
> **当前交付版本：v4.8.0 · 学习方法 · 结果进记忆引擎（2026-11-28）**：AI 学习此前是四套互不通账的入口——微课只做「老师教 → 你复述」，词文成章的自测只标记「已完成」，v4.1.0/v4.2.0 做的 `/api/tutor/drill` 后端还在、前端零调用，练完的结果全部留在页面内存里刷新即散。本版新增「学习方法」子页与**四种方法**：**费曼**（讲给外行听 → 被追问 → 简化重讲）、**苏格拉底**（先给判断 → 被连续反问 → 自己修正）、**对比辨析**（找差别 → 说清差别 → 给一条规则）、**空白回忆**（凭记忆写 → 对照找漏 → 只补缺口）。四者共用同一套回合引擎与服务端权威关卡机（答对才进关、答错留本关换个角度再考、末关才出结果；模型只决定「这一关问什么」，不决定「能不能过」）。**结果统一折算进记忆引擎**：独立答对 → `good`、提示后答对 → `hard`、仍需补教 → `again`（同时进错题本），练完的词明天按 SRS 节奏回到复习队列；结果另落 `learning_attempts`（`kind=method_practice`，报告里与测验分开统计）与新增的 `data/method_ledger.json`（按方法统计独立答对率 / 覆盖词数，**不记作答原文**），账本已进备份恢复清单并带结构校验。四套提示词都进 `DEFAULT_PROMPTS`（设置页可改）。门禁：`release-check` 75 → **85 项**（9 条新契约，逐条反向验证 **9/9 变红**），新增 `scripts/method-smoke.mjs` **34 断言**并入 `npm test`，`release-gate` 断言 4.8.0。无数据迁移（新文件按需创建）、无新增依赖、无配置项。
>
> **当前交付版本：v4.7.0 · 图标全站清空（2026-11-28）**：v4.6.0 只换了导航与卡片标题的图标，按钮、节标题、状态行、toast、划词卡、题型标签里仍是系统 emoji。本版新增 52 枚水墨母版（人像 / 锁 / 门 / 怀表 / 罗盘 / 瓢虫 / 骰子 / 眼睛 / 四态人脸 / 头脑 / 天平 / 扫帚…），**图标族 36 → 89 枚**；新增 `setInkText()` / `inkFragment()`——只识别水墨图标记号、其余字符一律走文本节点（不用 `innerHTML`，状态文本不会被当 HTML 解析），`app.js` 100+ 处状态行与 `toast()` 全部改走它；口音下拉国旗改纯文字，日志勾叉伪元素改 mask 图标，`server.js` 任务 `icon` 字段改图标名。门禁：`release-check` 68 → **75 项**（7 条新契约，逐条反向验证 6/6 变红），`release-gate` 断言 4.7.0，`mobile-device-check` 48 项。无数据迁移、无新增依赖、无配置项。
>
> **当前交付版本：v4.6.0 · 水墨图标 · 去小字（2026-11-28）**：本版三件事。① **删掉没有意义的解释性小字**：页头副标题、分区小标签、卡片下 `.hint` 说明、标题括号注释与 22 个「ℹ️ 说明」折叠块全部移除，只保留随状态变化的动态节点（今日任务进度、今日一词来源、考试计划摘要、语料详情元信息、初始化提示）与登录卡提示，正文只留标题与操作控件。② **系统小图标换成生图水墨图标族**：36 枚水墨笔触母版（山峦 / 笔砚 / 答题纸 / 书卷 / 笔记 / 卷轴 / 齿轮 / 朱印…）去底裁切为 96px 透明 PNG，以 `mask-image` 上色、昼夜共用一套；桌面胶囊导航、手机底栏与「更多」抽屉、日志页签、卡片标题、常用按钮与词源胶囊统一换装，并并入 Service Worker 外壳缓存。③ **今日任务去掉「真题训练」**：站点没有真题训练面，任务项与勾选接口一并下线（只剩今日词汇 / 到期与错题复习），`/api/study/tasks/complete` 对 `exam_practice` 返回 400。门禁：`release-check` 62 → **68 项**，`release-gate` 断言 4.6.0，`study-plan-smoke` 增加「真题训练任务必须不存在 + 勾选 400」，`frontend-refinement-smoke` 改为「今日任务 2 项 + 错题复习跳转」，`mobile-device-check` 48 项。无数据迁移、无新增依赖、无配置项。
>
> **v4.5.0 历史口径 · 晨雾单界面（2026-11-27）**：本版把设置里「横列分区索引 + 竖排折叠列表」两份重复结构收成一份——只保留一行横列分区，点哪项只显示哪个分区（发音与朗读 / 模型服务 / 墨墨连接 / 登录与安全 / 同步与备份 / 高级自定义 / 同步记录），删除「全部展开 / 收起」，分区记忆在本设备；界面风格只保留晨雾，经典 / 街机 / 波普 / 四套像素风格的按钮、`applyStyle(t)` 切换与全部 `[data-style="…"]` 旧主题 CSS 一并删除（`style.css` 约 178KB → 140KB），旧设备 `localStorage['wb-style']` 自动清除并固定 mist；站点图标改为晨雾「词」朱印（生图纸底母版 + 楷体印章），重出 `favicon.ico`（16/32/48）、`favicon.svg` 与 120–512px、maskable 全套 PWA 图标；设置备份列表改为两列卡片行，去掉与分区标题重复的卡片标题。门禁：`release-check` 59 → **62 项**，`release-gate` 版本断言 4.5.0，`frontend-refinement-smoke` 改测「晨雾唯一风格 + 设置单面板 + 旧偏好迁移」，`mobile-device-check` 48 项，`npm test` 退出码 0。无数据迁移、无新增依赖、无配置项。
>
> **v4.4.1 历史口径 · 晨雾全站（2026-11-27）**：v4.4.0 的晨雾版式只覆盖「今日学习」，其余版块仍是旧版机械排布，且首页「今日任务进度」票据用负边距浮在 hero 上、实测与其他版块重叠。本版①把 hero 与任务票据合成同一张卡片（票据作为卡片底条，1440→320 共 11 个宽度 × 昼夜双主题实测零交叠）；②把晨雾铺到全部七个版块：测验 / 语料库 / 助记库 / 设置 / 日志新增图版页头（新增 5 张 WebP 生图、重绘微课与报告配图），卡片、胶囊、表单、列表、分页、空状态、日志条目统一为纸面语言，暗色主题逐项适配；③交互新增 Ctrl/⌘+K 快捷面板（7 页 + 7 动作）、Alt+1…7 直达、`/` 聚焦搜索、←/→ 换今日一词，任务票据三格改为按钮可直入任务，设置新增分区索引与一键展开/收起；④动效收敛为静默层（山雾呼吸 19s/27s、页签 0.24s 淡入、条目渐显、进度过渡），受 `prefers-reduced-motion` 全部关闭；⑤测验答错时同时点亮正确项，移动端所有按钮/胶囊按 44px 触控契约兜底（含手机横屏 915px）。无数据迁移、无新增依赖、无配置项。
>
> **v4.4.0 历史口径 · 晨雾界面（2026-11-27）**：默认采用暖纸色、砖红与昼夜山景；桌面使用顶部胶囊导航，手机保留底部高频导航和「更多」。今日任务票据与真实任务共用进度，打开任务不会改变完成状态；个人词卡从当前用户的今日词或顽固词取词，只用缓存和离线 ECDICT 释义。保留可缩放词汇微课、固定样课、语料、复练和分来源报告；旧风格可从设置切回。无数据迁移、无新增依赖。

> **v4.3.1 历史口径 · 删除听说训练、移除桌面安装入口、侧边栏可折叠（2026-11-26）**。① 听说训练整链路下线（页签 / 手机端「更多」/ 页面与样式 / `/api/speaking/*` 两条路由 / 今日任务两项 / 报告题型过滤两项 / `Permissions-Policy` 的 `microphone`），导航 8 → 7 项。② 设置里「安装到桌面」卡片与一键安装逻辑移除，manifest 与 Service Worker 保留。③ 左侧边栏可折叠为 64px 图标窄栏（只留 emoji + `title` 提示，分组标题变分隔线，底部工具竖排），状态存 `localStorage['wb-sidebar-collapsed']`；手机端侧栏仍隐藏。④ 新增 `scripts/purge-speaking-attempts.mjs` 清理历史 `listening/speaking` 流水与任务勾选（默认 dry-run，`--apply` 才写盘并留备份）。门禁：`release-check` 43 → **50 项**，`release-gate` 版本断言升 4.3.1；`frontend-refinement-smoke` 新增折叠回归，`mobile-device-check` 页签同步 7 项。
>
> **v4.3.0 历史口径（2026-11-25）**：悬浮词表 → 熟悉度初筛 → AI 按具体学习目标分组 → 老师示范 → 跟着辨别 → 合上讲解回想 → 换语境验证。保留不限总量勾选、全选筛选结果、可缩放导图和大纲。讲解和补教挂在对应作答节点下。

> **本文件是「memo bench」这个新工作区的唯一工作手册。** 承接自 `D:\ai\opencode\momo`（opencode 工作区，含旧 AGENTS.md 与《版本号经历.md》），本工作区从 v3.7.0 / `4c2436f` 起独立开发。
>
> **工作区根 = 仓库根**：`D:\ai\opencode\momo\english-workbench`（v3.7.x 时代的 `D:\ai\dsh\cli\memo bench` 已分叉为历史副本；发布一律以 Gitee `master` 为准）。
> 当前版本口径：**v5.0.0**（2026-11-29）。Gitee `master` 为发布源，GitHub `origin` 为镜像/CI，ECS 用 `scripts/deploy.sh` / `rollback.sh` 发布与回滚。

---

## 0. 一句话

个人考研英语 / 六级英语学习系统：「墨墨背单词同步 + AI 教练互动 + 真题语料注入 + 助记推送墨墨」。
纯 Node 单文件后端（`server.js`，零第三方运行时依赖）+ 原生 JS 单页前端（`public/`），已上线阿里云 ECS。

---

## 1. 工作区布局（本仓库根 = 应用根）

| 路径 | 职责 | 是否入库 |
|------|------|---------|
| `server.js` | **全后端**，约 51 万字符单文件，`http` 原生 | ✅ |
| `public/` | `index.html` + `app.js` + `style.css` + PWA 图标/Manifest/SW | ✅ |
| `scripts/` | 测试入口、发布/回滚、门禁、各类 smoke（`.mjs`/`.sh`） | ✅ |
| `corpus_tools/` | 真题/语料 Python 解析器 | ✅ |
| `corpus/` | 运行时语料：`exams.jsonl`（真题）、`records.jsonl`、`external/`（外刊 release） | `exams/records` ✅；`external/` ❌ |
| `corpus/exam_analysis/` | **真题参考解析**（701 单元 JSON，v3.8.0） | ✅ 随代码入库 |
| `data/` | **用户数据 + 密钥**（db/config/answers/learning_attempts/quiz_srs/backups…） | ❌ |
| `runtime/` | 部署产物：`ecdict/`（离线词典）、`tts/`（Piper + 缓存） | ❌ |
| `.workbuddy/` | 本地 E2E 套件（67 个 `test_*.js` + 调试残渣） | ❌ |
| `node_modules/` | 仅 devDependency `playwright` | ❌ |

**已剥离的源工作区内容**：`english-corpus/`（独立语料管线）、`importer/`（导入工程，`kb.dir` 可再指向）、`zhen/`（真题原始 PDF）。三者未迁入，需要时单独往这里放。

---

## 2. 架构

- **后端** `server.js`（Node ≥22，零依赖）：
  - API 全走 `/api/*`。
  - 持久化：`data/db.json`、`chat_sessions.json`、`config.json`、`learning_attempts.json`（上限 20000，tmp+rename 原子写）、`quiz_srs.json`、`quiz_session.json`、`essays.json`、`llm_usage.json`（按北京自然日聚合，保留 120 天）。
  - **多用户**：用户级文件全部经 `ctxFilePath()` 落 `data/users/<id>/`；`data/users.json` 注册表 + `data/sessions.json` 会话；`enqueueUserWrite` 每用户写串行队列。
  - `data/backups/` 自动备份（启动 + 每 6h，保留 10 份）。
  - 墨墨频控、云词库缓存、自动同步定时器**均按用户隔离**（`mmLimiter` / `notepadCaches` / `autoTimers` 三张 Map）。
  - **出站 fetch 统一护栏**：必须走 `fetchT(url, opts, timeoutMs)`，禁止裸 `fetch`（无超时会毒死 per-user 写队列）。
- **前端** `public/`：原生单页多 Tab，晨雾单一界面 × 昼夜（v4.5.0 起旧风格下线），移动端金刚导航 + BottomSheet，PWA 可安装。
- **离线词典**：`node:sqlite` 只读 `runtime/ecdict/ecdict.db`（770,611 词条）+ `lemma.db`（184,486 变形映射）。`ECDICT_HOME` 可覆盖路径；词库缺失返回 503 优雅降级。
- **启动**：`node server.js`（`PORT=5178`，`HOST` 默认 `127.0.0.1`，云上设 `0.0.0.0`）。本工作区默认端口 **5178**。

---

## 3. 关键约定（红线，改动前必读）

- **正文渲染**：所有段落首行缩进 2em；所有文本统一走详情渲染函数，**不许裸 `esc()` 直出**；长难句弹层 `.st-sentence` 同样 2em，不得用 `text-indent:0` 绕过。
- **触控契约**：移动端交互控件最小触控高度 **≥44px**。
- **试卷结构还原**：完形/翻译挖空与划线句用 `〖N〗`（`〖/N〗` 表结束）；Part B 答题框独立成段；作文拆 Part A / Part B。
- **助记/词义/例句**：遵循现有 markdown 组件（`mdInline` / `mdLite`），勿另起炉灶。
- **Max Tokens 不设工程钳制**（用户决策）：不做截断、不省 token；预设不内置 `max_tokens`；仅防 0/负数。
- **思考参数单一来源**：`reasoning_effort` 只能来自用户「服务商档案 → 思考强度滑块」（`off/minimal/low/medium/high/xhigh/max`）。**严禁任何功能代码注入 `thinking` / `reasoning` / `enable_thinking`**；`off` 档需 `reasoning_effort:none` + `enable_thinking:false` 双参数。`_jsonMode`（`response_format`）属结构规范，不受此限。
- **AI 一律可降级**：LLM 不可用时必须优雅降级到确定性兜底，不得阻断主流程。
- **版本号**：改动需同步 `package.json` `version` + `public/index.html` 版本标识 + 《版本号经历.md》（`public/sw.js` 的缓存名一并升）。
- **零第三方运行时依赖**：后端不得引入 npm 运行时包（`playwright` 仅测试用）。

---

## 4. 开发与验证流程

1. `node --check server.js` 与 `node --check public/app.js` **必须 0 错误**（`npm run test:syntax` 一并查 `sw.js`）。
2. **改动必须 grep/assert 验证真实落盘**——本环境有「工具假成功」前科，不要只信编辑工具返回值。
3. 涉及真实数据改动：先备份到 `data/backups/`，注意 JSON 原子结构。
4. **验收硬门槛**（全部退出码 0）：
   - `npm test`（隔离沙箱，含 ECDICT 词库回归）
   - `npm run test:syntax`
   - `npm run test:release`（31 项）
   - `npm run test:ops`（release-gate 26 项）
   - `npm run test:mobile`（48 项，Playwright 模拟）
   - 或一把梭 `npm run test:all`
5. **E2E 套件**：`.workbuddy/test_*.js` 可直接 `node` 跑；进程收口统一用 `_test_util.js` 的 `stopServer` / `cleanupSandbox`，脚本以 `process.exitCode` 退出。
   - 已知既有失败（文档记载，非回归）：`test_v212.js`、`test_v212_ui.js`（依赖已删除的 AI 审读）、`test_v220_ui`、`test_hl.js`、`test_v117*` 等 v1.x 遗留调试脚本。

---

## 5. Git、部署与数据红线

### 5.1 远程源

| remote | 地址 | 用途 |
|--------|------|------|
| `gitee` | `https://gitee.com/lgh-2005/memo-workplace.git` | **主力主干，日常只推这里** |
| `origin` | `https://github.com/lgh-2005/memo-workplace.git` | GitHub 镜像 / Actions CI，网络不佳不强求 |
| `src-copy` | `D:/ai/opencode/momo/english-workbench` | **本地源仓库**（只读回源用，勿推） |

- Windows 凭据管理器已存 `git:https://gitee.com`（用户 `lgh-2005`）。
- **本仓库已设 `core.autocrlf=false`**：工作树与源工作树逐字节一致。新克隆若出现全文件 `M`，先查这条。

### 5.2 ECS

- 阿里云 ECS `121.43.177.191`，路径 `/opt/workbench`，systemd `workbench.service`（5178，绑 127.0.0.1，前置 Nginx + Cloudflare HTTPS）。
- 服务器 `origin` 指向 Gitee；Gitee 令牌已持久化 `/root/.git-credentials`（600）。
- 线上**多用户已启用**（`config.multiUser=true`，admin 密码沿用原 Token，原数据已迁入 `data/users/admin/`）。

### 5.3 ⚠️ 数据红线

- 服务器上 `corpus/exams.jsonl` 与 `corpus/records.jsonl` 是**进程可写**文件且长期处于 modified 状态。
- **禁止** `git checkout .` / `git reset --hard` / 直接 `git pull`（会冲掉或冲突线上题库）。
- 标准流程：**先 `tar` 备份 `data/`** → `git fetch origin master` → `git checkout origin/master -- <产品文件>` → `git merge origin/master --ff-only` → 重启服务 → curl 只读验证。

### 5.4 发布流程

本地门禁全绿 → `git push gitee master` → ECS 备份 data + 拉取 + `sudo systemctl restart workbench` → `online-health` 只读验证。

**外刊语料不进 Git**：香港 VPS 夜间增量构建 release → ECS cron `scripts/pull_external.sh` rsync + sha256 核对 + 原子替换，服务端按 mtime 热重载。产品代码发布与外刊数据更新**相互独立**。

### 5.5 ⚠️ ECS SSH 连接纪律（2026-10-25 实测定位，必须遵守）

**症状**：SSH 间歇性失败，报 `kex_exchange_identification: write: Connection timed out` 或 `banner exchange: Connection timed out`——**TCP 能连上，但服务端不回握手**。Web 站始终正常（80/443 不受影响）。

**根因（已排除 fail2ban，确证为 ufw 限速）**：ECS 上 22 端口是 `ufw limit` 而非 `ufw allow`：

```
ufw-user-limit  tcp dpt:22 ctstate NEW recent: UPDATE seconds: 30 hit_count: 6 name: DEFAULT
```

即**同一源 IP 在 30 秒内新建 >6 条 SSH 连接即触发限速丢弃**。每个 `ssh` 调用都是一条新连接，所以「重试 8 次 / 间隔 12 秒」这类循环必然在 30 秒内超 6 条而自我触发限速。**越重试越连不上，这是自伤，不是网络问题。**

佐证（当时实测）：服务器 load 0.03、内存 684MB/1608MB、conntrack 53/65536、已运行 83 天；`fail2ban-client status sshd` 显示 **Currently banned: 0**（历史累计 4 次均已解封）；`/var/log/auth.log` 里本机记录全部是 `Accepted publickey` + `disconnected by user`，**登录从未失败**。

**执行纪律**：

1. **一次 SSH 会话内批量执行**：把多条命令写进一个远端脚本，`scp` 上去后单次 `ssh ... "bash /tmp/xxx.sh"` 跑完。不要用"一条命令一次 ssh"的方式连续探测。
2. **禁止密集重试循环**：重试间隔 **≥40 秒**；单批次内连续失败 3 次即停下等待，不要 10 秒一次地刷。
3. **探测与执行分离**：需要判断 SSH 是否可用时，用**一次**带 `ConnectTimeout=15` 的连接验证，不要用 `Test-NetConnection` 连刷（它也会新建连接）。注意 `Test-NetConnection` 对 22 端口的 False 结果**不可信**（实测出现过 False 但紧接着 ssh 成功）。
4. **Windows 上无 ControlMaster**：`ssh -o ControlMaster=yes` 报 `getsockname failed: Not a socket`，不要指望连接复用。批量脚本是唯一可行的省连接手段。
5. **批量脚本必须 LF 换行**：Windows 写出的 `.sh` 若带 CRLF，远端会报 `$'\r': command not found`。用 `writeFile` 写脚本时显式把 CRLF 归一为 LF，或远端用 `tr -d '\r'` 过滤。
6. **PowerShell 调 ssh 的插值陷阱**：命令串里含 `$(...)`、花括号变量、`PIPESTATUS` 之类写法会被 pwsh 提前求值——`$(date -u ...)` 会变成 `Get-Date -u` 报错，循环变量插值会抛 ReferenceError。**把远端脚本写成文件再 `scp` + `ssh` 执行**，不要双引号内联 bash 语法。

**不要做的事**：不要为了图方便把 `ufw limit 22` 改成 `ufw allow 22`——`lastb` 显示每小时都有大量 SSH 爆破尝试（zhang/hbase/sssd/ww 等），这条限速是有效的防护。也不要把自己 IP 加白名单，本机出口 IP 会变（本次为 `171.88.96.248`），白名单不可靠。

**部署时的正确做法**：`scripts/deploy.sh` 在服务器上单次执行，本身只占 1 条连接；只要不在外面套重试循环、不用「探活-执行」两条连接，就不会触发限速。

---

## 6. 当前状态（v4.9.0，2026-11-28）

- **v4.8.0 发布确认（北京时间 2026-11-28 19:40）**：Gitee / GitHub `master` 与 `v4.8.0` 标签均指向 `82ff7655349d8b04b2595e24cf2cb1de2ab7b2ee`；[CI Node 22/24](https://github.com/lgh-2005/memo-workplace/actions/runs/46141250649) completed/success。ECS `/opt/workbench` HEAD = `82ff765`，`workbench.service` **active**，公网 `online-health --url http://121.43.177.191 --expected-version 4.8.0` **5/5**；线上 `v4.8.0` 版本标识 **3 处**、`v4.7.0` 0 处、`sw.js` = `wb-shell-v4.8.0`、`package.json` = 4.8.0；`/api/method/list|effect|start` 未登录一律 401（路由存在且受保护）；方法页浏览器实测 **30/30**：四套方法卡片、8/8 图标带 mask、7 种不同 mask 文件（brain/book/chat/compass/scale/scroll/play，不再是同一张 card.png）、零残留 emoji、零字面图标标记、无 JS 错误。部署前备份 `data_backup_v480_20261128-113554.tar.gz`（1.9M）；代码快照 `.releases/20261128-113554-pre-v480`。**本次 deploy.sh 的双仓门禁因 ECS 侧 `github.com` 被 DNS 解析到 `57.155.223.240` 而 3 项失败**（`api.github.com` 正常、Gitee 正常），与 §6 记载的既有条件一致；按 v3.3.5 / v3.3.6 / v3.5.3 / v4.4.1 同一处置方式完成等效安全部署（本地双仓 SHA 一致 + CI 成功 + 先备份 data + 只应用产品文件 + rsync 排除运行时 + 重启 + 健康检查）。运行时 `corpus/records.jsonl` 未被覆盖（仍 `M`，符合预期）；`data/method_ledger.json` 尚未生成（按需创建，符合预期）。
- **v4.5.0 · 晨雾单界面（2026-11-27）**：① **设置去冗余**：只保留一行横列分区导航（发音与朗读 / 模型服务 / 墨墨连接 / 登录与安全 / 同步与备份 / 高级自定义 / 同步记录），点哪项只显示哪个分区，删除竖排折叠列表、「全部展开 / 收起」与重复卡片标题；活动分区记在本设备。② **只留晨雾**：经典 / 街机 / 波普 / 四套像素风格的入口、`applyStyle(t)` 与全部 `[data-style="…"]` 旧主题 CSS 删除（`style.css` 约 178KB → 140KB），旧 `localStorage['wb-style']` 自动清除。③ **朱印图标**：生图纸底 + 楷体「词」印，重出 `favicon.ico`（16/32/48）、`favicon.svg` 与 120–512px、maskable 全套。④ **门禁**：`release-check` 59 → **62 项**，`release-gate` 断言 4.5.0，`frontend-refinement-smoke` 改测「晨雾唯一风格 + 设置单面板 + 旧偏好迁移」，`mobile-device-check` 48 项，`npm test` 退出码 0。无数据迁移、无新增依赖。
- **v4.6.0 发布确认（北京时间 2026-11-28 10:21）**：阿里云 ECS `/opt/workbench` HEAD = `3389952`，Gitee / GitHub `master` 与 `v4.6.0` 标签在发布时同名；部署前备份 `data_backup_v450_20261128-022121.tar.gz`，恢复演练通过；`workbench.service` 为 `active`，公网 `online-health --expected-version 4.6.0` **5/5**；线上 `v4.6.0` 版本标识 3 处、`hint-fold` 0 处、`styleGrid` 0 处、`exam_practice` 0 处；`/icons/ink/` 37 张 PNG 与 `mist.css`（75 条 ink 规则）全部 200，`sw.js` 已含 `icons/ink/sun.png`；[CI](https://github.com/lgh-2005/memo-workplace/actions/runs/46096960572) Node 22/24 通过。
- **v4.5.0 发布确认（北京时间 2026-11-27 22:37）**：ECS `/opt/workbench` HEAD = `6505335`，Gitee / GitHub `master` 与 `v4.5.0` 标签在发布时同名；部署前备份 `data_backup_v441_20261127-143719.tar.gz`，恢复演练通过；`workbench.service` active，公网 5/5，线上旧风格 CSS 0 处、设置 9 个单分区、图标资源全部 200；[CI](https://github.com/lgh-2005/memo-workplace/actions/runs/46016565179) 通过。

- **v4.4.1 · 晨雾全站（2026-11-27）**：① **修掉重叠**：v4.4.0 的 `.mist-ticket` 用 `margin:-33px 18px 14px` 浮在 hero 底部，DOM 探针实测与首屏 hero 板块交叠 33px；现改为票据内嵌 hero（`border-top` 分隔、占满宽度、无负边距），11 个宽度 × 昼夜两主题的覆盖探针结果为空。② **七个版块统一**：新增 `mist-band-quiz / -kb / -notes / -settings / -logs` 页头（图版 + 左侧渐隐 + 短文案）；卡片、胶囊、输入/下拉、分页、徽标、空状态、日志条目、笔记卡片、语料条目全部改为晨雾纸面语言，暗色主题逐项适配。③ **生图**：测验（雾湖木桌 · 空白卡与朱笔）、语料库（雾光书架 · 砖红书）、助记库（石案笔记本与钢笔）、设置（黄铜台灯与晨雾窗）、空状态墨绘（书页墨雾 + 朱砂小印）5 张新图；微课入口重绘为「三枚相偎的溪石」，学习报告页头重绘为暮色山脊。全部 WebP（约 20–80KB/张）并入 PWA 外壳缓存。④ **交互**：`Ctrl/⌘+K` 快捷面板（↑↓/Enter/Esc + 模糊过滤）、`Alt+1…7` 直达页签、`/` 聚焦当前页搜索、`←/→` 换今日一词；票据三格改按钮（点一格直入任务）；设置分区索引（滚动高亮 + 一键展开/收起）。⑤ **可读性/契约**：测验答错时同时点亮正确项；触屏设备一律 ≥44px（用 `(pointer: coarse)` 兜住手机横屏 915px），长胶囊墙改单行横滑；空状态只命中「纯空状态块」，不污染 `.acc-bar.empty` 等数据元素。⑥ **门禁**：`release-check` 50 → **59 项**（新增 8 条 v4.4.1 契约）；`release-gate` 版本断言 4.4.1；`frontend-refinement-smoke` 10 组全过、`mobile-device-check` 48 项全过、`npm test` 退出码 0。
- **v4.4.1 发布确认（北京时间 2026-11-27 14:27）**：阿里云 ECS 已升级到 v4.4.1，`/opt/workbench` HEAD = `310d570`（`982c43c` 全站版式 + `310d570` 登录遮罩）。Gitee / GitHub 的 `master` 与 `v4.4.1` 标签均对应 `310d570`。部署前备份 `data/backups/data_backup_v441_<stamp>.tar.gz` 与代码快照 `.releases/<stamp>-pre-v441-src.tar.gz`；**运行时 **`corpus/records.jsonl` / `corpus/exams.jsonl` / `corpus/external`** 未被覆盖**（ECS 上 `git status` 仍显示 `M corpus/records.jsonl`，符合预期）。`workbench.service` 重启后 `active`。公网 `online-health --expected-version 4.4.1` **5/5**；5 张新 WebP 与 `mist.css` 线上均 200；Playwright 实测线上（登录前）`data-style=mist`、登录卡 `border-radius:20px` + 纸纹 + 暖色径向渐变、「进入工作台」按钮 46px；本地 / 线上双端 DOM 探针均 **overlap=0**，四个版块页头图版全部加载。
- **v4.4.0 · 晨雾界面（2026-11-27）**：默认采用暖纸色、砖红与昼夜山景；桌面使用顶部胶囊导航，手机保留底部高频导航和「更多」。今日任务票据与真实任务共用进度，打开任务不会改变完成状态；个人词卡从当前用户的今日词或顽固词取词，只用缓存和离线 ECDICT 释义。保留可缩放词汇微课、固定样课、语料、复练和分来源报告；旧风格可从设置切回。无数据迁移、无新增依赖。
- **发布确认（北京时间 2026-11-27 10:42）**。阿里云 ECS 已升级到 v4.4.0。Gitee 与 GitHub 的 `v4.4.0` 标签对应 `3de0311ba0c6a6ba12f1e7b41d093a8f400060ec`，该提交的 [Node 22/24 CI](https://github.com/lgh-2005/memo-workplace/actions/runs/45929181748) 全部通过。部署前备份 `data_backup_v431_20261127-024235.tar.gz`，恢复演练通过。公网 IP 健康检查 5/5，晨雾 CSS 和 6 张 WebP 均可读取。

- **v4.3.1 删除听说训练**：导航 8 → 7 项（今日学习 / AI 学习 / 测验 / 语料库 / 助记库 / 学习报告 / 设置）；`#tab-speaking` 页面、`.speech-*` 样式、`/api/speaking/session|submit`、今日任务 `listening`/`speaking`、报告题型过滤两项、`Permissions-Policy` 的 `microphone` 全部移除（`camera` 保留给拍照识别）。`study-plan-smoke` 改为断言「已删接口 404 / 任务无听说项 / 无麦克风权限」。
- **v4.3.1 移除设置里的「安装到桌面」**：`#installSection`、`pwaInitInstall`、`beforeinstallprompt` 拦截与安装引导删除；`pwaRegisterSW()` 与 manifest 保留，浏览器菜单仍可安装。
- **v4.3.1 侧边栏可折叠**：`#sidebarToggle` 与版本号同行；折叠为 64px 图标窄栏（`.tab-text` 隐藏、`.tab-group-label` 变分隔线、底部工具竖排、同步徽标只留圆点），状态存 `localStorage['wb-sidebar-collapsed']`；`frontend-refinement-smoke` 覆盖「折叠 64px → 刷新保持 → 展开复原」。
- **v4.3.1 数据清理**：`scripts/purge-speaking-attempts.mjs`（`npm run purge:speaking`），默认 dry-run，`--apply` 写盘前留 `<file>.bak-speaking-<stamp>`，幂等、原子写；清 `learning_attempts.json` 的 `listening/speaking` 与 `study_plan.json` 的对应任务勾选。
- **发布确认（北京时间 2026-11-26 10:53）**：ECS 从 v4.3.0 更新至 v4.3.1；Gitee / GitHub `master` 与 `v4.3.1` 标签均对应提交 `d960aaf000a0d6b3737d14a87b4ddc46e6761b58`；[Node 22/24 CI](https://github.com/lgh-2005/memo-workplace/actions/runs/45744797984) 通过。部署前备份 `data_backup_v430_20261126-025316.tar.gz`（恢复演练通过）；听说流水清理跑过 dry-run + apply，实测 **0 条**（线上本无 `listening/speaking` 记录）、幂等复检通过。公网 `online-health` 5/5，首页版本标识 4 处、听说页签 0、`installSection` 0、导航 7 项，`Permissions-Policy` 为 `camera=(self), geolocation=()`。
- 微课仍使用 `POST /api/tutor/map` 的 `lesson` / `lesson_turn`，兼容旧 `plan` / `start` / `answer`。开课优先选可核验的原句，标清教学改写、自拟语境；演示与迁移不同出处且先不发迁移评分依据。正式课开放作答按语义和判断依据判分；固定 address / solve 样课不依赖 AI 配置。
- 跟练答错针对误解补教；验证错后可再换一句。结果区分独立答对、提示后答对和仍需补教，仅代表本次表现。没有自动延迟抽查或 SRS 持久化，页面刷新不恢复进度；服务端回合按用户隔离，空闲 30 分钟过期。
- 发布从 Gitee `master` 取产品文件，需要同一提交的 GitHub 镜像和 Actions 成功结果。验收入口 `npm run test:all`，微课相关用例在 `tutor-drill-smoke.mjs` 和 `vocab-chat-smoke.mjs`。

### 历史版本 v3.8.1（2026-10-28）

**本版主题：词汇精练「一次交互 = 一次请求」。** 用户实测「在 AI 学习 → 词汇精练里发一句话，后台实际打了好几次请求」。逐层取证（**假上游 LLM 记录服务端真正发出的 `messages`** + Playwright 复现真实交互）定位到四个叠加缺陷，全部修复。

- **① 同一用户消息在请求体里出现两次**：前端 `askAI` 先把本轮提问 `push` 进 `chatHistory`，再把整段 `slice(-16)` 当 `history` 发走；服务端又把 `message` 追加一次 → 上游 `messages` 恒为 `[system,user,user]`（内容逐字相同）。修复：写入历史**之前**取样 `history`。
- **② 中文输入法 Enter 被当发送**：组字态按 Enter 确认候选时浏览器仍派发 `keydown Enter`（实测 `isComposing=true`、`keyCode=13`），旧代码只判 `e.key` → 半截内容被发出、候选丢失、确认后再发一次。修复：`isComposing` + `keyCode 229` 双保护 + `preventDefault()`，发送按钮与输入框统一入口。
- **③ 无在途锁**：双击词条 `+2`、连点 chip `+2`、上游慢时「回车 + 点 chip」`+2`。修复：`chatInFlight` 锁 + 发送中禁用按钮，`finally` 释放（异常不会永久锁死）。
- **④ 多用户串行队列放大**：线上 `multiUser=true` 时 POST 走 `enqueueUserWrite`。A/B 实测连点 5 词：单用户 `32/237/431/615/816ms`（≈196ms 并发），多用户 `48/873/1699/2508/3335ms`（**≈822ms 串行**）→ 体感「只问一次却等好几轮」。①②③ 收敛后消失。
- **⑤ 释义补全改走离线 ECDICT**：线上 8260 词缺释义 4434，每次进页稳定 2 批 LLM。改为 ECDICT 优先（命中 **96.4%**、整表 **680ms**、全命中时**零 LLM**），只有专有名词/新造词走 LLM；词库缺失自动回退旧路径。
- **⑥ ECDICT 音标归一化**：词库混入西里尔形近字（`ә` U+04D9 冒充 `ə` U+0259），20000 样本中 **10065 条**中招。新增 `ecdictNormalizePhonetic` 映射回 IPA + 撇号转 `ˈ` + 冒号转 `ː` + `/.../` 包裹。
- **⑦ 性能红线**：ECDICT 查词**禁用 `COLLATE NOCASE`**（退化为 77 万行全表扫描，批量查卡死 120s+），必须走「小写精确(`idx_word`) → `sw`(`idx_sw`) → 规则还原 → `lemma` 表」。
- **⑧ 回归**：新增 `scripts/vocab-chat-smoke.mjs` **20 断言**，已接入 `npm test` 与发布门禁；**修复前代码上实测 9 项失败**（反向验证，非恒真）。`npm test` / `test:syntax` / `test:release`(36) / `test:ops`(30) / `test:mobile`(48) 全部退出码 0。
- **⑨ 线上事实**：`data/users/admin/db.json` 实为 `words=8260 / glosses=3826 / todayItems=215`（**不是 0**）；本地 `glosses=0` 因本地从未同步，不可据此推断线上。

**上一版主题（v3.8.0）：真题参考解析——每套卷每道题都有「做完后解析」。** 104 套真题（考研英语一 28 + 六级 76）全部题型预生成解析，做完题切到「答案对照 · 解析」即可逐题对照。

- **解析形态**：按「单元」落 `corpus/exam_analysis/<examId>__<section>__<sub>.json`，共 **701 单元**。粒度：阅读按篇、其余题型按板块、听力按场。**随仓库入库**（与 `corpus/exams.jsonl` 同等对待），不进 `data/`、不参与备份、无需 rsync 排除。
- **客观题解析**：逐题给 `type`（细节/推断/词义句意/态度/主旨/例证/指代）+ `locate` 原文定位句 + `why` 正确项推理链 + `traps` 逐个干扰项陷阱 + `tip` 做题启示。
- **翻译解析**：考研英译汉给全文译文 + 逐句 `structure` + `points` 采分点 + `pitfall` 易错处；六级汉译英给 `reference` 参考译文 + `sentences` 逐句对照 + `keys` 术语标准译法 + `upgrades` 表达升级。
- **写作解析**：`task` 要求拆解 + `outline` 分段提纲 + `sample` 参考范文（词数按题干校验）+ `phrases` 高分表达 + `upgrades` 表达升级 + `pitfalls` 失分点。
- **听力解析（用户拍板）**：题库无音频亦无原文，**不逐题编造**；改为 `notice` 明示 + `overview` 分段结构 + `strategy` 通用技巧 + `segments` 逐段「选项语言特征分析」+ `coreVocab`。批处理内置幻觉检测（排除免责/推测/建议语境）。
- **后端**：`GET /api/exam/analysis/<examId>`（整套，按板块稳定排序）、`/api/exam/analysis/unit/<id>`（单单元，缺失 404 `NO_ANALYSIS`）、`/api/exam/analysis/status`（计数统计，不暴露绝对路径）。目录 mtime 热索引 + 单文件 LRU(120)；**缺失/损坏一律优雅降级，绝不阻断做题**。
- **前端**：「全真演练」模式**完全隐藏解析防泄题**；「答案对照 · 解析」模式逐题注入讲解（标注 ✔答对/✘答错/—未作答），板块末尾展开解析面板（译文/词汇/长难句/范文/翻译采分点/听力分段）。
- **批处理**：`scripts/exam-analysis-build.mjs` —— 断点续跑、答案一致性硬校验、原文忠实度校验、429 限流自适应、畸形 JSON 自动修复、写作/阅读超长单元拆题生成后合并、`--revalidate` 只读重校验。
- **同版修复 CSP 硬缺陷**：`script-src self` 下真题页 17 处内联 `on*` 处理器被浏览器拦截（点选项无反应、进度不动、提交失效）；改为 `data-*` + 事件委托，**不放宽安全策略**。
- **数据修复**：修正 2017-12 六级第 1 套阅读 `passage_id` 重复（两篇共用 pid=1 导致 51–55 题错配）。
- **回归**：`scripts/exam-analysis-smoke.mjs` **59 断言** + `scripts/exam-analysis-audit.mjs --strict`（只读体检），均已接入 `npm test` 与发布门禁。

### 6.0 上一版主题（v3.7.x）：离线 ECDICT 划词词典 + Piper 跨平台

### 6.1 已交付功能地图（按首次交付版本）

| 版本 | 功能 |
|------|------|
| v2.2 | 学习诊断闭环：单词测验、单元题型、真题迁移、长难句三遍法、诊断周报 |
| v2.3–v2.5 | 划词助手（全站化/多模式精读/独立模型）、词汇精练、词文成章、写作升格 |
| v2.6 | 全真考场交互、真题答案全量回填、手写稿拍照识别（AI 审读已废弃删除） |
| v2.7 | 真题库按 `kaoyan1`/`cet6` 分轨（考研 28 套 + 六级 76 套整卷）、移动端划词气泡 |
| v2.8 | Token 凭证登录、日志版块（开发/使用/报错日志） |
| v2.9 | 外刊全自动入库（release v2：瘦索引 + 分片 gzip）、Markdown 语法升级 |
| v2.10 | 测验记忆引擎：自维护 SRS（简化 SM-2）+ 错题本 + 4 档评分 + 掌握度 0–4 |
| v2.11 | 自适应组卷（确定性可复现）+ 交错 5 类题型 + 会话韧性续做 + 服务端权威复核 |
| v2.12 | 测验 AI 增强 5 处（全部可降级）+ 统计看板 |
| v3.0–v3.2 | 多用户 P0–P3：账户体系、数据分区、共享 Key + AI 用量看板、per-user 自动同步 |
| v3.2.1 | 测验体验四项：智能信心判断、题量下限 1 无上限、自动播报、chip 显示候选数 |
| v3.3.0 | PWA 可安装（Manifest + 图标族 + SW 外壳缓存；v4.5.0 换朱印） |
| v3.3.1 | 出站 fetch 统一超时护栏 `fetchT`（12 处） |
| v3.4–v3.6 | 前端重复入口精简、TTS 发音（有道真人 + Piper）、今日任务中心、外刊刊物数据轨 + 按考试圈定语料范围 |
| v3.7.0 | 离线 ECDICT 划词词典 |
| v3.7.1 | Piper 解释器路径跨平台探测（Windows 可用）+ 本机补装 `runtime/piper` |
| v3.8.0 | 真题参考解析（701 单元全题型逐题解析 + 答案对照模式）+ 修复 CSP 内联处理器硬缺陷 |
| v3.8.1 | 词汇精练请求数收敛（用户消息去重 + 输入法 Enter 保护 + 在途锁 + 释义改走离线 ECDICT + 音标 IPA 归一化） |

### 6.2 已知缺口

- 外刊渠道硬缺口：**FT / WaPo / Times / NYT 双语 / 科学美国人** 未改善。
- `runtime/piper` **本工作区已安装**（python 3.11 venv + piper-tts 1.8.0 + en_US/en_GB 两套 medium 模型）。实测句子冷启动 2.8s、热启动 62ms。属部署产物，不进 git、不参与 `data/` 备份；重装走 `tools/tts/setup_piper.sh`（ECS/Linux），Windows 本机见下条。
  - Windows 上 venv 解释器在 `venv/Scripts/python.exe`（非 `venv/bin/python`）；v3.7.1 起服务端用候选列表探测，无需手动配 `PIPER_HOME`。
  - 语音模型下载：`huggingface.co` 在本机 DNS 不可达，用 hf-mirror 直连（`https://hf-mirror.com/rhasspy/piper-voices/resolve/main/...`）；`python -m piper.download_voices` 的内置源不可用。

---

## 7. 与源工作区的关系（重要）

- 源工作区 `D:\ai\opencode\momo`（应用在其 `english-workbench/` 子目录）**由另一个 agent 同时使用**。
- **不要修改、不要运行、不要在其 `data/` 里写东西。** 只读参考时用 `git -C src-copy` 或直接读文件。
- 分支源点 `4c2436f`（v3.7.0）；本工作区此后独立演进至 v3.7.1。此后各自演进，**不要把本工作区的改动反向写回源工作区**，除非用户明确要求。
- 本工作区已迁入：受控代码 98 文件、`runtime/` 116MB、`corpus/` 840MB、`data/` 78MB、`node_modules/` 18MB、`.workbuddy/` 30MB（67 套 E2E）。
- `data/config.json` 内含墨墨 Token、4 个 LLM 服务商 Key、Tavily / MinerU / 韦氏词典 Key —— **这是密钥副本，不要外发、不要提交**。

---

## 8. 本地环境

- Windows，node `v24.18.0`、npm `11.16.0`、git `2.55.0`、python 命令为 `python`（3.11）。
- 端口：默认 **5178**（本工作区实例）；5283–5285 被其他工具占用，勿占。
- 路径含空格，所有命令行调用需引号包裹。

---

## 9. 文档索引

- 本文件 `AGENTS.md` —— 唯一工作手册（本工作区重建的精简版，原 77KB 版已超上下文预算被截断）。
- 《版本号经历.md》—— 完整版本沿革（281KB，按需 grep 特定版本）。
- `DEPLOY.md` / `TESTING.md` / `SECURITY.md` / `SECURITY_AUDIT.md` / `CI_PLATFORM.md` —— 部署、测试基线、安全基线。

> v5.2.1（2026-12-18）：**单用户收口 · 下线记忆宫殿**。网站改为单用户使用：保留既有 admin 账号「用户名 + 密码」登录（`data/users/admin/` 与 `config.multiUser=true` 原样保留，无需数据迁移），注册永久关闭——`POST /api/auth/register` 一律 403 `REGISTER_DISABLED`，登录框删除注册标签与表单，一次性邀请码与多用户管理接口（`/api/admin/invites`、`/api/admin/users`、`/api/admin/migrate`）全部下线。**删除记忆宫殿板块**：主站子页签与 iframe、`public/palace/` 3D 子应用、`/api/palace/*` 路由、内联规格书/世界/语义/实体引擎、`palace_*` 脚本与回归套件全部移除；安全头回到最严口径（`X-Frame-Options: DENY`、`frame-ancestors 'none'`，CSP 去掉 `frame-src`）。新增 `scripts/lockdown-smoke.mjs` 隔离回归，`release-check` 96 项、`release-gate` 36 项。无新增依赖、无 schema 迁移。

> v5.2.0（2026-11-29）：**记忆宫殿 · 物件就是单词**。上一版虽然把「一排房间」换成了开放世界，但世界里装的还是**编号 + 空槽位**，用户明确指出方向错了：「我要的是一个开放世界，里面装着我会学到的单词（考研英语一 + 六级），里面存在的物体都对应着能有联想的单词」。本版按记忆宫殿「世界观设计」重做：① **世界里没有编号**——每件物件本身就是一个考纲词（ECDICT ky 考研 ∪ cet6 六级共 **6045** 个词，一个不丢地铺进世界），词刻在物件上；② **实体规格书引擎**（scripts/palace-spec.cjs，纯离线确定性）：先判词性与首义项，再按**具体度**分流——高具体度直接实体化（cattle→牛、axe→斧、shoulder→肩）、中具体度隐喻转译、低具体度符号化；按词性拆成 entity / animation（pour→茶壶倾倒、break→碎了一地的杯子）/ material（wet→滴水的石头、enormous→巨型苹果对比装置）/ relation（under→鹦鹉在钟下方）/ connector（and→发光连接桥）/ billboard（freedom→隐喻塔）六类渲染分支；③ **五级渲染预算 L0–L4** 跟着记忆强度升降（忘 3 次升 L4、掌握度≥3 降回 L1）；④ **世界按物类聚成街区**（兽径 / 林圃 / 集市 / 旧镇 / 作坊 / 渡口 / 街市 / 医馆 / 山野 / 城镇 / 碑林 / 隐喻塔 / 关系庭院 / 逻辑桥 / 色石滩），词多自动长出新街区；⑤ **按街区流式加载 + 视距剔除**（6045 件全量约 1.9MB，不一次塞给浏览器；实测 1400 件可见、2938 件已载）；⑥ 顶部「带我去这个词」直接落到任意考纲词面前；词牌只给最近 10 件挂，避免一屏字墙。**顺带修掉一个真缺陷**：主循环用 Math.min(dt, 0.05) 硬压帧间隔，headless/掉帧时走速被削到 1/4（实测 4 秒只走 6.7m、应为 18m），改为 0.25 上限。palace-smoke.mjs **77 断言**（引擎单测 + 考纲词世界 + 词键联想 + 生图到浮雕 + 真浏览器寻词/行走/点物件/鸟瞰），反向验证 9 项逐一变红。无新增运行时依赖；存档 schema 2→3（槽位键改词键），旧存档自动迁移、联想不丢。

> v5.0.0（2026-11-29）：**记忆宫殿 · 开放世界 + 生图到 3D**。用户指出上一版仍是一间一间房间排开，且没有接入生图管道。本版把几何层重写为**一座连续的谷地**（半径 56 米）：`groundY()` 高度场 + 六个散落地标区域（晨雾渡口 / 旧镇市集 / 石阶山道 / 湖畔书亭 / 松林小径 / 山脊石堆）+ 土路 / 树石散布 / 远山 / 雾与天空，`W A S D` 可任意方向行走、相机贴地。槽位从「房间 + 标签」改为**自由世界坐标（x / z / zone）**，schema 1 旧数据自动迁移（门厅→渡口、客厅→市集…），已放词与联想原样保留；新增「在脚下立编号」（G / 按钮，服务端夹半径 + 拒绝过近）。**接上生图管道**：`POST /api/palace/image` 把学习者自己写的那版联想渲染成图（水墨 / 写实 / 卡通 / 3D 素材四种风格），落 `data/images/<user>/` 并由 `GET /images/*` 提供；`POST /api/palace/mesh` 确认后子应用用图片亮度做顶点位移，生成一块**真正起伏的浮雕网格**立在编号旁（不是贴图平面）。新增鸟瞰地图（M，可点选落点 + 六个区域快捷入口）、V 切换词名显示、HUD 最近编号方向。`palace-smoke.mjs` **58 → 95 断言**（真浏览器：走出 20 米、侧向移动、地形落差、地图落点、立编号、生图→浮雕全程；逐条反向验证 10/10 变红）。无新增运行时依赖。

# v4.0.0 CI 平台与发布门禁确认

> v4.9.1（2026-11-28）：Node 22/24 + Chromium 矩阵与既有发布流程不变。`palace-smoke.mjs` 从 34 增至 **57 断言**，其中真浏览器段用 Playwright 起真实 Chromium 做输入与端到端验证（与 `mobile-device-check` 同样依赖 Playwright，CI 环境需可用的 Chromium）；另用 `page.route` 人为拖慢 `palace.js` 2.5 秒，**确定性**制造「iframe 未就绪」竞态窗口。`release-gate` 版本断言升 4.9.1。`public/palace/vendor/three.module.min.js` 仍随仓库入库（687KB），CI 只做语法/门禁，不打包前端。

> v4.9.0（2026-11-28）：Node 22/24 + Chromium 矩阵与既有发布流程不变；`npm test` 新增 `scripts/palace-smoke.mjs`（31 断言，起真服务 + 假上游 LLM 观测结算是否真进 SRS），门禁更新为「六条宫殿路由 + 结算写 `palace_practice` + iframe 仅放开 `/palace/` + 子应用独立不占首屏」断言。注意 `public/palace/vendor/three.module.min.js` 随仓库入库（687KB），CI 只做语法/门禁，不打包前端。
> v4.8.0（2026-11-28）：Node 22/24 + Chromium 矩阵与既有发布流程不变；`npm test` 新增 `scripts/method-smoke.mjs`（起假上游 LLM 观测服务端真实回合，34 断言），门禁更新为「四套方法注册表 + 五条路由 + 结算双写 SRS/账本 + 作答不经 innerHTML」断言。
> v4.7.0（2026-11-28）：Node 22/24 + Chromium 矩阵与既有发布流程不变；门禁更新为「四个源文件 emoji 归零 / 状态行走 setInkText / 每个图标文件都有 CSS 映射与 SW 预缓存」断言。
> v4.4.1（2026-11-27）：Node 22/24 + Chromium 矩阵与既有发布流程不变；回归补入晨雾全站版式、图版页头与键盘交互契约。
> v4.4.0（2026-11-27）：Node 22/24 + Chromium 矩阵与既有发布流程不变；回归加入晨雾界面、导航、真实数据和资源检查。

> v4.3.1（2026-11-26）：CI 矩阵不变（Node 22/24 + Playwright chromium），不依赖正式模型密钥。`release-gate.mjs` 版本断言升至 **4.3.1**、必需文件清单加入 `scripts/purge-speaking-attempts.mjs`；`release-check.mjs` 43 → **50 项**（新增删路由 / 删任务项 / 删安装入口 / PWA 内核保留 / 侧栏折叠钩子 / 无 microphone / 清理脚本存在）。`frontend-refinement-smoke.mjs` 新增折叠侧栏回归，`mobile-device-check.mjs` 页签清单 8 → 7 后仍 48 项全过。

> v4.3.0：Node 22 / 24 与 Chromium 门禁不变。新增真题出处、开放判分、回想防提示、移动样课、缩放和讲解层级回归；不依赖正式模型密钥。

> v4.2.0 沿用 Node 22 / 24 与 Chromium 矩阵。新增隔离语料用例和移动 Chromium 双指缩放、宽度适配、题目子节点测试。CI 不依赖正式模型密钥或线上用户数据。

本地预览「v4.2.0」词表悬浮球 + 词群联动（2026-11-24）：`release-check.mjs` 仍 **43 项**（没有新增套件，扩展的是既有的 `tutor-drill-smoke`），`release-gate.mjs` 版本断言升至 **4.2.0**、必需文件清单不变。`scripts/tutor-drill-smoke.mjs` 由 21 项扩到 **34 项**（新增词表悬浮球/联动前端契约 5 项、联动语义 6 项、词表清洗 2 项），两段新场景各起一次隔离沙箱（端口 18609–18612），仍然自带假上游 LLM、不起外部依赖、约 6 秒。CI 矩阵（Node 22/24 + Playwright chromium）不变。

本地带练预览（2026-11-24）：`release-check.mjs` 由 42 项增至 **43 项**（新增「tutor drill smoke 存在且已接入 `test.mjs`」），`release-gate.mjs` 版本断言升至 4.1.0、必需文件清单加入 `scripts/tutor-drill-smoke.mjs`；`npm test` 链路新增该套件（**21 断言**，自带假上游 LLM，不起外部依赖，约 4 秒）。CI 矩阵（Node 22/24 + Playwright chromium）不变。

v4.0.0 定位收缩（2026-11-24）：`release-check.mjs` 由 38 项增至 **42 项**（新增「无 `/api/writing/*` 路由」「无 `/api/unit/*` 路由」「语料库真题投影」「导航无真题/番茄钟页签」四条硬断言），`release-gate.mjs` 版本断言升至 4.0.0；`exam-analysis-smoke` 由 59 项调整为 **58 项**（前端契约改测「只读语料 + 精读附件」与已删路由 404）；`mobile-device-check` 页签集合同步为 8 项。CI 矩阵（Node 22/24 + Playwright chromium）不变。

v3.8.2 新增 `scripts/static-cache-smoke.mjs`（静态资源条件请求 + 复制入口 HTTP 降级，**30 断言**），已接入 `npm test` 与发布门禁；`release-check.mjs` 新增 2 项（该套件存在且已接入 `test.mjs`；`server.js` 必须含 `serveStaticFile` 与 `'Cache-Control': 'no-cache'`），`release-gate.mjs` 必需文件清单同步加入该套件，版本断言升至 3.8.2。当时 `release-check` 共 **38 项**。

该套件的三个特点：

1. **既测 HTTP 头也测浏览器行为**。「304 省字节」只看响应头就能验，但「复制在 HTTP 下真的能用」必须开真浏览器——套件用 Playwright 把 `navigator.clipboard` 主动置为 `undefined` 来精确复现线上非安全上下文，再断言 `copyText` 仍返回 true，避免「源码看起来有兜底」的自欺。
2. **反向验证过**（非恒真）：改回 `no-store` → 1 项失败；`copyText` 改名 → 3 项失败；注入裸 `navigator.clipboard.writeText(` → 1 项失败。
3. **踩过一次误报并已修正**：首版断言在统计 `navigator.clipboard.writeText(` 时未剥离 JSDoc 注释，把文档里的示例文字算成真实调用而误报；现改为「先剥离块注释再计数」，并在断言处注释说明原因。

**CI 影响**：本套件用 Playwright 起 Chromium，CI 已有 `playwright install --with-deps chromium` 步骤（各既有浏览器套件同样依赖），无需新增 CI 步骤或依赖。

## v3.8.1 CI 平台与发布门禁确认（历史）

v3.8.1 新增 `scripts/vocab-chat-smoke.mjs`（词汇精练单次会话请求数回归，20 断言），已接入 `npm test` 与发布门禁；`release-check.mjs` 新增 1 项（该套件存在且已接入 `test.mjs`），`release-gate.mjs` 必需文件清单同步加入，版本断言升至 3.8.1。

该套件的特点：**不只看接口状态**，而是用「假上游 LLM」直接观测服务端真正发给上游的 `messages` 组成与调用次数，因此能锁死「同一用户消息重复两次」「叠加操作产生多次上游调用」这类只看 HTTP 状态码发现不了的缺陷。套件已在**修复前代码**上反向验证：还原三处修复后实测 **9 项失败**（含 `roles=[system,user,user]`、`chat=2`、组字态 Enter 发出请求），确认断言有效而非恒真。

依赖说明：浏览器相关断言需要 `playwright`（devDependency，与 `mobile-device-check.mjs` 同源）。未安装时自动 `SKIP` 并明确打印，**不伪造通过**；纯接口与源码契约断言（13 项）在任何环境都执行。

v3.8.0 新增 `scripts/exam-analysis-smoke.mjs`（真题参考解析全链路，51 断言，含前端「零内联事件处理器」硬断言与生成器 JSON 修复器单测），已接入 `npm test` 与发布门禁；`release-check.mjs` 新增 3 项（解析回归脚本存在并接入、批处理生成器存在、解析目录随仓库分发），版本断言升至 3.8.0。

> v3.7.1 增量：服务端 Piper 解释器路径改为跨平台候选探测（`venv/bin/python` / `venv/bin/python3` / `venv/Scripts/python.exe`）。CI 不安装 `runtime/piper`，`tts-smoke` 的句子分支走 503 优雅降级断言；本地装好 Piper 后同一套件走 200 音频断言。

v3.7.0 新增 `scripts/ecdict-smoke.mjs`（离线词库：词库缺失降级 503、精确/大小写/规则还原/exchange 变形/词组、未收录、前缀联想、查询缓存性能，25 断言；沙箱通过 `ECDICT_HOME` 指向临时目录，无真实词库时只跑降级分支并输出 SKIP）。

v3.6.0 新增 `scripts/publication-tracks-smoke.mjs`（外刊刊物数据轨 + 按考试圈定语料范围，13 断言）。

本项目采用双仓模式：

- **代码主仓库**：Gitee `lgh-2005/memo-workplace`，`master` 是发布源。
- **CI 执行平台**：GitHub Actions，工作流位于 `.github/workflows/ci.yml`，在 Node 22 和 Node 24 上运行语法、核心测试、发布门禁、安全扫描、文档一致性和移动模拟回归。
- **触发方式**：本地发布流程在 Gitee 推送后同步推送 GitHub 镜像；GitHub `master` 的 push 事件触发 CI。也支持 GitHub Actions 手动 `workflow_dispatch`。
- **线上发布**：CI 通过后，使用 ECS `/opt/workbench/scripts/deploy.sh` 发布 Gitee `master`，不由 CI 直接操作生产服务器。

确认标准：`git ls-remote gitee master` 与 `git ls-remote origin master` 指向同一提交；`release-gate.mjs --refs` 通过；GitHub Actions 页面对应提交为绿色后，才允许生产发布。生产发布完成后运行 `online-health.mjs` 并保存 JSON 结果。

v3.3.6 的 `npm test` 额外执行 `scripts/study-plan-smoke.mjs`，使用两个隔离用户验证考试计划、任务完成、听说训练会话和学习流水不串号。

v3.4.0 增加 `scripts/frontend-refinement-smoke.mjs`，在隔离沙箱端到端验证简化后的导航、报告、计划、模型分配和组卷操作；`npm run test:mobile` 在 Pixel 7 / iPhone 13 模拟环境检查新入口布局与触控契约。

v3.4.3 增加服务商弹窗在 Pixel 7 / iPhone 13 和短屏移动视口中的交互回归；v3.4.2 验证取消请求后的写队列串行保护、超时返回、响应关闭短路和默认模型服务商切换回归；外刊 gzip 分片按需解压、行偏移随机读取、文件替换失效和有界 LRU 淘汰属于 v3.4.1。

v3.5.3 将语音运行时（Piper venv + 模型 + 合成缓存）移至 `runtime/`，不进入 CI 与仓库，也不参与 `data/` 备份。v3.5.2 的 `scripts/today-snapshot-smoke.mjs` 通过 `MAIMEMO_BASE` 注入假墨墨服务端，验证同步以本次今日词表快照为唯一真源（重建 / 部分返回 / 空返回均清空旧 `w.today`）；v3.5.1 的 `scripts/today-response-smoke.mjs` 验证严格「今日」作答筛选口径；v3.5.0 的 `scripts/tts-smoke.mjs` 验证 `/api/tts` 单词真人音源失败降级、句子在未部署 Piper 时返回 503、`/api/tts/status` 能力字段与 CSP `media-src` 放行。

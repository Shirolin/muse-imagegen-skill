# 060e360f 会话 Muse 生图复盘（2026-12-28 23:29 → 2026-12-29 16:18 HKT）

数据来源：t3-code `statev2.sqlite` 的 `orchestration_v2_projection_turn_items`（该 thread 的 23332 条 item 中与 muse 相关的部分）、`D:\Project\games\short-vs-mvp\.tmp\` 下的 `.mjs` 脚本与落盘图、`runs\2026-12-29-star-moon-*`。

## 实际流程（按时间）

1. **找入口**（23:29–23:58）：先试桌面 Chrome 连接 / t3 内置预览 / cua，都不通；最后确认 ego lite profile 已登录 Muse，用 `ego-browser nodejs` 接管。`listTaskSpaces()` 看到用户自己的 Muse 标签（ownership=user），随后 `createTaskSpace` 自己的一套。
2. **主线程直接驱动**（23:58–02:10 等）：`createTaskSpace('Muse 小织升级插画')` → `goto` 一个已有的 Muse thread → `snapshot` 拿 ref → `setInputFiles` 传定版设定图 → `fill` 提示词 → 点 Send → `waitForFunction` 等 Stop 消失 → `evaluate` 读 `button[aria-label^="Open generated image"]` → 点开弹窗读 `img[src]`（blob）→ `p.fetch(src,{saveAs})`。
   - 常用 10 步脚本一轮：`1.mjs` 建 space 开 thread、`2.mjs` 看输入框/附件、`3.mjs` 上传+填词、`4.mjs` 点发送、`5.mjs` 等生成、`6.mjs` 读结果、`7.mjs` 点开大图、`8.mjs` 读尺寸、`9.mjs` 下载三张、`10.mjs` finish。
3. **改为子代理**（09:43 起）：用户问「之后 Muse 生图能通过子代理来做吗？交给 claude code 子代理」。主线程变成：定方向 → 写提示词 → 委派 `delegate_task`（claudeAgent，默认配置）→ 子代理自己跑 ego-browser → 主线程选稿/验收/决定是否精修/归档到 `runs/`。
4. **提示词策略转向**（12:25）：前期「过度导演」（写死几头身、姿势、牵手动作）导致比例、手部问题频发；改为「锁定人设，放开表演」后一次出图明显更自然（12:31 双人海报）。后又查出旧稿 D01 当画风参考导致漂移（14:50）。
5. **批量产出**（14:30–16:18）：9 张剧情插画、12.2 升级/头像/战斗帧/标题画、封面 3 张，全部经子代理用 Muse 新对话出图。

> 委派的理由：t3-code 主线程是 astra 6.3，额度贵；把「点浏览器 + 轮询等图」整段丢给便宜子代理，主线程只写提示词和选稿。不是 Muse 流程必须走子代理。

## 量化

| 项 | 数 |
|---|---|
| 主线程直接 `ego-browser nodejs` 调用 | 160 次，合计 984s（中位 1.7s，p90 23s，最长 43s） |
| 主线程写 `.mjs` 脚本（`Set-Content`） | 42 次 |
| `.tmp` 下 Muse 相关 `.mjs` | 142 个（主要 13 个批次目录里 116 个） |
| 创建过的 task space 名 | 11 个（`Muse 小织战装 12.1A`、`Muse 双人战装 12.1`、`Muse 小织主角探索`、`Muse 星月三形态`、`Muse 遥剑姿 04至06`、`Muse 遥动作三稿`、`Muse 星月身高修订`、`Muse 星月平视重绘`、`Muse 领航者三姿势`、`Muse art122 move-fix`、`封面1230 Muse`；主线程还另有 2 个：`Muse 小织升级插画`、`Muse 织就晨曦界面`） |
| Claude Code 子代理（Muse 任务） | 19 个，单个 161–2100s，含 1 次连接中断+误换模型被纠正、1 次 35 分钟局部精修 |
| 落盘图（≥12-28 23:00） | 157 张（含草稿、失败稿、中间修订） |
| 这些脚本里 `New side chat` / 子代理提示里的「新对话/独立对话」 | 13 处 / 14 处 → 实际新开 Muse chat 约 20+ 个 |
| 下载返回 | 全部 `image/webp`，尺寸 1152×2016、1408×1760、1792×1344、1920×1280 等 |
| 一条消息出多张（新增生成图事件） | 本会话实测 31 次里 1 张 13 次、2 张 7 次、3 张 11 次；官方 API `n` 1–10（默认 1），Meta AI 帮助页说提示出 4 张；本会话未试过 4 张 |

## 可优化点（按收益排序）

### 1. 一个项目复用一个 task space（省掉重复建页/找回页面）
- 现状：11+ 个 space，每个新 space 都要重新 `goto` + `snapshot` 找输入框，还得记名字；space 一旦 `finish` 就关闭，之后要重建。
- 做法：固定名 `<项目>-Muse`（如 `short-vs-mvp-Muse`），整轮项目不 finish；每轮开头 `listTaskSpaces` 找同名，有就 `useTaskSpace`。`scripts/muse.mjs` 的 `ensureSpace()` 已封装。
- 边界：同一 space 不能并发；并行批次另起 `<项目>-Muse-B` 并写死归属。

### 2. 一批只开一个 Muse side chat（不要每张图都新对话）
- 现状：子代理提示反复写「新开三个独立对话」「各自新对话」「新对话」，9 张剧情图 = 9 个 chat，每张都要重新上传参考图、重新填词、重新等。
- 做法：同一参考集/同一画风的一批图在一个 thread 里连续发（Muse 保留角色上下文，一致性更好）；只在换参考集/换角色/换画风，或上一张严重跑偏时才 `New side chat`。
- 注意：实测在旧稿堆满的 thread 里续聊会被带偏（D01 漂移事件），所以「一批一 thread」按参考集划批，不要整项目一个 thread 到底。

### 3. 不要一步一脚本（省 round-trip）
- 现状：每批 10 个 `.mjs`，每个只做一次 click/snapshot；主线程 42 次写文件。ego 指南本身要求「能一次做完的动作和等待放一轮」。
- 做法：用 `scripts/muse.mjs` 把「开页/传图/填词/发送/等图/取图」合成一个脚本；用稳定选择器 `button[aria-label="Send"]`、`textarea[placeholder="Message"]`，不要用 `@59` 这类 ref（换页面就失效）。
- 实测：后期 `cover1230/5.mjs` 一轮完成上传+填词，`6.mjs` 一轮完成发送+等待，已明显更少。

### 4. 下载与校验批量化
- 现状：早期 A/B/C 三张分三个脚本下载；落盘扩展名与真实格式混用（`.png` 实为 webp 等）。
- 做法：生成完后一个脚本循环所有 `Open generated image <标题>`，逐张点开→读 blob→`p.fetch` 保存→关弹窗；保存后用魔数定格式并改名。`saveImage` 一次一张，外层循环即可。

### 5. 子代理只当便宜的手（该委派就委派，别让主线程自己点浏览器）
- 现状：19 个子代理每个都在提示里重复一大段规则（「按浏览器规则先 preview_status…若两次失败用 ego-browser」「默认配置不换模型」「不改代码不提交」），单次 161–2100s；一次连不上还误换模型。
- 为什么委派：t3-code 主线程是 astra 6.3，额度贵；用便宜子代理跑「点浏览器 + 轮询」是划算的。驱动 Muse 的 160 次 ego 调用不该烧在主模型上。
- 做法：规则写进本 skill，委派只说「读 muse-imagegen skill + space 名 + 参考图 + 提示词 + 输出路径」；子代理自己也要注意：不要再往下委派，不要换模型，不提交。

### 6. 等待条件写对
- 现状：等 `Stop` 消失；快的时候 Stop 根本没出现导致提前返回，或要靠多轮轮询。
- 做法：等「按钮数 > 发送前」且 `Stop` 不存在；超时 150–180s，超时先读状态。不要在脚本里用 `waitForTimeout` 轮询（fill 后 ~1s 等附件除外）。

### 7. 一条消息出多张（利用 Muse 的多图能力）
- 现状：大部分提示写「直接出新画三张独立图」时 Muse 一次就把三张都出了（31 次新增生成图事件里 3 张 11 次、2 张 7 次）；但也有 13 次只出 1 张——写法没强调「每张一个标题、逐张分别输出、不拼成一张」时容易只给 1 张。
- 官方口径：**Muse Image 2 API 的 `n` 是 1–10 张，默认 1**（[Image generation with Muse Image](https://dev.meta.ai/docs/muse-image)：`n`「The number of images, 1 to 10. Default 1.」；schemas 页同）。**Muse AI 帮助页**（How to generate images on the Meta AI app）说 Meta AI 按文字提示生成 **四张** 图片。Muse 网页对话（muse.ai）是 Agent 调 image skill，界面没有张数菜单——我翻过 composer DOM 和设置面板，没有 count/数量/张控件，只能靠提示词说。
- 做法：需要多张时一条消息说清张数（**按 4 张试**）+ 给每张带标题（如 `A《晨星之翼》…`、`01「放学后的两人」…`）；等完成按按钮数判断（`expect: N`）。本会话实测只到 3 张（4 张没试过）；Muse 给少了就补发缺的那几张。
- 注意：多张同批风格统一，但也共享上下文，要分开风格/角色就拆 chat。Meta 自己的说法是 Best-of-N（多张挑一）很快就饱和，不如把算力放在推理上——用量敏感时少用「多出几张挑一张」。

### 8. 提示词与参考图治理
- 「锁定人设，放开表演」：只约束人设/服装/武器/画风/情绪，不写构图姿势；标题写进提示方便取图。
- 参考图只用最新定版；旧稿别当画风参考。旧校园稿（D01）当参考导致脸型和上色漂移，整批重做。
- 「只修一处」常失败（耳朵/手两次没修好），超两次就重画。
- 精修结果另存，不覆盖原稿。

### 9. 归档与记录
- 现状：157 张散落在 `.tmp/muse-*`、`.tmp/art122`、`.tmp/title122`、`.tmp/cover1230`，最后手工挑进 `runs/` + SUMMARY.md。
- 做法：每批产出直接写 `runs/<日期>-<主题>/`，`SUMMARY.md` 记标题、选稿、已知缺陷；每张记 thread URL/标题/提示词/参考图。

## 证据与未做的事

- **同一 thread 续聊出图是实测过的**：`Muse 遥剑姿 04至06`（thread 672ea376）在同一个 chat 里连续发了 04/05、修订、A/B/C 三个画风版等多轮，都正常；一条消息一次多张也实测过（3 张 11 次、2 张 7 次）。
- **张数上限**：官方文档（2026-12-30 查，https://dev.meta.ai/docs/muse-image 与 api-reference/images/schemas）：Muse Image 2 的 `n` = 1–10、默认 1；Meta AI 帮助页说提示生成四张。muse.ai 网页对话没有张数设置；本会话实测最高 3 张，4 张没试过——用的时候按 4 张试，不够就补。
- 「同 chat 续聊一致性更好」是推断（Muse 保留上下文），有实测续聊但没做 A/B 对比；第一次用观察一下。
- 没有 Muse API/headless 方案，仍依赖 ego lite 已登录 profile。

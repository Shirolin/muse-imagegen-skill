---
name: muse-imagegen
description: "用已登录的 Muse（muse.ai，ego-browser 驱动）生成/精修插画原图：任务空间与 side chat 复用、参考图与提示词口径、批量下载校验、委派边界。用户说「用 Muse 出图/精修/重画」时用。"
metadata:
  author: muse-imagegen
  version: "1.2.1"
---

# Muse 生图（浏览器）

Muse 没有可用的生图 API；已登录会话在 ego lite 的 profile 里，用 `ego-browser` 驱动。流程来自项目会话 `060e360f`（怪物设计完善，2026-12-28 ~ 12-29）的 160 次 ego 调用、157 张落盘图复盘。

## 硬规则（先看）

1. **浏览器只用 ego-browser**。先 `ego-browser skill` 读一遍指南；脚本写成 UTF-8 的 `.mjs`（绝对路径、正斜杠），用 `ego-browser nodejs -e "await import('file:///.../N.mjs')"` 跑。不用 `waitForTimeout` 做等待（唯一例外：`fill` 后等 ~1s 让附件上传完成）。
2. **一个项目只用一个 task space，复用到底**。名字固定：`<项目名>-Muse`（如 `short-vs-mvp-Muse`）。每轮先 `listTaskSpaces()` 找同名：有就 `useTaskSpace`，没有才 `createTaskSpace`。不要每批图、每个子代理都新开一个 space。
3. **一批只开一个 Muse side chat**（同一参考集、同一画风）。同一 chat 里连续发多张/连续精修；只有换参考集、换角色、换画风，或上一张严重跑偏会带偏后续时，才点 `New side chat`。不要每张图都新对话。
4. **同一个 task space 不并发**。同一时间只跑一个脚本 / 一个子代理；真要并行就开另一个明确命名的 space（如 `<项目>-Muse-B`），并在委派里写死「只碰自己的 space 和 page」。
5. **委派沿用默认模型**，不点名、不换模型；子代理不提交、不改仓库。
6. 下载后用魔数（不是扩展名）定格式：Muse 多是 `image/webp`，个别批次出 PNG。
7. 结束整轮项目才 `task.finish({ keep: [] })`；中途不 finish。

## 流程

1. **定参考与提示词**
   - 参考图只用最新定版设定图，1–2 张；不要拿旧稿/草稿当画风参考（实测会把脸和画风带偏：幼态化、油画化）。
   - 提示词口径 `锁定人设，放开表演`：写死人设（脸/年龄感/发型/瞳色/服装/配饰/武器）、画风、情绪或剧情；构图、姿势、镜头、光影交给 Muse，不写几头身、肩角、手脚位置。1 句话到 1 小段。
   - 要能按标题取图：提示里点题，Muse 会用这个标题当生成图按钮名（`aria-label="Open generated image <标题>"`）。同一 thread 里标题别重复。
   - **一条消息可一次出多张，利用它**：在提示里明说「请直接生成四张独立的…，A、B、C、D 逐张分别输出，不拼成一张」，再给每张一个带标题的短主题（如 `A《晨星之翼》…`、`01「放学后的两人」…`）。官方上限：Muse Image 2 的 `n` 是 1–10 张（默认 1，见 `dev.meta.ai/docs/muse-image`）；Muse 网页对话是 Agent 调图像 skill，没有张数开关，靠提示词驱动——官方 Meta AI 帮助页写的是「按文字提示生成四张图片」，第三方 Muse 使用教程也说一次最多 4 张。本会话实测只出过 1–3 张（31 次新增 1张 13 / 2张 7 / 3张 11），**4 张没试过，先拿 4 张试一轮**；没到 4 张就补齐（补发一条只要缺的那 1–2 张，或在提示里加「必须出满 4 张」）。多张同批风格也更统一，比逐张发省轮次。
   - 无字、无 UI、透明/纯色底等硬要求直接写进句子。

2. **驱动（推荐用 `scripts/muse.mjs`，不要一次点击写一个脚本）**

   `scripts/muse.mjs` 就在本 skill 目录里（`<skill 目录>/scripts/muse.mjs`；安装方式随宿主而定，例如 `~/.config/alma/skills/muse-imagegen/`、`~/.claude/skills/muse-imagegen/` 或用 magpie library 托管）。在 `.tmp/muse-round1.mjs` 里 import 这一份，把 `<skill 目录>` 换成本机实际路径：

   ```js
   // .tmp/muse-round1.mjs
   const m = await import('file:///<skill 目录>/scripts/muse.mjs');   // 例：file:///C:/Users/<user>/.config/alma/skills/muse-imagegen/scripts/muse.mjs
   const p = await m.page('short-vs-mvp-Muse');   // 固定名字的 task space，第一次会自动 create
   await m.newChat(p);                            // 新的一批才需要；续同一批就 m.openThread(p, url)
   const r = await m.generate(p, {                // submit + 等生成结束，一步搞定
     refs: ['D:/.../X00.webp', 'D:/.../X01.webp'],
     prompt: '按附件里的星野小织人设与画风参考，新画一张竖屏手机游戏封面《逆光启程》……',
     expect: 4,                                   // 要 4 张；Muse 给少于 4 张时 found 会短，按实际拿到
   });
   console.log(r.url, r.found);                   // r.found = 本轮新出现的图 [{label, w}]
   ```

   取图（生成好后另跑一轮，或在同一脚本里接着跑）：

   ```js
   const m = await import('file:///<skill 目录>/scripts/muse.mjs');
   const p = await m.page('short-vs-mvp-Muse');
   await m.saveImage(p, { label: '星野小织《逆光启程》竖屏封面', out: 'D:/.../.tmp/cover1230/A.webp' });
   await m.saveMany(p, [{ label: 'B', out: 'D:/.../B.webp' }, { label: 'C', out: 'D:/.../C.webp' }]);
   ```

   - **新 space 的第一页是空白页**（实测 `chrome://new-tab-page/`，上面没有任何 Muse 元素）。`newChat(p)` 和 `usage(p)` 开头都会自动 `ensureOnMuse(p)` 跳到 muse.ai；自己写脚本直接操作页面时，先 `await m.ensureOnMuse(p)`，否则点不到按钮、等输入框会超时（等 15s 才失败）。
   - `newChat(p)` = `New side chat` → 等 URL 进 `/thread/`、等输入框；续同一批用 `openThread(p, url)`。
   - `generate(p, ...)` 已经包了「传图 → 填词 → 点 Send → 等本轮结束」：等 `Stop` 消失且生成图按钮数比发送前多（快的时候 `Stop` 不出现，所以必须数按钮）；要 N 张时本轮结束没满 N 只再等 10s 补齐，按实际数量返回 `found` / `all`。超时 150–180s，超时先读页面状态再决定，不盲重试。
   - `saveImage(p, {label, out})` / `saveMany(p, items)` 负责点开大图 → 等 `naturalWidth > 700` → `p.fetch` 存盘 → 关弹窗；整批图一个脚本循环取完。
   - 页面选择器、等待条件、手写脚本的细节见 `references/driver-api.md`；一般不用看。

3. **校验与归档**
   - 落盘后跑 `node scripts/check-image.mjs <file>... [--fix-ext]`：按魔数（WEBP `RIFF..WEBP` / PNG / JPEG / GIF）识别真实格式和宽高，`--fix-ext` 把扩展名改成真实格式。退出码 1 = 有文件识别不了。查看图用 `view_image` 或 Read。
   - 交付稿进 `runs/<日期>-<主题>/`，配 `SUMMARY.md`（标题、选稿、已知缺陷）；草稿留 `.tmp/<round>/`。
   - 记录：每张图的 Muse thread URL、标题、提示词、参考图、选的是哪张。
   - 用量：开跑前 `await m.usage(p)` → `{plan, resets, usedPercent}`（读 Settings 里的 Usage，读完自己关对话框，读不到返回 `null`，依赖界面文案）；`usedPercent` 太高就先别开大批量。这是唯一能看到用量的地方——设置面板里的 Free plan / Weekly limit resets on … / N% used。
   - 窄窗口会把侧栏（含 `Settings`）整个藏掉，`usage()` 会自动把视口临时放宽到 1280 读完再还原；自己在窄窗口里点侧栏按钮时同理，先放宽视口。

## 精修 vs 重画

- 小问题（去掉夸张眼泪、改一根锁链、更正一只手）→ 在原 thread 里发「只修 X，保留其余原样」的短指令，原稿别覆盖，另存一份。
- 同一处连修两次没修好（实测：耳畔那只手 2 次失败）→ 直接重画，放开那只手/整套姿势，别继续纠缠。
- 构图/人体/风格不对 → 回到定版设定图重画，不要拿失败稿当参考。

## 委派给子代理（看主线程贵不贵，不是流程要求）

- 驱动 Muse 是「点浏览器 + 轮询」的体力活：160 次 ego 调用、等图每次 20–40s。主线程若是贵模型（如 t3-code 的 astra 6.3，按额度计费），**整段交给便宜的子代理**去跑，主线程只做定方向、写提示词、选稿验收、归档。理由就是省主线程额度，不是流程需要。
- 主线程本身就是便宜执行 lane（比如你已经在子代理里）就直接自己跑，别再委派一层。
- 委派文本要紧凑：读 `muse-imagegen` skill；task space 名；参考图绝对路径；提示词原文；输出目录与文件名；「沿用默认配置，不换模型」「不提交、不改仓库」。规则在 skill 里，委派里不重复。
- 不要让两个子代理碰同一个 space。委派前先确认没有别的子代理在跑同一 space；先后串联。

## Gotchas

- `ego-browser nodejs` 跑在 Node 里，`window/document/location` 只在 `page.evaluate()` 里；路径全用绝对路径。
- `page.fetch()` 用页面会话的 cookie，blob URL 只在弹窗开着时有效：先取图再关弹窗。
- `Open generated image <标题>` 的标题是 Muse 按提示词起的，可能与预期差字；找不到时先 `listGenerated(p)` 看实际标题。
- `New side chat` 之后 URL 先到 `/thread/new`，等 `textarea` 出现再操作。
- 精选图弹窗关闭要等 `[role=dialog]` hidden，否则下一次 click 可能点到旧弹窗。
- `task.finish({ keep: [] })` 后该 space 就关了（`listTaskSpaces` 只列还开着的）；下次同名 `createTaskSpace` 报 `EGO_TASK_SPACE_NAME_IN_USE` 时先看 list 里有没有。
- 部分批次文件名是 `.png` 实际是 `image/webp`（或反过来）：以 content-type / 魔数为准。

## 参考

- `references/optimization.md` — 060e360f 会话复盘：数据与可优化点
- `references/driver-api.md` — 页面选择器、等待条件、用量读取的实现口径（改 muse.mjs 或手写脚本时看）
- `scripts/muse.mjs` — 驱动小库（ensureSpace / page / openThread / newChat / submit / generate / waitGenerated / listGenerated / saveImage / saveMany / usage / finish）
- `scripts/check-image.mjs` — 按魔数校验图片真实格式与尺寸（可 `--fix-ext` 改名）

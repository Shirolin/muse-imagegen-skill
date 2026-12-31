# 驱动细节（muse.mjs 内部做了什么 / 自己写脚本时要匹配的页面行为）

这份是 `scripts/muse.mjs` 的实现口径，只在你需要改它、或必须绕开它手写脚本时读。日常用 SKILL.md 里的 `page / ensureOnMuse / newChat / openThread / generate / saveImage / saveMany / usage / finish` 就够。

## 先把页面落到 muse.ai

`createTaskSpace()` 建出来的 space，第一页是空白页（`chrome://new-tab-page/`），上面没有输入框、没有 `New side chat`、也没有 `Settings`。所以任何页面操作之前先确认地址：

```js
await m.ensureOnMuse(p);   // 不在 muse.ai 域内就 goto https://muse.ai/ 并等输入框
```

`newChat()` 和 `usage()` 内部已经调用它（2026-12-30 修复：此前在新 space 上直接调用会等到超时 / 静默返回 null）。手写脚本先点按钮、先读用量时，自己补这一句。

## 页面上依赖的稳定选择器

| 用途 | 选择器 |
|---|---|
| 输入框 | `textarea[placeholder="Message"]` |
| 发送 | `button[aria-label="Send"]`（文字非空才出现，先 `waitForSelector`） |
| 生成中 | `button[aria-label="Stop"]` |
| 新对话 | `button[aria-label="New side chat"]` |
| 附件 input | `input[type=file]`（`accept` 空、可多选） |
| 生成图按钮 | `button[aria-label^="Open generated image"]`，名字 = 提示词里 Muse 起的标题 |
| 大图弹窗 | `img[alt=<标题>]`、关闭 `button[aria-label="Close"]`、容器 `[role=dialog]` |
| 设置 | `button[aria-label="Settings"]` → 菜单项文字 `Settings` → `[role=dialog]` 里 `Usage` 区块 |

## 一轮生成

1. `setInputFiles('input[type=file]', refs)`（绝对路径数组，可选）
2. `fill('textarea[placeholder="Message"]', prompt)`，等约 1s 让附件上传完成（唯一允许的 `waitForTimeout`）
3. 记当前 `Open generated image` 按钮数 `before`
4. 点 `Send`，等 URL 从 `/thread/new` 进到 `/thread/<id>`
5. 等 `Stop` 消失且按钮数 > `before`（超时 180s）。快时 `Stop` 不出现，所以必须数按钮。
   - 期望 N 张时：本轮结束后没到 `before+N`，只再等 `graceMs`（默认 10s）看会不会补齐，然后照实际数量返回，不盲等到 180s。
6. 取图：点 `Open generated image <标题>` → 等 `img[alt=<标题>]` 的 `naturalWidth > 700` → 读 `img.src`（`blob:`）→ `p.fetch(src, { saveAs: out })` → 点 `Close` 等 `[role=dialog]` hidden。
   - blob URL 只在弹窗开着时有效：先 `p.fetch` 再关弹窗。

## 用量

`Settings` 按钮点开的是菜单（Keyboard shortcuts / Download apps / Report an issue / Settings）；菜单里的 `Settings` 项点开才是对话框（左栏 General…，右侧 General 里有 Usage 区块）。Usage 数值是后加载的，要等 `% used` 或 `resets` 出现再读，读完 `Escape` 关掉。

**窄窗口读不到用量**（2026-12-31 实测）：ego 默认视口约 660×527，muse.ai 在这个宽度把整个侧栏藏掉 —— `Settings` 仍在 DOM 里，但 `getBoundingClientRect()` 是 0×0、`offsetWidth` 为 0，`page.click` 报 `matched 1 elements, but none can receive input` 然后超时。`usage()` 现在会先量 `innerWidth`，不够 1000 就用 `page.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })` 临时放宽，侧栏出现后照原样点开，最后在 `finally` 里 `Emulation.clearDeviceMetricsOverride` 还原。自己写脚本读用量时照抄这两步，否则只能拿到 `null`。

## 写自己的脚本时

```js
const task = await useTaskSpace('short-vs-mvp-Muse');   // 或 createTaskSpace
const p = task.page('p1');
```

- `page.evaluate()` 只在页面里跑；默认看不到浏览器里 `window`，但 Node 端有 `await import('node:fs/promises')`。
- 脚本是 ESM，顶层 `await` 可用；别用 PowerShell 5.1 的 `Get-Content | ...` 传含中文的脚本。
- 退出码 1 不等于页面失败：先看最后一行 `[<id> "<space>" ready: ...]` 再判断。

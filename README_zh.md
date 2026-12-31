# muse-imagegen-skill

简体中文 | [English](README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

一个 **Agent Skill**：通过 `ego-browser` 驱动已登录的浏览器，用 **Muse**（[muse.ai](https://muse.ai)）生成与精修插画原图——一个项目复用一个 task space、同批参考只开一个 side chat、一条消息出多张、下载后按魔数校验，并附带一个轻量 Node 驱动库。

## 这是什么

Muse（Meta 的个人 AI Agent）没有可直接调用的公开生图 API；已登录的会话放在 `ego-browser` 的 profile 里。本 skill 把一次真实项目会话（`060e360f`，2026-12-28 → 12-29，160 次 ego 调用、157 张落盘图）里验证过的流程沉淀下来：

- **一个项目复用一个 task space**：固定名字 `<项目>-Muse`，每轮先 `listTaskSpaces()` 找同名，没有再 `createTaskSpace`。
- **同批只开一个 side chat**：同一参考集 / 同一画风留在同一 thread；只有换参考集、换角色、换画风才点 `New side chat`。
- **锁定人设，放开表演**：写死人设、服装、武器、画风、情绪；构图、姿势、光影交给 Muse。
- **一条消息出多张**：明说「请直接生成四张独立的…，A、B、C、D 逐张分别输出，不拼成一张」，每张给带标题的短主题（Muse Image 2 的 API `n` 为 1–10；网页对话靠提示词驱动）。
- **下载后按魔数校验**：识别 WEBP / PNG / JPEG / GIF 真实格式与宽高，可选把扩展名改成真实格式，不信文件名。

## 仓库结构

```text
muse-imagegen-skill/
├── SKILL.md                    # Agent Skill 定义：硬规则、流程、精修、委派、Gotchas
├── references/
│   ├── driver-api.md           # 页面选择器、一轮生成步骤、用量读取、手写脚本注意
│   └── optimization.md         # 会话复盘：实测数据与可优化点
├── scripts/
│   ├── muse.mjs                # ego-browser 驱动小库（ESM，无依赖）
│   └── check-image.mjs         # 按魔数校验图片格式与尺寸（--fix-ext 改名）
├── tests/
│   └── check-image.test.mjs    # checker 的 node:test 自测
├── evals/
│   └── evals.json              # 触发与任务评测用例
├── .github/
│   ├── workflows/tests.yml     # CI：node --check + checker 单测
│   ├── dependabot.yml          # 每周检查 GitHub Actions 更新
│   └── ISSUE_TEMPLATE/bug_report.yml
├── CHANGELOG.md                # Keep a Changelog
├── CONTRIBUTING.md             # 贡献指南
├── LICENSE                     # MIT
├── .gitattributes / .gitignore
```

## 环境要求

- 安装了 `ego-browser`（ego lite）并在 `PATH` 上，其 profile 已登录 [muse.ai](https://muse.ai)
- Node.js 18+（`scripts/muse.mjs` 在 `ego-browser nodejs` 里跑；`scripts/check-image.mjs` 可独立跑）

## 安装

### 作为 Agent Skill

把本仓库拷到或软链到 agent 的 skills 目录，例如 `~/.config/alma/skills/muse-imagegen` 或 `~/.claude/skills/muse-imagegen`。agent 会自动发现 `SKILL.md`、`references/` 与 `scripts/`。

### 快速使用

```js
// .tmp/muse-round1.mjs
const m = await import('file:///<skill-dir>/scripts/muse.mjs');   // 例：file:///C:/Users/<user>/.config/alma/skills/muse-imagegen/scripts/muse.mjs
const p = await m.page('my-project-Muse');
await m.newChat(p);
const r = await m.generate(p, {
  refs: ['D:/art/ref-a.webp'],
  prompt: '请直接生成四张独立的…A、B、C、D 逐张分别输出，不拼成一张。A《…》…',
  expect: 4,
});
console.log(r.url, r.found);
```

```bash
ego-browser nodejs -e "await import('file:///D:/path/to/round1.mjs')"
node scripts/check-image.mjs out/A.webp out/B.webp --fix-ext
```

## 驱动库 `scripts/muse.mjs`

| 导出 | 作用 |
|---|---|
| `page(name, label?)` | 取或建同名 task space，返回页面（默认 `p1`） |
| `ensureSpace(name)` | 同上，返回 task space（处理 `user` / `agentDelegatedToUser` ownership） |
| `ensureOnMuse(p)` | 页面不在 muse.ai 时先 goto `https://muse.ai/` 并等输入框（新建 space 的第一页是空白页） |
| `openThread(p, url)` | 跳到已有 Muse thread 并等输入框 |
| `newChat(p)` | 点 `New side chat` 并等输入框 |
| `submit(p, { refs, prompt })` | 传参考图 → 填词 → 发送；返回 `{ url, before }` |
| `generate(p, { refs, prompt, expect })` | `submit` + 等本轮结束；返回 `{ url, before, found, all }` |
| `waitGenerated(p, before, { expect, graceMs })` | 等 `Stop` 消失且比发送前至少多 1 张；没到 `expect` 只再等 `graceMs` |
| `listGenerated(p)` | 列出页面上所有生成图按钮 `{ label, w }` |
| `saveImage(p, { label, out })` | 点开弹窗 → 等大图 → 保存 blob → Esc 关弹窗 |
| `saveMany(p, items)` | 对 `[{ label, out }, …]` 循环 `saveImage` |
| `usage(p)` | 读 Settings → Usage 的 `{ plan, resets, usedPercent }`，读完关对话框 |
| `finish(name)` | 结束 task space（只在整轮项目结束时调） |

## 校验脚本 `scripts/check-image.mjs`

```bash
node scripts/check-image.mjs out/A.webp out/B.webp [--fix-ext]
# {"path":"out/A.webp","format":"webp","width":1408,"height":1760,"extOk":true,"bytes":1238846}
```

退出码 `0` = 全部识别成功，`1` = 有文件找不到或魔数识别不了，`2` = 用法错误。`--fix-ext` 按真实格式改扩展名。

## Gotchas（短版，完整见 `SKILL.md`）

- `ego-browser nodejs` 跑在 Node 里，`window`/`document` 只在 `page.evaluate()` 里；路径用绝对路径 + 正斜杠。
- `page.fetch()` 用页面会话的 cookie，`blob:` URL 只在弹窗开着时有效——先取图再关弹窗。
- 生成图标题由 Muse 按提示词起，同一 thread 里可能重名；`saveImage` 用 `>> nth=0` 点第一个。
- `task.finish({ keep: [] })` 会关掉 space；`listTaskSpaces()` 只列还开着的。

## 局限

- 没有 headless / API 路径：完全依赖 `ego-browser` profile 已登录 Muse。
- Muse 自身生成时间（每轮 20–40s）与页面切换（每次开弹窗 0.5–1.3s）占大头；驱动库只省固定开销。
- 网页对话没有张数开关，出几张靠提示词（证据与官方 API 上限记在 `references/optimization.md`）。

## 测试

```bash
node --test tests/check-image.test.mjs
node --check scripts/muse.mjs && node --check scripts/check-image.mjs
```

CI 在 Node 24（`ubuntu-latest`）上跑同样两项。

## 许可

[MIT](LICENSE)

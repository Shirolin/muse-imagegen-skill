# muse-imagegen-skill

[简体中文](README_zh.md) | English

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

An **Agent Skill** for generating and refining illustration originals with **Muse** ([muse.ai](https://muse.ai)) by driving the user's authenticated browser through `ego-browser` — task-space and side-chat reuse, reference-image and prompt discipline, one-shot multi-image batches, verified downloads, and a small Node driver library.

## What This Is

Muse (Meta's personal AI agent) has no public image API you can call without a key; the session that already has your Muse login lives in the `ego-browser` profile. This skill packages the field-tested workflow from a real 160-call / 157-image project session (`060e360f`, 2026-12-28 → 12-29):

- **One task space per project, reused** — fixed name `<project>-Muse`, found via `listTaskSpaces()` before creating a new one.
- **One side chat per batch** — same references / same art direction stay in one thread; start a new `New side chat` only when the reference set, character, or style changes.
- **Lock the persona, free the performance** — write character, outfit, weapon, art style and mood; leave composition, pose and lighting to Muse.
- **Multiple images in one message** — ask for 4 independent images with per-image titles (Muse Image 2 supports `n` 1–10 at the API; the web agent relies on prompt wording).
- **Verified downloads** — magic-byte check (WebP/PNG/JPEG/GIF) and optional extension fix; never trust the filename.

## Repository Structure

```text
muse-imagegen-skill/
├── SKILL.md                    # Agent Skill definition: rules, workflow, retouch, delegation, gotchas
├── references/
│   ├── driver-api.md           # Page selectors, one-round generation steps, usage reading, custom-script notes
│   └── optimization.md         # Session post-mortem: measured data and optimisation findings
├── scripts/
│   ├── muse.mjs                # ego-browser driver library (ESM, no dependencies)
│   └── check-image.mjs         # Magic-byte image check (format + size, --fix-ext rename)
├── tests/
│   └── check-image.test.mjs    # node:test suite for the checker
├── evals/
│   └── evals.json              # Trigger and task evaluation cases
├── .github/
│   ├── workflows/tests.yml     # CI: node --check + checker unit tests
│   ├── dependabot.yml          # Weekly GitHub Actions updates
│   └── ISSUE_TEMPLATE/bug_report.yml
├── CHANGELOG.md                # Keep a Changelog
├── CONTRIBUTING.md             # Contribution guidelines
├── LICENSE                     # MIT
├── .gitattributes / .gitignore
```

## Requirements

- `ego-browser` (ego lite) installed and available on `PATH`, with a profile signed in to [muse.ai](https://muse.ai)
- Node.js 18+ (for `scripts/muse.mjs` inside `ego-browser nodejs`, and `scripts/check-image.mjs` standalone)

## Installation

### As an Agent Skill

Copy or symlink this repository into your agent's skill directory, for example `~/.config/alma/skills/muse-imagegen` or `~/.claude/skills/muse-imagegen`. The agent discovers `SKILL.md`, `references/` and `scripts/` automatically.

### Quick Use

```js
// .tmp/muse-round1.mjs
const m = await import('file:///<skill-dir>/scripts/muse.mjs');   // e.g. file:///C:/Users/<user>/.config/alma/skills/muse-imagegen/scripts/muse.mjs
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

## Driver Library (`scripts/muse.mjs`)

| Export | Purpose |
|---|---|
| `page(name, label?)` | Get or create the named task space and return a page (default `p1`) |
| `ensureSpace(name)` | Same, returns the task space (handles `user` / `agentDelegatedToUser` ownership) |
| `ensureOnMuse(p)` | Navigate to `https://muse.ai/` and wait for the composer when the page is not on muse.ai (a new task space starts on a blank page) |
| `openThread(p, url)` | Navigate to an existing Muse thread and wait for the composer |
| `newChat(p)` | Click `New side chat` and wait for the composer |
| `submit(p, { refs, prompt })` | Upload references, fill, send; returns `{ url, before }` |
| `generate(p, { refs, prompt, expect })` | `submit` + wait for the round to finish; returns `{ url, before, found, all }` |
| `waitGenerated(p, before, { expect, graceMs })` | Wait until `Stop` is gone and ≥1 new image button appeared; grace-extends when fewer than `expect` arrived |
| `listGenerated(p)` | List `{ label, w }` for every generated-image button on the page |
| `saveImage(p, { label, out })` | Open the dialog, wait for the large image, save the blob to `out`, close via Escape |
| `saveMany(p, items)` | Loop `saveImage` over `[{ label, out }, …]` |
| `usage(p)` | Read `{ plan, resets, usedPercent }` from Settings → Usage, then close the dialog |
| `finish(name)` | Finish the task space (only at the end of a whole project) |

## Checker CLI (`scripts/check-image.mjs`)

```bash
node scripts/check-image.mjs out/A.webp out/B.webp [--fix-ext]
# {"path":"out/A.webp","format":"webp","width":1408,"height":1760,"extOk":true,"bytes":1238846}
```

Exit code `0` when every file is recognised, `1` when any file is missing or its magic bytes are unknown, `2` on usage error. `--fix-ext` renames a file whose extension does not match its real format.

## Gotchas (short list — full list in `SKILL.md`)

- `ego-browser nodejs` runs in Node, not the page: `window`/`document` exist only inside `page.evaluate()`; use absolute paths with forward slashes.
- `page.fetch()` fetches with the page's cookies; a `blob:` URL is valid only while the dialog is open — fetch before closing.
- Generated-image titles are chosen by Muse from the prompt and may be repeated in one thread; `saveImage` clicks the first match (`>> nth=0`).
- `task.finish({ keep: [] })` closes the space; `listTaskSpaces()` only lists spaces that are still open.

## Limitations

- No headless/API path: everything depends on the `ego-browser` profile being signed in to Muse.
- Muse's own generation time (20–40 s per round) and page transitions (~0.5–1.3 s per dialog) dominate wall time; the driver trims only fixed overheads.
- The web agent has no image-count control; output count is prompt-driven (evidence and official API limits are recorded in `references/optimization.md`).

## Testing

```bash
node --test tests/check-image.test.mjs
node --check scripts/muse.mjs && node --check scripts/check-image.mjs
```

CI runs the same on Node 24 (`ubuntu-latest`).

## License

[MIT](LICENSE)

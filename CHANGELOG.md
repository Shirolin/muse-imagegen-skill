# Changelog

All notable changes to this project are documented here, following [Keep a Changelog](https://keepachangelog.com/en/1.0.0/) and [Semantic Versioning](https://semver.org/).

## [1.2.1] - 2026-12-31

### Fixed
- A task space made by `createTaskSpace()` starts on a blank page (`chrome://new-tab-page/`), which has no Muse elements: `newChat()` timed out after 15 s and `usage()` silently returned `null`. Added `ensureOnMuse(p)` — it navigates to `https://muse.ai/` and waits for the composer when the page is not on muse.ai — and call it from both `newChat()` and `usage()`.
- The logged-in Muse home (`https://muse.ai/`) has no `New side chat` and its `Settings` button does not accept clicks. Added `ensureThreadPage(p)`: anything not already under `/thread/` goes to `https://muse.ai/thread/new`, which has the full sidebar.
- `usage()` returned `null` in a narrow window: at ego's default viewport (~660×527) muse.ai hides the whole sidebar, so `Settings` stays in the DOM with a 0×0 box and `click` fails with `none can receive input`. `usage()` now widens the viewport with `Emulation.setDeviceMetricsOverride` (1280×900) when `innerWidth < 1000`, reads the dialog, and restores it in `finally`.
- `newChat()` now waits up to 20 s for the composer (was 15 s) so a cold start on muse.ai does not fail.

Found while running the skill end to end on 2026-12-30: one image generated in 45 s, downloaded in 1.7 s (1280×1920 WebP), `check-image.mjs` exit 0.

## [1.2.0] - 2026-12-30

### Added
- `usage(p)` reads the Muse Settings → Usage block (`plan`, `resets`, `usedPercent`) and closes the dialog again.
- `references/driver-api.md` — stable selectors, one-round generation steps, usage reading, custom-script notes.
- `scripts/check-image.mjs` — magic-byte image checker (WebP/PNG/JPEG/GIF, width/height, `--fix-ext` rename).
- `generate()` (submit + wait) and `saveMany()` batch download helpers.
- Open-source repository docs: `LICENSE`, `README.md`, `README_zh.md`, `CONTRIBUTING.md`, `.gitignore`, `.gitattributes`, CI workflow, issue template, and `tests/check-image.test.mjs`.

### Fixed
- `saveImage` failed when a thread contained two generated images with the same title (`matched 2 elements`); now clicks the first match with `>> nth=0`.
- Dialog close uses Escape instead of the Close button (~4× faster in tests).
- `submit` waits for the attachment chip and clears of `aria-busy` instead of a fixed sleep.
- `waitGenerated` no longer burns the full timeout when Muse returns fewer images than `expect` (uses a short `graceMs` after the round ends).

### Changed
- `ensureSpace` handles the `agentDelegatedToUser` ownership with `takeOverTaskSpace`.
- Prompt guidance now asks for 4 images per message (official API `n` is 1–10; the web agent is prompt-driven).
- Delegation guidance: handing Muse runs to a cheaper subagent is a cost decision, not a workflow requirement.

## [1.1.0] - 2026-12-30

### Added
- `scripts/muse.mjs` driver library (`page`, `newChat`, `openThread`, `submit`, `waitGenerated`, `listGenerated`, `saveImage`, `finish`).
- `references/optimization.md` — post-mortem of the 060e360f session with measured data.

### Changed
- SKILL.md examples point at the installed skill path and use `generate()` instead of `submit` + immediate `listGenerated`.

## [1.0.0] - 2026-12-30

### Added
- Initial skill: Muse browser workflow with task-space reuse, prompt discipline, multi-image messages, retouch/redraw rules, delegation boundary, and gotchas.

# Contributing to muse-imagegen-skill

Thanks for considering contributing to **muse-imagegen-skill**!

## Development Setup

1. Ensure **Node.js 18+** is on your `PATH` and `ego-browser` (ego lite) is installed with a profile signed in to [muse.ai](https://muse.ai).
2. Clone the repository and run the checks:

   ```bash
   node --check scripts/muse.mjs
   node --check scripts/check-image.mjs
   node scripts/check-image.mjs <any-image-file>
   ```

3. To try the skill end to end, copy or symlink the repository into your agent's skills directory (e.g. `~/.config/alma/skills/muse-imagegen`) and follow `SKILL.md`.

## Guidelines

- Keep `scripts/muse.mjs` dependency-free (ESM, Node 18+ built-ins only); it runs inside `ego-browser nodejs`.
- `scripts/check-image.mjs` must sniff format by magic bytes, never by extension. Add a case there when you add a format.
- Keep `SKILL.md` concise and aligned with the actual `muse.mjs` exports and verified Muse UI behaviour; move implementation detail into `references/driver-api.md` instead of bloating `SKILL.md`.
- Record measured numbers (timings, observed image counts, official API limits) in `references/optimization.md` with the date they were checked.
- Do not add API/headless generation paths: this skill is deliberately an agent-driven browser flow.
- When you change `SKILL.md` or `muse.mjs`, update both `README.md` and `README_zh.md`.
- Do not commit `.tmp/` or `.alma-snapshots/` (already gitignored).

## Licensing

By contributing to this repository, you agree that your contributions will be licensed under the **MIT License**, as specified in [LICENSE](LICENSE).

// muse.mjs — ego-browser 驱动 Muse (muse.ai) 的小库。
// 用法（Windows/PowerShell）：脚本里
//   const m = await import('file:///<skill 目录>/scripts/muse.mjs');   // 例：file:///C:/Users/<user>/.config/alma/skills/muse-imagegen/scripts/muse.mjs
// 然后用 `ego-browser nodejs -e "await import('file:///D:/.../round1.mjs')"` 跑。
// 依赖 ego-browser nodejs 运行时注入的全局：listTaskSpaces / createTaskSpace / useTaskSpace / claimTaskSpace

const SEL = {
  message: 'textarea[placeholder="Message"]',
  send: 'button[aria-label="Send"]',
  stop: 'button[aria-label="Stop"]',
  newSide: 'button[aria-label="New side chat"]',
  file: 'input[type=file]',
  close: 'button[aria-label="Close"]',
  gen: 'button[aria-label^="Open generated image"]',
};

// 取得（或创建）一个固定名字的 task space。一个项目只用同一个名字。
// 按 ego 指南处理已有 space 的 ownership：user → claim，agentDelegatedToUser → takeOver，其余 → use。
export async function ensureSpace(name) {
  const list = await listTaskSpaces();
  const entry = list.find((s) => s.name === name);
  if (!entry) return await createTaskSpace(name);
  if (entry.ownership === 'user') return await claimTaskSpace(name);
  if (entry.ownership === 'agentDelegatedToUser') return await takeOverTaskSpace(name);
  return await useTaskSpace(name);
}

export async function page(name, label = 'p1') {
  const task = await ensureSpace(name);
  return task.page(label);
}

// 让页面落到 Muse 里。新建的 task space 的 p1 是空白页（about:blank），
// 上面没有任何 Muse 元素；直接点 New side chat 或等 textarea 都会超时。
export async function ensureOnMuse(p) {
  const url = await p.url();
  if (/^https?:\/\/muse\.ai\//.test(url)) return url; // 已在 muse.ai（含 /thread/new）就不用动
  await p.goto('https://muse.ai/');
  await p.waitForSelector(SEL.message, { timeout: 25000 });
  return await p.url();
}

// 确保停在一个对话页。muse.ai 的首页（登录后的 Chat）没有 `New side chat`，
// 而且它的 `Settings` 按钮点不动（实测 click 超时 3s：元素匹配到但不接受点击）；
// 对话页才有完整侧栏。所以不在 /thread/ 下就直接去 /thread/new。
export async function ensureThreadPage(p) {
  const url = await p.url();
  if (/^https?:\/\/muse\.ai\/thread\//.test(url)) {
    await p.waitForSelector(SEL.message, { timeout: 20000 }).catch(() => {});
    return url;
  }
  await p.goto('https://muse.ai/thread/new');
  await p.waitForSelector(SEL.message, { timeout: 25000 });
  return await p.url();
}

// 跳到指定 Muse thread（已存在的对话）
export async function openThread(p, url) {
  await p.goto(url);
  await p.waitForSelector(SEL.message, { timeout: 20000 });
  return await p.url();
}

// 新建一个 side chat：
export async function newChat(p) {
  await ensureOnMuse(p); // 空白页先落到 muse.ai，否则下面找不到任何 Muse 元素
  const url = await p.url();
  const inThread = /\/thread\//.test(url) && !/\/thread\/new\/?$/.test(url);
  if (inThread) {
    // 已经在某个对话里：点侧栏的 New side chat 开新的
    if (await p.waitForSelector(SEL.newSide, { timeout: 8000 }).catch(() => null)) {
      await p.click(SEL.newSide);
      await p.waitForURL((u) => u.includes('/thread/'), { timeout: 15000 }).catch(() => {});
    }
  } else {
    await ensureThreadPage(p); // 首页或空白页：直接开 /thread/new
  }
  await p.waitForSelector(SEL.message, { timeout: 20000 });
  return await p.url();
}

// 发送一条提示（附参考图）。返回 { url, before, prompt }。不等待生成结果。
// 附件上传完的标志：Remove attachment 按钮出现且页面里没有 aria-busy 的 spinner（实测 ~0.8s 后 busy 归零）；
// 没有附件时不用等。仍保留 thinkMs 作为兜底（默认 800ms，只在有附件时生效）。
export async function submit(p, { refs = [], prompt, thinkMs = 800 }) {
  if (refs.length) {
    await p.setInputFiles(SEL.file, refs);
    await p.waitForFunction(
      () => document.querySelectorAll('button[aria-label="Remove attachment"]').length > 0 && !document.querySelector('[aria-busy="true"]'),
      undefined,
      { timeout: 15000 },
    ).catch(() => {});
    if (thinkMs) await p.waitForTimeout(thinkMs);
  }
  await p.fill(SEL.message, prompt);
  const before = await countGenerated(p);
  await p.waitForSelector(SEL.send, { timeout: 10000 });
  await p.click(SEL.send);
  await p.waitForURL((u) => u.includes('/thread/') && !u.endsWith('/thread/new'), { timeout: 15000 }).catch(() => {});
  return { url: await p.url(), before, prompt };
}

export async function countGenerated(p) {
  return await p.evaluate((sel) => document.querySelectorAll(sel).length, SEL.gen);
}

// 列出当前页所有生成图按钮：[{ label, w }]
export async function listGenerated(p) {
  return await p.evaluate((sel) =>
    [...document.querySelectorAll(sel)].map((b) => ({
      label: b.getAttribute('aria-label').replace(/^Open generated image /, ''),
      w: b.querySelector('img')?.naturalWidth || 0,
    })), SEL.gen);
}

// 等这一轮生成结束：Stop 消失且比 before 至少多 1 张。
// Muse 给的张数可能少于 expect（实测 1–4 都不一定给满）：先等轮到结束，
// 没达到 expect 时只再等 graceMs 看会不会补齐，不再盲等到 timeout。
// 返回 [{ label, w }] 全列表；本轮新图是 slice(before)。
export async function waitGenerated(p, before, { timeout = 180000, expect = 1, graceMs = 10000 } = {}) {
  await p
    .waitForFunction(
      ({ gen, stop, n }) => document.querySelectorAll(gen).length > n && !document.querySelector(stop),
      { gen: SEL.gen, stop: SEL.stop, n: before },
      { timeout },
    )
    .catch(() => {});
  let list = await listGenerated(p);
  const want = before + expect;
  if (list.length < want && graceMs > 0) {
    await p
      .waitForFunction(({ gen, n }) => document.querySelectorAll(gen).length >= n, { gen: SEL.gen, n: want }, { timeout: graceMs })
      .catch(() => {});
    list = await listGenerated(p);
  }
  return list;
}

// submit + waitGenerated 一步完成。返回 { url, before, found, all }：
// found = 本轮新出现的生成图 [{ label, w }]，all = 页面全部生成图。
export async function generate(p, { refs = [], prompt, expect = 1, timeout = 180000, graceMs = 10000, thinkMs = 1000 }) {
  const { url, before } = await submit(p, { refs, prompt, thinkMs });
  const all = await waitGenerated(p, before, { timeout, expect, graceMs });
  return { url, before, found: all.slice(before), all };
}

// 下载一张生成图到 out（绝对路径，正斜杠）。label 是 listGenerated 里的标题。
// 同一 thread 里可能有两个同名按钮（Muse 按标题起名，会重名）→ 用 nth= 点第一个，避免 matched N elements。
// 关弹窗用 Escape（实测比点 Close 再等 hidden 快 ~4x）；找不到按钮就抛错，调用方可先用 listGenerated 看实际标题。
export async function saveImage(p, { label, out }) {
  const clicking = `button[aria-label="Open generated image ${label}"] >> nth=0`;
  await p.click(clicking);
  await p.waitForFunction(
    (l) => [...document.images].some((i) => i.alt === l && i.naturalWidth > 700),
    label,
    { timeout: 20000 },
  );
  const img = await p.evaluate((l) => {
    const i = [...document.images].find((i) => i.alt === l && i.naturalWidth > 700);
    return { src: i.src, width: i.naturalWidth, height: i.naturalHeight };
  }, label);
  const r = await p.fetch(img.src, { saveAs: out });
  await p.keyboard.press('Escape').catch(() => {});
  await p.waitForFunction(() => !document.querySelector('[role=dialog]'), undefined, { timeout: 6000 }).catch(() => {});
  return { label, ...img, status: r.status, type: r.headers['content-type'], out };
}

// 批量下载：items = [{ label, out }, ...]；返回每张的 { label, width, height, status, type, out }
export async function saveMany(p, items) {
  const res = [];
  for (const it of items) res.push(await saveImage(p, it));
  return res;
}

// 读 Muse 的用量（Settings 对话框 General 里的 Usage 区块），用完关闭对话框。
// 返回 { plan, resets, usedPercent, text }；读不到就返回 null（不抛错）。
// 依赖界面文案（Free plan / Weekly limit resets on … / 31% used），文案改了要更新。
export async function usage(p) {
  let widened = false;
  try {
    await ensureThreadPage(p); // 空白页/首页的 Settings 点不动，先进对话页
    // 窗口窄（ego 默认约 660×527）时 muse.ai 把整个侧栏藏掉，Settings 的 rect 是 0×0、点不到；
    // 临时把视口放到 1280 宽让侧栏出现，读完在 finally 里还原。
    const wide = await p.evaluate(() => innerWidth >= 1000).catch(() => true);
    if (!wide) {
      try {
        await p.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
        widened = true;
        await p.waitForTimeout(800);
      } catch {
        widened = false;
      }
    }
    await p.click('button[aria-label="Settings"]');   // 先弹菜单
    await p.waitForTimeout(600);
    const opened = await p.evaluate(() => {
      const el = [...document.querySelectorAll('[role=menuitem],button,a')].find((e) => /^Settings/i.test((e.textContent || '').trim()));
      if (el) { el.click(); return true; }
      return false;
    });
    if (!opened) return null;
    await p.waitForSelector('[role=dialog]', { timeout: 8000 });
    // Usage 区块的数值（Free plan / …% used）是后加载的，等它出现再读
    await p
      .waitForFunction(() => {
        const d = document.querySelector('[role=dialog]');
        return !!d && /\d+\s*%\s*used|resets/i.test(d.innerText || '');
      }, undefined, { timeout: 6000 })
      .catch(() => {});
    const txt = await p.evaluate(() => (document.querySelector('[role=dialog]')?.innerText || '').replace(/\n+/g, ' | '));
    const scope = txt.replace(/^.*?\bUsage\b/, '');
    const plan = (scope.match(/\b(Free plan|Plus|Pro|Premium|Maximum)\b/i) || [])[1] || null;
    const resets = (scope.match(/(Weekly limit resets on[^|]*|resets? on[^|]*)/i) || [])[1]?.trim() || null;
    const usedPercent = Number((scope.match(/(\d+)\s*%\s*used/i) || [])[1]);
    await p.keyboard.press('Escape').catch(() => {});
    await p.waitForSelector('[role=dialog]', { state: 'hidden', timeout: 5000 }).catch(() => {});
    if (!txt.includes('Usage')) return null;
    return { plan, resets, usedPercent: Number.isFinite(usedPercent) ? usedPercent : null, text: txt.slice(0, 400) };
  } catch (e) {
    await p.keyboard.press('Escape').catch(() => {});
    return null;
  } finally {
    if (widened) await p.cdp('Emulation.clearDeviceMetricsOverride').catch(() => {});
  }
}

// 整轮项目结束才调；中途不要调。
export async function finish(name) {
  const task = await ensureSpace(name);
  await task.finish({ keep: [] });
}

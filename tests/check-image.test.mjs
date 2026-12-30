// tests/check-image.test.mjs — checker 自测（Node 18+ 自带 node:test，无依赖）
// 跑：node --test tests/check-image.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const checker = join(root, 'scripts', 'check-image.mjs');

// 1x1 transparent PNG
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function run(args) {
  const r = spawnSync(process.execPath, [checker, ...args], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
}

test('recognises PNG by magic bytes and reports size', () => {
  const dir = mkdtempSync(join(tmpdir(), 'muse-check-'));
  try {
    const f = join(dir, 't.png');
    writeFileSync(f, PNG_1x1);
    const r = run([f]);
    assert.equal(r.status, 0);
    const o = JSON.parse(r.out);
    assert.equal(o.format, 'png');
    assert.equal(o.width, 1);
    assert.equal(o.height, 1);
    assert.equal(o.extOk, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--fix-ext renames a mislabelled file to its real format', () => {
  const dir = mkdtempSync(join(tmpdir(), 'muse-check-'));
  try {
    const bad = join(dir, 't.jpg');
    writeFileSync(bad, PNG_1x1);
    const r = run([bad, '--fix-ext']);
    assert.equal(r.status, 0);
    const o = JSON.parse(r.out);
    assert.equal(o.format, 'png');
    assert.equal(o.extOk, false);
    assert.equal(o.renamedTo, join(dir, 't.png'));
    assert.ok(existsSync(join(dir, 't.png')));
    assert.ok(!existsSync(bad));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('unknown magic bytes exit 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'muse-check-'));
  try {
    const f = join(dir, 't.bin');
    writeFileSync(f, Buffer.from('not an image at all'));
    const r = run([f]);
    assert.equal(r.status, 1);
    assert.equal(JSON.parse(r.out).error, 'unrecognized magic');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing file exits 1 and no args exits 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'muse-check-'));
  try {
    const r = run([join(dir, 'nope.webp')]);
    assert.equal(r.status, 1);
    assert.equal(JSON.parse(r.out).error, 'not found');
    assert.equal(run([]).status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

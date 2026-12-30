// check-image.mjs — 按魔数（不看扩展名）判断下载的图真实格式与尺寸，可选把扩展名改成真实格式。
// 用法（Node 18+，本机 node 或 ego 外的普通 node 都行）：
//   node check-image.mjs <file> [<file> ...] [--fix-ext]
// 输出每行一个 JSON：{ path, format, width, height, extOk, renamedTo? }
// 退出码 0 = 全部识别成功；1 = 有文件识别不了。
import { readFileSync, renameSync, existsSync } from 'node:fs';
import { extname } from 'node:path';

const args = process.argv.slice(2);
const fixExt = args.includes('--fix-ext');
const files = args.filter((a) => !a.startsWith('--'));
if (!files.length) {
  console.error('usage: node check-image.mjs <file> [...] [--fix-ext]');
  process.exit(2);
}

const MIME = { webp: '.webp', png: '.png', jpeg: '.jpg', gif: '.gif' };

function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8 ') return { format: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { format: 'webp', width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X')
      return { format: 'webp', width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
    return { format: 'webp', width: null, height: null };
  }
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') {
    return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
        return { format: 'jpeg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return { format: 'jpeg', width: null, height: null };
  }
  if (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a') {
    return { format: 'gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  return null;
}

let bad = 0;
for (const f of files) {
  if (!existsSync(f)) {
    console.log(JSON.stringify({ path: f, error: 'not found' }));
    bad++;
    continue;
  }
  const buf = readFileSync(f);
  const info = sniff(buf);
  if (!info) {
    console.log(JSON.stringify({ path: f, error: 'unrecognized magic', headHex: buf.subarray(0, 8).toString('hex') }));
    bad++;
    continue;
  }
  const have = extname(f).toLowerCase();
  const want = MIME[info.format];
  const extOk = have === want || (info.format === 'jpeg' && have === '.jpeg');
  const row = { path: f, ...info, extOk, bytes: buf.length };
  if (!extOk && fixExt) {
    const target = f.slice(0, -have.length) + want;
    renameSync(f, target);
    row.renamedTo = target;
  }
  console.log(JSON.stringify(row));
}
process.exit(bad ? 1 : 0);

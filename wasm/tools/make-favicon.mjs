// Makes web/favicon.ico and web/tyrian-icon.png from the two pictures of the ship in assets/:  node wasm/tools/make-favicon.mjs
//
//   256 192 128 96        ship-hires.png (the detailed ship), each pixel the average of what it covers
//   64 48 32 24 16        ship.png (the game's in-flight sprite on 32x32), nearest neighbour: pixels stay pixels
//
// The pictures are 32-bit bitmaps with their masks, except 256, which is a PNG as Windows has it (a quarter of the size).  tyrian-icon.png, the picture of
// About Tyrian, is that 256 one: the page shows it 88 wide, so it stays sharp on a dense screen.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const HIRES = [256, 192, 128, 96], PIXEL = [64, 48, 32, 24, 16];

// 8 bit PNGs, palette or RGBA, not interlaced: what the two pictures are
function readPng(file) {
  const buf = fs.readFileSync(file);
  let at = 8, w, h, type, palette, trns;
  const data = [];
  while (at < buf.length) {
    const size = buf.readUInt32BE(at), name = buf.toString('latin1', at + 4, at + 8), body = buf.subarray(at + 8, at + 8 + size);
    if (name === 'IHDR') {
      w = body.readUInt32BE(0); h = body.readUInt32BE(4); type = body[9];
      if (body[8] !== 8 || (type !== 3 && type !== 6) || body[12]) throw new Error(`${file}: an 8 bit palette or RGBA PNG, not interlaced, is expected`);
    } else if (name === 'PLTE') palette = body;
    else if (name === 'tRNS') trns = body;
    else if (name === 'IDAT') data.push(body);
    at += 12 + size;
  }
  const step = type === 6 ? 4 : 1, stride = w * step, raw = zlib.inflateSync(Buffer.concat(data)), lines = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= step ? lines[y * stride + x - step] : 0, b = y ? lines[(y - 1) * stride + x] : 0, c = x >= step && y ? lines[(y - 1) * stride + x - step] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      lines[y * stride + x] = raw[y * (stride + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
    }
  }
  if (type === 6) return { w, h, rgba: lines };
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = lines[i];
    rgba.set([palette[c * 3], palette[c * 3 + 1], palette[c * 3 + 2], trns && c < trns.length ? trns[c] : 255], i * 4);
  }
  return { w, h, rgba };
}

function writePng(rgba, n) {
  const table = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (bytes) => { let c = 0xffffffff; for (const v of bytes) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (name, body) => {
    const size = Buffer.alloc(4), sum = Buffer.alloc(4), named = Buffer.concat([Buffer.from(name), body]);
    size.writeUInt32BE(body.length); sum.writeUInt32BE(crc(named));
    return Buffer.concat([size, named, sum]);
  };
  const head = Buffer.alloc(13), raw = Buffer.alloc((n * 4 + 1) * n);
  head.writeUInt32BE(n, 0); head.writeUInt32BE(n, 4); head[8] = 8; head[9] = 6;
  for (let y = 0; y < n; y++) rgba.copy(raw, y * (n * 4 + 1) + 1, y * n * 4, (y + 1) * n * 4);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function writeBitmap(rgba, n) {
  const maskRow = Math.ceil(n / 32) * 4, head = Buffer.alloc(40), pixels = Buffer.alloc(n * n * 4), mask = Buffer.alloc(maskRow * n);
  head.writeUInt32LE(40, 0); head.writeInt32LE(n, 4); head.writeInt32LE(n * 2, 8); head.writeUInt16LE(1, 12); head.writeUInt16LE(32, 14);
  head.writeUInt32LE(pixels.length + mask.length, 20);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const from = (y * n + x) * 4, row = n - 1 - y;                       // a bitmap's rows go upwards
      if (rgba[from + 3]) pixels.set([rgba[from + 2], rgba[from + 1], rgba[from], rgba[from + 3]], (row * n + x) * 4);
      else mask[row * maskRow + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return Buffer.concat([head, pixels, mask]);
}

const sprite = readPng(path.join(here, '../assets/ship.png')), detailed = readPng(path.join(here, '../assets/ship-hires.png'));

// the detailed ship in the middle of a square as tall as it is, then averaged down (a transparent pixel gives no colour)
const side = Math.max(detailed.w, detailed.h), square = Buffer.alloc(side * side * 4);
for (let y = 0; y < detailed.h; y++) {
  detailed.rgba.copy(square, ((y + ((side - detailed.h) >> 1)) * side + ((side - detailed.w) >> 1)) * 4, y * detailed.w * 4, (y + 1) * detailed.w * 4);
}
function averaged(n) {
  const out = Buffer.alloc(n * n * 4), step = side / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let r = 0, g = 0, b = 0, a = 0, area = 0;
      for (let sy = Math.floor(y * step); sy < Math.min(side, Math.ceil((y + 1) * step)); sy++) {
        const tall = Math.min(sy + 1, (y + 1) * step) - Math.max(sy, y * step);
        for (let sx = Math.floor(x * step); sx < Math.min(side, Math.ceil((x + 1) * step)); sx++) {
          const part = tall * (Math.min(sx + 1, (x + 1) * step) - Math.max(sx, x * step)), i = (sy * side + sx) * 4, cover = part * (square[i + 3] / 255);
          r += square[i] * cover; g += square[i + 1] * cover; b += square[i + 2] * cover; a += cover; area += part;
        }
      }
      const alpha = Math.round((a / area) * 255);
      if (alpha) out.set([Math.round(r / a), Math.round(g / a), Math.round(b / a), alpha], (y * n + x) * 4);
    }
  }
  return out;
}

// Nearest neighbour from the 32x32 sprite.  At 16 a pixel is taken of each 2x2 block: the lower left one, which keeps the highlights and the nose
// (the usual centre, the lower right one, flattens them).
function pixelated(n) {
  const out = Buffer.alloc(n * n * 4), centre = n * 2 === sprite.w ? 0.25 : 0.5;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const from = (Math.floor(((y + 0.5) * sprite.h) / n) * sprite.w + Math.floor(((x + centre) * sprite.w) / n)) * 4;
      sprite.rgba.copy(out, (y * n + x) * 4, from, from + 4);
    }
  }
  return out;
}

const pictures = [
  ...HIRES.map((n) => ({ n, bytes: n === 256 ? writePng(averaged(n), n) : writeBitmap(averaged(n), n) })),
  ...PIXEL.map((n) => ({ n, bytes: writeBitmap(pixelated(n), n) })),
];

const directory = Buffer.alloc(6 + 16 * pictures.length);
directory.writeUInt16LE(1, 2); directory.writeUInt16LE(pictures.length, 4);
let offset = directory.length;
pictures.forEach(({ n, bytes }, i) => {
  const e = 6 + i * 16;
  directory[e] = n & 255; directory[e + 1] = n & 255;                        // 0 stands for 256
  directory.writeUInt16LE(1, e + 4); directory.writeUInt16LE(32, e + 6); directory.writeUInt32LE(bytes.length, e + 8); directory.writeUInt32LE(offset, e + 12);
  offset += bytes.length;
});
const file = path.join(here, '../web/favicon.ico');
fs.writeFileSync(file, Buffer.concat([directory, ...pictures.map((p) => p.bytes)]));
console.log(`wrote ${file}: ${pictures.map((p) => p.n).join(' ')}, ${fs.statSync(file).size} bytes`);

const about = path.join(here, '../web/tyrian-icon.png');
fs.writeFileSync(about, pictures[0].bytes);
console.log(`wrote ${about}: ${pictures[0].n}x${pictures[0].n}, ${pictures[0].bytes.length} bytes`);

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { ROOT, crc32 } from './lib.mjs';

const SIZES = [16, 32, 48, 128];
const SAMPLES = 4;

const BACKGROUND = [15, 23, 42];
const SHIELD = [239, 68, 68];
const SYMBOL = [255, 255, 255];

const insideRoundedSquare = (x, y) => {
  const half = 0.94;
  const radius = 0.42;
  const dx = Math.max(Math.abs(x) - (half - radius), 0);
  const dy = Math.max(Math.abs(y) - (half - radius), 0);
  return dx * dx + dy * dy <= radius * radius;
};

const insideShield = (x, y) => {
  if (y < -0.68 || y > 0.8) return false;
  const width = y < 0.02 ? 0.58 : 0.58 * Math.sqrt(Math.max(0, 1 - ((y - 0.02) / 0.78) ** 2));
  return Math.abs(x) <= width;
};

const insideTriangle = (x, y) => {
  const a = [-0.2, -0.3];
  const b = [-0.2, 0.3];
  const c = [0.3, 0];
  const sign = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
  const p = [x, y];
  const d1 = sign(p, a, b);
  const d2 = sign(p, b, c);
  const d3 = sign(p, c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};

function sample(x, y) {
  if (!insideRoundedSquare(x, y)) return null;
  if (insideTriangle(x, y)) return SYMBOL;
  if (insideShield(x, y)) return SHIELD;
  return BACKGROUND;
}

function render(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py += 1) {
    raw[py * (size * 4 + 1)] = 0;
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let covered = 0;
      for (let sy = 0; sy < SAMPLES; sy += 1) {
        for (let sx = 0; sx < SAMPLES; sx += 1) {
          const x = ((px + (sx + 0.5) / SAMPLES) / size) * 2 - 1;
          const y = ((py + (sy + 0.5) / SAMPLES) / size) * 2 - 1;
          const color = sample(x, y);
          if (!color) continue;
          r += color[0];
          g += color[1];
          b += color[2];
          covered += 1;
        }
      }
      const offset = py * (size * 4 + 1) + 1 + px * 4;
      if (covered > 0) {
        raw[offset] = Math.round(r / covered);
        raw[offset + 1] = Math.round(g / covered);
        raw[offset + 2] = Math.round(b / covered);
      }
      raw[offset + 3] = Math.round((covered / (SAMPLES * SAMPLES)) * 255);
    }
  }
  return raw;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, checksum]);
}

function encodePng(size) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(render(size), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const directory = join(ROOT, 'src', 'shared', 'icons');
mkdirSync(directory, { recursive: true });
for (const size of SIZES) {
  writeFileSync(join(directory, `icon${size}.png`), encodePng(size));
  console.log(`icon${size}.png`);
}

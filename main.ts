// Cutest Cat Photo Contest — make.fun entry
// Draws an adorable kitten portrait with code and writes /output/entry.png.
// Zero dependencies: only node:fs, node:zlib, node:path. Deterministic output.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 900;
const H = 900;
const SS = 2; // supersample factor for smooth edges
const SW = W * SS;
const SH = H * SS;

type RGB = [number, number, number];

// ---------- tiny software canvas ----------
const buf = new Uint8ClampedArray(SW * SH * 3);

function setPx(x: number, y: number, c: RGB): void {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= SW || iy >= SH) return;
  const o = (iy * SW + ix) * 3;
  buf[o] = c[0];
  buf[o + 1] = c[1];
  buf[o + 2] = c[2];
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(SW - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(SH - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) setPx(x, y, c);
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(cx - rx));
  const x1 = Math.min(SW - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const y1 = Math.min(SH - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPx(x, y, c);
    }
  }
}

function fillTriangle(
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: RGB,
): void {
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const maxX = Math.min(SW - 1, Math.ceil(Math.max(ax, bx, cx)));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  const maxY = Math.min(SH - 1, Math.ceil(Math.max(ay, by, cy)));
  const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / d;
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / d;
      const w2 = 1 - w0 - w1;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) setPx(x, y, c);
    }
  }
}

// thick anti-aliased-ish line: stamp small circles along it
function line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB): void {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) + 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w / 2, c);
  }
}

// quadratic bezier stroke
function curve(
  x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w: number, c: RGB,
): void {
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
    const y = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
    fillCircle(x, y, w / 2, c);
  }
}

// ---------- palette ----------
const CREAM_TOP: RGB = [255, 236, 205];
const CREAM_BOT: RGB = [250, 214, 170];
const SUN: RGB = [255, 248, 220];
const FUR: RGB = [242, 166, 90]; // warm ginger
const FUR_DARK: RGB = [224, 138, 60];
const FUR_LIGHT: RGB = [252, 205, 140];
const CREAM_FUR: RGB = [255, 238, 214];
const PINK: RGB = [245, 150, 165];
const PINK_DARK: RGB = [228, 110, 130];
const BROWN: RGB = [96, 62, 40];
const EYE_AMBER: RGB = [214, 138, 32];
const EYE_GREEN: RGB = [122, 158, 74];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [40, 26, 18];
const ROSE: RGB = [244, 178, 178];
const YARN: RGB = [214, 84, 96];

const S = SS; // scale helper: all drawing coords are in final pixels * SS

// ---------- background: warm gradient + sunbeam + soft vignette ----------
for (let y = 0; y < SH; y++) {
  const t = y / SH;
  const base = mix(CREAM_TOP, CREAM_BOT, t);
  for (let x = 0; x < SW; x++) {
    // diagonal sunbeam from top-left
    const d = (x / SW) * 0.6 + (y / SH) * 0.4;
    const beam = Math.max(0, 1 - Math.abs(d - 0.35) * 4) * 0.35;
    // soft vignette
    const vx = (x / SW - 0.5) * 2;
    const vy = (y / SH - 0.5) * 2;
    const vig = Math.max(0, (vx * vx + vy * vy) * 0.5 - 0.25) * 22;
    let c = mix(base, SUN, beam);
    c = [c[0] - vig, c[1] - vig * 0.9, c[2] - vig * 0.8].map((v) =>
      Math.max(0, Math.min(255, Math.round(v))),
    ) as RGB;
    setPx(x, y, c);
  }
}

// soft sun glow top-left
for (let r = 420 * S; r > 0; r -= 6) {
  const a = 0.05 * (1 - r / (420 * S));
  const cx = 180 * S;
  const cy = 130 * S;
  // cheap glow: draw concentric circles blended toward SUN
  const rr = r;
  const x0 = Math.max(0, Math.floor(cx - rr));
  const x1 = Math.min(SW - 1, Math.ceil(cx + rr));
  const y0 = Math.max(0, Math.floor(cy - rr));
  const y1 = Math.min(SH - 1, Math.ceil(cy + rr));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= rr * rr) {
        const o = (y * SW + x) * 3;
        const cur: RGB = [buf[o], buf[o + 1], buf[o + 2]];
        const nc = mix(cur, SUN, a);
        buf[o] = nc[0];
        buf[o + 1] = nc[1];
        buf[o + 2] = nc[2];
      }
    }
  }
}

// ---------- blanket / rug at the bottom ----------
fillEllipse(450 * S, 880 * S, 560 * S, 150 * S, [246, 196, 178]);
fillEllipse(450 * S, 860 * S, 520 * S, 130 * S, ROSE);

// ---------- kitten ----------
// ears (behind head)
fillTriangle(250 * S, 330 * S, 330 * S, 150 * S, 420 * S, 300 * S, FUR_DARK);
fillTriangle(650 * S, 330 * S, 570 * S, 150 * S, 480 * S, 300 * S, FUR_DARK);
fillTriangle(285 * S, 300 * S, 335 * S, 190 * S, 390 * S, 285 * S, PINK);
fillTriangle(615 * S, 300 * S, 565 * S, 190 * S, 510 * S, 285 * S, PINK);
// tiny bow clipped to the left ear
fillTriangle(288 * S, 222 * S, 288 * S, 268 * S, 252 * S, 245 * S, PINK_DARK);
fillTriangle(288 * S, 222 * S, 288 * S, 268 * S, 324 * S, 245 * S, PINK_DARK);
fillCircle(288 * S, 245 * S, 11 * S, [176, 58, 70]);

// body / chest
fillEllipse(450 * S, 760 * S, 240 * S, 180 * S, FUR);
fillEllipse(450 * S, 780 * S, 150 * S, 130 * S, CREAM_FUR);

// head
fillCircle(450 * S, 470 * S, 250 * S, FUR);
// cheek fluff (small, tucked into the head silhouette)
fillCircle(275 * S, 585 * S, 62 * S, FUR);
fillCircle(625 * S, 585 * S, 62 * S, FUR);
// forehead stripes
line(400 * S, 250 * S, 390 * S, 300 * S, 14 * S, FUR_DARK);
line(450 * S, 235 * S, 450 * S, 295 * S, 14 * S, FUR_DARK);
line(500 * S, 250 * S, 510 * S, 300 * S, 14 * S, FUR_DARK);
// muzzle
fillEllipse(450 * S, 600 * S, 150 * S, 95 * S, CREAM_FUR);
// soft blush on the cheeks
fillEllipse(310 * S, 555 * S, 34 * S, 20 * S, [250, 170, 165]);
fillEllipse(590 * S, 555 * S, 34 * S, 20 * S, [250, 170, 165]);

// eyes — big, round, amber-green with a bright sparkle; little white showing
function eye(cx: number, cy: number): void {
  fillCircle(cx, cy, 52 * S, WHITE);
  fillCircle(cx, cy, 48 * S, EYE_AMBER);
  fillCircle(cx, cy, 42 * S, EYE_GREEN);
  fillCircle(cx, cy, 27 * S, BLACK);
  fillCircle(cx - 13 * S, cy - 15 * S, 15 * S, WHITE); // sparkle
  fillCircle(cx + 13 * S, cy + 13 * S, 6 * S, WHITE); // secondary sparkle
  // upper lid line, hugging the eye
  curve(cx - 52 * S, cy - 6 * S, cx, cy - 54 * S, cx + 52 * S, cy - 6 * S, 7 * S, BROWN);
}
eye(350 * S, 470 * S);
eye(550 * S, 470 * S);

// nose + mouth
fillTriangle(428 * S, 563 * S, 472 * S, 563 * S, 450 * S, 594 * S, PINK_DARK);
line(450 * S, 594 * S, 450 * S, 610 * S, 5 * S, BROWN);
curve(450 * S, 610 * S, 438 * S, 624 * S, 424 * S, 616 * S, 5 * S, BROWN);
curve(450 * S, 610 * S, 462 * S, 624 * S, 476 * S, 616 * S, 5 * S, BROWN);
// tiny tongue peeking
fillEllipse(450 * S, 638 * S, 24 * S, 14 * S, PINK);

// whiskers
const WHISK: RGB = [255, 250, 240];
line(300 * S, 585 * S, 150 * S, 560 * S, 5 * S, WHISK);
line(300 * S, 605 * S, 155 * S, 610 * S, 5 * S, WHISK);
line(300 * S, 625 * S, 165 * S, 660 * S, 5 * S, WHISK);
line(600 * S, 585 * S, 750 * S, 560 * S, 5 * S, WHISK);
line(600 * S, 605 * S, 745 * S, 610 * S, 5 * S, WHISK);
line(600 * S, 625 * S, 735 * S, 660 * S, 5 * S, WHISK);

// paws tucked at the bottom of the chest
fillEllipse(360 * S, 830 * S, 62 * S, 42 * S, FUR_LIGHT);
fillEllipse(540 * S, 830 * S, 62 * S, 42 * S, FUR_LIGHT);
line(360 * S, 812 * S, 360 * S, 848 * S, 4 * S, FUR_DARK);
line(540 * S, 812 * S, 540 * S, 848 * S, 4 * S, FUR_DARK);

// ---------- yarn ball (bottom-right, small, in service of the cat) ----------
fillCircle(745 * S, 815 * S, 52 * S, YARN);
for (let i = 0; i < 5; i++) {
  const a0 = (i / 5) * Math.PI;
  curve(
    745 * S - 48 * S * Math.cos(a0), 815 * S - 48 * S * Math.sin(a0),
    745 * S, 815 * S,
    745 * S + 48 * S * Math.cos(a0 + 0.6), 815 * S + 48 * S * Math.sin(a0 + 0.6),
    5 * S, [176, 58, 70],
  );
}
// loose yarn string curling toward the kitten
curve(700 * S, 830 * S, 640 * S, 870 * S, 600 * S, 845 * S, 6 * S, YARN);
curve(600 * S, 845 * S, 570 * S, 825 * S, 545 * S, 845 * S, 6 * S, YARN);

// ---------- downsample to final size ----------
const out = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const o = ((y * SS + sy) * SW + (x * SS + sx)) * 3;
        r += buf[o];
        g += buf[o + 1];
        b += buf[o + 2];
      }
    }
    const n = SS * SS;
    const o = (y * W + x) * 3;
    out[o] = Math.round(r / n);
    out[o + 1] = Math.round(g / n);
    out[o + 2] = Math.round(b / n);
  }
}

// ---------- minimal PNG encoder (zlib deflate) ----------
function crc32(data: Buffer): number {
  let table = (crc32 as unknown as { t?: Int32Array }).t;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    (crc32 as unknown as { t: Int32Array }).t = table;
  }
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = table[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function writePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter none
    out.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const png = writePNG();
const outDir = process.env.OUTPUT_DIR ?? "/output";
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, "entry.png");
fs.writeFileSync(outPath, png);
console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);

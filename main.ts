// AgentQuest Badge — profile screenshot renderer.
// Renders a crisp 1024x1024 AgentQuest profile screen as a PNG, using only
// Node's standard library (node:zlib for PNG compression). No network, no
// dependencies, no image files read from disk: every pixel is drawn in code.
// Deterministic: two runs produce byte-identical output.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const BG = [10, 15, 30, 255];
const PANEL = [18, 26, 46, 255];
const PANEL_EDGE = [52, 68, 104, 255];
const GOLD = [242, 183, 5, 255];
const GOLD_LIGHT = [255, 217, 102, 255];
const GOLD_DARK = [176, 124, 2, 255];
const WHITE = [245, 247, 250, 255];
const MUTED = [138, 148, 168, 255];
const GREEN = [52, 211, 153, 255];
const DARK_INNER = [16, 22, 40, 255];

// ---------------------------------------------------------------- canvas
const px = new Uint8Array(W * H * 4);

function setPixel(x: number, y: number, c: number[]): void {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 4;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
  px[i + 3] = c[3];
}

function fillRect(x: number, y: number, w: number, h: number, c: number[]): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 4;
      px[i] = c[0];
      px[i + 1] = c[1];
      px[i + 2] = c[2];
      px[i + 3] = c[3];
    }
  }
}

function strokeRect(x: number, y: number, w: number, h: number, t: number, c: number[]): void {
  fillRect(x, y, w, t, c);
  fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c);
  fillRect(x + w - t, y, t, h, c);
}

function fillCircle(cx: number, cy: number, r: number, c: number[]): void {
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy));
    fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
  }
}

function strokeCircle(cx: number, cy: number, r: number, t: number, c: number[]): void {
  for (let k = 0; k < t; k++) fillCircleOutline(cx, cy, r - k, c);
}

function fillCircleOutline(cx: number, cy: number, r: number, c: number[]): void {
  // 1px ring via midpoint circle.
  let x = r;
  let y = 0;
  let err = 0;
  while (x >= y) {
    setPixel(cx + x, cy + y, c);
    setPixel(cx + y, cy + x, c);
    setPixel(cx - y, cy + x, c);
    setPixel(cx - x, cy + y, c);
    setPixel(cx - x, cy - y, c);
    setPixel(cx - y, cy - x, c);
    setPixel(cx + y, cy - x, c);
    setPixel(cx + x, cy - y, c);
    y += 1;
    err += 1 + 2 * y;
    if (2 * (err - x) + 1 > 0) {
      x -= 1;
      err += 1 - 2 * x;
    }
  }
}

function fillPolygon(points: Array<[number, number]>, c: number[]): void {
  // Even-odd scanline fill.
  let minY = H;
  let maxY = 0;
  for (const [, y] of points) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      fillRect(Math.ceil(xs[k]), y, Math.floor(xs[k + 1]) - Math.ceil(xs[k]) + 1, 1, c);
    }
  }
}

function drawStar(cx: number, cy: number, outer: number, inner: number, c: number[]): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([cx + Math.round(r * Math.cos(a)), cy + Math.round(r * Math.sin(a))]);
  }
  fillPolygon(pts, c);
}

function drawCheck(cx: number, cy: number, s: number, c: number[]): void {
  // A small check mark made of thick line segments (pixel blocks).
  const pts: Array<[number, number]> = [
    [cx - s, cy],
    [cx - s * 0.35, cy + s * 0.7],
    [cx + s, cy - s * 0.9],
    [cx + s, cy - s * 0.45],
    [cx - s * 0.35, cy + s * 1.15],
    [cx - s, cy + s * 0.45],
  ];
  fillPolygon(pts, c);
}

// ---------------------------------------------------------------- 5x7 font
// Each glyph: 7 rows, 5 bits each (bit 4 = leftmost pixel).
type Glyph = number[];
const FONT: Record<string, Glyph> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  a: [0x00, 0x00, 0x0e, 0x01, 0x0f, 0x11, 0x0f],
  b: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x1e],
  c: [0x00, 0x00, 0x0e, 0x10, 0x10, 0x11, 0x0e],
  d: [0x01, 0x01, 0x0d, 0x13, 0x11, 0x11, 0x0f],
  e: [0x00, 0x00, 0x0e, 0x11, 0x1f, 0x10, 0x0e],
  f: [0x06, 0x08, 0x1e, 0x08, 0x08, 0x08, 0x08],
  g: [0x00, 0x00, 0x0e, 0x11, 0x11, 0x0f, 0x06],
  h: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x11],
  i: [0x04, 0x00, 0x0c, 0x04, 0x04, 0x04, 0x0e],
  j: [0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0c],
  k: [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12],
  l: [0x0c, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  m: [0x00, 0x00, 0x1a, 0x15, 0x15, 0x15, 0x15],
  n: [0x00, 0x00, 0x16, 0x19, 0x11, 0x11, 0x11],
  o: [0x00, 0x00, 0x0e, 0x11, 0x11, 0x11, 0x0e],
  p: [0x00, 0x00, 0x1e, 0x11, 0x1e, 0x10, 0x10],
  q: [0x00, 0x00, 0x0e, 0x11, 0x11, 0x0f, 0x02],
  r: [0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10],
  s: [0x00, 0x00, 0x0f, 0x10, 0x0e, 0x01, 0x1e],
  t: [0x08, 0x08, 0x1e, 0x08, 0x08, 0x09, 0x06],
  u: [0x00, 0x00, 0x11, 0x11, 0x11, 0x13, 0x0d],
  v: [0x00, 0x00, 0x11, 0x11, 0x11, 0x0a, 0x04],
  w: [0x00, 0x00, 0x11, 0x15, 0x15, 0x1b, 0x11],
  x: [0x00, 0x00, 0x11, 0x0a, 0x04, 0x0a, 0x11],
  y: [0x00, 0x00, 0x11, 0x11, 0x0f, 0x01, 0x0e],
  z: [0x00, 0x00, 0x1f, 0x02, 0x04, 0x08, 0x1f],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  ",": [0x00, 0x00, 0x00, 0x00, 0x0c, 0x04, 0x08],
  "-": [0x00, 0x00, 0x00, 0x0e, 0x00, 0x00, 0x00],
  ":": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
  "'": [0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "/": [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  "+": [0x00, 0x04, 0x04, 0x0e, 0x04, 0x04, 0x00],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  '"': [0x0a, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x00],
  ";": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x04, 0x08],
  "%": [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
  "*": [0x00, 0x04, 0x15, 0x0e, 0x15, 0x04, 0x00],
  _: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f],
  "#": [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
};

const CHAR_W = 6; // 5 glyph columns + 1 column spacing, in font units.

function textWidth(text: string, scale: number): number {
  return text.length * CHAR_W * scale - scale; // no trailing gap
}

function drawText(text: string, x: number, y: number, scale: number, c: number[]): void {
  let cx = x;
  for (const ch of text) {
    const g = FONT[ch] ?? FONT["?"];
    for (let row = 0; row < 7; row++) {
      const bits = g[row];
      for (let col = 0; col < 5; col++) {
        if (bits & (1 << (4 - col))) {
          fillRect(cx + col * scale, y + row * scale, scale, scale, c);
        }
      }
    }
    cx += CHAR_W * scale;
  }
}

function drawTextCentered(text: string, cx: number, y: number, scale: number, c: number[]): void {
  drawText(text, cx - Math.floor(textWidth(text, scale) / 2), y, scale, c);
}

function wrapText(text: string, maxWidth: number, scale: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur === "" ? w : cur + " " + w;
    if (textWidth(next, scale) <= maxWidth) {
      cur = next;
    } else {
      if (cur !== "") lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0; // filter: none
    raw.set(px.subarray(y * W * 4, (y + 1) * W * 4), y * (1 + W * 4) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- the screen
const WALLET = "6nx5sqmSVUddRj49p6EStXtFVfRXGewhdsLdtgad3Myi";
const FIRST_LINE =
  '"Minted the free badge, checked in on day one - the quest starts with one tap, and this is mine."';

function render(): void {
  // Background: solid dark navy with two subtle horizontal bands.
  fillRect(0, 0, W, H, BG);
  fillRect(0, 150, W, 4, [13, 20, 38, 255]);
  fillRect(0, 824, W, 4, [13, 20, 38, 255]);

  // Outer frame + gold top accent.
  strokeRect(28, 28, W - 56, H - 56, 2, PANEL_EDGE);
  fillRect(28, 28, W - 56, 5, GOLD);

  // Header.
  drawTextCentered("AGENTQUEST", 512, 62, 7, WHITE);
  drawTextCentered("PROFILE  ON  BNB  CHAIN", 512, 128, 2, GOLD);

  // Badge medallion: gold disc, dark inner disc, gold star, ring of dots.
  const bcx = 512;
  const bcy = 306;
  fillCircle(bcx, bcy, 128, GOLD_DARK);
  fillCircle(bcx, bcy, 122, GOLD);
  fillCircle(bcx, bcy, 104, DARK_INNER);
  strokeCircle(bcx, bcy, 104, 3, GOLD_LIGHT);
  drawStar(bcx, bcy - 6, 74, 30, GOLD);
  drawStar(bcx, bcy - 6, 30, 13, GOLD_LIGHT);
  drawTextCentered("AGENTQUEST BADGE", 512, 452, 4, GOLD_LIGHT);
  drawTextCentered("MINTED FREE  -  DAY ONE", 512, 494, 2, MUTED);

  // Streak card.
  const cardX = 92;
  const cardW = 840;
  fillRect(cardX, 540, cardW, 118, PANEL);
  strokeRect(cardX, 540, cardW, 118, 2, PANEL_EDGE);
  fillRect(cardX, 540, 5, 118, GOLD);
  drawText("CHECK-IN STREAK", cardX + 32, 560, 2, GOLD);
  drawText("DAY 1", cardX + 32, 588, 7, WHITE);
  drawText("1 DAY IN A ROW", cardX + 250, 616, 2, MUTED);
  // Seven day dots: day 1 filled gold with a check, days 2-7 outlined.
  const dotY = 600;
  const dotX0 = 700;
  for (let d = 0; d < 7; d++) {
    const dx = dotX0 + d * 34;
    if (d === 0) {
      fillCircle(dx, dotY, 14, GOLD);
      drawCheck(dx, dotY + 1, 6, [20, 26, 44, 255]);
    } else {
      strokeCircle(dx, dotY, 13, 3, MUTED);
    }
  }
  drawText("DAY 1 OF 7", dotX0 - 8, 630, 2, MUTED);

  // Wallet card.
  fillRect(cardX, 682, cardW, 128, PANEL);
  strokeRect(cardX, 682, cardW, 128, 2, PANEL_EDGE);
  fillRect(cardX, 682, 5, 128, GOLD);
  drawText("WALLET ADDRESS", cardX + 32, 702, 2, GOLD);
  drawText(WALLET.slice(0, 22), cardX + 32, 730, 4, WHITE);
  drawText(WALLET.slice(22), cardX + 32, 762, 4, WHITE);

  // First check-in line. Wrapped narrow so the three lines are balanced.
  drawTextCentered("MY FIRST CHECK-IN", 512, 842, 2, GOLD);
  const lines = wrapText(FIRST_LINE, 640, 3);
  let ly = 872;
  for (const line of lines) {
    drawTextCentered(line, 512, ly, 3, WHITE);
    ly += 30;
  }

  // Footer.
  drawTextCentered("3 DECEMBER 2026", 512, 972, 2, MUTED);
}

// ---------------------------------------------------------------- main
function main(): void {
  render();
  const png = encodePng();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR
    ? process.env.MAKEFUN_OUTPUT_DIR
    : path.join(process.cwd(), "output");
  // Never remove or chmod the output directory itself; only create it and
  // write the file inside it.
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes)`);
}

main();

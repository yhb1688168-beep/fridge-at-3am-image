// The Fridge at 3 a.m.
// Draws one PNG (1024x1024) pixel by pixel: inside a glowing fridge in the
// middle of the night, a cake with a missing slice points accusingly at the
// cheese sneaking away with frosting on its face and a fork in its hand.
// No dependencies, no network, no external assets; byte-identical every run.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const buf = new Uint8ClampedArray(W * H * 4);

type RGBA = [number, number, number, number];
const rgb = (hex: string, a = 255): RGBA => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
  a,
];

const INK = rgb("#26314d");
const WHITE = rgb("#ffffff");

function blend(x: number, y: number, c: RGBA): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  const a = c[3] / 255;
  buf[i] = c[0] * a + buf[i] * (1 - a);
  buf[i + 1] = c[1] * a + buf[i + 1] * (1 - a);
  buf[i + 2] = c[2] * a + buf[i + 2] * (1 - a);
  buf[i + 3] = 255;
}

// Fill every pixel in a bounding box whose centre passes `inside`.
function fill(
  x0: number, y0: number, x1: number, y1: number,
  c: RGBA, inside: (x: number, y: number) => boolean,
): void {
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, Math.ceil(x1)); x++) {
      if (inside(x + 0.5, y + 0.5)) blend(x, y, c);
    }
  }
}

function rect(x: number, y: number, w: number, h: number, c: RGBA): void {
  fill(x, y, x + w, y + h, c, (px, py) => px >= x && px < x + w && py >= y && py < y + h);
}

function rrect(x: number, y: number, w: number, h: number, r: number, c: RGBA): void {
  fill(x, y, x + w, y + h, c, (px, py) => {
    const dx = Math.max(x + r - px, px - (x + w - r), 0);
    const dy = Math.max(y + r - py, py - (y + h - r), 0);
    return dx * dx + dy * dy <= r * r && px >= x && px < x + w && py >= y && py < y + h;
  });
}

function circle(cx: number, cy: number, r: number, c: RGBA): void {
  fill(cx - r, cy - r, cx + r, cy + r, c, (px, py) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r);
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGBA): void {
  fill(cx - rx, cy - ry, cx + rx, cy + ry, c,
    (px, py) => ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1);
}

function polygon(points: Array<[number, number]>, c: RGBA): void {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  fill(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), c, (px, py) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

// Polygon scaled out from its centroid, drawn first as a chunky outline.
function outlinedPolygon(points: Array<[number, number]>, grow: number, c: RGBA): void {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  const grown = points.map(([x, y]): [number, number] => {
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.hypot(dx, dy) || 1;
    return [x + (dx / d) * grow, y + (dy / d) * grow];
  });
  polygon(grown, INK);
  polygon(points, c);
}

function line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGBA): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  fill(Math.min(x0, x1) - w, Math.min(y0, y1) - w, Math.max(x0, x1) + w, Math.max(y0, y1) + w, c,
    (px, py) => {
      const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
      return (px - (x0 + t * dx)) ** 2 + (py - (y0 + t * dy)) ** 2 <= (w / 2) ** 2;
    });
}

// A pair of cartoon eyes looking toward (lookX, lookY); brows optional.
function eyes(cx: number, cy: number, gap: number, r: number, lookX: number, lookY: number, angry = false): void {
  for (const s of [-1, 1]) {
    const ex = cx + s * gap;
    ellipse(ex, cy, r, r * 1.25, WHITE);
    fill(ex - r, cy - r * 1.25, ex + r, cy + r * 1.25, INK, (px, py) => {
      const d = ((px - ex) / r) ** 2 + ((py - cy) / (r * 1.25)) ** 2;
      return d <= 1 && d > 0.72;
    });
    circle(ex + lookX * r * 0.45, cy + lookY * r * 0.45, r * 0.42, INK);
    circle(ex + lookX * r * 0.45 + r * 0.14, cy + lookY * r * 0.45 - r * 0.14, r * 0.13, WHITE);
    if (angry) {
      line(ex - s * r * 0.2, cy - r * 1.05, ex + s * r * 1.05, cy - r * 1.75, r * 0.42, INK);
    }
  }
}

// Tiny 5x7 bitmap font, just the glyphs this picture needs.
const FONT: Record<string, string[]> = {
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function text(str: string, x: number, y: number, scale: number, c: RGBA): void {
  let cx = x;
  for (const ch of str) {
    const glyph = FONT[ch];
    if (glyph) {
      glyph.forEach((row, ry) => {
        [...row].forEach((bit, rx) => {
          if (bit === "1") rect(cx + rx * scale, y + ry * scale, scale, scale, c);
        });
      });
    }
    cx += 6 * scale;
  }
}

// ---------- night kitchen ----------
for (let y = 0; y < H; y++) {
  const t = y / H;
  rect(0, y, W, 1, [11 + 22 * t, 16 + 26 * t, 38 + 40 * t, 255]);
}
// deterministic stars, only where the fridge is not
let seed = 123456789;
const rand = (): number => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
for (let i = 0; i < 160; i++) {
  const x = rand() * W;
  const y = rand() * 760;
  if (x > 150 && x < 880 && y > 40) continue;
  circle(x, y, 1.6 + rand() * 1.8, rgb("#dfe8ff", 150 + rand() * 105));
}
// moon, top right
circle(932, 104, 46, rgb("#f7e7a8"));
circle(908, 88, 40, rgb("#141d3d"));
// wall clock showing 3:00, top left
circle(96, 110, 58, INK);
circle(96, 110, 50, rgb("#f4f1e6"));
for (let h = 0; h < 12; h++) {
  const a = (h / 12) * Math.PI * 2;
  circle(96 + Math.sin(a) * 40, 110 - Math.cos(a) * 40, h % 3 === 0 ? 4 : 2.2, INK);
}
line(96, 110, 96, 76, 7, INK); // minute hand up
line(96, 110, 124, 110, 9, INK); // hour hand on 3
circle(96, 110, 6, rgb("#e4572e"));
// floor
rect(0, 972, W, 52, rgb("#10182f"));
rect(0, 972, W, 5, rgb("#2a3860"));

// ---------- fridge shell ----------
rrect(168, 58, 688, 918, 38, INK);
rrect(176, 66, 672, 902, 32, rgb("#c9d4e2"));
rrect(204, 94, 616, 846, 24, INK);
// glowing interior, warm gradient
for (let y = 100; y < 934; y++) {
  const t = (y - 100) / 834;
  rect(210, y, 604, 1, [255 - 18 * t, 243 - 42 * t, 196 - 62 * t, 255]);
}
rrect(210, 100, 604, 834, 20, rgb("#ffffff", 0)); // no-op keeps edges honest
// side shading + top light glow
rect(210, 100, 26, 834, rgb("#d99a3d", 70));
rect(788, 100, 26, 834, rgb("#d99a3d", 70));
ellipse(512, 128, 250, 74, rgb("#ffffff", 120));
rrect(462, 106, 100, 20, 10, rgb("#fffbe8"));
rrect(462, 106, 100, 20, 10, rgb("#ffffff", 90));
// door handle on the right edge
rrect(822, 330, 16, 240, 8, INK);
rrect(825, 334, 10, 232, 5, rgb("#8fa3ba"));
// feet
rect(238, 962, 54, 18, INK);
rect(732, 962, 54, 18, INK);

// shelves
for (const sy of [338, 642]) {
  rect(210, sy, 604, 15, rgb("#93a9c0"));
  rect(210, sy, 604, 5, rgb("#c7d6e6"));
  rect(210, sy + 15, 604, 6, rgb("#7c5a24", 60));
}

// ---------- top shelf: witnesses looking down ----------
{ // milk carton
  outlinedPolygon([[252, 338], [252, 196], [306, 158], [360, 196], [360, 338]], 5, rgb("#f7f9fc"));
  polygon([[252, 196], [306, 158], [360, 196]], rgb("#4a90d9"));
  rect(252, 262, 108, 42, rgb("#4a90d9"));
  eyes(306, 232, 24, 13, 0.7, 0.8);
  line(292, 322, 320, 322, 6, INK);
}
{ // jam jar
  rrect(392, 218, 92, 120, 16, INK);
  rrect(397, 223, 82, 110, 13, rgb("#c62f4d"));
  rrect(388, 196, 100, 30, 8, INK);
  rrect(393, 200, 90, 22, 6, rgb("#e8b13c"));
  ellipse(438, 292, 30, 24, rgb("#f6e7d8"));
  eyes(438, 262, 19, 11, 0.8, 0.7);
}
{ // eggs in a tray, all staring
  rrect(512, 296, 176, 42, 10, INK);
  rrect(517, 301, 166, 32, 8, rgb("#b8c4d4"));
  for (const ex of [552, 600, 648]) {
    ellipse(ex, 282, 25, 32, INK);
    ellipse(ex, 282, 21, 28, rgb("#fdf6e9"));
    eyes(ex, 280, 9, 6.5, 0.8, 0.7);
  }
}
{ // soda can
  rrect(716, 206, 76, 132, 12, INK);
  rrect(721, 211, 66, 122, 9, rgb("#1fa8a0"));
  rect(721, 252, 66, 26, rgb("#f2f5f8"));
  ellipse(754, 224, 24, 8, rgb("#cfd8e2"));
  eyes(754, 300, 17, 10, -0.4, 0.85);
}

// ---------- middle shelf: the accusation ----------
// broccoli witness, left, pointing too
{
  outlinedPolygon([[226, 642], [240, 566], [266, 566], [280, 642]], 4, rgb("#8fce6e"));
  for (const [cx, cy, r] of [[224, 546, 32], [256, 520, 38], [288, 548, 31]] as const) {
    circle(cx, cy, r + 4, INK);
    circle(cx, cy, r, rgb("#3d9b4f"));
  }
  circle(242, 508, 9, rgb("#57b96a"));
  circle(278, 534, 8, rgb("#57b96a"));
  eyes(253, 588, 14, 9, 0.9, 0.2);
  line(274, 602, 316, 582, 15, INK);
  line(274, 602, 316, 582, 9, rgb("#8fce6e"));
  circle(320, 580, 10, rgb("#8fce6e"));
}

// the cake, missing a slice
{
  ellipse(462, 636, 172, 24, INK);
  ellipse(462, 632, 164, 21, rgb("#e8eef5"));
  ellipse(462, 630, 122, 14, rgb("#c9d6e4"));
  rrect(320, 440, 288, 192, 18, INK);
  rrect(327, 447, 274, 178, 14, rgb("#f28bb4"));
  // frosting top with drips
  rrect(327, 447, 274, 44, 14, rgb("#fff3f7"));
  for (const [dx, len] of [[354, 34], [410, 52], [476, 30], [540, 46], [574, 28]] as const) {
    rrect(dx, 478, 24, len, 12, rgb("#fff3f7"));
  }
  // cherries
  for (const cx of [376, 462, 548]) {
    circle(cx, 452, 17, INK);
    circle(cx, 452, 14, rgb("#d92638"));
    circle(cx - 5, 446, 4.5, WHITE);
  }
  // the missing slice: cut face showing sponge layers
  outlinedPolygon([[601, 466], [601, 625], [524, 548]], 4, rgb("#ffe3b3"));
  line(596, 508, 560, 508, 9, rgb("#f28bb4"));
  line(596, 548, 536, 548, 9, rgb("#f28bb4"));
  line(596, 588, 560, 588, 9, rgb("#f28bb4"));
  // sprinkles
  const sprinkleCols = ["#ffd23c", "#3ca6ff", "#7be495", "#ffffff"];
  [[364, 560], [416, 596], [360, 606], [492, 600], [444, 556], [392, 528]].forEach(([x, y], i) => {
    line(x - 7, y + 4, x + 7, y - 4, 6, rgb(sprinkleCols[i % 4]));
  });
  // furious face, glaring right
  eyes(440, 532, 42, 21, 1, 0, true);
  ellipse(440, 592, 20, 25, INK);
  ellipse(440, 598, 13, 16, rgb("#8e2434"));
  ellipse(440, 608, 10, 7, rgb("#e56b7f"));
  // accusing arm
  line(600, 556, 662, 514, 26, INK);
  line(600, 556, 662, 514, 17, rgb("#f28bb4"));
  circle(670, 510, 15, INK);
  circle(670, 510, 11, rgb("#f28bb4"));
  line(678, 504, 702, 494, 11, INK);
  line(678, 504, 702, 494, 6, rgb("#f28bb4"));
}

// crumbs trailing from cake to culprit
for (const [x, y, r] of [[606, 634, 6], [640, 640, 5], [676, 632, 7], [706, 640, 5]] as const) {
  circle(x, y, r, rgb("#e8a34c"));
}

// the cheese, caught mid-sneak: frosting on its face, fork in hand
{
  // tiptoe legs + shoes
  line(690, 618, 680, 652, 17, INK);
  line(746, 618, 760, 646, 17, INK);
  ellipse(674, 656, 22, 10, INK);
  ellipse(674, 653, 19, 8, rgb("#e4572e"));
  ellipse(766, 650, 22, 10, INK);
  ellipse(766, 647, 19, 8, rgb("#e4572e"));
  // wedge body
  outlinedPolygon([[634, 626], [772, 626], [772, 478]], 5, rgb("#ffc93c"));
  // holes
  for (const [x, y, r] of [[736, 592, 15], [692, 612, 11], [752, 530, 11], [712, 574, 8]] as const) {
    circle(x, y, r, rgb("#e8a81c"));
    circle(x - r * 0.25, y - r * 0.25, r * 0.55, rgb("#f5bc2e"));
  }
  // guilty face looking back at the cake
  eyes(726, 538, 19, 12, -1, -0.15);
  // frosting smear across its face
  ellipse(714, 576, 34, 17, rgb("#fff3f7"));
  ellipse(688, 562, 19, 13, rgb("#f28bb4"));
  ellipse(740, 588, 17, 11, rgb("#f28bb4"));
  ellipse(706, 590, 14, 9, rgb("#fff3f7"));
  // nervous mouth under the frosting
  line(716, 604, 732, 598, 6, INK);
  line(732, 598, 746, 605, 6, INK);
  // arm holding the fork, frosting still on it
  line(766, 566, 796, 532, 20, INK);
  line(766, 566, 796, 532, 12, rgb("#ffc93c"));
  circle(800, 528, 12, INK);
  circle(800, 528, 9, rgb("#ffc93c"));
  line(802, 524, 798, 464, 9, rgb("#9fb2c8"));
  for (const dx of [-11, 0, 11]) line(798 + dx, 464, 798 + dx, 432, 6, rgb("#9fb2c8"));
  line(786, 464, 810, 464, 7, rgb("#9fb2c8"));
  ellipse(798, 448, 16, 12, rgb("#fff3f7"));
  ellipse(788, 438, 10, 8, rgb("#f28bb4"));
  // sweat drops of guilt
  for (const [x, y] of [[788, 496], [762, 452]] as const) {
    polygon([[x, y - 18], [x - 10, y + 8], [x + 10, y + 8]], rgb("#7fd4ff"));
    circle(x, y + 6, 10, rgb("#7fd4ff"));
    circle(x - 3, y + 2, 3.5, WHITE);
  }
}

// speech bubble from the cake
{
  polygon([[452, 442], [486, 398], [528, 440]], INK);
  polygon([[458, 438], [488, 404], [520, 436]], WHITE);
  rrect(348, 356, 448, 84, 24, INK);
  rrect(355, 363, 434, 70, 19, WHITE);
  text("IT WAS HIM!", 386, 379, 6, INK);
}

// ---------- bottom shelf: the night owls ----------
{ // leftovers container
  rrect(244, 800, 168, 128, 16, INK);
  rrect(251, 807, 154, 114, 12, rgb("#bfe0f2"));
  rrect(236, 776, 184, 34, 12, INK);
  rrect(242, 781, 172, 24, 9, rgb("#4a90d9"));
  ellipse(328, 886, 52, 26, rgb("#f2c14e"));
  eyes(328, 848, 26, 14, 0.55, -0.8);
  line(314, 884, 342, 884, 6, INK);
}
{ // pickle jar
  rrect(462, 770, 104, 158, 18, INK);
  rrect(469, 777, 90, 144, 14, rgb("#cfe8c8"));
  rrect(456, 744, 116, 32, 9, INK);
  rrect(462, 749, 104, 22, 7, rgb("#e8b13c"));
  for (const [x, y] of [[496, 850], [532, 866], [514, 812]] as const) {
    ellipse(x, y, 17, 40, rgb("#4d9b47"));
    circle(x - 5, y - 14, 4, rgb("#7cc474"));
    circle(x + 6, y + 10, 4, rgb("#7cc474"));
  }
  eyes(514, 822, 20, 11, 0.5, -0.85);
}
{ // ketchup bottle
  outlinedPolygon([[626, 928], [626, 830], [656, 786], [686, 830], [686, 928]], 5, rgb("#d92638"));
  polygon([[648, 788], [664, 788], [660, 748], [652, 748]], INK);
  polygon([[650, 786], [662, 786], [659, 754], [653, 754]], rgb("#f2f5f8"));
  ellipse(656, 872, 24, 32, rgb("#fdf3e3"));
  eyes(656, 842, 15, 9, 0.6, -0.8);
  line(646, 896, 666, 896, 5, INK);
}
{ // pudding cup in a party hat
  outlinedPolygon([[724, 928], [736, 836], [800, 836], [812, 928]], 5, rgb("#f6e7d8"));
  rect(736, 836, 64, 20, rgb("#8a5a33"));
  ellipse(768, 888, 26, 20, rgb("#c98d54"));
  eyes(768, 872, 16, 10, -0.5, -0.8);
  outlinedPolygon([[744, 820], [768, 748], [792, 820]], 4, rgb("#7b5ea7"));
  circle(768, 744, 11, INK);
  circle(768, 744, 8, rgb("#ffd23c"));
  line(756, 792, 780, 792, 7, rgb("#ffd23c"));
}

// soft glow spilling from the fridge onto the floor
ellipse(512, 986, 300, 26, rgb("#ffe9b0", 70));

// ---------- PNG encoding ----------
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const b of data) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const raw = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0; // filter: none
  Buffer.from(buf.buffer, y * W * 4, W * 4).copy(raw, y * (1 + W * 4) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // colour type RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);

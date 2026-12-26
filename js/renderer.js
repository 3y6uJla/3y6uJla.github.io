import { ASPECT, BRIGHTNESS, GLOW, GRID, PALETTE } from './config.js';
import { clamp, round } from './math.js';
import { createDisplay } from './display.js';

function gradient(stops, count = 256) {
  return Array.from({ length: count }, (_, i) => {
    const t = i * (stops.length - 1) / (count - 1);
    const j = Math.min(Math.floor(t), stops.length - 2);
    return stops[j].map((x, k) => Math.floor(x + (stops[j + 1][k] - x) * (t - j)));
  });
}

function colors() {
  const palette = PALETTE.map(s => s.slice(1).match(/../g).map(hex => parseInt(hex, 16)));
  const ink = gradient([...palette.slice(3), palette.at(-1)]);
  ink.splice(0, 17, ...gradient([palette[0], ink[17]], 17));
  const paper = gradient([...palette.slice(0, 5), palette[6].map(v => v * .82),
    palette[10].map(v => v * .78), palette[12]]);
  // Те же 64 уровня на цветовую шкалу, что в ANSI TrueColor.
  return [...ink, ...paper].filter((_, i) => i % 4 === 0);
}

// Скользящая сумма с нулями за краями. Шаг 1 для строк, w для столбцов.
function blur(src, dst, length, lines, step, stride, radius) {
  const r = Math.max(1, Math.floor(radius));
  for (let line = 0; line < lines; line++) {
    let i = line * stride, sum = 0;
    for (let j = 0; j < Math.min(r, length); j++) sum += src[i + j * step];
    for (let j = 0; j < length; j++, i += step) {
      if (j + r < length) sum += src[i + r * step];
      if (j > r) sum -= src[i - (r + 1) * step];
      dst[i] = sum / (2 * r + 1);
    }
  }
}

export class Cells {
  constructor(w, h) {
    this.inner = new Float32Array(w * h);
    this.wide = new Float32Array(w * h);
    this.temp = new Float32Array(w * h);
    this.level = new Float32Array(w * h);
    this.packed = new Uint8Array(4 * w * h);
  }

  encode({ w, h, lum, text }) {
    const { inner, wide, temp, level, packed } = this;
    for (let i = 0; i < lum.length; i++) level[i] = clamp(lum[i] * BRIGHTNESS);
    blur(level, temp, h, w, w, 1, 1);
    blur(temp, inner, w, h, 1, w, 2);
    for (let pass = 0; pass < 2; pass++) {
      blur(pass ? wide : inner, temp, w, h, 1, w, w / 28);
      blur(temp, wide, h, w, w, 1, w / (28 * ASPECT));
    }
    for (let i = 0; i < lum.length; i++) {
      const l = level[i];
      const halo = GLOW * (.38 * wide[i] + .109 * inner[i] + .09 * Math.sqrt(Math.max(0, wide[i])));
      const bg = clamp(halo + .46 * l ** 1.85);
      const mist = l <= .002 && halo > .125;
      packed[4 * i] = mist ? 46 : l < .01 ? 32 : text[i];
      packed[4 * i + 1] = mist ? 64 + (Math.min(255, (halo + .062) * 255) >> 2) : round(l * 255) >> 2;
      packed[4 * i + 2] = 64 + (round(bg * 255) >> 2);
    }
    return packed;
  }
}

export function grid(width, height) {
  const ratio = width / height;
  const portrait = clamp((1.5 - ratio) / .75);
  const w = Math.round(GRID.columns + portrait * (GRID.portraitColumns - GRID.columns));
  const h = Math.max(1, Math.min(GRID.maxRows, Math.round(w / (ratio * ASPECT))));
  return { w, h };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.display = createDisplay(canvas, colors());
  }

  resize(width, height, w, h, dpr) {
    const scale = Math.min(dpr, Math.sqrt(GRID.maxPixels / (width * height)));
    const pw = Math.max(1, Math.round(width * scale)), ph = Math.max(1, Math.round(height * scale));
    if (this.canvas.width !== pw) this.canvas.width = pw;
    if (this.canvas.height !== ph) this.canvas.height = ph;
    // Одинаковый масштаб по обеим осям. Остатки от округления сетки
    // делим между противоположными полями.
    const cell = Math.min(pw / w, ph / (h * ASPECT));
    this.display.resize(w, h, cell);
    this.cells = new Cells(w, h);
  }

  draw(frame) {
    this.display.draw(this.cells.encode(frame));
  }
}

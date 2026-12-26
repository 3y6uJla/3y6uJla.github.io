import { ASPECT, GRID, NAME } from './config.js';
import { clamp, round } from './math.js';

// Координаты штрихов из typography.py. Шесть чисел обозначают
// две контрольные точки и конец кубического сегмента.
const glyphs = {
  '3': [78, [[[11,23], [15,4,65,2,65,29], [65,43,53,48,34,48]],
             [[33,48], [54,48,69,52,69,69], [69,98,15,97,9,76]]]],
  y: [73, [[[9,34], [36,91]], [[64,34], [37,96], [30,115,23,119,10,119]]]],
  '6': [78, [[[62,14], [39,0,9,15,9,56], [9,81,20,91,40,91],
              [79,91,79,43,42,43], [26,43,15,50,10,60]]]],
  u: [73, [[[9,34], [9,68], [9,100,54,97,64,70]], [[64,34], [64,91]]]],
  J: [70, [[[30,9], [61,9], [61,63], [61,100,11,100,9,70]]]],
  l: [35, [[[9,7], [9,73], [9,86,13,91,26,91]]]],
  a: [76, [[[66,34], [66,91]], [[66,61], [66,25,9,22,9,62], [9,101,66,100,66,62]]]],
};

function* lines([start, ...segments]) {
  for (const segment of segments) {
    if (segment.length === 2) {
      yield [start, segment];
      start = segment;
      continue;
    }
    const a = start;
    for (let i = 1; i <= 15; i++) {
      const t = i / 15, v = 1 - t;
      const end = a.map((x, k) => v ** 3 * x + 3 * t * v * v * segment[k] +
        3 * t * t * v * segment[k + 2] + t ** 3 * segment[k + 4]);
      yield [start, end];
      start = end;
    }
  }
}

function strokes(w, h) {
  const gap = 17;
  const length = [...NAME].reduce((sum, ch) => sum + glyphs[ch][0] + gap, -gap);
  const width = Math.min(w * .755, h * ASPECT * length / 170);
  let height = Math.min(16, h * .61, width * 127 / length / ASPECT);
  if (w >= 65) height = Math.max(Math.min(8, h * .68), height);
  const sy = 127 / height, sx = length / width;
  const aa = Math.max(.5, .47 * sy);
  const mask = new Float64Array(w * h);
  let offset = 0;
  for (const ch of NAME) {
    const [advance, paths] = glyphs[ch];
    const segments = paths.flatMap(path => [...lines(path)]);
    for (let col = 0; col < w; col++) {
      const x = (col + .5 - w / 2) * sx + length / 2 - offset;
      if (x <= -10 || x >= advance + 10) continue;
      for (let row = 0; row < h; row++) {
        const y = (row + .5 - h / 2) * sy + (NAME.includes('y') ? 60 : 50);
        if (y < -20 || y > 145) continue;
        let dist = Infinity;
        // Минимальное расстояние до штриха с полукруглыми концами.
        for (const [a, b] of segments) {
          const ux = b[0] - a[0], uy = b[1] - a[1];
          const dx = x - a[0], dy = y - a[1];
          const t = clamp((ux * dx + uy * dy) / (ux * ux + uy * uy));
          dist = Math.min(dist, (dx - ux * t) ** 2 + (dy - uy * t) ** 2);
        }
        const k = row * w + col;
        mask[k] = Math.max(mask[k], clamp(.5 + (9.1 - Math.sqrt(dist)) / (2 * aa)));
      }
    }
    offset += advance + gap;
  }
  return mask;
}

// Запасная маска для других печатных ASCII-имён. В кадре по-прежнему
// видны только отдельные символы, заполняющие ячейки этой маски.
function systemFont(w, h) {
  const src = document.createElement('canvas');
  const ctx = src.getContext('2d');
  const font = 'bold 128px ' + GRID.font;
  ctx.font = font;
  const metrics = ctx.measureText(NAME);
  src.width = Math.ceil(metrics.width);
  src.height = Math.ceil(metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent);
  ctx.font = font;
  ctx.fillText(NAME, 0, metrics.actualBoundingBoxAscent);
  const width = Math.max(1, Math.min(round(.76 * w), round(16 * ASPECT * src.width / src.height)));
  const height = Math.max(1, Math.min(round(.65 * h), 16, round(width * src.height / src.width / ASPECT)));
  const dst = document.createElement('canvas');
  dst.width = w;
  dst.height = h;
  const out = dst.getContext('2d');
  out.imageSmoothingQuality = 'high';
  out.drawImage(src, (w - width) >> 1, (h - height) >> 1, width, height);
  const pixels = out.getImageData(0, 0, w, h).data;
  return Float64Array.from({ length: w * h }, (_, k) => pixels[4 * k + 3] / 255);
}

export class Title {
  constructor(w, h) {
    const mask = [...NAME].every(ch => glyphs[ch]) ? strokes(w, h) : systemFont(w, h);
    const ink = NAME + '*' + NAME + '#';
    this.cells = [];
    let top = h, bottom = 0;
    for (let i = 0; i < mask.length; i++) {
      const x = i % w, y = Math.floor(i / w);
      const face = mask[i] > .24;
      const shade = Math.max(x && y ? mask[i - w - 1] * .29 : 0,
        w >= 160 && x >= 2 && y ? mask[i - w - 2] * .215 : 0);
      if (!face && shade <= .1) continue;
      const rim = face && !(mask[i - 1] > .24 && mask[i + 1] > .24 &&
        mask[i - w] > .24 && mask[i + w] > .24);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      this.cells.push({ i, x, y, face, rim, level: shade, phase: (x + .6 * y - .3 * h) / w,
        letter: ink.charCodeAt((x + 3 * y) % ink.length) });
    }
    for (const cell of this.cells) {
      const frac = (cell.y - top) / Math.max(1, bottom - top);
      if (cell.face) cell.level = (.87 - .34 * frac + .138 * cell.rim) * (.57 + .43 * mask[cell.i]);
    }
  }

  light(cell, t) {
    const sweep = (cell.phase - (-.1 + 1.24 * (t - 12.94) / 2)) / .079;
    return cell.level * (1 + .026 * Math.sin((t - 13) * 4.8) + .53 * Math.exp(-sweep * sweep));
  }

  draw(frame, t) {
    for (const cell of this.cells) {
      frame.lum[cell.i] = this.light(cell, t);
      frame.text[cell.i] = cell.letter;
    }
  }
}

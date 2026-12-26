import { ASPECT, FLIGHT, NAME, PARTICLES } from './config.js';
import { clamp, ease, round } from './math.js';
import { random } from './random.js';

const pool = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ<>?:;%$&*/+!';
const sparks = '.:+*' + NAME + '@';

export function flight(t) {
  const a = ease((t - 9) / .36);
  const p = clamp((t - 9.36) / 1.64);
  return [FLIGHT[0] * (.76 * p ** 1.87 - .041 * a), FLIGHT[1] * (.965 * p ** 2.52 - .061 * a)];
}

function scatter(frame, x, y, level, char) {
  const col = round(x), row = round(y);
  if (level <= .015 || col < 0 || row < 0 || col >= frame.w || row >= frame.h) return;
  const index = row * frame.w + col;
  if (level + .00001 >= frame.lum[index]) {
    frame.lum[index] = Math.max(level, frame.lum[index]);
    frame.text[index] = char;
  }
}

export class Sparks {
  constructor(w, h, size, title) {
    this.size = size;
    this.title = title;
    const rng = random(763);
    const matrix = (rows, cols) => Array.from({ length: rows }, () => Float64Array.from({ length: cols }, rng));
    const n = round(PARTICLES * Math.min(1.7, w * h / 8500) ** .6);
    this.orbit = matrix(8, n);
    this.embers = matrix(6, n >> 2);
    const [a, b, c, d, e, g, k, j] = matrix(8, title.cells.length);
    this.particles = title.cells.map((target, i) => {
      const birth = 8.55 + 1.97 * a[i];
      const delay = (1 - target.rim) * .28 + .27 * k[i] + .11 * target.x / w;
      const seed = Math.floor(c[i] * 20003);
      const angle = b[i] * 2 * Math.PI;
      const [sx, sy] = flight(birth);
      const r = (.07 + .94 * d[i]) * size * (1 - .82 * ease((birth - 9.36) / 1.72));
      return {
        target, birth, delay, seed,
        x0: w * (.5 + sx) + r * Math.cos(angle),
        y0: h * (.47 + sy) + r * .73 * Math.sin(angle) / ASPECT,
        vx: w * (.04 * FLIGHT[0] + .12 * (e[i] - .5) - .08 * Math.sin(angle)),
        vy: h * (.07 * FLIGHT[1] + .18 * (g[i] - .5) + .12 * Math.cos(angle)),
        ax: w * .05 * (g[i] - .5), ay: h * .052 * (e[i] - .32),
        curve: (j[i] - .5) * .54, intensity: .085 + .83 * c[i] ** 3,
      };
    });
  }

  draw(frame, t) {
    const { w, h } = frame;
    const [a, b, c, d, e, g, k, j] = this.orbit;
    if (t > 0 && t < 1.78) {
      for (let i = 0; i < a.length; i++) {
        const age = t - .53 * a[i], p = ease(age / 1.26);
        const theta = b[i] * 6.283 + p * 1.72;
        const radius = this.size * (.14 + .92 * c[i]) * (.32 + .68 * p);
        const level = (.18 + .52 * g[i]) * ease(age / .34) * (1 - ease((age - .39) / .84));
        scatter(frame, w * .5 + radius * Math.cos(theta), h * .48 + radius * Math.sin(theta) * .67 / ASPECT,
          level, pool.charCodeAt(j[i] * pool.length));
      }
    }
    if (t < 6 || t >= 15) return;
    if (t < 11.6) {
      for (let i = 0; i < a.length; i++) {
        const age = t - (6.13 + 3.32 * a[i]), life = 1.1 + 2.25 * b[i];
        if (age <= 0 || age >= life) continue;
        const theta = c[i] * 6.283 + age * (1.9 + d[i] * 1.6) + .48 * age ** 2;
        const radius = this.size * (.72 + .54 * g[i] + .135 * age);
        const y = h * (.5 + .34 * (e[i] - .5) - .049 * age) + .47 * radius * Math.sin(theta) / ASPECT;
        const level = (.32 + .67 * j[i]) * ease(age / .47) * ease((life - age) / .77) * ease((11.6 - t) / 1.6);
        scatter(frame, w * .5 + radius * Math.cos(theta), y, level, sparks.charCodeAt(sparks.length * k[i]));
      }
    }
    if (t > 8.55 && t < 13) {
      for (const s of this.particles) {
        const age = t - s.birth;
        if (age <= 0) continue;
        // Баллистика сменяется сборкой. Смещение поперёк пути
        // исчезает на обоих концах дуги. У каждой ячейки своя цель.
        const x = s.x0 + age * (s.vx + .5 * s.ax * age);
        const y = s.y0 + age * (s.vy + .5 * s.ay * age);
        const p = ease((t - 11 - s.delay) / (1.31 - .33 * s.delay));
        const bow = s.curve * 4 * p * (1 - p);
        const dx = s.target.x - x, dy = s.target.y - y;
        const settled = ease((p - .74) / .26);
        let level = s.intensity * ease(age / .32) * (1 - .18 * ease(age / 2));
        if (settled) level += (this.title.light(s.target, t) - level) * settled;
        const glyph = p > .98 ? s.target.letter :
          pool.charCodeAt((s.seed + (p > .68 ? Math.floor(t * 17) : 0)) % pool.length);
        scatter(frame, x + dx * p - bow * dy * ASPECT, y + dy * p + bow * dx / ASPECT, level, glyph);
      }
    }
    if (t > 11.8) {
      const [a, b, c, d, e, g] = this.embers;
      const age = t - 11.8;
      for (let i = 0; i < a.length; i++) {
        const x = w * (.08 + .84 * a[i] + .026 * (c[i] - .5) * age);
        const y = h * (.5 + (.12 + .26 * d[i]) * Math.sign(b[i] - .5) - .031 * age);
        const level = (.15 + .63 * g[i]) * ease(age / .8) * ease((1.68 + 1.5 * e[i] - age) / 1.38);
        scatter(frame, x, y, level, d[i] > .71 ? 43 : 46);
      }
    }
  }
}

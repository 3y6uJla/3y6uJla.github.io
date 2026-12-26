import { ASPECT, DETAIL, LAYERS, NAME } from './config.js';
import { clamp, round } from './math.js';
import { random } from './random.js';

// Две ручки кубической кривой в плоскости (радиус, высота),
// её край, угловая полуширина лепестка и наклон спирали.
const profiles = [
  [.115, .02, .092, .24, .094, .368, 2.12, .64],
  [.205, .06, .175, .29, .205, .402, 1.52, .45],
  [.32, .03, .253, .395, .36, .423, 1.49, .365],
  [.445, -.01, .370, .41, .548, .364, 1.22, .31],
  [.57, -.16, .513, .30, .810, .139, 1.01, .235],
  [.55, -.26, .762, .134, 1.09, -.151, .808, .152],
];
const words = NAME + ' ' + NAME + ' in bloom ' + NAME + ' rose ' + NAME + ' love bloom ';
const dark = '.:;~_+irslt!|/\\(){}[]?';
const bright = 'mwqpdbkhao*#MW&8%B@$';

function layout(density) {
  const petals = [];
  let count = 0;
  LAYERS.forEach((amount, layer) => {
    const f = layer / Math.max(1, LAYERS.length - 1);
    const i = Math.floor(f * 5);
    const profile = profiles[i].map((p, k) =>
      p + (profiles[Math.min(5, i + 1)][k] - p) * (5 * f - i));
    for (let j = 0; j < amount; j++) {
      const angle = 2 * Math.PI * j / amount + layer * 2.39996 + .084 * Math.sin(43 * layer + 21 * j);
      const seed = 300 + petals.length;
      const rng = random(seed);
      const jitter = () => rng() * 2 - 1;
      const span = profile[6] * (1 + .095 * jitter());
      const radius = profile[4] * (1 + .088 * jitter());
      const height = profile[5] + (.018 + .048 * f) * jitter();
      const n = Math.max(15, round(2 * radius * span * density * 1.05));
      const m = Math.max(16, round(density * .8));
      const anchor = count + round(.72 * (m - 1)) * n + (n >> 1);
      petals.push({ f, angle, seed, span, radius, height, n, m, anchor, profile,
        phase: angle * 3.1 + jitter(), tilt: (.025 + .052 * f) * jitter(), start: count });
      count += n * m;
    }
  });
  return { petals, count };
}

function buildPetal(mesh, petal, id, scale) {
  const { f, angle, seed, span, radius, height, n, m, profile, phase, tilt, start } = petal;
  const [a, b, c, d, , , , slope] = profile;
  const { points, normals, lightBase, texture, line, outer, petalId } = mesh;
  const { sin, cos, abs, exp, fround } = Math;
  // u идёт поперёк лепестка, v от основания к свободному краю.
  // Сетка уплотняется к краю, где профиль резко загибается.
  for (let col = 0; col < n; col++) {
    const u = fround(2 * col / (n - 1) - 1);
    const edge = u * u;
    const wave = (.007 + .02 * f) * (sin(5 * u + phase) + .47 * cos(9 * u - phase) + .25 * sin(16 * u + phase));
    const roll = (.12 - .1 * f) * edge + .075 * u ** 6 + .07 * (1 - f) * u;
    const endR = radius * (1 + slope * u - (.05 + .18 * f) * edge - .275 * f ** 3 * u ** 6 + wave);
    const endZ = height - roll + tilt * u + wave;
    for (let row = 0; row < m; row++) {
      const k = start + row * n + col;
      const v = fround(1 - .8 * (1 - row / (m - 1)) ** 1.65);
      const q = 1 - v;
      const r = q ** 3 * .09 * radius + 3 * q * q * v * a +
        3 * q * v * v * c * (1 + .65 * slope * u - .18 * edge) + v ** 3 * endR;
      const z = -.535 * q ** 3 + 3 * q * q * v * b +
        3 * q * v * v * (d - .13 * edge + wave) + v ** 3 * endZ;
      const theta = angle + span * u * (.64 + .44 * v - .08 * edge) +
        (.36 + .34 * (1 - f)) * q + .05 * sin(4 * u + phase) * v;
      const x = r * cos(theta), y = r * sin(theta);
      // Вторая тройка координат задаёт смещение бутона и разлёт при вращении.
      const bend = v * v * (.11 + .89 * f);
      const p = k * 6;
      points[p] = x;
      points[p + 1] = y;
      points[p + 2] = z;
      points[p + 3] = x * bend;
      points[p + 4] = y * bend;
      points[p + 5] = -.95 * bend * radius;
      const lip = Math.min(q * (1.22 - .50 * f), (1 - abs(u)) * radius * span * 1.6);
      lightBase[k] = .05 + .23 * v ** 5 + 1.2 * exp(-14.5 * lip) + .015 * cos(u * 43 + 4 * v + phase);
      const s = u * radius * span * (.88 + .12 * v) + .11 * sin(4 * v + phase) + seed % 19;
      texture[k] = Math.floor(s * scale);
      line[k] = Math.floor((v * (.8 + .38 * f) + .03 * u) * scale / ASPECT);
      outer[k] = id >= (mesh.petals.length >> 1) && v > .60;
      petalId[k] = id;
    }
  }

  // Нормаль — нормированное векторное произведение касательных.
  // На границах используем одностороннюю разность, как в np.gradient.
  for (let row = 0; row < m; row++) {
    for (let col = 0; col < n; col++) {
      const k = start + row * n + col;
      const right = 6 * (k + (col < n - 1 ? 1 : 0)), left = 6 * (k - (col > 0 ? 1 : 0));
      const up = 6 * (k + (row < m - 1 ? n : 0)), down = 6 * (k - (row > 0 ? n : 0));
      const ux = points[right] - points[left], vx = points[up] - points[down];
      const uy = points[right + 1] - points[left + 1], vy = points[up + 1] - points[down + 1];
      const uz = points[right + 2] - points[left + 2], vz = points[up + 2] - points[down + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const len = Math.max(1e-8, Math.sqrt(x * x + y * y + z * z));
      normals[3 * k] = x / len;
      normals[3 * k + 1] = y / len;
      normals[3 * k + 2] = z / len;
    }
  }
}

export function createMesh(scale, quality) {
  const density = Math.max(28, Math.min(235, scale * (quality ? 2.45 : 1.65) * DETAIL));
  const { petals, count } = layout(density);
  const mesh = {
    petals, points: new Float32Array(count * 6), normals: new Float32Array(count * 3),
    lightBase: new Float32Array(count), texture: new Int32Array(count),
    line: new Int16Array(count), outer: new Uint8Array(count), petalId: new Uint16Array(count),
  };
  petals.forEach((petal, id) => buildPetal(mesh, petal, id, scale));
  return mesh;
}

function rotation(az, el, roll) {
  const c = Math.cos(az), s = Math.sin(az);
  const a = Math.cos(el), b = Math.sin(el);
  const d = Math.cos(roll), e = Math.sin(roll);
  // Произведение Ry(крен) · Rx(высота камеры) · Rz(азимут).
  return [d * c - e * a * s, -d * s - e * a * c, e * b,
    b * s, b * c, a, -e * c - d * a * s, e * s - d * a * c, d * b].map(Math.fround);
}

export class Rose {
  constructor(w, h, scale, quality, mesh = createMesh(scale, quality)) {
    this.w = w;
    this.h = h;
    this.scale = scale;
    this.mesh = mesh;
    this.ss = quality ? 2 : 1;
    this.depth = new Int32Array(w * h * 2 * this.ss);
    this.ids = new Int32Array(this.depth.length);
    this.ref = new Int32Array(mesh.petals.length);
  }

  project(cx, cy, scale, mat, bend) {
    const { points, petals } = this.mesh;
    const { ss, depth, ids } = this;
    const sw = this.w * ss, sh = this.h * 2;
    const [a, b, c, d, e, f, g, h, i] = mat;
    depth.fill(0);
    // В каждой подячейке оставляем ближайшую точку. При равной глубине
    // выигрывает больший индекс, как при сравнении 64-битных пар в Python.
    for (let p = 0, k = 0; p < points.length; p += 6, k++) {
      const x = points[p] + points[p + 3] * bend;
      const y = points[p + 1] + points[p + 4] * bend;
      const z = points[p + 2] + points[p + 5] * bend;
      const distance = g * x + h * y + i * z;
      const factor = scale * 6.5 / (6.5 - distance);
      const col = ((cx + (a * x + b * y + c * z) * factor) * ss) | 0;
      const row = ((cy - (d * x + e * y + f * z) * factor / ASPECT) * 2) | 0;
      if (row < 0 || row >= sh || col < 0 || col >= sw) continue;
      const index = row * sw + col;
      const code = ((distance + 3) * 1e6) | 0;
      if (code >= depth[index]) {
        depth[index] = code;
        ids[index] = k;
      }
    }
    for (let j = 0; j < petals.length; j++) {
      const p = 6 * petals[j].anchor;
      const x = points[p] + points[p + 3] * bend, y = points[p + 1] + points[p + 4] * bend;
      const z = points[p + 2] + points[p + 5] * bend;
      this.ref[j] = round(cx + (a * x + b * y + c * z) * scale * 6.5 / (6.5 - g * x - h * y - i * z));
    }
  }

  draw(frame, cx, cy, scale, angles, bend, light, appear, fade) {
    const mat = rotation(...angles);
    if (Math.abs(bend) <= .0001) bend = 0;
    this.project(cx, cy, scale, mat, bend);
    const { points, normals, lightBase, texture, line, outer, petalId } = this.mesh;
    const { w, h, ss, depth, ids, ref } = this;
    const sw = w * ss, total = depth.length;
    const [a, b, c, d, e, f, g, j, l] = mat;
    const [lx, ly, lz] = light;
    for (let cell = 0; cell < w * h; cell++) {
      const col = cell % w;
      const first = (cell * 2 - col) * ss;
      let best = 0, p = -1, sum = 0, max = 0;
      for (let sub = 0; sub < 2 * ss; sub++) {
        const pos = first + (sub < ss ? sub : sw + sub - ss);
        const z = depth[pos];
        if (!z) continue;
        const k = ids[pos];
        if (z > best || (z === best && k > p)) {
          best = z;
          p = k;
        }
        const x = normals[3 * k], y = normals[3 * k + 1], nz = normals[3 * k + 2];
        const facing = g * x + j * y + l * nz;
        const dot = lx * (a * x + b * y + c * nz) + ly * (d * x + e * y + f * nz) + lz * facing;
        const diffuse = Math.max(0, facing < 0 ? -dot : dot);
        const rim = 1 - Math.abs(facing);
        // Перепады глубины по четырём соседям дают тень на дальнем
        // лепестке и освещённую кромку на ближнем.
        const left = depth[pos % sw ? pos - 1 : pos + sw - 1] - z;
        const right = depth[(pos + 1) % sw ? pos + 1 : pos + 1 - sw] - z;
        const up = depth[pos < sw ? pos + total - sw : pos - sw] - z;
        const down = depth[pos + sw < total ? pos + sw : pos + sw - total] - z;
        const shade = shadow(left) + shadow(right) + shadow(up) + shadow(down);
        const top = edge(left) + edge(right) + edge(up) + edge(down);
        const height = points[k * 6 + 2] + points[k * 6 + 5] * bend;
        const value = Math.max(.055, Math.min(1, lightBase[k] + .195 * diffuse +
          .33 * rim * rim * rim + .05 * (z * 1e-6 - 3) + .09 * height - .24 * shade + .47 * Math.min(1, top)));
        sum += value;
        max = Math.max(max, value);
      }
      if (!best) continue;
      let value = sum * .53 / (2 * ss) + max * .47;
      const u = texture[p], row = line[p], pet = petalId[p];
      const noise = ((u * 127 + row * 311 + u * row * 13) % 101 + 101) % 101;
      // На широких краях отсчитываем буквы от проекции опорной точки,
      // чтобы при перспективном сокращении слова оставались читаемыми.
      const readable = outer[p] && scale > this.scale * .73;
      const phase = readable ? col - ref[pet] + pet * 23 : u;
      let char = words.charCodeAt(((phase + row * 17) % words.length + words.length) % words.length);
      if (value < .225) char = dark.charCodeAt(noise % dark.length);
      if (value > .75 && noise < (readable ? 7 : 23)) char = bright.charCodeAt(noise % bright.length);
      if (appear < 1) {
        const x = points[p * 6] + points[p * 6 + 3] * bend;
        const y = points[p * 6 + 1] + points[p * 6 + 4] * bend;
        value *= clamp((appear * 1.4 - .006 * noise - .37 * (x * x + y * y)) * 2.3);
      }
      frame.lum[cell] = value * fade;
      frame.text[cell] = char === 32 && !readable ? 46 : char;
    }
  }
}

const shadow = diff => clamp((diff - 55000) * 4e-6);
const edge = diff => clamp((-diff - 85000) * 4e-6);

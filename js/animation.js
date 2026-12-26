import { ASPECT, DURATIONS, LOOP, ROTATION, TRAIL, WIDTH } from './config.js';
import { clamp, ease, rad } from './math.js';
import { Rose } from './rose.js';
import { Sparks, flight } from './particles.js';
import { Title } from './typography.js';

const cuts = [0, 2, 6, 9, 11, 13, 15];
const clock = [0];
for (const duration of DURATIONS) clock.push(clock.at(-1) + duration);
export const length = clock.at(-1);

export function sceneTime(seconds) {
  for (let i = 1; i < clock.length; i++) {
    if (seconds < clock[i]) {
      return cuts[i - 1] + (cuts[i] - cuts[i - 1]) * (seconds - clock[i - 1]) / DURATIONS[i - 1];
    }
  }
  return 15;
}

export function angle(seconds) {
  // Интеграл кубической скорости даёт четвёртую степень времени.
  // Положение не зависит от того, сколько кадров успел показать браузер.
  const [slow, fast] = ROTATION;
  const [, start, ramp, out] = clock;
  const up = Math.min(1, seconds / start);
  const p = clamp((seconds - ramp) / (out - ramp));
  return rad * (112 + slow * (.25 * start * up ** 4 + Math.max(0, seconds - start)) +
    (fast - slow) * ((out - ramp) * .25 * p ** 4 + Math.max(0, seconds - out)));
}

function buffer(w, h) {
  return { w, h, lum: new Float32Array(w * h), text: new Uint8Array(w * h) };
}

export class Animation {
  constructor(w, h, quality = true, previous = null) {
    this.w = w;
    this.h = h;
    this.size = Math.min(w * WIDTH / 2.16, h * ASPECT * .47);
    this.quality = quality;
    this.title = new Title(w, h);
    this.sparks = new Sparks(w, h, this.size, this.title);
    this.current = buffer(w, h);
    this.prev = buffer(w, h);
    this.last = -1;
    if (previous?.size === this.size && previous.quality === quality && previous.rose) {
      this.rose = new Rose(w, h, this.size, quality, previous.rose.mesh);
    }
  }

  prepare() {
    this.rose ??= new Rose(this.w, this.h, this.size, this.quality);
  }

  reduce() {
    if (this.quality) {
      this.quality = false;
      this.rose = new Rose(this.w, this.h, this.size, false);
    }
  }

  frame(seconds) {
    const t = sceneTime(seconds);
    const { w, h, current: frame, prev } = this;
    frame.lum.fill(0);
    frame.text.fill(32);
    if (t > 0 && t < 11) {
      this.prepare();
      const growth = ease(t * .5), spin = ease((t - 6.3) / 2.7), fly = ease((t - 9.36) / 1.64);
      const [fx, fy] = flight(t);
      const el = rad * (30.2 + 5.25 * Math.sin(t * 1.17 + 2.6) + 1.4 * spin);
      const roll = rad * (3.6 * Math.sin(.95 * t + 2.1) + 8 * fly);
      const cx = w * (.5 + fx), cy = h * (.457 + fy + .011 * Math.sin(2 * t));
      const size = this.size * (.52 + .48 * (1 - (1 - Math.min(1, t / 2)) ** 2)) * (1 - .962 * fly);
      const light = [-.455 + .18 * Math.sin(1.53 * t), .79, .415 + .09 * Math.cos(t)];
      const norm = Math.hypot(...light);
      this.rose.draw(frame, cx, cy, size, [angle(seconds), el, roll],
        -.245 * (1 - growth) + .043 * spin, light.map(v => v / norm),
        Math.min(1, t / 1.94), (.12 + .88 * growth) * (1 - .92 * fly ** 2));
    } else if (t >= 11 && !LOOP) {
      this.rose = null;
    }
    this.sparks.draw(frame, t);
    if (t >= 13) this.title.draw(frame, t);
    const dt = seconds - this.last;
    if (dt > 0 && dt < .18 && t < 13.2) {
      const amount = ease((t - 6.38) / 2.5) * ease((13.2 - t) / .52);
      const mix = Math.min(.47, .13 + .24 * amount) * Math.exp(-Math.max(0, dt - 1 / 60) * 33);
      const decay = Math.exp(-dt / (.042 + .025 * ease((t - 9) / 1.2)));
      const trail = Math.min(.94, decay * amount * TRAIL);
      // Короткое смешивание для поверхности, более длинный след для искр.
      for (let i = 0; i < frame.lum.length; i++) {
        const old = prev.lum[i];
        if (old <= .04) continue;
        if (frame.lum[i] > .04) frame.lum[i] += mix * (old - frame.lum[i]);
        const trace = old * trail;
        if (trace > frame.lum[i] && trace > .06) {
          frame.lum[i] = trace;
          frame.text[i] = prev.text[i];
        }
      }
    }
    if (LOOP && seconds > length - .45) {
      const fade = ease((length - seconds) / .45);
      for (let i = 0; i < frame.lum.length; i++) frame.lum[i] *= fade;
    }
    this.last = seconds;
    this.prev = frame;
    this.current = prev;
    return frame;
  }
}

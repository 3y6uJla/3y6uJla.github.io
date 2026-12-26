import { FPS, LOOP, NAME, PALETTE } from './config.js';
import { Animation, length, sceneTime } from './animation.js';
import { grid, Renderer } from './renderer.js';

const canvas = document.querySelector('canvas');
document.title = NAME;
canvas.setAttribute('aria-label', 'ASCII-роза и надпись ' + NAME);
document.querySelector('meta[name=theme-color]').content = PALETTE[0];
for (const el of [document.documentElement, document.body, canvas]) el.style.background = PALETTE[0];

let renderer = new Renderer(canvas);
let scene, width, height, dpr;
let origin = null, elapsed = 0, last = null, pending = null, slow = 0, lost = false;

function resize() {
  const box = canvas.getBoundingClientRect();
  if (width === box.width && height === box.height && dpr === devicePixelRatio) return false;
  width = Math.max(1, box.width);
  height = Math.max(1, box.height);
  dpr = devicePixelRatio;
  const { w, h } = grid(width, height);
  if (!scene || w !== scene.w || h !== scene.h) {
    scene = new Animation(w, h, scene?.quality, scene);
    if (sceneTime(elapsed) < 11) scene.prepare();
  }
  renderer.resize(width, height, w, h, dpr);
  return true;
}

function schedule() {
  if (pending === null && !document.hidden && !lost) pending = requestAnimationFrame(tick);
}

function tick() {
  pending = null;
  const now = performance.now();
  const dt = last === null ? 0 : (now - last) / 1000;
  last = now;
  origin ??= now - elapsed * 1000;
  elapsed = (now - origin) / 1000;
  if (LOOP) elapsed %= length;
  else elapsed = Math.min(elapsed, length);
  const resized = resize();
  // При возврате на вкладку сохраняем и след от предыдущего кадра.
  if (resized || dt > 0) renderer.draw(scene.frame(elapsed));
  if (scene.quality && !resized && sceneTime(elapsed) < 10.5) {
    const cost = performance.now() - now;
    slow = cost > 1170 / FPS || (dt > 1.4 / FPS && cost > 800 / FPS) ? slow + 1 : Math.max(0, slow - 1);
    if (slow >= 12) scene.reduce();
  }
  if (elapsed < length) schedule();
}

function pause() {
  if (pending !== null) cancelAnimationFrame(pending);
  pending = last = origin = null;
}

function onResize() {
  if (canvas.clientWidth !== Math.round(width) || canvas.clientHeight !== Math.round(height) ||
      devicePixelRatio !== dpr) schedule();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  else if (elapsed < length) schedule();
  else onResize();
});
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  lost = true;
  pause();
});
canvas.addEventListener('webglcontextrestored', () => {
  lost = false;
  renderer = new Renderer(canvas);
  width = undefined;
  schedule();
});
new ResizeObserver(onResize).observe(canvas);
window.addEventListener('resize', onResize);
window.visualViewport?.addEventListener('resize', onResize);
function watchDensity() {
  matchMedia('(resolution: ' + devicePixelRatio + 'dppx)').addEventListener('change', () => {
    watchDensity();
    onResize();
  }, { once: true });
}
watchDensity();
resize();
renderer.draw(scene.frame(0));
schedule();

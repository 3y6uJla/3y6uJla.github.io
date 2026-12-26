export const clamp = x => Math.max(0, Math.min(1, x));
export const rad = Math.PI / 180;
export function ease(x) {
  const s = clamp(x);
  return s * s * (3 - 2 * s);
}

// Как np.rint, округляем ровно половину до ближайшего чётного.
export function round(x) {
  const n = Math.round(x);
  return n - ((n & 1) && n - x === 0.5 ? 1 : 0);
}

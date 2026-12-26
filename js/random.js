// Последовательность NumPy default_rng для одного целочисленного seed.
// Все операции с BigInt выполняются только при создании сцены.
function seedSequence(seed) {
  let hash = 0x43b0d7e5;
  function mixHash(x) {
    x ^= hash;
    hash = Math.imul(hash, 0x931e8875);
    x = Math.imul(x, hash);
    return x ^ (x >>> 16);
  }
  const pool = [seed, 0, 0, 0].map(mixHash);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === j) continue;
      const x = Math.imul(0xca01f9dd, pool[j]) - Math.imul(0x4973f715, mixHash(pool[i]));
      pool[j] = x ^ (x >>> 16);
    }
  }
  hash = 0x8b51f9dd;
  function word(i) {
    let x = pool[i] ^ hash;
    hash = Math.imul(hash, 0x58f38ded);
    x = Math.imul(x, hash);
    return BigInt((x ^ (x >>> 16)) >>> 0);
  }
  const next = () => {
    const hi = word(0) | (word(1) << 32n);
    const lo = word(2) | (word(3) << 32n);
    return (hi << 64n) | lo;
  };
  return [next(), next()];
}

export function random(seed) {
  const [initial, stream] = seedSequence(seed);
  const increment = BigInt.asUintN(128, 2n * stream + 1n);
  const step = x => BigInt.asUintN(128, x * 47026247687942121848144207491837523525n + increment);
  let state = step(increment + initial);
  return () => {
    state = step(state);
    const x = BigInt.asUintN(64, (state >> 64n) ^ state);
    const r = state >> 122n;
    const value = BigInt.asUintN(64, (x >> r) | (x << (64n - r)));
    return Number(value >> 11n) / 2 ** 53;
  };
}

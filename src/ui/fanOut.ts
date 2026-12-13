// Nudges angles (radians) apart until neighbors are at least `gap` apart, each staying as close
// to where it started as it can. The gap shrinks to fit when there are too many to space out.
export function fanOut(angles: readonly number[], gap: number): number[] {
  const n = angles.length;
  if (n < 2) return [...angles];
  const g = Math.min(gap, (2 * Math.PI) / n);
  const out = [...angles];
  const order = out.map((_, i) => i);
  for (let pass = 0; pass < 500; pass++) {
    order.sort((a, b) => wrap(out[a] ?? 0) - wrap(out[b] ?? 0));
    let moved = false;
    for (let k = 0; k < n; k++) {
      const i = order[k] ?? 0;
      const j = order[(k + 1) % n] ?? 0;
      const diff = wrap((out[j] ?? 0) - (out[i] ?? 0));
      if (diff >= g - 1e-6) continue;
      const push = (g - diff) / 2;
      out[i] = (out[i] ?? 0) - push;
      out[j] = (out[j] ?? 0) + push;
      moved = true;
    }
    if (!moved) break;
  }
  return out;
}

// To [0, 2π).
function wrap(a: number): number {
  const t = a % (2 * Math.PI);
  return t < 0 ? t + 2 * Math.PI : t;
}

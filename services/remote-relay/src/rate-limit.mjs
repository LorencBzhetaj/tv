// Token-bucket rate limiter with a bounded key table (oldest keys are evicted first), so a flood of
// distinct keys cannot grow memory without limit.
export function createRateLimiter({ capacity, refillPerSecond, now = () => Date.now(), maxKeys = 10_000 }) {
  if (!(capacity > 0) || !(refillPerSecond > 0)) throw new Error('INVALID_LIMIT');
  const buckets = new Map();
  return {
    /** Takes one token for `key`. Returns 0 when allowed, otherwise the seconds to wait. */
    take(key, cost = 1) {
      const t = now();
      let b = buckets.get(key);
      if (b) buckets.delete(key);
      else { b = { tokens: capacity, at: t }; if (buckets.size >= maxKeys) buckets.delete(buckets.keys().next().value); }
      b.tokens = Math.min(capacity, b.tokens + ((t - b.at) / 1000) * refillPerSecond);
      b.at = t;
      buckets.set(key, b);
      if (b.tokens >= cost) { b.tokens -= cost; return 0; }
      return Math.max(1, Math.ceil((cost - b.tokens) / refillPerSecond));
    },
    forget(key) { buckets.delete(key); },
    get size() { return buckets.size; },
  };
}

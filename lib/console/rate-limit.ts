/**
 * A fixed-window limiter per key (the caller's address) for the unauthenticated sign-in steps. In memory, so it is per
 * instance: it slows a single source down and protects the platform's lockout from being the only brake. The platform
 * (account and second-factor lockout) stays the real control.
 */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly now: () => number;

  // Plain fields rather than parameter properties: the tests run this file with Node's type stripping.
  constructor(limit: number, windowMs: number, maxKeys = 10_000, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
    this.now = now;
  }

  /** Records an attempt. {@code retryAfterSeconds} is how long a refused caller should wait. */
  hit(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const t = this.now();
    if (this.hits.size >= this.maxKeys) this.sweep(t);
    const cur = this.hits.get(key);
    if (!cur || cur.resetAt <= t) {
      this.hits.set(key, { count: 1, resetAt: t + this.windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    cur.count += 1;
    if (cur.count > this.limit) return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((cur.resetAt - t) / 1000)) };
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private sweep(t: number): void {
    for (const [k, v] of this.hits) if (v.resetAt <= t) this.hits.delete(k);
    if (this.hits.size >= this.maxKeys) this.hits.clear(); // a flood of distinct sources must not grow memory without bound
  }
}

/** The caller's address: the first hop the platform's proxy put in X-Forwarded-For, else a single shared bucket. */
export function clientKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded && forwarded.length <= 64 ? forwarded : "unknown";
}

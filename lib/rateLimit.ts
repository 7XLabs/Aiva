// Minimal in-memory sliding-window rate limiter for public endpoints.
// Per-instance (fine for a single server / demo); swap for Redis in a fleet.
// Lives on globalThis because Next.js bundles each route separately.
const globals = globalThis as typeof globalThis & { __aivaHits?: Map<string, number[]> };
const hits = (globals.__aivaHits ??= new Map<string, number[]>());
const MAX_KEYS = 10_000;

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - windowMs;
  const arr = (hits.get(key) ?? []).filter((t) => t > windowStart);
  // Re-inserting keeps the map ordered by last use, so the oldest go first.
  hits.delete(key);
  if (hits.size >= MAX_KEYS) hits.delete(hits.keys().next().value!);
  hits.set(key, arr);
  if (arr.length >= limit) {
    return { ok: false, retryAfterSec: Math.ceil((arr[0] + windowMs - now) / 1000) };
  }
  arr.push(now);
  return { ok: true, retryAfterSec: 0 };
}

export function clientKey(req: { headers: Headers }, route: string): string {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "local";
  return `${route}:${ip}`;
}

// Standard rate-limit headers for a response.
export function rateLimitHeaders(
  limit: number,
  result: { ok: boolean; retryAfterSec: number }
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(limit),
  };
  if (!result.ok) {
    headers["Retry-After"] = String(result.retryAfterSec);
    headers["X-RateLimit-Remaining"] = "0";
  }
  return headers;
}

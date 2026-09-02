import 'server-only'

// In-memory, best-effort rate limiter. Not distributed: each server instance
// keeps its own counts, and counts reset on cold start. Good enough to blunt
// a single authenticated user looping an expensive action (e.g. an LLM call
// billed per request), not a guarantee under multi-instance/serverless
// scale-out. A production-grade version would use a shared store (e.g.
// Upstash Redis via the Vercel Marketplace) instead of this Map.
const requestLog = new Map<string, number[]>()

/**
 * Returns true if `key` is under `limit` requests within the last `windowMs`.
 * Records the current request as a side effect when allowed.
 */
export function checkRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const cutoff = now - windowMs
  const recent = (requestLog.get(key) ?? []).filter((t) => t > cutoff)

  if (recent.length >= limit) {
    requestLog.set(key, recent)
    return false
  }

  recent.push(now)
  requestLog.set(key, recent)
  return true
}

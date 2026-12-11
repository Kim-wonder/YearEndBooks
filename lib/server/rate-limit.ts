import { HttpError } from "./http";

/**
 * 인스턴스 메모리 기반 고정 윈도 요청 제한 (NFR-08).
 * 서버리스 인스턴스별로 독립적이므로 남용 1차 방어용이다. 대규모 트래픽에는
 * Vercel Firewall / Upstash 등 공유 저장소 기반 제한으로 교체를 권장한다.
 */
const buckets = new Map<string, { count: number; reset: number }>();

export const LIMITS_PER_MIN = {
  search: 30,
  select: 60,
  upload: 10,
  publish: 20,
  write: 60,
  proxy: 240,
  read: 240,
} as const;

export function rateLimit(kind: keyof typeof LIMITS_PER_MIN, key: string, now = Date.now()) {
  const limit = LIMITS_PER_MIN[kind];
  const k = `${kind}:${key}`;
  const b = buckets.get(k);
  if (!b || b.reset <= now) {
    buckets.set(k, { count: 1, reset: now + 60_000 });
    if (buckets.size > 10_000) {
      for (const [kk, v] of buckets) if (v.reset <= now) buckets.delete(kk);
    }
    return;
  }
  b.count++;
  if (b.count > limit) throw new HttpError(429, "RATE_LIMITED", "요청이 많아요. 잠시 후 다시 시도해 주세요.");
}

export function __resetRateLimit() {
  buckets.clear();
}

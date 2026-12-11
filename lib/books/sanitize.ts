// 공급자 응답은 신뢰하지 않는 데이터다: HTML 태그 제거, 길이 제한, URL 검증 (SRD §10)
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v)
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;
  return Array.from(s).slice(0, max).join("");
}

export function hostAllowed(host: string, allowed: string[]): boolean {
  const h = host.toLowerCase();
  return allowed.some((a) => h === a || h.endsWith(`.${a}`));
}

/** https 만 허용 (허용 호스트의 http 는 https 로 승격), 허용 호스트 밖이면 null */
export function safeHttpsUrl(v: unknown, allowedHosts: string[]): string | null {
  if (typeof v !== "string" || v.length > 1000) return null;
  let u: URL;
  try {
    u = new URL(v.trim());
  } catch {
    return null;
  }
  if (u.protocol === "http:") u.protocol = "https:";
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  if (!hostAllowed(u.hostname, allowedHosts)) return null;
  return u.toString();
}

export function cleanIsbn(v: unknown): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v).replace(/[-\s]/g, "").toUpperCase();
  return /^\d{9}[\dX](\d{3})?$/.test(s) ? s : null;
}

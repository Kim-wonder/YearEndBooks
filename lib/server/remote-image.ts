import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { hostAllowed } from "@/lib/books/sanitize";
import { HttpError } from "./http";

const MAX_BYTES = 3 * 1024 * 1024;

/** 사설·루프백·링크로컬·예약 주소 차단 (SSRF 방지) */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v === "::1" || v === "::") return true;
  if (v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return false;
}

export function validateRemoteUrl(raw: string | null, allowedHosts: string[]): URL {
  if (!raw || raw.length > 1000) throw new HttpError(400, "VALIDATION_ERROR", "잘못된 이미지 주소예요.");
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new HttpError(400, "VALIDATION_ERROR", "잘못된 이미지 주소예요.");
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443"))
    throw new HttpError(400, "VALIDATION_ERROR", "허용되지 않는 이미지 주소예요.");
  if (isIP(u.hostname) || !hostAllowed(u.hostname, allowedHosts))
    throw new HttpError(403, "FORBIDDEN", "허용되지 않는 이미지 주소예요.");
  return u;
}

/** 허용 도메인·형식·크기만, 리디렉션 없이 가져온다. 무제한 CORS 프록시가 아니다. */
export async function fetchAllowedImage(u: URL, f: typeof fetch = fetch): Promise<{ bytes: Uint8Array; type: string }> {
  const addrs = await lookup(u.hostname, { all: true }).catch(() => []);
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address)))
    throw new HttpError(403, "FORBIDDEN", "허용되지 않는 이미지 주소예요.");
  let res: Response;
  try {
    res = await f(u, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { Accept: "image/*" } });
  } catch {
    throw new HttpError(502, "PROVIDER_UNAVAILABLE", "표지를 불러올 수 없어요.");
  }
  if (res.status >= 300 && res.status < 400) throw new HttpError(502, "PROVIDER_UNAVAILABLE", "표지를 불러올 수 없어요.");
  if (!res.ok || !res.body) throw new HttpError(502, "PROVIDER_UNAVAILABLE", "표지를 불러올 수 없어요.");
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(type))
    throw new HttpError(415, "INVALID_UPLOAD", "이미지 형식이 아니에요.");
  const len = Number(res.headers.get("content-length") ?? "0");
  if (len > MAX_BYTES) throw new HttpError(413, "INVALID_UPLOAD", "이미지가 너무 커요.");
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new HttpError(413, "INVALID_UPLOAD", "이미지가 너무 커요.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    bytes.set(c, off);
    off += c.byteLength;
  }
  return { bytes, type };
}

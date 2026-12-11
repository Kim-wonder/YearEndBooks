import { LIMITS } from "@/config/site";

// 제어문자, 양방향 제어문자, HTML 특수문자 차단 (F-001)
const FORBIDDEN = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩<>]/;

export function graphemeLength(s: string): number {
  try {
    const seg = new Intl.Segmenter("ko", { granularity: "grapheme" });
    let n = 0;
    for (const _ of seg.segment(s)) n++;
    return n;
  } catch {
    return Array.from(s).length;
  }
}

export type NicknameResult = { ok: true; value: string } | { ok: false; code: "EMPTY" | "TOO_LONG" | "INVALID_CHARS" };

export function normalizeNickname(input: string): NicknameResult {
  const value = (input ?? "").normalize("NFC").trim();
  if (!value) return { ok: false, code: "EMPTY" };
  if (FORBIDDEN.test(value)) return { ok: false, code: "INVALID_CHARS" };
  if (graphemeLength(value) > LIMITS.nicknameMax) return { ok: false, code: "TOO_LONG" };
  return { ok: true, value };
}

export function nicknameMessage(code: "EMPTY" | "TOO_LONG" | "INVALID_CHARS"): string {
  return {
    EMPTY: "닉네임을 입력해 주세요.",
    TOO_LONG: `닉네임은 ${LIMITS.nicknameMax}자 이하로 입력해 주세요.`,
    INVALID_CHARS: "닉네임에 사용할 수 없는 문자(<, > 또는 제어문자)가 있어요.",
  }[code];
}

/** 파일명 안전화: 경로 구분자·제어문자 제거 (F-009) */
export function safeFileName(nickname: string, year: number): string {
  const base = (nickname ?? "")
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "")
    .replace(/\.+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .trim()
    .replace(/\s+/g, "_");
  const short = Array.from(base).slice(0, 20).join("");
  return `reading-wrapped-${year}-${short || "my"}.png`;
}

import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const NO_STORE = { "Cache-Control": "no-store" };

export function ok<T>(data: T, init?: { status?: number; headers?: Record<string, string> }) {
  return NextResponse.json({ data }, { status: init?.status ?? 200, headers: { ...NO_STORE, ...(init?.headers ?? {}) } });
}

export function fail(status: number, code: string, message: string, requestId?: string) {
  return NextResponse.json(
    { error: { code, message, requestId } },
    { status, headers: { ...NO_STORE, ...(requestId ? { "x-request-id": requestId } : {}) } },
  );
}

type Handler<C> = (req: NextRequest, ctx: C, requestId: string) => Promise<Response>;

/** 공통 래퍼: 요청 ID, 오류 표준화, 내부 오류 비노출, 토큰·개인정보 없는 로그 (NFR-10) */
export function route<C = unknown>(name: string, handler: Handler<C>) {
  return async (req: NextRequest, ctx: C) => {
    const requestId = randomUUID();
    try {
      const res = await handler(req, ctx, requestId);
      res.headers.set("x-request-id", requestId);
      return res;
    } catch (e) {
      if (e instanceof HttpError) {
        if (e.status >= 500) console.error(JSON.stringify({ level: "error", route: name, requestId, code: e.code }));
        return fail(e.status, e.code, e.message, requestId);
      }
      console.error(
        JSON.stringify({ level: "error", route: name, requestId, code: "INTERNAL_ERROR", err: e instanceof Error ? e.name : "unknown" }),
      );
      return fail(500, "INTERNAL_ERROR", "일시적인 오류가 발생했어요. 잠시 후 다시 시도해 주세요.", requestId);
    }
  };
}

const DB_ERRORS: Record<string, [number, string]> = {
  AUTH_REQUIRED: [401, "세션이 만료되었어요. 페이지를 새로고침해 주세요."],
  FORBIDDEN: [403, "이 결산을 변경할 권한이 없어요."],
  NOT_FOUND: [404, "결산을 찾을 수 없어요."],
  REVISION_CONFLICT: [409, "다른 곳에서 먼저 저장된 변경이 있어요. 최신본을 불러와 주세요."],
  CONSENT_REQUIRED: [400, "공개 동의가 필요해요."],
};

/** Postgres RPC 예외 메시지(코드)를 표준 HTTP 오류로 변환. SQL 원문은 노출하지 않는다. */
export function mapDbError(err: { message?: string; code?: string } | null): HttpError {
  const msg = err?.message ?? "";
  for (const [code, [status, text]] of Object.entries(DB_ERRORS)) {
    if (msg === code || msg.startsWith(code)) return new HttpError(status, code, text);
  }
  if (msg.startsWith("VALIDATION_ERROR")) {
    const field = msg.split(":")[1] ?? "";
    const text: Record<string, string> = {
      nickname: "닉네임을 확인해 주세요.",
      books: "책을 한 권 이상 등록해 주세요.",
      bookId: "선택한 도서 정보를 확인할 수 없어요. 다시 검색해 주세요.",
      coverAssetId: "표지 이미지를 확인할 수 없어요. 다시 첨부해 주세요.",
      title: "책 제목을 확인해 주세요.",
    };
    return new HttpError(400, "VALIDATION_ERROR", text[field] ?? "입력값을 확인해 주세요.");
  }
  if (err?.code === "42501" || /permission denied/.test(msg)) return new HttpError(403, "FORBIDDEN", "권한이 없어요.");
  if (err?.code === "PGRST301" || /JWT/i.test(msg)) return new HttpError(401, "AUTH_REQUIRED", "세션이 만료되었어요. 페이지를 새로고침해 주세요.");
  return new HttpError(500, "INTERNAL_ERROR", "일시적인 오류가 발생했어요. 잠시 후 다시 시도해 주세요.");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

export async function readJson(req: Request, maxBytes = 64 * 1024): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "요청이 너무 커요.");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "요청이 너무 커요.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "VALIDATION_ERROR", "요청 형식이 올바르지 않아요.");
  }
}

export function clientIp(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  return (xf?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

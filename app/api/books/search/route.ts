import { route, ok, HttpError, clientIp } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { parseSearchQuery } from "@/lib/validation/search";
import { activeProvider, PROVIDER_LABEL, serverEnv, signingSecret } from "@/lib/server/env";
import { getProvider, toStandard } from "@/lib/books";
import { ProviderError } from "@/lib/books/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ATTRIBUTION: Record<string, { label: string; homepage: string } | undefined> = {
  yes24: { label: "도서 정보 출처: 예스24", homepage: "https://www.yes24.com" },
  nl: { label: "도서 정보 출처: 국립중앙도서관", homepage: "https://www.nl.go.kr" },
};

export const GET = route("books.search", async (req) => {
  rateLimit("search", clientIp(req));
  const parsed = parseSearchQuery(new URL(req.url).searchParams);
  if (!parsed.ok) throw new HttpError(400, "VALIDATION_ERROR", parsed.message);

  const providerId = activeProvider();
  const provider = getProvider(providerId);
  if (!provider) throw new HttpError(503, "PROVIDER_NOT_CONFIGURED", "도서 검색이 아직 연동되지 않았어요. 직접 등록해 주세요.");
  const secret = signingSecret();
  if (!secret) throw new HttpError(503, "PROVIDER_NOT_CONFIGURED", "도서 검색 서버 설정이 완료되지 않았어요.");

  try {
    const r = await provider.search(parsed, {});
    const policy = providerId === "demo" ? "none" : serverEnv().coverPolicy;
    return ok({
      items: r.items.map((b) => toStandard(b, policy, secret)),
      page: r.page,
      hasNext: r.hasNext,
      total: r.total,
      provider: { id: providerId, label: PROVIDER_LABEL[providerId], attribution: ATTRIBUTION[providerId] ?? null },
    });
  } catch (e) {
    if (e instanceof ProviderError) {
      console.warn(JSON.stringify({ level: "warn", route: "books.search", provider: providerId, code: e.code }));
      if (e.code === "RATE_LIMITED") throw new HttpError(429, "RATE_LIMITED", "검색 요청이 많아요. 잠시 후 다시 시도하거나 직접 등록해 주세요.");
      if (e.code === "PROVIDER_AUTH" || e.code === "NOT_CONFIGURED")
        throw new HttpError(503, "PROVIDER_NOT_CONFIGURED", "도서 검색 설정에 문제가 있어요. 직접 등록해 주세요.");
      throw new HttpError(503, "PROVIDER_UNAVAILABLE", "도서 검색 서비스에 연결할 수 없어요. 다시 시도하거나 직접 등록해 주세요.");
    }
    throw e;
  }
});

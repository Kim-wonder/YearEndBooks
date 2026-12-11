import { route, HttpError, clientIp } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { activeProvider, allowedCoverHosts, serverEnv } from "@/lib/server/env";
import { fetchAllowedImage, validateRemoteUrl } from "@/lib/server/remote-image";

export const runtime = "nodejs";

/**
 * 원격 표지를 캔버스 합성용으로 동일 출처에서 제공한다.
 * BOOK_COVER_POLICY=full(공급자 합성·재배포 권한 확인)일 때만 동작하며, 허용 도메인·형식·크기만 처리한다.
 */
export const GET = route("covers.proxy", async (req) => {
  if (serverEnv().coverPolicy !== "full") throw new HttpError(403, "FORBIDDEN", "표지 합성 권한이 설정되지 않았어요.");
  rateLimit("proxy", clientIp(req));
  const u = validateRemoteUrl(new URL(req.url).searchParams.get("url"), allowedCoverHosts(activeProvider()));
  const { bytes, type } = await fetchAllowedImage(u);
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
});

import Link from "next/link";
import { SITE } from "@/config/site";

export function Footer({ providerLabel, mode }: { providerLabel: string | null; mode: "supabase" | "demo" }) {
  return (
    <footer className="mx-auto max-w-5xl px-4 pb-10 text-center text-xs leading-relaxed text-muted">
      <p>
        {SITE.year} {SITE.name} · <Link href="/policy" className="underline underline-offset-2">개인정보·공개·표지 이용 안내</Link>
      </p>
      <p>
        운영자 문의:{" "}
        {SITE.contactEmail ? (
          <a className="underline underline-offset-2" href={`mailto:${SITE.contactEmail}`}>
            {SITE.contactEmail}
          </a>
        ) : (
          <span>연락처 미설정 (운영자 설정 필요)</span>
        )}
      </p>
      {providerLabel && mode === "supabase" && <p>도서 정보 제공: {providerLabel}</p>}
    </footer>
  );
}

import type { Metadata, Viewport } from "next";
import "@fontsource/noto-sans-kr/400.css";
import "@fontsource/noto-sans-kr/700.css";
import "@fontsource/noto-serif-kr/700.css";
import "./globals.css";
import { AppProvider } from "@/components/AppProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { publicConfig } from "@/lib/server/env";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: `${SITE.name} · ${SITE.year}`,
  description: "아홉 권의 책으로 돌아보는 한 해. 독서 연말 결산 이미지를 만들고 친구들과 나눠보세요.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f6f3eb" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const config = publicConfig();
  return (
    <html lang="ko">
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
          본문으로 건너뛰기
        </a>
        <AppProvider config={config}>
          <Header />
          {config.mode === "demo" && (
            <div className="border-b border-[#ead9b0] bg-[#fbf1d9] px-4 py-2 text-center text-xs font-bold text-[#6d5526]" data-testid="demo-banner">
              데모 모드 · 데모 데이터 / 다른 기기와 공유되지 않음
            </div>
          )}
          <main id="main" className="mx-auto w-full max-w-5xl px-3 pb-16 pt-4 sm:px-5 sm:pt-6">
            {children}
          </main>
          <Footer providerLabel={config.bookProviderLabel} mode={config.mode} />
        </AppProvider>
      </body>
    </html>
  );
}

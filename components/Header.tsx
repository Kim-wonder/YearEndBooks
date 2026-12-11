"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE } from "@/config/site";

const NAV = [
  { href: "/write", label: "내 결산" },
  { href: "/preview", label: "미리보기" },
  { href: "/gallery", label: "친구들의 책장" },
];

export function Header() {
  const path = usePathname();
  return (
    <header className="border-b border-line bg-card">
      <nav aria-label="주요 메뉴" className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-1 px-3 py-2 sm:px-5 sm:py-3">
        <Link href="/" className="flex min-h-11 items-center gap-1.5 font-serif text-lg font-bold sm:text-xl">
          {SITE.name} <span className="text-xs font-bold text-[#8b6d33]">{SITE.year}</span>
        </Link>
        <ul className="flex gap-0.5">
          {NAV.map((n) => {
            const active = path === n.href || (n.href === "/gallery" && path.startsWith("/gallery"));
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 items-center rounded-lg px-2.5 text-[13px] font-bold sm:px-3 sm:text-sm ${active ? "bg-soft text-primary" : "text-ink hover:bg-soft/60"}`}
                >
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}

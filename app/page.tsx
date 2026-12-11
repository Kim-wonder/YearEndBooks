import Link from "next/link";
import { SITE } from "@/config/site";
import { ResumeHint } from "@/components/ResumeHint";

const SPINES = [
  ["#174B39", 0.92],
  ["#C8A95D", 0.78],
  ["#7a5c4f", 0.88],
  ["#202D49", 0.96],
  ["#946A40", 0.74],
  ["#4f7a6a", 0.86],
  ["#8a4f5c", 0.8],
  ["#E7D9BC", 0.9],
  ["#3f6f7a", 0.84],
] as const;

function Bookshelf() {
  return (
    <svg viewBox="0 0 320 150" role="img" aria-label="아홉 권의 책이 꽂힌 책장 그림" className="mx-auto w-full max-w-sm">
      <rect x="8" y="128" width="304" height="10" rx="2" fill="#8b7143" />
      <rect x="8" y="138" width="304" height="6" rx="2" fill="#6e5a2f" />
      {SPINES.map(([c, h], i) => {
        const w = 26 + (i % 3) * 3;
        const x = 22 + SPINES.slice(0, i).reduce((s, _, k) => s + 26 + (k % 3) * 3 + 4, 0);
        const height = 110 * h;
        const tilt = i === 7 ? -8 : 0;
        return (
          <g key={i} transform={`rotate(${tilt} ${x + w / 2} 128)`}>
            <rect x={x} y={128 - height} width={w} height={height} rx="3" fill={c} stroke="#0002" />
            <rect x={x + 5} y={128 - height + 12} width={w - 10} height="3" fill="#fff6" />
            <rect x={x + 5} y={128 - 22} width={w - 10} height="3" fill="#fff4" />
          </g>
        );
      })}
      <path d="M286 30 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#C8A95D" />
      <path d="M40 18 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" fill="#C8A95D" />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="py-6 text-center sm:py-12">
      <p className="text-[11px] font-extrabold tracking-[3px] text-gold-dark">
        {SITE.englishName} · {SITE.year}
      </p>
      <h1 className="mx-auto mt-3 max-w-xl font-serif text-[28px] font-bold leading-tight tracking-tight sm:text-[42px]">
        올해, 당신은 어떤 책을 읽었나요?
      </h1>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-muted">
        아홉 권의 책으로 돌아보는 한 해. 우리의 독서 이야기를 함께 나눠보세요.
      </p>
      <div className="my-8">
        <Bookshelf />
      </div>
      <div className="mx-auto flex max-w-sm flex-col gap-2.5">
        <Link href="/write" className="btn-primary py-3.5 text-base" data-testid="cta-write">
          나의 독서 결산 만들기
        </Link>
        <Link href="/gallery" className="btn-secondary py-3.5 text-base">
          친구들의 독서 결산 구경하기
        </Link>
        <ResumeHint />
      </div>
      <p className="note mx-auto mt-8 max-w-md">회원가입 없이 바로 시작할 수 있어요. 이미지 저장과 갤러리 공개는 각각 따로 선택해요.</p>
    </div>
  );
}

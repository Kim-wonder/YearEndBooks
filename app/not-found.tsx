import Link from "next/link";

export default function NotFound() {
  return (
    <div className="panel mt-8 py-10 text-center">
      <p className="mb-3 font-bold">페이지를 찾을 수 없어요.</p>
      <Link href="/" className="btn-secondary">
        처음으로
      </Link>
    </div>
  );
}

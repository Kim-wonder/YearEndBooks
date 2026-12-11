import { DetailScreen } from "@/components/gallery/DetailScreen";

export const metadata = { title: "책장 상세 · 올해의 책장" };

export default async function DetailPage({ params }: { params: Promise<{ reviewId: string }> }) {
  const { reviewId } = await params;
  return <DetailScreen id={reviewId} />;
}

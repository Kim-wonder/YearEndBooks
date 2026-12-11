import { SITE } from "@/config/site";

export const metadata = { title: "이용 안내 · 올해의 책장" };

export default function PolicyPage() {
  return (
    <article className="panel mx-auto mt-4 max-w-2xl space-y-5 text-sm leading-relaxed">
      <h1 className="font-serif text-2xl font-bold">개인정보·공개·표지 이용 안내</h1>
      <section>
        <h2 className="mb-1 font-bold">수집하는 정보</h2>
        <p>
          회원가입 없이 익명 세션으로 이용합니다. 서버에는 닉네임, 선택한 도서 정보, 테마, 작성·공개 시각, 직접 첨부한 표지 이미지(공개 시)만 저장합니다. 이메일·전화번호 등은 수집하지 않습니다.
          작성 중인 초안은 기본적으로 사용 중인 브라우저에만 저장됩니다.
        </p>
      </section>
      <section>
        <h2 className="mb-1 font-bold">공개와 삭제</h2>
        <p>
          ‘갤러리에 공개하기’에 동의한 경우에만 닉네임과 선택한 도서, 결산 이미지가 공개 갤러리에 표시되며 누구나 열람할 수 있습니다. 공개 해제 또는 삭제가 가능하지만
          이미 다른 사람이 저장한 이미지는 회수할 수 없습니다. 이미지 저장(다운로드)만으로는 공개되지 않습니다.
        </p>
        <p className="mt-1">
          수정·삭제 권한은 이 브라우저의 익명 세션에 연결됩니다. 브라우저 데이터를 삭제하거나 다른 기기를 사용하면 권한이 사라질 수 있으며, 닉네임만으로는 복구할 수
          없습니다. 필요한 경우 운영자에게 문의해 주세요.
        </p>
      </section>
      <section>
        <h2 className="mb-1 font-bold">도서 정보와 표지</h2>
        <p>
          도서 검색 결과는 외부 도서 정보 제공처의 데이터이며, 화면에 출처를 표시합니다. 제공처의 표지 이미지 합성·재배포 권한이 확인되지 않은 경우 결산 이미지와 공개
          카드에는 제목으로 만든 자체 대체 표지를 사용합니다. 직접 첨부하는 표지는 본인이 촬영했거나 이용 권한이 있는 이미지만 등록해 주세요.
        </p>
      </section>
      <section>
        <h2 className="mb-1 font-bold">운영자 문의</h2>
        <p>{SITE.contactEmail ? <a href={`mailto:${SITE.contactEmail}`} className="underline">{SITE.contactEmail}</a> : "연락처가 아직 설정되지 않았습니다."}</p>
        <p className="mt-1 text-muted">부적절한 공개 게시물은 운영자가 비공개 처리할 수 있습니다.</p>
      </section>
    </article>
  );
}

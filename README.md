# 올해의 책장 · 2026 READING WRAPPED

아홉 가지 질문에 올해의 책을 골라 3×3 독서 결산 이미지를 만들고, PNG로 저장하거나 공개 갤러리에 올려 친구들과 나누는 웹 서비스입니다.
구현 기준: `올해의 책장 요구사항 정의서 SRD v1.0` (P0 전체 + F-013 테마).

> **릴리즈 상태: 미완료.** 코드와 DB 마이그레이션, 자동 테스트는 완료됐습니다. 실제 Supabase 프로젝트, 도서 API 키, Vercel 배포는 아직 연결·검증하지 않았습니다.
> SRD §14의 규칙("외부 서비스가 연결되지 않았다면 통과로 표시하지 않는다")에 따라 운영 URL은 없습니다. 아래 [배포](#5-배포-vercel) 절차를 마친 뒤 `TEST_RESULTS.md`의 미검증 항목을 실제 환경에서 확인해야 합니다.

---

## 1. 기술 스택

| 영역 | 사용 |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript 5.9 |
| Styling | Tailwind CSS 4, Noto Sans KR / Noto Serif KR (OFL, `@fontsource` 자체 호스팅) |
| Backend | Next.js Route Handlers (`app/api/**`, Node runtime) |
| DB / Auth / Storage | Supabase PostgreSQL, Supabase Auth 익명 로그인, Supabase Storage (비공개 bucket) |
| Image | Canvas API (1080×1080 PNG), 서버 업로드 재인코딩 `sharp` |
| 도서 API | 예스24 Open API (기본), 국립중앙도서관 ISBN 서지정보 API (대안) |
| Test | Vitest(단위·라우트), PostgreSQL 16 실DB(RLS·RPC), Playwright(E2E) |
| Deploy | Vercel |

## 2. 폴더 구조

```
app/
  page.tsx                     S01 메인
  write/ preview/              S02 작성, S03 미리보기·저장·공개
  gallery/ gallery/[reviewId]/ S04 갤러리, S05 상세(본인 수정·공개 해제·삭제)
  policy/                      개인정보·공개·표지 안내
  api/books/search             GET  도서 검색 (공급자 어댑터, 서명된 표준 도서 객체)
  api/books/select             POST 검색 결과 서명 검증 → books upsert → bookId
  api/covers/proxy             GET  허용 도메인 표지 프록시 (BOOK_COVER_POLICY=full 일 때만)
  api/me/review                GET/PUT 본인 초안 조회·저장 (revision 충돌 검사)
  api/me/review/[id]           DELETE 영구 삭제 + Storage 정리
  api/me/review/[id]/publish   POST 공개 (동의·revision·멱등)
  api/me/review/[id]/unpublish POST 공개 해제
  api/me/covers                POST 직접 첨부 표지 업로드 (검증·재인코딩)
  api/gallery, api/gallery/[id], api/gallery/[id]/covers/[categoryId]  공개 조회
components/  editor/ book-search/ preview/ gallery/ ui/  AppProvider(초안·인증·공개 상태)
config/      categories.ts(C01~C09) themes.ts(3종) site.ts(연도·제한값)
lib/
  books/     yes24.ts nl.ts demo.ts sign.ts sanitize.ts   — 도서 어댑터
  canvas/    render.ts model.ts text.ts                   — 단일 렌더링 모델/함수
  draft/     model.ts server.ts                            — 상태 전환·진행률·복구
  client/    api.ts supabase.ts idb.ts image.ts download.ts demo-gallery.ts
  server/    env.ts http.ts supabase.ts rate-limit.ts remote-image.ts snapshot.ts cursor.ts covers.ts review-input.ts
  validation/ nickname.ts search.ts image.ts
supabase/migrations/20261204000000_init.sql   테이블·RLS·RPC·Storage 정책
tests/unit  tests/db  tests/e2e
```

## 3. 주요 설계

- **모드 분리.** Supabase 환경변수가 없으면 **데모 모드**입니다. 모든 화면에 "데모 데이터 / 다른 기기와 공유되지 않음" 배너가 뜨고, 샘플 도서와 이 브라우저 전용 갤러리, 샘플 채우기·초기화 버튼을 씁니다. 운영 모드에서는 데모 도서를 검색하거나 게시할 수 없고(서버에서 거부), 배너도 나오지 않습니다.
- **초안과 공개본 분리.** 작성 중인 초안은 localStorage(텍스트)와 IndexedDB(첨부 표지)에 즉시 저장됩니다. 공개할 때만 서버 초안을 저장하고 공개 스냅샷(`reviews.public_snapshot`)을 원자적으로 만듭니다. 이후 수정은 재공개 전까지 공개본에 반영되지 않습니다.
- **권한 모델.** 모든 테이블에 RLS를 켜고 클라이언트 역할(anon·authenticated)의 직접 INSERT/UPDATE 권한을 회수했습니다. 쓰기는 `auth.uid()` 소유권을 검사하는 `SECURITY DEFINER` RPC로만 합니다. 사용자가 PostgREST로 `public_snapshot`을 직접 고쳐 동의 없이 공개하는 경로를 막기 위해서입니다. 공개 조회는 스냅샷만 반환하는 RPC로만 가능하며, `books` 쓰기는 service role 전용입니다.
- **클라이언트 값 불신.** 검색 결과는 서버가 HMAC으로 서명합니다. 선택 시 서명을 검증한 뒤에만 `books`에 저장하므로 위조한 coverUrl·제목은 거부됩니다. 첨부 자산 ID는 DB에서 본인 Storage 폴더의 실제 파일인지 확인합니다.
- **표지 정책** (SRD §10). 예스24 약관은 출처 표시와 상품 페이지 링크를 요구하고, 데이터의 재배포와 별도 DB 구축을 금지합니다. 결산 이미지 합성이나 공개 재배포가 허용되는지는 명시돼 있지 않습니다. 그래서 기본값을 `display`로 두었습니다. 검색 결과와 작성 화면에는 원본 표지를 보여주지만, 결산 이미지와 공개 카드에는 자체 제작 대체 표지를 쓰고 이를 화면에 안내합니다. 권한을 확인하면 `BOOK_COVER_POLICY=full`로 바꾸면 되고, 이때도 허용 도메인·형식·크기만 리다이렉트 없이 프록시합니다(SSRF 방지).
- **이미지 일관성.** 미리보기·다운로드·갤러리 썸네일이 모두 `lib/canvas/render.ts`의 `renderCard` 하나와 같은 렌더 모델을 씁니다. 한글 폰트와 이미지 로딩을 기다린 뒤 그립니다.

## 4. 로컬 실행

```bash
npm ci
cp .env.example .env.local     # 비워 두면 데모 모드
npm run dev                    # http://localhost:3000
```

검증 명령:
```bash
npm run typecheck && npm run lint
npm test                       # 단위·라우트 테스트 (Vitest)
npm run test:db                # PostgreSQL 16 바이너리 필요 (PGBIN=/usr/lib/postgresql/16/bin)
npm run build && npm run test:e2e   # Playwright, CHROME_PATH 로 Chrome 지정 가능
```

## 5. 배포 (Vercel)

### 5-1. Supabase 설정
1. https://supabase.com 에서 프로젝트를 만듭니다(리전 권장: Seoul `ap-northeast-2`).
2. **Authentication → Sign In / Providers → Anonymous sign-ins 활성화.** 남용을 막으려면 같은 화면의 Rate Limits와 CAPTCHA(Turnstile·hCaptcha) 적용을 검토하세요. CAPTCHA를 켜면 클라이언트 토큰 전달을 추가로 구현해야 하며, 현재 미구현입니다.
3. **SQL Editor**에서 `supabase/migrations/20261204000000_init.sql` 전체를 실행합니다. Supabase CLI를 쓴다면 `supabase link` 후 `supabase db push`로 대신할 수 있습니다. 테이블, RLS, RPC, 비공개 Storage bucket `covers`와 그 정책이 함께 만들어집니다.
4. **Project Settings → API**에서 URL, anon(또는 publishable) 키, service_role(또는 secret) 키를 확인합니다.

### 5-2. 도서 API 키
- **예스24 (기본).** https://developers.yes24.com 에서 이용 목적을 입력하고 약관에 동의하면 API Key가 즉시 발급됩니다(2026-12-04 공식 페이지 확인). Basic 플랜은 하루 20,000회, 초당 10회입니다.
  약관상 화면에 출처(예스24)를 표시하고 상품 상세 링크를 제공해야 합니다. 이 서비스는 검색 결과와 상세 화면에 이미 반영했습니다. 표지를 합성하거나 공개 카드에 쓰려면 예스24에 1:1 문의로 권한을 확인한 뒤 `BOOK_COVER_POLICY=full`로 설정하세요.
- **국립중앙도서관 (대안).** 인증키를 신청한 뒤 `BOOK_PROVIDER=nl`과 `NL_API_KEY`를 설정합니다. 공식 문서에 JSON 최상위 구조가 명시돼 있지 않아 실제 응답으로 꼭 확인해야 합니다.
- 카카오 Daum 검색 API는 SRD에 따라 쓰지 않습니다.

### 5-3. Vercel
1. 이 폴더를 GitHub 저장소에 push한 뒤 Vercel에서 Import합니다(Framework: Next.js, 기본 빌드 명령 사용).
2. **Settings → Environment Variables**에 `.env.example`의 항목을 Production·Preview 환경에 넣습니다. `SUPABASE_SERVICE_ROLE_KEY`, `YES24_API_KEY`, `BOOK_SIGNING_SECRET`은 서버 전용입니다(`NEXT_PUBLIC_` 접두어 금지).
3. 배포합니다. 화면 설정은 빌드 시점에 반영되므로 환경변수를 바꾼 뒤에는 **Redeploy**해야 합니다.
4. 배포 URL에서 `TEST_RESULTS.md`의 "운영 검증 체크리스트"를 서로 다른 두 기기로 수행합니다.
5. Supabase **Authentication → URL Configuration**의 Site URL에 배포 URL을 넣습니다.

### 5-4. 롤백·운영
- 앱 롤백: Vercel **Deployments**에서 이전 배포를 "Promote to Production"합니다.
- DB 롤백: 마이그레이션은 재실행해도 안전하게(idempotent) 작성했습니다. 운영 전 Supabase 백업(PITR·일일 백업 플랜)과 보존 기간을 결정하세요.
- 부적절한 게시물 비공개 처리: SQL Editor에서 `select public.admin_hide_review('<review_id>');`를 실행합니다(service role 전용 함수).
- 로그: Vercel Functions 로그에 JSON 한 줄(`route`, `requestId`, `code`)로 남습니다. 토큰이나 개인정보는 기록하지 않습니다.

## 6. 환경변수

`.env.example` 참고. 필수: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `YES24_API_KEY`(또는 `NL_API_KEY`). 권장: `BOOK_SIGNING_SECRET`, `NEXT_PUBLIC_CONTACT_EMAIL`.

## 7. 미완료 사항 및 기술적 제약

| 항목 | 상태 / 이유 |
|---|---|
| 운영 배포·운영 URL | **미완료.** Vercel·Supabase 계정과 키가 없어 배포하지 않았습니다(TC26 미검증). |
| 실제 도서 검색 | **미검증.** 어댑터는 공식 문서 스키마로 작성하고 mock 응답으로만 테스트했습니다. 작업 환경에서 외부 API 호출이 막혀 있었습니다. |
| 실 Supabase 연동 | DB 로직, RLS, Storage 정책은 로컬 PostgreSQL 16 + Supabase 스텁으로 검증했습니다. 실제 GoTrue 익명 로그인·PostgREST·Storage API 경유 동작은 미검증입니다. |
| 서버 업로드(sharp) 경로 | 코드만 있고 실제 Storage 업로드는 미검증입니다. |
| 실기기 저장(iOS Safari, Android) | 미검증. 공유 시트와 길게 눌러 저장 안내를 구현했고, PC Chrome에서만 PNG 저장을 검증했습니다. |
| 표지 합성 권한 | 예스24에 확인이 필요합니다. 그전까지 기본값 `display`(이미지에는 대체 표지)로 둡니다. |
| 요청 제한 | 인스턴스 메모리 기반이라 1차 방어용입니다. 트래픽이 늘면 Vercel Firewall이나 Upstash 같은 공유 저장소 기반으로 바꿔야 합니다. |
| CAPTCHA | 미구현(SRD상 "검토" 항목). Supabase 익명 로그인 속도 제한으로 1차 대응합니다. |
| 서버 초안 자동 동기화 | 공개할 때만 동기화합니다. 로컬 초안이 없고 세션이 남아 있으면 서버 초안을 복구합니다. |
| 다른 기기에서 수정 | 익명 세션 특성상 불가합니다(SRD 의도). 화면에 안내합니다. |
| 운영자 연락처·약관 문구 | 실제 값은 사용자가 정해야 합니다(`NEXT_PUBLIC_CONTACT_EMAIL`, `/policy`). |
| P1 F-014(링크 복사 UI)·F-015(그룹) / P2 | SRD 범위에 따라 미구현입니다. 공개 상세 URL은 존재합니다. |

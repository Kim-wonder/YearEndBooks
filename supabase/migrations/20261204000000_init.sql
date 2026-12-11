-- =====================================================================
-- 올해의 책장 (Reading Wrapped) — 초기 스키마 / RLS / RPC / Storage 정책
-- SRD v1.0 §11, §12, §13
--
-- 보안 모델 요약
--  * 모든 테이블 RLS 활성화. 클라이언트 역할(anon, authenticated)의 직접 INSERT/UPDATE
--    권한은 회수하고, 쓰기는 auth.uid() 소유권을 검사하는 SECURITY DEFINER RPC 로만 수행한다.
--    (예: 사용자가 reviews.public_snapshot 을 직접 UPDATE 하여 동의·검증 없이 공개하는 것을 차단)
--  * 공개 조회는 public_snapshot 만 반환하는 RPC 로만 가능하다. reviews 전체 SELECT 는 소유자 전용.
--  * books 쓰기는 service_role(서버 어댑터) 전용.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table if not exists public.users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  nickname   text check (nickname is null or (char_length(nickname) between 1 and 20 and nickname !~ '[[:cntrl:]<>]')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.books (
  book_id        uuid primary key default gen_random_uuid(),
  dedupe_key     text not null unique,
  source         text not null check (source in ('yes24', 'nl')),
  source_book_id text,
  isbn           text check (isbn is null or isbn ~ '^[0-9]{9}[0-9X]([0-9]{3})?$'),
  title          text not null check (char_length(title) between 1 and 300),
  author         text check (author is null or char_length(author) <= 300),
  publisher      text check (publisher is null or char_length(publisher) <= 200),
  publish_date   text check (publish_date is null or char_length(publish_date) <= 40),
  cover_url      text check (cover_url is null or (cover_url ~ '^https://' and char_length(cover_url) <= 1000)),
  cover_policy   text not null default 'none' check (cover_policy in ('none', 'display', 'full')),
  link           text check (link is null or (link ~ '^https://' and char_length(link) <= 1000)),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists books_source_idx on public.books (source, source_book_id);

create table if not exists public.reviews (
  review_id          uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.users(user_id) on delete cascade,
  year               int not null check (year between 2000 and 2100),
  theme              text not null default 'forest' check (theme in ('forest', 'paper', 'night')),
  is_public          boolean not null default false,
  public_snapshot    jsonb,
  -- 공개 스냅샷이 참조하는 내부 Storage 경로 (공개 응답에 포함하지 않음)
  public_cover_paths jsonb,
  published_at       timestamptz,
  published_revision int,
  consent_at         timestamptz,
  revision           int not null default 1 check (revision >= 1),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, year),
  check ((is_public and public_snapshot is not null and published_at is not null and consent_at is not null)
         or (not is_public and public_snapshot is null and published_at is null))
);
create index if not exists reviews_public_idx on public.reviews (is_public, published_at desc, review_id desc);

create table if not exists public.review_items (
  item_id           uuid primary key default gen_random_uuid(),
  review_id         uuid not null references public.reviews(review_id) on delete cascade,
  category_id       text not null check (category_id in ('C01','C02','C03','C04','C05','C06','C07','C08','C09')),
  status            text not null check (status in ('empty', 'selected', 'manual', 'skipped')),
  book_id           uuid references public.books(book_id) on delete restrict,
  manual_title      text check (manual_title is null or char_length(manual_title) between 1 and 150),
  manual_author     text check (manual_author is null or char_length(manual_author) <= 100),
  manual_cover_path text,
  updated_at        timestamptz not null default now(),
  unique (review_id, category_id),
  -- 상태별 필드 제약 (SRD §11)
  check (
    (status = 'selected' and book_id is not null and manual_title is null and manual_author is null and manual_cover_path is null)
    or (status = 'manual' and book_id is null and manual_title is not null)
    or (status in ('empty', 'skipped') and book_id is null and manual_title is null and manual_author is null and manual_cover_path is null)
  )
);
create index if not exists review_items_book_idx on public.review_items (book_id);

-- ---------------------------------------------------------------------
-- Privileges: 클라이언트 역할의 직접 쓰기 회수
-- ---------------------------------------------------------------------
revoke all on public.users, public.books, public.reviews, public.review_items from anon, authenticated;
grant select on public.users, public.reviews, public.review_items to authenticated;
grant delete on public.reviews to authenticated;
grant select on public.books to authenticated;
grant all on public.users, public.books, public.reviews, public.review_items to service_role;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.books enable row level security;
alter table public.reviews enable row level security;
alter table public.review_items enable row level security;

drop policy if exists users_owner_select on public.users;
create policy users_owner_select on public.users for select to authenticated using (user_id = auth.uid());

drop policy if exists reviews_owner_select on public.reviews;
create policy reviews_owner_select on public.reviews for select to authenticated using (user_id = auth.uid());
drop policy if exists reviews_owner_delete on public.reviews;
create policy reviews_owner_delete on public.reviews for delete to authenticated using (user_id = auth.uid());

drop policy if exists review_items_owner_select on public.review_items;
create policy review_items_owner_select on public.review_items for select to authenticated
  using (exists (select 1 from public.reviews r where r.review_id = review_items.review_id and r.user_id = auth.uid()));

-- books: 본인 결산이 참조하는 책만 조회 (전체 카탈로그 노출 방지)
drop policy if exists books_referenced_select on public.books;
create policy books_referenced_select on public.books for select to authenticated
  using (exists (select 1 from public.review_items i join public.reviews r on r.review_id = i.review_id
                 where i.book_id = books.book_id and r.user_id = auth.uid()));

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public._rw_require_uid() returns uuid
language plpgsql stable set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'AUTH_REQUIRED' using errcode = 'P0001'; end if;
  return v;
end $$;

create or replace function public._rw_owned_review(p_review_id uuid, p_uid uuid) returns public.reviews
language plpgsql set search_path = '' as $$
declare r public.reviews;
begin
  select * into r from public.reviews where review_id = p_review_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.user_id <> p_uid then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  return r;
end $$;

create or replace function public._rw_review_json(p_review_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'reviewId', r.review_id, 'year', r.year, 'theme', r.theme, 'revision', r.revision,
    'nickname', u.nickname, 'isPublic', r.is_public, 'publishedAt', r.published_at,
    'publishedRevision', r.published_revision, 'updatedAt', r.updated_at,
    'items', (
      select jsonb_agg(jsonb_build_object(
        'categoryId', i.category_id, 'status', i.status,
        'bookId', i.book_id,
        'book', case when b.book_id is null then null else jsonb_build_object(
          'source', b.source, 'sourceBookId', b.source_book_id, 'isbn', b.isbn, 'title', b.title,
          'author', b.author, 'publisher', b.publisher, 'publishDate', b.publish_date,
          'coverUrl', b.cover_url, 'coverPolicy', b.cover_policy, 'link', b.link) end,
        'title', i.manual_title, 'author', i.manual_author,
        'coverAssetId', case when i.manual_cover_path is null then null
                             else substring(i.manual_cover_path from '/([0-9a-f-]{36})\.jpg$') end
      ) order by i.category_id)
      from public.review_items i left join public.books b on b.book_id = i.book_id
      where i.review_id = r.review_id)
  )
  from public.reviews r join public.users u on u.user_id = r.user_id
  where r.review_id = p_review_id
$$;

-- ---------------------------------------------------------------------
-- RPC: 초안 저장 (원자적 upsert, revision 충돌 검사)
-- ---------------------------------------------------------------------
create or replace function public.save_review_draft(
  p_year int, p_nickname text, p_theme text, p_items jsonb, p_base_revision int
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._rw_require_uid();
  v_nick text := nullif(btrim(coalesce(p_nickname, '')), '');
  v_review public.reviews;
  v_item jsonb;
  v_idx int;
  v_cat text;
  v_status text;
  v_book uuid;
  v_title text;
  v_author text;
  v_asset text;
  v_path text;
begin
  if p_year is null or p_year < 2000 or p_year > 2100 then raise exception 'VALIDATION_ERROR:year' using errcode = 'P0001'; end if;
  if p_theme is null or p_theme not in ('forest', 'paper', 'night') then raise exception 'VALIDATION_ERROR:theme' using errcode = 'P0001'; end if;
  if v_nick is not null and (char_length(v_nick) > 20 or v_nick ~ '[[:cntrl:]<>]') then
    raise exception 'VALIDATION_ERROR:nickname' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) <> 9 then
    raise exception 'VALIDATION_ERROR:items' using errcode = 'P0001';
  end if;

  insert into public.users (user_id, nickname) values (v_uid, v_nick)
  on conflict (user_id) do update set nickname = excluded.nickname, updated_at = now();

  select * into v_review from public.reviews where user_id = v_uid and year = p_year for update;
  if found then
    if p_base_revision is distinct from v_review.revision then
      raise exception 'REVISION_CONFLICT' using errcode = 'P0001';
    end if;
    update public.reviews set theme = p_theme, revision = revision + 1, updated_at = now()
      where review_id = v_review.review_id returning * into v_review;
  else
    if p_base_revision is not null then raise exception 'REVISION_CONFLICT' using errcode = 'P0001'; end if;
    insert into public.reviews (user_id, year, theme) values (v_uid, p_year, p_theme) returning * into v_review;
  end if;

  for v_idx in 0..8 loop
    v_item := p_items -> v_idx;
    v_cat := 'C0' || (v_idx + 1);
    if coalesce(v_item ->> 'categoryId', '') <> v_cat then
      raise exception 'VALIDATION_ERROR:categoryId' using errcode = 'P0001';
    end if;
    v_status := v_item ->> 'status';
    v_book := null; v_title := null; v_author := null; v_path := null;
    if v_status = 'selected' then
      begin
        v_book := (v_item ->> 'bookId')::uuid;
      exception when others then
        raise exception 'VALIDATION_ERROR:bookId' using errcode = 'P0001';
      end;
      if v_book is null or not exists (select 1 from public.books where book_id = v_book) then
        raise exception 'VALIDATION_ERROR:bookId' using errcode = 'P0001';
      end if;
    elsif v_status = 'manual' then
      v_title := nullif(btrim(coalesce(v_item ->> 'title', '')), '');
      v_author := nullif(btrim(coalesce(v_item ->> 'author', '')), '');
      if v_title is null or char_length(v_title) > 150 or v_title ~ '[[:cntrl:]]' then
        raise exception 'VALIDATION_ERROR:title' using errcode = 'P0001';
      end if;
      if v_author is not null and (char_length(v_author) > 100 or v_author ~ '[[:cntrl:]]') then
        raise exception 'VALIDATION_ERROR:author' using errcode = 'P0001';
      end if;
      v_asset := v_item ->> 'coverAssetId';
      if v_asset is not null then
        if v_asset !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          raise exception 'VALIDATION_ERROR:coverAssetId' using errcode = 'P0001';
        end if;
        -- 본인 폴더의 실제 업로드 파일만 참조 가능 (사용자가 넘긴 assetId 를 신뢰하지 않음)
        v_path := v_uid::text || '/' || v_asset || '.jpg';
        if not exists (select 1 from storage.objects o where o.bucket_id = 'covers' and o.name = v_path) then
          raise exception 'VALIDATION_ERROR:coverAssetId' using errcode = 'P0001';
        end if;
      end if;
    elsif v_status not in ('empty', 'skipped') then
      raise exception 'VALIDATION_ERROR:status' using errcode = 'P0001';
    end if;

    insert into public.review_items (review_id, category_id, status, book_id, manual_title, manual_author, manual_cover_path)
    values (v_review.review_id, v_cat, v_status, v_book, v_title, v_author, v_path)
    on conflict (review_id, category_id) do update set
      status = excluded.status, book_id = excluded.book_id, manual_title = excluded.manual_title,
      manual_author = excluded.manual_author, manual_cover_path = excluded.manual_cover_path, updated_at = now();
  end loop;

  return public._rw_review_json(v_review.review_id);
end $$;

-- ---------------------------------------------------------------------
-- RPC: 본인 초안 조회
-- ---------------------------------------------------------------------
create or replace function public.get_my_review(p_year int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public._rw_require_uid(); v_id uuid;
begin
  select review_id into v_id from public.reviews where user_id = v_uid and year = p_year;
  if v_id is null then return null; end if;
  return public._rw_review_json(v_id);
end $$;

-- ---------------------------------------------------------------------
-- RPC: 공개 (동의 필수, revision 일치, 멱등)
-- ---------------------------------------------------------------------
create or replace function public.publish_review(p_review_id uuid, p_revision int, p_consent boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._rw_require_uid();
  v_review public.reviews;
  v_nick text;
  v_items jsonb := '[]'::jsonb;
  v_paths jsonb := '{}'::jsonb;
  v_count int := 0;
  v_now timestamptz := now();
  rec record;
  v_cover jsonb;
begin
  if p_consent is not true then raise exception 'CONSENT_REQUIRED' using errcode = 'P0001'; end if;
  v_review := public._rw_owned_review(p_review_id, v_uid);
  if p_revision is distinct from v_review.revision then raise exception 'REVISION_CONFLICT' using errcode = 'P0001'; end if;

  -- 멱등: 같은 revision 이 이미 공개되어 있으면 기존 결과 반환 (중복 생성 없음)
  if v_review.is_public and v_review.published_revision = p_revision then
    return jsonb_build_object('reviewId', v_review.review_id, 'publishedAt', v_review.published_at,
                              'revision', v_review.revision, 'idempotent', true);
  end if;

  select nickname into v_nick from public.users where user_id = v_uid;
  if v_nick is null then raise exception 'VALIDATION_ERROR:nickname' using errcode = 'P0001'; end if;

  for rec in
    select i.category_id, i.status, i.manual_title, i.manual_author, i.manual_cover_path,
           b.title as b_title, b.author as b_author, b.publisher, b.isbn, b.source, b.link,
           b.cover_url, b.cover_policy
    from public.review_items i left join public.books b on b.book_id = i.book_id
    where i.review_id = v_review.review_id
    order by i.category_id
  loop
    if rec.status in ('selected', 'manual') then v_count := v_count + 1; end if;
    if rec.status = 'selected' and rec.cover_url is not null and rec.cover_policy = 'full' then
      v_cover := jsonb_build_object('type', 'remote', 'url', rec.cover_url);
    elsif rec.status = 'manual' and rec.manual_cover_path is not null then
      v_cover := jsonb_build_object('type', 'asset');
      v_paths := v_paths || jsonb_build_object(rec.category_id, rec.manual_cover_path);
    else
      v_cover := jsonb_build_object('type', 'placeholder');
    end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'categoryId', rec.category_id,
      'status', rec.status,
      'title', case rec.status when 'selected' then rec.b_title when 'manual' then rec.manual_title else null end,
      'author', case rec.status when 'selected' then rec.b_author when 'manual' then rec.manual_author else null end,
      'publisher', case when rec.status = 'selected' then rec.publisher else null end,
      'isbn', case when rec.status = 'selected' then rec.isbn else null end,
      'source', case when rec.status = 'selected' then rec.source else null end,
      'link', case when rec.status = 'selected' then rec.link else null end,
      'cover', v_cover));
  end loop;

  if jsonb_array_length(v_items) <> 9 then raise exception 'VALIDATION_ERROR:items' using errcode = 'P0001'; end if;
  if v_count < 1 then raise exception 'VALIDATION_ERROR:books' using errcode = 'P0001'; end if;

  update public.reviews set
    is_public = true,
    public_snapshot = jsonb_build_object(
      'schemaVersion', 1, 'reviewId', v_review.review_id, 'year', v_review.year, 'nickname', v_nick,
      'theme', v_review.theme, 'bookCount', v_count, 'publishedAt', v_now, 'items', v_items),
    public_cover_paths = v_paths,
    published_at = v_now,
    published_revision = p_revision,
    consent_at = v_now,
    updated_at = v_now
  where review_id = v_review.review_id;

  return jsonb_build_object('reviewId', v_review.review_id, 'publishedAt', v_now, 'revision', v_review.revision,
                            'idempotent', false);
end $$;

-- ---------------------------------------------------------------------
-- RPC: 공개 해제 (초안 유지)
-- ---------------------------------------------------------------------
create or replace function public.unpublish_review(p_review_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._rw_require_uid(); v_review public.reviews;
begin
  v_review := public._rw_owned_review(p_review_id, v_uid);
  update public.reviews set is_public = false, public_snapshot = null, public_cover_paths = null,
    published_at = null, published_revision = null, consent_at = null, updated_at = now()
  where review_id = v_review.review_id;
  return jsonb_build_object('reviewId', v_review.review_id, 'isPublic', false);
end $$;

-- ---------------------------------------------------------------------
-- RPC: 영구 삭제 — 정리할 Storage 경로를 반환
-- ---------------------------------------------------------------------
create or replace function public.delete_review(p_review_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._rw_require_uid(); v_review public.reviews; v_paths jsonb;
begin
  v_review := public._rw_owned_review(p_review_id, v_uid);
  select coalesce(jsonb_agg(distinct p), '[]'::jsonb) into v_paths from (
    select manual_cover_path as p from public.review_items where review_id = v_review.review_id and manual_cover_path is not null
    union
    select value #>> '{}' from jsonb_each(coalesce(v_review.public_cover_paths, '{}'::jsonb))
  ) s;
  delete from public.reviews where review_id = v_review.review_id;
  -- 다른 연도 결산이 같은 파일을 참조하면 삭제 대상에서 제외
  select coalesce(jsonb_agg(p), '[]'::jsonb) into v_paths
  from jsonb_array_elements_text(v_paths) p
  where not exists (select 1 from public.review_items i join public.reviews r on r.review_id = i.review_id
                    where r.user_id = v_uid and i.manual_cover_path = p)
    and not exists (select 1 from public.reviews r, jsonb_each_text(coalesce(r.public_cover_paths, '{}'::jsonb)) e
                    where r.user_id = v_uid and e.value = p);
  return jsonb_build_object('deleted', true, 'paths', v_paths);
end $$;

-- 본인이 참조 중인 표지 경로 (미참조 파일 정리용)
create or replace function public.my_referenced_cover_paths() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct p), '[]'::jsonb) from (
    select i.manual_cover_path as p from public.review_items i join public.reviews r on r.review_id = i.review_id
      where r.user_id = auth.uid() and i.manual_cover_path is not null
    union
    select e.value from public.reviews r, jsonb_each_text(coalesce(r.public_cover_paths, '{}'::jsonb)) e
      where r.user_id = auth.uid()
  ) s
$$;

-- ---------------------------------------------------------------------
-- 공개 조회 RPC (anon 허용) — 스냅샷만 반환
-- ---------------------------------------------------------------------
create or replace function public.list_public_reviews(
  p_year int, p_cursor_published_at timestamptz, p_cursor_id uuid, p_limit int
) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select r.public_snapshot
  from public.reviews r
  where r.is_public and r.year = p_year
    and (p_cursor_published_at is null
         or (r.published_at, r.review_id) < (p_cursor_published_at, p_cursor_id))
  order by r.published_at desc, r.review_id desc
  limit least(greatest(coalesce(p_limit, 12), 1), 50)
$$;

create or replace function public.get_public_review(p_review_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when r.is_public then jsonb_build_object('snapshot', r.public_snapshot,
                                             'isOwner', coalesce(r.user_id = auth.uid(), false), 'isPublic', true)
    when r.user_id = auth.uid() then jsonb_build_object('snapshot', null, 'isOwner', true, 'isPublic', false)
    else null end
  from public.reviews r where r.review_id = p_review_id
$$;

-- 공개 스냅샷에 포함된 직접 첨부 표지 경로 (내부용; 경로 자체는 응답에 노출하지 않고 서버 라우트만 사용)
create or replace function public.get_public_cover_path(p_review_id uuid, p_category_id text) returns text
language sql stable security definer set search_path = '' as $$
  select r.public_cover_paths ->> p_category_id from public.reviews r
  where r.review_id = p_review_id and r.is_public
$$;

create or replace function public.storage_cover_is_public(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reviews r, jsonb_each_text(coalesce(r.public_cover_paths, '{}'::jsonb)) e
                 where r.is_public and e.value = p_name)
$$;

-- ---------------------------------------------------------------------
-- books upsert — service_role(서버 어댑터) 전용
-- ---------------------------------------------------------------------
create or replace function public.upsert_book(
  p_source text, p_source_book_id text, p_isbn text, p_title text, p_author text, p_publisher text,
  p_publish_date text, p_cover_url text, p_cover_policy text, p_link text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_key text; v_id uuid;
begin
  v_key := p_source || ':' || coalesce(nullif(p_source_book_id, ''), 'isbn:' || nullif(p_isbn, ''),
                                       'h:' || md5(coalesce(p_title, '') || '|' || coalesce(p_author, '')));
  insert into public.books (dedupe_key, source, source_book_id, isbn, title, author, publisher, publish_date,
                            cover_url, cover_policy, link)
  values (v_key, p_source, p_source_book_id, p_isbn, p_title, p_author, p_publisher, p_publish_date,
          p_cover_url, coalesce(p_cover_policy, 'none'), p_link)
  on conflict (dedupe_key) do update set
    title = excluded.title, author = excluded.author, publisher = excluded.publisher, isbn = excluded.isbn,
    publish_date = excluded.publish_date, cover_url = excluded.cover_url, cover_policy = excluded.cover_policy,
    link = excluded.link, updated_at = now()
  returning book_id into v_id;
  return v_id;
end $$;

-- 운영자 전용: 부적절한 게시물 비공개 처리 (service_role / SQL Editor 에서만 호출)
create or replace function public.admin_hide_review(p_review_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.reviews set is_public = false, public_snapshot = null, public_cover_paths = null,
    published_at = null, published_revision = null, consent_at = null, updated_at = now()
  where review_id = p_review_id
$$;

-- ---------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.save_review_draft(int, text, text, jsonb, int) to authenticated;
grant execute on function public.get_my_review(int) to authenticated;
grant execute on function public.publish_review(uuid, int, boolean) to authenticated;
grant execute on function public.unpublish_review(uuid) to authenticated;
grant execute on function public.delete_review(uuid) to authenticated;
grant execute on function public.my_referenced_cover_paths() to authenticated;
grant execute on function public.list_public_reviews(int, timestamptz, uuid, int) to anon, authenticated;
grant execute on function public.get_public_review(uuid) to anon, authenticated;
grant execute on function public.get_public_cover_path(uuid, text) to anon, authenticated;
grant execute on function public.storage_cover_is_public(text) to anon, authenticated;
grant execute on function public.upsert_book(text, text, text, text, text, text, text, text, text, text) to service_role;
grant execute on function public.admin_hide_review(uuid) to service_role;
-- 내부 헬퍼(_rw_*)는 SECURITY DEFINER 함수 내부에서 소유자 권한으로만 호출되므로 클라이언트에 노출하지 않는다.

-- ---------------------------------------------------------------------
-- Storage: 비공개 bucket 'covers' (경로: {uid}/{assetId}.jpg)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];

drop policy if exists covers_owner_insert on storage.objects;
create policy covers_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');

drop policy if exists covers_owner_select on storage.objects;
create policy covers_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists covers_public_select on storage.objects;
create policy covers_public_select on storage.objects for select to anon, authenticated
  using (bucket_id = 'covers' and public.storage_cover_is_public(name));

drop policy if exists covers_owner_delete on storage.objects;
create policy covers_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);

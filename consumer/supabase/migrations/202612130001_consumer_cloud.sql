-- ZeroWaste Consumer / Supabase – adatstruktúra. Éles adatok előtt adatvédelmi áttekintés szükséges.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.zw_institutions (
  id text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),
  name text not null,
  active boolean not null default false,
  collection_enabled boolean not null default false,
  followup_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.zw_consumer_submissions (
  submission_id uuid primary key,
  institution_id text not null references public.zw_institutions(id),
  meal_date date not null,
  meal_type text not null check (meal_type in ('lunch','other')),
  mode text not null check (mode in ('anonymous','longitudinal')),
  submitted_at timestamptz not null default now(),
  payload jsonb not null,
  check (jsonb_typeof(payload) = 'object'),
  check (jsonb_typeof(payload -> 'ratings') = 'array')
);
create index if not exists zw_submissions_institution_date_idx
  on public.zw_consumer_submissions(institution_id,meal_date,submitted_at);

-- A kulcs csak SHA-256 lenyomatként szerepel. A valódi tokent csak a jogosult kapja meg.
create table if not exists public.zw_staff_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  institution_id text references public.zw_institutions(id),
  role text not null check (role in ('staff','research')),
  active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check (role = 'research' or institution_id is not null)
);

-- Az anon/authenticated jogosultságok nem olvashatják és nem írhatják ezeket a táblákat.
alter table public.zw_institutions enable row level security;
alter table public.zw_consumer_submissions enable row level security;
alter table public.zw_staff_tokens enable row level security;
revoke all on public.zw_institutions from anon, authenticated;
revoke all on public.zw_consumer_submissions from anon, authenticated;
revoke all on public.zw_staff_tokens from anon, authenticated;

comment on table public.zw_consumer_submissions is
  'A Consumer-értékelések teljes rekordjai, csak védett Edge Functionből írhatók és olvashatók.';

-- PÉLDA (NE kapcsolj be adatgyűjtést pusztán a minták betöltésével):
-- insert into public.zw_institutions(id,name,active,collection_enabled)
--   values ('iskola1','Iskola 1',true,false) on conflict(id) do nothing;
-- Token létrehozása: openssl rand -hex 32
-- A generált token HASH-ének rögzítése, csak szerveroldali SQL-ben:
-- insert into public.zw_staff_tokens(token_hash,institution_id,role)
-- values (encode(extensions.digest('A_SAJAT_HOSSZU_VELETLEN_TOKEN','sha256'),'hex'), 'iskola1', 'staff');
-- Kutatói hozzáférés: role='research', institution_id=null; az export csak ezzel működik.

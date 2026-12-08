/*
  Trend signals (docs/templates-plan.md, phase T4). Additive: no existing row changes.
  NOT APPLIED to the live project until the owner approves it. Apply after 20261208000001
  (it uses private.is_staff() and references public.templates).

  A signal is something that looks like it's trending: a hashtag, a sound, a format. Signals
  come from a source (a CSV or manual import today; a trend-data vendor later, once one is
  chosen and its terms checked) into a staff-only inbox. Staff dismiss them or turn one into
  a trend template with the AI drafting helper. Signals are LINKS and words only: no video,
  audio or creator content is stored. Customers never see this table.
  Rollback: supabase/rollback/20261210000001_trend_signals.down.sql
*/

create table public.trend_signals (
  id uuid primary key default gen_random_uuid(),
  -- 'manual', 'csv', or a vendor adapter id. external_id dedupes repeat imports per source.
  source text not null check (source ~ '^[a-z][a-z0-9_-]{1,39}$'),
  external_id text not null check (length(external_id) between 1 and 200),
  platform text not null check (platform in ('tiktok', 'instagram', 'youtube', 'other')),
  kind text not null check (kind in ('hashtag', 'sound', 'format', 'other')),
  title text not null check (length(title) between 1 and 200),
  description text check (length(description) <= 2000),
  -- ISO 3166-1 alpha-2 country, or GLOBAL.
  region text not null check (region ~ '^([A-Z]{2}|GLOBAL)$'),
  -- A public post or trend page. Linked to, never embedded or copied.
  url text check (url ~ '^https://' and length(url) <= 500),
  -- Numbers the source gives (posts, views, growth), shown as given.
  metrics jsonb not null default '{}',
  observed_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'used', 'dismissed')),
  template_id text references public.templates on delete set null,
  created_by uuid references auth.users on delete set null,
  reviewed_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_id)
);
create index trend_signals_inbox_idx on public.trend_signals (status, observed_at desc);
create trigger trend_signals_updated before update on public.trend_signals for each row execute function private.set_updated_at();

alter table public.trend_signals enable row level security;
create policy "staff read" on public.trend_signals for select to authenticated using (private.is_staff());
create policy "staff add" on public.trend_signals for insert to authenticated with check (private.is_staff());
create policy "staff review" on public.trend_signals for update to authenticated using (private.is_staff()) with check (private.is_staff());

revoke all on public.trend_signals from anon, authenticated;
grant select on public.trend_signals to authenticated;
grant insert (source, external_id, platform, kind, title, description, region, url, metrics, observed_at, created_by) on public.trend_signals to authenticated;
grant update (title, description, url, metrics, observed_at, status, template_id, reviewed_by) on public.trend_signals to authenticated;

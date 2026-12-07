/*
  Trend templates (docs/templates-plan.md, phase T2). Additive: no existing row changes.
  NOT APPLIED to the live project until the owner approves it. Apply it before deploying the
  code that uses it (the Templates gallery reads these tables).

  Reeldeal's evergreen templates stay in code. Trend templates are short-lived, so they live
  here and are published by Reeldeal staff without a release:
  - platform_staff: the people who may draft and publish trend templates. Managed by the owner
    only (npm run staff:add / staff:remove, owner connection); no app role can read or change it.
  - templates: one row per trend template: status (draft, published, retired), the live version,
    links to public example posts, when it was first published and when it leaves the gallery.
    Everyone signed in sees published templates until retire_after; staff see everything.
  - template_versions: the template definitions, immutable (an edit adds a version).
  Nothing is ever deleted through the app: templates are retired instead, and projects already
  made from one keep their storyboards (which copy the scenes, not a reference).
  Rollback: supabase/rollback/20261208000001_trend_templates.down.sql
*/

create table public.platform_staff (
  user_id uuid primary key references auth.users on delete cascade,
  note text check (length(note) <= 200),
  added_at timestamptz not null default now()
);
alter table public.platform_staff enable row level security;
revoke all on public.platform_staff from anon, authenticated;

create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_staff s where s.user_id = auth.uid())
$$;
revoke all on function private.is_staff() from public;
grant execute on function private.is_staff() to authenticated;

create table public.templates (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(id) <= 60),
  kind text not null default 'trend' check (kind in ('trend')),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  current_version integer not null default 1 check (current_version >= 1),
  -- Public posts showing the trend. Linked to, never embedded or copied.
  example_links text[] not null default '{}' check (cardinality(example_links) <= 5),
  trend_added_at timestamptz,
  retire_after timestamptz,
  created_by uuid references auth.users on delete set null,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or (trend_added_at is not null and retire_after is not null))
);
create trigger templates_updated before update on public.templates for each row execute function private.set_updated_at();

create table public.template_versions (
  template_id text not null references public.templates on delete cascade,
  version integer not null check (version >= 1),
  definition jsonb not null,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  primary key (template_id, version)
);

alter table public.templates enable row level security;
alter table public.template_versions enable row level security;

create policy "published until retired, staff see all" on public.templates
  for select to authenticated using ((status = 'published' and retire_after > now()) or private.is_staff());
create policy "staff create" on public.templates for insert to authenticated with check (private.is_staff());
create policy "staff change" on public.templates for update to authenticated using (private.is_staff()) with check (private.is_staff());

create policy "live version of a visible template, staff see all" on public.template_versions
  for select to authenticated using (
    private.is_staff() or exists (
      select 1 from public.templates t
       where t.id = template_id and t.status = 'published' and t.retire_after > now() and t.current_version = version
    )
  );
create policy "staff add versions" on public.template_versions for insert to authenticated with check (private.is_staff());

revoke all on public.templates, public.template_versions from anon, authenticated;
grant select on public.templates, public.template_versions to authenticated;
grant insert (id, kind, status, current_version, example_links, trend_added_at, retire_after, created_by, updated_by) on public.templates to authenticated;
grant update (status, current_version, example_links, trend_added_at, retire_after, updated_by) on public.templates to authenticated;
grant insert (template_id, version, definition, created_by) on public.template_versions to authenticated;

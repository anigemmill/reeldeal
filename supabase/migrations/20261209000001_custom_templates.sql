/*
  Custom templates (docs/templates-plan.md, phase T3). Additive: no existing row changes.
  NOT APPLIED to the live project until the owner approves it. Apply it before deploying the
  code that uses it (the Templates gallery reads these tables).

  A workspace's own templates, usually saved from one of its storyboards ("Save as template"):
  - org_templates: one row per template. Members see their workspace's templates; editors and
    up create, edit, archive and restore them. brand_id set = brand-locked: the template always
    makes videos for that brand (Business plan and up; checked by the app). Deleting the brand
    unlocks the template rather than losing it.
  - org_template_versions: the definitions (same format as Reeldeal's templates), immutable:
    an edit adds a version.
  The plan's allowance (config/pricing.json, customTemplates) counts active templates. It is
  checked by the app under a per-workspace lock, like brand profiles. Nothing is deleted through
  the app: templates are archived, which frees a place in the allowance; projects already made
  from one keep their storyboards (which copy the scenes, not a reference).
  Rollback: supabase/rollback/20261209000001_custom_templates.down.sql
*/

create table public.org_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations on delete cascade,
  name text not null check (length(name) between 1 and 60),
  status text not null default 'active' check (status in ('active', 'archived')),
  current_version integer not null default 1 check (current_version >= 1),
  brand_id uuid,
  source_project_id uuid,
  created_by uuid references auth.users on delete set null,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (brand_id, org_id) references public.brand_profiles (id, org_id) on delete set null (brand_id),
  foreign key (source_project_id, org_id) references public.projects (id, org_id) on delete set null (source_project_id)
);
create index org_templates_org_idx on public.org_templates (org_id, status, updated_at desc);
create trigger org_templates_updated before update on public.org_templates for each row execute function private.set_updated_at();

create table public.org_template_versions (
  template_id uuid not null,
  org_id uuid not null,
  version integer not null check (version >= 1),
  definition jsonb not null,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  primary key (template_id, version),
  foreign key (template_id, org_id) references public.org_templates (id, org_id) on delete cascade
);

alter table public.org_templates enable row level security;
alter table public.org_template_versions enable row level security;

create policy "members read" on public.org_templates for select to authenticated using (private.is_org_member(org_id));
create policy "editors create" on public.org_templates for insert to authenticated with check (private.is_org_member(org_id, 'editor'));
create policy "editors change" on public.org_templates for update to authenticated
  using (private.is_org_member(org_id, 'editor')) with check (private.is_org_member(org_id, 'editor'));

create policy "members read" on public.org_template_versions for select to authenticated using (private.is_org_member(org_id));
create policy "editors add versions" on public.org_template_versions for insert to authenticated with check (private.is_org_member(org_id, 'editor'));

revoke all on public.org_templates, public.org_template_versions from anon, authenticated;
grant select on public.org_templates, public.org_template_versions to authenticated;
grant insert (org_id, name, status, current_version, brand_id, source_project_id, created_by, updated_by) on public.org_templates to authenticated;
grant update (name, status, current_version, brand_id, updated_by) on public.org_templates to authenticated;
grant insert (template_id, org_id, version, definition, created_by) on public.org_template_versions to authenticated;

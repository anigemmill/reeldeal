/*
  Rollback for 20261208000001_trend_templates.sql. Run by hand, only with approval.

  DATA EFFECT: deletes every trend template (drafts, published and retired, with all their
  versions) and the staff list. Projects made from trend templates keep their storyboards.
  Export first if needed:
    copy (select t.*, v.version, v.definition from public.templates t join public.template_versions v on v.template_id = t.id) to stdout csv header;
*/
begin;
drop table if exists public.template_versions;
drop table if exists public.templates;
drop function if exists private.is_staff();
drop table if exists public.platform_staff;
commit;

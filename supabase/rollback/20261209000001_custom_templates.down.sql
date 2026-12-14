/*
  Rollback for 20261209000001_custom_templates.sql. Run by hand, only with approval.

  DATA EFFECT: deletes every workspace's custom templates (active and archived, with all their
  versions). Projects made from them keep their storyboards. Export first if needed:
    copy (select t.*, v.version, v.definition from public.org_templates t join public.org_template_versions v on v.template_id = t.id) to stdout csv header;
*/
begin;
drop table if exists public.org_template_versions;
drop table if exists public.org_templates;
commit;

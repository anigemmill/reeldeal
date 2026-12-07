/*
  Music, beat sync and captions (docs/audio-captions.md). Additive: no existing row changes.
  NOT APPLIED to the live project until the owner approves it. Apply it before deploying the
  code that uses it (the code reads and writes these columns).

  - storyboards.soundtrack: the music bed of a storyboard version (an audio asset from the
    workspace's own library, with a rights confirmation, start point, volume and how clip sound
    is treated). Versions stay immutable, so every version keeps its own music.
  - storyboards.captions: caption settings of a version (on/off, style). The caption text and
    timing live inside each scene (scenes jsonb), in the source clip's own time, so trimming,
    re-ordering and beat sync keep them in step without rewriting them.
  - media_transcripts: speech-to-text of a clip, made by the worker. Written only by trusted
    server code; members read their own workspace's.
  - organisations.ai_transcription_consent: separate from AI media analysis consent, because
    transcription sends a clip's audio (not just keyframes) to the AI provider.
  - jobs.kind gains 'transcription'.
  Rollback: supabase/rollback/20261207000001_music_captions.down.sql
*/

alter table public.storyboards add column soundtrack jsonb, add column captions jsonb;
grant insert (soundtrack, captions) on public.storyboards to authenticated;

alter table public.organisations add column ai_transcription_consent boolean not null default false;
grant update (ai_transcription_consent) on public.organisations to authenticated;

alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs add constraint jobs_kind_check check (kind in ('media_analysis', 'render', 'transcription'));

create table public.media_transcripts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations on delete cascade,
  media_id uuid not null,
  job_id uuid,
  language text,
  text text not null,
  -- [{ "start": seconds, "end": seconds, "text": "word" }] in the clip's own time
  words jsonb not null default '[]',
  provider text not null,
  model text not null,
  created_at timestamptz not null default now(),
  foreign key (media_id, org_id) references public.media_assets (id, org_id) on delete cascade,
  foreign key (job_id, org_id) references public.jobs (id, org_id) on delete set null (job_id)
);
create index media_transcripts_media_idx on public.media_transcripts (media_id, created_at desc);
alter table public.media_transcripts enable row level security;
create policy "members read" on public.media_transcripts for select to authenticated using (private.is_org_member(org_id));
grant select on public.media_transcripts to authenticated;
revoke insert, update, delete on public.media_transcripts from authenticated, anon;

-- The restricted worker role (migration 20261117000001) writes transcripts.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'reeldeal_worker') then
    grant select on public.media_transcripts to reeldeal_worker;
    grant insert (org_id, media_id, job_id, language, text, words, provider, model) on public.media_transcripts to reeldeal_worker;
    create policy "server worker reads" on public.media_transcripts for select to reeldeal_worker using (true);
    create policy "server worker writes transcripts" on public.media_transcripts for insert to reeldeal_worker with check (true);
  end if;
end $$;

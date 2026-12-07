/*
  Rollback for 20261207000001_music_captions.sql. Run by hand, only with approval.

  DATA EFFECT: deletes every transcript, every transcription job, and the music and caption
  settings of every storyboard version (scenes keep their caption cues in jsonb, unused).
  Transcription consent is forgotten. Export first if needed:
    copy (select * from public.media_transcripts) to stdout csv header;
*/
begin;
drop table if exists public.media_transcripts;
delete from public.jobs where kind = 'transcription';
alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs add constraint jobs_kind_check check (kind in ('media_analysis', 'render'));
alter table public.organisations drop column if exists ai_transcription_consent;
alter table public.storyboards drop column if exists soundtrack, drop column if exists captions;
commit;

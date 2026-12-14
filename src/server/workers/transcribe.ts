import { join } from "node:path";
import type { Platform } from "../context";
import type { Sql } from "../db/types";
import { assertStillOwned, completeJob, reportProgress, type JobRow } from "../services/jobs";
import { currentPeriod } from "../services/usage";
import { ownedKey } from "../storage/types";
import { probe, run } from "./ffmpeg";

/*
  Transcription worker (captions). For each clip: extract its sound as small mono MP3
  (16 kHz, 48 kbit/s; at most 15 minutes), send it to the AI provider's speech-to-text,
  and store the words with their timings. The video itself never leaves our storage.
  Clips without sound get an empty transcript, so they aren't sent again.
  Charged to the analysis allowance by the second of sound transcribed.
*/
const MAX_SECONDS = 15 * 60;

export async function runTranscription(p: Platform, job: JobRow, workDir: string) {
  const sys = <T>(fn: (sql: Sql) => Promise<T>) => p.db.system(fn);
  if (!p.ai?.transcribe) throw Object.assign(new Error("Speech-to-text isn't configured on this server."), { retryable: false });
  const [org] = await sys((sql) => sql.query<{ consent: boolean }>("select ai_transcription_consent as consent from public.organisations where id = $1", [job.org_id]));
  if (!org?.consent) throw Object.assign(new Error("Transcription consent was withdrawn, so nothing was sent."), { retryable: false });

  const ids = ((job.input as { media_ids?: string[] }).media_ids ?? []).slice(0, 30);
  const results: { media_id: string; words: number; seconds: number }[] = [];
  for (const [n, id] of ids.entries()) {
    const [a] = await sys((sql) =>
      sql.query<{ storage_key: string; title: string; done: boolean }>(
        "select m.storage_key, m.title, exists (select 1 from public.media_transcripts t where t.media_id = m.id) as done from public.media_assets m where m.id = $1 and m.org_id = $2 and m.kind = 'video'",
        [id, job.org_id],
      ),
    );
    if (!a || a.done) continue;
    await sys((sql) => reportProgress(sql, job.id, `transcribing ${n + 1} of ${ids.length}: ${a.title}`, 5 + (90 * n) / ids.length));
    const local = join(workDir, `src-${id}`);
    await p.storage.downloadToFile(ownedKey(a.storage_key, job.org_id), local);
    const meta = await probe(p.media, local);
    let transcript = { text: "", language: null as string | null, words: [] as { start: number; end: number; text: string }[], model: "none (no sound)" };
    const seconds = meta.has_audio ? Math.min(MAX_SECONDS, meta.duration_seconds) : 0;
    if (meta.has_audio) {
      const mp3 = join(workDir, `audio-${id}.mp3`);
      await run(p.media.ffmpeg, ["-hide_banner", "-loglevel", "error", "-i", local, "-t", String(MAX_SECONDS), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", "-y", mp3], { timeoutMs: 5 * 60_000 });
      transcript = await p.ai.transcribe({ path: mp3, filename: `clip-${n + 1}.mp3` });
    }
    await sys(async (sql) => {
      await assertStillOwned(sql, job);
      await sql.query(
        "insert into public.media_transcripts (org_id, media_id, job_id, language, text, words, provider, model) values ($1, $2, $3, $4, $5, $6::text::jsonb, $7, $8)",
        [job.org_id, id, job.id, transcript.language, transcript.text, JSON.stringify(transcript.words), meta.has_audio ? p.ai!.name : "none", transcript.model],
      );
      if (seconds > 0) {
        await sql.query("insert into public.credit_transactions (org_id, wallet, kind, amount, period, job_id, note) values ($1, 'analysis', 'charge', $2, $3, $4, $5)", [
          job.org_id, -Math.max(1, Math.ceil(seconds)), currentPeriod(), job.id, `Transcription of ${a.title} (seconds)`,
        ]);
      }
    });
    results.push({ media_id: id, words: transcript.words.length, seconds: Math.round(seconds) });
  }
  await sys(async (sql) => {
    await assertStillOwned(sql, job);
    await completeJob(sql, job.id, { transcribed: results });
  });
}

# Music, beat sync and captions

Built 7 Dec 2026, after the Templify comparison (`docs/competitors/templify.md`) showed these as
the main gaps. Pricing already sells "music and audio treatment", "standard captions" and
"multilingual captions"; this is the first real version of them.

## Before it goes live

1. **Apply migration `20261207000001_music_captions`** (owner approval, as with earlier
   migrations). It is additive: two nullable columns on `storyboards`, one consent column on
   `organisations` (default off), a new job kind and a new `media_transcripts` table with RLS.
   Rollback: `supabase/rollback/20261207000001_music_captions.down.sql`.
   **Deploy the code only after the migration**: storyboard saves write the new columns.
2. The worker needs no new system packages (FFmpeg with libass is already required for text).
3. Captions use the existing `OPENAI_API_KEY`. Optional: `OPENAI_TRANSCRIBE_MODEL` (default
   `whisper-1`; it must return word timestamps).
4. Update the Privacy Policy draft: with consent, clips' sound goes to OpenAI for transcription.

## How it works

| Piece | Where |
|---|---|
| Beat tracker (spectral-flux onsets, autocorrelation tempo, dynamic-programming beats) | `src/server/audio/beats.ts` |
| Audio analysis: duration, tempo, beats, waveform. Local only, not charged | `src/server/workers/analysis.ts` (`analyseAudio`) |
| Beat sync (pure) and caption cues, timing, SRT (pure, shared with the browser) | `src/lib/audio/` |
| Music, beat sync and captions services | `src/server/services/audio.ts` |
| Speech-to-text (OpenAI `/audio/transcriptions`, word timestamps) | `src/server/ai/openai.ts` (`transcribe`) |
| Transcription worker | `src/server/workers/transcribe.ts` |
| Mixing and caption burn-in (final render pass) | `src/server/workers/finish.ts` |
| Studio UI (Audio tab, Captions tab, timeline lanes, preview) | `src/components/app/studio/studio-audio.tsx` |
| MCP tools | `beat_sync_storyboard`, `get_captions_status`, `request_captions`, `add_captions`, `get_transcript`; `submit_storyboard` takes `soundtrack` and `captions` |

**Storage model.** Music and caption settings belong to a storyboard version (versions stay
immutable). An edit that doesn't mention them keeps the previous version's; restoring a version
brings back its music and captions. Caption text is stored per clip, in the clip's own time, so
trimming, re-ordering, beat sync and AI revisions never put it out of step, and edited lines stay
edited.

**Music rights.** There is no licensed library, so a person confirms they have the rights to
each track. The confirmation (who, when) is saved with the version. MCP clients must ask the user
before sending `rights_confirmed: true`.

**Consent.** Transcription sends a clip's sound (not its picture) to the AI provider, so it has its
own workspace switch, off by default, separate from AI media analysis. Admins turn it on in the
Studio Captions tab. The worker checks it again before sending anything.

**Charging.** Transcription uses the plan's analysis allowance by the second, like footage
analysis. Music analysis is not charged. Renders cost the same credits with or without music and
captions ("standard video includes" in `config/pricing.json`).

## Tests

- `src/server/audio/beats.test.ts`: tempo within 2 BPM and beats within 25 ms on 92–150 BPM
  click tracks; low confidence on noise.
- `src/lib/audio/audio.test.ts`: beat sync rules (bar lines, reading time, clip length) and cue
  building, timing and SRT.
- `src/server/workers/music-captions.test.ts`: real FFmpeg end to end. Analysis of a 120 BPM
  track, beat sync on bars, rights confirmation and carry-forward, music audible over a text card,
  consent enforced, one transcription per clip, captions visible in the rendered frame.

## Not done yet (next steps)

- **Licensed music library** (needs the owner's licensing partner), then genre and mood search.
- **Translated captions** ("multilingual captions" on Creator and up): transcripts record their
  language; translation would add one AI step per track. Plan gating is not enforced yet.
- **SRT download** next to each export (`toSrt` exists; needs storage and a link).
- **Word-by-word highlight** caption style (popular on Reels); needs per-word timing in cues.
- **Templates**, including ones from social trends: see `docs/templates-plan.md`.
- Studio preview approximates caption styling; the render is the reference.

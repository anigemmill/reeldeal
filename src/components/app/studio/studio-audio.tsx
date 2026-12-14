"use client";

import { Captions as CaptionsIcon, Loader2, Music2, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { renderStatus } from "@/app/(app)/_actions/render";
import { allowTranscription, captionCues, captionsState, musicLibrary, transcribeClips } from "@/app/(app)/_actions/studio";
import { AiBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Switch } from "@/components/ui/choice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import type { BeatGrid } from "@/lib/audio/beat-sync";
import type { CaptionPosition, Captions, CaptionStyle, Cue } from "@/lib/audio/captions";
import { duration } from "@/lib/format";
import { cn } from "@/lib/utils";

/*
  Studio: music bed, beat sync and captions (docs/audio-captions.md).
  Everything here edits the draft; saving makes a new storyboard version as usual.
  Music comes from the workspace's own library, with a rights confirmation, because there
  is no licensed stock library yet. Captions come from speech-to-text of the clips (AI,
  with the workspace's consent) and can be edited line by line.
*/

export type ClipAudio = "keep" | "duck" | "mute";
export type DraftSoundtrack = { asset_id: string; title: string; start_seconds: number; volume: number; clip_audio: ClipAudio; rights_confirmed: boolean; bpm?: number | null };
export type MusicInfo = { asset_id: string; title: string; duration_seconds: number; rhythm: { bpm: number; beats: number[]; confidence: number } | null; waveform: number[]; preview_url: string | null };
type Track = { id: string; title: string; duration_seconds: number | null };

const selectCls = "h-11 w-full rounded-md border border-field-line bg-surface px-3";
const hasBeat = (info: MusicInfo | null | undefined) => Boolean(info?.rhythm && info.rhythm.confidence >= 0.25 && info.rhythm.beats.length);

/* ---- Music panel (left, Audio tab) ------------------------------------- */

export function MusicPanel(props: {
  soundtrack: DraftSoundtrack | null;
  onChange: (s: DraftSoundtrack | null) => void;
  /** undefined while loading; null when the details couldn't be loaded. */
  info: MusicInfo | null | undefined;
  canEdit: boolean;
  syncing: boolean;
  onBeatSync: (grid: BeatGrid | "auto") => void;
}) {
  const { soundtrack: s, info, canEdit } = props;
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [grid, setGrid] = useState<BeatGrid | "auto">("auto");
  useEffect(() => {
    let live = true;
    musicLibrary().then((r) => live && setTracks(r.ok ? r.data : []));
    return () => {
      live = false;
    };
  }, []);
  const patch = (p: Partial<DraftSoundtrack>) => s && props.onChange({ ...s, ...p });

  return (
    <div className="flex flex-col gap-3 text-xs">
      {s ? (
        <div className="flex flex-col gap-3 rounded-[10px] bg-bg p-2.5">
          <div className="flex items-start gap-2">
            <Music2 className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{s.title}</p>
              <p className="text-ink-muted">{info === undefined ? "Loading…" : info === null ? "Couldn't load this track's details" : hasBeat(info) ? `${Math.round(info.rhythm!.bpm)} BPM · ${duration(info.duration_seconds)}` : `No steady beat · ${duration(info.duration_seconds)}`}</p>
            </div>
            <button type="button" disabled={!canEdit} onClick={() => props.onChange(null)} className="rounded-md p-1 text-ink-muted hover:bg-surface-muted disabled:opacity-50" aria-label="Remove the music">
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <Checkbox
            label="I have the rights to use this music in my videos"
            hint="For example a licence that covers business and social media use. We record who confirmed it."
            checked={s.rights_confirmed}
            disabled={!canEdit}
            onCheckedChange={(v) => patch({ rights_confirmed: v === true })}
          />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Start at (s)">
              <Input type="number" min={0} step={0.5} value={s.start_seconds} disabled={!canEdit} onChange={(e) => patch({ start_seconds: Math.max(0, Number(e.target.value) || 0) })} />
            </Field>
            <Field label={`Volume ${Math.round(s.volume * 100)}%`}>
              <input type="range" min={0} max={100} step={5} value={Math.round(s.volume * 100)} disabled={!canEdit} onChange={(e) => patch({ volume: Number(e.target.value) / 100 })} className="h-11 w-full accent-primary" />
            </Field>
          </div>
          <Field label="Clip sound">
            <select aria-label="Clip sound" value={s.clip_audio} disabled={!canEdit} onChange={(e) => patch({ clip_audio: e.target.value as ClipAudio })} className={selectCls}>
              <option value="duck">Dip under clip sound</option>
              <option value="keep">Keep both</option>
              <option value="mute">Music only</option>
            </select>
          </Field>
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <p className="font-semibold">Cut to the beat</p>
            <Field label="Cut on" hint="Auto picks from your scene lengths.">
              <select aria-label="Cut on" value={String(grid)} disabled={!canEdit || !hasBeat(info)} onChange={(e) => setGrid(e.target.value === "auto" ? "auto" : (Number(e.target.value) as BeatGrid))} className={selectCls}>
                <option value="auto">Auto</option>
                <option value="1">Every beat</option>
                <option value="2">Every 2 beats</option>
                <option value="4">Every bar (4 beats)</option>
              </select>
            </Field>
            <Button variant="action" size="sm" loading={props.syncing} disabled={!canEdit || !hasBeat(info)} onClick={() => props.onBeatSync(grid)}>
              <Sparkles aria-hidden /> Sync cuts to the beat
            </Button>
            <p className="text-[11px] text-ink-muted">
              {info && !hasBeat(info) ? "We couldn't find a steady beat in this track, so beat sync is off for it." : "Moves each cut onto the nearest beat. Text stays on screen long enough to read, and clips never run out of footage."}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-ink-muted">No music yet. Renders keep each clip&apos;s own sound; text cards are silent.</p>
      )}

      <div className="flex flex-col gap-1.5">
        <p className="font-semibold">Your music</p>
        {tracks === null ? (
          <p className="text-ink-muted">Loading…</p>
        ) : tracks.length ? (
          <ul className="flex flex-col gap-1">
            {tracks.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  disabled={!canEdit || t.id === s?.asset_id}
                  onClick={() => props.onChange({ asset_id: t.id, title: t.title, start_seconds: 0, volume: 0.8, clip_audio: "duck", rights_confirmed: false })}
                  className={cn("flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-left hover:bg-surface-muted disabled:cursor-not-allowed", t.id === s?.asset_id && "bg-surface-muted")}
                >
                  <Music2 className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span className="font-mono text-[10px] text-ink-muted">{t.duration_seconds ? duration(t.duration_seconds) : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-muted">No music in your library.</p>
        )}
        <p className="text-[11px] text-ink-muted">
          Upload MP3, WAV, AAC or M4A tracks in the{" "}
          <Link href="/library" className="underline">
            library
          </Link>
          . A licensed music library isn&apos;t available yet.
        </p>
      </div>
    </div>
  );
}

/* ---- Captions panel (right, Captions tab) ------------------------------- */

type Status = { consent: boolean; available: boolean; clips: { id: string; title: string; transcribed: boolean }[]; job: { job_id: string; status: string } | null };

export function CaptionsPanel(props: {
  projectId: string;
  storyboardId: string | null;
  /** Unsaved changes or an older version open: transcription works on the saved latest version. */
  blocked: string | null;
  canEdit: boolean;
  canManage: boolean;
  captions: Captions | null;
  onChange: (c: Captions | null) => void;
  assetIds: string[];
  scene: { index: number; asset_id: string | null; asset_title?: string; source_in_seconds: number | null; duration_seconds: number } | null;
}) {
  const { captions: c, canEdit } = props;
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!props.storyboardId) return;
    captionsState(props.projectId, props.storyboardId).then((r) => alive.current && r.ok && setStatus(r.data as Status));
  }, [props.projectId, props.storyboardId]);

  const pullCues = async () => {
    const r = await captionCues(props.assetIds);
    if (!r.ok) return toast({ title: "Couldn't load the captions", description: r.error.message, tone: "danger" });
    const tracks = { ...r.data, ...(c?.tracks ?? {}) }; // lines already edited win
    const lines = props.assetIds.reduce((a, id) => a + (tracks[id]?.length ?? 0), 0);
    props.onChange({ enabled: true, style: c?.style ?? "bold", position: c?.position ?? "bottom", tracks });
    toast({ title: lines ? `Captions added: ${lines} lines` : "No speech found in these clips", description: lines ? "They're in your draft. Check them, then save." : "Clips without speech get no captions.", tone: lines ? "success" : "neutral" });
  };

  const generate = async () => {
    if (!props.storyboardId) return;
    setBusy("Starting…");
    const r = await transcribeClips(props.projectId, props.storyboardId);
    if (!r.ok) {
      setBusy(null);
      return toast({ title: "Captions not started", description: r.error.message, tone: "danger" });
    }
    let job = r.data.job as { job_id: string; status: string; stage?: string | null; progress_percent?: number; error?: { message: string } | null } | null;
    while (job && (job.status === "queued" || job.status === "running") && alive.current) {
      setBusy(job.status === "queued" ? "Waiting for a worker…" : `${job.stage ?? "Transcribing"} · ${Math.round(job.progress_percent ?? 0)}%`);
      await new Promise((res) => setTimeout(res, 2000));
      const s = await renderStatus(job.job_id);
      if (!s.ok) break;
      job = s.data as typeof job;
    }
    if (!alive.current) return;
    if (job && job.status !== "succeeded") {
      setBusy(null);
      return toast({ title: "Transcription failed", description: job.error?.message ?? "Please try again.", tone: "danger" });
    }
    setBusy("Building captions…");
    await pullCues();
    setBusy(null);
    if (props.storyboardId) captionsState(props.projectId, props.storyboardId).then((s) => alive.current && s.ok && setStatus(s.data as Status));
  };

  const patch = (p: Partial<Captions>) => c && props.onChange({ ...c, ...p });
  const editCue = (assetId: string, i: number, text: string) => c && props.onChange({ ...c, tracks: { ...c.tracks, [assetId]: c.tracks[assetId]!.map((x, k) => (k === i ? { ...x, text } : x)) } });

  const sc = props.scene;
  const sceneCues: { cue: Cue; i: number }[] =
    sc?.asset_id && c?.tracks[sc.asset_id]
      ? c.tracks[sc.asset_id]!.map((cue, i) => ({ cue, i })).filter(({ cue }) => cue.end > (sc.source_in_seconds ?? 0) && cue.start < (sc.source_in_seconds ?? 0) + sc.duration_seconds)
      : [];

  return (
    <div className="flex flex-col gap-3.5 text-xs">
      <p className="rounded-xl bg-bg p-3 leading-normal">
        <AiBadge size="sm" className="mr-1.5">
          Captions
        </AiBadge>
        Made from what&apos;s said in your clips. Edit any line; a line belongs to its clip, so it stays right when you trim or reorder scenes.
      </p>

      {status && !status.available ? <p className="text-ink-muted">Speech-to-text isn&apos;t configured on this server, so captions can&apos;t be made here.</p> : null}

      {status && status.available && !status.consent ? (
        props.canManage ? (
          <Switch
            label="Allow transcription for this workspace"
            hint="Sends each clip's sound (not its picture) to our AI provider to turn speech into text. Uses your plan's analysis minutes."
            checked={false}
            onCheckedChange={async (v) => {
              const r = await allowTranscription(v);
              if (!r.ok) return toast({ title: "Couldn't change the setting", description: r.error.message, tone: "danger" });
              setStatus((s) => s && { ...s, consent: r.data.ai_transcription_consent });
            }}
          />
        ) : (
          <p className="text-ink-muted">Captions send your clips&apos; sound to our AI provider. A workspace admin needs to allow this first.</p>
        )
      ) : null}

      {props.blocked ? <p className="text-[11px] text-ink-muted">{props.blocked}</p> : null}
      <Button variant="action" size="sm" loading={Boolean(busy)} disabled={!canEdit || !status?.consent || !status.available || Boolean(props.blocked) || !props.assetIds.length} onClick={generate}>
        <CaptionsIcon aria-hidden /> {c ? "Update captions from speech" : "Generate captions"}
      </Button>
      {busy ? (
        <p className="flex items-center gap-2 text-ink-muted" role="status">
          <Loader2 className="size-3.5 animate-spin text-ai motion-reduce:animate-none" aria-hidden /> {busy}
        </p>
      ) : null}
      {status?.clips.length ? (
        <p className="text-[11px] text-ink-muted">
          {status.clips.filter((x) => x.transcribed).length} of {status.clips.length} clips transcribed.
        </p>
      ) : null}

      {c ? (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <Switch label="Show captions" checked={c.enabled} disabled={!canEdit} onCheckedChange={(v) => patch({ enabled: v })} />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Style">
              <select aria-label="Caption style" value={c.style} disabled={!canEdit} onChange={(e) => patch({ style: e.target.value as CaptionStyle })} className={selectCls}>
                <option value="bold">Bold</option>
                <option value="boxed">Brand box</option>
                <option value="minimal">Minimal</option>
              </select>
            </Field>
            <Field label="Position">
              <select aria-label="Caption position" value={c.position} disabled={!canEdit} onChange={(e) => patch({ position: e.target.value as CaptionPosition })} className={selectCls}>
                <option value="bottom">Lower</option>
                <option value="middle">Middle</option>
              </select>
            </Field>
          </div>
          {c.position === "bottom" ? <p className="text-[11px] text-ink-muted">Lower captions sit above the area Reels and TikTok cover. On-screen text over footage moves to the top so they don&apos;t overlap.</p> : null}
          <div className="flex flex-col gap-1.5">
            <p className="font-semibold">{sc ? `Scene ${sc.index + 1} lines` : "Lines"}</p>
            {!sc ? (
              <p className="text-ink-muted">Select a scene on the timeline to edit its lines.</p>
            ) : !sc.asset_id ? (
              <p className="text-ink-muted">Text cards have no captions.</p>
            ) : sceneCues.length ? (
              sceneCues.map(({ cue, i }) => (
                <label key={i} className="flex flex-col gap-1">
                  <span className="font-mono text-[10px] text-ink-muted">
                    {sc.asset_title ?? "Clip"} · {cue.start.toFixed(1)}–{cue.end.toFixed(1)}s
                  </span>
                  <Input value={cue.text} maxLength={120} disabled={!canEdit} onChange={(e) => editCue(sc.asset_id!, i, e.target.value)} />
                </label>
              ))
            ) : (
              <p className="text-ink-muted">No speech in this part of the clip.</p>
            )}
          </div>
          <Button variant="ghost" size="sm" disabled={!canEdit} onClick={() => props.onChange(null)}>
            Remove captions
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/* ---- Preview pieces ----------------------------------------------------- */

/** The caption showing in the scene preview (an approximation of the burnt-in style). */
export function CaptionOverlay({ cue, style, position }: { cue: Cue | null; style: CaptionStyle; position: CaptionPosition }) {
  if (!cue) return null;
  return (
    <p
      className={cn(
        "absolute inset-x-[8%] text-center font-sans text-[clamp(13px,1.6vw,20px)] leading-tight text-on-media",
        position === "middle" ? "top-1/2 -translate-y-1/2" : "bottom-[20%]",
        style === "bold" && "font-bold [text-shadow:0_0_3px_rgb(0_0_0),0_0_3px_rgb(0_0_0),0_0_3px_rgb(0_0_0)]",
        style === "minimal" && "[text-shadow:0_1px_4px_rgb(0_0_0/0.8)]",
      )}
    >
      <span className={cn(style === "boxed" && "rounded-[4px] bg-primary px-2 py-0.5 font-bold text-primary-foreground")}>{cue.text}</span>
    </p>
  );
}

/** Plays the music bed in step with the scene preview clock. */
export function MusicPlayer({ src, start, volume, time, playing, trackSeconds }: { src: string | null; start: number; volume: number; time: number; playing: boolean; trackSeconds: number }) {
  const ref = useRef<HTMLAudioElement>(null);
  const target = trackSeconds > 0 ? (start + time) % trackSeconds : start + time;
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    a.volume = Math.max(0, Math.min(1, volume));
    if (Math.abs(a.currentTime - target) > 0.3) a.currentTime = target;
    if (playing) void a.play().catch(() => {});
    else a.pause();
  }, [target, playing, volume, src]);
  return src ? <audio ref={ref} src={src} preload="auto" aria-hidden /> : null;
}

/* ---- Timeline lanes ----------------------------------------------------- */

export function MusicLane({ info, start, total, title }: { info: MusicInfo | null; start: number; total: number; title: string }) {
  if (!total) return <div className="h-7" />;
  const D = info?.duration_seconds ?? 0;
  const bars = 120;
  const peaks = Array.from({ length: bars }, (_, k) => {
    if (!info?.waveform.length || !D) return 0.15;
    const t = (start + ((k + 0.5) / bars) * total) % D;
    return info.waveform[Math.min(info.waveform.length - 1, Math.floor((t / D) * info.waveform.length))] ?? 0;
  });
  const beats = hasBeat(info) ? info!.rhythm!.beats.filter((b) => b > start && b < start + total).map((b) => (b - start) / total) : [];
  return (
    <div className="relative flex h-7 items-center gap-px overflow-hidden rounded-[6px] bg-bg px-1" role="img" aria-label={`Music: ${title}${info?.rhythm ? `, ${Math.round(info.rhythm.bpm)} BPM` : ""}`}>
      {peaks.map((p, k) => (
        <span key={k} className="flex-1 rounded-[1px] bg-primary/60" style={{ height: `${Math.max(8, p * 100)}%` }} />
      ))}
      {beats.map((f, k) => (
        <span key={`b${k}`} aria-hidden className="absolute top-0 bottom-0 w-px bg-ai/50" style={{ left: `${f * 100}%` }} />
      ))}
    </div>
  );
}

export function CaptionLane({ cues, total }: { cues: Cue[]; total: number }) {
  return (
    <div className="relative h-6 overflow-hidden rounded-[5px]" aria-label={`Captions: ${cues.length} lines`} role="img">
      {total
        ? cues.map((c, i) => (
            <span key={i} className="absolute top-0 bottom-0 truncate rounded-[4px] bg-ai/20 px-1 text-[10px] leading-6 text-ink" style={{ left: `${(c.start / total) * 100}%`, width: `${((c.end - c.start) / total) * 100}%` }}>
              {c.text}
            </span>
          ))
        : null}
    </div>
  );
}

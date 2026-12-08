"use server";

import type { z } from "zod";
import { withCtx } from "@/server/app/result";
import { beatSyncScenes, BeatSyncInput, captionsStatus, captionTracks, musicDetails, requestTranscription } from "@/server/services/audio";
import { getMediaDetails, searchMedia } from "@/server/services/media";
import { setTranscriptionConsent } from "@/server/services/workspace";
import { createProject, getStoryboard, restoreStoryboard } from "@/server/services/projects";

/* Studio actions: thin wrappers over the shared project and media services. */

export async function loadVersion(projectId: string, storyboardId: string) {
  return withCtx((ctx) => getStoryboard(ctx, projectId, storyboardId));
}

/** Restoring a version saves its scenes as a NEW version, so history is never rewritten. */
export async function restoreVersion(projectId: string, storyboardId: string) {
  return withCtx((ctx) => restoreStoryboard(ctx, projectId, storyboardId));
}

/** Short-lived signed links to play the source clips of a storyboard's scenes. */
export async function scenePreviews(mediaIds: string[]) {
  return withCtx(async (ctx) => {
    const out: Record<string, string | null> = {};
    for (const id of [...new Set(mediaIds)].slice(0, 30)) {
      const d = await getMediaDetails(ctx, id, { includePreviewUrl: true }).catch(() => null);
      out[id] = (d?.preview_url as { url: string } | null)?.url ?? null;
    }
    return out;
  });
}

export async function newStudioProject(name: string, format: "9:16" | "1:1" | "16:9" | "4:5") {
  return withCtx(async (ctx) => {
    const p = await createProject(ctx, { name: name.trim() || "Untitled project", formats: [format] });
    return { project_id: p.id };
  });
}

/* ---- music, beat sync and captions ---------------------------------------- */

/** Analysed music in the workspace's library. */
export async function musicLibrary() {
  return withCtx(async (ctx) => (await searchMedia(ctx, { kind: "audio", status: "ready", sort: "newest", limit: 50 })).results as { id: string; title: string; duration_seconds: number | null }[]);
}

/** Tempo, beats and waveform of a track, plus a short-lived link to play it in the preview. */
export async function musicInfo(assetId: string) {
  return withCtx(async (ctx) => {
    const [info, details] = await Promise.all([musicDetails(ctx, assetId), getMediaDetails(ctx, assetId, { includePreviewUrl: true })]);
    return { ...info, preview_url: (details.preview_url as { url: string } | null)?.url ?? null };
  });
}

export async function beatSyncDraft(input: z.input<typeof BeatSyncInput>) {
  return withCtx((ctx) => beatSyncScenes(ctx, input));
}

export async function captionsState(projectId: string, storyboardId: string) {
  return withCtx((ctx) => captionsStatus(ctx, { project_id: projectId, storyboard_id: storyboardId }));
}

export async function transcribeClips(projectId: string, storyboardId: string) {
  return withCtx((ctx) => requestTranscription(ctx, { project_id: projectId, storyboard_id: storyboardId }));
}

export async function captionCues(mediaIds: string[]) {
  return withCtx((ctx) => captionTracks(ctx, mediaIds));
}

export async function allowTranscription(enabled: boolean) {
  return withCtx((ctx) => setTranscriptionConsent(ctx, enabled));
}

import { z } from "zod";
import { Id, IsoDateTime } from "./primitives.ts";

// Songs people add to their own music player (P3-31): a YouTube link they paste, with a name they type or one the app
// looks up (YouTube's public oEmbed address, then the AI tidies a messy title when an AI key is set).

/** A YouTube video id: 11 letters, digits, "-" or "_". */
export const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** The video id from a YouTube link (watch, youtu.be, shorts, embed, music.youtube.com) or a bare id; null if none. */
export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (YT_ID.test(s)) return s;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = url.searchParams.get("v");
    const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
    if (!id && m) id = m[1] ?? null;
  }
  return id && YT_ID.test(id) ? id : null;
}

export const Song = z.object({ id: Id, yt: z.string(), name: z.string(), artist: z.string(), createdAt: IsoDateTime });
export type Song = z.infer<typeof Song>;

/** POST /api/songs. A name is optional: without one the app looks it up. */
export const AddSongInput = z.object({
  url: z.string().trim().refine((s) => youtubeId(s) !== null, { error: "Paste a YouTube link to the song (like https://youtu.be/…)." }),
  name: z.string().trim().max(200).optional(),
  artist: z.string().trim().max(200).optional(),
});
export type AddSongInput = z.input<typeof AddSongInput>;

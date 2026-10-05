import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { prompts } from "@hyperfocus/ai";
import { AddSongInput, Song, youtubeId } from "@hyperfocus/shared";
import type { AppDeps, AppEnv } from "../../app.ts";
import { IdParam, Ok, body, json, pathId, problem } from "../../http/crud.ts";
import { defaultHook } from "../../http/validation.ts";
import { type Db, httpError } from "../../types.ts";

// The music player's own songs (P3-31): each person adds YouTube songs by pasting a link. With a name typed, the song
// is added as it is. Without one, YouTube's public oEmbed address gives the video's title and channel (free, no key),
// and the AI tidies them into a song name and artist when an AI key is set; otherwise a simple "Artist - Song" split.

const SONG_404 = "Song not found.";

export type VideoInfo = { title: string; channel: string; embeddable: boolean };
/** Looks a video up (title, channel, can it be embedded). null when YouTube doesn't answer. */
export type VideoLookup = (id: string) => Promise<VideoInfo | null>;

export const youtubeOembed: VideoLookup = async (id) => {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(6000) });
    // 401/403: the owner turned embedding off; 404: no such (or a private) video
    if (r.status === 401 || r.status === 403) return { title: "", channel: "", embeddable: false };
    if (!r.ok) return null;
    const d = (await r.json()) as { title?: unknown; author_name?: unknown };
    return { title: String(d.title ?? ""), channel: String(d.author_name ?? ""), embeddable: true };
  } catch {
    return null;
  }
};

/** "Artist - Song (Official Video)" → { name: "Song", artist: "Artist" }, without AI. */
export function splitTitle(title: string, channel: string): { name: string; artist: string } {
  const clean = title.replace(/[([](official|lyrics?|audio|video|visuali[sz]er|hd|4k|mv|music video)[^)\]]*[)\]]/gi, "").replace(/\s+/g, " ").trim();
  const parts = clean.split(/\s[-–—|]\s/);
  if (parts.length >= 2 && parts[0] && parts[1]) return { artist: parts[0].trim(), name: parts.slice(1).join(" - ").trim() };
  return { name: clean || title, artist: channel.replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim() };
}

const toSong = (s: { id: number; yt: string; name: string; artist: string; createdAt: Date }): Song => ({ id: s.id, yt: s.yt, name: s.name, artist: s.artist, createdAt: s.createdAt.toISOString() });

async function list(prisma: Db) {
  return (await prisma.song.findMany({ orderBy: { createdAt: "asc" } })).map(toSong);
}

export function musicRouter({ prisma, ai, lookupVideo = youtubeOembed }: AppDeps & { lookupVideo?: VideoLookup }) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook });
  const tags = ["Music"];
  app.openapi(
    createRoute({ method: "get", path: "/api/songs", tags, summary: "The songs they added to their music player, oldest first", responses: { 200: json(z.array(Song), "Their songs") } }),
    async (c) => c.json(await list(prisma), 200),
  );
  app.openapi(
    createRoute({
      method: "post", path: "/api/songs", tags, summary: "Add a YouTube song: as typed, or looked up when no name is given",
      request: { body: body(AddSongInput) },
      responses: { 200: json(Song, "The song (the one already there, if they added it before)"), 400: problem("Not a YouTube link, or the video can't be played here") },
    }),
    async (c) => {
      const input = c.req.valid("json");
      const yt = youtubeId(input.url);
      if (!yt) throw httpError(400, "Paste a YouTube link to the song (like https://youtu.be/…).");
      const existing = await prisma.song.findFirst({ where: { yt } });
      if (existing) return c.json(toSong(existing), 200);
      let name = input.name ?? "";
      let artist = input.artist ?? "";
      if (!name) {
        const info = await lookupVideo(yt);
        if (info && !info.embeddable) throw httpError(400, "This video's owner doesn't allow it to play inside other websites. Try another upload of the same song.");
        if (!info?.title) throw httpError(400, "YouTube didn't find that video. Check the link, or type the song's name and add it anyway.");
        let tidy = splitTitle(info.title, info.channel);
        try {
          tidy = await ai.run(prompts.songTitle, { title: info.title, channel: info.channel });
        } catch {
          // no AI key (or it failed): the simple split is good enough
        }
        name = tidy.name;
        artist = artist || tidy.artist;
      }
      const song = await prisma.song.create({ data: { yt, name: name.slice(0, 200), artist: artist.slice(0, 200) } });
      return c.json(toSong(song), 200);
    },
  );
  app.openapi(
    createRoute({ method: "delete", path: "/api/songs/{id}", tags, summary: "Remove a song they added", request: { params: IdParam }, responses: { 200: json(Ok, "Removed"), 404: problem("No such song") } }),
    async (c) => {
      const { count } = await prisma.song.deleteMany({ where: { id: pathId(c.req.param("id"), SONG_404) } });
      if (!count) throw httpError(404, SONG_404);
      return c.json({ ok: true as const }, 200);
    },
  );
  return app;
}

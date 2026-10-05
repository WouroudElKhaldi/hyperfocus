import { Song } from "@hyperfocus/shared";
import { describe, expect, it } from "vitest";
import { del, get, ok, post } from "../support/api.js";

describe("music: their own songs (P3-31)", () => {
  it("adds a song by link with the name they typed, lists it, and removes it", async () => {
    const s = await ok(post("/api/songs", { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10", name: "My song", artist: "Me" }));
    expect(s).toMatchObject({ yt: "dQw4w9WgXcQ", name: "My song", artist: "Me" });
    expect(Song.safeParse(s).error?.issues ?? []).toEqual([]);
    expect((await ok(get("/api/songs"))).map((x) => x.id)).toContain(s.id);
    // the same video again gives back the one already there
    const again = await ok(post("/api/songs", { url: "https://youtu.be/dQw4w9WgXcQ", name: "Other name" }));
    expect(again.id).toBe(s.id);
    await ok(del(`/api/songs/${s.id}`));
    expect((await ok(get("/api/songs"))).map((x) => x.id)).not.toContain(s.id);
    expect((await del(`/api/songs/${s.id}`)).status).toBe(404);
  });

  it("refuses a link that isn't YouTube", async () => {
    const r = await post("/api/songs", { url: "https://example.com/song.mp3", name: "x" });
    expect(r.status).toBe(400);
  });
});

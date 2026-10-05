import { youtubeId } from "@hyperfocus/shared";
import { describe, expect, it } from "vitest";
import { splitTitle } from "../../src/modules/music/routes.ts";

describe("youtubeId", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["youtube.com/watch?v=dQw4w9WgXcQ&list=x", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc", "dQw4w9WgXcQ"],
    ["https://music.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://example.com/watch?v=dQw4w9WgXcQ", null],
    ["https://youtu.be/short", null],
    ["not a link", null],
  ])("%s", (input, id) => expect(youtubeId(input)).toBe(id));
});

describe("splitTitle (no AI)", () => {
  it("splits Artist - Song and drops the extras", () => {
    expect(splitTitle("Adele - Hello (Official Music Video)", "AdeleVEVO")).toEqual({ artist: "Adele", name: "Hello" });
  });
  it("uses the channel as the artist when the title has no dash", () => {
    expect(splitTitle("Hello [Lyrics]", "Adele - Topic")).toEqual({ name: "Hello", artist: "Adele" });
  });
});

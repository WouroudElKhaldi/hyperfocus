import { StudyPart } from "@hyperfocus/shared";
import { describe, expect, it } from "vitest";
import { get, ok, put } from "../support/api.js";

describe("study: parts marked finished (P3-32)", () => {
  it("marks a part finished once, lists it, and unmarks it", async () => {
    await ok(put("/api/study-parts", { course: "Math", part: "Chapter 1", done: true }));
    const twice = await ok(put("/api/study-parts", { course: "Math", part: "Chapter 1", done: true }));
    expect(twice.filter((p) => p.course === "Math" && p.part === "Chapter 1")).toHaveLength(1);
    expect(StudyPart.array().safeParse(twice).error?.issues ?? []).toEqual([]);
    expect((await ok(get("/api/study-parts"))).some((p) => p.part === "Chapter 1")).toBe(true);
    const after = await ok(put("/api/study-parts", { course: "Math", part: "Chapter 1", done: false }));
    expect(after.some((p) => p.course === "Math" && p.part === "Chapter 1")).toBe(false);
  });

  it("needs a part name", async () => {
    expect((await put("/api/study-parts", { course: "Math", part: "  ", done: true })).status).toBe(400);
  });
});

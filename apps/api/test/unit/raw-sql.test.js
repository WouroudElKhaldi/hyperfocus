import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Raw SQL goes around the tenancy guard (src/tenancy.ts), which limits every ordinary query to the person asking. So the
// files that use it are listed here, each with the reason it is safe. A new one fails this test until someone has
// checked whose rows it can read, and written that down.
const CHECKED = {
  "modules/admin/insight.ts": "the admin dashboard counts everyone's activity, and its route is for admins only",
  "modules/data/portable.ts": "moves the id counters on after an import; reads nobody's rows",
  "radar/ingest.ts": "the job title list, shared by everyone",
  "taxonomy/search.ts": "the list of occupations and fields of study, shared by everyone",
};

const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const used = fs.readdirSync(SRC, { recursive: true })
  .filter((f) => f.endsWith(".ts") && /\$(query|execute)Raw/.test(fs.readFileSync(path.join(SRC, f), "utf8")))
  .map((f) => f.replaceAll("\\", "/")).sort();

describe("raw SQL", () => {
  it("is only used where it can't show one person's data to another", () => {
    expect(used).toEqual(Object.keys(CHECKED).sort());
  });
});

import type { Pet } from "@hyperfocus/db";
import { activeMs, type Db, type UncheckedJson } from "../../types.ts";
import { dayBefore, localDay, questProgress } from "./points.ts";
import { AGES, ALL_QUESTS_BONUS, AURA_LIST, BACKDROP_LIST, CAPTURE, type CleanState, GENDERS, ITEM, ITEMS, LEGACY_STYLE, LEGEND_XP, MAX_TRAITS, type Outfit, PATTERN_LIST, PERSONALITIES, PRIORITY_POINTS, QUESTS, SLOTS, SPECIES, type UnlockState, XP, ZERO_STATE, describe, findIn, fits, levelFor, parseOutfit, perkSummary, ruleLabel, unlockedRule } from "./rules.ts";

// What the companion's page shows, and checking what a person changes about it.

export async function petState(prisma: Db) {
  const pet = await prisma.pet.findFirst();
  if (!pet) return { pet: null };

  const rows = await prisma.petXp.findMany({ orderBy: { createdAt: "desc" } });
  const xp = rows.reduce((t, r) => t + r.amount, 0);
  const lv = levelFor(xp);

  // streaks: consecutive days with any progress. Today still counts while it's in progress.
  const days = new Set(rows.map((r) => localDay(r.createdAt)));
  const today = localDay(new Date());
  let streak = 0;
  for (let d = days.has(today) ? today : dayBefore(today); days.has(d); d = dayBefore(d)) streak++;
  let bestStreak = 0, run = 0, prev: string | null = null;
  for (const d of [...days].sort()) { run = prev && dayBefore(d) === prev ? run + 1 : 1; bestStreak = Math.max(bestStreak, run); prev = d; }
  const activeToday = days.has(today);
  const activeYesterday = days.has(dayBefore(today));
  // the pet never gets sad or sick, it just rests when things are quiet
  const mood = lv.level === 0 ? "egg" : activeToday ? "happy" : activeYesterday ? "content" : "sleepy";

  const count = (source: string) => rows.filter((r) => r.source === source).length;
  const sessions = await prisma.studySession.findMany({ where: { endedAt: { gte: pet.createdAt } } });
  const studyMinutes = Math.round(sessions.reduce((t, s) => t + activeMs(s) / 60000, 0));
  const stats = { tasks: count("task"), steps: count("step"), goals: count("goal"), posts: count("post"), wins: count("win"), reviews: count("review"), books: count("book"), studyMinutes, streak, bestStreak };

  const badge = (id: string, label: string, desc: string, have: number, need: number) => ({ id, label, desc, unlocked: have >= need, progress: Math.min(1, have / need), have: Math.min(have, need), need });
  const badges = [
    badge("first", "First spark", "Earn your first point", rows.length, 1),
    badge("hatch", "Hatched", "Help your pet hatch", xp, AGES[1]?.at ?? 0),
    badge("tasks10", "Task tamer", "Finish 10 tasks", stats.tasks, 10),
    badge("tasks50", "Unstoppable", "Finish 50 tasks", stats.tasks, 50),
    badge("post1", "Out in the world", "Publish a LinkedIn post", stats.posts, 1),
    badge("post5", "Storyteller", "Publish 5 posts", stats.posts, 5),
    badge("study10", "Deep diver", "Study for 10 hours", studyMinutes, 600),
    badge("study50", "Knowledge keeper", "Study for 50 hours", studyMinutes, 3000),
    badge("streak3", "Three in a row", "3 days of progress in a row", bestStreak, 3),
    badge("streak7", "A whole week", "7 days of progress in a row", bestStreak, 7),
    badge("goal1", "Goal getter", "Reach a goal", stats.goals, 1),
    badge("book1", "Bookworm", "Finish a book", stats.books, 1),
    badge("wins10", "Proud of me", "Log 10 wins", stats.wins, 10),
    badge("review1", "Looking back", "Do a weekly review", stats.reviews, 1),
    badge("grown", "All grown up", "Reach the grown-up age", xp, AGES[9]?.at ?? 0),
    badge("legend", "Legend", `Reach ${LEGEND_XP} points`, xp, LEGEND_XP),
  ];

  const st: UnlockState = { xp, stats };
  const qp = await questProgress(prisma);
  const quests = QUESTS.map((q) => ({ ...q, have: Math.min(qp.have[q.id], q.need), done: qp.have[q.id] >= q.need }));
  const traits = pet.traits ? pet.traits.split(",").filter((t) => PERSONALITIES[t]) : [];

  return {
    pet: { ...pet, traits },
    outfit: parseOutfit(pet),
    xp, ...lv, stage: lv.level, age: lv.level, stageName: AGES[lv.level]?.name, mood, stats, badges,
    ages: AGES, legendAt: LEGEND_XP,
    items: ITEMS.map((i) => describe(i, st)),
    backdrops: BACKDROP_LIST.map((b) => describe(b, st)),
    patterns: PATTERN_LIST.map((p) => describe(p, st)),
    auras: AURA_LIST.map((a) => describe(a, st)),
    personalities: Object.entries(PERSONALITIES).map(([id, p]) => ({ id, ...p })),
    perks: perkSummary(traits),
    maxTraits: MAX_TRAITS,
    today: { xp: rows.filter((r) => localDay(r.createdAt) === today).reduce((t, r) => t + r.amount, 0), quests, allDone: quests.every((q) => q.done), allBonus: ALL_QUESTS_BONUS },
    points: { priority: PRIORITY_POINTS, other: { step: XP.step, goal: XP.goal, post: XP.post, win: XP.win, review: XP.review, skill: XP.skill, book: XP.book }, capture: CAPTURE },
    ageDays: Math.floor((Date.now() - pet.createdAt.getTime()) / 86400000),
    recent: rows.slice(0, 12).map((r) => ({ source: r.source, amount: r.amount, note: r.note, createdAt: r.createdAt })),
  };
}

// Checks the fields of a pet. `state` is the pet's current state (or ZERO_STATE when creating). Returns { data } or { error }.
type PetFields = Partial<Pick<Pet, "name" | "species" | "color" | "traits" | "bio" | "gender" | "backdrop" | "pattern" | "aura" | "outfit" | "style">>;
export type Cleaned<T> = { data: T; error?: undefined } | { error: string; data?: undefined };
// TODO(types): the request body gets a Zod schema when the pet module moves to Hono (P2-19).
export function cleanPet(b: UncheckedJson, state?: CleanState, partial?: false): Cleaned<PetFields & Pick<Pet, "name" | "species">>;
export function cleanPet(b: UncheckedJson, state: CleanState, partial: true): Cleaned<PetFields>;
export function cleanPet(b: UncheckedJson, state: CleanState = ZERO_STATE, partial = false): Cleaned<PetFields> {
  const d: PetFields = {};
  const has = (k: string) => b[k] !== undefined;
  if (!partial || has("name")) {
    const name = String(b.name || "").trim();
    if (!name) return { error: "Give your pet a name." };
    d.name = name.slice(0, 24);
  }
  if (!partial || has("species")) {
    if (!SPECIES.includes(b.species)) return { error: "Pick what kind of pet it is." };
    d.species = b.species;
  }
  if (!partial || has("color")) {
    if (!/^#[0-9a-fA-F]{6}$/.test(b.color || "")) return { error: "Pick a color." };
    d.color = b.color.toLowerCase();
  }
  if (has("traits")) {
    const t = (Array.isArray(b.traits) ? b.traits : []).filter((x) => PERSONALITIES[x]);
    d.traits = [...new Set(t)].slice(0, MAX_TRAITS).join(",");
  }
  if (has("bio")) d.bio = String(b.bio || "").slice(0, 200);
  const curGender = (state.pet && state.pet.gender) || "neutral";
  if (has("gender")) {
    if (!GENDERS.includes(b.gender)) return { error: "Pick boy, girl or either." };
    d.gender = b.gender;
  }
  const gender = d.gender || curGender;

  // backdrop, pattern and aura: must exist and be unlocked (what she already uses stays allowed)
  const cur = state.pet || {};
  for (const [field, list, label] of [["backdrop", BACKDROP_LIST, "backdrop"], ["pattern", PATTERN_LIST, "pattern"], ["aura", AURA_LIST, "aura"]] as const) {
    if (!has(field)) continue;
    const e = findIn(list, b[field]);
    if (!e) return { error: `Unknown ${label}.` };
    if (cur[field] !== e.id && !unlockedRule(e.rule, state)) return { error: `The ${e.name.toLowerCase()} ${label} isn't unlocked yet. ${ruleLabel(e.rule)} to get it.` };
    d[field] = e.id;
  }

  // the outfit (the older single "style" is still understood and becomes an outfit item)
  let outfitIn: UncheckedJson | null = null;
  if (has("outfit") && b.outfit && typeof b.outfit === "object") outfitIn = b.outfit;
  else if (has("style") && b.style !== "none") { const legacy = LEGACY_STYLE[b.style]; outfitIn = legacy ? { [legacy[0]]: legacy[1] } : null; }
  else if (has("style")) outfitIn = {};
  if (outfitIn) {
    const worn = state.outfit || {};
    const out: Outfit = {};
    for (const slot of SLOTS) {
      const id = outfitIn[slot];
      if (!id) continue;
      const item = ITEM[id];
      if (!item || item.slot !== slot) return { error: "Unknown clothing item." };
      if (!fits(item, gender)) return { error: `${item.name} is for a ${item.for} pet.` };
      if (worn[slot] !== id && !unlockedRule(item.rule, state)) return { error: `${item.name} isn't unlocked yet. ${ruleLabel(item.rule)} to get it.` };
      out[slot] = id;
    }
    d.outfit = JSON.stringify(out);
    d.style = "none";
  } else if (d.gender && d.gender !== curGender) {
    // changing gender takes off anything that no longer fits
    const kept: Outfit = {};
    for (const slot of SLOTS) { const id = state.outfit?.[slot]; const item = id ? ITEM[id] : undefined; if (id && item && fits(item, d.gender)) kept[slot] = id; }
    d.outfit = JSON.stringify(kept);
  }
  return { data: d };
}

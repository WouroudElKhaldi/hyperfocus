import type { Pet } from "@hyperfocus/db";
import { OWNER_ID } from "../../owner.ts";
import { currentUserId } from "../../tenancy.ts";
import { activeMs, type Db, errorInfo } from "../../types.ts";
import { ALL_QUESTS_BONUS, CAPTURE, QUESTS, type QuestId, TASK_DAILY_FULL, XP, bonusPct, studyXp, taskXp } from "./rules.ts";

// Giving points: every achievement counts once, because its key is unique per person.

// whose pet points these are: the person asking (P5-03); a pet point key is unique per person
export const me = () => currentUserId() ?? OWNER_ID;

// ---------- time helpers ----------
export const pad = (n: number) => String(n).padStart(2, "0");
export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayBefore = (s: string) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() - 1); return localDay(d); };
export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

// ---------- earning XP ----------
// Never throws: a problem here must not break the thing she was actually doing.
export async function createRow(prisma: Db, pet: Pet, key: string, source: string, amount: number, note: string, bonusSource = source) {
  const final = Math.round(amount * (1 + bonusPct(pet.traits, bonusSource) / 100));
  return prisma.petXp.create({ data: { key, source, amount: final, note: String(note).slice(0, 140) } });
}

export async function award(prisma: Db, key: string, source: string, amount: number, note = "") {
  try {
    const pet = await prisma.pet.findFirst();
    if (!pet || amount <= 0) return null;
    if (await prisma.petXp.findUnique({ where: { userId_key: { userId: me(), key } } })) return null;
    if (source === "task" && (await prisma.petXp.count({ where: { source: "task", createdAt: { gte: startOfToday() } } })) >= TASK_DAILY_FULL) amount = 1;
    const row = await createRow(prisma, pet, key, source, amount, note);
    await checkQuests(prisma);
    return row;
  } catch (e) { console.error("XP award failed:", errorInfo(e).message); return null; }
}

// For things that can grow after the first award (a study session she continues): only ever raise the amount.
export async function awardAtLeast(prisma: Db, key: string, source: string, amount: number, note = "") {
  try {
    const pet = await prisma.pet.findFirst();
    if (!pet || amount <= 0) return null;
    const final = Math.round(amount * (1 + bonusPct(pet.traits, source) / 100));
    const existing = await prisma.petXp.findUnique({ where: { userId_key: { userId: me(), key } } });
    let row = null;
    if (!existing) row = await prisma.petXp.create({ data: { key, source, amount: final, note: String(note).slice(0, 140) } });
    else if (final > existing.amount) row = await prisma.petXp.update({ where: { userId_key: { userId: me(), key } }, data: { amount: final, note: String(note).slice(0, 140) } });
    await checkQuests(prisma);
    return row;
  } catch (e) { console.error("XP award failed:", errorInfo(e).message); return null; }
}

// Small points for adding something, at most `cap` per day per kind.
export async function awardCapture(prisma: Db, kind: string, refId: number) {
  try {
    const cfg = CAPTURE[kind];
    const pet = await prisma.pet.findFirst();
    if (!cfg || !pet) return null;
    const today = await prisma.petXp.count({ where: { source: "add", key: { startsWith: `cap:${kind}:` }, createdAt: { gte: startOfToday() } } });
    if (today >= cfg.cap) return null;
    const key = `cap:${kind}:${refId}`;
    if (await prisma.petXp.findUnique({ where: { userId_key: { userId: me(), key } } })) return null;
    return await prisma.petXp.create({ data: { key, source: "add", amount: cfg.xp, note: cfg.label } });
  } catch (e) { console.error("XP award failed:", errorInfo(e).message); return null; }
}

// Progress on today's quests, from what she really did today.
export async function questProgress(prisma: Db): Promise<{ rows: { source: string }[]; have: Record<QuestId, number> }> {
  const since = startOfToday();
  const rows = await prisma.petXp.findMany({ where: { createdAt: { gte: since } } });
  const sessions = await prisma.studySession.findMany({ where: { endedAt: { gte: since } } });
  const studyMin = Math.round(sessions.reduce((t, s) => t + activeMs(s) / 60000, 0));
  return {
    rows,
    have: {
      tasks: rows.filter((r) => r.source === "task").length,
      study: studyMin,
      heart: rows.filter((r) => ["step", "post", "win", "goal"].includes(r.source)).length,
    },
  };
}

// Gives each finished quest its bonus once per day, and the extra bonus when all three are done.
export async function checkQuests(prisma: Db): Promise<void> {
  try {
    const day = localDay(new Date());
    const { have } = await questProgress(prisma);
    let all = true;
    for (const q of QUESTS) {
      if (have[q.id] >= q.need) {
        const key = `quest:${day}:${q.id}`;
        if (!(await prisma.petXp.findUnique({ where: { userId_key: { userId: me(), key } } }))) await prisma.petXp.create({ data: { key, source: "quest", amount: q.bonus, note: `Daily quest: ${q.label}` } });
      } else all = false;
    }
    if (all) {
      const key = `quest:${day}:all`;
      if (!(await prisma.petXp.findUnique({ where: { userId_key: { userId: me(), key } } }))) await prisma.petXp.create({ data: { key, source: "quest", amount: ALL_QUESTS_BONUS, note: "All daily quests done" } });
    }
  } catch (e) { console.error("Quest check failed:", errorInfo(e).message); }
}

/**
 * Gives the points for everything already done that has none yet (P3-38): finished tasks (with their steps and the daily
 * limit), study sessions, published posts, goals reached, goal steps, finished books, wins and weekly reviews, with today's
 * rules and the pet's personality bonus. Each row is dated when the thing was done, and keyed like a live award, so it
 * never counts twice and running it again adds nothing. Runs inside the person's scope (asUser). Returns what it added.
 */
export async function recountXp(prisma: Db): Promise<{ added: number; points: number; bySource: Record<string, number> }> {
  const pet = await prisma.pet.findFirst();
  if (!pet) return { added: 0, points: 0, bySource: {} };
  const have = new Set((await prisma.petXp.findMany({ select: { key: true } })).map((r) => r.key));
  const rows: { key: string; source: string; amount: number; note: string; createdAt: Date }[] = [];
  const add = (key: string, source: string, amount: number, note: string, at: Date | null) => {
    if (!at || amount <= 0 || have.has(key)) return;
    have.add(key);
    rows.push({ key, source, amount: Math.round(amount * (1 + bonusPct(pet.traits, source) / 100)), note: note.slice(0, 140), createdAt: at });
  };
  // tasks, oldest first, so the daily limit counts them in the order they were finished
  const tasks = await prisma.task.findMany({ where: { done: true, doneAt: { not: null } }, orderBy: { doneAt: "asc" }, include: { steps: { select: { done: true } } } });
  const perDay: Record<string, number> = {};
  for (const t of tasks) {
    const day = localDay(t.doneAt as Date);
    perDay[day] = (perDay[day] ?? 0) + 1;
    add(`task:${t.id}`, "task", perDay[day] > TASK_DAILY_FULL ? 1 : taskXp(t.priority, t.steps.filter((s) => s.done).length), `Finished: ${t.title}`, t.doneAt);
  }
  for (const s of await prisma.studySession.findMany({ where: { endedAt: { not: null } } })) {
    const minutes = Math.round(activeMs(s) / 60000);
    add(`study:${s.id}`, "study", studyXp(minutes), `Studied ${minutes} min${s.course ? `: ${s.course}` : ""}`, s.endedAt);
  }
  for (const p of await prisma.post.findMany({ where: { status: "posted" } })) add(`post:${p.id}`, "post", XP.post, "Published a LinkedIn post", p.postedAt ?? p.updatedAt);
  for (const g of await prisma.goal.findMany({ where: { status: "achieved" } })) add(`goal:${g.id}`, "goal", XP.goal, `Reached a goal: ${(g.refined || g.original).slice(0, 80)}`, g.createdAt);
  // (a goal step has no date of its own: it takes its goal's)
  for (const a of await prisma.goalAction.findMany({ where: { done: true }, include: { goal: { select: { createdAt: true } } } })) add(`step:${a.id}`, "step", XP.step, `Goal step done: ${a.text}`, a.goal.createdAt);
  for (const b of await prisma.book.findMany({ where: { status: "done" } })) add(`book:${b.id}`, "book", XP.book, `Finished a book: ${b.title}`, b.createdAt);
  for (const w of await prisma.win.findMany()) add(`win:${w.id}`, "win", XP.win, w.text, w.createdAt);
  for (const r of await prisma.review.findMany()) add(`review:${r.id}`, "review", XP.review, "Did a weekly review", r.createdAt);
  if (rows.length) await prisma.petXp.createMany({ data: rows });
  const bySource: Record<string, number> = {};
  for (const r of rows) bySource[r.source] = (bySource[r.source] ?? 0) + r.amount;
  return { added: rows.length, points: rows.reduce((n, r) => n + r.amount, 0), bySource };
}

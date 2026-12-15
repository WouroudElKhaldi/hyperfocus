// pnpm pet:recount <email> → gives that person's companion the points for everything they already did that has none yet
// (P3-38: after moving computers the companion started again at 0). Safe to run again: nothing counts twice.
import { OWNER_OMIT, PrismaClient } from "@hyperfocus/db";
import { config } from "../src/config.ts";
import { AGES, levelFor } from "../src/modules/pet/rules.ts";
import { recountXp } from "../src/modules/pet/points.ts";
import { asUser, tenancy } from "../src/tenancy.ts";
import type { Db } from "../src/types.ts";

const [command, email] = process.argv.slice(2);
if (command !== "recount" || !email) {
  console.log("Use: pnpm pet:recount <email>");
  process.exit(1);
}
const raw = new PrismaClient({ datasourceUrl: config.databaseUrl });
const db = new PrismaClient({ datasourceUrl: config.databaseUrl, omit: OWNER_OMIT }).$extends(tenancy) as unknown as Db;
const user = await raw.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true, email: true } });
if (!user) {
  console.error(`No account with the email ${email}.`);
  process.exit(1);
}
const result = await asUser(user.id, async () => await recountXp(db));
const total = await asUser(user.id, async () => (await db.petXp.aggregate({ _sum: { amount: true } }))._sum.amount ?? 0);
const lv = levelFor(total);
console.log(result.added ? `Added ${result.points} points from ${result.added} things done:` : "Nothing to add: everything already has its points.");
for (const [source, points] of Object.entries(result.bySource)) console.log(`  ${source}: ${points}`);
console.log(`${user.email} now has ${total} points: age ${lv.level} (${AGES[lv.level]?.name ?? ""}).`);
await raw.$disconnect();
await db.$disconnect();

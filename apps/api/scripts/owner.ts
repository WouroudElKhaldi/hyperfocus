// pnpm owner:password → sets the owner account's sign-in password (cloud mode), typed in or piped in, never an argument
// (so it stays out of the shell history). Change it later in the app (Settings → Account) or with "forgot password".
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { PrismaClient } from "@hyperfocus/db";
import { hashPassword } from "better-auth/crypto";
import { config } from "../src/config.ts";
import { claimOwnerEmail, OWNER_ID } from "../src/owner.ts";
import type { Db } from "../src/types.ts";

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const password = (await rl.question("New password for the owner account (8+ characters): ")).trim();
rl.close();
if (password.length < 8) {
  console.error("The password needs at least 8 characters.");
  process.exit(1);
}

const db = new PrismaClient({ datasourceUrl: config.databaseUrl });
await claimOwnerEmail(db as unknown as Db, config.adminEmails);
const owner = await db.user.findUnique({ where: { id: OWNER_ID }, select: { email: true } });
if (!owner) {
  console.error("There is no owner account in this database (run the migrations first).");
  process.exit(1);
}
const hash = await hashPassword(password);
const existing = await db.account.findFirst({ where: { userId: OWNER_ID, providerId: "credential" }, select: { id: true } });
if (existing) await db.account.update({ where: { id: existing.id }, data: { password: hash } });
else await db.account.create({ data: { id: randomUUID(), accountId: OWNER_ID, providerId: "credential", userId: OWNER_ID, password: hash } });
await db.user.update({ where: { id: OWNER_ID }, data: { emailVerified: true } });
console.log(`Password set. Sign in as ${owner.email}.`);
await db.$disconnect();

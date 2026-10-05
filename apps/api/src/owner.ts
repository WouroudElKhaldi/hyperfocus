// The owner account (P5-02): in local mode the only person, and the owner of everything that existed before accounts.
// Made by the 5_owners migration.
import { timingSafeEqual } from "node:crypto";
import type { Db } from "./types.ts";

export const OWNER_ID = "owner";
/** The placeholder email the 5_owners migration gives the owner. */
export const OWNER_PLACEHOLDER = "owner@localhost";

/**
 * The owner account takes OWNER_EMAIL, so the owner signs in with their real email instead of registering again. Only
 * replaces the placeholder, and never an email someone else already signed up with. (It used to take the first
 * ADMIN_EMAILS address; that also caught admins who sign up themselves, so it is its own setting now.)
 */
export async function claimOwnerEmail(prisma: Db, ownerEmail: string): Promise<string | null> {
  const email = ownerEmail.trim().toLowerCase();
  if (!email) return null;
  const owner = await prisma.user.findUnique({ where: { id: OWNER_ID }, select: { email: true } });
  if (owner?.email !== OWNER_PLACEHOLDER) return null;
  const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (taken) return null;
  await prisma.user.update({ where: { id: OWNER_ID }, data: { email, emailVerified: true, role: "admin" } });
  return email;
}

/** P5-16: is `key` the admin dashboard's secret (ADMIN_KEY)? Compared in constant time; an unset or short key never matches. */
export function isAdminKey(secret: string, key: string | undefined): boolean {
  if (!secret || secret.length < 16 || !key) return false;
  const a = Buffer.from(secret), b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

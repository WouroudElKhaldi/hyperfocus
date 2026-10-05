// The owner account (P5-02): in local mode the only person, and the owner of everything that existed before accounts.
// Made by the 5_owners migration.
import type { Db } from "./types.ts";

export const OWNER_ID = "owner";
/** The placeholder email the 5_owners migration gives the owner. */
export const OWNER_PLACEHOLDER = "owner@localhost";

/**
 * The owner account takes the first ADMIN_EMAILS address, so the owner signs in with their real email instead of
 * registering again. Only replaces the placeholder, and never an email someone else already signed up with.
 */
export async function claimOwnerEmail(prisma: Db, adminEmails: string[]): Promise<string | null> {
  const email = adminEmails[0];
  if (!email) return null;
  const owner = await prisma.user.findUnique({ where: { id: OWNER_ID }, select: { email: true } });
  if (owner?.email !== OWNER_PLACEHOLDER) return null;
  const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (taken) return null;
  await prisma.user.update({ where: { id: OWNER_ID }, data: { email, emailVerified: true, role: "admin" } });
  return email;
}

import type { ApiConfig } from "@hyperfocus/shared/config";
import type { Db } from "../../types.ts";

// What the admin dashboard shows about the whole website (P5-16): every app-wide setting, and what each person does.

export type SiteSetting = { group: string; label: string; value: string; where: string };

const on = (b: boolean) => (b ? "on" : "off");
const set = (s: string) => (s ? "set" : "not set");

/**
 * Every setting that shapes the whole website. Secrets are never shown, only whether they are set. `where` says how to
 * change it: in the dashboard, or in .env (then restart the app).
 */
export function siteSettings(c: ApiConfig): SiteSetting[] {
  const env = (name: string) => `.env: ${name}`;
  return [
    { group: "The website", label: "Mode", value: c.mode === "cloud" ? "cloud (people sign up and sign in)" : "local (one owner, nobody signs in)", where: env("APP_MODE") },
    { group: "The website", label: "Public address", value: c.auth.publicUrl || "not set", where: env("PUBLIC_URL") },
    { group: "The website", label: "Demo mode", value: on(c.demo), where: env("DEMO_MODE") },
    { group: "The website", label: "Background jobs (reminders, posting, digests, backups)", value: on(!c.noBackgroundJobs), where: env("NO_BACKGROUND_JOBS") },
    { group: "The website", label: "Uploaded files are kept in", value: c.fileStorage.kind === "disk" ? `a folder${c.fileStorage.dir ? ` (${c.fileStorage.dir})` : ""}` : "the database", where: env("FILE_STORAGE") },
    { group: "The website", label: "Requests per minute per visitor", value: `${c.rateLimit.perMinute} (AI: ${c.rateLimit.aiPerMinute})`, where: env("RATE_LIMIT_PER_MINUTE") },
    { group: "Accounts", label: "Admins by email", value: c.adminEmails.join(", ") || "none", where: env("ADMIN_EMAILS") },
    { group: "Accounts", label: "Owner account email", value: c.ownerEmail || "not set", where: env("OWNER_EMAIL") },
    { group: "Accounts", label: "Sign in with Google", value: on(!!c.auth.google), where: env("GOOGLE_CLIENT_ID") },
    { group: "Accounts", label: "Account emails (confirm, reset)", value: c.mailDryRun ? "written to the log (not sent)" : c.gmail.user ? `sent from ${c.gmail.user}` : "not set up", where: env("GMAIL_USER") },
    { group: "Accounts", label: "Admin dashboard address", value: c.adminKey ? "set (secret)" : "not set", where: env("ADMIN_KEY") },
    { group: "AI", label: "DeepSeek key (the app's own)", value: set(c.deepseek.apiKey), where: env("DEEPSEEK_API_KEY") },
    { group: "AI", label: "Model", value: c.deepseek.model, where: env("DEEPSEEK_MODEL") },
    { group: "AI", label: "Everyone may use the app's AI key", value: on(c.shareAiKey), where: env("SHARE_AI_KEY") },
    { group: "AI", label: "AI requests per person per day (app's key)", value: String(c.aiDailyLimit), where: env("AI_DAILY_LIMIT") },
    { group: "Connections", label: "n8n webhook (the owner's LinkedIn posting)", value: set(c.n8nWebhookUrl), where: env("N8N_WEBHOOK_URL") },
    { group: "Connections", label: "Google Books key", value: set(c.googleBooksApiKey), where: env("GOOGLE_BOOKS_API_KEY") },
    { group: "Connections", label: "Phone and computer notifications", value: set(c.vapid.publicKey), where: env("VAPID_PUBLIC_KEY") },
    { group: "Connections", label: "Key that seals people's tokens", value: set(c.secretsKeys), where: env("SECRETS_KEYS") },
    { group: "Job Radar", label: "Fetching job posts", value: on(!c.radarFetchOff), where: env("RADAR_FETCH_OFF") },
    { group: "Job Radar", label: "LinkedIn jobs", value: on(c.linkedinJobs), where: env("LINKEDIN_JOBS") },
    { group: "Job Radar", label: "Job posts sent in from outside", value: set(c.ingestSecret), where: env("INGEST_SECRET") },
  ];
}

export type Activity = {
  id: string; name: string; email: string; role: string; createdAt: string; lastActive: string | null;
  tasksWeek: number; tasksAll: number; studyWeek: number; studyAll: number; posts: number; notes: number; points: number; aiWeek: number;
};

/** What each person did (P5-16): finished tasks and study minutes (this week and ever), posts, thoughts, points, AI use. */
export async function userActivity(prisma: Db): Promise<Activity[]> {
  // one query across everyone (raw SQL: the admin reads every account, outside any one person's scope)
  const rows = await prisma.$queryRawUnsafe<(Omit<Activity, "createdAt" | "lastActive"> & { createdAt: Date; lastActive: Date | null })[]>(`
    SELECT u.id, u.name, u.email, u.role, u."createdAt",
      GREATEST(
        (SELECT max(s."updatedAt") FROM "Session" s WHERE s."userId" = u.id),
        (SELECT max(x."createdAt") FROM "PetXp" x WHERE x."userId" = u.id),
        (SELECT max(st."startedAt") FROM "StudySession" st WHERE st."userId" = u.id),
        (SELECT max(t."createdAt") FROM "Task" t WHERE t."userId" = u.id),
        (SELECT max(n."updatedAt") FROM "Note" n WHERE n."userId" = u.id)
      ) AS "lastActive",
      (SELECT count(*) FROM "Task" t WHERE t."userId" = u.id AND t.done AND t."doneAt" >= now() - interval '7 days')::int AS "tasksWeek",
      (SELECT count(*) FROM "Task" t WHERE t."userId" = u.id AND t.done)::int AS "tasksAll",
      (SELECT coalesce(sum(extract(epoch FROM (st."endedAt" - st."startedAt")) * 1000 - st."breakMs"), 0) / 60000
         FROM "StudySession" st WHERE st."userId" = u.id AND st."endedAt" >= now() - interval '7 days')::int AS "studyWeek",
      (SELECT coalesce(sum(extract(epoch FROM (st."endedAt" - st."startedAt")) * 1000 - st."breakMs"), 0) / 60000
         FROM "StudySession" st WHERE st."userId" = u.id AND st."endedAt" IS NOT NULL)::int AS "studyAll",
      (SELECT count(*) FROM "Post" p WHERE p."userId" = u.id AND p.status = 'posted')::int AS "posts",
      (SELECT count(*) FROM "Note" n WHERE n."userId" = u.id)::int AS "notes",
      (SELECT coalesce(sum(x.amount), 0) FROM "PetXp" x WHERE x."userId" = u.id)::int AS "points",
      (SELECT coalesce(sum(a.requests), 0) FROM "AiUsage" a WHERE a."userId" = u.id AND a.day >= to_char(now() - interval '7 days', 'YYYY-MM-DD'))::int AS "aiWeek"
    FROM "User" u
    ORDER BY "lastActive" DESC NULLS LAST, u."createdAt" DESC`);
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), lastActive: r.lastActive ? r.lastActive.toISOString() : null }));
}

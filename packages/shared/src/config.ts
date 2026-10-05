// The API's settings, read from environment variables (the project-root .env, or the real environment) and checked
// once at start-up. A wrong value stops the app with a message that says exactly what to fix, instead of failing later
// in the middle of a request. This file only parses: loading the .env file is the app's job (apps/api/src/config.ts).
import { z } from "zod";

/** Environment values as Node gives them: every value is a string or missing. */
export type Env = Record<string, string | undefined>;

// An empty or blank value counts as "not set", so `KEY=` in a .env file is the same as leaving the line out.
const text = z
  .string()
  .optional()
  .transform((v) => v?.trim() ?? "");
const url = (what: string) =>
  text.refine((v) => v === "" || /^https?:\/\/\S+$/.test(v), { message: `${what} must be a web address starting with http:// or https://` });
// Any non-empty value switches a flag on (DEMO_MODE=1, DEMO_MODE=yes...), exactly as the app has always read it.
const flag = text.transform((v) => v !== "");
const perMinute = (what: string) => text.refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 1), { message: `${what} must be a whole number of requests per minute, like 60` });
// a comma-separated list of web origins (scheme, host and port, no path)
const origins = text.refine((v) => v.split(",").every((o) => !o.trim() || /^https?:\/\/[^/\s]+$/.test(o.trim())), {
  message: "CORS_ORIGINS must be web origins separated by commas, like https://app.example.com,http://localhost:5173",
});

/** How much the API logs. "info" logs one line per request handled by the new (Hono) routes. */
export const LOG_LEVELS = ["silent", "error", "warn", "info", "debug"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const schema = z.object({
  DATABASE_URL: text.refine((v) => v !== "", {
    message: 'DATABASE_URL is missing. For the local PostgreSQL (made by pnpm db:setup) use DATABASE_URL="postgresql://hyperfocus:hyperfocus-local@localhost:5432/hyperfocus".',
  }),
  PORT: text.refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 65535), {
    message: "PORT must be a whole number between 1 and 65535, like 4000",
  }),
  DEMO_MODE: flag,
  NOTIFY_DRY_RUN: flag,
  NO_BACKGROUND_JOBS: flag,
  APP_MODE: text.refine((v) => ["", "local", "cloud"].includes(v), { message: "APP_MODE must be local (just you, on this computer) or cloud (sign-in, several people)" }),
  BETTER_AUTH_SECRET: text,
  PUBLIC_URL: url("PUBLIC_URL"),
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  MAIL_DRY_RUN: flag,
  ADMIN_EMAILS: text,
  OWNER_EMAIL: text,
  ADMIN_KEY: text,
  SECRETS_KEYS: text,
  VAPID_PUBLIC_KEY: text,
  VAPID_PRIVATE_KEY: text,
  VAPID_SUBJECT: text,
  ALLOW_LOCAL_ADDRESSES: flag,
  LINKEDIN_API_VERSION: text,
  LINKEDIN_OAUTH_URL: url("LINKEDIN_OAUTH_URL"),
  LINKEDIN_API_URL: url("LINKEDIN_API_URL"),
  SHARE_AI_KEY: flag,
  INGEST_SECRET: text.refine((v) => v === "" || v.length >= 32, { message: "INGEST_SECRET must be at least 32 characters (make one with: pnpm secrets:new-key)" }),
  RADAR_FETCH_OFF: flag,
  LINKEDIN_JOBS: flag, // P6-19: off until LinkedIn grants partner access (ADR-012)
  AI_DAILY_LIMIT: text.refine((v) => v === "" || /^\d+$/.test(v), { message: "AI_DAILY_LIMIT must be a whole number (0 = no limit)" }),
  DEEPSEEK_API_KEY: text,
  DEEPSEEK_URL: url("DEEPSEEK_URL"),
  DEEPSEEK_MODEL: text,
  N8N_WEBHOOK_URL: url("N8N_WEBHOOK_URL"),
  GOOGLE_BOOKS_API_KEY: text,
  BOOK_SOURCES_URL: url("BOOK_SOURCES_URL"),
  GMAIL_USER: text.refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { message: "GMAIL_USER must be your full Gmail address, like you@gmail.com" }),
  GMAIL_APP_KEY: text,
  SETTINGS_FILE: text,
  BACKUP_DIR: text,
  CORS_ORIGINS: origins,
  RATE_LIMIT_PER_MINUTE: perMinute("RATE_LIMIT_PER_MINUTE"),
  AI_RATE_LIMIT_PER_MINUTE: perMinute("AI_RATE_LIMIT_PER_MINUTE"),
  FILE_STORAGE: text.refine((v) => ["", "database", "disk"].includes(v), { message: "FILE_STORAGE must be database or disk" }),
  FILE_STORAGE_DIR: text,
  LOG_LEVEL: text.refine((v) => v === "" || LOG_LEVELS.includes(v as LogLevel), { message: `LOG_LEVEL must be one of: ${LOG_LEVELS.join(", ")}` }),
}).refine((e) => e.APP_MODE !== "cloud" || e.BETTER_AUTH_SECRET.length >= 32, {
  message: "APP_MODE=cloud needs BETTER_AUTH_SECRET: a random secret of at least 32 characters (for example from: openssl rand -base64 32)",
}).refine((e) => e.APP_MODE !== "cloud" || e.SECRETS_KEYS !== "", {
  message: "Cloud mode needs SECRETS_KEYS (the key that seals people's tokens): make one with pnpm secrets:new-key",
  path: ["SECRETS_KEYS"],
}).refine((e) => !e.GOOGLE_CLIENT_ID === !e.GOOGLE_CLIENT_SECRET, {
  message: "Google sign-in needs both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (or neither)",
});

/** The API's settings, already checked. Secrets are empty strings when not set (and always empty in the demo). */
export type ApiConfig = {
  databaseUrl: string;
  port: number;
  /** Showing the app to someone else: no AI, no posting, no email, no backups, no desktop notifications. */
  demo: boolean;
  /** Log notifications instead of showing them (tests, and always in the demo). */
  notifyDryRun: boolean;
  /** This copy answers requests only; another copy runs the reminders, the post scheduler and backups (P4-08). */
  noBackgroundJobs: boolean;
  /**
   * local (default, APP_MODE): just you, on this computer: one owner account, nobody signs in (works like before accounts existed).
   * cloud: people sign up and sign in (email + password with verification and reset, and Google when its keys are set).
   */
  mode: "local" | "cloud";
  auth: { secret: string; publicUrl: string; google: { clientId: string; clientSecret: string } | null };
  /** Write the emails the app sends for accounts (verify, reset) to the log instead of sending them (tests). */
  mailDryRun: boolean;
  /** Cloud mode: the people (by email, lower case) who are always admins (P5-06). Others are made admin from the admin area. */
  adminEmails: string[];
  /** Cloud mode: the email the owner account (the one that owns everything from before accounts) signs in with. Empty = left as it is. */
  ownerEmail: string;
  /** P5-16: the admin dashboard's secret address (http://…/<key>). Empty = no admin dashboard. */
  adminKey: string;
  /** The key ring that seals each person's tokens (P5-07): "id:base64key,…", first one seals. Empty in local mode = a key file. */
  secretsKeys: string;
  /** AI requests a day per person on the app's own key (P5-10); 0 = no limit. Default: 30 in cloud mode, none in local mode. */
  aiDailyLimit: number;
  /** Cloud mode: let everyone without their own key use the app's DeepSeek key (with aiDailyLimit). Off: only the owner (ADMIN_EMAILS). */
  shareAiKey: boolean;
  /** Job Radar (P6-11): the secret batches delivered to /api/ingest/jobs are signed with; empty = that endpoint is off. */
  ingestSecret: string;
  /** Job Radar: don't fetch from the job sources (tests, or a copy that only answers requests). */
  radarFetchOff: boolean;
  linkedinJobs: boolean;
  /** Web push (P5-11): the app's VAPID keys and a contact (mailto: or https:). Empty in local mode = a key file. */
  vapid: { publicKey: string; privateKey: string; subject: string };
  /** Tests only: accept addresses on this machine for push and n8n webhooks (stand-ins). Never set it on a real server. */
  allowLocalAddresses: boolean;
  /** "Connect LinkedIn" (P5-09): the Posts API version; the URLs replace LinkedIn only in tests. (Each person brings their own LinkedIn app.) */
  linkedin: { version: string; oauthUrl: string; apiUrl: string };
  deepseek: { apiKey: string; url: string; model: string };
  n8nWebhookUrl: string;
  googleBooksApiKey: string;
  /** Tests only: one address that stands in for Open Library, Google Books and Gutenberg. Empty = the real sites. */
  bookSourcesUrl: string;
  /** `appKey` is an App Password; the spaces Google shows in it are removed. */
  gmail: { user: string; appKey: string };
  /** Overrides for tests and other setups. Empty = the default place. */
  settingsFile: string;
  backupDir: string;
  logLevel: LogLevel;
  /** Web pages (origins) allowed to call the API from another address. Empty = pages on this computer only. */
  corsOrigins: string[];
  /** Requests per minute per visitor, for all routes and for the routes that call the AI (each costs credits). */
  rateLimit: { perMinute: number; aiPerMinute: number };
  /** Where uploaded files' bytes go (P4-07): inside the database (default) or a folder. */
  fileStorage: { kind: "database" | "disk"; dir: string };
};

export type ConfigResult = { ok: true; config: ApiConfig } | { ok: false; problems: string[] };

/** Checks the environment. Never throws: a bad setup comes back as a list of problems, one line each. */
export function parseApiConfig(env: Env): ConfigResult {
  const r = schema.safeParse(env);
  if (!r.success) return { ok: false, problems: r.error.issues.map((i) => i.message) };
  const e = r.data;
  const demo = e.DEMO_MODE;
  return {
    ok: true,
    config: {
      databaseUrl: e.DATABASE_URL,
      port: e.PORT ? Number(e.PORT) : 4000,
      demo,
      notifyDryRun: demo || e.NOTIFY_DRY_RUN,
      noBackgroundJobs: e.NO_BACKGROUND_JOBS,
      mode: (e.APP_MODE || "local") as "local" | "cloud", // checked above (APP_MODE: Vite and others already use MODE)
      auth: {
        // local mode never signs anyone in, so it needs no secret of its own
        secret: e.BETTER_AUTH_SECRET || "local-mode-has-no-sign-in-so-this-secret-is-never-used",
        publicUrl: e.PUBLIC_URL || `http://localhost:${e.PORT || 4000}`,
        google: e.GOOGLE_CLIENT_ID ? { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET } : null,
      },
      mailDryRun: e.MAIL_DRY_RUN,
      secretsKeys: e.SECRETS_KEYS,
      allowLocalAddresses: e.ALLOW_LOCAL_ADDRESSES,
      linkedin: { version: e.LINKEDIN_API_VERSION || "202609", oauthUrl: e.LINKEDIN_OAUTH_URL, apiUrl: e.LINKEDIN_API_URL },
      vapid: { publicKey: e.VAPID_PUBLIC_KEY, privateKey: e.VAPID_PRIVATE_KEY, subject: e.VAPID_SUBJECT || "mailto:hyperfocus@localhost" },
      shareAiKey: e.SHARE_AI_KEY,
      ingestSecret: e.INGEST_SECRET,
      radarFetchOff: e.RADAR_FETCH_OFF,
      linkedinJobs: e.LINKEDIN_JOBS,
      aiDailyLimit: e.AI_DAILY_LIMIT === "" ? (e.APP_MODE === "cloud" ? 30 : 0) : Number(e.AI_DAILY_LIMIT),
      adminEmails: e.ADMIN_EMAILS.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
      ownerEmail: e.OWNER_EMAIL.trim().toLowerCase(),
      adminKey: e.ADMIN_KEY.trim(),
      // in the demo every secret is blanked, so nobody can spend someone else's credits or post as them
      deepseek: { apiKey: demo ? "" : e.DEEPSEEK_API_KEY, url: e.DEEPSEEK_URL || "https://api.deepseek.com/chat/completions", model: e.DEEPSEEK_MODEL || "deepseek-chat" },
      n8nWebhookUrl: demo ? "" : e.N8N_WEBHOOK_URL,
      googleBooksApiKey: demo ? "" : e.GOOGLE_BOOKS_API_KEY,
      bookSourcesUrl: e.BOOK_SOURCES_URL,
      gmail: { user: e.GMAIL_USER, appKey: demo ? "" : e.GMAIL_APP_KEY.replace(/\s+/g, "") },
      settingsFile: e.SETTINGS_FILE,
      backupDir: e.BACKUP_DIR,
      logLevel: (e.LOG_LEVEL || "info") as LogLevel, // checked above
      corsOrigins: e.CORS_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean),
      rateLimit: { perMinute: Number(e.RATE_LIMIT_PER_MINUTE || 600), aiPerMinute: Number(e.AI_RATE_LIMIT_PER_MINUTE || 30) },
      fileStorage: {
        kind: (e.FILE_STORAGE || "database") as "database" | "disk", // checked above
        dir: e.FILE_STORAGE_DIR,
      },
    },
  };
}

/** The message shown when the app refuses to start. */
export const configErrorMessage = (problems: string[], where: string) =>
  [`Hyperfocus can't start: ${problems.length === 1 ? "a setting needs" : `${problems.length} settings need`} fixing in ${where}`, ...problems.map((p) => `  - ${p}`)].join("\n");

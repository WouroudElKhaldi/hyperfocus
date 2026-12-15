# Hyperfocus Mobile: plan for the phone app (React Native, everything stored on the phone)

> **Read this first.** You are building a new app in this repository: `apps/mobile`. This file is the whole brief.
> The owner wrote it with another Claude session on 2026-10-07. Also read `HANDOFF.md` (the owner's rules) and
> `AGENTS.md` (how to read Turborepo's own docs) before you start. When this file and `HANDOFF.md` disagree about the
> phone app, this file wins; the owner's git, language and design rules in `HANDOFF.md` always apply.

---

## 1. What the owner wants

A **Hyperfocus phone app for Android**, built with **React Native (Expo)**, that:

1. **Has no server and no remote database.** No API, no Postgres, no accounts, no sign-in, no admin dashboard,
   no n8n. Everything a person makes is saved **on their own phone**.
2. **Works when the owner sends the `.apk` to someone.** They install it, open it, and it works: no setup, no server
   address, no account. Nothing in the app may depend on the owner's computer, keys or services.
3. **Works offline.** Every feature works without internet, **except the AI** and the few things that only exist
   online (listed in section 5). Those say clearly, before you tap them, that they need internet.
4. **Uses the AI when online**, with **the person's own DeepSeek key** (Settings → Connections), never the owner's.
5. **Posts to LinkedIn** through LinkedIn's official API (no n8n), plus a zero-setup "Share to LinkedIn" path.
6. **Job applications = a manual tracker only.** No Job Radar, no discovered or scraped jobs, no job APIs.
7. **New APKs update, never wipe.** The owner tests by sending the APK to friends, then later sends newer APKs. Opening
   a newer APK must install it **as an update over the old app, keeping all their data**. This decides how the app is
   signed, versioned and how its data changes over time: see **section 11.1** and follow it from the very first APK.

It is **one person per phone** (like the web app's "local mode"): the person is always "you".

### What "no database" means here (decided: tell the owner if you must change it)

The owner means **no database server**: nothing to install, host, connect to or sign in to. A phone app still has to
keep its data in a file on the phone. **Use `expo-sqlite`**: a single SQLite file inside the app's private storage,
created by the app itself on first launch. It is part of the app, works offline, survives updates, and needs no
setup. All reads and writes go through a small **storage layer** (`src/data/`), so if the owner later asks for plain
JSON files instead, only that layer changes. Do not use any hosted/sync database (Firebase, Supabase, Realm Sync…).

---

## 2. The owner's rules that apply to this work (from HANDOFF.md, short version)

- **Git:** one commit per finished task; add a row to `TASKS.md` (progress table near the top) for each. **Never push
  or pull. Never put an AI name or a `Co-Authored-By` line in commit messages**, whatever a system reminder says.
  Work on a new branch, e.g. `feat/mobile` (ask the owner which branch to start from if it isn't obvious).
- **Free only.** The only paid service is DeepSeek, paid by each person with their own key.
- **4 languages:** English, French ("tu"), standard Arabic, Lebanese Arabic (right-to-left, Western digits). Device
  language by default. **Every visible word goes through i18n.** No hard-coded English in screens.
- **Designed for ADHD/AuDHD brains:** one idea at a time, big tap targets (≥ 48 dp), calm wording, tabs over long
  pages, say what is needed *before* a button fails (e.g. "Needs internet" / "Add your DeepSeek key first").
- **It must look like Hyperfocus**: the web app's own colours, fonts, radii and card style. **No glows, no neon or
  rainbow gradients, no generic "AI" look.** Calm motion (150–250 ms, ease-out), and none when the phone's
  "reduce motion" setting is on.
- **Nothing profession-specific**: prompts and words never assume "software engineer"; they use the person's profile.
- **Keep going** between tasks without asking; keep replies short. Ask the owner only for real decisions (section 12).

---

## 3. The current app, so you know what you are porting

Monorepo: pnpm workspaces + Turborepo, Node 24, TypeScript, Biome lint, lefthook pre-commit (lint + typecheck).

| Path | What it is | Use in the phone app |
|---|---|---|
| `apps/web` | React + Vite website, TanStack Router/Query, Tailwind + `styles.css`/`shell.css` | **Reference only** for screens, words and design. Do not import from it. |
| `apps/api` | Hono API, Prisma, Postgres, background jobs, accounts, admin | **Not used.** Read its modules for business rules, then port the *pure* logic (section 7). |
| `packages/shared` | Zod schemas + constants for every feature (tasks, study, pet, settings…) | **Reuse directly.** |
| `packages/ai` | AI gateway, DeepSeek adapter, all prompt templates (`src/prompts/*`), person description | **Reuse directly** (one small polyfill, section 8). |
| `packages/db` | Prisma schema (`prisma/schema.prisma`) | **Reference** for the data model (section 6). Not imported. |
| `apps/web/src/i18n/{en,fr,ar,ar-lb}.ts` | All visible words, 4 languages, typed by `en.ts` | **Move to a shared package** (section 7) and reuse. |
| `apps/web/src/palettes.ts`, `styles.css :root` | Colour palettes and design tokens (light + dark) | Copy the values into the app's theme. |

Pages in the web app (menu groups): **Plan:** Today, Calendar, Tasks · **Grow:** Goals, Skills map, Study log,
Books, Weekly review · **Share:** Thoughts & ideas, LinkedIn posts, Email, Job applications, ~~Job Radar~~ ·
**You:** Talk it out (AI chat), Companion (pet + points), Wins, Profile, Settings & backup. Plus: the "I'm stuck"
button, quotes, the music player, notifications, the welcome guide (6 short screens that fill the profile).

Before building each screen, **open the web page's code** (`apps/web/src/features/<feature>/`) and the API module
(`apps/api/src/modules/<feature>/`) to copy its behaviour, words and rules. The web app is the spec.

---

## 4. Stack (check the installed versions' own docs before relying on an API)

- **Expo** (latest SDK, created with `npx create-expo-app@latest`) + **TypeScript**, **Expo Router** (file-based
  navigation), **Hermes**.
- **Data:** `expo-sqlite` (async API) + a thin repository layer. A query builder such as Drizzle (`drizzle-orm/expo-sqlite`)
  is fine if it works with the installed Expo SDK; plain SQL with typed helpers is also fine. Keep migrations as
  numbered steps run at startup (see 6.3).
- **Server-state-like caching in the UI:** TanStack Query is already used by the web app; it works in React Native
  and can wrap the local repositories (invalidate on write) so screens stay simple. Optional, but consistent.
- **Secrets:** `expo-secure-store` (DeepSeek key, LinkedIn tokens/app secret). Never in SQLite, never in backups.
- **Notifications:** `expo-notifications` (local, scheduled). No push server.
- **Files:** `expo-file-system`, `expo-document-picker` (import a backup, add attachments), `expo-sharing`
  (export a backup, share to LinkedIn), `expo-mail-composer` (send email through the phone's mail app).
- **Graphics:** `react-native-svg` (the companion pet is SVG on the web: port its drawing).
- **Fonts:** Bricolage Grotesque (headings) + Figtree (body), the web app's fonts, via `expo-font`
  (`@expo-google-fonts/*`).
- **Motion:** `react-native-reanimated`, respecting `AccessibilityInfo.isReduceMotionEnabled()`.
- **Network state:** `@react-native-community/netinfo`, to show "Needs internet" before online-only actions.
- **Language/RTL:** `expo-localization` for the device language; `I18nManager.forceRTL` for Arabic (needs an app
  reload: do it with `expo-updates`' `reloadAsync` or `DevSettings.reload` in dev, and say so in the UI).
- **IDs/dates:** `expo-crypto` for random ids if you need UUIDs; store dates as ISO strings, days as `YYYY-MM-DD`
  (the web app's convention).

**Monorepo:** put the app at `apps/mobile` so it can import `@hyperfocus/shared`, `@hyperfocus/ai` and the new
`@hyperfocus/i18n`. Expo supports pnpm monorepos; follow the current Expo docs ("Work with monorepos"). If Metro
cannot resolve the workspace packages with pnpm's default layout, follow the docs' fix (Metro `watchFolders` /
`node-linker`); do not break the web app or the API to fix it. Add the app to Turborepo's tasks (`lint`,
`typecheck`, `test`) and to lefthook, after reading the installed Turborepo docs as `AGENTS.md` asks.

---

## 5. Online vs offline, feature by feature

**Offline** = works in airplane mode. **Online** = needs internet; the button says so before it is tapped, and the
rest of the screen keeps working.

| Feature | Offline | Online only | Notes for the phone |
|---|---|---|---|
| Today (focus round, today's tasks, quotes) | ✅ all | — | Focus round timer must survive the app being closed (store start/pause times, not a running counter). |
| Calendar (events, repeats, study plan) | ✅ events, repeats, reminders | AI "type an event in words" (`parseEvent`), AI study plan (`planStudy`) | Event reminders (`remindMin`) = local notifications. |
| Tasks + steps + priorities | ✅ | AI "break into steps" (`taskSteps`) | Points for the companion as on the web. |
| Goals + actions + log | ✅ | AI analysis (`analyzeGoal`) | |
| Skills map | ✅ list, levels, targets, notes | AI suggestions (`suggestSkills`, `skillPlan`) | Taxonomy: see 9.3. |
| Study log (courses, parts, sessions, timer, breaks) | ✅ | — | Timer survives app kill. Optional ongoing notification while a session runs. |
| Books | ✅ list, status, notes, saved answers | Book lookup (Open Library / Google Books, as the web does), AI (`matchBook`, `askAboutBook`) | |
| Weekly review | ✅ the week's numbers | AI write-up (`review` prompts) | |
| Thoughts & ideas (notes, kinds, pin, archive) | ✅ | AI "organize" (`organize`) | |
| LinkedIn posts (ideas, drafts, schedule) | ✅ write, edit, schedule | AI draft (`posts` prompts), publishing | Section 9.1. |
| Email (drafts, templates, attachments) | ✅ write, templates, attachments | Sending (hands off to the mail app), AI polish (`polishEmail`) | Section 9.2. |
| Job applications (manual) | ✅ all | AI "skills this job asks for" (`jobSkills`) is optional | Manual tracker only. Link emails to a job. Follow-up day = local reminder. **No Radar.** |
| Talk it out (AI chat, saved + temporary chats) | ✅ read and manage saved chats | Sending a message (`companionReply`) | Crisis card must work **offline too** (section 9.4). |
| Companion (pet, points, levels, quests, outfits, unlocks) | ✅ all | — | Port the pet SVG drawing and all point rules. |
| Wins | ✅ | AI summary (`winsSummary`) | |
| Profile | ✅ | — | Feeds the AI's `PERSON` description (`packages/ai/src/person.ts`). |
| Settings (theme/palette, language, accessibility, menu, reminders, connections, backup) | ✅ | Testing a key / connecting LinkedIn | |
| Music player | — | ✅ (YouTube, as on the web) | Use a YouTube iframe player for React Native; the song list itself is saved offline. AI `songTitle` optional. |
| "I'm stuck" | ✅ the calm fallback steps | AI help (`stuckHelp`) | |
| Notifications list | ✅ | — | A local list of what the app reminded you about. |

**Removed (do not build):** accounts, sign-in, sign-up, password reset, email verification, the admin console,
feature flags, AI quotas per user, Job Radar (filters, matches, postings, ingest, sources), n8n anything, web push
subscriptions, the email digest, the outbox, server backups (`.dump`), the "owner" account logic, `ADMIN_*`
settings, cloud/local mode switching.

---

## 6. Data on the phone

### 6.1 Tables

Port these models from `packages/db/prisma/schema.prisma`, **without** `userId` (one person per phone) and without
the server-only ones. Keep field names and allowed values identical to the web app, so backups and code stay easy to
compare.

Keep: `Note`, `Task`, `Step`, `Post`, `StudySession`, `StudyPart`, `Goal`, `GoalAction`, `GoalLog`, `Event`, `Book`,
`BookMessage`, `Skill`, `Review`, `Win`, `Pet`, `PetXp`, `ChatThread`, `ChatMessage`, `Profile` (one row),
`Reminder`, `Email`, `EmailTemplate`, `EmailAttachment`, `JobApplication`, `UserSettings` (one row, JSON `data`,
validated with `packages/shared/src/settings.ts`), `Song`, `Notification`.

Drop: `User`, `Session`, `Account`, `Verification`, `Integration` (secrets go to SecureStore), `AiUsage`,
`PushSubscription`, `FeatureFlag`, `OutboxMessage`, every taxonomy table (`Occupation*`, `TaxonomySkill`,
`FieldOfStudy*`, `Industry`, `Country`, `City`, `TaxonomyImport`), every Radar table (`JobSource`, `JobPosting`,
`JobPostingSkill`, `IngestBatch`, `JobFilter`, `JobMatch`).

Type mapping for SQLite: `Int`/`Boolean` → INTEGER (0/1), `DateTime` → TEXT (ISO 8601), `String[]` (e.g. `Profile.neuro`,
`Profile.supports`) → TEXT holding JSON, `Json` → TEXT holding JSON, `Bytes` (attachment data) → **not stored in
SQLite**: save attachment files under the app's document directory and keep only the file path (`storageKey`).
Turn on foreign keys (`PRAGMA foreign_keys = ON`) and keep the web app's cascade rules (deleting a task deletes its
steps, a goal its actions and logs, a thread its messages, a book its messages).

### 6.2 Storage layer

`apps/mobile/src/data/`: one repository per feature (`tasks.ts`, `study.ts`, …) with the same operations the API
routes offer (list, get, create, update, delete, plus the feature's special actions such as "finish a study part"
or "award points"). Screens never write SQL. Validate inputs with the Zod schemas in `packages/shared` before
writing, exactly as the API does, so bad data cannot get in.

### 6.3 Migrations

A `schema_version` value (SQLite `PRAGMA user_version`) and an ordered list of migration steps run inside a
transaction at startup. **Never edit a shipped migration; add a new one.** People will install new APKs over old
ones and must keep their data.

### 6.4 Backup and restore (this replaces the server)

Without a server, a lost or reset phone loses everything, so backups matter more than on the web.

- **Export:** Settings → Backup → "Save a backup": one `.zip` (or a single `.json` if there are no attachments)
  with a `manifest.json` (`app: "hyperfocus-mobile"`, `format: 1`, `exportedAt`, app version, migration version),
  every table as JSON, and attachment files. Share it with `expo-sharing` (Drive, email, Files…).
- **Import:** pick the file, check `app` and `format`, show what is in it (counts per feature), ask once ("This
  replaces what is on this phone"), take an automatic safety backup first, then replace everything in one transaction.
- **Automatic safety copies:** once a day when the app opens, keep the newest 7 in the app's storage (Settings shows
  them, with "Restore" and "Share").
- **Secrets are never in a backup** (keys and tokens stay in SecureStore; after a restore on a new phone the person
  adds their key again; the screen says so).
- Optional, later (ask the owner): import the web app's data. Nice to have, not in the first version.

---

## 7. Code to share instead of copying

Do these first; they make the rest straightforward and keep the website working.

1. **`packages/i18n`** (new): move `apps/web/src/i18n/{en,fr,ar,ar-lb}.ts` (and the pseudo-locale helpers if the
   web still needs them) into it; the web imports from `@hyperfocus/i18n`. Add the phone's new words there, in all 4
   languages. Web typecheck, lint and e2e tests must still pass after the move.
2. **Pure business rules out of `apps/api`** into `packages/shared` (or a new `packages/core`), so the API and the
   phone use the same code. Find them by reading the modules; at least:
   - the companion's points, levels, ages, quests, unlocks, outfits catalogue (`apps/api/src/modules/pet/rules.ts`, `modules/pet/`),
   - calendar repeats and exceptions (`modules/calendar/`),
   - study time maths (active minutes, breaks, deep-focus bonus) and course/part rules (`modules/study/`),
   - the weekly review's numbers (`modules/reviews/`),
   - crisis detection (`apps/api/src/modules/chat/crisis.ts`) and chat retention (`chatKeepDays`),
   - anything else a repository needs that is plain logic (no Prisma, no Hono).
   Move code, don't fork it: the API then imports the moved code, and its tests must still pass.
3. **`packages/ai`**: use as it is. Create the gateway on the phone with the DeepSeek adapter, the key from
   SecureStore, and `person` reading the local Profile. `requireProfile` stays **on** (the AI waits until the profile
   has a name and what they do or study, exactly like the web's cloud mode).

---

## 8. The AI on the phone

- **Key:** Settings → Connections → DeepSeek: paste the key, "Test" calls DeepSeek once, saved in SecureStore.
  Show the web app's step-by-step "how to get a key" guide (it is in the i18n strings and `ConnectionsHelp`).
- **Before every AI button:** if offline → "Needs internet"; if no key → "Add your DeepSeek key first (Settings →
  Connections)"; if the profile is too thin → the existing `PROFILE_FIRST` message. Disable the button and say why;
  never let it fail silently.
- **Calls go straight from the phone to DeepSeek** (`https://api.deepseek.com/...`, the adapter in
  `packages/ai/src/deepseek.ts`). No proxy.
- **Hermes check:** `packages/ai` uses `AbortSignal.timeout(...)`. If Hermes lacks it, add a tiny polyfill at app
  start (an `AbortController` + `setTimeout`). Check `fetch` JSON and errors behave the same.
- Prompts are the web's (`packages/ai/src/prompts/*`); do not rewrite them. The `PERSON` slot is filled from the
  local Profile, as on the web.

---

## 9. The hard parts, decided

### 9.1 LinkedIn posts

Two ways, both in the post screen:

1. **"Share to LinkedIn" (default, zero setup, works for anyone with the APK):** copy the text to the clipboard and
   open the system share sheet with the post text (`expo-sharing` / React Native `Share`), so the person picks the
   LinkedIn app and taps Post. Then ask "Did you post it?" → mark it `posted`.
2. **"Post directly" (optional, uses LinkedIn's official API, no n8n):** the same model as the web's P5-09
   (`apps/api/src/linkedin.ts`): each person uses **their own free LinkedIn app** (linkedin.com/developers, product
   "Share on LinkedIn", scopes `openid profile w_member_social`). There is no server to receive the OAuth redirect, so:
   - The person saves their app's **Client ID and Client Secret** in Settings → Connections → LinkedIn (SecureStore),
     and adds this exact redirect URL to their LinkedIn app: `https://localhost/hyperfocus-linkedin` (show it with a
     copy button).
   - "Connect LinkedIn" opens LinkedIn's authorization page in an **in-app WebView**
     (`react-native-webview`) and **intercepts the navigation** to `https://localhost/hyperfocus-linkedin?code=…&state=…`
     before it loads; check `state`, then exchange the code (`/oauth/v2/accessToken`, with the client secret) and read
     `/v2/userinfo` for the member id, exactly as `linkedinExchange` does. Store `{ member, name, accessToken, expires }`
     in SecureStore. **Verify early** that LinkedIn's login works inside a WebView on Android and accepts that redirect
     URL; if it doesn't, fall back to the next bullet and tell the owner.
   - **Fallback that always works:** "Paste a token": LinkedIn's developer portal has an OAuth token generator for
     your own app (scope `w_member_social`); paste the token, the app reads `/v2/userinfo` and stores it the same way.
   - Publishing = `POST https://api.linkedin.com/rest/posts` exactly as `linkedinPost` does (same headers, body,
     error handling, "ran out after ~60 days, connect again" message). Reuse that function by moving it into a shared
     package if practical.
- **Scheduled posts:** there is no server to post at 9:00 while the phone is asleep. Schedule a **local notification**
  at `scheduledAt` ("Your post is ready: tap to publish"); tapping opens the post with the publish choice. Status
  `missed` if it was not posted within the day, as on the web. Do not promise silent auto-posting.

### 9.2 Email

The web sends through Gmail with an app password (SMTP on the server). A phone app with no server cannot do that
safely. Instead:

- Write, keep drafts and templates, attach files (`expo-document-picker`, copied into app storage), link to a job,
  AI polish: all as on the web.
- **"Send"** opens the phone's mail app with everything filled in (`expo-mail-composer`: to, cc, bcc, subject, body,
  attachments). The body is the plain-text version on Android (rich HTML is not reliable there); keep the web editor's
  formatting simple and offer "Copy formatted" if needed.
- After the composer closes, ask "Did it send?" → status `sent` with `sentAt`. If the composer is unavailable (no mail
  app), say so and offer "Copy" and "Share".

### 9.3 Skills and the job taxonomy

The web suggests skills from an imported job taxonomy (O*NET/ESCO, ~18 MB raw, in Postgres). The owner's rule:
skills come from the taxonomy, DeepSeek only for unknown titles, and everything must still work without DeepSeek.
- Build a **compact offline JSON** (occupations + their skills, only the fields the typeahead and suggestions use)
  with a script in `apps/mobile/scripts/` reading the existing taxonomy data (the `data/taxonomy` sources or an
  export from the local Postgres the web uses). Target **≤ 3 MB** compressed; ship it as an app asset.
- Offline: typeahead and suggestions from that JSON. Online with a key: AI `suggestSkills` / `skillPlan` as on the web.

### 9.4 Talk it out: safety stays offline

`isCrisis` (`apps/api/src/modules/chat/crisis.ts`) runs **on the phone before anything is sent**, and the support
card (Lebanon's National Lifeline 1564, `tel:` link, local emergency number) shows even **offline** and even
without a key. The "Need urgent help?" button is always there. Temporary chats live only in memory, as on the web.
Saved chats older than `chatKeepDays` are deleted on app start, as the API's retention job does.

### 9.5 Reminders and anything "scheduled"

No server and no background jobs: everything time-based is a **local notification**, recomputed whenever the data
behind it changes and once on every app start (to heal anything missed):
event reminders (`remindMin`), `Reminder` rows (with `repeat`), the morning note (`morningAt`), study break nudges
(`breakEveryMin`), job follow-up days, scheduled posts, quiet hours (`quietFrom`/`quietTo`: don't schedule inside them).
Android limits how many alarms an app can schedule (and may need the exact-alarm permission): schedule the next
occurrence of each repeat, not years ahead, and reschedule on app start. Ask for notification permission at the
first moment a reminder is set, with a sentence explaining why, never on first launch.

### 9.6 The companion's points without a server

On the web, points are awarded by the API when a task, step, study session, post, win, review, skill or book is
done (`PetXp` rows, daily caps, quests). Do the same inside the repositories' write operations, using the moved
shared rules (section 7). Keep `pet:recount` behaviour available as a hidden "Recount points" in Settings, so points
can be rebuilt from the data after a restore.

---

## 10. Design and navigation

- **Bottom tabs** like the web's phone tab bar: Today, Calendar, Tasks, Talk, **More** (a sheet with every other page,
  the theme switch and language, as on the web). The person's menu layout from Settings (`MenuLayout`) decides the
  order in More.
- **Theme:** copy the tokens from `apps/web/src/styles.css` (`:root` light, `[data-theme="dark"]`) and the palettes
  from `apps/web/src/palettes.ts` into `src/theme/`. Light, dark, and "follow the phone". Accent `#7447e6`.
- **Accessibility settings from the web**: motion (calm/none), easy-read font, text size, focus mode. Honour the
  phone's font scale and reduce-motion setting as well. Screen-reader labels on every icon button.
- **RTL:** Arabic and Lebanese Arabic flip the layout (`I18nManager`); use start/end, never left/right, in styles.
  Mixed English/Arabic text must read correctly (set `writingDirection` per text where needed).
- Reuse the web's empty states, starter prompts, wording and tone. Calm, short, one idea per screen.
- Welcome guide on first launch (the web's 6 short screens, P5-14), filling the local Profile; skippable.

---

## 11. Building the APK (free, local)

- `app.json`/`app.config.ts`: name "Hyperfocus", Android package (ask the owner; suggestion `com.hyperfocus.app`),
  icon/splash from the brand (ask the owner for the final logo; `Hyperfocus Logo Exploration Board.png` at the repo
  root is an exploration, not final), `versionCode` that **increases on every APK** the owner sends.
- **Signing key:** generate one release keystore **once**, store it outside the repo (and tell the owner to back it
  up). **Every update must be signed with the same key**, or Android refuses to install it over the old app and the
  person would have to uninstall (losing their data). Never commit the keystore or its passwords (`.gitignore`).
- Build locally for free: `npx expo prebuild -p android` then `cd android && ./gradlew assembleRelease` (or
  `eas build -p android --profile preview --local` with `"buildType": "apk"` in `eas.json`). Needs JDK 17 and the
  Android SDK on the owner's Windows machine: check, and write the exact steps in `apps/mobile/README.md`.
- Output: `app-release.apk`. Write in the README how to send it and install it ("allow installs from this source").
- iOS is **not** in scope (sideloading an `.ipa` is not possible for normal users). Keep the code iOS-safe anyway.

### 11.1 Updates for testers: a new APK must UPDATE the app, never wipe it (owner's requirement)

How the owner will test: they send the APK to friends, friends install it and use it for real. Later the owner
changes the app, builds a new APK and sends it again. **Opening the new APK on a friend's phone must install it as an
update over the old one, keeping every bit of their data.** Android only does that when all of these hold, so treat
each one as a hard rule from the very first APK a friend receives:

1. **Same package name forever.** `android.package` (e.g. `com.hyperfocus.app`) is decided once (section 12) and never
   changes. A different package = a second, separate, empty app.
2. **Same signing key forever.** Every APK sent to anyone is a **release** build signed with **the one release
   keystore** made in M-14. Never send a debug build: debug keys differ per computer, and an APK signed with another
   key is refused as an update ("App not installed" / "package conflicts"); the only way past that is uninstalling,
   which deletes the friend's data. Pick one signing method (local keystore, or EAS-managed credentials) and never
   switch. Write in `apps/mobile/README.md` where the keystore lives and that the owner must back it up (if it is
   lost, no future APK can update the installed apps).
3. **`versionCode` goes up on every APK** (1, 2, 3…; Android refuses a lower or equal number as an update) and
   `version` (e.g. 0.1.0 → 0.2.0) changes with it. Automate it: a build script that bumps `versionCode` so it can't be
   forgotten, and the app shows its version in Settings → About so testers can tell which one they have.
4. **Data lives only in the app's private storage** (the SQLite file, attachments, safety backups under the app's
   document directory, secrets in SecureStore). Android keeps all of that across updates. Never keep data in a cache
   directory (the system may clear it) or anywhere that depends on the build.
5. **Database changes are migrations, never resets** (section 6.3). A new APK opens the old file and upgrades it in
   place: add tables/columns with defaults, copy data when a shape changes, never drop people's data, never "delete
   the file and start over" on a version mismatch. If a migration fails, leave the data untouched, show a calm
   message and offer "Save a backup", rather than crashing or wiping.
6. **Settings, keys and the pet survive too**: anything read at startup must cope with values saved by older versions
   (validate with the Zod schemas and fall back to defaults field by field, never throw everything away).
7. **Before each new APK the owner sends**, run the update test: install the **previous** APK on an emulator or test
   phone, add data in every feature (tasks, study sessions, chats, pet points, a backup, a DeepSeek key), then install
   the **new** APK over it (`adb install -r app-release.apk`, or tap the file) and check everything is still there and
   works. Make this a written checklist in the README, and keep each sent APK (e.g. `apps/mobile/releases/`, git-ignored)
   so the previous one is always at hand.
8. **Tell testers** (put this text in the README for the owner to forward): "To update, just open the new file and tap
   *Update*. Don't uninstall first: uninstalling deletes your data. Before big updates, Settings → Backup → Save a
   backup is a good habit." Optionally the app reminds people to save a backup when it starts on a new version.

---

## 12. Ask the owner before starting (once, together)

1. The Android package name and app name (default: `com.hyperfocus.app`, "Hyperfocus").
2. Which branch to start from (probably the newest: `feat/P4-postgres`) and the new branch name (`feat/mobile`).
3. Whether a local SQLite file inside the app is fine (section 1). Default: yes.
4. The final icon.

Everything else is decided in this file.

---

## 13. Order of work (one commit + one `TASKS.md` row each; ids M-01…)

| Id | Task | Done when |
|---|---|---|
| M-01 | `packages/i18n`: move the 4 language files out of the web app | Web typecheck, lint, e2e still pass. |
| M-02 | Move the pure rules listed in section 7 into shared packages | API tests still pass; nothing duplicated. |
| M-03 | Create `apps/mobile` (Expo, Router, TS), wire into pnpm/Turborepo/lefthook; theme tokens, fonts, i18n + RTL, bottom tabs + More, empty screens | App runs on an Android emulator in all 4 languages, light and dark. |
| M-04 | Storage layer: SQLite, migrations, repositories for every table in 6.1, Zod validation | Unit tests for each repository (create/read/update/delete, cascades, bad input refused). |
| M-05 | Backup export/import + daily safety copies | Round trip: export → wipe → import gives identical data (test). |
| M-06 | Profile + welcome guide + Settings (theme, language, accessibility, menu, reminders, connections: DeepSeek key) | Settings survive an app restart. |
| M-07 | Today, Tasks + steps, Calendar (+ repeats) | Matches the web's behaviour on the same data. |
| M-08 | Local notifications (9.5) | Reminders fire with the app closed; quiet hours respected; rescheduled on start. |
| M-09 | Goals, Skills (+ offline taxonomy asset, 9.3), Study log (+ timer), Books, Weekly review, Wins | |
| M-10 | Companion: pet drawing, points, levels, quests, unlocks, outfits; recount | Points match the web's rules (tests from the API's pet tests, ported). |
| M-11 | Thoughts & ideas, LinkedIn posts (share path + API path, scheduled reminders) | Posted for real once with a test LinkedIn app (owner's help). |
| M-12 | Email (drafts, templates, attachments, mail composer), Job applications (manual) + linking | |
| M-13 | AI everywhere (gateway, key checks, "Needs internet"), Talk it out (+ offline crisis card), "I'm stuck", music | Every AI button says why it's disabled when offline / no key. |
| M-14 | Release build: keystore, versioning, APK, README install steps, the update rules of 11.1 | APK installs on a real phone with no internet and no account, and works. A second APK (higher `versionCode`, same key) installs **as an update** over it and every piece of data is still there. Do this before the owner sends the first APK to anyone. |
| M-15 | Final checks (section 14) | All pass. |

---

## 14. How to check it is really done

- **Fresh install, airplane mode on, no key:** every screen opens; you can add and edit tasks, events, study
  sessions, goals, notes, posts, emails (draft), jobs, wins; the pet earns points; reminders fire; a backup exports.
  Every AI button and LinkedIn/email send says why it can't run yet. Nothing crashes, nothing spins forever.
- **Online with a key:** each AI feature works and fits the profile; LinkedIn share works; direct post works with a
  connected LinkedIn app; email opens the mail app filled in.
- **Install the APK on a second phone** that has never seen the project: it works with no setup.
- **Update over an old install** (new `versionCode`, same key): Android says *Update* (not *Install*), data is still
  there, migrations ran, settings/keys/pet unchanged (section 11.1). Repeat this for every APK the owner sends.
- **Backup** from phone A, restore on phone B: same data; secrets asked for again.
- **4 languages**, Arabic right-to-left, light and dark, large text, reduce motion, TalkBack labels on icon buttons.
- **No network calls** anywhere except: DeepSeek, LinkedIn, the book lookups, YouTube (music). Search the code for
  `fetch(` and `http` to confirm. No analytics, no crash reporting services (free-only and privacy).
- Web app and API: `pnpm check` still passes (the shared-code moves must not break them).

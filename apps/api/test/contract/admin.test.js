import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { get, patch, post, put } from "../support/api.js";
import { startExtraApi } from "../support/extra-api.js";
import { TEST_SECRETS_KEYS, TEST_VAPID } from "../support/stack.js";
import { TEST_ADMIN_KEY } from "../support/admin-key.js";
import { CLOUD, browser, signUp } from "../support/people.js";

// P5-06: roles. Everyone is a `user`; admins (the owner in local mode, ADMIN_EMAILS or someone an admin promoted in
// cloud mode) see the admin area: people, feature flags, connected services. Everyone else gets 403 there.

const ADMIN_ROUTES = [["GET", "/api/admin/providers"], ["GET", "/api/admin/users"], ["GET", "/api/admin/flags"], ["GET", "/api/admin/points"], ["GET", "/api/admin/settings"], ["GET", "/api/admin/activity"], ["PUT", "/api/admin/flags/x", { enabled: true }], ["PATCH", "/api/admin/users/owner", { role: "user" }], ["GET", "/api/admin/job-sources"], ["POST", "/api/admin/job-sources", { kind: "lever", board: "x" }], ["PATCH", "/api/admin/job-sources/1", { enabled: false }], ["GET", "/api/admin/taxonomy/occupations"], ["POST", "/api/admin/taxonomy/occupations", { title: "Nope" }], ["DELETE", "/api/admin/taxonomy/titles/1"]];

describe("roles in local mode", () => {
  it("the owner is the admin and sees the admin area", async () => {
    expect((await get("/api/me")).body.user.role).toBe("admin");
    const p = await get("/api/admin/providers");
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ mode: "local", fileStorage: expect.any(String), people: expect.any(Number) });
  });

  it("a flag an admin switches on is listed for everyone in /api/me", async () => {
    expect((await put("/api/admin/flags/local-flag", { enabled: true, note: "test" })).body).toMatchObject({ key: "local-flag", enabled: true, note: "test" });
    expect((await get("/api/me")).body.flags).toContain("local-flag");
    await put("/api/admin/flags/local-flag", { enabled: false });
    expect((await get("/api/me")).body.flags).not.toContain("local-flag");
    expect((await put("/api/admin/flags/Not%20OK", { enabled: true })).status).toBe(400);
  });
});

describe("what the admin dashboard shows", () => {
  it("every app-wide setting, and never a secret: only whether it is set", async () => {
    const r = await get("/api/admin/settings");
    expect(r.status).toBe(200);
    expect(r.body.find((s) => s.label === "Admin dashboard address").value).toBe("set (secret)");
    expect(r.body.find((s) => s.label === "DeepSeek key (the app's own)").value).toBe("set");
    const shown = JSON.stringify(r.body);
    for (const secret of [TEST_ADMIN_KEY, "test-key", TEST_SECRETS_KEYS, TEST_VAPID.privateKey]) expect(shown).not.toContain(secret);
  });

  it("the companion's point rules, and what each person did", async () => {
    expect((await get("/api/admin/points")).status).toBe(200);
    const before = (await get("/api/admin/activity")).body.find((p) => p.id === "owner");
    const task = (await post("/api/tasks", { title: "counted by the dashboard" })).body;
    await patch(`/api/tasks/${task.id}`, { done: true });
    const after = (await get("/api/admin/activity")).body.find((p) => p.id === "owner");
    expect(after.tasksAll).toBe(before.tasksAll + 1);
    expect(after.tasksWeek).toBe(before.tasksWeek + 1);
  });

  it("the secret address: only the exact key opens it, and a wrong one looks like any missing page", async () => {
    expect((await get(`/api/admin-door/${TEST_ADMIN_KEY}`)).body).toEqual({ ok: true });
    for (const wrong of ["x", TEST_ADMIN_KEY.slice(0, -1), `${TEST_ADMIN_KEY}x`, TEST_ADMIN_KEY.toUpperCase()]) expect((await get(`/api/admin-door/${wrong}`)).status, wrong).toBe(404);
  });
});

describe("roles in cloud mode", () => {
  let api, boss, bob;
  beforeAll(async () => {
    api = await startExtraApi("roles", { ...CLOUD, ADMIN_EMAILS: " Boss@Example.com , other@example.com" });
    [boss, bob] = await Promise.all([signUp(api, "boss@example.com", "Boss"), signUp(api, "bob@example.com", "Bob")]);
  }, 120000);
  afterAll(async () => { await api?.stop(); });

  it("someone new is a user, and gets 403 everywhere in the admin area", async () => {
    expect((await bob.json("GET", "/api/me")).user.role).toBe("user");
    for (const [m, p, b] of ADMIN_ROUTES) expect((await bob.call(m, p, b)).status, `${m} ${p}`).toBe(403);
  });

  it("nobody can make themselves admin when signing up", async () => {
    const b = browser(() => api.url);
    await b.call("POST", "/api/auth/sign-up/email", { email: "sneaky@example.com", password: "sneaky-pass-123", name: "Sneaky", phone: "+961 70 123 456", role: "admin" });
    const people = await boss.json("GET", "/api/admin/users");
    expect(people.find((p) => p.email === "sneaky@example.com")?.role ?? "user").toBe("user");
  });

  it("an email in ADMIN_EMAILS is an admin (any capitals); signed out is 401, not 403", async () => {
    expect((await boss.json("GET", "/api/me")).user.role).toBe("admin");
    expect((await boss.call("GET", "/api/admin/providers")).status).toBe(200);
    expect((await browser(() => api.url).call("GET", "/api/admin/users")).status).toBe(401);
  });

  it("an admin can make someone an admin and back, but not take away their own role", async () => {
    const people = await boss.json("GET", "/api/admin/users");
    const bobId = people.find((p) => p.email === "bob@example.com").id;
    const bossId = people.find((p) => p.email === "boss@example.com").id;
    expect((await boss.json("PATCH", `/api/admin/users/${bobId}`, { role: "admin" })).role).toBe("admin");
    expect((await bob.call("GET", "/api/admin/flags")).status).toBe(200);
    expect((await bob.json("PATCH", `/api/admin/users/${bobId}`, { role: "admin" })).role).toBe("admin");
    expect((await boss.json("PATCH", `/api/admin/users/${bobId}`, { role: "user" })).role).toBe("user");
    expect((await bob.call("GET", "/api/admin/flags")).status).toBe(403);
    expect((await bob.call("PATCH", `/api/admin/users/${bobId}`, { role: "admin" })).status).toBe(403);
    expect((await boss.call("PATCH", "/api/admin/users/nobody", { role: "admin" })).status).toBe(404);
    // ADMIN_EMAILS people stay admin even if their stored role says user; someone stored as admin can't demote themselves
    expect((await boss.call("PATCH", `/api/admin/users/${bossId}`, { role: "user" })).status).toBe(400);
  });

  it("flags are shared: switched on by an admin, seen by everyone", async () => {
    await boss.json("PUT", "/api/admin/flags/job-radar", { enabled: true });
    expect((await bob.json("GET", "/api/me")).flags).toEqual(["job-radar"]);
  });
});

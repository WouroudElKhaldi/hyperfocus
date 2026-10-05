import i18next from "i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useLocation, useParams } from "@tanstack/react-router";
import { type FormEvent, Suspense, useState } from "react";
import { authCall, signOut, useMe } from "../account/index.ts";
import "./admin.css";

// The admin dashboard (P5-16, owner: "a separate admin dashboard with login as admin that doesn't display the normal
// pages", "not /admin: a special link no one would guess, saved in .env", "make the design stand out"). It opens at
// /<ADMIN_KEY>/… with its own sign-in, its own menu and look, and none of the app's pages, music or companion. The website
// never knows the key: it asks the API whether the address is the door, and a wrong one is the usual "no such page".
// Only admins get past the door; the API refuses everyone else anyway. Admin pages stay in English (owner, P3-28).

const NAV = [
  { to: "/$adminKey", end: "", label: "Overview", icon: "🏠" },
  { to: "/$adminKey/activity", end: "/activity", label: "User activity", icon: "📈" },
  { to: "/$adminKey/people", end: "/people", label: "People", icon: "👥" },
  { to: "/$adminKey/settings", end: "/settings", label: "Site settings", icon: "⚙️" },
  { to: "/$adminKey/flags", end: "/flags", label: "Feature flags", icon: "🚩" },
  { to: "/$adminKey/jobs", end: "/jobs", label: "Jobs", icon: "💼" },
  { to: "/$adminKey/points", end: "/points", label: "Points & levels", icon: "⭐" },
] as const;

export default function AdminApp() {
  const { adminKey = "" } = useParams({ strict: false }) as { adminKey?: string };
  const door = useQuery({
    queryKey: ["admin-door", adminKey],
    queryFn: async () => (await fetch(`/api/admin-door/${encodeURIComponent(adminKey)}`)).ok,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const me = useMe();
  if (door.isPending || me.isPending) return <div className="empty" role="status">Loading…</div>;
  if (!door.data) return <NoSuchPage />;
  const data = me.data;
  if (data?.mode === "cloud" && !data.user) return <AdminSignIn onSignedIn={() => void me.refetch()} />;
  if (data?.user?.role !== "admin") return <NotAdmin email={data?.user?.email ?? ""} />;
  return <AdminShell adminKey={adminKey} email={data.user.email} canSignOut={data.mode === "cloud"} />;
}

function AdminShell({ adminKey, email, canSignOut }: { adminKey: string; email: string; canSignOut: boolean }) {
  const base = `/${adminKey}`;
  const path = useLocation().pathname.replace(/\/$/, "");
  const client = useQueryClient();
  return (
    <div className="admin-app">
      <aside className="sidebar admin-side">
        <AdminBrand />
        <nav className="admin-nav" aria-label="Admin">
          {NAV.map((n) => {
            const on = path === base + n.end;
            return (
              <Link key={n.to} to={n.to} params={{ adminKey }} activeOptions={{ exact: true }} activeProps={{}} className={"nav" + (on ? " active" : "")} aria-current={on ? "page" : undefined}>
                <span aria-hidden="true" className="admin-ico">{n.icon}</span> {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="side-bottom admin-side-foot">
          <span className="admin-who muted" title={email}>{email}</span>
          <a className="btn" href="/">Open the app</a>
          {canSignOut && <button type="button" className="ghost" onClick={() => void signOut(client)}>Sign out</button>}
        </div>
      </aside>
      <main className="main admin-main" id="main">
        <div className="page" key={path}>
          <Suspense fallback={<div className="empty">Loading…</div>}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

/** The app's mark with a small "Admin" label, so the console is clearly Hyperfocus's. */
function AdminBrand() {
  return (
    <div className="brand">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="var(--accent)" /><circle cx="16" cy="16" r="8.5" fill="none" stroke="var(--on-accent)" strokeWidth="2" opacity=".55" /><circle cx="16" cy="16" r="3.6" fill="var(--on-accent)" /><path d="M16 4.5v3M16 24.5v3M4.5 16h3M24.5 16h3" stroke="var(--on-accent)" strokeWidth="2" strokeLinecap="round" /></svg>
      <span>Hyperfocus</span>
      <span className="admin-tag">Admin</span>
    </div>
  );
}

/** The dashboard's own door: email and password (the same accounts as the app). */
function AdminSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await authCall("/sign-in/email", { email, password });
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="admin-door">
      <form className="card admin-door-card" onSubmit={submit}>
        <AdminBrand />
        <h1>Sign in</h1>
        <p className="muted">With an admin account.</p>
        <label className="admin-field">Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="admin-field">Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="mp-warn" role="alert">{error}</p>}
        <button type="submit" className="primary big" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}

/** Signed in, but not as an admin. */
function NotAdmin({ email }: { email: string }) {
  const client = useQueryClient();
  return (
    <main className="admin-door">
      <div className="card admin-door-card">
        <AdminBrand />
        <h1>Admins only</h1>
        <p className="muted">{email ? `You're signed in as ${email}, which isn't an admin account.` : "This account isn't an admin account."}</p>
        <button type="button" className="primary big" onClick={() => void signOut(client)}>Sign in as an admin</button>
        <a className="btn ghost" href="/">Back to the app</a>
      </div>
    </main>
  );
}

/** A wrong key: the same as any address that isn't a page. */
function NoSuchPage() {
  return (
    <main className="main signed-out-page">
      <h1>{i18next.t("misc.noSuchPage")}</h1>
      <p className="sub">{i18next.t("misc.linkMayBeOld")}</p>
      <a className="btn primary" href="/">{i18next.t("misc.backToToday")}</a>
    </main>
  );
}

import i18next from "i18next";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../../../api.ts";
import { useApi } from "../../../api/hooks.ts";
import { keyOf } from "../../../api/query.ts";
import { useMe } from "../../account/index.ts";
import JobList from "../components/JobList.tsx";
import JobSources from "../components/JobSources.tsx";

// The admin console's sections (P5-06, split into pages for the separate console in P5-16): the website at a glance,
// what each person does, the people (make someone an admin), every app-wide setting, feature flags, and the job sources
// (P6-18) and job list (P6-09). The console (AdminApp) only shows them to admins; the API says 403 to anyone else anyway.
// Admin pages stay in English (owner, P3-28), except the words they share with the app.

const useIsAdmin = () => useMe().data?.user?.role === "admin";

const hours = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`);
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** A page's title and one line about it. */
export function AdminHead({ title, sub }: { title: string; sub: string }) {
  return (
    <header className="admin-head">
      <h1>{title}</h1>
      <p className="sub">{sub}</p>
    </header>
  );
}

/** A green "on" or grey "off" label. */
export function Pill({ on, yes = "Connected", no = "Not set up" }: { on: boolean; yes?: string; no?: string }) {
  return <span className={"admin-pill" + (on ? " ok" : "")}>{on ? yes : no}</span>;
}

/** Overview: the website at a glance (P5-16), then the services this copy of the app has. */
export default function AdminOverview() {
  useTranslation(); // (re-renders this page when the language changes)
  const admin = useIsAdmin();
  const providers = useApi("/admin/providers", { enabled: admin }).data;
  const activity = useApi("/admin/activity", { enabled: admin }).data ?? [];
  const week = Date.now() - 7 * 86400000;
  const sum = (k: "tasksWeek" | "studyWeek" | "aiWeek") => activity.reduce((n, a) => n + a[k], 0);
  const tiles: [string, string | number][] = [
    ["Accounts", activity.length],
    ["Active this week", activity.filter((a) => a.lastActive && new Date(a.lastActive).getTime() >= week).length],
    ["Study this week", hours(sum("studyWeek"))],
    ["Tasks done this week", sum("tasksWeek")],
    ["AI requests this week", sum("aiWeek")],
  ];
  return (
    <>
      <AdminHead title="Overview" sub="The whole website at a glance: who uses it this week, and which services are connected." />
      <section className="admin-tiles" aria-label="This week">
        {tiles.map(([label, value]) => (
          <div className="admin-tile" key={label}><b>{value}</b><span>{label}</span></div>
        ))}
      </section>
      <section className="card">
        <h2>Services</h2>
        {providers && (
          <dl className="admin-rows">
            <div><dt>Mode</dt><dd><b>{providers.mode === "cloud" ? "Cloud" : "Local"}</b><span className="muted tiny">{providers.mode === "cloud" ? "people sign up and sign in" : "one owner, nobody signs in"}</span></dd></div>
            <div><dt>AI (DeepSeek)</dt><dd><Pill on={providers.ai} /></dd></div>
            <div><dt>LinkedIn posting</dt><dd><Pill on={providers.linkedin} /></dd></div>
            <div><dt>Email</dt><dd><Pill on={providers.email} /></dd></div>
            <div><dt>Sign in with Google</dt><dd><Pill on={providers.google} /></dd></div>
            <div><dt>Uploaded files</dt><dd><b>{providers.fileStorage === "disk" ? "In a folder" : "In the database"}</b></dd></div>
            <div><dt>Accounts</dt><dd><b>{providers.people}</b></dd></div>
          </dl>
        )}
      </section>
    </>
  );
}

/** User activity (P5-16): what each person does, most recently active first. */
export function AdminActivity() {
  const activity = useApi("/admin/activity", { enabled: useIsAdmin() }).data ?? [];
  return (
    <>
      <AdminHead title="User activity" sub="What each person does in the app. “This week” is the last 7 days; study is active time, breaks not counted." />
      <section className="card admin-table-card">
        <table className="admin-table">
          <thead>
            <tr><th>Person</th><th>Last active</th><th className="num">Tasks<small>week / all</small></th><th className="num">Study<small>week / all</small></th><th className="num">Posts</th><th className="num">Thoughts</th><th className="num">Points</th><th className="num">AI<small>week</small></th><th>Joined</th></tr>
          </thead>
          <tbody>
            {activity.map((a) => (
              <tr key={a.id}>
                <td><div className="admin-person"><b>{a.name}</b>{a.role === "admin" && <span className="admin-pill role">Admin</span>}</div><span className="muted tiny">{a.email}</span></td>
                <td>{ago(a.lastActive)}</td>
                <td className="num">{a.tasksWeek} / {a.tasksAll}</td>
                <td className="num">{hours(a.studyWeek)} / {hours(a.studyAll)}</td>
                <td className="num">{a.posts}</td>
                <td className="num">{a.notes}</td>
                <td className="num">{a.points}</td>
                <td className="num">{a.aiWeek}</td>
                <td>{new Date(a.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

/** Site settings (P5-16): every app-wide setting, grouped, with where to change it. Secrets show only set / not set. */
export function AdminSettings() {
  const settings = useApi("/admin/settings", { enabled: useIsAdmin() }).data ?? [];
  const groups = [...new Set(settings.map((s) => s.group))];
  return (
    <>
      <AdminHead title="Site settings" sub="Everything that shapes the whole website. Settings from .env change when you edit that file and restart the app; feature flags change here, at once." />
      <div className="admin-grid">
        {groups.map((g) => (
          <section className="card" key={g}>
            <h2>{g}</h2>
            <dl className="admin-rows">
              {settings.filter((s) => s.group === g).map((s) => (
                <div key={s.label}><dt>{s.label}</dt><dd><b>{s.value}</b><code className="admin-where">{s.where}</code></dd></div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <AdminFlags embedded />
    </>
  );
}

/** People: everyone with an account; make someone an admin, or a user again. */
export function AdminPeople() {
  useTranslation();
  const me = useMe().data;
  const people = useApi("/admin/users", { enabled: useIsAdmin() }).data ?? [];
  const client = useQueryClient();
  const setRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: "user" | "admin" }) => api.patch(`/admin/users/${id}`, { role }),
    onSettled: () => client.invalidateQueries({ queryKey: keyOf("/admin/users") }),
  });
  return (
    <>
      <AdminHead title="People" sub="Everyone with an account. Admins can open this console; anyone in ADMIN_EMAILS is always one." />
      <section className="card admin-table-card">
        <table className="admin-table">
          <thead><tr><th>{i18next.t("admin.name")}</th><th>{i18next.t("admin.email")}</th><th>{i18next.t("admin.role")}</th><th>Joined</th><th /></tr></thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td><b>{p.name}</b></td>
                <td>{p.email}</td>
                <td><span className={"admin-pill" + (p.role === "admin" ? " role" : "")}>{p.role}</span></td>
                <td>{new Date(p.createdAt).toLocaleDateString()}</td>
                <td className="end">
                  {p.id !== me?.user?.id && (
                    <button className="ghost" disabled={setRole.isPending} onClick={() => setRole.mutate({ id: p.id, role: p.role === "admin" ? "user" : "admin" })}>
                      {p.role === "admin" ? i18next.t("admin.makeAUser") : i18next.t("admin.makeAnAdmin")}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

/** Feature flags: switched on or off for everyone (a page of its own, and the end of Site settings). */
export function AdminFlags({ embedded = false }: { embedded?: boolean }) {
  useTranslation();
  const flags = useApi("/admin/flags", { enabled: useIsAdmin() }).data ?? [];
  const client = useQueryClient();
  const setFlag = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) => api.put(`/admin/flags/${key}`, { enabled }),
    // the box changes at once (the list is read again afterwards)
    onMutate: ({ key, enabled }) =>
      client.setQueryData(keyOf("/admin/flags"), (old: typeof flags | undefined) => old?.map((f) => (f.key === key ? { ...f, enabled } : f))),
    onSettled: () => Promise.all(["/admin/flags", "/me"].map((u) => client.invalidateQueries({ queryKey: keyOf(u) }))),
  });
  const [newFlag, setNewFlag] = useState("");
  return (
    <>
      {!embedded && <AdminHead title={i18next.t("admin.featureFlags")} sub={i18next.t("admin.aFeatureThatIs")} />}
      <section className="card">
        {embedded && <><h2>{i18next.t("admin.featureFlags")}</h2><p className="muted">{i18next.t("admin.aFeatureThatIs")}</p></>}
        <ul className="admin-flags">
          {flags.map((f) => (
            <li key={f.key}>
              <label>
                <input type="checkbox" checked={f.enabled} onChange={(e) => setFlag.mutate({ key: f.key, enabled: e.target.checked })} />
                <code>{f.key}</code>
              </label>
              {f.note && <span className="muted tiny">{f.note}</span>}
              <Pill on={f.enabled} yes="On" no="Off" />
            </li>
          ))}
          {!flags.length && <li className="muted">No flags yet.</li>}
        </ul>
        <form
          className="row admin-flag-add"
          onSubmit={(e) => {
            e.preventDefault();
            const key = newFlag.trim().toLowerCase();
            if (key) setFlag.mutate({ key, enabled: true }, { onSuccess: () => setNewFlag("") });
          }}
        >
          <label htmlFor="new-flag" className="sr-only">{i18next.t("admin.newFlag")}</label>
          <input id="new-flag" className="grow" placeholder={i18next.t("admin.newFeatureName")} value={newFlag} pattern="[a-z0-9][a-z0-9\-]*" onChange={(e) => setNewFlag(e.target.value)} />
          <button type="submit">{i18next.t("admin.addAndSwitchOn")}</button>
        </form>
      </section>
    </>
  );
}

/** Jobs: where Job Radar reads job posts from, and the job list. */
export function AdminJobs() {
  useTranslation();
  return (
    <>
      <AdminHead title="Jobs" sub="Where Job Radar reads job posts from, and the list of jobs and their skills." />
      <JobSources />
      <JobList />
    </>
  );
}

import { useApi } from "../../../api/hooks.ts";
import { useMe } from "../../account/index.ts";
import { AdminHead } from "./Admin.tsx";

// How the companion's points and ages work (P3-38), for admins. Every number comes from the API (pet.ts), so this page
// always shows the rules the app really uses. Admin pages stay in English (owner's choice, P3-28).

const STUDY_EXAMPLES = [5, 10, 20, 30, 45, 60, 90, 120];
const OTHER_LABELS: Record<string, string> = {
  step: "A goal step done", goal: "A goal reached", post: "A LinkedIn post published", win: "A win written down",
  review: "A weekly review", skill: "A skill levels up", book: "A book finished", apply: "Applied to a job (Job Radar)",
};
const KIND_LABELS: Record<string, string> = { task: "tasks", step: "goal steps", goal: "goals", post: "posts", study: "study", win: "wins", review: "reviews", skill: "skills", book: "books" };

export default function AdminPoints() {
  const admin = useMe().data?.user?.role === "admin";
  const rules = useApi("/admin/points", { enabled: admin }).data;
  if (!rules) return <div className="empty" role="status">Loading…</div>;

  const study = (m: number) => (m >= rules.study.minMinutes ? Math.min(rules.study.max, Math.max(1, Math.floor(m / 10)) * rules.study.per10) + (m >= rules.study.deepAt ? rules.study.deepBonus : 0) : 0);
  const ages = rules.ages;
  const top = rules.legendAt;
  const ladder = [...ages.map((a) => ({ key: String(a.age), label: `${a.age} · ${a.name}`, at: a.at })), { key: "legend", label: "★ · Legend", at: top }];
  const questMax = rules.quests.reduce((n, q) => n + q.bonus, 0) + rules.allQuestsBonus;
  const glance: [string, number, string][] = [
    ["A normal task", rules.tasks.priority["normal"] ?? 0, "points"],
    ["30 minutes of study", study(30), "points"],
    ["A LinkedIn post", rules.other["post"] ?? 0, "points"],
    ["A goal reached", rules.other["goal"] ?? 0, "points"],
    ["All daily quests", questMax, "points a day"],
  ];

  return (
    <>
      <AdminHead title="Points & levels" sub="How the companion grows. Each thing counts once, and these are the numbers the app uses right now." />

      <section className="admin-tiles" aria-label="At a glance">
        {glance.map(([label, n, unit]) => <div className="admin-tile" key={label}><b>{n}</b><span>{label} · {unit}</span></div>)}
      </section>

      <div className="admin-grid">
        <section className="card">
          <h2>Tasks</h2>
          <p className="muted">By importance, plus {rules.tasks.stepPoint} per step done (up to {rules.tasks.maxStepPoints}). After {rules.tasks.fullPerDay} tasks in a day, each more is worth 1.</p>
          <table className="admin-table">
            <thead><tr><th>Importance</th><th className="num">Points</th><th className="num">With all steps</th></tr></thead>
            <tbody>{Object.entries(rules.tasks.priority).map(([p, n]) => <tr key={p}><td className="cap">{p}</td><td className="num">{n}</td><td className="num">{n + rules.tasks.maxStepPoints}</td></tr>)}</tbody>
          </table>
        </section>

        <section className="card">
          <h2>Study</h2>
          <p className="muted">{rules.study.per10} per 10 active minutes (from {rules.study.minMinutes}), up to {rules.study.max} a session, +{rules.study.deepBonus} for {rules.study.deepAt} minutes or more. Breaks don't count.</p>
          <table className="admin-table">
            <thead><tr><th>Active minutes</th><th className="num">Points</th></tr></thead>
            <tbody>{STUDY_EXAMPLES.map((m) => <tr key={m}><td>{m} min</td><td className="num">{study(m)}</td></tr>)}</tbody>
          </table>
        </section>

        <section className="card">
          <h2>Everything else</h2>
          <table className="admin-table">
            <thead><tr><th>What</th><th className="num">Points</th></tr></thead>
            <tbody>
              {Object.entries(rules.other).map(([k, n]) => <tr key={k}><td>{OTHER_LABELS[k] ?? k}</td><td className="num">{n}</td></tr>)}
              {Object.entries(rules.capture).map(([k, c]) => <tr key={k}><td>{c.label} <span className="muted tiny">(at most {c.cap} a day)</span></td><td className="num">{c.xp}</td></tr>)}
            </tbody>
          </table>
        </section>

        <section className="card">
          <h2>Daily quests</h2>
          <table className="admin-table">
            <thead><tr><th>Quest</th><th className="num">Bonus</th></tr></thead>
            <tbody>
              {rules.quests.map((q) => <tr key={q.id}><td>{q.label}</td><td className="num">{q.bonus}</td></tr>)}
              <tr><td>All three on the same day</td><td className="num">+{rules.allQuestsBonus}</td></tr>
            </tbody>
          </table>
        </section>
      </div>

      <section className="card">
        <h2>Ages</h2>
        <p className="muted">The companion's age comes from its total points. Growing up is meant to take months of steady work.</p>
        <ol className="admin-ladder">
          {ladder.map((a, i) => (
            <li key={a.key}>
              <span className="admin-ladder-name">{a.label}</span>
              <span className="admin-ladder-bar" aria-hidden="true"><span style={{ width: `${Math.max(1, (a.at / top) * 100)}%` }} /></span>
              <span className="num">{a.at}</span>
              <span className="muted tiny num">{i ? `+${a.at - (ladder[i - 1]?.at ?? 0)}` : "start"}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="card">
        <h2>Personality bonuses</h2>
        <p className="muted">Each personality adds a bonus to one kind of progress. Bonuses add up, at most +{rules.maxTraitBonusPct}% per kind.</p>
        <ul className="admin-chips">
          {rules.perks.map((p) => (
            <li key={p.id}><b>{p.label}</b><span>{Object.entries(p.perk).map(([k, v]) => `+${v}% ${KIND_LABELS[k] ?? k}`).join(", ")}</span></li>
          ))}
        </ul>
      </section>
    </>
  );
}

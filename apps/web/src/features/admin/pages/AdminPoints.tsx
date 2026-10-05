import { Link } from "@tanstack/react-router";
import { useApi } from "../../../api/hooks.ts";
import { useMe } from "../../account/index.ts";

// How the companion's points and ages work (P3-38), for admins. Every number comes from the API (pet.ts), so this page
// always shows the rules the app really uses. Admin pages stay in English (owner's choice, P3-28).

const STUDY_EXAMPLES = [5, 10, 20, 30, 45, 60, 90, 120];
const OTHER_LABELS: Record<string, string> = {
  step: "A goal step done", goal: "A goal reached", post: "A LinkedIn post published", win: "A win written down",
  review: "A weekly review", skill: "A skill levels up", book: "A book finished", apply: "Applied to a job (Job Radar)",
};

export default function AdminPoints() {
  const me = useMe().data;
  const admin = me?.user?.role === "admin";
  const rules = useApi("/admin/points", { enabled: admin }).data;

  if (me && !admin) return <p className="sub">Only admins can open this page.</p>;
  if (!rules) return <p className="muted">Loading…</p>;

  const study = (m: number) => (m >= rules.study.minMinutes ? Math.min(rules.study.max, Math.max(1, Math.floor(m / 10)) * rules.study.per10) + (m >= rules.study.deepAt ? rules.study.deepBonus : 0) : 0);
  const ages = rules.ages;

  return (
    <>
      <Link to="/admin" className="ghost">← Admin</Link>
      <h1>Points &amp; levels</h1>
      <p className="sub">How the companion grows. Each thing counts once; the numbers below are the ones the app uses right now.</p>

      <div className="card">
        <h2>Ages (levels)</h2>
        <p className="muted">The companion's age depends on its total points. Growing up is meant to take months of steady work.</p>
        <table className="table">
          <thead><tr><th>Age</th><th>Name</th><th>Points needed</th><th>Points from the age before</th></tr></thead>
          <tbody>
            {ages.map((a, i) => <tr key={a.age}><td>{a.age}</td><td>{a.name}</td><td>{a.at}</td><td>{i ? a.at - (ages[i - 1]?.at ?? 0) : "–"}</td></tr>)}
            <tr><td>★</td><td>Legend</td><td>{rules.legendAt}</td><td>{rules.legendAt - (ages.at(-1)?.at ?? 0)}</td></tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Tasks</h2>
        <p className="muted">A finished task earns points by its importance, plus {rules.tasks.stepPoint} for each of its steps done (up to {rules.tasks.maxStepPoints}). After {rules.tasks.fullPerDay} finished tasks in one day, each further task is worth 1 point.</p>
        <table className="table">
          <thead><tr><th>Importance</th><th>Points</th><th>With all step points</th></tr></thead>
          <tbody>{Object.entries(rules.tasks.priority).map(([p, n]) => <tr key={p}><td>{p}</td><td>{n}</td><td>{n + rules.tasks.maxStepPoints}</td></tr>)}</tbody>
        </table>
      </div>

      <div className="card">
        <h2>Study</h2>
        <p className="muted">{rules.study.per10} point per 10 active minutes (breaks don't count), from {rules.study.minMinutes} minutes, up to {rules.study.max} per session, plus {rules.study.deepBonus} for a deep-focus session of {rules.study.deepAt} minutes or more.</p>
        <table className="table">
          <thead><tr><th>Active minutes</th>{STUDY_EXAMPLES.map((m) => <th key={m}>{m}</th>)}</tr></thead>
          <tbody><tr><td>Points</td>{STUDY_EXAMPLES.map((m) => <td key={m}>{study(m)}</td>)}</tr></tbody>
        </table>
      </div>

      <div className="card">
        <h2>Everything else</h2>
        <table className="table">
          <thead><tr><th>What</th><th>Points</th></tr></thead>
          <tbody>
            {Object.entries(rules.other).map(([k, n]) => <tr key={k}><td>{OTHER_LABELS[k] ?? k}</td><td>{n}</td></tr>)}
            {Object.entries(rules.capture).map(([k, c]) => <tr key={k}><td>{c.label} (at most {c.cap} a day)</td><td>{c.xp}</td></tr>)}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Daily quests</h2>
        <table className="table">
          <thead><tr><th>Quest</th><th>Bonus</th></tr></thead>
          <tbody>
            {rules.quests.map((q) => <tr key={q.id}><td>{q.label}</td><td>{q.bonus}</td></tr>)}
            <tr><td>All three on the same day</td><td>+{rules.allQuestsBonus}</td></tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Personality bonuses</h2>
        <p className="muted">Each personality the companion has adds a bonus to one kind of progress. Bonuses add up, at most +{rules.maxTraitBonusPct}% per kind.</p>
        <table className="table">
          <thead><tr><th>Personality</th><th>Bonus</th></tr></thead>
          <tbody>{rules.perks.map((p) => <tr key={p.id}><td>{p.label}</td><td>{Object.entries(p.perk).map(([k, v]) => `+${v}% ${k}`).join(", ")}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}

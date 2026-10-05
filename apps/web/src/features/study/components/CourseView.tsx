import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { studyMins } from "../../../api.ts";
import { dateLocale } from "../../../i18n/locale.ts";
import type { StudySession } from "../../../types.ts";

// The study log by course (P3-32), built for hundreds of courses: a short, searchable list (one line per course,
// 20 at a time), and one course at a time on its own page with its parts, their time, and which ones are finished.

type Part = { name: string; mins: number; sessions: number; first: number; last: number; items: StudySession[] };
type Course = { key: string; name: string; mins: number; sessions: number; last: number; parts: Part[]; general: Part | null };
type Sort = "recent" | "time" | "name";
/** How a course's parts and their sessions are ordered (P3-37); remembered in this browser. */
type Inside = "oldest" | "newest" | "most" | "least";
const INSIDE_KEY = "study-course-sort";
const loadInside = (): Inside => {
  try {
    const v = localStorage.getItem(INSIDE_KEY);
    return v === "newest" || v === "most" || v === "least" ? v : "oldest";
  } catch {
    return "oldest";
  }
};
/** Orders by time spent or by date, either way. */
function ordered<T>(list: T[], how: Inside, mins: (x: T) => number, at: (x: T) => number): T[] {
  const by = { most: (a: T, b: T) => mins(b) - mins(a), least: (a: T, b: T) => mins(a) - mins(b), newest: (a: T, b: T) => at(b) - at(a), oldest: (a: T, b: T) => at(a) - at(b) }[how];
  return [...list].sort(by);
}

const PAGE = 20;
const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${pad(m % 60)}m` : `${m}m`);

/** Groups finished sessions by course, then by part (parts in the order they were first studied). */
export function byCourse(sessions: StudySession[], noCourse: string): Course[] {
  const courses = new Map<string, Course>();
  for (const s of sessions) {
    if (!s.endedAt) continue;
    const key = s.course.trim();
    const at = new Date(s.startedAt).getTime();
    const m = studyMins(s);
    let c = courses.get(key);
    if (!c) courses.set(key, (c = { key, name: key || noCourse, mins: 0, sessions: 0, last: 0, parts: [], general: null }));
    c.mins += m; c.sessions++; c.last = Math.max(c.last, at);
    const partName = s.part.trim();
    let p = partName ? c.parts.find((x) => x.name === partName) : c.general;
    if (!p) {
      p = { name: partName, mins: 0, sessions: 0, first: at, last: at, items: [] };
      if (partName) c.parts.push(p); else c.general = p;
    }
    p.mins += m; p.sessions++; p.first = Math.min(p.first, at); p.last = Math.max(p.last, at);
    p.items.push(s);
  }
  const list = [...courses.values()];
  for (const c of list) c.parts.sort((a, b) => a.first - b.first);
  return list;
}

export default function CourseView({ sessions, finished, onMark, onStudy, onEdit }: {
  sessions: StudySession[];
  /** "course\npart" for every part marked finished */
  finished: Set<string>;
  onMark: (course: string, part: string, done: boolean) => void;
  onStudy: (course: string, part: string) => void;
  /** opens a session in the edit form (P3-34) */
  onEdit: (s: StudySession) => void;
}) {
  const { t } = useTranslation();
  const noCourse = t("study.noCourse");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [limit, setLimit] = useState(PAGE);
  const courses = useMemo(() => byCourse(sessions, noCourse), [sessions, noCourse]);
  const day = (ms: number) => new Date(ms).toLocaleDateString(dateLocale(), { day: "numeric", month: "short" });
  const doneIn = (c: Course) => c.parts.filter((p) => finished.has(`${c.key}\n${p.name}`)).length;

  const open = openKey === null ? null : courses.find((c) => c.key === openKey);
  if (open) return <CoursePage c={open} finished={finished} onMark={onMark} onStudy={onStudy} onEdit={onEdit} onBack={() => setOpenKey(null)} day={day} />;
  if (!courses.length) return <div className="empty">{t("study.none")}</div>;

  const q = query.trim().toLowerCase();
  const list = courses
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.parts.some((p) => p.name.toLowerCase().includes(q)))
    .sort((a, b) => (sort === "time" ? b.mins - a.mins : sort === "name" ? a.name.localeCompare(b.name) : b.last - a.last));
  const shown = list.slice(0, limit);

  return (
    <>
      <div className="row course-tools">
        <input type="search" className="grow" placeholder={t("study.searchCourses")} aria-label={t("study.searchCourses")} value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("study.sortBy")}>
          <option value="recent">{t("study.sortRecent")}</option>
          <option value="time">{t("study.sortTime")}</option>
          <option value="name">{t("study.sortName")}</option>
        </select>
      </div>
      <ul className="course-list">
        {shown.map((c) => {
          const done = doneIn(c);
          return (
            <li key={c.key}>
              <button type="button" className="course-row" onClick={() => setOpenKey(c.key)} aria-label={t("study.openCourse", { name: c.name })}>
                <span className="course-main">
                  <b>{c.name}</b>
                  {c.parts.length > 0 && <span className="bar thin" aria-hidden="true"><span style={{ width: `${(done / c.parts.length) * 100}%` }} /></span>}
                  <span className="muted tiny">{c.parts.length > 0 ? `${t("study.partsShort", { done, total: c.parts.length })} · ` : ""}{day(c.last)}</span>
                </span>
                <span className="chip">{fmt(c.mins)}</span>
                <span className="course-go" aria-hidden="true">›</span>
              </button>
            </li>
          );
        })}
        {!list.length && <li className="empty">{t("study.noCourseMatch")}</li>}
      </ul>
      {list.length > shown.length && <button type="button" className="ghost" onClick={() => setLimit(limit + PAGE)}>{t("study.showMoreCourses", { n: list.length - shown.length })}</button>}
    </>
  );
}

/** One course: its total, then each part with its time and a big check for "finished". */
function CoursePage({ c, finished, onMark, onStudy, onEdit, onBack, day }: {
  c: Course; finished: Set<string>; onMark: (course: string, part: string, done: boolean) => void; onStudy: (course: string, part: string) => void; onEdit: (s: StudySession) => void; onBack: () => void; day: (ms: number) => string;
}) {
  const { t } = useTranslation();
  const [inside, setInside] = useState<Inside>(loadInside);
  const pickInside = (v: Inside) => { setInside(v); try { localStorage.setItem(INSIDE_KEY, v); } catch { /* only not remembered */ } };
  // every session of a part, always shown (owner: the Edit button must always be there), with its full date and time
  const full = (at: string) => new Date(at).toLocaleString(dateLocale(), { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const clock = (at: string) => new Date(at).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" });
  const span = (s: StudySession) => {
    if (!s.endedAt) return full(s.startedAt);
    const sameDay = new Date(s.startedAt).toDateString() === new Date(s.endedAt).toDateString();
    return `${full(s.startedAt)} → ${sameDay ? clock(s.endedAt) : full(s.endedAt)}`;
  };
  const sessionsOf = (p: Part) => (
    <ul className="part-sessions">
      {ordered(p.items, inside, studyMins, (s) => new Date(s.startedAt).getTime()).map((s) => (
        <li key={s.id}>
          <span className="grow">{span(s)}</span>
          <span className="chip">{fmt(studyMins(s))}</span>
          <button type="button" className="ghost tiny-btn" onClick={() => onEdit(s)}>✏️ {t("study.edit")}</button>
        </li>
      ))}
    </ul>
  );
  const done = c.parts.filter((p) => finished.has(`${c.key}\n${p.name}`)).length;
  return (
    <section className="card course-card">
      <button type="button" className="ghost" onClick={onBack}>{t("study.backToCourses")}</button>
      <div className="row" style={{ justifyContent: "space-between", marginTop: "var(--s-2)" }}>
        <h2>{c.name}</h2>
        <span className="chip">{fmt(c.mins)}</span>
      </div>
      <p className="muted tiny">{t("study.sessionsN", { n: c.sessions })} · {t("study.lastStudied", { date: day(c.last) })}</p>
      {c.parts.length > 0 && (
        <>
          <b>{done === c.parts.length ? t("study.allDone") : t("study.partsDone", { done, total: c.parts.length })}</b>
          <div className="bar" aria-hidden="true"><div style={{ width: `${(done / c.parts.length) * 100}%` }} /></div>
        </>
      )}
      <label className="row course-sort">{t("study.sortBy")}
        <select value={inside} onChange={(e) => pickInside(e.target.value as Inside)}>
          <option value="oldest">{t("study.sortOldest")}</option>
          <option value="newest">{t("study.sortNewest")}</option>
          <option value="most">{t("study.sortMost")}</option>
          <option value="least">{t("study.sortLeast")}</option>
        </select>
      </label>
      <ul className="part-list">
        {ordered(c.parts, inside, (p) => p.mins, (p) => (inside === "newest" ? p.last : p.first)).map((p) => {
          const isDone = finished.has(`${c.key}\n${p.name}`);
          const label = isDone ? t("study.markNotDone", { part: p.name }) : t("study.markDone", { part: p.name });
          return (
            <li key={p.name} className={"part-item" + (isDone ? " done" : "")}>
              <div className="part-line">
              <button type="button" className={"part-check" + (isDone ? " on" : "")} aria-pressed={isDone} aria-label={label} title={label} onClick={() => onMark(c.key, p.name, !isDone)}>{isDone ? "✓" : ""}</button>
              <span className="grow">
                <b>{p.name}</b>
                <span className="muted tiny"> · {t("study.sessionsN", { n: p.sessions })} · {day(p.last)}</span>
              </span>
              <span className="chip">{fmt(p.mins)}</span>
              {!isDone && <button type="button" className="ghost tiny-btn" onClick={() => onStudy(c.key, p.name)}>{t("study.studyPart")}</button>}
              </div>
              {sessionsOf(p)}
            </li>
          );
        })}
        {c.general && (
          <li className="part-item general">
            <div className="part-line">
            <span className="part-check placeholder" aria-hidden="true" />
            <span className="grow"><span>{t("study.noPart")}</span><span className="muted tiny"> · {t("study.sessionsN", { n: c.general.sessions })}</span></span>
            <span className="chip">{fmt(c.general.mins)}</span>
            </div>
            {sessionsOf(c.general)}
          </li>
        )}
      </ul>
      {!c.parts.length && <p className="muted tiny">{t("study.noParts")}</p>}
    </section>
  );
}

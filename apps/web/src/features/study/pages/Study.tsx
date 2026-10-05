import { useEffect, useMemo, useState } from "react";
import { dateLocale } from "../../../i18n/locale.ts";
import { useTranslation } from "react-i18next";
import FocusTimer from "../../../components/FocusTimer.tsx";
import More from "../../../components/More.tsx";
import { Tabs, useHashTab } from "../../../components/Tabs.tsx";
import { useNavigate } from "@tanstack/react-router";
import { api, studyMins, studySecs } from "../../../api.ts";
import { useApiChange } from "../../../api/hooks.ts";
import { useToast } from "../../../App.tsx";
import type { PostIdea, StudySession } from "../../../types.ts";
import { useMarkPart, useStudyChange, useStudyParts, useStudySessions } from "../api.ts";
import CourseView from "../components/CourseView.tsx";

/** What the course / part / notes fields edit. */
type StudyFields = { course: string; part: string; notes: string };
/** A saved session being edited. `orig` holds the times as they were, to send only what changed. */
/** A session's times as the form shows them (P3-33): one day, a start and an end time, minutes of break. */
type Times = { day: string; start: string; end: string; breakMins: number | string };
type Editing = StudySession & Times & { orig: Times };

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** The form's fields for a session from `from` to `to`. */
const timesOf = (from: string | number, to: string | number | null, breakMins: number | string = ""): Times => {
  const a = new Date(from), b = new Date(to ?? from);
  return { day: dayOf(a), start: timeOf(a), end: timeOf(b), breakMins };
};
/** The real start and end: on the chosen day; an end earlier than the start is the next day. */
const rangeOf = (v: Times) => {
  const s = new Date(`${v.day}T${v.start}`), e = new Date(`${v.day}T${v.end}`);
  if (e <= s) e.setDate(e.getDate() + 1);
  return { s, e, nextDay: e.getDate() !== s.getDate() };
};
const sameTimes = (a: Times, b: Times) => a.day === b.day && a.start === b.start && a.end === b.end;
const mins = studyMins; // study time only, breaks are excluded
const fmt = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${pad(m % 60)}m` : `${m}m`);
const clock = (d: string | null) => new Date(d ?? 0).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dayKey = (d: string | number) => new Date(d).toDateString();

function startOfWeek() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d;
}

// Must live outside Study(): Study re-renders every second for the timer, and a component
// defined inside it would be remounted each time, dropping focus from the inputs.
function CourseSelect({ value, onChange, courses }: { value: string; onChange: (course: string) => void; courses: string[] }) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const options = value && !courses.includes(value) ? [...courses, value] : courses;

  const confirm = () => {
    if (name.trim()) onChange(name.trim());
    setName("");
    setAdding(false);
  };

  if (adding)
    return (
      <div className="row grow">
        <input className="grow" autoFocus placeholder={t("study.newCourse")} value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") confirm(); if (e.key === "Escape") setAdding(false); }} />
        <button className="primary" disabled={!name.trim()} onClick={confirm}>{t("study.add")}</button>
        <button className="ghost" onClick={() => setAdding(false)}>{t("study.cancel")}</button>
      </div>
    );
  return (
    <div className="row grow" style={{ flexWrap: "nowrap" }}>
      <select className="grow" style={{ width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("study.chooseCourse")}</option>
        {options.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <button title={t("study.addCourse")} aria-label={t("study.addCourse")} onClick={() => setAdding(true)}>+</button>
    </div>
  );
}

/** Day, from, to and break, with the study time it makes (P3-33: no more two full date-and-time fields to keep in step). */
function TimeFields<T extends Times>({ v, set }: { v: T; set: (v: T) => void }) {
  const { t } = useTranslation();
  const r = v.day && v.start && v.end ? rangeOf(v) : null;
  const valid = r && !Number.isNaN(r.s.getTime()) && !Number.isNaN(r.e.getTime());
  const studyMinutes = valid ? Math.max(0, Math.round((r.e.getTime() - r.s.getTime()) / 60000) - (Number(v.breakMins) || 0)) : 0;
  return (
    <>
      <div className="row" style={{ marginBottom: "var(--s-1)" }}>
        <label className="grow muted">{t("study.day")}<input type="date" value={v.day} onChange={(e) => set({ ...v, day: e.target.value })} /></label>
        <label className="muted">{t("study.from")}<input type="time" value={v.start} onChange={(e) => set({ ...v, start: e.target.value })} /></label>
        <label className="muted">{t("study.to")}<input type="time" value={v.end} onChange={(e) => set({ ...v, end: e.target.value })} /></label>
        <label className="muted">{t("study.breakMin")}<input type="number" min="0" style={{ width: 90 }} placeholder="0" value={v.breakMins} onChange={(e) => set({ ...v, breakMins: e.target.value })} /></label>
      </div>
      {valid && <p className="muted tiny" style={{ marginBottom: "var(--s-2)" }}>{t("study.lasts", { time: fmt(studyMinutes) })}{r.nextDay ? ` · ${t("study.endsNextDay")}` : ""}</p>}
      {valid && studyMinutes > 6 * 60 && <p className="break-note" role="alert">{t("study.longWarn", { time: fmt(studyMinutes) })}</p>}
    </>
  );
}

function Fields<T extends StudyFields>({ v, set, courses }: { v: T; set: (v: T) => void; courses: string[] }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="row">
        <CourseSelect value={v.course} courses={courses} onChange={(course) => set({ ...v, course })} />
        <input className="grow" placeholder={t("study.part")} value={v.part} onChange={(e) => set({ ...v, part: e.target.value })} />
      </div>
      <textarea style={{ minHeight: 70, marginTop: "var(--s-2)" }} placeholder={t("study.notes")} value={v.notes} onChange={(e) => set({ ...v, notes: e.target.value })} />
    </>
  );
}

export default function Study() {
  const toast = useToast();
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const sessions = useStudySessions().data ?? [];
  const [now, setNow] = useState(Date.now());
  const [form, setForm] = useState<StudyFields>({ course: "", part: "", notes: "" });
  const [manual, setManual] = useState<StudyFields & Times>({ course: "", part: "", notes: "", ...timesOf(Date.now() - 3600000, Date.now()) });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [ideas, setIdeas] = useState<Record<number, PostIdea[]>>({}); // post ideas per session id
  const [ideasFor, setIdeasFor] = useState<number | null>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const running = sessions.find((s) => !s.endedAt);
  const done = sessions.filter((s) => s.endedAt);

  // when a running session appears (start or page reload), load its saved details into the form
  useEffect(() => {
    if (running) setForm({ course: running.course, part: running.part, notes: running.notes });
  }, [running?.id]);

  // While studying, save course / part / notes a second after you stop typing, so a refresh or a crash never loses them
  useEffect(() => {
    if (!running) return;
    if (form.course === running.course && form.part === running.part && form.notes === running.notes) return;
    const t = setTimeout(() => { api.patch(`/study/${running.id}`, form).catch(() => {}); }, 1000);
    return () => clearTimeout(t);
  }, [form, running?.id]);

  const stats = useMemo(() => {
    const today = dayKey(now), week = startOfWeek().getTime();
    let t = 0, w = 0, all = 0;
    for (const s of done) {
      const m = mins(s);
      all += m;
      if (dayKey(s.startedAt) === today) t += m;
      if (new Date(s.startedAt).getTime() >= week) w += m;
    }
    return { t, w, all };
  }, [sessions]);

  // the log in two views (P3-32): by course (parts, time, what's finished) or day by day
  const views = [{ id: "courses", label: t("study.tabCourses"), icon: "📚", hint: t("study.coursesHint") }, { id: "days", label: t("study.tabDays"), icon: "📅", hint: t("study.daysHint") }];
  const [view, setView] = useHashTab(views, "courses");
  const finishedParts = useStudyParts().data ?? [];
  const finished = useMemo(() => new Set(finishedParts.map((p) => `${p.course}\n${p.part}`)), [finishedParts]);
  const markPart = useMarkPart();

  const courses = [...new Set(sessions.map((s) => s.course).filter(Boolean))];

  // each change reloads the sessions (and waits for them) before its toast; a refusal shows its reason instead
  const startChange = useStudyChange((f: StudyFields) => api.post("/study", f));
  const pauseChange = useStudyChange(async ({ id, f }: { id: number; f: StudyFields }) => {
    await api.patch(`/study/${id}`, f); // keep what you typed safe
    await api.post(`/study/${id}/pause`);
  });
  const resumeChange = useStudyChange((id: number) => api.post(`/study/${id}/resume`));
  const stopChange = useStudyChange(async ({ id, f }: { id: number; f: StudyFields }) => {
    await api.patch(`/study/${id}`, f);
    await api.post(`/study/${id}/stop`);
  });
  const addChange = useStudyChange((body: Parameters<typeof api.post<"/study">>[1]) => api.post("/study", body));
  const editChange = useStudyChange(({ id, body }: { id: number; body: StudyFields & { startedAt?: string; endedAt?: string; breakMins?: number } }) => api.patch(`/study/${id}`, body));
  const continueChange = useStudyChange((id: number) => api.post(`/study/${id}/continue`));
  const deleteChange = useStudyChange((id: number) => api.del(`/study/${id}`));

  const start = () => startChange.mutate(form, { onSuccess: () => toast(t("study.tStarted")) });
  const pause = () => {
    if (!running) return;
    pauseChange.mutate({ id: running.id, f: form }, { onSuccess: () => toast(t("study.tBreak")) });
  };
  const resume = () => {
    if (!running) return;
    resumeChange.mutate(running.id, { onSuccess: () => toast(t("study.tBack")) });
  };
  const stop = () => {
    if (!running) return;
    const wasPaused = !!running.pausedAt;
    // the reload is awaited first, so the auto-save can never overwrite the stopped session with an empty form
    stopChange.mutate({ id: running.id, f: form }, {
      onSuccess: () => {
        setForm({ course: "", part: "", notes: "" });
        toast(wasPaused ? t("study.tSavedBreak") : t("study.tSaved"));
      },
    });
  };
  const addManual = () =>
    addChange.mutate({
      course: manual.course, part: manual.part, notes: manual.notes,
      startedAt: rangeOf(manual).s.toISOString(), endedAt: rangeOf(manual).e.toISOString(),
      breakMins: Number(manual.breakMins) || 0,
    }, {
      onSuccess: () => {
        setManual({ ...manual, part: "", notes: "", breakMins: "" });
        toast(t("study.tAdded"));
      },
    });
  const saveEdit = () => {
    if (!editing) return;
    const o = editing.orig;
    const body: StudyFields & { startedAt?: string; endedAt?: string; breakMins?: number } = { course: editing.course, part: editing.part, notes: editing.notes };
    if (!sameTimes(editing, o)) {
      const { s, e } = rangeOf(editing);
      body.startedAt = s.toISOString();
      body.endedAt = e.toISOString();
    }
    if (String(editing.breakMins) !== String(o.breakMins)) body.breakMins = Number(editing.breakMins) || 0;
    editChange.mutate({ id: editing.id, body }, { onSuccess: () => setEditing(null) });
  };
  // Undo an accidental stop: the session reopens and the time you were away counts as a break
  const continueSession = (s: StudySession) =>
    continueChange.mutate(s.id, {
      onSuccess: () => {
        toast(t("study.tContinue"));
        window.scrollTo({ top: 0, behavior: "smooth" });
      },
    });
  // For older sessions: start a fresh one for the same part
  const studyAgain = (s: Pick<StudySession, "course" | "part">) => {
    if (running) { window.scrollTo({ top: 0, behavior: "smooth" }); return; } // (one session at a time)
    setForm({ course: s.course, part: s.part, notes: "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast(t("study.tAgain"));
  };
  const ideasChange = useApiChange("post", "/ai/post-ideas");
  const ideaBusy = ideasChange.isPending ? ideasFor : null;
  const getIdeas = (s: StudySession) => {
    setIdeasFor(s.id);
    ideasChange.mutate({ course: s.course, part: s.part, notes: s.notes }, { onSuccess: (out) => setIdeas((m) => ({ ...m, [s.id]: out.ideas })) });
  };
  const takeIdea = async (idea: PostIdea) => {
    const p = await api.post("/posts", { thought: idea.thought });
    nav({ to: "/posts/$id", params: { id: String(p.id) } });
  };
  const remove = (s: StudySession) => { if (confirm(t("study.deleteAsk"))) deleteChange.mutate(s.id); };
  const toPost = async (s: StudySession) => {
    const thought = `${[s.course, s.part].filter(Boolean).join(" - ")}\n\n${s.notes}`.trim();
    const p = await api.post("/posts", { thought });
    nav({ to: "/posts/$id", params: { id: String(p.id) } });
  };

  const days: { k: string; label: string; items: StudySession[] }[] = [];
  for (const s of done) {
    const k = dayKey(s.startedAt);
    let g = days.find((d) => d.k === k);
    if (!g) days.push((g = { k, label: new Date(s.startedAt).toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "short" }), items: [] }));
    g.items.push(s);
  }

  const paused = !!running?.pausedAt;
  const activeSecs = running ? studySecs(running, now) : 0; // study time so far, breaks excluded
  const elapsed = Math.floor(activeSecs / 60);
  const secs = activeSecs % 60;
  const thisBreak = running?.pausedAt ? Math.max(0, Math.floor((now - new Date(running.pausedAt).getTime()) / 1000)) : 0; // = paused
  const breakTotalMins = running ? Math.round(((running.breakMs || 0) + thisBreak * 1000) / 60000) : 0;

  return (
    <>
      <h1>{t("study.title")}</h1>
      <p className="sub">{t("study.sub")}</p>

      <div className="stats">
        {([[t("study.today"), fmt(stats.t)], [t("study.week"), fmt(stats.w)], [t("study.total"), fmt(stats.all)], [t("study.sessions"), done.length]] as [string, string | number][]).map(([l, v]) => (
          <div className="card stat" key={l}><div className="muted">{l}</div><div className="big-num">{v}</div></div>
        ))}
      </div>

      <FocusTimer />

      <div className="card">
        <h2>{running ? t("study.studying") : t("study.startSession")}</h2>
        {running ? (
          <>
            <div className={"timer" + (paused ? " paused" : "")}>{pad(Math.floor(elapsed / 60))}:{pad(elapsed % 60)}:{pad(secs)}</div>
            {paused ? (
              <p className="break-note">{t("study.onBreak", { time: `${pad(Math.floor(thisBreak / 60))}:${pad(thisBreak % 60)}` })}</p>
            ) : (
              <p className="muted">{t("study.started", { time: clock(running.startedAt) })}</p>
            )}
            {breakTotalMins > 0 && <p className="muted">{t("study.breaksSoFar", { time: fmt(breakTotalMins) })}</p>}
            <Fields courses={courses} v={form} set={setForm} />
            <div className="row" style={{ marginTop: "var(--s-3)" }}>
              {paused
                ? <button className="primary big" onClick={resume}>{t("study.resume")}</button>
                : <button className="big" onClick={pause}>{t("study.takeBreak")}</button>}
              <button className={paused ? "big" : "primary big"} onClick={stop}>{t("study.stopSave")}</button>
            </div>
          </>
        ) : (
          <>
            <Fields courses={courses} v={form} set={setForm} />
            <button className="primary big" style={{ marginTop: "var(--s-3)" }} onClick={start}>{t("study.startTimer")}</button>
          </>
        )}
      </div>

      <div className="card plain-more">
        <More label={t("study.forgot")}>
        <p className="muted">{t("study.realTimes")}</p>
        <TimeFields v={manual} set={setManual} />
        <Fields courses={courses} v={manual} set={setManual} />
        <button className="primary" style={{ marginTop: "var(--s-3)" }} onClick={addManual}>{t("study.addSession")}</button>
        </More>
      </div>

      <h2 style={{ marginTop: "var(--s-5)" }}>{t("study.log")}</h2>
      <Tabs label={t("study.tabsLabel")} tabs={views} value={view} onChange={setView}>
      {view === "courses" && (
        <CourseView sessions={done} finished={finished}
          onMark={(course, part, isDone) => markPart.mutate({ course, part, done: isDone })}
          onStudy={(course, part) => studyAgain({ course, part })}
          onEdit={(s) => {
            // (P3-34) edit a session from its course: the day view opens on it, in edit mode
            const v = timesOf(s.startedAt, s.endedAt, Math.round(s.breakMs / 60000) || "");
            setEditing({ ...s, ...v, orig: v });
            setView("days");
            setTimeout(() => document.getElementById(`session-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
          }} />
      )}
      {view === "days" && days.length === 0 && <div className="empty">{t("study.none")}</div>}
      {view === "days" && days.map((d) => (
        <div className="card" key={d.k}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>{d.label}</h2>
            <span className="chip">{fmt(d.items.reduce((a, s) => a + mins(s), 0))}</span>
          </div>
          {d.items.map((s) => (
            <div className="item" key={s.id} id={`session-${s.id}`}>
              {editing?.id === s.id ? (
                <div className="grow">
                  <TimeFields v={editing} set={setEditing} />
                  <Fields courses={courses} v={editing} set={(v) => setEditing({ ...editing, ...v })} />
                  <p className="muted tiny">{t("study.editRule")}</p>
                  <div className="row" style={{ marginTop: "var(--s-2)" }}>
                    <button className="primary" onClick={saveEdit}>{t("study.save")}</button>
                    <button className="ghost" onClick={() => setEditing(null)}>{t("study.cancel")}</button>
                  </div>
                </div>
              ) : (
                <div className="grow">
                  <div className="row">
                    <b>{clock(s.startedAt)} → {clock(s.endedAt)}</b>
                    <span className="chip">{fmt(mins(s))}</span>
                    {s.breakMs > 0 && <span className="muted" title={t("study.notCounted")}>{t("study.breakChip", { time: fmt(Math.round(s.breakMs / 60000)) })}</span>}
                    {s.course && <span>{s.course}</span>}
                    {s.part && <span className="muted">· {s.part}</span>}
                  </div>
                  {s.notes && <div className="pre" style={{ marginTop: "var(--s-1)" }}>{s.notes}</div>}
                  {ideas[s.id] && (
                    <div className="refined">
                      {(ideas[s.id] ?? []).map((i, n) => (
                        <div key={n} className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start", marginBottom: "var(--s-2)" }}>
                          <div className="grow"><b>{i.angle}</b><div className="muted pre">{i.thought}</div></div>
                          <button className="primary" onClick={() => takeIdea(i)}>{t("study.useThis")}</button>
                        </div>
                      ))}
                      <button className="ghost" onClick={() => setIdeas((m) => { const c = { ...m }; delete c[s.id]; return c; })}>{t("study.hide")}</button>
                    </div>
                  )}
                  <div className="row" style={{ marginTop: "var(--s-1)" }}>
                    {!running && now - new Date(s.endedAt ?? 0).getTime() <= 6 * 3600 * 1000 && (
                      <button className="ghost" onClick={() => continueSession(s)} title={t("study.continueHint")}>{t("study.continue")}</button>
                    )}
                    {!running && now - new Date(s.endedAt ?? 0).getTime() > 6 * 3600 * 1000 && (
                      <button className="ghost" onClick={() => studyAgain(s)} title={t("study.againHint")}>{t("study.again")}</button>
                    )}
                    <button className="ghost" onClick={() => {
                      const v = timesOf(s.startedAt, s.endedAt, Math.round(s.breakMs / 60000) || "");
                      setEditing({ ...s, ...v, orig: v });
                    }}>✏️ {t("study.edit")}</button>
                    <More label={t("study.more")} className="inline">
                    <button className="ghost" disabled={!s.notes.trim()} onClick={() => toPost(s)}>{t("study.toPost")}</button>
                    <button className="ghost" disabled={s.notes.trim().length < 15 || ideaBusy === s.id} onClick={() => getIdeas(s)} title={t("study.ideasHint")}>
                      {ideaBusy === s.id ? t("study.thinking") : t("study.ideas")}
                    </button>
                    <button className="ghost" onClick={() => remove(s)}>{t("study.delete")}</button>
                    </More>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
      </Tabs>
    </>
  );
}

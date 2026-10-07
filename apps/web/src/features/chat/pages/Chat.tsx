import i18next from "i18next";
import { useTranslation } from "react-i18next";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useDeleteThreads, useOpenThread, useRenameThread, useSendChat, useThreads } from "../api.ts";
import { useToast } from "../../../App.tsx";
import Icon from "../../../components/Icon.tsx";
import { useAiReady } from "../../../components/SetupNotice.tsx";
import type { ChatMessage, ChatReply, ChatThread } from "../../../types.ts";

/** A message on screen. One being sent has a temporary id and no date yet. */
type Msg = Pick<ChatMessage, "id" | "role" | "content">;

// (in the chosen language: a starter is sent to the AI as written)
const STARTERS = () => (["s1", "s2", "s3", "s4", "s5", "s6"] as const).map((k) => i18next.t(`chat.${k}`));

function SupportCard({ onClose }: { onClose?: () => void }) {
  return (
    <div className="support card" role="region" aria-label={i18next.t("chat.urgentSupport")}>
      <div className="row between">
        <h2>{i18next.t("chat.ifYouMightHurt")}</h2>
        {onClose && <button className="ghost icon-btn" onClick={onClose} aria-label={i18next.t("chat.close")}>✕</button>}
      </div>
      <p>{i18next.t("chat.pleaseReachOutTo")}</p>
      <ul>
        <li><b>{i18next.t("chat.lebanon")}</b> {i18next.t("chat.theNationalLifeline")} <a href="tel:1564"><b>1564</b></a>{i18next.t("chat.freeAndConfidentialFrom")}</li>
        <li>{i18next.t("chat.yourLocal")} <b>{i18next.t("chat.emergencyNumber")}</b> {i18next.t("chat.ifYouReIn")}</li>
        <li>{i18next.t("chat.someoneYouTrustA")}</li>
      </ul>
      <p className="muted tiny">{i18next.t("chat.checkTheCurrentHours")}</p>
    </div>
  );
}

// The AI writes a little Markdown (bold, lists). Shown as real bold and lists instead of ** and - (built as elements,
// never as HTML, so nothing in a reply can run).
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g).filter(Boolean).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.length > 2 && ((part[0] === "*" && part.endsWith("*")) || (part[0] === "_" && part.endsWith("_")))) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}
function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = () => { if (para.length) out.push(<p key={out.length}>{para.flatMap((l, i) => (i ? [<br key={i} />, ...inline(l)] : inline(l)))}</p>); para = []; };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((it, i) => <li key={i}>{inline(it)}</li>);
    out.push(list.ordered ? <ol key={out.length}>{items}</ol> : <ul key={out.length}>{items}</ul>);
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const head = /^#{1,4}\s+(.*)$/.exec(line);
    if (bullet || num) {
      flushPara();
      const ordered = !!num;
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? num)?.[1] ?? "");
    } else if (!line.trim()) { flushPara(); flushList(); }
    else if (head) { flushPara(); flushList(); out.push(<p key={out.length}><strong>{inline(head[1] ?? "")}</strong></p>); }
    else { flushList(); para.push(line); }
  }
  flushPara(); flushList();
  return <>{out}</>;
}

// A temporary chat only ever lives in memory: it survives moving between pages, but not closing or reloading the tab.
let TEMP: Msg[] = [];

const daysAgo = (d: string) => {
  const t = new Date(d), n = new Date();
  n.setHours(0, 0, 0, 0);
  return Math.floor((n.getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 864e5);
};
// the list's groups: today, yesterday, this week, then one per month, so old chats are easy to find
const groupLabel = (d: string) => {
  const days = daysAgo(d);
  if (days <= 0) return i18next.t("chat.today");
  if (days === 1) return i18next.t("chat.yesterday");
  if (days < 7) return i18next.t("chat.thisWeek");
  const t = new Date(d);
  return new Intl.DateTimeFormat(i18next.language, { month: "long", ...(t.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }).format(t);
};
// when, beside each chat: the time today, the weekday this week, else the date
const when = (d: string) => {
  const days = daysAgo(d), t = new Date(d);
  const f = days <= 0 ? { hour: "numeric", minute: "2-digit" } : days < 7 ? { weekday: "short" } : { day: "numeric", month: "short" };
  return new Intl.DateTimeFormat(i18next.language, f as Intl.DateTimeFormatOptions).format(t);
};

type HistoryProps = {
  threads: ChatThread[]; activeId: number | null; mode: string;
  onOpen: (id: number) => void; onRename: (id: number, title: string) => void; onDelete: (id: number) => void; onDeleteAll: () => void;
};
function History({ threads, activeId, mode, onOpen, onRename, onDelete, onDeleteAll }: HistoryProps) {
  const [editing, setEditing] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [confirm, setConfirm] = useState<number | "all" | null>(null); // a thread id, or "all"
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? threads.filter((t) => t.title.toLowerCase().includes(q)) : threads;
  const groups: { label: string; items: ChatThread[] }[] = [];
  for (const t of shown) {
    const l = groupLabel(t.updatedAt);
    let g = groups.find((x) => x.label === l);
    if (!g) { g = { label: l, items: [] }; groups.push(g); }
    g.items.push(t);
  }
  const commit = () => { const id = editing; setEditing(null); if (id !== null && title.trim()) onRename(id, title.trim()); };

  return (
    <>
      {threads.length > 4 && (
        <label className="ch-search">
          <Icon name="search" size={16} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={i18next.t("chat.searchChats")} aria-label={i18next.t("chat.searchChats")} />
        </label>
      )}
      <nav className="chat-history" aria-label={i18next.t("chat.savedChats")}>
        {threads.length === 0 && <p className="ch-none">{i18next.t("chat.yourSavedChatsWill")}</p>}
        {threads.length > 0 && shown.length === 0 && <p className="ch-none">{i18next.t("chat.noChatsMatch")}</p>}
        {groups.map((g) => (
          <section key={g.label} className="ch-group">
            <h3>{g.label}</h3>
            {g.items.map((t) => {
              const on = mode === "saved" && activeId === t.id;
              if (editing === t.id) return (
                <div key={t.id} className="ch-item editing">
                  <input autoFocus dir="auto" className="ch-edit" value={title} maxLength={80} aria-label={i18next.t("chat.chatName")} onChange={(e) => setTitle(e.target.value)} onBlur={commit}
                    onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(null); }} />
                </div>
              );
              if (confirm === t.id) return (
                <div key={t.id} className="ch-item confirming" role="group" aria-label={t.title}>
                  <span className="ch-ask">{i18next.t("chat.deleteThisChat")}</span>
                  <span className="ch-confirm">
                    <button className="danger-btn tiny-btn" onClick={() => { setConfirm(null); onDelete(t.id); }}>{i18next.t("chat.delete")}</button>
                    <button className="ghost tiny-btn" onClick={() => setConfirm(null)}>{i18next.t("chat.keep")}</button>
                  </span>
                </div>
              );
              return (
                <div key={t.id} className={"ch-item" + (on ? " on" : "")}>
                  <button className="ch-open" onClick={() => onOpen(t.id)} title={t.title} aria-current={on ? "page" : undefined}>
                    <span className="ch-title">{t.title}</span>
                    <span className="ch-when">{when(t.updatedAt)}</span>
                  </button>
                  <span className="ch-actions">
                    <button className="ghost ch-act" onClick={() => { setEditing(t.id); setTitle(t.title); }} aria-label={`${i18next.t("chat.rename")} ${t.title}`} title={i18next.t("chat.rename")}><Icon name="edit" size={15} /></button>
                    <button className="ghost ch-act danger" onClick={() => setConfirm(t.id)} aria-label={`${i18next.t("chat.delete")} ${t.title}`} title={i18next.t("chat.delete")}><Icon name="trash" size={15} /></button>
                  </span>
                </div>
              );
            })}
          </section>
        ))}
      </nav>
      {threads.length > 1 && !q && (
        <div className="ch-foot">
          {confirm === "all"
            ? <><button className="danger-btn tiny-btn" onClick={() => { setConfirm(null); onDeleteAll(); }}>{i18next.t("chat.deleteAllChats")}</button><button className="ghost tiny-btn" onClick={() => setConfirm(null)}>{i18next.t("chat.keepThem")}</button></>
            : <button className="ghost danger tiny-btn" onClick={() => setConfirm("all")}>{i18next.t("chat.deleteAllChats2")}</button>}
        </div>
      )}
    </>
  );
}

export default function Chat() {
  useTranslation(); // (re-renders this page when the language changes)
  const aiReady = useAiReady(); // (the note at the top says what to set up)
  const toast = useToast();
  const threads = useThreads().data ?? null;
  const sendChat = useSendChat();
  const openThread = useOpenThread();
  const renameThread = useRenameThread();
  const deleteThreads = useDeleteThreads();
  const [mode, setMode] = useState(TEMP.length ? "temp" : "saved");
  const [threadId, setThreadId] = useState<number | null>(null); // null = a new chat that has not been saved yet
  const [msgs, setMsgs] = useState<Msg[]>(TEMP.length ? TEMP : []);
  const [text, setText] = useState("");
  const [crisis, setCrisis] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showHistory, setShowHistory] = useState(false); // phones: the history slides in over the chat
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const temp = mode === "temp";

  const busy = sendChat.isPending;
  // keep the newest message in view (inside the chat only: the page itself does not jump)
  useEffect(() => { const el = log.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }, [msgs, busy]);
  useEffect(() => { if (temp) TEMP = msgs; }, [msgs, temp]);
  // the box grows with what you write, up to a few lines
  useEffect(() => { const el = box.current; if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; } }, [text]);
  useEffect(() => {
    if (!showHistory) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setShowHistory(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showHistory]);

  const reset = (m: string) => { setMode(m); setThreadId(null); setMsgs([]); TEMP = []; setCrisis(false); setShowHistory(false); box.current?.focus(); };
  const newChat = () => reset("saved");
  const newTemp = () => reset("temp");
  const open = (id: number) =>
    openThread.mutate(id, {
      onSuccess: (r) => { setMode("saved"); setThreadId(id); setMsgs(r.messages); TEMP = []; setCrisis(false); setShowHistory(false); },
    });

  // the message shows at once; if it fails it goes back into the box (the reason shows in a toast)
  const send = (t = text) => {
    const message = t.trim();
    if (!message || busy) return;
    setText("");
    const tmp: Msg = { id: `tmp${Date.now()}`, role: "user", content: message };
    const before = msgs;
    setMsgs((m) => [...m, tmp]);
    sendChat.mutate(temp ? { message, temporary: true, history: before.map(({ role, content }) => ({ role, content })) } : { message, threadId }, {
      onSuccess: (out: ChatReply) => {
        setMsgs((m) => [...m.filter((x) => x.id !== tmp.id), out.user, out.assistant]);
        if (out.thread) setThreadId(out.thread.id);
        if (out.crisis) setCrisis(true);
      },
      onError: () => { setMsgs((m) => m.filter((x) => x.id !== tmp.id)); setText(message); },
      onSettled: () => box.current?.focus(),
    });
  };

  const rename = (id: number, title: string) => renameThread.mutate({ id, title });
  const remove = (id: number) => deleteThreads.mutate(id, { onSuccess: () => { if (id === threadId) newChat(); } });
  const removeAll = () => deleteThreads.mutate(undefined, { onSuccess: () => { newChat(); toast(i18next.t("chat.allSavedChatsDeleted")); } });

  const current = threadId !== null ? threads?.find((t) => t.id === threadId) : undefined;
  const heading = temp ? i18next.t("chat.temporaryChat") : current?.title ?? i18next.t("chat.newChatTitle");

  return (
    <div className="chat-page">
      <header className="page-head">
        <div>
          <h1>{i18next.t("chat.talkItOut")}</h1>
          <p className="sub">{i18next.t("chat.aCalmPlaceTo")}</p>
        </div>
        <button className="ghost" onClick={() => setShowHelp(!showHelp)}>{i18next.t("chat.needUrgentHelp")}</button>
      </header>

      {(crisis || showHelp) && <SupportCard onClose={() => { setCrisis(false); setShowHelp(false); }} />}

      <div className="chat-layout">
        {showHistory && <div className="chat-scrim" onClick={() => setShowHistory(false)} aria-hidden="true" />}
        <aside className={"chat-side" + (showHistory ? " open" : "")} aria-label={i18next.t("chat.history")}>
          <div className="chat-side-top">
            <button className="primary chat-new" onClick={newChat}><Icon name="plus" size={18} /> {i18next.t("chat.newChatTitle")}</button>
            <button className="ghost chat-side-close" onClick={() => setShowHistory(false)} aria-label={i18next.t("chat.close")}><Icon name="close" size={18} /></button>
          </div>
          <button className={"chat-temp" + (temp ? " on" : "")} onClick={newTemp} aria-pressed={temp} title={i18next.t("chat.nothingIsSavedIt")}>
            <Icon name="eyeoff" size={17} /> {i18next.t("chat.temporaryChat")}
          </button>
          {threads === null ? <p className="ch-none">{i18next.t("chat.loading")}</p> : <History threads={threads} activeId={threadId} mode={mode} onOpen={open} onRename={rename} onDelete={remove} onDeleteAll={removeAll} />}
        </aside>

        <section className={"chat-main" + (temp ? " is-temp" : "")} aria-label={heading}>
          <div className="chat-head">
            <button className="ghost chat-hist-btn" onClick={() => setShowHistory(true)} aria-expanded={showHistory}>
              <Icon name="sidebar" size={18} /> {i18next.t("chat.history")}
            </button>
            <h2 className="chat-title" title={heading}>{heading}</h2>
            {temp
              ? <span className="temp-badge" title={i18next.t("chat.temporaryChatNotSaved")}><Icon name="eyeoff" size={14} /> {i18next.t("chat.notSaved")}</span>
              : threadId !== null && <span className="chat-saved">{i18next.t("chat.savedAutomatically")}</span>}
          </div>

          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must take focus so the keyboard can scroll it (WCAG 2.1.1, axe scrollable-region-focusable) */}
          <div className="chat-log" ref={log} aria-live="polite" tabIndex={0} aria-label={heading}>
            {msgs.length === 0 && (
              <div className="chat-empty">
                <p className="chat-hello">{temp ? i18next.t("chat.offTheRecord") : i18next.t("chat.hiIMHere")}</p>
                <p className="muted">{temp ? i18next.t("chat.sayAnythingThisChat") : i18next.t("chat.tellMeWhatS")}</p>
                <div className="chat-starters">
                  {STARTERS().map((s) => <button key={s} className="chat-starter" onClick={() => send(s)} disabled={!aiReady || busy}>{s}</button>)}
                </div>
              </div>
            )}
            {msgs.map((m) => (
              <div key={m.id} className={"bubble-row " + m.role}>
                <div className={"msg " + m.role} dir="auto">{m.role === "assistant" ? <Rich text={m.content} /> : m.content}</div>
              </div>
            ))}
            {busy && <div className="bubble-row assistant"><div className="msg assistant typing" aria-label={i18next.t("chat.thinking")}><i /><i /><i /></div></div>}
          </div>

          <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <textarea ref={box} id="chat-text" rows={1} dir={text ? "auto" : undefined} placeholder={i18next.t("chat.writeHereEnterTo")} value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <button className="primary" disabled={!text.trim() || busy || !aiReady}>{i18next.t("chat.send")}</button>
          </form>
        </section>
      </div>
      <p className="chat-note">{i18next.t("chat.thisIsAnAi")}</p>
    </div>
  );
}

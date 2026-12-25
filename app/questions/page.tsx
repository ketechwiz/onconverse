"use client";
import { useState } from "react";
import { Check, MessageSquareReply, X } from "lucide-react";
import { TOPICS } from "@/lib/content";
import { useQs } from "@/lib/store";
import { CareTeamCard, SendToPhysician, useCareTeam } from "@/components/CareTeam";
import { supabase } from "@/lib/supabase/client";
const CATS = ["Diagnosis", "Procedure", "Tests and imaging", "Treatment", "Recovery", "School", "Daily life", "Emotional concerns"];
export default function Questions() {
  const [qs, setQs, ready] = useQs(); const team = useCareTeam(); const [text, setText] = useState(""); const [cat, setCat] = useState("Procedure"); const [topic, setTopic] = useState(TOPICS[0].id); const [busy, setBusy] = useState(false); const [f, setF] = useState("All"); const [showPrevious, setShowPrevious] = useState(false);
  if (!ready) return null;
  const t = TOPICS.find(x => x.id === topic)!; const add = (tx: string, c: string) => tx.trim() && !qs.some(q => q.text === tx) && setQs(a => [...a, { id: Math.random().toString(36).slice(2), text: tx.trim(), cat: c, answered: false }]);
  const clarify = async () => { setBusy(true); try { const r = await fetch("/api/clarify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }); setText((await r.json()).text); } catch {} setBusy(false); };
  const shown = qs.filter(q => !q.archived && (f === "All" || q.cat === f)); const previous = qs.filter(q => q.archived);
  const markSeen = async (id: string) => { const sb = supabase(); await sb?.from("care_questions").update({ seen_at: new Date().toISOString() }).eq("id", id); team.reload(); };
  return (<><div className="eyebrow">Question builder</div><h1>My questions</h1><p className="muted">Build a list to bring to your healthcare team{team.docs.length ? ", or send questions straight to your physician" : ""}. Onconverse helps with wording but does not answer personal medical questions.</p>
    <CareTeamCard />
    <div className="card"><h2>Add a question</h2><input type="text" value={text} onChange={e => setText(e.target.value)} placeholder="Write your own question…" aria-label="Your question" />
      <div className="chips" style={{ margin: "10px 0" }}>{CATS.map(c => <button key={c} className={"chip" + (cat === c ? " on" : "")} onClick={() => setCat(c)}>{c}</button>)}</div>
      <div className="row"><button className="btn" onClick={() => { add(text, cat); setText(""); }} disabled={!text.trim()}>Add</button><button className="btn alt" onClick={clarify} disabled={!text.trim() || busy}>{busy ? "Working…" : "Clarify my wording"}</button></div>
      <h3 style={{ marginTop: 18 }}>Suggested</h3><div className="chips">{TOPICS.map(x => <button key={x.id} className={"chip" + (topic === x.id ? " on" : "")} onClick={() => setTopic(x.id)}>{x.title}</button>)}</div>
      {t.questions.map(q => <p key={q}>{q} <button className="btn alt sm" disabled={qs.some(x => x.text === q)} onClick={() => add(q, cat)}>{qs.some(x => x.text === q) ? "Added" : "Add"}</button></p>)}</div>
    <div className="card" id="sheet"><h2>Appointment question sheet</h2><div className="chips" style={{ marginBottom: 10 }}>{["All", ...CATS].map(c => <button key={c} className={"chip" + (f === c ? " on" : "")} onClick={() => setF(c)}>{c}</button>)}</div>
      {!shown.length && <p className="muted">{qs.some(q => !q.archived) ? "No questions in this category." : "No active questions."}</p>}
      {shown.map(q => <div key={q.id} className="step" style={{ alignItems: "center" }}><input type="checkbox" checked={q.answered} onChange={() => setQs(a => a.map(x => x.id === q.id ? { ...x, answered: !x.answered } : x))} aria-label="Answered" /><span style={{ flex: 1, textDecoration: q.answered ? "line-through" : "none" }}>{q.text}<span className="tagl">{q.cat}</span></span><SendToPhysician text={q.text} docs={team.docs} onSent={team.reload} /><button className="btn alt sm" onClick={() => setQs(a => a.map(x => x.id === q.id ? { ...x, archived: true } : x))} aria-label="Hide question" title="Hide question"><X size={14} /></button></div>)}
      <div className="row"><button className="btn alt" onClick={() => window.print()}>Print sheet</button><button className="btn alt" onClick={() => navigator.clipboard?.writeText(shown.map((q, i) => `${i + 1}. ${q.text}`).join("\n"))}>Copy list</button></div>
      {previous.length > 0 && <><button className="btn alt sm" style={{ marginTop: 12 }} aria-expanded={showPrevious} aria-controls="previous-questions" onClick={() => setShowPrevious(open => !open)}>{showPrevious ? "Hide" : "See"} previous questions ({previous.length})</button>
        {showPrevious && <div id="previous-questions" aria-label="Previous questions">{previous.map(q => <div key={q.id} className="step" style={{ alignItems: "center" }}><span style={{ flex: 1, color: "var(--muted)" }}>{q.text}<span className="tagl">{q.cat}</span></span><button className="btn alt sm" onClick={() => setQs(a => a.map(x => x.id === q.id ? { ...x, archived: false } : x))}>Restore</button></div>)}</div>}
      </>}</div>
    {team.docs.length > 0 && <div className="card" id="sent-questions"><h2>Questions sent to your physician</h2><p className="muted">Waiting questions and answers from your connected physician, all in one place.</p>
      {!team.loaded ? <p className="muted">Loading…</p> : !team.qs.length ? <p className="muted">No questions sent yet.</p> : team.qs.map(q => <div key={q.id} className={"sentquestion" + (q.answer && !q.seen_at ? " unseen" : "")}>
        <div className="qahead"><p className="q">{q.question}</p>{q.answer && (q.seen_at
          ? <span className="ack"><Check size={13} />Acknowledged</span>
          : <button className="icon qaack" onClick={() => markSeen(q.id)} aria-label="Acknowledge this physician answer" title="Mark this answer as read and acknowledge it"><X size={16} /></button>)}</div>
        {q.answer ? <p className="a"><MessageSquareReply size={14} /> {q.answer}</p> : <p className="muted">Waiting for an answer.</p>}
        <div className="muted">Sent {new Date(q.created_at).toLocaleDateString()} · {q.answer ? `Answered ${q.answered_at ? new Date(q.answered_at).toLocaleDateString() : ""}` : "Waiting"}{q.seen_at ? ` · Read and acknowledged ${new Date(q.seen_at).toLocaleDateString()}` : ""}</div>
      </div>)}</div>}
  </>);
}

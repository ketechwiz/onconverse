"use client";
// One patient, for their physician: progress, what they're learning, signals, an assistant review, context on their profile,
// readings with read tracking, their questions, and their conversations.
import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Users } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { useAccount } from "@/lib/account";
import { flags, loadPatients, summarize, type Patient } from "@/lib/patients";
import { ensurePatientLogs } from "@/lib/patient-log-client";
import { formatId } from "@/lib/roles";
import { AiReview, Assignments, Chats, ContextEditor, Learned, PatientLogSummary, PatientLogs, PrivateNotes, Progress, Questions } from "@/components/PatientPanels";

export default function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params); const acct = useAccount(); const [p, setP] = useState<Patient | null | undefined>(undefined);
  const [logError, setLogError] = useState<string | null>(null);
  const [insightTab, setInsightTab] = useState<"reports" | "logs">("reports");
  const load = useCallback(async () => {
    const [x] = await loadPatients([id]); setP(x && x.publicId ? x : null);
    if (!x) return;
    const result = await ensurePatientLogs([id]); setLogError(result.error);
    if (result.created) { const [updated] = await loadPatients([id]); setP(updated && updated.publicId ? updated : null); }
  }, [id]);
  useEffect(() => { if (acct.physician) load(); }, [acct.physician, load]);
  const [family, setFamily] = useState<{ username: string | null; public_id: string | null }[]>([]);
  useEffect(() => { const sb = supabase(); if (!sb || !acct.physician) return; (async () => {
    const { data: l } = await sb.from("family_links").select("parent_id").eq("child_id", id); const ids = ((l ?? []) as { parent_id: string }[]).map(x => x.parent_id);
    const { data: ps } = ids.length ? await sb.from("profiles").select("username,public_id").in("user_id", ids) : { data: [] }; setFamily((ps ?? []) as typeof family); })(); }, [id, acct.physician]);
  const s = useMemo(() => (p ? summarize(p) : null), [p]); const f = useMemo(() => (p && s ? flags(p, s) : []), [p, s]);
  const latestCheckin = s ? [...s.checkins].sort((a, b) => b.ts.localeCompare(a.ts))[0] : undefined;
  const recentQuestions = p ? [...p.msgs].filter(m => m.role === "user").sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3) : [];
  const conversations = useMemo(() => new Map((p?.convs ?? []).map(c => [c.id, c])), [p]);
  if (!acct.loaded) return null;
  if (!acct.physician) return <p>Approved physician accounts only. <Link href="/account">Account</Link></p>;
  if (p === undefined) return <p className="muted">Loading…</p>;
  if (p === null || !s) return <><h1>Patient not found</h1><p>You can only see patients who accepted your request. <Link href="/physician">Back to my patients</Link></p></>;
  return (<><Link href="/physician" className="muted"><ArrowLeft size={14} /> My patients</Link>
    <div className="eyebrow">{p.type === "adult" ? "Adult patient" : `Patient, ages ${p.age ?? "?"}`} · ID {formatId(p.publicId)}</div><h1>{p.username ?? "Patient"}</h1>
    <div className="ptstats">
      <div><span>Last active</span><b>{s.lastActive ? new Date(s.lastActive).toLocaleDateString() : "–"}</b></div>
      <div><span>Conversations</span><b>{s.x.sessions}</b></div>
      <div><span>Questions asked</span><b>{s.questionsAsked}</b></div>
      <div><span>Waiting for you</span><b>{p.questions.filter(q => !q.answer).length}</b></div>
      <div><span>Readings read</span><b>{p.assignments.filter(a => a.status === "read").length}/{p.assignments.length}</b></div>
      <div><span>Latest worry check-in</span><b>{s.latest("worry") == null ? "–" : `${s.latest("worry")}/100`}</b></div>
      <div><span>Latest confusion check-in</span><b>{s.latest("confusion") == null ? "–" : `${s.latest("confusion")}/100`}</b></div>
      <div><span><Users size={12} /> Family</span><b className="small">{p.type === "adult" ? "Adult patient" : family.length ? family.map(x => `${x.username ?? "parent"} (${formatId(x.public_id)})`).join(", ") : "No parent connected"}</b></div>
    </div>
    <p className="muted patient-checkin-note">Self-reported check-ins, not clinical measures. Most recent: {latestCheckin ? new Date(latestCheckin.ts).toLocaleString() : "none recorded"}.</p>
    <div className="card"><h2>Recent patient messages</h2>
      {recentQuestions.length ? <div className="recent-activity">{recentQuestions.map(m => {
        const conversation = conversations.get(m.conversation_id ?? "");
        return <article className="recent-activity-item" key={m.id}>
          <div className="recent-activity-meta"><b>{conversation?.title || "Conversation"}</b><time dateTime={m.created_at}>{new Date(m.created_at).toLocaleString()}</time></div>
          <p>{m.content}</p>
        </article>;
      })}</div> : <p className="muted">No questions yet.</p>}
    </div>
    {f.length > 0 && <div className="card"><h2>Signals</h2><ul className="plain flags big">{f.map(x => <li key={x.text} className={x.level}>{x.level === "high" && <AlertTriangle size={14} />}{x.text}</li>)}</ul><p className="muted">Simple rules over the patient&apos;s check-ins and activity, not a clinical assessment.</p></div>}
    <Progress s={s} />
    <PatientLogSummary p={p} />
    <div className="rtabs" role="tablist" aria-label="Patient reports and logs">
      <button id="reports-tab" role="tab" aria-selected={insightTab === "reports"} aria-controls="reports-panel" className={insightTab === "reports" ? "on" : ""} onClick={() => setInsightTab("reports")}>Reports</button>
      <button id="logs-tab" role="tab" aria-selected={insightTab === "logs"} aria-controls="logs-panel" className={insightTab === "logs" ? "on" : ""} onClick={() => setInsightTab("logs")}>Patient Logs</button>
    </div>
    <div id="reports-panel" role="tabpanel" aria-labelledby="reports-tab" hidden={insightTab !== "reports"}><div className="dashgrid"><Learned s={s} /><AiReview p={p} s={s} /></div></div>
    <div id="logs-panel" role="tabpanel" aria-labelledby="logs-tab" hidden={insightTab !== "logs"}><PatientLogs p={p} /></div>
    {logError && <p className="banner" role="alert">Patient Logs could not be prepared: {logError}</p>}
    <ContextEditor patientId={p.id} kind="physician" mine={p.context.find(c => c.author_id === acct.user?.id)} others={p.context.filter(c => c.author_id !== acct.user?.id)} onSaved={load} />
    <PrivateNotes patientId={p.id} />
    <Assignments p={p} canSend onSent={load} />
    <Questions p={p} canAnswer onAnswered={load} />
    <Chats p={p} hiddenNote="No saved conversations yet." /></>);
}

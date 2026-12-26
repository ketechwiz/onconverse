"use client";
// Unanswered questions and patient acknowledgments for the physician's patients.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCheck } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { useAccount } from "@/lib/account";
import { formatId } from "@/lib/roles";
import type { CareQ } from "@/components/CareTeam";

export default function PhysicianQuestions() {
  const acct = useAccount(); const [qs, setQs] = useState<(CareQ & { who?: { username: string | null; public_id: string | null; age_band: string | null; account_type: string } })[] | null>(null); const [txt, setTxt] = useState<Record<string, string>>({}); const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => { const sb = supabase(); if (!sb) return; const { data } = await sb.from("care_questions").select("*").order("created_at", { ascending: false }).limit(300);
    const rows = (data ?? []) as CareQ[]; const ids = [...new Set(rows.map(r => r.patient_id))]; const { data: p } = ids.length ? await sb.from("profiles").select("user_id,username,public_id,age_band,account_type").in("user_id", ids) : { data: [] };
    setQs(rows.map(r => ({ ...r, who: ((p ?? []) as { user_id: string; username: string | null; public_id: string | null; age_band: string | null; account_type: string }[]).find(x => x.user_id === r.patient_id) }))); }, []);
  useEffect(() => { if (acct.physician) load(); }, [acct.physician, load]);
  if (!acct.physician) return <p>Approved physician accounts only.</p>;
  const unanswered = qs?.filter(q => !q.answer) ?? []; const acknowledged = qs?.filter(q => q.answer && q.seen_at) ?? [];
  const resolve = async (id: string) => { const { error } = await supabase()!.rpc("resolve_care_question", { p_id: id }); if (error) setErr(error.message); else load(); };
  const answer = async (id: string) => { const { error } = await supabase()!.rpc("answer_care_question", { p_id: id, p_answer: (txt[id] ?? "").trim() }); if (error) setErr(error.message); else load(); };
  return (<><div className="eyebrow">Physician</div><h1>Patient questions</h1><p className="muted">Answer patients&apos; questions and see when they acknowledge your reply. Keep the reading level in mind: the age is shown next to each question.</p>
    {qs === null ? <p className="muted">Loading…</p> : <>
      <h2>Waiting for your answer</h2>
      {!unanswered.length ? <p className="muted">No unanswered questions.</p> : unanswered.map(q => <div key={q.id} className="card qa">
      <div className="muted"><Link href={`/physician/${q.patient_id}`}>{q.who?.username ?? "patient"}</Link> · ID {formatId(q.who?.public_id)} · {q.who?.account_type === "adult" ? "adult" : `ages ${q.who?.age_band ?? "?"}`} · {new Date(q.created_at).toLocaleString()}</div>
      <p className="q">{q.question}</p><textarea rows={3} value={txt[q.id] ?? ""} onChange={e => setTxt(t => ({ ...t, [q.id]: e.target.value }))} aria-label="Answer" placeholder="Your answer" />
      <div className="row"><button className="btn sm" disabled={!(txt[q.id] ?? "").trim()} onClick={() => answer(q.id)}>Send answer</button>
        <button className="btn alt sm" onClick={() => resolve(q.id)} title="For questions you talked about in person. The patient and parent see “Marked as resolved” with today's date."><CheckCheck size={13} />Mark as resolved</button></div></div>)}
      {acknowledged.length > 0 && <section className="card"><h2><CheckCheck size={17} /> Acknowledged replies</h2><p className="muted">Patients marked these answers as read.</p>
        {acknowledged.map(q => <div key={q.id} className="qa"><div className="muted"><Link href={`/physician/${q.patient_id}`}>{q.who?.username ?? "patient"}</Link> · ID {formatId(q.who?.public_id)} · answered {q.answered_at ? new Date(q.answered_at).toLocaleDateString() : "–"}</div>
          <p className="q">{q.question}</p><p className="a">{q.answer}</p><span className="ack"><CheckCheck size={13} />Acknowledged {new Date(q.seen_at!).toLocaleDateString()}</span></div>)}</section>}
    </>}{err && <p className="banner">{err}</p>}</>);
}

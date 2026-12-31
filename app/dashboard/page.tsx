"use client";
import { ChevronDown, ChevronUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useChat } from "@/lib/chat";
import { TOPICS } from "@/lib/content";
import { useChecked, useCheckins, useProfile, useRetention, useViewed } from "@/lib/store";
import { useMemo } from "react";
import { acrossSessions, MEASURES, sessionQuant } from "@/lib/quant";
import { Dumbbells, TrendChart } from "@/components/charts";
import { useEffect } from "react";
import { BookOpen, Bone, MessageCircle, Mic } from "lucide-react";
import { useAccount } from "@/lib/account";
import { PendingLinks } from "@/components/Links";
import { CareTeamCard } from "@/components/CareTeam";
import { formatId } from "@/lib/roles";
import DefaultChatMode from "@/components/DefaultChatMode";

export default function Dashboard() {
  const router = useRouter(); const { convos, select, ready } = useChat();
  const [profile, setProfile, pr] = useProfile(); const [viewed] = useViewed(); const [done, setDone] = useChecked();
  const [checkins] = useCheckins(); const [retention] = useRetention();
  const sessions = useMemo(() => convos.filter(c => c.msgs.some(m => m.reply)).map(c => sessionQuant(c, checkins, retention)), [convos, checkins, retention]);
  const x = useMemo(() => acrossSessions(sessions, checkins, retention), [sessions, checkins, retention]);
  const latest = [...sessions].filter(s => MEASURES.some(m => s.self[m.id].n)).sort((a, b) => (b.start ?? "").localeCompare(a.start ?? ""))[0];
  const acct = useAccount();
  // Each account type has its own home: parents their children, physicians their patients, researchers the research dashboard.
  useEffect(() => { if (!acct.signedIn || !acct.loaded) return; if (acct.mode === "parent") router.replace("/parent"); else if (acct.mode === "physician") router.replace("/physician"); else if (acct.mode === "researcher" || acct.mode === "admin") router.replace("/admin"); }, [acct.signedIn, acct.loaded, acct.mode, router]);
  if (!ready || !pr) return null;
  if (acct.signedIn && !["child", "adult"].includes(acct.mode)) return <p className="muted">Opening your dashboard…</p>;
  const young = acct.mode !== "adult" && (profile.age === "3-5" || profile.age === "6-8");
  if (young) return (<>
    <div className="eyebrow">Your space</div><h1 className="younghi">What would you like to do?</h1>
    <p className="kid-prompt">Choose one way to ask, or explore a topic.</p>
    {acct.signedIn && acct.user && acct.row && <DefaultChatMode userId={acct.user.id} value={acct.row.default_chat_mode} />}
    <div className="bigtiles"><Link href="/chat?mode=voice" className="bt t1"><Mic size={32} /><span>Ask by talking</span></Link>
      <Link href="/chat?mode=type" className="bt t2"><MessageCircle size={32} /><span>Ask by typing</span></Link></div>
    <nav className="kidlearn" aria-label="Explore topics"><Link href="/anatomy"><Bone size={18} />My body</Link><Link href="/words"><BookOpen size={18} />Big words</Link></nav>
    <PendingLinks /><CareTeamCard young />
    {x.accuracy.n > 0 && <p className="kid-progress" role="status">You got {x.accuracy.k} quick {x.accuracy.k === 1 ? "question" : "questions"} right.</p>}</>);
  const hr = new Date().getHours(); const hello = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const plan = profile.topics; const finished = plan.filter(id => done[id]).length;
  const move = (i: number, d: number) => { const a = [...plan]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setProfile({ ...profile, topics: a }); };
  const next = TOPICS.filter(t => !viewed.includes(t.id) && !plan.includes(t.id)).slice(0, 3);
  return (<>
    <div className="eyebrow">Dashboard{acct.publicId ? ` · ID ${formatId(acct.publicId)}` : ""}</div><h1>{hello}.</h1>
    {acct.signedIn && acct.user && acct.row && <DefaultChatMode userId={acct.user.id} value={acct.row.default_chat_mode} />}
    {!profile.updatedAt && <p className="muted">Set up your profile to personalize explanations. <Link href="/setup">Set up profile</Link></p>}
    <div className="card patient-home-actions"><h2>What would you like to do?</h2><div className="row">
      <Link href="/chat" className="btn"><MessageCircle size={16} />Ask a question</Link>
      <Link href="/questions" className="btn alt">My questions</Link>
      <Link href="/procedures" className="btn alt">Explore topics</Link>
    </div></div>
    <PendingLinks /><CareTeamCard />
    {(latest || x.accuracy.n > 0) && <details className="patient-progress"><summary>Your learning progress</summary>
      {(acct.researcher || !acct.signedIn) && <div className="row" style={{ justifyContent: "flex-end" }}><Link href="/report" className="muted">Full numbers</Link></div>}
      <div className="qgrid">{latest && <div><h3>Latest conversation</h3><Dumbbells rows={MEASURES.map(m => ({ id: m.id, label: m.label, first: latest.self[m.id].first, last: latest.self[m.id].last, better: m.better }))} /></div>}
        {x.sessions > 1 && <div><h3>Across conversations</h3><TrendChart xLabel="conversation" series={MEASURES.map(m => ({ id: m.id, label: m.label, points: x.change[m.id].bySession }))} /></div>}</div>
      <div className="nums"><div><b>{x.accuracy.pct == null ? "n/a" : `${x.accuracy.pct}%`}</b><span>Quick checks right</span></div><div><b>{x.retention.pct == null ? "n/a" : `${x.retention.pct}%`}</b><span>Remembered later</span></div><div><b>{x.turnsToUnderstand.mean ?? "n/a"}</b><span>Tries to understand</span></div></div></details>}
    <div className="dashgrid">
      <div className="card"><h2>My learning plan</h2>
        {plan.length === 0 ? <p className="muted">No topics yet. Pick some in <Link href="/setup">My profile</Link>.</p> : <>
          <div className="bar" style={{ margin: "6px 0 12px" }}><i style={{ width: `${(finished / plan.length) * 100}%` }} /></div><p className="muted">{finished} of {plan.length} done</p>
          {plan.map((id, i) => <div key={id} className="step" style={{ alignItems: "center" }}><input type="checkbox" checked={!!done[id]} onChange={() => setDone({ ...done, [id]: !done[id] })} aria-label={`Mark ${id} done`} />
            <span style={{ flex: 1 }}><Link href={`/procedures/${id}`}>{TOPICS.find(t => t.id === id)?.title}</Link></span>
            <button className="btn alt sm" onClick={() => move(i, -1)} aria-label="Move up"><ChevronUp size={14} /></button><button className="btn alt sm" onClick={() => move(i, 1)} aria-label="Move down"><ChevronDown size={14} /></button></div>)}</>}
      </div>
      <div className="card"><h2>Continue learning</h2>
        {viewed.length ? <div className="chips">{viewed.slice(0, 5).map(id => <Link key={id} href={`/procedures/${id}`} className="chip" style={{ textDecoration: "none" }}>{TOPICS.find(t => t.id === id)?.title}</Link>)}</div> : <p className="muted">Topics you ask about will show up here.</p>}
        {next.length > 0 && <><h3 style={{ marginTop: 16 }}>Explore next</h3><div className="chips">{next.map(t => <Link key={t.id} href={`/procedures/${t.id}`} className="chip" style={{ textDecoration: "none" }}>{t.title}</Link>)}</div></>}</div></div>
    <div className="card"><h2>Recent conversations</h2>
      {convos.length === 0 ? <p className="muted">No conversations yet.</p> : convos.slice(0, 4).map(c => <div key={c.id} className="step" style={{ alignItems: "center" }}><span style={{ flex: 1 }}>{c.title}<div className="muted">{new Date(c.ts).toLocaleDateString()} · {c.msgs.filter(m => m.role === "user").length} questions</div></span>
        {(acct.researcher || !acct.signedIn) && <button className="btn alt sm" onClick={() => { select(c.id); router.push("/report"); }}>Report</button>}<button className="btn alt sm" onClick={() => { select(c.id); router.push("/chat"); }}>Open</button></div>)}</div>
    <p className="muted"><Link href="/setup#memory">Personalization settings</Link> · <Link href="/privacy">Privacy and data</Link></p></>);
}

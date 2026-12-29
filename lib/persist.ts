// Server-side persistence to Supabase (spec 21.2, 21.5 step 9). Runs as the signed-in user, so row level security applies.
// Guests are never written. Failures are swallowed: storage must never break the conversation.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile, Reply } from "./engine";
import type { AdaptEvent, Memory, MemOp } from "./memory";
import { analyzePatientLogs, type PatientLogInput } from "./patient-log-analysis";
import { deidentify } from "./deidentify";

const ID = /^[A-Za-z0-9-]{4,40}$/;
const USER_TYPE: Record<string, string> = { child: "patient", caregiver: "caregiver", together: "together" };

/** The message-level report kept with each assistant message (spec 9.1). The text and the full memory are stored elsewhere. */
export const reportOf = (r: Reply) => ({ guidance: r.guidance, careQuestions: r.careQuestions, topic: r.topicId, signals: r.signals, config: r.config, configBefore: r.configBefore, plan: r.plan, events: (r.events ?? []).map(e => e.id), ops: r.ops, psych: r.psych, revise: r.revise,
  sources: r.sources, citations: r.citations, teachback: r.teachback ? { topic: r.teachback.topic, question: r.teachback.q.q } : null, trace: r.trace, metrics: r.metrics, coverage: r.coverage, adaptations: r.adaptations, safety: r.safety,
  model: r.model, versions: r.versions, latencyMs: r.latencyMs, lang: r.lang, mode: r.mode, resources: r.resources });

async function savePatientLogs(sb: SupabaseClient, uid: string, inputs: PatientLogInput[]) {
  if (!inputs.length) return;
  const { data: links, error: linkError } = await sb.from("physician_links").select("physician_id").eq("patient_id", uid);
  if (linkError) { console.error("Could not load linked physicians for Patient Logs:", linkError.message); return; }
  if (!links?.length) return;
  for (let start = 0; start < inputs.length; start += 8) {
    const batch = inputs.slice(start, start + 8);
    const analyses = await analyzePatientLogs(batch);
    for (const [index, input] of batch.entries()) {
      const analysis = analyses[index];
      for (const link of links) {
        const { error } = await sb.rpc("save_patient_log", {
          p_physician_id: link.physician_id,
          p_conversation_id: input.id,
          p_conversation_title: deidentify(input.title ?? "Conversation").text.slice(0, 120),
          p_summary: deidentify(analysis.summary).text.slice(0, 180),
          p_signals: analysis.signals,
          p_analysis_status: analysis.analysisStatus,
          p_message_count: input.messages.length,
          p_last_message_at: input.messages.at(-1)?.created_at ?? new Date().toISOString(),
        });
        if (error) console.error("Could not save Patient Log:", error.message);
      }
    }
  }
}

const eventRow = (uid: string, conv: string | null, e: AdaptEvent) => ({ user_id: uid, id: e.id, conversation_id: conv, message_id: e.msg, ts: e.ts, parameter: e.param, prev: e.prev, next: e.next, scope: e.scope, trigger: e.trigger, evidence: e.evidence.slice(0, 200), rule: e.rule, component: e.component, status: e.status, reverses: e.reverses ?? null });
function recordRows(uid: string, memory: Memory, ops: MemOp[]) {
  const ids = new Set(ops.filter(o => o.op !== "accessed").map(o => o.id));
  return memory.records.filter(r => ids.has(r.id)).map(r => ({ user_id: uid, id: r.id, kind: r.kind, key: r.key, content: r.content.slice(0, 500), source: r.source, confidence: r.confidence, status: r.status, created: r.created, last_confirmed: r.lastConfirmed, expiry: r.expiry, sessions: r.sessions.slice(-50), history: r.history.slice(-50), updated_at: new Date().toISOString() }));
}

export async function persistTurn(sb: SupabaseClient, uid: string, inp: { conversationId: string; title: string; userMessageId: string; question: string; profile: Profile; reply: Reply }) {
  const { conversationId: conv, reply } = inp; if (!ID.test(conv) || !ID.test(inp.userMessageId) || !reply.id) return;
  const now = new Date().toISOString();
  await sb.from("profiles").upsert({ user_id: uid, user_type: USER_TYPE[inp.profile.role] ?? "patient", age_band: inp.profile.age, care_stage: inp.profile.stage || null, updated_at: now }, { onConflict: "user_id" });
  await sb.from("conversations").upsert({ user_id: uid, id: conv, title: inp.title.slice(0, 120), updated_at: now }, { onConflict: "user_id,id" });
  await sb.from("messages").upsert([
    { user_id: uid, id: inp.userMessageId, conversation_id: conv, role: "user", content: inp.question.slice(0, 20000), report: null, created_at: reply.ts ?? now },
    { user_id: uid, id: reply.id, conversation_id: conv, role: "assistant", content: reply.text.slice(0, 20000), report: reportOf(reply), created_at: reply.ts ?? now },
  ], { onConflict: "user_id,id" });
  const { data: conversationMessages, error: messagesError } = await sb.from("messages").select("role,content,created_at,report").eq("user_id", uid).eq("conversation_id", conv).order("created_at", { ascending: false }).limit(80);
  if (messagesError) {
    console.error("Could not load conversation messages for Patient Log:", messagesError.message);
    await savePatientLogs(sb, uid, [{ id: conv, title: inp.title, messages: [
      { role: "user", content: inp.question, created_at: reply.ts ?? now },
      { role: "assistant", content: reply.text, created_at: reply.ts ?? now, report: reportOf(reply) },
    ] }]);
  } else {
    await savePatientLogs(sb, uid, [{ id: conv, title: inp.title, messages: [...(conversationMessages ?? [])].reverse().map(m => ({
      role: m.role as "user" | "assistant", content: m.content, created_at: m.created_at, report: m.report,
    })) }]);
  }
  if (reply.events?.length) await sb.from("adaptation_events").upsert(reply.events.map(e => eventRow(uid, conv, e)), { onConflict: "user_id,id" });
  const recs = recordRows(uid, reply.memory, reply.ops ?? []); if (recs.length) await sb.from("memory_records").upsert(recs, { onConflict: "user_id,id" });
  if (reply.resources?.length) await sb.from("resource_matches").insert(reply.resources.map(r => ({ user_id: uid, org_id: /^[0-9a-f-]{36}$/.test(r.id) ? r.id : null, category: r.category })));
}

export async function persistRecord(sb: SupabaseClient, uid: string, body: Record<string, unknown>) {
  const kind = body.kind; const conv = typeof body.conversationId === "string" && ID.test(body.conversationId) ? body.conversationId : null;
  if (kind === "check") {
    const c = body.check as { topic?: string; q?: string; choice?: number; correct?: boolean; ts?: string } | undefined; if (!c || typeof c.correct !== "boolean") return;
    await sb.from("comprehension_checks").insert({ user_id: uid, conversation_id: conv, message_id: typeof body.messageId === "string" ? body.messageId.slice(0, 40) : null, topic: String(c.topic ?? "").slice(0, 40), question: String(c.q ?? "").slice(0, 300), choice: Number(c.choice) || 0, correct: c.correct, ts: c.ts ?? new Date().toISOString() });
    const events = (Array.isArray(body.events) ? body.events : []) as AdaptEvent[]; if (events.length) await sb.from("adaptation_events").upsert(events.slice(0, 20).map(e => eventRow(uid, conv, e)), { onConflict: "user_id,id" });
    const memory = body.memory as Memory | undefined; const ops = (Array.isArray(body.ops) ? body.ops : []) as MemOp[];
    if (memory?.records) { const recs = recordRows(uid, memory, ops); if (recs.length) await sb.from("memory_records").upsert(recs, { onConflict: "user_id,id" }); }
  }
  if (kind === "record_edit") { const r = body.record as Memory["records"][number] | undefined; if (r && ID.test(r.id)) await sb.from("memory_records").upsert({ user_id: uid, id: r.id, kind: r.kind, key: String(r.key).slice(0, 120), content: String(r.content).slice(0, 500), source: r.source, confidence: r.confidence, status: r.status, created: r.created, last_confirmed: r.lastConfirmed, expiry: r.expiry, sessions: (r.sessions ?? []).slice(-50), history: (r.history ?? []).slice(-50), updated_at: new Date().toISOString() }, { onConflict: "user_id,id" }); }
  const MID = /^[A-Za-z0-9-]{4,60}$/; const int = (v: unknown, lo: number, hi: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : null);
  if (kind === "checkin") {
    const c = body.checkin as { id?: string; conv?: string | null; msgId?: string | null; phase?: string; who?: string; scale?: number; values?: Record<string, number>; ts?: string } | undefined;
    if (!c || !MID.test(String(c.id)) || !["pre", "turn", "post"].includes(String(c.phase)) || !["child", "caregiver"].includes(String(c.who)) || (c.scale !== 4 && c.scale !== 10)) return;
    const v = c.values ?? {}; const sc = c.scale;
    await sb.from("checkins").upsert({ id: c.id, user_id: uid, conversation_id: conv, message_id: typeof c.msgId === "string" ? c.msgId.slice(0, 40) : null, phase: c.phase, who: c.who, scale: sc,
      worry: int(v.worry, 0, sc), confusion: int(v.confusion, 0, sc), confidence: int(v.confidence, 0, sc), understanding: int(v.understanding, 0, sc), ts: c.ts ?? new Date().toISOString() }, { onConflict: "id" });
  }
  if (kind === "retention") {
    const r = body.item as { id?: string; topic?: string; q?: string; conv?: string | null; askedConv?: string | null; createdTurn?: number; dueTurn?: number; createdAt?: string; askedAt?: string; choice?: number; correct?: boolean; gapTurns?: number | null; gapMinutes?: number } | undefined;
    if (!r || !MID.test(String(r.id)) || typeof r.correct !== "boolean") return;
    await sb.from("retention_checks").upsert({ id: r.id, user_id: uid, topic: String(r.topic ?? "").slice(0, 40), question: String(r.q ?? "").slice(0, 300), conversation_id: typeof r.conv === "string" ? r.conv.slice(0, 40) : null,
      asked_conversation: conv, created_turn: int(r.createdTurn, 0, 10000), due_turn: int(r.dueTurn, 0, 10000), created_at: r.createdAt ?? null, asked_at: r.askedAt ?? null, choice: int(r.choice, 0, 10), correct: r.correct,
      gap_turns: int(r.gapTurns, 0, 10000), gap_minutes: int(r.gapMinutes, 0, 10_000_000) }, { onConflict: "id" });
  }
  if (kind === "reversal" && typeof body.event === "string" && ID.test(body.event)) await sb.from("adaptation_events").update({ status: "reversed" }).eq("user_id", uid).eq("id", body.event);
  if (kind === "feedback") {
    const messageId = typeof body.messageId === "string" ? body.messageId.slice(0, 60) : "";
    const feedback = body.feedback;
    if (!MID.test(messageId) || (feedback !== null && feedback !== "up" && feedback !== "down" && feedback !== "simpler" && feedback !== "detail")) return;
    const { data } = await sb.from("messages").select("report").eq("user_id", uid).eq("id", messageId).maybeSingle();
    const report = data?.report && typeof data.report === "object" ? data.report as Record<string, unknown> : {};
    await sb.from("messages").update({ report: { ...report, feedback: feedback ?? null } }).eq("user_id", uid).eq("id", messageId);
  }
}

/** Uploads what someone did on this device before (or without) being signed in: chats, quick checks, check-ins and memory
 *  checks. Runs on sign-in, so a child who used Onconverse as a guest and then made an account (or later connected a
 *  parent, physician or the study) keeps their whole history in the account, and the people they connect with see it.
 *  Idempotent: rows that already exist are left as they are. */
export interface ImportBody {
  convos?: { id: string; title: string; ts?: string; msgs: { id: string; role: "user" | "bot"; text: string; reply?: Reply; stopped?: boolean }[] }[];
  checks?: { topic: string; q: string; choice: number; correct: boolean; ts: string; conv?: string | null }[];
  checkins?: Record<string, unknown>[]; retention?: Record<string, unknown>[];
}
export async function persistImport(sb: SupabaseClient, uid: string, b: ImportBody) {
  const now = new Date().toISOString(); let n = 0;
  const convos = (b.convos ?? []).filter(c => c && ID.test(c.id) && Array.isArray(c.msgs) && c.msgs.length).slice(0, 25);
  if (convos.length) {
    await sb.from("conversations").upsert(convos.map(c => ({ user_id: uid, id: c.id, title: String(c.title || "Conversation").slice(0, 120), created_at: c.ts ?? now, updated_at: c.ts ?? now })), { onConflict: "user_id,id", ignoreDuplicates: true });
    const base = (c: (typeof convos)[number]) => +new Date(c.ts ?? now) || Date.now();
    const rows = convos.flatMap(c => c.msgs.filter(m => m && ID.test(m.id) && typeof m.text === "string" && m.text.trim() && !(m.stopped && !m.reply)).slice(0, 400)
      .map((m, i) => ({ user_id: uid, id: m.id, conversation_id: c.id, role: m.role === "user" ? "user" : "assistant", content: m.text.slice(0, 20000), report: m.reply ? reportOf(m.reply) : null,
        created_at: m.reply?.ts ?? new Date(base(c) + i * 1000).toISOString() })));
    for (let i = 0; i < rows.length; i += 200) { const { error } = await sb.from("messages").upsert(rows.slice(i, i + 200), { onConflict: "user_id,id", ignoreDuplicates: true }); if (!error) n += Math.min(200, rows.length - i); }
    const logInputs = convos.map(c => ({ id: c.id, title: c.title, messages: c.msgs.filter(m => m && typeof m.text === "string" && m.text.trim() && !(m.stopped && !m.reply))
      .map(m => ({ role: m.role === "user" ? "user" as const : "assistant" as const, content: m.text, created_at: m.reply?.ts ?? c.ts, report: m.reply ? reportOf(m.reply) : null })) }));
    await savePatientLogs(sb, uid, logInputs);
  }
  const checks = (b.checks ?? []).filter(c => c && typeof c.correct === "boolean" && typeof c.ts === "string").slice(0, 2000);
  if (checks.length) {   // quick checks have no id of their own, so skip ones already saved (same question, same moment)
    const { data } = await sb.from("comprehension_checks").select("question,ts").eq("user_id", uid).limit(5000);
    const have = new Set((data ?? []).map(r => `${r.question}|${new Date(r.ts as string).getTime()}`));
    const add = checks.filter(c => !have.has(`${String(c.q).slice(0, 300)}|${new Date(c.ts).getTime()}`)).map(c => ({ user_id: uid, conversation_id: typeof c.conv === "string" && ID.test(c.conv) ? c.conv : null, message_id: null, topic: String(c.topic ?? "").slice(0, 40), question: String(c.q ?? "").slice(0, 300), choice: Number(c.choice) || 0, correct: c.correct, ts: c.ts }));
    if (add.length) await sb.from("comprehension_checks").insert(add);
  }
  for (const c of (b.checkins ?? []).slice(0, 2000)) await persistRecord(sb, uid, { kind: "checkin", conversationId: (c as { conv?: string }).conv ?? null, checkin: c });
  for (const r of (b.retention ?? []).filter(r => typeof (r as { correct?: unknown }).correct === "boolean").slice(0, 2000)) await persistRecord(sb, uid, { kind: "retention", conversationId: (r as { askedConv?: string }).askedConv ?? null, item: r });
  return n;
}

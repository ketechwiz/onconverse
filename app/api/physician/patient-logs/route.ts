import { NextResponse } from "next/server";
import { analyzePatientLogs, collectPatientLogSignals, type PatientLogInput, type PatientLogSignal } from "@/lib/patient-log-analysis";
import { deidentify } from "@/lib/deidentify";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function POST(req: Request) {
  let parsed: unknown;
  try { parsed = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  if (!parsed || typeof parsed !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const body = parsed as { patientIds?: unknown };
  const requested = Array.isArray(body.patientIds) ? [...new Set(body.patientIds.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 30) : [];
  if (!requested.length) return NextResponse.json({ created: 0, remaining: 0 });

  const sb = await supabaseServer();
  if (!sb) return NextResponse.json({ error: "Cloud storage is not configured." }, { status: 503 });
  const { data: { user }, error: authError } = await sb.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Physician sign-in is required." }, { status: 401 });
  if (!["physician", "admin"].includes(String(user.app_metadata?.role ?? ""))) return NextResponse.json({ error: "Physician access is required." }, { status: 403 });

  const { data: links, error: linkError } = await sb.from("physician_links").select("patient_id").eq("physician_id", user.id).in("patient_id", requested);
  if (linkError) return NextResponse.json({ error: "Could not verify patient links." }, { status: 503 });
  const patientIds = (links ?? []).map(row => row.patient_id as string);
  if (!patientIds.length) return NextResponse.json({ created: 0, remaining: 0 });

  const existing: {
    patient_id: string; conversation_id: string; signals_version: number; summary: string;
    signals: PatientLogSignal[]; analysis_status: "complete" | "unavailable"; message_count: number;
  }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb.from("patient_logs").select("patient_id,conversation_id,signals_version,summary,signals,analysis_status,message_count").eq("physician_id", user.id).in("patient_id", patientIds).order("patient_id").order("conversation_id").range(offset, offset + 999);
    if (error) return NextResponse.json({ error: "Patient Logs are unavailable. Apply the patient-log database migration." }, { status: 503 });
    existing.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const existingByKey = new Map(existing.map(row => [`${row.patient_id}|${row.conversation_id}`, row]));
  const have = new Set(existing.filter(row => row.signals_version >= 3).map(row => `${row.patient_id}|${row.conversation_id}`));
  const candidates: (PatientLogInput & { patientId: string; createdAt: string })[] = [];

  for (const patientId of patientIds) {
    for (let offset = 0; ; offset += 1000) {
      const { data: convs, error } = await sb.from("conversations").select("id,title,created_at").eq("user_id", patientId).order("created_at").order("id").range(offset, offset + 999);
      if (error) return NextResponse.json({ error: "Could not load linked patient conversations." }, { status: 503 });
      for (const conv of convs ?? []) {
        if (have.has(`${patientId}|${conv.id}`)) continue;
        candidates.push({ id: conv.id, patientId, title: conv.title, messages: [], createdAt: conv.created_at });
      }
      if ((convs ?? []).length < 1000) break;
    }
  }

  const batch = candidates.slice(0, 8);
  if (batch.length) {
    const messageResults = await Promise.all(batch.map(async item => {
      const { data, error } = await sb.from("messages").select("role,content,created_at,report").eq("user_id", item.patientId).eq("conversation_id", item.id).order("created_at", { ascending: false }).limit(100);
      return { item, data, error };
    }));
    if (messageResults.some(result => result.error)) return NextResponse.json({ error: "Could not load linked patient messages." }, { status: 503 });
    for (const result of messageResults) {
      result.item.messages = [...(result.data ?? [])].reverse().map(message => ({
        role: message.role as "user" | "assistant", content: message.content, created_at: message.created_at, report: message.report,
      }));
    }
    const fresh = batch.filter(item => {
      const old = existingByKey.get(`${item.patientId}|${item.id}`);
      return !old || old.signals_version < 3;
    });
    const analyses = await analyzePatientLogs(fresh);
    const freshIndex = new Map(fresh.map((item, index) => [`${item.patientId}|${item.id}`, index]));
    const rows = batch.map(item => {
      const key = `${item.patientId}|${item.id}`;
      const old = existingByKey.get(key);
      const analysis = old && old.signals_version >= 3
        ? { summary: old.summary, analysisStatus: old.analysis_status, signals: collectPatientLogSignals(item, old.signals.filter(signal => signal.type === "possible_severe_symptom")) }
        : analyses[freshIndex.get(key)!];
      return {
        physician_id: user.id,
        patient_id: item.patientId,
        conversation_id: item.id,
        conversation_title: deidentify(item.title ?? "Conversation").text.slice(0, 120),
        summary: deidentify(analysis.summary).text.slice(0, 600),
        signals: analysis.signals,
        signals_version: 3,
        analysis_status: old?.analysis_status ?? analysis.analysisStatus,
        message_count: old?.message_count ?? item.messages.length,
        last_message_at: item.messages.at(-1)?.created_at ?? item.createdAt,
        updated_at: new Date().toISOString(),
      };
    });
    const { error } = await sb.from("patient_logs").upsert(rows, { onConflict: "physician_id,patient_id,conversation_id" });
    if (error) return NextResponse.json({ error: "Could not save Patient Logs." }, { status: 503 });
  }
  return NextResponse.json({ created: batch.length, remaining: candidates.length - batch.length });
}

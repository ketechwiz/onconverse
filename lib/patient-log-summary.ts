import { TOPICS } from "./content";
import { readEmotion } from "./psych";
import type { PatientLogSignal } from "./patients";

export interface PatientLogSummaryBullet {
  label: string;
  detail: string;
  level: "high" | "watch" | "ok";
  source?: string;
}

export interface PatientLogSummaryInput {
  logs: { conversation_id: string; signals: PatientLogSignal[]; conversation_title?: string; last_message_at?: string }[];
  messages: { conversation_id: string; role: "user" | "assistant"; content: string; created_at: string; report?: Record<string, unknown> | null }[];
  checkins: { conversation_id: string | null; ts: string; who: "child" | "caregiver"; scale: 4 | 10; worry: number | null }[];
  checks: { topic: string; correct: boolean }[];
  conversations: { id: string; title: string | null }[];
  questions: { answer: string | null }[];
}

const shortWords = (text: string, max = 10) => {
  const words = text.trim().split(/\s+/);
  return words.length > max ? `${words.slice(0, max).join(" ")}…` : text;
};
const topicTitle = (id: string) => TOPICS.find(topic => topic.id === id)?.title ?? id;
const singleTopic = (topics: Set<string> | undefined) => {
  if (!topics || topics.size !== 1) return null;
  const [topic] = topics;
  return topic ? topicTitle(topic) : null;
};

export function summarizePatientLog(input: PatientLogSummaryInput): PatientLogSummaryBullet[] {
  const bullets: PatientLogSummaryBullet[] = [];
  const conversationTitles = new Map(input.conversations.map(conversation => [conversation.id, conversation.title]));
  const topicsByConversation = new Map<string, Set<string>>();
  for (const message of input.messages) {
    if (message.role !== "assistant" || typeof message.report?.topic !== "string") continue;
    const topics = topicsByConversation.get(message.conversation_id) ?? new Set<string>();
    topics.add(message.report.topic);
    topicsByConversation.set(message.conversation_id, topics);
  }

  const possibleSymptom = input.logs.flatMap(log => log.signals
    .filter((signal): signal is Extract<PatientLogSignal, { type: "possible_severe_symptom" }> => signal.type === "possible_severe_symptom")
    .map(signal => ({ log, signal })))
    .sort((a, b) => (b.log.last_message_at ?? "").localeCompare(a.log.last_message_at ?? ""))[0];
  if (possibleSymptom) bullets.push({
    label: "Possible symptom cue",
    detail: `“${shortWords(possibleSymptom.signal.evidence, 10)}”`,
    level: "high",
    source: possibleSymptom.log.conversation_title,
  });

  const worryGroups = new Map<string, typeof input.checkins>();
  for (const checkin of input.checkins) {
    if (!checkin.conversation_id || checkin.worry == null) continue;
    const key = `${checkin.conversation_id}:${checkin.who}`;
    const group = worryGroups.get(key) ?? [];
    group.push(checkin);
    worryGroups.set(key, group);
  }
  const worryIncrease = [...worryGroups.entries()].flatMap(([key, rows]) => {
    rows.sort((a, b) => a.ts.localeCompare(b.ts));
    if (rows.length < 2) return [];
    const first = rows[0];
    const last = rows.at(-1)!;
    const increase = Math.round((last.worry! / last.scale - first.worry! / first.scale) * 100);
    return increase >= 10 ? [{ key, conversationId: first.conversation_id!, who: first.who, increase }] : [];
  }).sort((a, b) => b.increase - a.increase)[0];
  if (worryIncrease) {
    const topic = singleTopic(topicsByConversation.get(worryIncrease.conversationId));
    const title = topic ?? conversationTitles.get(worryIncrease.conversationId);
    const during = title ? ` during ${shortWords(title, 3)}` : "";
    const reporter = worryIncrease.who === "caregiver" ? "caregiver" : "patient";
    bullets.push({ label: "Reported increase", detail: shortWords(`Worry rose ${worryIncrease.increase}/100 in ${reporter} check-ins${during}.`), level: "watch" });
  } else {
    const latestWorry = [...input.checkins].filter(checkin => checkin.worry != null).sort((a, b) => b.ts.localeCompare(a.ts))[0];
    const value = latestWorry?.worry == null ? null : Math.round((latestWorry.worry / latestWorry.scale) * 100);
    if (latestWorry && value != null && value >= 75) {
      const reporter = latestWorry.who === "caregiver" ? "Caregiver" : "Patient";
      bullets.push({ label: "High reported worry", detail: shortWords(`Latest ${reporter.toLowerCase()} check-in reported worry at ${value}/100.`), level: "watch" });
    }
  }

  const explicitConcern = input.messages.filter(message => message.role === "user")
    .map(message => ({ message, emotion: readEmotion(message.content) }))
    .filter(({ emotion }) => emotion.expressed && ["fear", "sadness", "frustration", "embarrassment", "uncertainty"].includes(emotion.type ?? ""))
    .sort((a, b) => b.message.created_at.localeCompare(a.message.created_at))[0];
  if (explicitConcern?.emotion.quote) {
    const topic = singleTopic(topicsByConversation.get(explicitConcern.message.conversation_id));
    const quote = shortWords(explicitConcern.emotion.quote, topic ? 6 : 10);
    bullets.push({
      label: ["fear", "uncertainty"].includes(explicitConcern.emotion.type ?? "") ? "Explicit concern" : "Explicit feeling",
      detail: `“${quote}”${topic ? ` during ${shortWords(topic, 2)} discussion` : ""}`,
      level: "watch",
    });
  } else {
    const storedFeeling = input.logs.flatMap(log => log.signals
      .filter((signal): signal is Extract<PatientLogSignal, { type: "explicit_feeling" }> => signal.type === "explicit_feeling")
      .map(signal => ({ signal, conversationId: log.conversation_id })))[0];
    if (storedFeeling) {
      const topic = singleTopic(topicsByConversation.get(storedFeeling.conversationId));
      bullets.push({
        label: ["fear", "uncertainty"].includes(storedFeeling.signal.evidence) ? "Explicit concern" : "Explicit feeling",
        detail: shortWords(`Explicitly expressed ${storedFeeling.signal.evidence}${topic ? ` during ${shortWords(topic, 2)} discussion` : ""}.`),
        level: "watch",
      });
    }
  }

  const openQuestions = input.questions.filter(question => !question.answer).length;
  if (openQuestions) {
    bullets.push({
      label: "Care-team follow-up",
      detail: shortWords(`${openQuestions} patient question${openQuestions === 1 ? " still awaits" : "s still await"} a reply.`),
      level: "watch",
    });
  }

  const needsByConversation = new Map<string, Set<string>>();
  const addNeed = (conversationId: string, code: string) => {
    if (!["CONFUSED", "SIMPLER"].includes(code)) return;
    const needs = needsByConversation.get(conversationId) ?? new Set<string>();
    needs.add(code);
    needsByConversation.set(conversationId, needs);
  };
  for (const log of input.logs) for (const signal of log.signals) {
    if (signal.type === "communication_need") addNeed(log.conversation_id, signal.evidence);
  }
  for (const message of input.messages) {
    if (message.role !== "assistant" || !Array.isArray(message.report?.signals)) continue;
    for (const signal of message.report.signals) if (typeof signal === "string") addNeed(message.conversation_id, signal);
  }
  const clarificationConversations = [...needsByConversation.values()].filter(needs => needs.has("CONFUSED")).length;
  const simplerConversations = [...needsByConversation.values()].filter(needs => needs.has("SIMPLER")).length;
  const affectedConversations = needsByConversation.size;
  if (affectedConversations) {
    const request = clarificationConversations && simplerConversations
      ? "Asked for clarification or simpler wording"
      : simplerConversations ? "Asked for simpler wording" : "Asked for clarification";
    bullets.push({
      label: "Learning support",
      detail: shortWords(`${request} in ${affectedConversations} conversation${affectedConversations === 1 ? "" : "s"}.`),
      level: affectedConversations >= 2 ? "watch" : "ok",
    });
  }

  const missedByTopic = new Map<string, number>();
  for (const check of input.checks) if (!check.correct) missedByTopic.set(check.topic, (missedByTopic.get(check.topic) ?? 0) + 1);
  const repeatedMiss = [...missedByTopic].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1])[0];
  if (repeatedMiss) bullets.push({
    label: "Quick checks",
    detail: shortWords(`Missed ${topicTitle(repeatedMiss[0])} quick checks ${repeatedMiss[1]} times.`),
    level: "watch",
  });

  if (bullets.length < 4) {
    const topicCounts = new Map<string, Set<string>>();
    for (const [conversationId, topics] of topicsByConversation) for (const topic of topics) {
      const conversations = topicCounts.get(topic) ?? new Set<string>();
      conversations.add(conversationId);
      topicCounts.set(topic, conversations);
    }
    const mostDiscussed = [...topicCounts].sort((a, b) => b[1].size - a[1].size)[0];
    if (mostDiscussed) bullets.push({
      label: "Topic focus",
      detail: shortWords(`Discussed ${topicTitle(mostDiscussed[0])} in ${mostDiscussed[1].size} conversation${mostDiscussed[1].size === 1 ? "" : "s"}.`),
      level: "ok",
    });
  }
  return bullets.slice(0, 4);
}

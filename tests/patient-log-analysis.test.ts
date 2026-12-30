import { describe, expect, it } from "vitest";
import { collectPatientLogSignals, fallbackPatientLog, parsePatientLogAnalysis, type PatientLogInput } from "@/lib/patient-log-analysis";

const input: PatientLogInput = {
  id: "conv-1234",
  title: "Conversation",
  messages: [
    { role: "user", content: "I get out of breath walking across the room." },
    { role: "assistant", content: "You mentioned chest pain. Please tell your care team." },
  ],
};

describe("patient log analysis parsing", () => {
  it("accepts a detailed summary up to 600 characters", () => {
    const summary = "Described shortness of breath while walking across a room. Symptoms began this week and are affecting daily movement. Asked whether it was safe to continue activity.";
    const result = parsePatientLogAnalysis(JSON.stringify({
      conversationId: input.id,
      summary,
      possibleSevereSymptomEvidence: ["get out of breath walking across the room"],
    }), input);
    expect(result?.summary).toBe(summary);
  });

  it("accepts a one-line summary and only exact evidence from a patient message", () => {
    const result = parsePatientLogAnalysis(JSON.stringify({
      conversationId: input.id,
      summary: "Described getting out of breath while walking.",
      possibleSevereSymptomEvidence: ["get out of breath walking across the room", "chest pain"],
    }), input);
    expect(result).toEqual({
      summary: "Described getting out of breath while walking.",
      signals: [{ type: "possible_severe_symptom", label: "Possible severe symptom mentioned", evidence: "get out of breath walking across the room" }],
      analysisStatus: "complete",
    });
  });

  it("rejects malformed analysis and uses patient wording as an unavailable fallback", () => {
    expect(parsePatientLogAnalysis("not json", input)).toBeNull();
    expect(fallbackPatientLog(input)).toMatchObject({
      summary: "I get out of breath walking across the room",
      signals: [],
      analysisStatus: "unavailable",
    });
  });

  it("collects and deduplicates only recorded communication and safety signals", () => {
    const detailed: PatientLogInput = {
      ...input,
      messages: [
        ...input.messages,
        { role: "assistant", content: "Answer", report: {
          signals: ["CONFUSED", "CONFUSED", "NOT_A_SIGNAL"],
          psych: { expressed: true, type: "fear" },
          safety: "INDIVIDUAL_ADVICE_REDIRECT",
        } },
      ],
    };
    expect(collectPatientLogSignals(detailed)).toEqual([
      { type: "communication_need", label: "Asked for clarification", evidence: "CONFUSED" },
      { type: "explicit_feeling", label: "Explicitly expressed fear", evidence: "fear" },
      {
        type: "individual_medical_question",
        label: "Individualized medical advice question routed to care team",
        evidence: "INDIVIDUAL_ADVICE_REDIRECT",
      },
    ]);
  });
});

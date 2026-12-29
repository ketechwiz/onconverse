import { describe, expect, it } from "vitest";
import { fallbackPatientLog, parsePatientLogAnalysis, type PatientLogInput } from "@/lib/patient-log-analysis";

const input: PatientLogInput = {
  id: "conv-1234",
  title: "Conversation",
  messages: [
    { role: "user", content: "I get out of breath walking across the room." },
    { role: "assistant", content: "You mentioned chest pain. Please tell your care team." },
  ],
};

describe("patient log analysis parsing", () => {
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
});

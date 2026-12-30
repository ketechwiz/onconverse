import { describe, expect, it } from "vitest";
import { summarizePatientLog, type PatientLogSummaryInput } from "@/lib/patient-log-summary";

describe("physician patient-log summary", () => {
  it("prioritizes an explicit concern, rising self-reported worry, follow-up, and learning needs", () => {
    const input: PatientLogSummaryInput = {
      logs: [{
        conversation_id: "conv1",
        signals: [{ type: "communication_need", label: "Asked for clarification", evidence: "CONFUSED" }],
      }],
      messages: [
        { conversation_id: "conv1", role: "user", content: "I'm scared about my MRI.", created_at: "2026-12-01T10:00:00Z" },
        { conversation_id: "conv1", role: "assistant", content: "MRI response", created_at: "2026-12-01T10:01:00Z", report: { topic: "mri" } },
      ],
      checkins: [
        { conversation_id: "conv1", ts: "2026-12-01T10:00:00Z", who: "child", scale: 10, worry: 3 },
        { conversation_id: "conv1", ts: "2026-12-01T10:02:00Z", who: "child", scale: 10, worry: 7 },
      ],
      checks: [],
      conversations: [{ id: "conv1", title: "MRI" }],
      questions: [{ answer: null }],
    };
    const result = summarizePatientLog(input);
    expect(result).toHaveLength(4);
    expect(result.map(bullet => bullet.label)).toEqual([
      "Reported increase", "Explicit concern", "Care-team follow-up", "Learning support",
    ]);
    expect(result[1].detail).toContain("scared");
    expect(result.every(bullet => bullet.detail.trim().split(/\s+/).length <= 10)).toBe(true);
  });

  it("does not imply concern or change when none is explicitly recorded", () => {
    const result = summarizePatientLog({
      logs: [],
      messages: [],
      checkins: [],
      checks: [],
      conversations: [],
      questions: [],
    });
    expect(result).toEqual([]);
  });

  it("keeps an explicitly expressed feeling in the recap when the source chat is gone", () => {
    const result = summarizePatientLog({
      logs: [{
        conversation_id: "deleted-chat",
        signals: [{ type: "explicit_feeling", label: "Explicitly expressed fear", evidence: "fear" }],
      }],
      messages: [],
      checkins: [],
      checks: [],
      conversations: [],
      questions: [],
    });
    expect(result).toEqual([{ label: "Explicit concern", detail: "Explicitly expressed fear." }]);
  });
});

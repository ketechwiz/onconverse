import { describe, expect, it } from "vitest";
import { countGuestPrompts, guestPromptLimitReached } from "@/lib/guest-access";

describe("guest prompt access", () => {
  it("counts user prompts across saved conversations, not assistant replies", () => {
    expect(countGuestPrompts([
      { msgs: [{ role: "user" }, { role: "assistant" }, { role: "user" }] },
      { msgs: [{ role: "user" }, { role: "assistant" }] },
    ])).toBe(3);
  });

  it("locks at ten prompts and not before", () => {
    expect(guestPromptLimitReached(9)).toBe(false);
    expect(guestPromptLimitReached(10)).toBe(true);
  });
});

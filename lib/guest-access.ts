export const GUEST_PROMPT_LIMIT = 10;

export function countGuestPrompts(convos: readonly { msgs: readonly { role: string }[] }[]): number {
  return convos.reduce((total, convo) => total + convo.msgs.filter(message => message.role === "user").length, 0);
}

export const guestPromptLimitReached = (count: number) => count >= GUEST_PROMPT_LIMIT;

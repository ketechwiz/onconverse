"use client";
import { useEffect, useState } from "react";
import { refreshAccount } from "@/lib/account";
import type { DefaultChatMode } from "@/lib/account";
import { supabase } from "@/lib/supabase/client";

export default function DefaultChatMode({ userId, value }: { userId: string; value: DefaultChatMode }) {
  const [mode, setMode] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setMode(value), [value]);

  const save = async (next: DefaultChatMode) => {
    if (busy || next === mode) return;
    const sb = supabase();
    if (!sb) { setError("Accounts are not connected, so this preference could not be saved."); return; }
    setBusy(true); setError(null);
    const { error: saveError } = await sb.from("profiles")
      .update({ default_chat_mode: next, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    setBusy(false);
    if (saveError) { setError(`Could not save your default: ${saveError.message}`); return; }
    setMode(next); refreshAccount();
  };

  return <section className="card">
    <h2>Default way to chat</h2>
    <p className="muted">Choose what opens when you start a chat. Voice mode opens with a tap-to-talk button; you can switch anytime.</p>
    <div className="chips" role="group" aria-label="Default way to chat">
      <button type="button" className={"chip" + (mode === "voice" ? " on" : "")} aria-pressed={mode === "voice"} disabled={busy} onClick={() => save("voice")}>Speak · Voice mode</button>
      <button type="button" className={"chip" + (mode === "type" ? " on" : "")} aria-pressed={mode === "type"} disabled={busy} onClick={() => save("type")}>Type · Chat mode</button>
    </div>
    {error && <p className="banner" role="alert">{error}</p>}
  </section>;
}

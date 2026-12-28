"use client";
import { useState } from "react";
import { Check, ShieldCheck } from "lucide-react";
import type { MinorAccessStatus } from "@/lib/minor-access";

export function MinorAccessChecklist({ side, patientId, status, error, loading, refresh }: {
  side: "child" | "guardian";
  patientId?: string;
  status: MinorAccessStatus | null;
  error: string | null;
  loading: boolean;
  refresh: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const done = side === "child" ? status?.child_consented : status?.guardian_consented;
  const connected = !!status?.connected;
  const submit = async () => {
    setBusy(true); setMessage(null);
    let response: Response;
    try {
      response = await fetch("/api/minor-access", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patientId ? { patientId } : {}),
      });
    } catch {
      setBusy(false);
      setMessage("Could not save your agreement. Check your connection and try again.");
      return;
    }
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "Could not save your agreement."); return; }
    setChecked(false); refresh();
  };

  return <section className="minor-checklist" aria-labelledby={`minor-title-${side}`}>
    <div className="eyebrow"><ShieldCheck size={14} /> Adult permission and child agreement</div>
    <h2 id={`minor-title-${side}`}>{side === "guardian" ? "Guardian checklist" : "Your checklist"}</h2>
    {loading ? <p className="muted">Checking the family connection…</p> : error ? <p className="banner" role="alert">Could not check consent status: {error}</p> : <>
      <ul className="minor-items">
        <li><Check size={15} /> Onconverse uses AI and its answers can be wrong.</li>
        <li><Check size={15} /> It provides general education, not medical advice or a replacement for the care team.</li>
        <li><Check size={15} /> Signed-in chats are saved to the account; a connected guardian may see information as described in the privacy settings.</li>
      </ul>
      <p className="minor-progress" role="status">
        Parent/guardian: {status?.guardian_consented ? "complete" : "not complete"} · Child: {status?.child_consented ? "complete" : "not complete"}
      </p>
      {done ? <p className="callout good" role="status">This side of the checklist is complete.</p>
        : !connected ? <p className="callout">Connect a parent or guardian account first. The child can make a one-time pairing code from the Account page; a guardian can enter it on the Parent dashboard.</p>
          : side === "child" && !status?.guardian_consented ? <p className="callout">Your parent or guardian needs to finish their checklist first.</p>
            : <><label className="ck"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />
              {side === "guardian"
                ? "I am this child's parent or guardian. I have read the points above, give permission for this child to use Onconverse, and will help them use it safely."
                : "I have read the points above, understand them, and want to use Onconverse. I can stop and ask my parent, guardian, or care team for help."}
            </label>
              <button className="btn" disabled={!checked || busy} onClick={submit}>{busy ? "Saving…" : side === "guardian" ? "Give permission" : "I agree — continue"}</button>
            </>}
      {side === "child" && !done && <button type="button" className="linkbtn" onClick={refresh}>Check for an update</button>}
    </>}
    {message && <p className="banner" role="alert">{message}</p>}
  </section>;
}

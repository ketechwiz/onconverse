"use client";
import { useCallback, useEffect, useState } from "react";
import { useSync } from "@/components/SyncProvider";
import { supabase } from "@/lib/supabase/client";

export interface MinorAccessStatus {
  required: boolean;
  connected: boolean;
  guardian_consented: boolean;
  child_consented: boolean;
  allowed: boolean;
}

const UPDATE_EVENT = "onc:minor-access";

export function useMinorAccess(patientId?: string | null) {
  const { user } = useSync();
  const [status, setStatus] = useState<MinorAccessStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => dispatchEvent(new Event(UPDATE_EVENT)), []);

  useEffect(() => {
    const update = () => setTick(value => value + 1);
    addEventListener(UPDATE_EVENT, update);
    return () => removeEventListener(UPDATE_EVENT, update);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!user) { setStatus(null); setError(null); setLoading(false); return; }
    setLoading(true);
    const sb = supabase();
    if (!sb) { setError("Accounts are not available."); setLoading(false); return; }
    Promise.resolve(sb.rpc("minor_access_status", { p_patient: patientId ?? null }))
      .then(({ data, error: e }) => {
        if (cancelled) return;
        if (e) { setStatus(null); setError(e.message); }
        else { setStatus(data as MinorAccessStatus); setError(null); }
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setStatus(null);
        setError(e instanceof Error ? e.message : "Could not check consent status.");
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [user, patientId, tick]);

  return { status, error, loading, refresh };
}

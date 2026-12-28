"use client";
import { useCallback, useEffect, useState } from "react";
import { useSync } from "@/components/SyncProvider";
import type { MinorAccessStatus } from "@/lib/minor-access-types";

export type { MinorAccessStatus } from "@/lib/minor-access-types";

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
    const query = patientId ? `?patientId=${encodeURIComponent(patientId)}` : "";
    fetch(`/api/minor-access${query}`, { cache: "no-store" })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Could not check consent status.");
        return body as MinorAccessStatus;
      })
      .then(data => {
        if (cancelled) return;
        setStatus(data);
        setError(null);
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

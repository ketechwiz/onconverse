"use client";

export async function ensurePatientLogs(patientIds: string[]): Promise<{ created: number; error: string | null }> {
  const uniqueIds = [...new Set(patientIds)].filter(id => /^[0-9a-f-]{36}$/i.test(id));
  let created = 0;
  for (let start = 0; start < uniqueIds.length; start += 30) {
    const ids = uniqueIds.slice(start, start + 30);
    let remaining = 0;
    do {
      try {
        const response = await fetch("/api/physician/patient-logs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ patientIds: ids }),
        });
        const result = await response.json().catch(() => ({})) as { created?: number; remaining?: number; error?: string };
        if (!response.ok) return { created, error: result.error ?? "Could not create Patient Logs." };
        const batchCreated = Number(result.created) || 0;
        created += batchCreated;
        remaining = Number(result.remaining) || 0;
        if (remaining > 0 && batchCreated === 0) return { created, error: "Patient Log generation made no progress." };
      } catch {
        return { created, error: "Could not reach the Patient Log service." };
      }
    } while (remaining > 0);
  }
  return { created, error: null };
}

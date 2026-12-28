import "server-only";
import { Pool } from "pg";
import type { MinorAccessStatus } from "@/lib/minor-access-types";

const CONSENT_VERSION = "platform-consent-v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let pool: Pool | undefined;

function database(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  pool ??= new Pool({ connectionString });
  return pool;
}

export class MinorAccessDeniedError extends Error {}
export class MinorAccessInputError extends Error {}

export async function getMinorAccessStatus(actorId: string, patientId = actorId): Promise<MinorAccessStatus> {
  if (!UUID.test(actorId) || !UUID.test(patientId)) throw new MinorAccessInputError("Invalid account ID.");
  const { rows } = await database().query<{
    account_type: string | null;
    connected: boolean;
    guardian_consented: boolean;
    child_consented: boolean;
  }>(`
    select p.account_type,
      exists (
        select 1 from public.family_links l where l.child_id = p.user_id
      ) as connected,
      exists (
        select 1 from public.minor_access_consents c
        join public.family_links l on l.child_id = c.patient_id and l.parent_id = c.guardian_id
        where c.patient_id = p.user_id and c.consent_version = $3
      ) as guardian_consented,
      exists (
        select 1 from public.minor_access_consents c
        join public.family_links l on l.child_id = c.patient_id and l.parent_id = c.guardian_id
        where c.patient_id = p.user_id and c.consent_version = $3 and c.child_consented_at is not null
      ) as child_consented
    from public.profiles p
    where p.user_id = $1
      and ($1 = $2 or exists (
        select 1 from public.family_links l where l.parent_id = $2 and l.child_id = p.user_id
      ))
  `, [patientId, actorId, CONSENT_VERSION]);

  const row = rows[0];
  if (!row) throw new MinorAccessDeniedError("You are not connected to this child account.");
  if (row.account_type !== "child") {
    return { required: false, connected: true, guardian_consented: true, child_consented: true, allowed: true };
  }
  const status = {
    required: true,
    connected: row.connected,
    guardian_consented: row.guardian_consented,
    child_consented: row.child_consented,
  };
  return { ...status, allowed: status.connected && status.guardian_consented && status.child_consented };
}

export async function acknowledgeMinorAccess(actorId: string, patientId = actorId): Promise<void> {
  if (!UUID.test(actorId) || !UUID.test(patientId)) throw new MinorAccessInputError("Invalid account ID.");
  const db = database();
  const client = await db.connect();
  try {
    await client.query("begin");
    if (actorId === patientId) {
      const { rowCount } = await client.query(`
        update public.minor_access_consents c
        set child_consented_at = now()
        from public.profiles p
        where c.patient_id = $1
          and c.patient_id = p.user_id
          and p.account_type = 'child'
          and c.consent_version = $2
          and exists (
            select 1 from public.family_links l
            where l.child_id = c.patient_id and l.parent_id = c.guardian_id
          )
      `, [patientId, CONSENT_VERSION]);
      if (!rowCount) throw new MinorAccessDeniedError("A connected guardian must give permission first.");
    } else {
      const { rowCount } = await client.query(`
        insert into public.minor_access_consents
          (patient_id, guardian_id, guardian_consented_at, child_consented_at, consent_version)
        select p.user_id, $2, now(), null, $3
        from public.profiles p
        join public.family_links l on l.child_id = p.user_id and l.parent_id = $2
        where p.user_id = $1 and p.account_type = 'child'
        on conflict (patient_id) do update set
          guardian_id = excluded.guardian_id,
          guardian_consented_at = now(),
          child_consented_at = case
            when minor_access_consents.guardian_id = excluded.guardian_id
              and minor_access_consents.consent_version = excluded.consent_version
            then minor_access_consents.child_consented_at
            else null
          end,
          consent_version = excluded.consent_version
      `, [patientId, actorId, CONSENT_VERSION]);
      if (!rowCount) throw new MinorAccessDeniedError("You must be connected to this child account first.");
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

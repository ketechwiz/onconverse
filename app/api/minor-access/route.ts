import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { acknowledgeMinorAccess, getMinorAccessStatus, MinorAccessDeniedError, MinorAccessInputError } from "@/lib/minor-access-server";

export const runtime = "nodejs";

async function signedInUser() {
  const sb = await supabaseServer();
  if (!sb) return { error: NextResponse.json({ error: "Accounts are not available." }, { status: 503 }) };
  const { data: { user }, error } = await sb.auth.getUser();
  if (error) return { error: NextResponse.json({ error: "Could not verify account access." }, { status: 401 }) };
  if (!user) return { error: NextResponse.json({ error: "Sign in to continue." }, { status: 401 }) };
  return { user };
}

function responseForError(error: unknown) {
  if (error instanceof MinorAccessInputError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof MinorAccessDeniedError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
  console.error("Minor access request failed:", error);
  return NextResponse.json({ error: "Could not verify or save consent. Check the server database configuration." }, { status: 503 });
}

export async function GET(req: Request) {
  const auth = await signedInUser();
  if (auth.error) return auth.error;
  const requestedPatient = new URL(req.url).searchParams.get("patientId");
  try {
    const status = await getMinorAccessStatus(auth.user.id, requestedPatient || auth.user.id);
    return NextResponse.json(status, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return responseForError(error);
  }
}

export async function POST(req: Request) {
  const auth = await signedInUser();
  if (auth.error) return auth.error;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const patientId = "patientId" in body ? body.patientId : undefined;
  if (patientId !== undefined && typeof patientId !== "string") {
    return NextResponse.json({ error: "Invalid child account ID." }, { status: 400 });
  }
  try {
    await acknowledgeMinorAccess(auth.user.id, patientId || auth.user.id);
    return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return responseForError(error);
  }
}

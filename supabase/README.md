# Supabase setup

Onconverse is local-first: it works with no backend. Supabase adds optional account sync and opt-in research sharing.

## 1. Create a project
Make a new Supabase project just for Onconverse (do not reuse a project that holds other data). Pick a region close to your users.

## 2. Apply the schema
The app depends on the **entire migration chain**, not just the initial migration. From the repository root, install the Supabase CLI if needed, then run:

```bash
supabase login
supabase link --project-ref <ref>
supabase db push
```

This applies all pending files in `migrations/` in timestamp order, including the account and password-auth functions. Review the SQL and confirm the target project before pushing.

If the initial migration was previously pasted into the SQL Editor, first mark that migration as already applied so the CLI does not try to run it a second time:

```bash
supabase migration repair --status applied 20261124000000
supabase db push
```

If other migrations were already run manually, mark each of those versions as applied too. Alternatively, continue in the SQL Editor with only the migrations that have not yet been applied.

If applying migrations through the Dashboard SQL Editor instead, run **every** `migrations/*.sql` file in timestamp order, starting with `20261124000000_onconverse_init.sql` and ending with the newest migration in the repository. Do not apply only the initial migration; it does not create the schema and RPC functions required by the current app.

The initial migration creates the research tables below. Later migrations add the profiles, account and role-management tables, patient/physician records, minor platform-consent workflow, and supporting functions used by the app:
| Table | Purpose | Who can read |
|---|---|---|
| `user_state` | One row per synced browser key (profile, chats, memory...) | the owner only |
| `research_answers` | Measurements for each answer (no text) | owner, and researchers |
| `study_responses` | Comprehension study rows | owner, and researchers |
| `clinician_ratings` | Clinician reviews of answers | owner, and researchers |

Every table has row level security on. Research tables are insert-only for signed-in users. `delete_my_data()` lets a user erase everything they sent.

## 3. Auth
In **Authentication > Sign In / Providers**, make sure the **Email** provider is enabled. The app signs in with an email-and-password token grant; it does not use magic-link sign-in. The SQL account-creation functions generate an internal synthetic email for usernames and mark it confirmed, so users sign in with their username and password. Older accounts can use their email address.

The password sign-in flow does not need a redirect URL. If enabling password recovery or other email links later, set **Site URL** and add the relevant callback URLs under **Authentication > URL Configuration**.

## 4. Environment variables
```
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
```
The legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` is also supported. Set the values in `.env.local` and in Vercel (Production and Preview), then restart the dev server or redeploy; `NEXT_PUBLIC_*` values are embedded at build time. Use the URL and publishable/anon key from the **same** project. Never put the `service_role` key in the app.

## Troubleshooting password sign-in

If the browser reports `400` for `/auth/v1/token?grant_type=password`, open that request in DevTools **Network** and inspect its JSON response:

- `Invalid login credentials`: check the username spelling and password, and confirm the account exists in this same Supabase project. A 400 is the normal Auth response for unknown credentials.
- Email/password provider disabled: enable the **Email** provider as described above.
- If account creation fails or the app reports a missing function/table, check that all migrations were applied successfully, especially `20261128000200_accounts_v2.sql` and `20261129000000_accounts_v3.sql`.
- Confirm the deployed URL and key point to the same project. After changing deployment variables, rebuild/redeploy the app.
- Apply `20261228000000_minor_platform_consent.sql` before deploying the guardian-consent gate. If the app reports `Could not find the function public.minor_access_status(p_patient) in the schema cache`, apply pending migrations with `supabase db push`. If that migration is already marked applied, run `NOTIFY pgrst, 'reload schema';` in the Supabase SQL Editor to refresh the API schema cache. Signed-in child accounts fail closed if the consent-status function is unavailable.

## 5. Make a researcher account
Researchers see all shared rows. Grant the role from the SQL editor (it lives in `app_metadata`, which users cannot edit):
```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"researcher"}' where email = 'you@example.com';
```
Researchers read `research_answers_export` and `study_responses_export`, which hide account ids.

## Before real participants
Sharing is off by default. Do not enable it for children until your school or fair review committee (and a parent or guardian) has approved the study.

# Changes — 2026-12-28

Snapshot of the working-tree changes present when this document was created. It covers the 10 modified tracked files and 6 new files; it is a change summary, not a verbatim patch.

## Entry and product information

- **`app/page.tsx`** — Replaces the previous product landing page with an entry page for signing in, creating an account, or continuing as a guest. Account creation offers account-type choices; signed-in users are redirected to chat.
- **`app/info/page.tsx` (new)** — Adds a product overview with an interactive age/question demo using the built-in response engine, metrics, audience and workflow descriptions, research-tool links, and safety/privacy information.
- **`components/Shell.tsx`** — Adds navigation to the info page and updates the home/info page chrome. For guests, shows an adult-access prompt and stores the adult confirmation in local storage; for child accounts, restricts pages until account setup and required consent are complete, except for the pages needed to connect and complete consent.
- **`app/account/page.tsx`** — Sends successful sign-ins and post-signup users to chat, accepts an initial account type from the `type` query parameter, and updates under-18 setup guidance to require a connected guardian and both checklists before chat.

## Guest access

- **`lib/guest-access.ts` (new)** — Defines the 10-question guest limit and helpers that count user prompts across saved conversations and detect when the limit is reached.
- **`app/chat/page.tsx`** — Counts guest prompts across conversations, prevents sending further prompts at the limit, and replaces the composer with account creation/sign-in links. Also displays account-type and minor-consent gates for signed-in users.
- **`app/api/chat/route.ts`** — Checks authenticated users' account type and, for child accounts, requires successful verification of allowed minor access before processing chat requests. Returns explicit authorization or verification errors when checks fail.

## Parent/guardian permission and child agreement

- **`supabase/migrations/20261228000000_minor_platform_consent.sql` (new)** — Adds a private consent table and authenticated RPC functions to check access and record guardian permission or child agreement. Access is allowed only for connected child accounts with both acknowledgements for the current consent version.
- **`lib/minor-access.ts` (new)** — Adds a hook for loading and refreshing the current user's or a connected child's access status.
- **`components/MinorAccess.tsx` (new)** — Adds the guardian and child consent checklist UI, including status, required acknowledgements, and error/loading states.
- **`app/chat/page.tsx`** — Presents the child checklist and connection guidance when the signed-in child account is not yet allowed to chat.
- **`app/parent/page.tsx`** — Displays the guardian checklist for each connected child account.
- **`app/privacy/page.tsx`** — Documents that guardian permission and the young person's agreement are required for child patient accounts, and distinguishes platform access from research participation.

## Styling

- **`app/globals.css`** — Adds styles for the revised home entry page, account-type options, guest-access gate and limit notice, minor-consent checklist, and access gates; also adjusts small-text styling for young users.

## Documentation and tests

- **`README.md`** — Documents the `/info` overview, adult guest access and its 10-question limit, and the child-account permission/agreement requirement.
- **`supabase/README.md`** — Updates migration-chain guidance to include the minor-consent migration and warns that signed-in child access fails closed when its status function is unavailable.
- **`tests/guest-access.test.ts` (new)** — Tests counting user prompts across conversations and the boundary at 10 guest questions.

## Files included

### Modified

`README.md`, `app/account/page.tsx`, `app/api/chat/route.ts`, `app/chat/page.tsx`, `app/globals.css`, `app/page.tsx`, `app/parent/page.tsx`, `app/privacy/page.tsx`, `components/Shell.tsx`, `supabase/README.md`

### New

`app/info/page.tsx`, `components/MinorAccess.tsx`, `lib/guest-access.ts`, `lib/minor-access.ts`, `supabase/migrations/20261228000000_minor_platform_consent.sql`, `tests/guest-access.test.ts`

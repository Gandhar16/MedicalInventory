# KDMC Store Management public demo

**Coded by Gandhar.**

Live demo: https://kdmc-store.vercel.app

The unconfigured build is a static, interactive demonstration app with synthetic seed data, browser-local state, and a simulated role switcher. Configure Supabase to enable email/password sign-in, invite-based account creation, profile-based role assignment, and server-checked access to the assigned facility branch. Authentication does not convert the current sample inventory and patient records into shared cloud data; those transactions remain browser-local until a separate operational data migration is completed.

UPHC/RPHC ordering is demonstrated in two stages: the centre groups pending child-facility requests into one editable, item-wise upstream order; the upstream shipment is received into the centre's own stock; then the centre decides and fulfils each original child request. If stock is sourced from a peer HWC, that HWC approves and dispatches it to the parent centre first. The parent confirms receipt and then dispatches it onward to the requesting HWC. The original request stays open until the requesting facility receives the stock.

Divisional stores can batch the UPHC/RPHC orders directly below them in the same way, adjust or omit item quantities, and add another catalogue medicine to the combined order. Stock screens have facility, category, product, batch, and expiry filters, and show cost per unit plus total item value across its batches. CDS and officers above CDS have an insights dashboard for issue activity by facility/product, current valuation, near-expiry value, and expired stock still on hand. The fresh demo seeds fictional issue records and an expired batch so the dashboard has examples on first load. These insights use synthetic costs and data; they do not establish actual wastage or facility performance without complete operational records.

Do not enter real patient, Aadhaar, phone, address, facility, or inventory data. In authenticated mode, names and roles are loaded from the account service, but all stock, request, transfer, dispensing, and patient activity shown in the app is still synthetic browser-local demo data. The patient directory is not a server-backed cross-device directory. Names are visible, while phone and address are displayed as `XXX`; Aadhaar displays only its last three digits. Only Aadhaar's last three digits are retained. Patient-profile encryption at rest is a later requirement and is not implemented in this demo. Before real KDMC operations, migrate operational records to scoped database tables with row-level policies, complete privacy/security review, encryption and key management, backups, retention controls, and, if Aadhaar is used within the applicable UIDAI requesting-entity ecosystem, an approved Aadhaar Data Vault design.

## Account sign-in and facility scope

The authenticated build uses Supabase Auth and Postgres. Public self-registration is disabled. An administrator invites a work email, chooses a role and facility, and the recipient sets a password from the invitation. A profile is bound to one facility. Facility administrators and supervisors see their own facility and descendants; counters and readers at a parent facility can read that branch, while HWC counter and reader accounts see only their assigned HWC. CDS Purchase Department accounts see CDS only. Account invitations are checked by a Vercel Function against the hierarchy before Supabase creates them. HWC A cannot see HWC B, and UPHC X cannot see another UPHC's descendants.

To enable it:

1. Create a Supabase project and apply `supabase/migrations/202612040001_accounts_and_facility_scope.sql`.
2. Copy `supabase/templates/facility_roster.csv`, fill it with the authoritative KDMC facility roster, and prepare a validated SQL import with `node scripts/prepare-facility-roster.js --input facility_roster.csv --output facility_roster.sql`. The tool checks unique IDs, the CDS→DS→UPHC/RPHC→HWC parent types, active-parent consistency, and parent-first import order. Review and apply the generated upsert in Supabase SQL Editor or with `psql`. Do not use the fictional sample facilities as the official roster; the CSV template contains headers only.
3. Disable public sign-ups in Supabase Auth. Configure email delivery (SMTP), the app's Site URL, and the invitation/password-reset redirect URL.
4. Create or invite the first CDS administrator in Supabase Auth, then insert that user's profile into `public.user_profiles` with `role='facility_admin'` and `facility_id='cds'`. This is the bootstrap account that can invite subsequent users.
5. Set `KDMC_SUPABASE_URL`, `KDMC_SUPABASE_ANON_KEY`, `KDMC_SUPABASE_SERVER_KEY`, and `KDMC_APP_URL` in Vercel. Use Supabase's server-only secret key (or legacy `service_role` key). Never add it to `public/index.html` or a `NEXT_PUBLIC_*` variable.
6. Redeploy. On Vercel, authentication is required and a missing URL/key fails closed; it will not expose the role picker as a fallback. A local build with no auth configuration remains the clearly labeled sample-data demo.

The SQL policies protect reads of facility and profile records. The application currently keeps the inventory workflow in browser-local demo state; those records do not yet have database row-level policies or cross-device persistence. Do not use authenticated mode with real KDMC operations until that data layer has been migrated and tested.

## Build and test

```powershell
npm ci
npx playwright install chromium
npm test
```

The build writes a review copy to `dist/KDMC_Store_Management_Demo.html` and the static deployment entry point to `public/index.html`. Set `DEMO_OUTPUT_DIR` to write the review copy to another folder. The browser tests use the Chromium browser installed by Playwright.

## Deploy to Vercel

```powershell
vercel login
vercel --prod
```

The Vercel project publishes `public/`, but every Vercel build requires Supabase authentication configuration. If the Supabase URL or public key is missing, the deployment intentionally shows a locked sign-in screen instead of the demo role switcher. Configure the values above, apply the migration, load the facility roster, and create the first administrator before deploying. The local sample-data build remains available without those settings for demonstrations with fictional data.

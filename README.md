# KDMC Store Management public demo

**Coded by Gandhar.**

Live demo: https://kdmc-store.vercel.app

This is a static, interactive demonstration app for showcasing the proposed KDMC facility inventory flows. It uses synthetic seed data, browser-local state, and a role switcher for demonstration. It has no server-side authentication, database, email delivery, or shared records.

UPHC/RPHC ordering is demonstrated in two stages: the centre groups pending child-facility requests into one editable, item-wise upstream order; the upstream shipment is received into the centre's own stock; then the centre decides and fulfils each original child request. If stock is sourced from a peer HWC, that HWC approves and dispatches it to the parent centre first. The parent confirms receipt and then dispatches it onward to the requesting HWC. The original request stays open until the requesting facility receives the stock.

Divisional stores can batch the UPHC/RPHC orders directly below them in the same way, adjust or omit item quantities, and add another catalogue medicine to the combined order. The stock page starts with value cards for facilities within the current role's scope; selecting a facility opens category-grouped batches or the full item list. CDS assigns a category when it creates a catalogue product.

Do not enter real patient, Aadhaar, phone, address, facility, or inventory data. Dispensing history is anonymized before local storage; the Aadhaar value is reduced to its last four digits in app memory and is never sent to a server. A production KDMC system needs an authenticated backend, a database, audited role/branch authorization, privacy/security review, backups, and retention controls before operational use.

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

The Vercel project is configured to build the static app and publish `public/`. No secrets or environment variables are required for this sample-data demo.

# KDMC Store Management public demo

**Coded by Gandhar.**

Live demo: https://kdmc-store.vercel.app

This is a static, interactive demonstration app for showcasing the proposed KDMC facility inventory flows. It uses synthetic seed data, browser-local state, and a role switcher for demonstration. It has no server-side authentication, database, or email delivery. Only the demo patient directory is shared between simulated roles, and only within one browser.

UPHC/RPHC ordering is demonstrated in two stages: the centre groups pending child-facility requests into one editable, item-wise upstream order; the upstream shipment is received into the centre's own stock; then the centre decides and fulfils each original child request. If stock is sourced from a peer HWC, that HWC approves and dispatches it to the parent centre first. The parent confirms receipt and then dispatches it onward to the requesting HWC. The original request stays open until the requesting facility receives the stock.

Divisional stores can batch the UPHC/RPHC orders directly below them in the same way, adjust or omit item quantities, and add another catalogue medicine to the combined order. Stock screens have facility, category, product, batch, and expiry filters, and show cost per unit plus total item value across its batches. CDS and officers above CDS have an insights dashboard for issue activity by facility/product, current valuation, near-expiry value, and expired stock still on hand. The fresh demo seeds fictional issue records and an expired batch so the dashboard has examples on first load. These insights use synthetic costs and data; they do not establish actual wastage or facility performance without complete operational records.

Do not enter real patient, Aadhaar, phone, address, facility, or inventory data. The patient directory lets all simulated roles search profiles in the current browser; it is not a server-backed cross-device directory and offers no real access control. Names are visible, while phone and address are displayed as `XXX`; Aadhaar displays only its last three digits. Patient name, phone, and address are saved in that browser to demonstrate lookup, and only Aadhaar's last three digits are retained. Full Aadhaar numbers are never saved. Patient-profile encryption at rest is a Phase 2 requirement and is not implemented in this static browser demo. Production requires an authenticated backend, a database, audited role/branch authorization, privacy/security review, encryption and key management, backups, retention controls, and, if Aadhaar is used within the applicable UIDAI requesting-entity ecosystem, an approved Aadhaar Data Vault design.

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

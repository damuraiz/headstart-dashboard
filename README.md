# HeadStart ECA Picker

Unofficial family planner for HeadStart ECAs in Terms 2 and 3, 2026–2027. The app is static, and profiles and choices stay in browser `localStorage`. Returning families get a read-only Term 1 archive built from the final published Term 1 snapshot. New-period activity choices start empty.

## Local development

Requirements: Node.js 20 or newer.

```bash
npm ci
npm run dev
npm test
npm run build
```

Vite serves the application under `/eca-picker/`. The production output is written to `dist`.

## Catalogue snapshot

The published build reads the committed `src/data/activities.generated.json`; it never fetches Google Sheets in a visitor's browser. To refresh the snapshot:

```bash
npm run sync:data:check
npm run sync:data
npm test
```

The check command reads both campus sheets and compares them with the committed snapshot. It validates the period, campus and academic year from the sheet content. The write command applies audited overrides, calculates a stable content revision, preserves retired activities for the current period, and writes `src/data/sync-report.generated.json`. Review the report before committing. Unknown fees are marked as pending, and activities with an unknown time are unavailable. Public Google CSV can omit rows with formula errors; the release report includes observations from the school sheets for the initial Term 2 & 3 import.

## GitHub Pages

In repository Settings → Pages, select **GitHub Actions**. The workflow tests and builds on pushes to `main` and publishes `dist`. Assets resolve relative to the app so the same artifact can be checked at the Pages preview address and the custom domain. The root page leads to `./eca-picker/`.

The production address is `https://headstart.dnx.team/eca-picker/`. Verify the subdomain for the GitHub account, set it as the project’s custom domain, then point the `headstart` CNAME at `damuraiz.github.io` in DNS-only mode. Enable Enforce HTTPS when the certificate is ready. Preserve the existing HTTPS origin so browser storage is available across the move.

The build sets a CSP and referrer policy in HTML. GitHub Pages does not support the custom HTTP response headers previously configured on Cloudflare Pages.

For a hosting rollback, restore the previous proxied `headstart-dashboard.pages.dev` CNAME and verify the Cloudflare Pages custom-domain binding and HTTPS. The Term 1 deployment remains available in Cloudflare Pages, and legacy storage keys remain readable by it until the parent clears their data.

## Analytics

Set the repository variable `VITE_GA_MEASUREMENT_ID` to the dedicated ECA Picker GA4 web stream ID and redeploy. In GA4, disable Enhanced Measurement and advertising features. Run a Realtime check after allowing analytics on the production site. The Google tag loads after consent on the production hostname and receives a page-view for the canonical URL without any planner inputs. Visitors can change their decision via **Analytics preferences**.

## Product boundaries

This planner estimates fees and helps compare schedules. It does not book an ECA, verify live availability, or replace the official Parent Portal. ECA titles are retained in English to match school data. The interface supports English, Russian, Chinese, French, Thai, Spanish, and German.

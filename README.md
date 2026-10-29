# Engineering Workbench

A browser-based toolkit for manufacturing engineers' day-to-day work: downtime and OEE tracking, SPC and process capability, PFMEA and root-cause analysis, engineering change control, shift handovers and the shop-floor calculators you reach for every day.

It is a static single-page app (React + TypeScript + Vite). There is no server and no account: everything you enter is stored in your browser's `localStorage`, and every table can be exported to CSV.

## Modules

| Module | What it does |
| --- | --- |
| **Dashboard** | Headline numbers from every module on one page. |
| **Downtime & OEE** | Downtime event log with filters, Pareto of losses (by category or machine) with the 80% vital few, MTBF / MTTR / availability per machine, daily downtime trend, and a per-shift OEE log with trend. |
| **SPC & Capability** | Named datasets with spec limits; X̄-R (n = 2–10) or I-MR (n = 1) control charts; Western Electric run rules; Cp, Cpk, Pp, Ppk and estimated PPM; histogram against spec limits. |
| **PFMEA & Root Cause** | PFMEA worksheet with RPN and AIAG-VDA (2019) Action Priority, before/after re-rating; 5 Whys; fishbone (Ishikawa, 6M) diagrams; 8D reports with progress tracking. |
| **Changes & Handover** | Engineering change notices with an enforced approval workflow and audit history; structured shift handover with carry-over of open issues; action-item tracker with overdue flags. |
| **Calculators** | Takt time and staffing, OEE, tolerance stack-up (worst case and RSS), line balancing, and unit conversions (length, torque, pressure, temperature, force, Ra). |

## Getting started

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the dev server with hot reload. |
| `npm run build` | Type-check and build the static site into `dist/`. |
| `npm run preview` | Serve the production build locally. |
| `npm test` | Run unit and component tests (Vitest + React Testing Library). |
| `npm run e2e` | Run end-to-end tests in Chromium, desktop and mobile viewports (Playwright). Run `npx playwright install chromium` once first. |
| `npm run lint` | ESLint. |
| `npm run typecheck` | TypeScript project build check. |

## Testing

- **Unit and component tests** (Vitest + React Testing Library, 370+ tests): every formula and workflow rule has hand-checked expectations, including edge cases such as zero times, one-sided specs, asymmetric tolerances, overlapping downtime, timezone-safe due dates, and corrupt saved data. The AIAG-VDA Action Priority table is checked across all 1,000 S/O/D combinations.
- **End-to-end tests** (Playwright, 42 scenarios × desktop and mobile): real user journeys through every module, CSV export, persistence across reloads, recovery from corrupt `localStorage`, and a check that no page scrolls sideways.
- **CI** (`.github/workflows/ci.yml`) runs lint, type-check, unit and end-to-end tests on every push and pull request.

## Project layout

```
src/
  App.tsx                 routes and navigation
  components/ui.tsx       shared UI kit (cards, fields, stats, tabs, badges)
  lib/                    storage, CSV export, number formatting
  modules/<name>/
    index.tsx             the module's page
    summary.ts            tiles the module contributes to the dashboard
    *.ts                  pure calculation / workflow logic
    *.test.ts(x)          unit and component tests
e2e/                      Playwright end-to-end tests
```

Each module keeps its maths and workflow rules in plain TypeScript functions, separate from the React components, so they can be unit-tested directly.

## Data and privacy

All data lives in `localStorage` under keys prefixed with `mew:`. Clearing site data for the app removes it. Nothing is sent to a server. Use the CSV export buttons to back up or share records.

## Deployment

The build is a fully static site with relative asset paths and hash-based routing, so `dist/` can be served from any static host or sub-path. The included GitHub Actions workflow (`.github/workflows/pages.yml`) publishes it to GitHub Pages. Enable Pages for the repository first (Settings → Pages → Source: GitHub Actions; private repositories need a paid GitHub plan for Pages), then run the workflow from the Actions tab. To deploy on every push, add a `push: branches: [main]` trigger to the workflow.

## Disclaimer

The calculators and statistics are aids for engineering judgement, not a substitute for it. Verify results that feed safety-critical or customer-facing decisions against your organisation's approved methods.

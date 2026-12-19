# Manufacturing Engineering Workbench

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Engineering%20Workbench-0f766e?style=flat-square&logo=vercel)](https://ronald-andrews-automation.vercel.app/workbench/index.html)
[![React 19](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react)](https://react.dev)
[![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-3178c6?style=flat-square&logo=typescript)](https://www.typescriptlang.org)
[![Unit Tests](https://img.shields.io/badge/Vitest-384%20passed-16a34a?style=flat-square&logo=vitest)](#verification--testing)
[![E2E Tests](https://img.shields.io/badge/Playwright-43%20journeys%20×%202%20viewports-2d4552?style=flat-square&logo=playwright)](#verification--testing)
[![Offline First](https://img.shields.io/badge/Mode-100%25%20Client--Side%20%2F%20Zero%20API%20Keys-475569?style=flat-square)](#instant-offline-demo-mode)

A zero-backend, shop-floor-ready web workbench built for manufacturing, quality, and controls engineers. Replaces fragmented Excel calculators, stale PFMEA spreadsheets, and manual OEE/SPC scripts with one audited TypeScript toolkit that runs locally in any browser with **zero server setup and zero API keys**.

**Live Demo:** [https://ronald-andrews-automation.vercel.app/workbench/index.html](https://ronald-andrews-automation.vercel.app/workbench/index.html)

---

## Engineering Problem Solved

Manufacturing engineers lose hours every week bouncing between disconnected spreadsheets for process capability (`Cpk`/`Ppk`), Pareto downtime analysis, AIAG-VDA PFMEA scoring, 8D containment tracking, engineering change workflows, and takt/line-balance calculations—often with silent formula errors, inconsistent control-chart constants, or broken state on shared plant PCs.

**Manufacturing Engineering Workbench** consolidates these five core engineering workflows into a single statically deployable React + TypeScript application where:
- Every statistical formula, state machine, and standard lookup table lives in **pure, side-effect-free TypeScript** verified against hand-calculated engineering benchmarks.
- All persistence uses defensive `localStorage` sanitizers (`mew:*`) behind per-module React error boundaries—corrupt browser data can never crash the app.
- Preloaded synthetic manufacturing datasets render live charts, capability indices, Pareto curves, PFMEA risk rankings, and ECN audit trails immediately on first open.

---

## Architecture

```mermaid
flowchart LR
    UI["React 19 + HashRouter Shell"] --> Dash["Dashboard (Live Module Tiles)"]
    UI --> EB["Per-Module ErrorBoundary + Safe Reset"]
    EB --> Lazy["Lazy-Loaded Engineering Modules"]

    subgraph Modules["Lazy-Loaded Feature Modules"]
        DT["Downtime & OEE (Pareto, MTBF/MTTR)"]
        SPC["SPC & Capability (X-bar/R, I-MR, Cp/Cpk)"]
        QA["PFMEA & Root Cause (AIAG-VDA, 5 Whys, 6M, 8D)"]
        CHG["Changes & Handover (ECN State Machine)"]
        CALC["Calculators (Takt, OEE, Stack-Up, Line Balance)"]
    end

    Lazy --> Modules
    Modules --> Logic["Pure Domain Logic (Zero React/DOM)"]
    Logic --> Store["Sanitized localStorage (mew:*)"]
    Logic --> CSV["CSV Export Engine"]
```

---

## Verified Engineering Capabilities

| Module | Engineering Capabilities | Preloaded Demo Dataset |
| --- | --- | --- |
| **Dashboard** | Live roll-up tiles across all 5 modules read safely from persisted/seeded state without side effects. | Aggregates all seeded modules immediately on load. |
| **SPC & Capability** | ASTM STP 15D / Montgomery control-chart constants (`n = 1..10`); **X̄-R** (`n = 2–10`) & **I-MR** (`n = 1`) charts; Western Electric run rules; **Cp, Cpk, Pp, Ppk** (two-sided & one-sided specs) and estimated/observed PPM; histogram with scaled normal overlay; ambiguous comma/thousands warnings. | **2 datasets:** `OP20 shaft` (125 pts, 25×5 subgroups, `Cp = 1.66`, `Cpk = 1.47`, late shift) and `Cover bolt torque` (30 individuals, I-MR, one-sided LSL, `Cpk = 1.13`). |
| **Downtime & OEE** | Event log with category/machine filters; overlapping-stoppage merging; **80% vital-few Pareto** chart; recovery planner with overlap-aware line comparisons; per-machine **MTBF, MTTR & Availability**; daily downtime trend; shift OEE log with clamped >100% performance flagging. | **15 stoppages** across the trailing 13 days + **6 shift OEE records** (`Line 1`, 480-min shifts). |
| **PFMEA & Root Cause** | PFMEA worksheet with **RPN** and full **AIAG-VDA (2019) Action Priority** (`H`/`M`/`L`) lookup + before/after re-rating; **5 Whys** with completion gates; interactive **6M Fishbone (Ishikawa)** SVG diagram; **8D (D0–D8)** tracker with IS/IS NOT and close validation. | **4 seeded PFMEA failure modes** (`OP20` press-fit, `OP30` MIG weld, `OP40` bolt torque, `OP50` leak test). |
| **Changes & Handover** | **ECN workflow** (`Draft → Submitted → Under review → Approved/Rejected → Implemented → Closed`) with enforced legal transitions, required rejection rationale, and audit log; **Shift Handover** with line-matched open-issue carry-over; overdue-flagged **Action Tracker**. | **3 seeded ECNs** (`BRK-2210`, `FIX-0451`, `HSG-7730/7731`) in Draft, Under review, and Approved states. |
| **Shop-Floor Calculators** | **Takt Time & Line Staffing** (daily capacity vs. demand); **OEE** breakdown; **Tolerance Stack-Up** (Worst Case & RSS); **Line Balancing** (sequential fill vs. takt, bottleneck & takt efficiency); **Unit Converter** (length, torque, pressure, temperature, force, Ra). | Pre-populated working engineering inputs ready to adjust live. |

---

## Quick Start (3 Steps)

Requires **Node.js 20+**.

```bash
git clone https://github.com/Ronaldjandrews3/mfg-eng-workbench.git
cd mfg-eng-workbench
npm install && npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

---

## Instant Offline Demo Mode

No accounts, databases, or `.env` files are required:

1. **Dashboard (`/`)** — Opens immediately with populated KPI tiles computed from the shipped manufacturing datasets.
2. **SPC & Capability (`/#/spc`)** — Inspect the preloaded `OP20 shaft` X̄-R chart (`Cpk = 1.47`), switch to `Cover bolt torque` to inspect one-sided I-MR analysis (`Cpk = 1.13`), or paste raw measurements directly from Excel/Minitab.
3. **Downtime & OEE (`/#/downtime`)** — Review the 15 seeded stoppages, toggle Pareto grouping (Category vs. Machine), inspect MTBF/MTTR, or click **Clear demo data** to start logging a real line.
4. **PFMEA & Root Cause (`/#/quality`)** — Edit/re-rate seeded PFMEA failure modes to watch AIAG-VDA Action Priority update live, then switch to **5 Whys**, **Fishbone**, or **8D Reports**.
5. **Changes & Handover (`/#/changes`)** — Advance seeded ECNs through their legal approval states, create a shift handover, and export any register to CSV.

All edits stay strictly in your browser (`localStorage` keys prefixed `mew:`).

### Demo a downtime improvement in one minute

1. On the dashboard choose **Try the recovery planner** (`/#/downtime?view=recovery`). With a fresh demo log, a 50% cut to four mechanical stops would recover **127.5 line-minutes**, bringing downtime from 710 to 582.5 minutes. Expand **Inspect Mechanical stops** to trace the estimate.
2. Choose **Try overlapping stops**. The press stops for 60 minutes and the welder stops for 30, with 15 minutes in common. Halving the press stop trims 30 machine minutes but frees only **15 line minutes**. Move the slider to 25% and watch the gain fall to zero.
3. Choose **Return to logged stops** to try a different machine, category or date range. The sample works even after clearing demo data.

The planner shortens each matching unplanned stop from its original end, then clips both versions to the date range. It merges simultaneous stops on each line, including planned work and stops hidden by machine or category filters. The estimate assumes any stopped machine blocks its line. It does not predict throughput or change saved events or OEE records.

---

## Verification & Testing

- **384 Vitest unit & component tests** across **18 test files** (`npm test`) — hand-verified statistical formulas, edge cases (zero durations, one-sided specs, asymmetric tolerances, overlapping downtime intervals, timezone-safe dates, corrupt `localStorage` recovery), and an exhaustive **1,000-cell AIAG-VDA Action Priority cross-check** (`10 × 10 × 10` S/O/D matrix).
- **43 Playwright E2E journeys × 2 viewports** (86 total runs across Desktop Chrome and Pixel 7 mobile via `npm run e2e`) — full module workflows, CSV downloads, reload persistence, corrupt-storage recovery, horizontal-overflow checks, and zero console/page error assertions.
- **GitHub Actions CI** (`.github/workflows/ci.yml`) runs ESLint, TypeScript project build checks, Vitest, and Playwright on every push and PR.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite dev server with hot reload |
| `npm run build` | Type-check (`tsc -b`) and build static production bundle into `dist/` |
| `npm run preview` | Preview the production static build locally |
| `npm test` | Run all 384 Vitest unit & component tests |
| `npm run e2e` | Run all 43 Playwright journeys (desktop + mobile) |
| `npm run lint` | Run ESLint across the repository |
| `npm run typecheck` | Run strict TypeScript project checks |

---

## Project Layout

```text
src/
  App.tsx                     HashRouter navigation, lazy routes, per-module ErrorBoundary
  components/
    ErrorBoundary.tsx         Resilient module boundary with localStorage reset option
    ui.tsx                    Shared accessible UI kit (cards, stats, fields, tabs, badges)
  lib/                        Defensive localStorage, CSV exporter, number formatting
  modules/
    dashboard/                Cross-module live KPI roll-up
    calculators/              Takt, OEE, tolerance stack-up, line balance, unit conversions
    spc/                      X̄-R / I-MR charts, run rules, Cp/Cpk/Pp/Ppk, histogram
    downtime/                 Stoppage log, Pareto, MTBF/MTTR, shift OEE
    quality/                  PFMEA (AIAG-VDA 2019), 5 Whys, 6M Fishbone SVG, 8D reports
    changes/                  ECN approval state machine, shift handover, action items
e2e/                          43 Playwright user journeys (desktop + mobile)
```

---

## Disclaimer

Calculators, control charts, and risk-priority tables are engineering decision aids and do not replace formal organizational quality procedures or safety sign-off.

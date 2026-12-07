# Mahalaxmi Samprat Behara Traders (MSBT) - Digital Operating System & ERP

Welcome to the enterprise-grade Digital Operating System and ERP platform for **MAHALAXMI SAMPRAT BEHARA TRADERS (MSBT)**.

This system completely digitizes manual ledger keeping, trip sheets, registers, and receipts into a modern, robust, mobile-first dashboard and business intelligence platform designed specifically for agricultural trading and service environments.

---

## 🏗️ Project Architecture & File Structure

This project is structured as a monorepo-style codebase separating frontend, backend API, and database schemas cleanly:

```
MSBT/
├── package.json                          # Root orchestrator (runs frontend & backend concurrently)
├── README.md                             # Core documentation and engineering guide
├── deploy.sh                             # Ubuntu + Oracle Cloud Free Tier deployment script
├── database/                             # DB schemas & Supabase RLS/feature migrations
│   ├── schema.sql                        # Production PostgreSQL schema
│   ├── sqlite_schema.sql                 # Local SQLite development schema
│   ├── seed.sql                          # Initial master & testing seeds
│   ├── 001_enable_rls_customers.sql      # Supabase RLS policy for customers
│   ├── 002_enable_rls_remaining.sql      # Supabase RLS policies for core tables
│   └── 003_vehicle_trip_management.sql   # Vehicles, trips & trip_payments schema + RLS
├── server/                               # Express.js API Backend
│   ├── package.json                      # Backend dependencies
│   ├── server.js                         # Express API Server entrypoint
│   ├── config/                           # DB adapter (`db.js`: auto-switching SQLite / Postgres)
│   ├── controllers/                      # Auth, Dashboard, Customers, Seasons, Entries, Payments, Tasks, Vehicles
│   ├── middleware/                       # Auth (JWT), RBAC + burst cache, input validation
│   └── routes/                           # `/api/auth`, `/customers`, `/seasons`, `/entries`, `/payments`, `/dashboard`, `/tasks`, `/vehicles`
└── client/                               # Next.js 16 Frontend (App Router)
    ├── package.json                      # Client dependencies
    └── src/                              # Frontend source files
        ├── app/                          # App Router pages (dashboard, customers, vehicles, calendar, users, seasons, entries, payments, analytics, billing, audit, account, login)
        ├── components/                   # Reusable UI widgets, modals, GSAP/Framer motion & vehicle workspace components
        ├── contexts/                     # Global state (Auth, Interaction, Toast)
        └── utils/                        # Cached API client (`api.js`), export & canvas/PDF utilities
```

---

## ⚡ Quick Start & Setup

### Prerequisites
- Node.js (v18 or higher recommended)
- NPM (v9 or higher)

### 1. Install Dependencies
Run the install command from the root directory to automatically resolve packages in both client and server:
```bash
npm run install:all
```

### 2. Run Local Development (Zero-Config)
By default, the server switches to a local SQLite database (`database/msbt.db`) if PostgreSQL environment variables are not set. Simply run:
```bash
npm run dev
```
- **Frontend URL**: `http://localhost:3000` (Next.js dev server)
- **Backend API**: `http://localhost:5000` (Express server)

### 3. Production Database (PostgreSQL / Supabase)
When deploying with `DB_TYPE=postgres`, ensure the base schema (`database/schema.sql`) and incremental SQL migrations (`001_enable_rls_customers.sql`, `002_enable_rls_remaining.sql`, `003_vehicle_trip_management.sql`) have been executed in Supabase.

> **Note:** The root `dev` script uses `next dev --webpack` (not Turbopack). See the [Development Performance Diagnosis](#-development-performance-diagnosis-report) section below for the full rationale.

---

## 🔌 Core Tech Stack & Infrastructure Features

### 🔀 Auto-Switching Database Adapter (`db.js`)
The database module (`server/config/db.js`) provides a unified SQL adapter across local and cloud environments:
- **SQLite (Local Development)**: Zero-config local file storage (`database/msbt.db`) allowing developers to run the full stack immediately.
- **PostgreSQL (Production/Vercel)**: Automatically engages when `DB_TYPE=postgres` is set. Tuned for serverless concurrency with a connection pool limit (`max: 8`), rapid idle timeouts (`15s`), and `5s` connection timeouts so parallel controller queries do not queue behind socket limits.
- **Dynamic Query Translation**: Rewrites `?` placeholders into indexed `$1, $2` parameters for Postgres and translates SQLite date helpers (`strftime`) into Postgres `TO_CHAR` equivalents.
- **Exponential Backoff Connection Retry**: Retries PostgreSQL queries with exponential backoff across serverless cold starts.

### ⚡ Full-Stack Latency & Caching Architecture
- **Auth & RBAC Burst Cache (`server/middleware/auth.js`)**: Combines user status and permission loading into one query with a short `2500ms` TTL burst cache, reusing loaded permissions in `requirePermission` and immediately invalidating cached entries on user updates or deletions.
- **Parallelized Controller Reads (`Promise.all`)**: Dashboard, Analytics, Customers, Seasons, Calendar Tasks, Entries, Payments, and Vehicles execute independent aggregate queries concurrently and resolve N+1 season breakdowns via bulk `GROUP BY` queries.
- **Client GET Deduplication & Cache (`client/src/utils/api.js`)**: Deduplicates simultaneous identical `GET` requests in flight, serves cacheable reads from a `10s` TTL memory cache, and automatically clears the cache on any `POST`, `PUT`, `DELETE`, or session change.
- **Non-Blocking Workspace Updates**: Vehicle trip saves, edits, payments, and bill generation update local UI state immediately and refresh trip data cleanly in the background.

### 🏗️ Auto-Migrations & Verification
On startup, the adapter verifies core tables (`users`, `seasons`, `customers`, `entries`, `payments`, `invoices`, `audit_logs`, `tasks`) as well as vehicle dispatch tables (`vehicles`, `trips`, `trip_payments`), alters missing columns safely, and seeds default fleet vehicles in local development.

---

## ✨ Business Operations & Ledger Features

### 🚛 Vehicle & Trip Management Workspace (`/vehicles`)
- **Dedicated Fleet Dispatch**: Pre-configured and custom fleet vehicles with driver links to `/users` staff accounts, customer directory integration (`/customers`), and optional season linking (`/seasons`).
- **Dual Billing Modes**: Supports both **Fixed Rate** trips and **Per Kilometer** calculations with live distance estimation (`/api/vehicles/distance`) and map location autocomplete/reverse-geocoding (`/api/vehicles/reverse-geocode`).
- **Inline Trip Payments & Invoice PDFs**: Track `Unpaid`, `Partial`, and `Paid` balances directly inside trip rows or dispatch forms, and generate printable A4 trip invoices and downloadable PDFs.
- **Connected ERP Reporting**: Cross-links vehicle metrics, driver trip counts, and optional season or Monthly/Yearly period filters across Dashboard, Customers, Calendar, Seasons, Staff, and Analytics.

### ⏱️ Per-Minute Billing Engine & Calculations
To accommodate diverse machinery and labor logging, the entries module supports granular calculation modes:
- **Trip**: Used for transportation services (e.g., tractor trips). Total = `Quantity (No. of Trips) * Rate per Trip`.
- **Trade**: Used for commodities and trade goods. Total = `Quantity (Quintals/Units) * Rate per Unit`.
- **Minute**: Used for precise machine or labor logging in minutes. Total = `Quantity (Minutes) * Rate per Minute`.
- **Hour**: Used for hourly equipment leases where rate is recorded per minute. Total = `Quantity (Hours) * Rate per Minute * 60`.
This ensures billing transparency down to the exact minute.

### 👥 Inline Customer Creation
Operators can register and auto-select a new customer inline directly inside the **New Entry** dialog modal without interrupting the ledger creation flow.

### 📞 Optional Customer Contacts
The customer phone number is optional (`phone` value defaults to an empty string `""` if not provided), accommodating rural farmers and traders who may not have active contact details.

### 📄 Devotional Billing Receipts (A4 Print & PDF)
- **जय श्री श्याम Header**: Renders a professional, standard invoice layout with a traditional devotional invocation header ("॥ जय श्री श्याम ॥") honoring trading custom.
- **A4 PDF Download**: Utilizes client-side `html2canvas` and `jsPDF` for crisp A4 generation of both seasonal customer bills and vehicle trip invoices across desktop and mobile viewports.
- **Tailored CSS Print Stylesheet**: Includes page-break controls and element visibility styling so standard browser print (`Ctrl+P`) isolates the invoice container cleanly with signature fields.

---

## 🎨 Premium UI/UX & Interaction Design

- **Adaptive Tooltip System**: The custom `AdaptiveTooltip` component shifts styles based on the user's hardware:
  - **Desktop (Hover)**: Displays a lightweight floating tooltip balloon.
  - **Mobile (Touch)**: Displays a bottom-sheet slide-up panel triggered by long-pressing an element.
- **Warm Alabaster & Midnight Obsidian Themes**: Uses eye-friendly canvas backdrops (`#f6f5f0` warm alabaster linen and `#0a0b10` midnight obsidian) across dark and light modes.
- **Seasonal Pixel & Winter Snow Page Transitions & Smooth Scroll**: Automatically displays compact 60fps transparent crystalline snowflake sprites (`client/public/snow/*.svg`) during winter months (`Nov–Feb`) and re-applies the classic MSBT canvas `PixelTransition` pixel wipe once winter ends, paired with responsive desktop Lenis inertia (`lerp: 0.16`, `duration: 0.9`) and native touch scrolling on mobile.
- **Mobile-First Compact Workspaces**: Responsive layouts condense dispatch forms, summary grids, and trip cards cleanly on small screens while presenting full multi-column tables and side-by-side panels on laptops.
- **Data Export Center**: Exports entries dynamically through a wizard supporting Full Exports, Customer-wise Exports, and Season-wise Exports to formatted CSV or Excel files.

---

## 🛡️ Security Features
- **RBAC (Role-Based Access Control)**: Enforces granular permission checks (`view`, `create`, `edit`, `delete`, etc.) across all modules including Vehicle & Trip Management for Owner, Co-Owner, Manager, Accountant, and Employee roles.
- **Supabase Row Level Security (RLS)**: Incremental SQL migrations (`001`–`003`) enable RLS and `service_role` policies across all tables in PostgreSQL.
- **Parameterized Queries**: Protects database queries against SQL injection across SQLite and Postgres adapters.
- **Audit Logs**: Immutable activity records logged to `audit_logs` for entries, payments, customers, seasons, vehicles, and trips.
- **Helmet Security**: Sets secure HTTP headers via Helmet middleware.

---

## 🆕 Recent Performance & UX Upgrades

- **❄️ Seasonal Winter Snow Transition (Dec 2026):** Replaced route-change pixel blocks with compact, pre-rotated transparent crystalline snowflake SVGs (`client/public/snow/*.svg`) exclusively during winter months (`Nov–Feb`), automatically re-applying the classic MSBT `PixelTransition` pixel wave once winter ends.
- **🚛 Vehicle & Trip Management Module (Nov–Dec 2026):** Launched `/vehicles` with fleet management, fixed & per-km trip dispatch, distance lookup, inline payment tracking, printable A4 invoices (`TripInvoiceModal`), GSAP vehicle motion, and bidirectional links across Dashboard, Customers, Calendar, Staff, Seasons, and Analytics (with optional season and Monthly/Yearly period filters).
- **⚡ End-to-End Online Latency Optimization:** Combined `verifyToken` + permission queries with a 2.5s burst cache, raised Postgres pool `max` to `8`, parallelized controller queries across 7 backend modules via `Promise.all`, eliminated N+1 season queries, and added client `GET` deduplication/10s cache in `api.js` while keeping the signature MSBT `PixelTransition` page animation.
- **✨ Capsule-Free Editorial UI Cleanup:** Removed decorative status eyebrow pills and pulsing dot badges in headers/cards, standardized status indicators to compact rectangular ERP tags, and polished mobile and desktop workspace alignment.
- **📱 Mobile Billing UX & PDF Fix (August 08, 2026):** Forced an 800px desktop viewport width within `html2canvas`'s cloned iframe during PDF generation so mobile invoice PDFs export cleanly at full A4 scale with side-by-side signatures.
- **🗑️ Season Deletion & Cascading Cleanup (July 29, 2026):** Added atomic transaction-backed season deletion cleaning up associated entries and payments safely with audit logging.
- **⚡ N+1 Database Resolution & Session Persistence:** Aggregated customer revenue/collections into bulk SQL queries and preserved sessions across transient HTTP 500 responses, clearing stored tokens only on `401`/`403` auth errors.
- **🖱️ Standing Entry Modals & Type-Ahead Select:** Kept entry modals open for rapid batch entry and added keyboard type-ahead search in `Select` dropdowns alongside adaptive chart variables and metric scramble animations.

---

## 🚀 Oracle Cloud Free Tier Deployment (`deploy.sh`)

An auto-deployment script is included for deploying to Oracle Cloud or general Ubuntu 22.04 LTS servers. It:
1. Installs Node.js v20, Nginx, Certbot, and Python certificates.
2. Registers/runs services concurrently under **PM2 Process Manager** (`msbt-frontend` and `msbt-backend`).
3. Handles Oracle Cloud Ubuntu firewall (`iptables`) rules.
4. Builds the production Next.js application bundle.
5. Deploys an Nginx reverse proxy routing traffic from Port 80/443 to the backend API (`/api`) and Next.js frontend (`/`).

---

## 🩺 Development Performance Diagnosis Report

> **Classification:** Internal Engineering Record  
> **Project:** MSBT ERP  
> **Date:** 01 July 2026  
> **Framework:** Next.js 16.2.7 → 16.2.9 + React 19 + Express + SQLite  
> **Environment:** Windows 11, Node.js v24.14.0  
> **Hardware:** ASUS Vivobook 16X (Intel Core i5-13420H, 16 GB RAM, NVIDIA RTX 3050)  
> **Diagnosis Confidence:** ≈ 95% (based on controlled A/B test)

---

### Executive Summary

After extensive investigation, testing, and analysis, the root cause was identified as a **development-environment issue** rather than a hardware or application logic failure.

The critical discovery:

> Switching the development server from Turbopack to Webpack (`next dev --webpack`) **immediately and completely eliminated the severe lag.**

This confirms that the application's production code is fundamentally healthy and that the primary issue lies in the interaction between Turbopack, the project's workspace structure, and the local development environment.

---

### Symptoms Observed

The following symptoms occurred exclusively during `npm run dev` (local development):

| Symptom | Observed |
|---|---|
| Severe system-wide lag | ✅ Yes |
| Chrome unresponsive ("Rendering...") | ✅ Yes |
| Windows RAM usage at 100% | ✅ Yes |
| Disk I/O at 100% | ✅ Yes |
| Node.js memory spiking to several GB | ✅ Yes |
| Turbopack cache/memory-mapping errors | ✅ Yes |
| Epic Games Launcher crashing (memory pressure) | ✅ Yes |

**Notably absent in production:**

| Scenario | Performance |
|---|---|
| Production deployment (Vercel) | ✅ Normal |
| Local production build (`next build`) | ✅ Normal |
| AAA games (Hogwarts Legacy) | ✅ Normal |
| GPU & CPU temperatures | ✅ Within spec |

The contrast between production health and development failure immediately ruled out hardware as the cause.

---

### Root Cause Analysis

#### Primary Root Cause — Turbopack Development Server

The definitive evidence was a single controlled variable change:

**Before (Turbopack — default):**
```json
"dev": "next dev"
```
→ System became extremely laggy and nearly unusable.

**After (Webpack):**
```json
"dev": "next dev --webpack"
```
→ Lag disappeared immediately. System returned to full responsiveness.

**Conclusion:** The bottleneck was the development bundler (Turbopack), not the React application, hardware, or any business logic.

---

#### Contributing Factor 1 — Project Located Inside OneDrive

```
C:\Users\prabh\OneDrive\Desktop\MSBT
```

Turbopack performs aggressive file-watching and continuously writes thousands of incremental cache files into `.next/`. OneDrive simultaneously indexes, synchronizes, and holds file handles on those same files. This creates a compounding I/O feedback loop where:

- Turbopack writes → OneDrive re-indexes → Turbopack re-reads → repeat.

**Recommendation:** Move the active project to a non-synced location:
```
C:\Dev\MSBT
```
or
```
D:\Projects\MSBT
```

#### Contributing Factor 2 — Multiple Lockfiles Detected

Next.js reported:
```
Multiple lockfiles detected
```

This forced Turbopack to spend additional cycles determining the workspace root on every startup. While not the primary cause, it added unnecessary overhead.

**Recommendation:** Maintain a single `package-lock.json` at the root level. Remove orphaned lockfiles.

#### Contributing Factor 3 — Oversized `.next` Development Cache

The `.next` development cache had grown large over time, increasing:
- Cold-start time
- Cache invalidation and lookup time
- Hot-reload rebuild time

**Recommendation:** Periodically delete `client/.next` when development performance degrades. The cache rebuilds automatically on the next `npm run dev`.

#### Contributing Factor 4 — Animation-Heavy Frontend

The frontend includes:
- Framer Motion (page transitions, metric cards, scroll animations)
- Custom canvas-based pixel wipe transitions
- Custom cursor with magnetic hover effects
- Lenis smooth scroll

These are correct architectural choices for the design goals. However, they increase the volume of modules Turbopack must track and recompile on every hot reload. Webpack handles this category of project more efficiently in the current Next.js 16 release.

---

### What Was Ruled Out

| Candidate | Verdict | Evidence |
|---|---|---|
| Hardware (CPU/RAM/GPU) | ❌ Not the cause | AAA games ran normally |
| Chrome browser | ❌ Not the cause | Chrome RAM was within normal range |
| Express backend | ❌ Not the cause | Backend alone used minimal resources |
| SQLite database | ❌ Not the cause | Database behaved normally in isolation |
| React application code | ❌ Not the cause | Production builds executed correctly |
| Network/API latency | ❌ Not the cause | Local-only reproduction |

---

### Solution Applied

**File changed:** `client/package.json`

```diff
- "dev": "next dev",
+ "dev": "next dev --webpack",
```

**Observed results after the change:**

| Metric | Before | After |
|---|---|---|
| System lag | Severe | None |
| Chrome rendering | Unresponsive | Smooth |
| RAM usage | ~100% | Normal |
| Disk I/O | ~100% | Normal |
| Node.js memory | Spikes to ~6 GB | Stable ~400 MB |
| Development usability | Nearly unusable | Fully responsive |

---

### Additional Fixes Applied on 01 July 2026

#### Fix 1 — Auth Session Persistence (`client/src/contexts/AuthContext.jsx`)

**Problem:** The `catch` block in the startup token validation called `clearSession()` unconditionally on any error, including transient HTTP 500 server errors. This silently wiped the user's "Keep Me Signed In" `localStorage` token, causing forced re-login on every page refresh even when the token was perfectly valid.

**Root Cause:** A local database reset triggered a server 500 error during startup, which the client incorrectly treated as an authentication failure.

**Fix Applied:**
```diff
- .catch(() => {
-   clearSession();
-   setUser(null);
- })
+ .catch((err) => {
+   // Only clear session on true auth failures (401/403)
+   // Preserve session on server errors (500) or network failures
+   if (err.status === 401 || err.status === 403) {
+     clearSession();
+     setUser(null);
+   } else {
+     if (!cached) setUser(null);
+   }
+ })
```

#### Fix 2 — Dashboard Number Scramble Animation (`client/src/app/page.js`)

**Enhancement:** Added a text-decryption scramble effect that fires exclusively on the seven metric number values when the season filter changes. The animation cycles through random numeric characters left-to-right over 18 frames (~630 ms), resolving to the real value. Cards, borders, labels, and icons are completely unaffected.

**Affected values:** Total Revenue · Collected · Outstanding · Today Revenue · Today Collected · Customers · Total Entries

---

### Recommended Preventive Actions

| Priority | Action |
|---|---|
| 🔴 High | Move project to `C:\Dev\MSBT` outside OneDrive |
| 🔴 High | Remove `client-gsap-backup/` and other backup folders from the workspace |
| 🟡 Medium | Periodically delete `client/.next` when development performance degrades |
| 🟡 Medium | Keep a single `package-lock.json`; remove duplicate lockfiles |
| 🟢 Low | Migrate to Node.js 20 LTS when Next.js version compatibility requires it |

---

### Lessons Learned

1. **Production and development behave differently.** A project can perform perfectly in production while development mode is unusable, because dev tooling performs hot reload, file watching, source map generation, and incremental compilation — all simultaneously.

2. **Isolate one variable at a time.** Changing only the bundler flag (`--webpack`) immediately identified the root cause. Shotgun-style changes would have obscured the diagnosis.

3. **Cloud-synced folders conflict with modern build tools.** OneDrive, Dropbox, Google Drive, and similar services interfere with any bundler that performs high-frequency filesystem writes (Turbopack, Vite, webpack-dev-server). Always develop in a local, non-synced directory.

4. **Hardware is rarely the bottleneck.** Before optimizing code or upgrading hardware, always verify that the development toolchain itself is not the constraint.

5. **Measure before optimizing.** The A/B test (Turbopack vs. Webpack) took under two minutes and provided 95% confidence in the diagnosis. Controlled testing is more valuable than speculative code changes.

---

*This report is maintained as part of the MSBT ERP internal engineering record.*


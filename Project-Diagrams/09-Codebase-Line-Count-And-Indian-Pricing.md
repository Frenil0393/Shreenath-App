# 09 — Exact Project Line Counts & Indian Market Valuation

Measured source metrics across the entire **Shreenath Auto (v5.8.1)** codebase (`d:\Work\Shreenath App - PC-Mobile\V2`), paired with a practical **Indian software engineering effort & pricing estimate (INR ₹)**.

---

## 1. Verified Codebase Line Count Audit

All figures below were measured directly from disk after excluding `node_modules/`, compiled bundles (`dist/`, `release/`, `release-win7/`, `build/`, `.gradle/`, `.idea/`, Capacitor synced `assets/public/`, `capacitor-cordova-android-plugins/`), installer binaries (`Installers/`, `*.apk`), `package-lock.json`, runtime WhatsApp caches (`.wwebjs_cache/`, `data/`), binary images, and archival `Other/` files.

### A. Custom Application Core (`Shreenath Auto` Main Codebase)

| Module / Directory | File Types Included | Files | Total Lines | Non-Blank Lines |
| :--- | :--- | ---: | ---: | ---: |
| **`src/` — Frontend UI & Core Logic** | `.tsx` (77), `.css` (18), `.ts` (59) | **154** | **56,017** | **51,872** |
| &nbsp;&nbsp;↳ React UI Components & Views | `.tsx` | 77 | 26,175 | 24,622 |
| &nbsp;&nbsp;↳ Theme, Layout & Responsive CSS | `.css` | 18 | 14,392 | 13,270 |
| &nbsp;&nbsp;↳ Hooks, Services, Parsers & Utilities | `.ts` | 59 | 15,450 | 13,980 |
| **`electron/` — Windows x64 & Win7 32-bit Runtime** | `.cjs` | **13** | **5,615** | **5,138** |
| **`scripts/` — Packaging, Icons & Automated Tests** | `.cjs` (16), `.mjs` (3), `.ts` (1) | **20** | **3,705** | **3,481** |
| **`android/` — Native Shell, Plugins & 10 Home Widgets** | `.java` (21), `.gradle` (6), `.xml` (158), `.json` (3), `.ts` (1) | **189** | **9,160** | **8,306** |
| **`shared/` — Shared Helpers** | `.ts` | **1** | **5** | **5** |
| **Root Configs, Security Rules & Docs** | `.md` (1), `.json` (5), `.ts` (2), `.html` (1), `.js` (2), `.rules` (1) | **12** | **944** | **853** |
| **SUBTOTAL — CORE CUSTOM APPLICATION** | **All Custom App Modules** | **389** | **75,446** | **69,655** |

*(Note: Alongside **`Project-Diagrams/`** (`12` architecture & guide documents) and **`docs/USER_MANUAL.md`**, all core modules above are tracked directly in source.)*

### B. Embedded WhatsApp Automation Stack (`OpenWA/`)

| Module / Directory | File Types Included | Files | Total Lines | Non-Blank Lines |
| :--- | :--- | ---: | ---: | ---: |
| **`OpenWA/src/` — Core Automation Server** | `.ts`, `.json` | **517** | **78,746** | **69,953** |
| **`OpenWA/dashboard/src/` — Admin Dashboard UI** | `.tsx`, `.ts`, `.css`, `.json` | **107** | **34,675** | **32,341** |
| **`OpenWA/` — Tests, SDKs, Plugins & Docs** | `.md`, `.json`, `.py`, `.ts`, `.sh`, `.js`, `.mjs`, `.xml`, `.cjs` | **159** | **66,917** | **58,914** |
| **SUBTOTAL — EMBEDDED OPENWA STACK** | **Full Automation Engine** | **783** | **180,338** | **161,208** |

### C. Combined Project Totals

| Metric | Files | Total Lines | Non-Blank Lines |
| :--- | ---: | ---: | ---: |
| **Custom Shreenath Auto Code (`Core App`)** | **389** | **75,446** | **69,655** |
| **Combined Codebase (`Core App + Embedded OpenWA Engine`)** | **1,172** | **255,784** | **230,863** |

---

## 2. Indian Software Development Pricing Estimate (INR ₹)

> Pricing below reflects realistic **2025–2026 Indian software engineering market rates** for building this triple-platform system from scratch (`~75.4k` custom lines + OpenWA & Windows 7 runtime engineering).

### A. Effort Breakdown Across Modules

| Workstream / Deliverable | Effort (Person-Days) | Engineering Focus |
| :--- | :---: | :--- |
| Adaptive Desktop + Mobile UI, Modals, Smooth Scroll & Responsive Layouts | 18 – 22 Days | Senior React / CSS Engineer |
| Client Records (5 Categories), Partial Payments, 30-Day Trash, Branch Ledger & Templates | 18 – 22 Days | Full-Stack TypeScript Engineer |
| Firebase Auth, Branch Isolation (`Jamkandorna`/`Dhoraji`), `400`-Record Sharding & Sync | 10 – 14 Days | Cloud / State Architecture Engineer |
| Multi-Insurer PDF Folder Watcher, `pdfjs-dist` Parser, Local PDF Links & Renewal Matcher | 14 – 18 Days | Parsing & Document Systems Engineer |
| Expiry Notifications, Web-Lock Queue, Pacing (`5–10s`), Dedupe Ledger & Call Follow-Up | 10 – 12 Days | Async Queue / Automation Engineer |
| Embedded OpenWA Provisioning, Persistent QR & **Windows 7 32-bit Polyfill/Browser Host** | 16 – 22 Days | Electron / Windows Legacy Systems Engineer |
| Dual-Arch Installers (`x64` & `ia32-win7`), Daily 5 PM Backup, PDF Reports & Auto-Updater | 10 – 12 Days | Desktop Release / DevOps Engineer |
| Android Capacitor 6 Build, 10 System-Themed Home Widgets, Notifications & APK Signing | 10 – 14 Days | Android / Capacitor Engineer |
| Gujarati Guide & Live Tour, Automated Checks, User Manual, Diagrams & Presentation | 10 – 14 Days | QA & Technical Documentation |
| **Total Engineering Effort** | **~116 – 150 Days** | *~5–7 months solo, or ~3 months with a 2–3 dev team* |

### B. Indian Market Quote Tiers

| Engagement Tier in India | Blended Rate | Total Build Cost (INR ₹) | USD Approx. | Notes |
| :--- | :---: | :---: | :---: | :--- |
| **Tier 1: Senior Indian Freelancer / Independent Architect** | ₹3,000 – ₹3,500 / day | **₹3,50,000 – ₹5,25,000** | ~\$4,200 – \$6,200 | Direct independent contractor delivery |
| **Tier 2: Mid-Size Indian Software Agency / Product Studio** | ₹5,000 – ₹6,500 / day | **₹6,00,000 – ₹9,25,000** | ~\$7,100 – \$11,000 | **Fair Market Commercial Benchmark** (Dev + Mobile + QA + Docs) |
| **Tier 3: Tier-1 Metro Enterprise IT Consultancy** | ₹8,500 – ₹11,000 / day | **₹10,00,000 – ₹15,50,000+** | ~\$12,000 – \$18,500+ | Multi-person pod, PM, security audit & SLA |

- **Recommended Commercial Value in Gujarat / India:** **₹6,50,000 – ₹8,50,000** (fixed scope for Desktop x64 + Windows 7 32-bit + Android APK + 10 Home Widgets + Cloud + OpenWA + Training).
- **Recommended Annual Maintenance (AMC):** **₹60,000 – ₹1,20,000 / year** (₹5,000–₹10,000/month for WhatsApp adapter updates, new insurer PDF formats, & branch support **`+91 98245 66262`**).

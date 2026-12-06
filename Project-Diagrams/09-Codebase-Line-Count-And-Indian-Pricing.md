# 09 — Exact Project Line Counts & Indian Market Valuation

Measured source metrics across the entire **Shreenath Auto (v5.5.0)** codebase (`d:\Work\Shreenath App - PC-Mobile\V2`), paired with a realistic **Indian software engineering effort & pricing estimate (INR ₹)**.

---

## 1. Verified Codebase Line Count Audit

All figures below were measured directly from disk after excluding `node_modules/`, compiled bundles (`dist/`, `release/`, `release-win7/`, `build/`, `.gradle/`, `.idea/`, Capacitor synced `assets/public/`, `capacitor-cordova-android-plugins/`), installer binaries (`Installers/`, `*.apk`), `package-lock.json`, runtime WhatsApp caches (`.wwebjs_cache/`, `data/`), binary images, and archival `Other/` files.

### A. Custom Application Core (`Shreenath Auto` Main Codebase)

| Module / Directory | File Types Included | Files | Total Lines | Non-Blank Lines |
| :--- | :--- | ---: | ---: | ---: |
| **`src/` — Frontend UI & Core Logic** | `.tsx` (69), `.css` (16), `.ts` (50) | **135** | **43,224** | **40,608** |
| &nbsp;&nbsp;↳ React UI Components & Views | `.tsx` | 69 | 20,391 | 19,156 |
| &nbsp;&nbsp;↳ Custom Styling, Motion & Responsive CSS | `.css` | 16 | 11,877 | 11,583 |
| &nbsp;&nbsp;↳ Hooks, Services, Parsers & Utilities | `.ts` | 50 | 10,956 | 9,869 |
| **`electron/` — Windows x64 & Win7 32-bit Runtime** | `.cjs` | **13** | **5,093** | **4,644** |
| **`scripts/` — Packaging, Icons & Automated Tests** | `.cjs` (16), `.mjs` (3), `.ts` (1) | **20** | **3,685** | **3,462** |
| **`android/` — Native Shell, Plugins & 8 Home Widgets** | `.java` (21), `.gradle` (6), `.xml` (158), `.json` (3), `.ts` (1) | **189** | **9,160** | **8,306** |
| **`shared/` — Shared Helpers** | `.ts` | **1** | **5** | **5** |
| **Root Configs, Security Rules & Docs** | `.md` (1), `.json` (5), `.ts` (2), `.html` (1), `.js` (2), `.rules` (1) | **12** | **951** | **855** |
| **SUBTOTAL — CORE CUSTOM APPLICATION** | **All Custom App Modules** | **370** | **62,118** | **57,880** |

*(Note: Alongside **`Project-Diagrams/`** (`12` Markdown architecture & guide documents), all core modules above are tracked directly in source.)*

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
| **Custom Shreenath Auto Code (`Core App`)** | **370** | **62,118** | **57,880** |
| **Combined Codebase (`Core App + Embedded OpenWA Engine`)** | **1,153** | **242,456** | **219,088** |

---

## 2. Indian Software Development Pricing Estimate (INR ₹)

> Pricing below reflects realistic **2025–2026 Indian software engineering market rates** for building this triple-platform system from scratch (custom `~62.1k` lines + OpenWA & Windows 7 native runtime engineering).

### A. Effort Breakdown Across Modules

| Workstream / Deliverable | Effort (Person-Days) | Engineering Focus |
| :--- | :---: | :--- |
| Adaptive Desktop + Mobile UI, Synchronized `6px` Blur & 120Hz Drag Physics | 18 – 22 Days | Senior React / CSS / Motion Engineer |
| Client Records (5 Categories), Search, Dashboard Metrics, Gujarati Templates & Shortcuts | 14 – 18 Days | Full-Stack TypeScript Engineer |
| Firebase Auth, Branch Isolation (`Jamkandorna`/`Dhoraji`), `400`-Record Sharding & Offline Sync | 10 – 14 Days | Cloud / State Architecture Engineer |
| Multi-Insurer PDF Folder Watcher, `pdfjs-dist` Parser, Renewal Matcher & Pending Approval | 12 – 16 Days | Parsing & Regex Systems Engineer |
| Expiry Notifications, Web-Lock Queue, Pacing (`5–10s`), Dedupe Ledger & Call Follow-Up | 10 – 12 Days | Async Queue / Automation Engineer |
| Embedded OpenWA Provisioning, Persistent QR & **Windows 7 32-bit Polyfill/Browser Host** | 16 – 22 Days | Electron / Windows Legacy Systems Engineer |
| Dual-Arch Installers (`x64` & `ia32-win7`), Daily 5 PM Backup, PDF Reports & Auto-Updater | 10 – 12 Days | Desktop Release / DevOps Engineer |
| Android Capacitor 6 Build, Adaptive Icons, Local Notifications, Haptics & APK Signing | 8 – 10 Days | Android / Capacitor Engineer |
| Gujarati Guide & Live Tour, Automated Checks, Architecture Docs & Keynote PPTX | 10 – 14 Days | QA & Technical Documentation |
| **Total Engineering Effort** | **~108 – 140 Days** | *~4.5–6.5 months solo, or ~2.5 months with a 2–3 dev team* |

### B. Indian Market Quote Tiers

| Engagement Tier in India | Blended Rate | Total Build Cost (INR ₹) | USD Approx. | Notes |
| :--- | :---: | :---: | :---: | :--- |
| **Tier 1: Senior Indian Freelancer / Independent Architect** | ₹3,000 – ₹3,500 / day | **₹3,25,000 – ₹4,80,000** | ~\$3,900 – \$5,700 | Direct independent contractor delivery |
| **Tier 2: Mid-Size Indian Software Agency / Product Studio** | ₹5,000 – ₹6,500 / day | **₹5,50,000 – ₹8,50,000** | ~\$6,500 – \$10,000 | **Fair Market Commercial Benchmark** (Dev + Mobile + QA + Docs) |
| **Tier 3: Tier-1 Metro Enterprise IT Consultancy** | ₹8,500 – ₹11,000 / day | **₹9,50,000 – ₹14,50,000+** | ~\$11,200 – \$17,200+ | Multi-person pod, PM, security audit & SLA |

- **Recommended Commercial Value in Gujarat / India:** **₹6,00,000 – ₹7,50,000** (fixed scope for Desktop x64 + Windows 7 32-bit + Android APK + Cloud + OpenWA + Training).
- **Recommended Annual Maintenance (AMC):** **₹60,000 – ₹1,20,000 / year** (₹5,000–₹10,000/month for WhatsApp adapter updates, new insurer PDF formats, & branch support **`+91 98245 66262`**).

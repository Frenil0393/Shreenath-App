# 09 — Exact Project Line Counts & Indian Market Valuation

Measured source metrics across the entire **Shreenath Auto (v5.0.0)** codebase (`d:\Work\Shreenath App - PC-Mobile\V2`), paired with a realistic **Indian software engineering effort & pricing estimate (INR ₹)**.

---

## 1. Verified Codebase Line Count Audit

All figures below were measured directly from disk after excluding `node_modules/`, compiled bundles (`dist/`, `release/`, `build/`, `.gradle/`), installer binaries (`Installers/`, `*.apk`), `package-lock.json`, runtime WhatsApp caches (`.wwebjs_cache/`, `data/`), binary images, and archival `Other/` files.

### A. Custom Application Core (`Shreenath Auto` Main Codebase)

| Module / Directory | File Types Included | Files | Total Lines | Non-Blank Lines |
| :--- | :--- | ---: | ---: | ---: |
| **`src/` — Frontend UI & Core Logic** | `.tsx` (64), `.css` (16), `.ts` (50) | **130** | **36,870** | **34,693** |
| &nbsp;&nbsp;↳ React UI Components & Views | `.tsx` | 64 | 16,953 | 15,940 |
| &nbsp;&nbsp;↳ Custom Styling, Motion & Responsive CSS | `.css` | 16 | 10,721 | 10,435 |
| &nbsp;&nbsp;↳ Hooks, Services, Parsers & Utilities | `.ts` | 50 | 9,196 | 8,318 |
| **`electron/` — Windows x64 & Win7 32-bit Runtime** | `.cjs` | **11** | **3,258** | **2,933** |
| **`scripts/` — Packaging, Icons & Automated Tests** | `.cjs` (14), `.mjs` (3), `.ts` (1) | **18** | **2,222** | **2,073** |
| **`android/` — Native Capacitor Shell & Plugins** | `.java` (3), `.gradle` (8), `.xml` (14), `.json` (1), `.ts` (1) | **27** | **825** | **727** |
| **`shared/` — Shared Helpers** | `.ts` | **1** | **5** | **5** |
| **Root Configs, Security Rules & Docs** | `.md` (1), `.json` (5), `.ts` (2), `.html` (1), `.js` (2), `.rules` (1) | **12** | **866** | **770** |
| **SUBTOTAL — CORE CUSTOM APPLICATION** | **All Custom App Modules** | **199** | **44,046** | **41,201** |

*(Note: Including this **`Project-Diagrams/`** architecture & pricing documentation suite (`12` Markdown files, `1,059` lines), the custom project totals **`211` files / `45,105` lines**.)*

### B. Embedded WhatsApp Automation Stack (`OpenWA/`)

| Module / Directory | File Types Included | Files | Total Lines | Non-Blank Lines |
| :--- | :--- | ---: | ---: | ---: |
| **`OpenWA/src/` — Core Automation Server** | `.ts` (510), `.json` (3) | **513** | **78,111** | **69,394** |
| **`OpenWA/dashboard/src/` — Admin Dashboard UI** | `.tsx` (27), `.ts` (47), `.css` (21), `.json` (12) | **107** | **34,675** | **32,341** |
| **`OpenWA/` — Tests, SDKs, Plugins & Docs** | `.md`, `.json`, `.py`, `.ts`, `.sh`, `.js`, `.mjs`, `.xml`, `.cjs` | **127** | **44,188** | **36,519** |
| **SUBTOTAL — EMBEDDED OPENWA STACK** | **Full Automation Engine** | **747** | **156,974** | **138,254** |

### C. Combined Project Totals

| Metric | Files | Total Lines | Non-Blank Lines |
| :--- | ---: | ---: | ---: |
| **Custom Shreenath Auto Code (`Core App`)** | **199** | **44,046** | **41,201** |
| **Combined Codebase (`Core App + Embedded OpenWA Engine`)** | **946** | **201,020** | **179,455** |

---

## 2. Indian Software Development Pricing Estimate (INR ₹)

> Pricing below reflects realistic **2025–2026 Indian software engineering market rates** for building this triple-platform system from scratch (custom `~43.7k` lines + OpenWA & Windows 7 native runtime engineering).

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

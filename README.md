<div align="center">

<table>
  <tr>
    <td align="center" width="110">
      <img src="./App%20Icon/PC%20Icon.png" alt="Shreenath Auto Desktop Icon" width="76" /><br/>
      <sub><b>Windows Desktop</b></sub>
    </td>
    <td align="center" width="110">
      <img src="./App%20Icon/Mobile%20Icon.png" alt="Shreenath Auto Mobile Icon" width="76" /><br/>
      <sub><b>Android App</b></sub>
    </td>
  </tr>
</table>

# Shreenath Auto (v5.8.2)

**Dual-Branch Vehicle Insurance, Compliance & Automated Gujarati Reminder Platform**
*Windows 10/11 (x64) • Windows 7 (32-bit `ia32`) • Android (`com.shreenath.auto`) • Web*

[![Version](https://img.shields.io/badge/version-5.8.2-0066CC?style=flat-square)](#)
[![Desktop](https://img.shields.io/badge/Desktop-Electron%2033%20%7C%20Win7%2022-1D1D1F?style=flat-square)](#windows-7-32-bit--windows-1011-x64-architecture)
[![Android](https://img.shields.io/badge/Android-Capacitor%206-287449?style=flat-square)](#project-structure)
[![WhatsApp](https://img.shields.io/badge/Automation-Embedded%20OpenWA-25D366?style=flat-square)](#3-zero-config-embedded-openwa--automated-messaging)
[![Support](https://img.shields.io/badge/Support-%2B91%2098245%2066262-E68000?style=flat-square)](#support--contact)

[Overview](#overview) • [Visual Showcase](#visual-showcase) • [Core Features](#core-features) • [User Manual](./docs/USER_MANUAL.md) • [Official Documents (PDFs)](./Documents/README.pdf) • [Architecture & DFDs](./Project-Diagrams/README.md) • [Setup & Scripts](#development-setup) • [Builds](#building-for-production) • [Support (98245 66262)](#support--contact)

> **Documentation, Legal & Diagrams:** Read the [User Manual](./docs/USER_MANUAL.md) for daily operations, open the [Official Documentation Library](./Documents/README.pdf) — **Print Binders:** [Master Bilingual Print Binder (EN+GU)](./Documents/Shreenath-Auto-Complete-Print-Binder.pdf) • [Complete English Print PDF](./Documents/English/Shreenath-Auto-Complete-English-Print.pdf) • [Complete Gujarati Print PDF (ગુજરાતી)](./Documents/Gujarati/Shreenath-Auto-Complete-Gujarati-Print.pdf) — or browse [English Edition](./Documents/English/README.pdf) ([EULA](./Documents/English/Legal/01-EULA.pdf), [Privacy Policy](./Documents/English/Legal/02-PRIVACY_POLICY.pdf), [Terms](./Documents/English/Legal/03-TERMS_OF_SERVICE.pdf), [PRD](./Documents/English/Product/01-PRD.pdf), [SRS](./Documents/English/Product/02-SRS.pdf)) & [Gujarati Edition (ગુજરાતી)](./Documents/Gujarati/README.pdf) ([EULA](./Documents/Gujarati/Legal/01-EULA.pdf), [Privacy Policy](./Documents/Gujarati/Legal/02-PRIVACY_POLICY.pdf), [PRD](./Documents/Gujarati/Product/01-PRD.pdf), [Changelog](./Documents/Gujarati/Engineering/04-CHANGELOG.pdf)), check [Project-Diagrams/](./Project-Diagrams/README.md) for architecture diagrams and release guides, or open [Shreenath-Auto-v4.5.0-Launch.pptx](./Shreenath-Auto-v4.5.0-Launch.pptx).

</div>

---

## Overview

**Shreenath Auto** (`com.shreenath.auto` / `com.shreenath.auto.desktop`) is a multi-platform office productivity and automated customer reminder application built for **Shreenath Auto Advisor** across its **Jamkandorna** and **Dhoraji** branches.

It manages five compliance categories (**Insurance**, **PUC**, **Fitness**, **Registration**, and **Pending Fees**), extracts client details locally from policy PDFs, synchronizes branch records across PC and Android via Firebase Firestore, tracks mutual branch ledger settlements, runs daily automated backups at **5:00 PM**, and dispatches personalized Gujarati WhatsApp and SMS renewal alerts through a **zero-config embedded OpenWA engine** — with native support for **Windows 10/11 (x64)**, **Windows 7 (32-bit)**, and **Android**.

### Highlights in v5.8.2
- **Reliable Local Policy PDF Linking & `Match PDFs`**:
  - Canonical vehicle number normalization (`GJ1AB1234` ↔ `GJ01AB1234`), policy-number matching from insurance records/notes, recursive subfolder discovery (`MAX_SCAN_DEPTH = 4` across all branch intake folders), and automatic lookup fallback so PDFs present in linked folders no longer prompt *Locate PDF* unnecessarily.
- **Automatic Pending Policy Discovery & Sequential Sync**:
  - Entering a policy number on a pending policy or opening **Pending policies** automatically links matching local PDFs (`ensurePendingRecordPdfLinked`) and runs incremental folder catch-up (`requestIntakeCatchup`) so newly dropped PDFs appear automatically without clicking **Scan Now**.
  - Added sequential upload chaining (`uploadChainRef`) in `usePendingInsuranceSync` to prevent stale snapshots during back-to-back approvals/removals.

### Highlights in v5.8.1
- **Partial Payment (`જમા / બાકી`) History & WhatsApp Receipts**:
  - Track partial collections (`50%` / `100%` quick fill, `Payment date`, `Cash / UPI / Bank` modes) on any **Pending Due** record on Desktop and Mobile, with automatic balance calculation, itemized payment logs in Edit view and PDF exports, per-entry `Undo`, WhatsApp payment receipt (`રસીદ`) dispatch, and uniform round action pills on Mobile Pending rows.
- **Recently Deleted (`Trash`) — 30-Day Recovery**:
  - Deleted client records, deleted working years, and settled `₹0` pending dues stay recoverable for **30 days** (`trash.ts`) with a 6.5-second instant Undo banner, search and reason filtering, single or bulk restore, cloud sync (`__trash__` shards), and V2 JSON backup support.
- **10 System-Themed Android Home Screen Widgets (`WidgetUpdater.java`)**:
  - Added **Branch Ledger Hisab (`4×2`)** showing live mutual `JK ↔ DH` net balance and scrollable entries, plus **Trash & Recovery (`2×2`)** for 30-day undo and partial-payment counts — alongside partial-payment status summaries (`Paid ₹...`) inside **Pending Collections (`4×4`)**.
- **Updated Gujarati Live Tour, Manual, Diagrams & Hardened Firestore Rules**:
  - Updated in-app Gujarati Guide steps, added [USER_MANUAL.md](./docs/USER_MANUAL.md), refreshed `Project-Diagrams/` architecture docs, and tightened [`firestore.rules`](./firestore.rules) with non-anonymous auth checks, shard ID/size limits, and root-delete protection.

### Highlights in v5.8.0
- **Database Sync & Windows 7 / 11 / Mobile Performance**:
  - Atomic `WriteBatch` Firestore commits, warm server chunk hash caching (`knownServerChunkHashes`), `experimentalAutoDetectLongPolling: true`, preserved empty working years in `yearsSummary`, lazy code-split routes, virtualized long record lists (`useVirtualWindow`), $O(1)$ `localPdfLinks` lookups, dynamic background-only window throttling, and deferred hidden OpenWA startup.
- **Redesigned Gujarati Print PDFs & Fixed Win7 Updater**:
  - Clean A4 print-ready category PDF reports with Gujarati branding (`શ્રીનાથ ઓટો એડવાઇઝર્સ`), Policy Number column in Insurance exports, paid breakdown in Pending Due exports, and fixed `main-win7.cjs` in-app updater checks.
- **Shared Inter-Branch Mutual Ledger (`Branch Ledger` — Desktop & Mobile)**:
  - Mutual **Jamkandorna ↔ Dhoraji** accounting with live net balance (`+` / `-` / `₹0`), independent **Entry Date** and **Settled Date**, `Current` / `All History` filters, PDF statements, and real-time sync.
- **Desktop Local Policy PDF Linking & Custom Workflow Settings**:
  - Attach, auto-match (`Match PDFs`), and view policy PDFs locally (`pdfjs-dist` + Explorer integration) with zero cloud file bloat; configure text size, startup screen/category, sidebar default, reminder lead window (`3d–30d`), expandable draft-verified message templates, custom daily backup schedules, and 10 system-themed Android Home Screen widgets.

---

## Visual Showcase

### 1. Overview Dashboard (Desktop & Mobile)
Track total client records, upcoming renewals, overdue documents, today's sent count, Branch Ledger balance, follow-up call queue, and 1-click pending dispatch across both platforms.

<table>
  <tr>
    <td width="68%" align="center">
      <img src="./docs/screenshots/desktop_dashboard.png" alt="Desktop Dashboard Overview" /><br/>
      <sub><b>Desktop Dashboard</b> — Real-time metrics, auto-reminder toggle, queue progress & branch indicator</sub>
    </td>
    <td width="32%" align="center">
      <img src="./docs/screenshots/mobile_overview.png" alt="Mobile Overview" width="260" /><br/>
      <sub><b>Android Overview</b> — Gujarati category summary cards & due counts</sub>
    </td>
  </tr>
</table>

---

### 2. Partial Payments (`જમા / બાકી`) & 30-Day Trash Recovery
Record installment or full collections with `50% / 100%` quick fill, `Cash / UPI / Bank` payment modes, and optional WhatsApp receipts (`રસીદ`). Deleted records, deleted years, and cleared ₹0 dues stay recoverable for 30 days in **Recently Deleted**.

<table>
  <tr>
    <td width="37%" align="center">
      <img src="./docs/screenshots/desktop_payment_modal.png" alt="Desktop Partial Payment Modal" /><br/>
      <sub><b>Desktop Receive Payment</b> — 50%/100% quick fill, mode &amp; WhatsApp receipt</sub>
    </td>
    <td width="37%" align="center">
      <img src="./docs/screenshots/desktop_trash_modal.png" alt="Desktop Recently Deleted Trash" /><br/>
      <sub><b>Desktop Recently Deleted</b> — Search, filters &amp; 30-day restore</sub>
    </td>
    <td width="26%" align="center">
      <img src="./docs/screenshots/mobile_popup_blur.png" alt="Mobile Receive Payment Sheet" width="205" /><br/>
      <sub><b>Mobile Payment Form</b> — Compact sheet with live balance</sub>
    </td>
  </tr>
</table>

---

### 3. Client Records, Pending Dues & Navigation
Instant search across registration numbers, client names, phone numbers, or linked PDF filenames, with color-coded status tags, uniform Mobile action buttons (`₹`, `SMS`, `WhatsApp`), and quick navigation drawer.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/desktop_records.png" alt="Desktop Client Records" /><br/>
      <sub><b>Desktop Pending Due &amp; Trash</b> — Partial-payment subtitles, `₹` action &amp; `Trash (N)` toolbar</sub>
    </td>
    <td width="25%" align="center">
      <img src="./docs/screenshots/mobile_records.png" alt="Mobile Pending Due Actions" width="210" /><br/>
      <sub><b>Mobile Pending List</b> — Uniform round `₹`, SMS &amp; WhatsApp buttons</sub>
    </td>
    <td width="25%" align="center">
      <img src="./docs/screenshots/mobile_sidebar_blur.png" alt="Mobile Right Drawer" width="210" /><br/>
      <sub><b>Mobile Drawer</b> — Switch views, Branch Ledger &amp; Settings</sub>
    </td>
  </tr>
</table>

---

### 4. Inter-Branch Mutual Ledger (`Jamkandorna ↔ Dhoraji`)
Track money transfers between branches with unambiguous net balance (`+` Jamkandorna takes, `-` Dhoraji takes, `₹0` Settled), separate **Entry Date** & **Settled Date**, `Current / All History` views, and A4 PDF statements.

<table>
  <tr>
    <td width="68%" align="center">
      <img src="./docs/screenshots/desktop_ledger.png" alt="Desktop Branch Ledger" /><br/>
      <sub><b>Desktop Branch Ledger</b> — Live Net Hisab, 4-field entry &amp; settle controls</sub>
    </td>
    <td width="32%" align="center">
      <img src="./docs/screenshots/mobile_ledger.png" alt="Mobile Branch Ledger" width="260" /><br/>
      <sub><b>Mobile Branch Ledger</b> — Mutual net Hisab &amp; row settlement actions</sub>
    </td>
  </tr>
</table>

---

### 5. Smart Policy PDF Intake & Cross-Device Approval
Drop new insurance policy PDFs into your linked year folder on Desktop — `pdfjs-dist` extracts vehicle number, vehicle make/model, owner name, insurer, policy number, and expiry date locally and syncs pending cards to both PC and Android.

<table>
  <tr>
    <td width="68%" align="center">
      <img src="./docs/screenshots/desktop_pending.png" alt="Desktop Pending Policy Intake" /><br/>
      <sub><b>Desktop Pending Intake</b> — Auto-parsed vehicle model, insurer &amp; date; enter mobile &amp; approve</sub>
    </td>
    <td width="32%" align="center">
      <img src="./docs/screenshots/mobile_pending.png" alt="Mobile Pending Policy Intake" width="260" /><br/>
      <sub><b>Mobile Pending Approval</b> — Review &amp; batch-approve policies on the go</sub>
    </td>
  </tr>
</table>

---

### 6. Due Notifications & Sent History Tracker
Grouped urgency buckets (**Expired**, **Today**, **Tomorrow**, **2 Days**, **This Week**) automatically clear handled items into the **Sent** audit log upon successful WhatsApp delivery or mobile app handoff.

<table>
  <tr>
    <td width="68%" align="center">
      <img src="./docs/screenshots/desktop_notifications.png" alt="Desktop Notifications Center" /><br/>
      <sub><b>Desktop Notifications</b> — Split Due queue &amp; Sent audit log with channel/result filters</sub>
    </td>
    <td width="32%" align="center">
      <img src="./docs/screenshots/mobile_notifications.png" alt="Mobile Notifications" width="260" /><br/>
      <sub><b>Mobile Notifications</b> — Gujarati urgency pills (`આજે`, `આવતીકાલે`, `મુદત પૂરી`)</sub>
    </td>
  </tr>
</table>

---

### 7. Instant Gujarati Messaging, Dual-Branch Settings & Mobile Trash
Preview live templated Gujarati messages with automatic branch signatures before dispatching, switch isolated branches (**Jamkandorna** / **Dhoraji**), configure working years/PDF folders, manage backups, and restore items from 30-day Trash.

<table>
  <tr>
    <td width="32%" align="center">
      <img src="./docs/screenshots/desktop_instant.png" alt="Desktop Instant Message Preview" /><br/>
      <sub><b>Instant Message Builder</b> — Category templates &amp; live preview</sub>
    </td>
    <td width="32%" align="center">
      <img src="./docs/screenshots/desktop_settings.png" alt="Desktop Settings" /><br/>
      <sub><b>Desktop Settings</b> — Theme, text size, startup page &amp; sync</sub>
    </td>
    <td width="18%" align="center">
      <img src="./docs/screenshots/mobile_settings.png" alt="Mobile Settings" width="160" /><br/>
      <sub><b>Mobile Settings</b> — Sync, branch &amp; backups</sub>
    </td>
    <td width="18%" align="center">
      <img src="./docs/screenshots/mobile_trash_modal.png" alt="Mobile Recently Deleted" width="160" /><br/>
      <sub><b>Mobile Trash</b> — 30-day undo recovery</sub>
    </td>
  </tr>
</table>

---

## Core Features

### 1. Five Tracking Categories, Partial Payments & 30-Day Trash
Records are organized per working year (`YearData`) with category-specific fields (`src/types.ts`):
- **Insurance** (`insurance`): vehicle number, client name, 10-digit phone, vehicle model details, insurance company, expiry date, policy notes, and optional local PDF link on Desktop.
- **PUC** (`puc`): Pollution Under Control expiry monitoring.
- **Fitness** (`fitness`): commercial vehicle fitness validity.
- **Registration** (`registration`): RC certificate tracking.
- **Pending Fees** (`pending`): outstanding customer balance (`amount`), original billed total (`originalAmount`), itemized `payments[]` history (`Cash` / `UPI` / `Bank`), partial-payment undo, WhatsApp payment receipts, and ₹0 settlement archival into 30-day Trash (`src/utils/pendingPayments.ts`, `src/utils/trash.ts`).

### 2. Smart Policy PDF Auto-Scanner & Local Linking
- **Desktop Local PDF Linking**: [`src/services/localPdfLinks.ts`](./src/services/localPdfLinks.ts) & [`DesktopPdfPreviewModal.tsx`](./src/components/desktop/DesktopPdfPreviewModal.tsx) map local PDF file paths on Windows PCs directly to `ClientRecord` rows (auto-linked on pending/auto-renewal approval, manual Attach/Change/Unlink in `RecordEditor`, 1-click `Match PDFs` folder matcher, and direct Search → View PDF / Open in Explorer) without uploading PDFs to the cloud.
- [`src/services/pdfFolderWatcher.ts`](./src/services/pdfFolderWatcher.ts) watches the folder linked to the active branch & year.
- [`src/utils/pdfInsuranceParser.ts`](./src/utils/pdfInsuranceParser.ts) parses insurer schedules (including Bajaj Allianz, Go Digit, ICICI Lombard, Tata AIG, Zuno/Edelweiss, Royal Sundaram, Shriram General, IFFCO Tokio) locally using `pdfjs-dist`.
- Extracted drafts sync via [`src/services/pendingInsuranceRemote.ts`](./src/services/pendingInsuranceRemote.ts) to **Pending policies** (`DesktopPendingView` / `MobilePendingView`), with duplicate/renewal matching ([`src/utils/renewalMatcher.ts`](./src/utils/renewalMatcher.ts)).

### 3. Zero-Config Embedded OpenWA & Automated Messaging
- **Automatic Local Provisioning & Session Persistence**: On launch, Electron extracts `OpenWA.zip`, allocates local credentials via [`electron/device-api-manager.cjs`](./electron/device-api-manager.cjs), detects installed **Google Chrome / Microsoft Edge / Brave** ([`electron/openwa-lifecycle.cjs`](./electron/openwa-lifecycle.cjs)), caches the pinned WhatsApp Web build in `%APPDATA%/Shreenath Auto/OpenWA_Data/wa-version-cache`, and starts OpenWA on `http://localhost:2785` (`GET /api/health`).
- **Safe Queued Dispatch**:
  - [`src/services/reminderQueue.ts`](./src/services/reminderQueue.ts) coordinates manual **Send all pending** and automatic scheduler runs (`useAutoReminders.ts`) through Web Locks (`shreenath-reminder-dispatch`) and a persistent deduplication ledger (`reminderDispatchLedger.v1`) with `5–10s` pacing.
  - Before sending, [`src/services/whatsappAutomate.ts`](./src/services/whatsappAutomate.ts) checks `/sessions/:id/contacts/check/:phone`. Numbers not registered on WhatsApp (`exists === false`) are placed in the **Follow-up Calls** list instead of retrying blindly.
- **Mobile 1-Tap Channels**: On Android/Mobile, WhatsApp (`wa.me`) and SMS (`sms:`) buttons open native apps pre-filled with the formatted Gujarati message and record `Opened in app` in history.

### 4. Dual Branches, Cloud Sync, Branch Ledger & Daily Backups
- **Strict Branch Isolation**: **Jamkandorna (`જામકંડોરણા`)** and **Dhoraji (`ધોરાજી`)** maintain separate Firestore namespaces (`sharedYearData`, `sharedSentReminders`, `sharedPendingInsurance`), working years, PDF watch folders, and branch signatures:
  - Jamkandorna signature: `શ્રીનાથ ઑટો એડવાઇઝર / Mo. 9825866262 / Mo. 9925466261`
  - Dhoraji signature: `શ્રીનાથ ઑટો એડવાઇઝર / Mo. 9099561439`
- **Shared Branch Ledger (`sharedBranchLedger`)**: Real-time inter-branch settlement history ([`branchLedgerRemote.ts`](./src/services/branchLedgerRemote.ts), [`useBranchLedgerSync.ts`](./src/hooks/useBranchLedgerSync.ts)) with separate entry and settlement dates.
- **Firestore Sharding & Security Rules**: Records and 30-day Trash entries are automatically sharded into `<= 400`-item chunks ([`src/services/firestoreShards.ts`](./src/services/firestoreShards.ts)) protected by namespace, auth, and schema validation in [`firestore.rules`](./firestore.rules).
- **Configurable Daily Auto-Backup**: [`src/services/desktopAutoBackup.ts`](./src/services/desktopAutoBackup.ts) writes `shreenath-auto-backup-YYYY-MM-DD.json` into your chosen backup folder (default `Documents/Shreenath Auto`) at your scheduled time (default `5:00 PM`) and automatically retains configured snapshots (`3 / 7 / 14 / 30` days), alongside manual multi-branch + Trash JSON export/restore and A4 Gujarati PDF reports ([`src/utils/exportRecords.ts`](./src/utils/exportRecords.ts)).

### 5. In-App GitHub Auto-Updater & Android Home Screen Widgets
- **GitHub Auto-Updater**: [`src/services/appUpdateService.ts`](./src/services/appUpdateService.ts) checks `Frenil0393/Shreenath-App` GitHub Releases, selects the right installer (`-ia32-win7.exe` on Windows 7 32-bit, `-x64.exe` on Windows 64-bit, or `.apk` on Android), displays release notes in [`src/components/UpdateModal.tsx`](./src/components/UpdateModal.tsx), downloads natively, stops background OpenWA cleanly before setup launch, and enforces a 7-day optional grace period.
- **Android Home Screen Widgets**: 10 native widgets powered by [`WidgetUpdater.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetUpdater.java), [`WidgetRingRenderer.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetRingRenderer.java), [`WidgetRemoteListService.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetRemoteListService.java), [`WidgetBranchLedgerProvider.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetBranchLedgerProvider.java), [`WidgetTrashRecoveryProvider.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetTrashRecoveryProvider.java), and [`useWidgetSync.ts`](./src/hooks/useWidgetSync.ts) supporting system Light and Dark themes, scrollable expiry & Branch Ledger queues, partial-payment breakdowns, 30-day Trash counters, quick add actions, and **`✓ Mark Settled`** persistence.

---

## System Architecture

```mermaid
flowchart LR
  subgraph ClientApps["Client Applications (React 18 + TypeScript)"]
    DeskModern["Desktop Win10/11 (x64)\nElectron 33 (main.cjs)"]
    DeskWin7["Desktop Win7 (32-bit ia32)\nElectron 22 (main-win7.cjs)"]
    MobileAPK["Android Mobile App\nCapacitor 6 (com.shreenath.auto)"]
  end

  subgraph LocalEngine["Local Desktop Automation & Storage"]
    OpenWA["Embedded OpenWA (:2785)\n+ Win7 Runner Shims & Browser Host"]
    Watcher["Policy PDF Watcher & Local Links\n(pdfjs-dist Parser)"]
    Backup["5:00 PM Rolling Backup\n(Documents/Shreenath Auto)"]
  end

  subgraph Cloud["Firebase (Branch-Isolated)"]
    Auth["Firebase Auth"]
    FS["Firestore Shards\njamkandorna | dhoraji | primary"]
  end

  DeskModern <--> OpenWA
  DeskWin7 <--> OpenWA
  DeskModern --> Watcher
  DeskWin7 --> Watcher
  DeskModern --> Backup
  DeskWin7 --> Backup

  DeskModern <--> FS
  DeskWin7 <--> FS
  MobileAPK <--> FS
  Auth --> FS
```

### Windows 7 (32-bit) vs Windows 10/11 (x64) Architecture
- **Modern Windows (`x64`)**: Runs [`electron/main.cjs`](./electron/main.cjs) on Electron `^33.4.11`.
- **Windows 7 (`ia32` / 32-bit)**: Runs [`electron/main-win7.cjs`](./electron/main-win7.cjs) on Electron `22.3.27` (`electron-win7`, configured via [`electron-builder-win7.json`](./electron-builder-win7.json)). Because modern WhatsApp Web dependencies require Node 18/20 Web APIs unavailable on Node 16, [`electron/win7-openwa-runner.cjs`](./electron/win7-openwa-runner.cjs) polyfills `stream/web`, `Blob`, `File`, `DOMException`, `MessageChannel`, `structuredClone`, `crypto.webcrypto`, `AbortSignal.timeout`, `diagnostics_channel.tracingChannel`, and `undici` globals, while [`electron/win7-browser-host.cjs`](./electron/win7-browser-host.cjs) + [`electron/openwa-lifecycle.cjs`](./electron/openwa-lifecycle.cjs) manage headless Chromium/Edge/Chrome QR pairing and session persistence.

---

## Project Structure

```text
V2/
├── App Icon/                           # Brand icons: PC Icon.png & Mobile Icon.png
├── docs/
│   ├── USER_MANUAL.md                  # Full step-by-step operational manual (PC & Android)
│   └── screenshots/                    # Desktop & Mobile screenshots
├── Documents/                          # Standalone English & Gujarati PDFs + Complete Print Binders
├── electron/
│   ├── main.cjs                        # Windows 10/11 x64 Electron main process
│   ├── main-win7.cjs                   # Windows 7 32-bit Electron main process
│   ├── preload.cjs                     # ContextBridge IPC (window controls, backup, PDF, updates)
│   ├── openwa-lifecycle.cjs            # OpenWA extraction, browser resolution, graceful shutdown & updater
│   ├── openwa-runner.cjs               # Electron 33 OpenWA runner & compatibility shims
│   ├── background-service.cjs          # System tray, theme-aware icons & Windows startup
│   ├── pdf-intake-service.cjs          # Native folder watcher & local PDF reader bridge
│   ├── win7-openwa-runner.cjs          # Node 16 -> 18+ Web API shims for Windows 7
│   ├── win7-browser-host.cjs           # Windows 7 headless Chromium host manager
│   ├── device-api-manager.cjs          # Local OpenWA API key provisioning
│   └── secure-config.cjs               # Persistent Electron settings storage
├── OpenWA/                             # Embedded OpenWA WhatsApp server & dashboard
├── android/                            # Capacitor 6 Android project & 10 home widgets
├── build/                              # Generated .ico / PNG icons & NSIS installer hooks
├── scripts/                            # Packaging, icon generation & offline test suites
├── src/
│   ├── components/                     # Views, PendingPaymentModal, RecentlyDeletedModal, TutorialModal, LiveTourOverlay
│   ├── components/mobile/              # Mobile drawer, dialogs, record list, peek, guide & pending views
│   ├── data/                           # desktopTour.ts, mobileTour.ts, shortcuts.ts
│   ├── hooks/                          # useSyncedOverlay, useDesktopSmoothScroll, useAutoReminders, useYearDataSync
│   ├── services/                       # openwaConnection, reminderQueue, firestoreShards, localPdfLinks, appUpdateService
│   ├── styles/                         # Shared tokens, controls, scrolling, modal & responsive stylesheets
│   └── utils/                          # pendingPayments.ts, trash.ts, pdfInsuranceParser.ts, exportRecords.ts
├── capacitor.config.ts                 # Capacitor 6 configuration
├── electron-builder-win7.json          # Windows 7 32-bit NSIS installer config
├── firestore.rules                     # Firebase Firestore branch & shard security rules
├── Project-Diagrams/                   # Architecture, DFD L0-L2, DB Metrics, Pricing & Release Guide
└── package.json                        # App manifest (v5.8.2) & npm scripts
```

---

## Development Setup

### Prerequisites
- **Node.js 18+ LTS** (Node 20 LTS recommended) & **npm**
- **Google Chrome** or **Microsoft Edge** installed (auto-detected by OpenWA)
- **Android Studio + JDK 17** (only needed for Android APK builds)

### 1. Install Dependencies
```bash
npm install
npm --prefix OpenWA install
npm --prefix OpenWA/dashboard install
```

### 2. Environment Setup
Copy [`.env.example`](./.env.example) to `.env` and fill in your Firebase project keys (`VITE_FIREBASE_*`). Never commit `.env` or `.env.local`.

### 3. Run in Development Mode
Starts Vite (`http://localhost:5173`) alongside the local OpenWA server (`:2785` / dashboard `:2886`):
```bash
npm run dev
```

Preview inside the Electron desktop shell:
```bash
npm run preview:desktop
npm run preview:ui
```

---

## Verification & Regression Tests

```bash
# TypeScript strict check
npx tsc --noEmit

# Production Vite build + icon sync
npm run build:web

# Offline verification suites
node scripts/check-pdf-parser.cjs
node scripts/check-openwa-sending.cjs
node scripts/check-auto-reminders.cjs
node scripts/check-notification-fixtures.cjs
node scripts/check-release-ui-and-icons.cjs
```

---

## Building for Production

| Target Platform | Command | Output Artifact |
| --- | --- | --- |
| **Windows 10/11 (64-bit `x64`)** | `npm run build:desktop` | `release/Shreenath Auto Setup 5.8.2-x64.exe` |
| **Windows 7 (32-bit `ia32`)** | `npm run build:desktop-win7` | `release/Shreenath Auto Setup 5.8.2-ia32-win7.exe` |
| **Android Mobile (`.apk`)** | `npm run build:web && npx cap sync android` + `.\gradlew.bat assembleRelease` | `Installers/Shreenath-Auto-v5.8.2.apk` |

---

## Desktop Keyboard Shortcuts

Press **`F1`** anytime inside the Desktop app for the in-app Gujarati cheat sheet:

| Shortcut | Function |
| --- | --- |
| `Ctrl + N` | Open **New record** form |
| `Ctrl + S` / `Ctrl + Enter` | Save active form |
| `Ctrl + F` / `Ctrl + K` | Focus Client Records search |
| `Alt + 1–6` | Switch view (**Dashboard**, **Client records**, **Messages**, **Pending policies**, **Branch ledger**, **OpenWA**) |
| `Alt + Shift + 1–5` | Switch category (**Insurance**, **PUC**, **Fitness**, **Registration**, **Pending**) |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Next / Previous category |
| `Ctrl + B` | Toggle Desktop sidebar collapse |
| `Ctrl + ,` | Open / toggle **Settings** |
| `F1` | Open Gujarati Help Guide |
| `Esc` | Close active dialog or panel (prompts if unsaved edits exist) |
| `←` / `→` | Step backward / forward in Live Tour |

---

## Troubleshooting

- **OpenWA QR Code or session restore after startup**:
  - Verify **Google Chrome** or **Microsoft Edge** is installed (`electron/openwa-lifecycle.cjs` searches standard browser paths automatically).
  - Exit cleanly or shut down Windows normally so Chromium flushes `LocalAuth` storage; OpenWA retries automatically on boot if Wi-Fi is still connecting.
- **Windows 7 (32-bit) systems**:
  - Install **`Shreenath Auto Setup 5.8.2-ia32-win7.exe`** (not `x64`), along with Chrome/Edge and Microsoft VC++ Redistributable (x86).
- **Automatic reminders paused**:
  - Verify **Dashboard -> Auto Reminder** is enabled and **OpenWA** status shows **Connected**. Clients without WhatsApp appear in **Follow-up Calls**.

---

## Support & Contact

- **Primary Technical Support:** **+91 98245 66262** (`9824566262`) — *Shreenath Auto Advisor Support*
- **Jamkandorna Branch (`જામકંડોરણા`):** `9825866262` · `9925466261`
- **Dhoraji Branch (`ધોરાજી`):** `9099561439`
- **Repository:** [`Frenil0393/Shreenath-App`](https://github.com/Frenil0393/Shreenath-App)

---

<div align="center">
  <sub>Built by <b>Shreenath Developers</b> · v5.8.2 · Jamkandorna &amp; Dhoraji</sub>
</div>

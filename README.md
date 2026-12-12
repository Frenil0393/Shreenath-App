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

# Shreenath Auto (v5.8.0)

**Dual-Branch Vehicle Insurance, Compliance & Automated Gujarati Reminder Platform**
*Windows 10/11 (x64) • Windows 7 (32-bit `ia32`) • Android (`com.shreenath.auto`) • Web*

[![Version](https://img.shields.io/badge/version-5.8.0-007AFF?style=flat-square)](#)
[![Desktop](https://img.shields.io/badge/Desktop-Electron%2033%20%7C%20Win7%2022-1D1D1F?style=flat-square)](#windows-7-32-bit--windows-1011-x64-architecture)
[![Android](https://img.shields.io/badge/Android-Capacitor%206-34C759?style=flat-square)](#project-structure)
[![WhatsApp](https://img.shields.io/badge/Automation-Embedded%20OpenWA-25D366?style=flat-square)](#3-zero-config-embedded-openwa--automated-messaging)
[![Support](https://img.shields.io/badge/Support-%2B91%2098245%2066262-FF9500?style=flat-square)](#support--contact)

[Overview](#overview) • [Visual Showcase](#visual-showcase) • [120Hz Motion & Blur](#custom-6px-frosted-blur--gesture-physics) • [Core Features](#core-features) • [Architecture & DFDs](./Project-Diagrams/README.md) • [Setup & Scripts](#development-setup) • [Builds](#building-for-production) • [Support (98245 66262)](#support--contact)

> 📊 **Launch Presentation & Diagrams:** Open [Shreenath-Auto-v4.5.0-Launch.pptx](./Shreenath-Auto-v4.5.0-Launch.pptx) for the big-screen Gujarati-English keynote deck, or browse [Project-Diagrams/](./Project-Diagrams/README.md) for complete DFDs, architecture maps, codebase line metrics, Indian pricing, and the [GitHub Release Guide](./Project-Diagrams/11-GitHub-Release-And-Update-Guide.md).

</div>

---

## Overview

**Shreenath Auto** (`com.shreenath.auto` / `com.shreenath.auto.desktop`) is a multi-platform office productivity and automated customer reminder system built for **Shreenath Auto Advisor** across its **Jamkandorna** and **Dhoraji** branches.

It tracks five compliance categories (**Insurance**, **PUC**, **Fitness**, **Registration**, and **Pending Fees**), extracts details directly from policy PDFs, synchronizes branch data in real time across PC and Android via Firebase Firestore, backs up daily at **5:00 PM**, and dispatches personalized Gujarati WhatsApp and SMS renewal alerts through a **zero-config embedded OpenWA engine** — including full native support on legacy **Windows 7 32-bit** branch machines.

### Highlights in v5.8.0
- **Next-Level Database Sync & Windows 7 / 11 / Mobile Performance Optimization**:
  - **Faster Firestore Sync & Branch Switching**: Atomic `WriteBatch` branch/ledger commits, warm server chunk hash caching (`knownServerChunkHashes`) skipping redundant reads, `experimentalAutoDetectLongPolling: true`, preserved empty working years in `yearsSummary`, and instant `localStorage` dirty-hash sync recovery.
  - **Windows 7 (`ia32`) & Windows 11 (`x64`) Responsiveness**: Dynamic background-only throttling (`setBackgroundThrottling` + CDP throttling in `win7-browser-host.cjs` only when hidden), deferred hidden OpenWA startup, async log streams, and coalesced OpenWA status polling.
  - **Smooth 120Hz UI & Bundle Optimization**: Route-level lazy code splitting (`exportPaths.ts` + lazy routes/modals), `WeakMap` hashing, virtualized long record lists (`useVirtualWindow`), `useDeferredValue`, $O(1)$ `localPdfLinks` lookups, and Mobile Settings single-row action buttons (`Refresh` → `Sync` → red `Sign out`) with combined dual-branch record & storage metrics.
- **Redesigned Gujarati Print PDFs & Fixed Win7 Updater**:
  - Clean A4 print-ready category PDF layouts with Gujarati branding (`શ્રીનાથ ઓટો એડવાઇઝર્સ`), Policy Number column in Insurance PDFs, and fixed `main-win7.cjs` auto-updater IPC check (`app:check-update`).

### Highlights in v5.7.0
- **Shared Inter-Branch Mutual Ledger (`Branch Ledger` — Desktop & Mobile)**:
  - **Mutual Jamkandorna ↔ Dhoraji Hisab**: Track money to be taken or settled between **Jamkandorna** and **Dhoraji** with unambiguous live open net balance (`+` Jamkandorna takes from Dhoraji, `-` Dhoraji takes from Jamkandorna, `₹0` All Settled).
  - **Simple 4-Field Entry & Independent Settled Date**: Record **Direction** (`Jamkandorna +` / `Dhoraji -`), **Amount (₹)**, **Date** (Entry/Work Date defaulting to Today), and **Reason / Note**. When cleared on a later date (e.g., Dec 9 work cleared on Dec 12), click **Settle** (per row or **Settle Hisab**) to record the **Settled Date** while keeping the original **Entry Date** intact without creating synthetic reverse entries.
  - **Current / All History & PDF Export**: Switch cleanly between **`Current`** and **`All History`**, reopen/edit/delete entries safely, export PDF statements (`exportBranchLedgerPdf`), and preserve both dates inside JSON Backup/Restore.
  - **Zero-Cost Real-Time Sync**: Syncs live across PC and Mobile ([`branchLedgerRemote.ts`](./src/services/branchLedgerRemote.ts), [`useBranchLedgerSync.ts`](./src/hooks/useBranchLedgerSync.ts)) with adaptive sharding and Firestore rules compatibility.

### Highlights in v5.6.0
- **Desktop Local Policy PDF Linking & Direct Client Search Access (`Desktop Only`)**:
  - **Zero Cloud Storage**: Link insurance policy PDFs strictly to your local Windows PC (`localPdfLinks.ts`, `pdf-intake:*` Electron IPC — never uploaded to Firebase or bloated into Firestore).
  - **Search → Direct Policy Preview**: Search any client by name, vehicle number, phone, policy number, or PDF filename and click **`View PDF`** directly from the Client Records row (with subtle **`PDF`** badge) to view multi-page PDFs inside **DesktopPdfPreviewModal** (`pdfjs-dist` zoomable viewer), launch the system PDF viewer, or open its folder in Windows Explorer.
  - **Auto-Link on Approval & 1-Click `Match PDFs`**: Scanned policies auto-link on approval/auto-renewal, and **`Match PDFs`** matches existing year-folder PDFs to client records locally; missing files prompt cleanly to relink.
- **Complete Settings & Workflow Customizations (`Desktop` & `Mobile`)**:
  - **Appearance, Typography & Startup Defaults**: Choose `Default` or `Large` reading text size across tables, lists, notifications, and previews (`Text size`), pick your initial Desktop sidebar layout (`Expanded` or `Compact`), and set **Open on startup** + **Default record category** so the workspace opens right where your team works.
  - **Flexible Reminder Lead Window**: Adjust **Upcoming reminder window** (`3d`, `7d`, `15d`, or `30d`) across Dashboard metrics, Due notification buckets, automatic reminders, and Android Home Screen Widgets.
  - **Expandable Message Templates & Safe Draft Verification**: Customize WhatsApp & SMS templates for all 5 categories and edit branch signatures (`Jamkandorna` & `Dhoraji`) inside a smooth accordion (`Customize Templates` / `Show Less`) with live WhatsApp preview and **Save / Discard / Reset** confirmation prompts so templates are never changed accidentally.
  - **Custom Desktop Backup Schedule, Retention & Folder**: Configure daily auto-backup time (default `5:00 PM`), rolling retention (`3d / 7d / 14d / 30d`), and backup destination folder (default `Documents/Shreenath Auto`).
- **8 System-Themed Android Home Screen Widgets (`RemoteViews` + `RemoteViewsService`) with Demo Picker Previews**:
  - **System Light / Dark Adaptation**: Widgets follow Android system Light and Dark theme natively via Day/Night qualifiers and [`WidgetTheme.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetTheme.java) — no manual Settings switcher or frosted glass needed.
  - **Demo List Previews**: Android Widget Picker cards (`Scrollable Expiries 4×2`, `Daily Desk 4×4`, `Pending Collections 4×4`) and initial un-synced states display rich realistic demo lists so every widget is easy to preview before adding.
- **Unified Trackpad & Mouse Smooth Scrolling + Responsive UI**:
  - Subpixel `requestAnimationFrame` scrolling (`useDesktopSmoothScroll.ts`) delivers responsive trackpad inertia and crisp mouse-wheel smoothing across every Desktop view, alongside rounded-rectangle PDF Export category cards and compact 4-company **`View All` / `Show Less`** drawers.
- **Live Tour Spotlight Physics, Portrait Lock & Windows 7 Stability**:
  - Critically damped spotlight springs (`LiveTourOverlay.tsx`) resize cleanly when maximizing or resizing the Desktop window, Android APK locks cleanly to portrait (`MainActivity`), Windows 11 traffic lights render sharply, Royal Sundaram `"Make of the Vehicle"` prefix leakage is fixed, and Windows 7 systems keep 100% of UI animations and persistent OpenWA sessions intact.

---

## Visual Showcase

### 1. Live Overview Dashboard (Desktop & Mobile)
Track total client records, upcoming 7-day renewals, overdue documents, today's sent count, follow-up call queue, and 1-click pending dispatch across both screens.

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

### 2. Custom `6px` Frosted Blur, Spring Curves & Drag-to-Dismiss
Every popup, dialog, peek sheet, and mobile drawer uses our custom fluid motion system (`6px` backdrop blur, synchronized spring easing `[0.32, 0.72, 0, 1]`) with **1:1 real-time blur scaling** as you drag sheets down or swipe the sidebar right.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/desktop_popup_blur.png" alt="Desktop Modal 6px Frosted Blur" /><br/>
      <sub><b>Desktop Modal Blur (`6px`)</b> — Crisp foreground form over synchronized blurred workspace</sub>
    </td>
    <td width="25%" align="center">
      <img src="./docs/screenshots/mobile_popup_blur.png" alt="Mobile Sheet Drag-to-Dismiss Blur" width="210" /><br/>
      <sub><b>Mobile Popup</b> — Swipe down to dismiss with live blur fade</sub>
    </td>
    <td width="25%" align="center">
      <img src="./docs/screenshots/mobile_sidebar_blur.png" alt="Mobile Right Drawer Sidebar Blur" width="210" /><br/>
      <sub><b>Mobile Sidebar</b> — Swipe right or tap backdrop to dismiss</sub>
    </td>
  </tr>
</table>

---

### 3. Client Records & Five Compliance Categories
Instant search by vehicle registration number, client name, or 10-digit mobile number with color-coded urgency tags (**Active**, **Expiring**, **Expired**) and direct WhatsApp / SMS / Edit / Delete actions.

<table>
  <tr>
    <td width="68%" align="center">
      <img src="./docs/screenshots/desktop_records.png" alt="Desktop Client Records" /><br/>
      <sub><b>Desktop Client Records</b> — Collapsible sidebar (`Ctrl+B`), keyboard shortcuts & category filters</sub>
    </td>
    <td width="32%" align="center">
      <img src="./docs/screenshots/mobile_records.png" alt="Mobile Client Records" width="260" /><br/>
      <sub><b>Mobile Records</b> — Bottom category bar, quick search & long-press peek</sub>
    </td>
  </tr>
</table>

---

### 4. Smart Policy PDF Intake & Cross-Device Approval
Drop new insurance policy PDFs into your linked year folder on Desktop — `pdfjs-dist` extracts vehicle number, vehicle make/model, owner name, insurer, policy number, and expiry date automatically and syncs pending cards to both PC and Android.

<table>
  <tr>
    <td width="68%" align="center">
      <img src="./docs/screenshots/desktop_pending.png" alt="Desktop Pending Policy Intake" /><br/>
      <sub><b>Desktop Pending Intake</b> — Auto-parsed vehicle model, insurer & date; enter mobile & approve</sub>
    </td>
    <td width="32%" align="center">
      <img src="./docs/screenshots/mobile_pending.png" alt="Mobile Pending Policy Intake" width="260" /><br/>
      <sub><b>Mobile Pending Approval</b> — Review & batch-approve policies on the go</sub>
    </td>
  </tr>
</table>

---

### 5. Due Notifications & Sent History Tracker
Grouped urgency buckets (**Expired**, **Today**, **Tomorrow**, **2 Days**, **This Week**) automatically clear handled items into the **Sent** audit log upon successful WhatsApp delivery or mobile app handoff.

<table>
  <tr>
    <td width="68%" align="center">
      <img src="./docs/screenshots/desktop_notifications.png" alt="Desktop Notifications Center" /><br/>
      <sub><b>Desktop Notifications</b> — Split Due queue & Sent audit log with channel/result filters</sub>
    </td>
    <td width="32%" align="center">
      <img src="./docs/screenshots/mobile_notifications.png" alt="Mobile Notifications" width="260" /><br/>
      <sub><b>Mobile Notifications</b> — Gujarati urgency pills (`આજે`, `આવતીકાલે`, `મુદત પૂરી`)</sub>
    </td>
  </tr>
</table>

---

### 6. Instant Gujarati Messaging & Dual-Branch Settings
Preview live templated Gujarati messages with automatic branch signatures before dispatching, switch isolated branches (**Jamkandorna** / **Dhoraji**), configure working years/PDF folders, and manage backups.

<table>
  <tr>
    <td width="36%" align="center">
      <img src="./docs/screenshots/desktop_instant.png" alt="Desktop Instant Message Preview" /><br/>
      <sub><b>Instant Message Builder</b> — Category templates & live preview</sub>
    </td>
    <td width="38%" align="center">
      <img src="./docs/screenshots/desktop_settings.png" alt="Desktop Settings" /><br/>
      <sub><b>Desktop Settings</b> — Branch switch, folder link, message templates &amp; custom daily backup</sub>
    </td>
    <td width="26%" align="center">
      <img src="./docs/screenshots/mobile_settings.png" alt="Mobile Settings" width="205" /><br/>
      <sub><b>Mobile Settings</b> — Sync, branch, 3–30d alerts, theme, text size, templates &amp; Gujarati guide</sub>
    </td>
  </tr>
</table>

---

## Core Features

### 1. Five Tracking Categories & Smart Validation
Records are organized per working year (`YearData`) with category-specific fields (`src/types.ts`):
- **Insurance** (`insurance`): vehicle number, client name, 10-digit phone, vehicle model details, insurance company, expiry date, policy notes.
- **PUC** (`puc`): Pollution Under Control expiry monitoring.
- **Fitness** (`fitness`): commercial vehicle fitness validity.
- **Registration** (`registration`): RC certificate tracking.
- **Pending Fees** (`pending`): outstanding customer balance (`amount`) + due date.

### 2. Smart Policy PDF Auto-Scanner
- **Desktop (`v5.6.0`) Client Records Local PDFs**: [`src/services/localPdfLinks.ts`](./src/services/localPdfLinks.ts) & [`DesktopPdfPreviewModal.tsx`](./src/components/desktop/DesktopPdfPreviewModal.tsx) map local PDF file paths on Windows PCs cleanly to `ClientRecord` rows (auto-linked on pending/auto-renewal approval, manual Attach/Change/Unlink in `RecordEditor`, 1-click `Match PDFs` folder matcher, and direct Search → View PDF / Open in Explorer) without storing PDFs in the cloud.
- [`src/services/pdfFolderWatcher.ts`](./src/services/pdfFolderWatcher.ts) watches the folder linked to the active branch & year.
- [`src/utils/pdfInsuranceParser.ts`](./src/utils/pdfInsuranceParser.ts) parses insurer schedules (including Bajaj Allianz, Go Digit, ICICI Lombard, Tata AIG, Zuno/Edelweiss, Royal Sundaram, Shriram General, IFFCO Tokio) cleanly in-app using `pdfjs-dist`.
- Extracted drafts sync via [`src/services/pendingInsuranceRemote.ts`](./src/services/pendingInsuranceRemote.ts) to **Pending policies** (`DesktopPendingView` / `MobilePendingView`). Adding a 10-digit mobile number moves the policy cleanly into Client Records, with duplicate/renewal matching ([`src/utils/renewalMatcher.ts`](./src/utils/renewalMatcher.ts)).

### 3. Zero-Config Embedded OpenWA & Automated Messaging
- **Automatic Local Provisioning & Session Persistence**: On launch, Electron extracts `OpenWA.zip`, allocates secure local credentials via [`electron/device-api-manager.cjs`](./electron/device-api-manager.cjs), detects installed **Google Chrome / Microsoft Edge / Brave** ([`electron/openwa-lifecycle.cjs`](./electron/openwa-lifecycle.cjs)), caches the pinned WhatsApp Web build in `%APPDATA%/Shreenath Auto/OpenWA_Data/wa-version-cache`, and starts OpenWA on `http://localhost:2785` (`GET /api/health`) — no manual URL or API-key setup required.
- **Daily Restart & Shutdown Flush**: App quits, OS `shutdown`/`session-end` events, and installer upgrades cleanly trigger OpenWA shutdown (`POST /api/infra/restart`) so Chromium flushes `LocalAuth` storage to disk before exit, while automatic boot-time exponential backoff recovers cleanly if Windows boots before Wi-Fi initializes.
- **Safe Queued Dispatch**:
  - [`src/services/reminderQueue.ts`](./src/services/reminderQueue.ts) coordinates manual **Send all pending** and automatic scheduler runs (`useAutoReminders.ts`) through Web Locks (`shreenath-reminder-dispatch`) and a persistent deduplication ledger (`reminderDispatchLedger.v1`) with `5–10s` pacing.
  - Before sending, [`src/services/whatsappAutomate.ts`](./src/services/whatsappAutomate.ts) checks `/sessions/:id/contacts/check/:phone`. Numbers not registered on WhatsApp (`exists === false`) are automatically excluded from retries and flagged in the **Call needed** follow-up list.
- **Mobile 1-Tap Channels**: On Android/Mobile, WhatsApp (`wa.me`) and SMS (`sms:`) buttons open native apps pre-filled with the formatted Gujarati message and record `Opened in app` in history.

### 4. Dual Branches, Cloud Sync & Daily 5:00 PM Backups
- **Strict Branch Isolation**: **Jamkandorna (`જામકંડોરણા`)** and **Dhoraji (`ધોરાજી`)** maintain separate Firestore namespaces (`sharedYearData`, `sharedSentReminders`, `sharedPendingInsurance`), separate working years, PDF watch folders, and default signatures:
  - Jamkandorna signature: `શ્રીનાથ ઑટો એડવાઇઝર / Mo. 9825866262 / Mo. 9925466261`
  - Dhoraji signature: `શ્રીનાથ ઑટો એડવાઇઝર / Mo. 9099561439`
- **Firestore Sharding & Security**: Large record sets are automatically sharded into compact chunks ([`src/services/firestoreShards.ts`](./src/services/firestoreShards.ts)) protected by authenticated branch namespace rules in [`firestore.rules`](./firestore.rules).
- **Configurable Daily Auto-Backup**: [`src/services/desktopAutoBackup.ts`](./src/services/desktopAutoBackup.ts) writes `shreenath-auto-backup-YYYY-MM-DD.json` into your chosen backup folder (default `Documents/Shreenath Auto`) at your scheduled time (default `5:00 PM`) and automatically retains recent snapshots (**`3 / 7 / 14 / 30` days**, default **7 days**) via `pruneOldBackupsSync`, alongside manual JSON multi-branch export/restore and printable PDF exports ([`src/utils/exportRecords.ts`](./src/utils/exportRecords.ts)).

### 5. In-App GitHub Auto-Updater & Android Home Screen Widgets
- **GitHub Auto-Updater**: [`src/services/appUpdateService.ts`](./src/services/appUpdateService.ts) checks `Frenil0393/Shreenath-App` GitHub Releases automatically, picks the exact asset for your OS/architecture (`selectDesktopUpdateAsset` matches `-ia32-win7.exe` on Windows 7 32-bit, `-x64.exe` on 64-bit Windows, or `.apk` on Android), renders formatted Markdown release notes in [`src/components/UpdateModal.tsx`](./src/components/UpdateModal.tsx), streams download progress in real time, shuts down background processes cleanly before installer handoff, and enforces a 7-day grace window before mandatory updates.
- **Android Home Screen Widgets**: 8 native widgets powered by [`WidgetUpdater.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetUpdater.java), [`WidgetRingRenderer.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetRingRenderer.java), [`WidgetRemoteListService.java`](./android/app/src/main/java/com/shreenath/auto/widgets/WidgetRemoteListService.java), and [`useWidgetSync.ts`](./src/hooks/useWidgetSync.ts) adapting automatically to **Android System Light / Dark Theme** via Day/Night resources, with scrollable queues, direct 5-section add routes, and 2-way **`✓ Mark Settled`** persistence.

---

## Custom `6px` Frosted Blur & Gesture Physics

| Surface / File | Interaction & Motion Behavior |
| --- | --- |
| [`src/styles/`](./src/styles/) | Defines custom `6px` backdrop blur variables, neutral scrims (`rgba(0,0,0,0.10)` light / `0.42` dark), and fluid `[0.32, 0.72, 0, 1]` transition curves across desktop & mobile stylesheets. |
| [`src/utils/motion.ts`](./src/utils/motion.ts) | Custom spring physics (`formatBackdropBlur` quantized `0.2px` blur steps) and drag momentum projection helpers (`projectMomentum`, `shouldDismissDrag`). |
| [`src/hooks/useSyncedOverlay.ts`](./src/hooks/useSyncedOverlay.ts) | `useSyncedScrim` and `useDraggableSheetPresence` keep modal/sheet elevation and backdrop `backdrop-filter: blur(...)` synchronized in a single `MotionValue` across open, close, interrupt, velocity handoff, and guarded snap-back. |
| [`src/components/ModalBackdrop.tsx`](./src/components/ModalBackdrop.tsx) | Shared desktop & cross-platform modal overlay with synced `6px` blur, mobile swipe-down handle, `Esc` support, and clear `transform: none` settle for sharp text on Windows DPI scaling. |
| [`src/components/mobile/MobileDialog.tsx`](./src/components/mobile/MobileDialog.tsx), [`MobileReminderDetail.tsx`](./src/components/mobile/MobileReminderDetail.tsx), [`MobileRecordPeek.tsx`](./src/components/mobile/MobileRecordPeek.tsx) | 1:1 finger-tracked swipe-down dismissal smoothly ramping scrim blur from `6px` down to `0px`. |
| [`src/components/mobile/MobileNavigation.tsx`](./src/components/mobile/MobileNavigation.tsx) | Right-edge drawer (`Sort` & main navigation drawer) with staggered spring items and swipe-right dismissal synced to the `6px` backdrop blur. |
| [`src/components/LiveTourOverlay.tsx`](./src/components/LiveTourOverlay.tsx) | Analytical critically damped `rAF` spotlight (`path(evenodd, ...)`) with live resize/maximize viewport tracking keeping the focused element crisp over `6px` blur. |
| [`src/hooks/useDesktopSmoothScroll.ts`](./src/hooks/useDesktopSmoothScroll.ts) & [`SmoothAccordion.tsx`](./src/components/SmoothAccordion.tsx) | Subpixel `rAF` trackpad & wheel scrolling across Desktop pages (`scrollTo`/`scrollBy`) plus spring-measured height accordions for Templates and Insurance Companies. |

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
    Watcher["Policy PDF Watcher\n(pdfjs-dist Parser)"]
    Backup["5:00 PM Rolling Backup\n(Documents/Shreenath Auto)"]
  end

  subgraph Cloud["Firebase (Branch-Isolated)"]
    Auth["Firebase Auth"]
    FS["Firestore Shards\njamkandorna | dhoraji"]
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
- **Modern Windows (`x64`)**: Runs [`electron/main.cjs`](./electron/main.cjs) on Electron `^33.4.11` with Chromium bundled/host execution for OpenWA.
- **Windows 7 (`ia32` / 32-bit)**: Runs [`electron/main-win7.cjs`](./electron/main-win7.cjs) on Electron `22.3.27` (`electron-win7`, configured via [`electron-builder-win7.json`](./electron-builder-win7.json)). Because modern WhatsApp Web adapters use Node 18/20 Web APIs unavailable on Electron 22's Node 16 runtime, [`electron/win7-openwa-runner.cjs`](./electron/win7-openwa-runner.cjs) polyfills `stream/web`, `Blob`, `File`, `DOMException`, `MessageChannel`, `structuredClone`, `crypto.webcrypto`, `AbortSignal.timeout`, `diagnostics_channel.tracingChannel`, and `undici` globals, while [`electron/win7-browser-host.cjs`](./electron/win7-browser-host.cjs) + [`electron/openwa-lifecycle.cjs`](./electron/openwa-lifecycle.cjs) manage headless Chromium/Edge/Chrome QR generation and session stability cleanly.

---

## Project Structure

```text
V2/
├── App Icon/                           # Brand icons: PC Icon.png & Mobile Icon.png
├── docs/screenshots/                   # Genuine Desktop & Mobile screenshots used in README
├── electron/
│   ├── main.cjs                        # Windows 10/11 x64 Electron main process
│   ├── main-win7.cjs                   # Windows 7 32-bit Electron main process
│   ├── preload.cjs                     # Secure contextBridge (runtime, window controls, backup, PDF, updates)
│   ├── openwa-lifecycle.cjs            # OpenWA extraction, browser resolution, graceful shutdown & updater
│   ├── openwa-runner.cjs               # Electron 33 OpenWA utilityProcess ESM/Node compatibility shims
│   ├── background-service.cjs          # System tray, theme-aware taskbar/tray icons & Windows startup
│   ├── pdf-intake-service.cjs          # Native folder watcher bridge for policy PDFs
│   ├── openwa-config.cjs               # Electron OpenWA configuration helpers
│   ├── win7-openwa-runner.cjs          # Node 16 -> 18+ Web API compatibility shims for Windows 7
│   ├── win7-browser-host.cjs           # Windows 7 headless Chromium host manager for QR & WhatsApp Web
│   ├── device-api-manager.cjs          # Automatic local OpenWA API key generator
│   └── secure-config.cjs               # Persistent Electron settings storage
├── OpenWA/                             # Embedded OpenWA WhatsApp server & React dashboard
├── android/                            # Capacitor 6 Android project (minSdk 22, targetSdk 34, compileSdk 36)
├── build/                              # Generated .ico / PNG icons & NSIS installer.nsh hooks
├── public/                             # Web manifest & PWA icons
├── resources/                          # Capacitor icon source resource
├── scripts/                            # Build scripts, icon generators, OpenWA dev/zip tools & checks
├── shared/                             # Shared TypeScript utilities
├── src/
│   ├── components/                     # Desktop views, DesktopPdfPreviewModal, WindowTrafficLights, UpdateModal, LiveTourOverlay, TutorialModal, SmoothAccordion, settings/MessageTemplatesCustomizer
│   ├── components/mobile/              # Mobile navigation drawer, sheets, clean peek, guide & pending views
│   ├── data/                           # desktopTour.ts, mobileTour.ts, shortcuts.ts, notificationFixtures.ts
│   ├── hooks/                          # useSyncedOverlay, useDesktopSmoothScroll, useAutoReminders, useYearDataSync, useSentRemindersSync
│   ├── services/                       # openwaConnection, reminderQueue, pdfFolderWatcher, localPdfLinks, desktopAutoBackup, appUpdateService
│   ├── styles/                         # Custom theme tokens, interaction curves, scrolling, mobile, desktop & tour stylesheets
│   └── utils/                          # motion.ts, pdfInsuranceParser.ts, notifications.ts, reminderDispatch.ts, exportRecords.ts
├── capacitor.config.ts                 # Capacitor 6 configuration
├── electron-builder-win7.json          # Windows 7 32-bit NSIS installer config
├── firestore.rules                     # Firebase Firestore branch shard security rules
├── Project-Diagrams/                   # System Architecture, DFD L0-L2, Code Metrics, Indian Pricing & Release Guide
├── Shreenath-Auto-v4.5.0-Launch.pptx   # Big-screen launch keynote presentation (v4.5.0)
└── package.json                        # App manifest (v5.8.0) & npm scripts
```

> **Ignored folders & build outputs (`.gitignore`):** `node_modules/`, `OpenWA/node_modules/`, `OpenWA/dashboard/node_modules/`, `dist/`, `release/`, `Installers/`, `*.apk`, `OpenWA/dist/`, `OpenWA/dashboard/dist/`, `OpenWA/.wwebjs_cache/`, `OpenWA/data/`, `OpenWA/sdk/java/target/`, `build/OpenWA*.zip`, `build/cache/`, `android/.gradle/`, `android/app/build/`, `*.log`, and temporary tool caches are excluded from Git so only source code, configuration, assets, and documentation are pushed.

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

### 2. Run in Development Mode
Starts Vite (`http://localhost:5173`) concurrently with the local OpenWA dev engine (`:2785` / dashboard `:2886`):
```bash
npm run dev
```

Preview inside the Electron desktop shell:
```bash
# Electron + OpenWA server
npm run preview:desktop

# Electron UI against local Vite dev server only
npm run preview:ui
```

---

## Verification & Regression Tests

Run typechecking, production bundling, and the standalone offline verification suites:

```bash
# TypeScript strict check
npx tsc --noEmit

# Production Vite build + icon sync
npm run build:web

# In-memory verification suites (no real WhatsApp messages or DB writes)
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
| **Windows 10/11 (64-bit `x64`)** | `npm run build:desktop` | `release/Shreenath Auto Setup 5.8.0-x64.exe` |
| **Windows 7 (32-bit `ia32`)** | `npm run build:desktop-win7` | `release/Shreenath Auto Setup 5.8.0-ia32-win7.exe` |
| **Android Mobile (`.apk`)** | `npm run build:web && npx cap sync android` + `.\gradlew.bat assembleRelease` | `Installers/Shreenath-Auto-v5.8.0.apk` |

> Note: `npm run build:desktop-win7` automatically switches `package.json` main to `electron/main-win7.cjs`, packages `OpenWA-win7.zip`, builds the `ia32` NSIS installer via [`electron-builder-win7.json`](./electron-builder-win7.json), and restores `electron/main.cjs`.

---

## Desktop Keyboard Shortcuts

Press **`F1`** anytime inside the Desktop app for the in-app Gujarati cheat sheet:

| Shortcut | Function |
| --- | --- |
| `Ctrl + N` | Open **New record** form |
| `Ctrl + S` / `Ctrl + Enter` | Save active form |
| `Ctrl + F` or `Ctrl + K` | Focus Client Records search |
| `Alt + 1–6` | Switch view (**Dashboard**, **Client records**, **Messages**, **Pending policies**, **Branch ledger**, **OpenWA**) |
| `Alt + Shift + 1–5` | Switch category (**Insurance**, **PUC**, **Fitness**, **Registration**, **Pending**) |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Next / Previous category |
| `Ctrl + B` | Toggle Desktop sidebar collapse |
| `Ctrl + ,` | Open / toggle **Settings** |
| `F1` | Open Gujarati Help Guide |
| `Esc` | Close active modal, Settings, or Notifications (prompts if unsaved edits exist) |
| `←` / `→` | Step backward / forward in Live Tour |

---

## Troubleshooting

- **OpenWA QR Code or session restore after startup**:
  - Verify **Google Chrome** or **Microsoft Edge** is installed (`electron/openwa-lifecycle.cjs` resolves standard Chrome/Edge/Brave paths automatically).
  - After scanning the QR code once, exit cleanly or let Windows shut down normally so Chromium flushes `LocalAuth` storage; if PC boots offline before Wi-Fi connects, OpenWA automatically retries startup with backoff.
  - Open the **OpenWA** tab and click **Retry** if port `2785` is still initializing right after cold boot.
- **Windows 7 (32-bit) PC issues**:
  - Ensure the **`Shreenath Auto Setup 5.8.0-ia32-win7.exe`** installer is installed (not the `x64` installer) along with Chrome/Edge and Microsoft VC++ Redistributable (x86).
- **Automatic reminders paused**:
  - Check **Dashboard -> Auto Reminder** toggle and confirm the **OpenWA** session status shows **Connected** (`ready`).
  - Clients whose phone numbers lack WhatsApp appear in **Follow-up Calls** (`failed_no_whatsapp`) so staff can contact them by phone.

---

## Support & Contact

For technical help, branch onboarding, installation assistance, backups, or updates:

- **Primary Technical Support:** **+91 98245 66262** (`9824566262`) — *Shreenath Auto Advisor Support*
- **Jamkandorna Branch (`જામકંડોરણા`):** `9825866262` · `9925466261`
- **Dhoraji Branch (`ધોરાજી`):** `9099561439`
- **Repository:** [`Frenil0393/Shreenath-App`](https://github.com/Frenil0393/Shreenath-App)

---

<div align="center">
  <sub>Built by <b>Shreenath Developers</b> · v5.8.0 · Jamkandorna &amp; Dhoraji</sub>
</div>

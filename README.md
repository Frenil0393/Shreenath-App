# Shreenath Auto (v4.5.0)

> **Dual-Branch Vehicle Insurance, Compliance & Automated Customer Reminder Platform**
> Native Windows Desktop (x64 & Windows 7 32-bit), Android (Capacitor 6), and Web App built with React 18, TypeScript, Electron, OpenWA, and Firebase.

Includes an animated Gujarati-English launch deck at [Shreenath-Auto-v4.5.0-Launch.pptx](./Shreenath-Auto-v4.5.0-Launch.pptx) showcasing real Desktop and Mobile workflows.

---

## Overview

**Shreenath Auto (`com.shreenath.auto`)** manages vehicle compliance records, policy PDF intake, expiry monitoring, and automated Gujarati WhatsApp / SMS reminders for **Shreenath Auto Advisor** across **Jamkandorna** and **Dhoraji** branches.

Version **4.5.0** brings:
- **Unified iOS Backdrop Blur & Gesture Physics**: Consistent `6px` frosted backdrop blur (`--apple-backdrop-blur: 6px`), Apple spring/iOS easing curves (`[0.32, 0.72, 0, 1]`), swipe-down drag-to-dismiss sheets, and swipe-right mobile drawer dismissal with real-time 1:1 synchronized blur scaling.
- **Zero-Config Embedded OpenWA Engine**: Automatic local WhatsApp session management (`http://localhost:2785`) with auto-provisioned device API keys and persistent login state across restarts.
- **First-Class Windows 7 (32-bit / `ia32`) Support**: Dedicated Electron 22.3.27 runtime (`electron/main-win7.cjs`) with Node Web-API shims (`electron/win7-openwa-runner.cjs`) and system Chromium browser hosting (`electron/win7-browser-host.cjs`) so OpenWA Dashboard and QR code pairing work natively on legacy Windows 7 branch PCs without external servers.
- **Dedicated Desktop & Mobile App Icons**: Distinct `App Icon/PC Icon.png` and `App Icon/Mobile Icon.png` assets integrated across the header, Settings, Windows `.ico` / NSIS installer branding, and Android adaptive launcher icons.

---

## Key Features

### 1. Client Records & Five Compliance Categories
Track and search records across five dedicated categories per working year:
- **Insurance** (`insurance`) — vehicle number, model details, client name, mobile number, insurer, expiry date, policy notes
- **PUC** (`puc`) — Pollution Under Control certificates
- **Fitness** (`fitness`) — commercial vehicle fitness renewals
- **Registration** (`registration`) — RC validity tracking
- **Pending Fees** (`pending`) — outstanding customer balances with amount field (`pendingFee`)

Every record highlights urgency automatically (**Active**, **Expiring Soon**, **Expired**) with 1-click **WhatsApp**, **SMS**, **Edit**, **Long-Press Peek (Mobile)**, and confirmed **Delete** actions.

### 2. Smart Policy PDF Intake & Cross-Device Approval
- Link local year folders per branch in **Settings -> Working Year & Folder** (`src/services/pdfFolderWatcher.ts`).
- New policy PDFs dropped into the folder are parsed automatically in-app using `pdfjs-dist` to extract:
  - Vehicle registration number & vehicle model (e.g., *Honda City*, *Maruti Brezza*, *Honda Activa 6G*)
  - Client name, insurance company, policy number, and expiry date
- Pending drafts sync via Firestore (`src/services/pendingInsuranceRemote.ts`) to the **Pending policies** tab on both PC and Android. Entering a 10-digit mobile number approves the draft into Client Records individually or via **Approve All**.

### 3. Automated WhatsApp (OpenWA) & SMS Engine
- **Auto-Configured Local OpenWA**: On Windows 10/11 (`electron/main.cjs`) and Windows 7 32-bit (`electron/main-win7.cjs`), Electron extracts `OpenWA.zip`, resolves Chromium/Edge/Brave automatically (`electron/openwa-lifecycle.cjs`), injects secure runtime config (`electron/preload.cjs` -> `app:get-runtime-config`), and serves the live OpenWA dashboard inside the **OpenWA** tab.
- **Persistent WhatsApp Session**: Scan the QR code once; session credentials persist in app data across launches.
- **Safe Queued Auto-Dispatch**: `src/hooks/useAutoReminders.ts` and `src/services/reminderQueue.ts` use deduplicated persistent dispatch ledgers and Web Locks (`shreenath-reminder-dispatch`), verify number registration on WhatsApp (`/sessions/:id/contacts/check/:phone`) before sending (`src/services/whatsappAutomate.ts`), and move unreachable numbers cleanly to the **Call needed** follow-up list.
- **Mobile 1-Tap Channel Launch**: Instant Message & Due Reminder sheets open Gujarati templates directly in native WhatsApp (`wa.me`) or SMS (`sms:`) with accurate `Opened in app` status tracking.

### 4. Dual Branches, Cloud Sync & Daily Auto-Backup
- **Jamkandorna & Dhoraji Branch Isolation**: Switching branches in Settings isolates client records, working years, linked PDF folders, sent logs, and branch signatures (`src/services/firestoreShards.ts`, `src/hooks/useYearDataSync.ts`).
- **Offline-Resilient Sync**: Works offline with local persistence and syncs automatically to Firebase Firestore when connected.
- **Daily 5:00 PM Automatic Backup (Desktop)**: `src/services/desktopAutoBackup.ts` triggers a daily backup at 17:00 into `Documents/Shreenath Auto/shreenath-auto-backup-YYYY-MM-DD.json` and prunes backups older than 7 days (`pruneOldBackupsSync`).
- **Manual Backup, Restore & PDF Export**: Export full multi-branch JSON snapshots, restore safely from file, or generate printable client PDF reports (`jspdf` / `src/utils/exportRecords.ts`).

### 5. Apple / iOS Fluid UI & Guided Onboarding
- **Synced 6px Blur & Interactive Drag Gestures**: `src/hooks/useSyncedOverlay.ts` and `src/utils/motion.ts` drive interruptible backdrop blur (`0px` <-> `6px`), modal scale/rise transitions, swipe-down sheet dismissal (`MobileDialog.tsx`, `AppleModalSurface.tsx`, `MobileReminderDetail.tsx`, `MobileRecordPeek.tsx`), swipe-right navigation drawer dismissal (`MobileNavigation.tsx`), and rounded spotlight tour masks (`LiveTourOverlay.tsx`).
- **Gujarati-English Guided Tour & Shortcuts**: Accessible anytime from **Settings -> Help**, pressing `F1` on Desktop, or opening **App Guide** on Mobile.
- **Smart Auto-Updater**: Checks GitHub Releases (`Frenil0393/Shreenath-App`) via `src/services/appUpdateService.ts`, selecting the matching Windows x64, Windows 7 `ia32`, or Android `.apk` asset with a 7-day grace window before mandatory updates.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend UI** | React 18, TypeScript 5, Vite 4, Tailwind CSS 3, Lucide Icons, Motion (`motion ^12.23.25`) |
| **Desktop Shell (Win10/11 x64)** | Electron `^33.4.11`, Electron Builder `^25.1.8` (`nsis` x64) |
| **Desktop Shell (Win7 32-bit)** | Electron `22.3.27` (`electron-win7`), NSIS `ia32` (`electron-builder-win7.json`) |
| **WhatsApp Engine** | Embedded OpenWA (`OpenWA/` + `OpenWA/dashboard/`) with Chromium/Baileys/`whatsapp-web.js` adapters |
| **Mobile Runtime** | Capacitor `^6.0.0` (`@capacitor/android`, `@capacitor/filesystem`, `@capacitor/haptics`, `@capacitor/local-notifications`, `@capacitor/share`, `@capacitor/status-bar`, `@capacitor/keyboard`) |
| **Cloud & Offline Sync** | Firebase Web SDK `^10.12.4` (Authentication + Firestore branch shards) |
| **PDF Parsing & Export** | `pdfjs-dist ^3.11.174`, `jspdf ^3.0.3` |

---

## Project Structure

```text
V2/
├── App Icon/                        # Source PC & Mobile brand icon PNGs
├── OpenWA/                          # Embedded WhatsApp automation server & React dashboard
├── android/                         # Capacitor 6 Android project (com.shreenath.auto)
├── build/                           # Generated .ico icons & OpenWA archives (OpenWA.zip / OpenWA-win7.zip)
├── electron/
│   ├── main.cjs                     # Modern Windows x64 Electron main process (Electron 33)
│   ├── main-win7.cjs                # Windows 7 32-bit Electron main process (Electron 22)
│   ├── preload.cjs                  # Context bridge exposing runtime info, backup & file watchers
│   ├── openwa-lifecycle.cjs         # OpenWA zip extraction, Chromium lookup, health & shutdown
│   ├── win7-openwa-runner.cjs       # Node 16/18 Web API shims for Windows 7 OpenWA execution
│   ├── win7-browser-host.cjs        # System browser launcher/bridge for Windows 7 QR & session runtime
│   ├── device-api-manager.cjs       # Auto-generated local OpenWA API key store
│   └── secure-config.cjs            # Persistent desktop configuration helper
├── scripts/                         # Build helpers, icon generators, OpenWA scripts & regression checks
├── src/
│   ├── components/                  # Desktop views, AppleModalSurface, LiveTourOverlay, Settings
│   ├── components/mobile/           # iOS-style mobile navigation drawer, peek, dialogs & sheets
│   ├── data/                        # Gujarati-English Desktop/Mobile tours, shortcuts & test fixtures
│   ├── hooks/                       # useSyncedOverlay, useAutoReminders, useYearDataSync, useSentRemindersSync
│   ├── services/                    # OpenWA client, reminderQueue, pdfFolderWatcher, desktopAutoBackup, appUpdateService
│   ├── styles/                      # apple-tokens.css, interactions.css, mobile.css, settings-tour.css
│   └── utils/                       # motion.ts, notifications.ts, reminderDispatch.ts, openwaConfig.ts, exportRecords.ts
├── electron-builder-win7.json       # Windows 7 32-bit NSIS build configuration
├── capacitor.config.ts              # Capacitor Android configuration
├── Shreenath-Auto-v4.5.0-Launch.pptx# Animated Gujarati-English launch presentation
└── package.json                     # App manifest (v4.5.0) & npm scripts
```

---

## Development Setup

### Prerequisites
- **Node.js 18+ LTS** (20 LTS recommended for building) & **npm**
- **Google Chrome** or **Microsoft Edge** installed (used automatically by local OpenWA)
- **Android Studio** + JDK 17 (only required when building Android APKs)

### 1. Install Dependencies
```bash
npm install
npm --prefix OpenWA install
npm --prefix OpenWA/dashboard install
```

### 2. Run in Development Mode
Runs the Vite web server alongside the local OpenWA development server (`http://localhost:2785` / dashboard `:2886`):
```bash
npm run dev
```

To preview inside Electron Desktop with OpenWA running:
```bash
npm run preview:desktop
```

Or launch Electron against the local Vite UI only:
```bash
npm run preview:ui
```

---

## Verification & Regression Checks

Before packaging or pushing changes, verify TypeScript compilation, the web bundle, and the standalone logic checks:

```bash
# Typecheck + production Vite bundle + icon sync
npm run build:web

# TypeScript strict check
npx tsc --noEmit

# Automated logic test suites (in-memory, safe to run offline)
node scripts/check-pdf-parser.cjs
node scripts/check-openwa-sending.cjs
node scripts/check-auto-reminders.cjs
node scripts/check-notification-fixtures.cjs
```

---

## Building for Production (When Needed)

### Desktop — Windows 10/11 (64-bit x64)
Produces `release/Shreenath Auto Setup 4.5.0-x64.exe`:
```bash
npm run build:desktop
```

### Desktop — Windows 7 (32-bit `ia32`)
Switches main entry to `electron/main-win7.cjs`, packages `OpenWA-win7.zip`, builds `release/Shreenath Auto Setup 4.5.0-ia32-win7.exe` via `electron-builder-win7.json`, and restores `electron/main.cjs`:
```bash
npm run build:desktop-win7
```

### Mobile — Android (Capacitor 6)
Builds `dist/`, syncs web assets and icons into `android/`, and opens Android Studio (where **Build -> Generate Signed Bundle / APK** builds the `.apk`):
```bash
npm run build:web
npm run android
```

---

## Desktop Keyboard Shortcuts

Press `F1` anytime on Desktop to view the in-app Gujarati reference:

| Shortcut | Action |
| --- | --- |
| `Ctrl / ⌘ + N` | Open **New record** form |
| `Ctrl / ⌘ + S` or `Ctrl / ⌘ + Enter` | Save active record form |
| `Ctrl / ⌘ + F` or `Ctrl / ⌘ + K` | Focus search in Client Records |
| `Alt + 1–5` | Switch views (**Dashboard**, **Client records**, **Messages**, **Pending policies**, **OpenWA**) |
| `Alt + Shift + 1–5` | Switch record category (**Insurance**, **PUC**, **Fitness**, **Registration**, **Pending**) |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Next / Previous category (Desktop) |
| `Ctrl / ⌘ + B` | Collapse / expand Desktop sidebar |
| `Ctrl / ⌘ + ,` | Open **Settings** |
| `F1` | Open Gujarati Help Guide |
| `Esc` | Dismiss active popup (prompts if unsaved changes exist) |
| `←` / `→` | Previous / Next step in Live Tour |

---

## Troubleshooting

- **OpenWA QR Code or Dashboard Not Loading on Windows**:
  - Verify **Google Chrome** or **Microsoft Edge** is installed (`electron/openwa-lifecycle.cjs` checks standard Chrome, Edge, and Brave paths automatically).
  - Open the **OpenWA** tab and click **Retry** if port `2785` is still initializing after cold startup.
- **Windows 7 (32-bit) Startup or OpenWA Issues**:
  - Ensure you installed the **`-ia32-win7.exe`** installer built with `npm run build:desktop-win7` rather than the x64 build.
  - Ensure Microsoft Visual C++ Redistributable (x86) and Chrome/Edge are present on the Windows 7 branch machine.
- **Auto-Reminders Paused**:
  - Verify the toggle on **Dashboard** is enabled and OpenWA shows a connected session (`ready`) under **OpenWA**.
  - Numbers returned as absent from WhatsApp (`failed_no_whatsapp`) appear under the Dashboard call follow-up list so staff can phone those clients directly.

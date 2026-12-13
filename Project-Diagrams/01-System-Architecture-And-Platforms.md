# 01 — System Architecture & Cross-Platform Runtime

Overview of how **Shreenath Auto v5.8.0** runs across **Windows 10/11 (x64)**, **Windows 7 (32-bit `ia32`)**, and **Android (`Capacitor 6`)**, sharing one React/TypeScript frontend and Firebase Firestore backend.

---

## 1. Visual System Architecture

```text
                   ┌───────────────────────────────────────────┐
                   │   Office Staff (Jamkandorna & Dhoraji)    │
                   └─────────────────────┬─────────────────────┘
                                         │
          ┌──────────────────────────────┼──────────────────────────────┐
          ▼                              ▼                              ▼
┌───────────────────┐          ┌───────────────────┐          ┌───────────────────┐
│  Windows 10 / 11  │          │   Windows 7 PC    │          │   Android App     │
│  Electron 33 x64  │          │ Electron 22 ia32  │          │  Capacitor 6 APK  │
└─────────┬─────────┘          └─────────┬─────────┘          └─────────┬─────────┘
          │                              │                              │
          ├────────── IPC ContextBridge ─┤                              │
          ▼                              ▼                              │
┌──────────────────────────────────────────────────┐                    │
│  Local Engine: Embedded OpenWA (:2785)           │                    │
│  PDF Folder Watcher  +  5 PM Auto-Backup         │                    │
└─────────────────────────┬────────────────────────┘                    │
                          │                                             │
                          ├──────────────────┬──────────────────────────┘
                          ▼                  ▼
             ┌────────────────────────┐  ┌──────────────────────────┐
             │  Firebase Auth +       │  │  GitHub Releases API     │
             │  Firestore Shards      │  │  (In-App Auto-Updater)   │
             └────────────────────────┘  └──────────────────────────┘
```

```mermaid
flowchart TD
    subgraph ClientApps["Client Applications (React 18 + TypeScript)"]
        Win11["Windows 10 / 11 Desktop (Electron 33 x64)"]
        Win7["Windows 7 Branch PC (Electron 22 ia32)"]
        Android["Android Mobile App (Capacitor 6)"]
    end

    subgraph LocalEngine["Desktop Sidecars & Filesystem"]
        Preload["Electron Preload IPC Bridge (preload.cjs)"]
        OpenWA["Embedded OpenWA Server (localhost:2785)"]
        PDFFolder["Local Year PDF Folder"]
        DocBackup["Documents/Shreenath Auto (Daily 5 PM Backup)"]
        Chrome["System Chrome / Edge / Brave"]
    end

    subgraph CloudServices["Cloud Sync & Delivery"]
        Firebase["Firebase Auth + Firestore Shards"]
        GitHub["GitHub Releases (Frenil0393/Shreenath-App)"]
        WhatsApp["WhatsApp Web & Customer SMS"]
    end

    Win11 --> Preload
    Win7 --> Preload
    Preload --> OpenWA
    Preload --> PDFFolder
    Preload --> DocBackup
    OpenWA --> Chrome
    OpenWA -->|Auto WhatsApp Messages| WhatsApp
    Android -->|1-Tap wa.me & SMS| WhatsApp
    Win11 <-->|Realtime Branch Sync| Firebase
    Win7 <-->|Realtime Branch Sync| Firebase
    Android <-->|Realtime Branch Sync| Firebase
    Win11 -->|Check Updates| GitHub
    Win7 -->|Check Updates| GitHub
    Android -->|Check Updates| GitHub
```

---

## 2. Electron Main Process & IPC Architecture

```text
React Renderer (src/)
   │  window.electronAPI.*
   ▼
Preload Bridge (electron/preload.cjs)
   ├── app:get-runtime-config   ──► runtime info + OpenWA key/URL (sync)
   ├── pdf-intake:select-folder ──► OS folder picker dialog
   ├── pdf-intake:scan-folder   ──► reads .pdf files into parser
   ├── pdf-intake:start-watcher ──► watches folder -> emits pdf-intake:new-file
   ├── backup:save-daily        ──► writes daily JSON + prunes >7 days
   ├── backup:prompt-save/open  ──► manual multi-branch backup/restore dialogs
   ├── shreenath-save-files     ──► D:\Shreenath Files exports
   └── app:install-update       ──► stops OpenWA + launches downloaded Setup .exe
```

```mermaid
flowchart TD
    subgraph RendererSPA["React Frontend (src/)"]
        UI["Dashboard, Records, Messages, Pending, Branch Ledger, Settings"]
        Hooks["useYearDataSync (+ Trash), useBranchLedgerSync, useAutoReminders"]
        Services["reminderQueue, pdfFolderWatcher, localPdfLinks, desktopAutoBackup, appUpdateService"]
    end

    subgraph IPCBridge["Preload ContextBridge (electron/preload.cjs)"]
        API["window.electronAPI (systemInfo, openwaConfig, pdfIntake, backup, updater)"]
    end

    subgraph MainProcesses["Electron Main Process Layer"]
        Modern["electron/main.cjs (Electron 33 x64)"]
        Legacy["electron/main-win7.cjs (Electron 22 ia32)"]
        Lifecycle["electron/openwa-lifecycle.cjs (Zip, Browser, Health, Shutdown)"]
        Keys["electron/device-api-manager.cjs & secure-config.cjs"]
    end

    subgraph ChildWorkers["OpenWA Background Processes"]
        Runner["Win7 Runner Shims (win7-openwa-runner.cjs)"]
        BrowserHost["Win7 Browser Host (win7-browser-host.cjs)"]
        Server["OpenWA NestJS Engine (:2785)"]
    end

    UI <--> Hooks
    Hooks <--> Services
    Services <--> API
    API <--> Modern
    API <--> Legacy
    Modern --> Lifecycle
    Legacy --> Lifecycle
    Modern --> Keys
    Legacy --> Keys
    Lifecycle -->|Win10/11 Direct| Server
    Lifecycle -->|Win7 Shimmed| Runner
    Runner --> Server
    Runner --> BrowserHost
```

---

## 3. Core Architectural Principles

1. **Zero-Config Local Automation**: Electron resolves `device-api-manager.cjs` credentials and Chrome/Edge executable paths automatically on startup.
2. **True Multi-Branch Parity**: Every client works offline from local cache (`localStorage`), syncing asynchronously per active branch (`jamkandorna` / `dhoraji`) when online.
3. **Graceful Cross-OS Execution**: Desktop `x64`, Windows 7 `ia32`, and Android share ~95% identical UI/domain logic inside `src/`.

> [!NOTE]
> All `window.electronAPI` calls degrade gracefully in standard web browsers (using IndexedDB directory handles for PDF watching and browser downloads for backups/PDF exports).

# 08 — Automated Backups, PDF Reports & GitHub Auto-Updater

Reliability architecture covering configurable daily automated JSON snapshots (`src/services/desktopAutoBackup.ts`), manual restore & PDF generation (`src/utils/exportRecords.ts` + rounded-rectangle `ExportPdfModal`), and cross-architecture in-app updates (`src/services/appUpdateService.ts`).

---

## 1. Configurable Daily Rolling Backup Pipeline

```text
Desktop App Start ──► Read auto-backup-config.json & 'shreenath_last_daily_backup_date'
   ├── Past Configured Time (Default 17:00) & Missed Today? ──► Trigger Catch-up Backup
   └── Else Schedule Timer @ Next Configured Local Time
           │
           ▼ (IPC 'backup:save-daily')
Selected Folder (Default: Documents/Shreenath Auto)/shreenath-auto-backup-YYYY-MM-DD.json
   └── pruneOldBackups(..., maxDays = 3/7/14/30) removes older snapshots
```

```mermaid
sequenceDiagram
    autonumber
    participant App as App Startup
    participant AutoB as desktopAutoBackup.ts
    participant Preload as preload.cjs
    participant Main as Electron Main Process
    participant Folder as Backup Folder (Default Documents/Shreenath Auto)

    App->>AutoB: startDesktopAutoBackup(getMultiBranchPayload)
    AutoB->>AutoB: Read Custom Schedule (Default 17:00) & Last Backup Key
    alt Local Time >= Scheduled Time & Not Saved Today
        AutoB->>Preload: Catch-Up backup.saveDaily(json)
    else Schedule Next Trigger
        AutoB->>AutoB: Set Timer for Next Scheduled Local Time
    end

    Preload->>Main: ipcRenderer.invoke('backup:save-daily')
    Main->>Folder: Write shreenath-auto-backup-YYYY-MM-DD.json
    Main->>Folder: Prune JSON Backups Keeping Configured Days (3/7/14/30, Default 7)
    Main-->>AutoB: Return Folder Path and Pruned Count
```

---

## 2. GitHub Releases In-App Auto-Updater (`appUpdateService.ts`)

```mermaid
flowchart TD
    CheckStart["Check Updates (Startup or Settings)"] --> CacheGate{"Cached Check < 15 Minutes?"}
    CacheGate -->|Yes| UseCache["Use Cached AppUpdateInfo"]
    CacheGate -->|No| FetchGH["GET api.github.com/repos/Frenil0393/Shreenath-App/releases/latest"]

    FetchGH --> Compare{"compareSemver(latestTag, CURRENT_APP_VERSION) > 0?"}
    Compare -->|No| UpToDate["App Up To Date"]
    Compare -->|Yes| DetectTarget{"Select Target Asset (selectDesktopUpdateAsset)"}

    DetectTarget -->|Android Mobile| PickApk["Select Release .apk Asset"]
    DetectTarget -->|Windows 7 / ia32| PickWin7["Select Setup *-ia32-win7.exe"]
    DetectTarget -->|Windows 10/11 x64| PickWin64["Select Setup *-x64.exe"]

    PickApk --> GraceCheck{"Days Since Detected >= 7 Days?"}
    PickWin7 --> GraceCheck
    PickWin64 --> GraceCheck

    GraceCheck -->|Under 7 Days| OptionalPrompt["Show Update Modal (Download or Later)"]
    GraceCheck -->|7+ Days| MandatoryPrompt["Enforce Mandatory Update / Exit"]

    OptionalPrompt --> DownloadStream["Native Updater Progress: Electron Main https / Android HttpURLConnection (0-100%)"]
    MandatoryPrompt --> DownloadStream
    DownloadStream --> InstallStep["Desktop: Stop OpenWA -> Launch Temp .exe | Android: FileProvider PackageInstaller"]
```

> [!NOTE]
> Both Desktop (`app:download-install-update`) and Android (`AndroidUpdateBridge.downloadAndInstallApk`) stream updates natively outside the WebView to bypass `release-assets.githubusercontent.com` CORS blocks and invoke the OS installer directly (`openwa-lifecycle.cjs` stops background OpenWA first so no files stay locked on Windows).

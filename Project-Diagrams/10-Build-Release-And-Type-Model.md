# 10 — Domain Data Contracts, Release Pipelines & Offline Recovery

TypeScript object hierarchy (`src/types.ts`), cross-platform build commands (`package.json`), and offline-to-online resilience flow.

---

## 1. Domain Model Structure

```text
YearData { year: string, records: ClientRecord[] }
 └── ClientRecord
       ├── id, vehicleNumber, clientName, phoneNumber, createdAt, updatedAt
       ├── insurance?    { expiryDate, insuranceCompany?, vehicleDetails?, notes?, notified? }
       ├── puc?          { expiryDate, vehicleDetails?, notes?, notified? }
       ├── fitness?      { expiryDate, vehicleDetails?, notes?, notified? }
       ├── registration? { expiryDate, vehicleDetails?, notes?, notified? }
       └── pending?      { expiryDate, amount, originalAmount?, payments?: PendingPaymentEntry[], notified? }

TrashRecordItem        -> 30-day undo archive (deleted records, deleted years, ₹0 settled pending dues; synced via __trash__)
BranchLedgerEntry      -> Jamkandorna <-> Dhoraji mutual settlement (date, settledDate?, direction, amount, reason)
PendingInsuranceRecord -> Promoted on Approve -> ClientRecord (Insurance)
SentReminderEntry      -> Tracks delivery outcome per vehicleNumber + recordType + expiryDateISO
Settings               -> theme, textScale, desktopSidebarDefault, startupPage, defaultCategory, notificationLeadDays, activeYear, insuranceCompanies, autoReminderEnabled, messageTemplates, branchSignatures, autoBackup
```

```mermaid
flowchart TD
    YearData["YearData (year, records[])"] -->|Owns| ClientRecord["ClientRecord (vehicleNumber, clientName, phoneNumber)"]
    ClientRecord -->|Holds Up To 5| CategoryData["Insurance, PUC, Fitness, Registration, Pending (+ Payments)"]
    ClientRecord -->|Delete or ₹0 Settle| TrashItem["TrashRecordItem (30-Day Restore Window)"]
    BranchLedger["BranchLedgerEntry (Entry + Settled Dates)"] -->|Mutual Settlement| BranchSync["Jamkandorna <-> Dhoraji"]
    PendingRec["PendingInsuranceRecord (From PDF Parser)"] -->|Promoted On Approve| ClientRecord
    SentEntry["SentReminderEntry (channel, deliveryStatus, sentAt)"] -->|Audit Trail For| ClientRecord
    SettingsObj["Settings (theme, activeYear, templates, openwaUrl)"] -->|Formats Messages For| SentEntry
```

---

## 2. Packaging Pipelines (`Windows x64`, `Windows 7 ia32`, `Android`)

```mermaid
flowchart TD
    Src["Source Code (src/, electron/, OpenWA/, App Icon/)"] --> BuildWeb["npm run build:web (tsc + vite build + copy-icons.cjs)"]

    BuildWeb -->|Target: Windows 10/11 x64| Swap64["swap-electron-main.cjs modern (electron/main.cjs)"]
    Swap64 --> PackOWA64["npm run build:openwa -> build/OpenWA.zip"]
    PackOWA64 --> Exe64["electron-builder --win -> Shreenath Auto Setup 5.8.1-x64.exe"]

    BuildWeb -->|Target: Windows 7 32-bit| Swap7["swap-electron-main.cjs win7 (electron/main-win7.cjs)"]
    Swap7 --> PackOWA7["npm run build:openwa-win7 -> build/OpenWA-win7.zip"]
    PackOWA7 --> Exe7["electron-builder --config electron-builder-win7.json -> Shreenath Auto Setup 5.8.1-ia32-win7.exe"]
    Exe7 --> RestoreMain["Restore package.json main -> electron/main.cjs"]

    BuildWeb -->|Target: Android Mobile| CapSync["npx cap sync android (Sync dist/ + Launcher Icons)"]
    CapSync --> GradleAPK["Gradle assembleRelease -> Signed APK (versionCode 65, v5.8.1)"]
```

---

## 3. Offline Resilience & Reconnect Flow

```mermaid
flowchart TD
    Start["App Boot"] --> Hydrate["Read Instant Cache From localStorage"]
    Hydrate --> Net{"Online and Firebase Connected?"}
    Net -->|No - Offline Mode| LocalOps["Allow Full Local Record CRUD + Queue Edits"]
    LocalOps -->|Network Restored Event| CloudReconcile["Reconcile & Push Delta Shards to Firestore"]
    Net -->|Yes - Online| CloudReconcile
    CloudReconcile --> WakeAuto["Wake useAutoReminders & Check Ready OpenWA"]
    WakeAuto --> SafeSend["Resume Queued Sends Without Duplicate Messages"]
```

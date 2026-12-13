# Shreenath Auto (v5.8.0) — Complete System Architecture, DFDs, Code Metrics & Release Guide

This folder organizes the complete end-to-end architecture, Data Flow Diagrams (DFDs), subsystem workflows, verified source line counts, Indian market development pricing, and GitHub auto-update publishing workflow for **Shreenath Auto v5.8.0**.

> [!NOTE]
> Every document below includes **both** standard IDE-safe single-line Mermaid flowcharts (`Ctrl+Shift+V` / Preview / GitHub) **and** plain Unicode structure diagrams (`┌───┐ ──► ┌───┐`) so you can inspect every flow cleanly inside any code editor tab or preview pane.

---

## Document & Diagram Index

| # | Document | Covers | Link |
| :-: | :--- | :--- | :--- |
| **01** | **System Architecture & Platforms** | Multi-platform containers (`Win10/11 x64`, `Win7 ia32`, `Android`), Electron Preload IPC bridge, Capacitor plugins | [01-System-Architecture-And-Platforms.md](./01-System-Architecture-And-Platforms.md) |
| **02** | **Data Flow Diagrams (DFD L0–L2)** | DFD Level 0 Context, Level 1 Core Processes (`P1–P7`), Level 2 PDF Intake & Reminder Dispatch flows | [02-Data-Flow-Diagrams-DFD.md](./02-Data-Flow-Diagrams-DFD.md) |
| **03** | **Cloud Sync, DB Model & Sharding** | Dual-Branch Isolation (`Jamkandorna` / `Dhoraji`), `400`-record Firestore Shards (`YearData`, `__trash__`, `BranchLedger`), Security Rules | [03-Cloud-Sync-Database-And-Sharding.md](./03-Cloud-Sync-Database-And-Sharding.md) |
| **04** | **Smart Policy PDF Scanner Flow** | Folder watcher & Web handle, `pdfjs-dist` multi-insurer parser, Renewal matcher, Mobile & Desktop approval | [04-Smart-Policy-PDF-Scanner-Flow.md](./04-Smart-Policy-PDF-Scanner-Flow.md) |
| **05** | **OpenWA & Windows 7 Native Engine** | Zero-config startup (`:2785`), Chrome/Edge lookup, Win7 Node 16 Web-API shims & Browser Host, QR session safety | [05-OpenWA-And-Windows7-Engine-Flow.md](./05-OpenWA-And-Windows7-Engine-Flow.md) |
| **06** | **Notifications & Auto-Reminder Flow** | Expiry buckets, Pending Fees 30/24-day rule, Web-Lock queue, `5–10s` pacing, Contact check & Call follow-up states | [06-Notifications-And-Auto-Reminder-Flow.md](./06-Notifications-And-Auto-Reminder-Flow.md) |
| **07** | **UI Navigation, Dialogs & Guided Tour** | Desktop vs Mobile navigation, frame-ready modal transitions, smooth scroll, and Gujarati Live Tour | [07-UI-Navigation-Motion-And-Tour-Flow.md](./07-UI-Navigation-Motion-And-Tour-Flow.md) |
| **08** | **Backup, Export & Auto-Updater Flow** | Daily 5:00 PM Rolling Backup (7-day pruning), JSON Restore, PDF Exports, GitHub Updater & 7-day grace enforcement | [08-Backup-Export-And-Auto-Update-Flow.md](./08-Backup-Export-And-Auto-Update-Flow.md) |
| **09** | **Codebase Metrics & Indian Pricing** | Exact measured file & line counts across all modules + Complete Indian market pricing estimate (INR ₹) | [09-Codebase-Line-Count-And-Indian-Pricing.md](./09-Codebase-Line-Count-And-Indian-Pricing.md) |
| **10** | **Domain Models, Builds & Recovery** | TypeScript data contracts (Records, Partial Payments, 30-Day Trash, Branch Ledger), packaging pipelines & offline recovery | [10-Build-Release-And-Type-Model.md](./10-Build-Release-And-Type-Model.md) |
| **11** | **GitHub Release & Auto-Update Guide** | Exact step-by-step instructions to publish `v5.8.0` on GitHub so earlier PCs & Android apps auto-update cleanly | [11-GitHub-Release-And-Update-Guide.md](./11-GitHub-Release-And-Update-Guide.md) |

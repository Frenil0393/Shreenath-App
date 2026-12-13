# 02 — Data Flow Diagrams (DFD Level 0, Level 1 & Level 2)

Visual Data Flow Diagrams showing how client data, partial payments, 30-day Trash recovery, scanned PDFs, branch ledger hisab, reminder queues, backups, and software updates flow through **Shreenath Auto v5.8.1**.

---

## 1. DFD Level 0 — System Context Diagram

```text
┌───────────────────┐   Record CRUD, Templates     ┌─────────────────────────┐
│   Office Staff    │ ───────────────────────────► │                         │
│ (PC & Android)    │ ◄─────────────────────────── │                         │
└───────────────────┘   Metrics, Alerts, Previews  │                         │
                                                   │     0.0 Shreenath       │   WhatsApp / SMS    ┌───────────────────┐
┌───────────────────┐   Raw Insurance Policy PDFs  │      Auto System        │ ──────────────────► │     Customers     │
│ Local PDF Folder  │ ───────────────────────────► │                         │ ◄────────────────── │ (Vehicle Owners)  │
└───────────────────┘                              │  [Win x64 / Win7 / APK] │   Delivery Status   └───────────────────┘
                                                   │                         │
┌───────────────────┐   Sharded Branch Sync        │                         │   5 PM Daily JSON   ┌───────────────────┐
│ Firebase Cloud    │ ◄──────────────────────────► │                         │ ──────────────────► │  Local Documents  │
└───────────────────┘                              └────────────┬────────────┘   + PDF Exports     └───────────────────┘
                                                                │ ▲
                                        Release Check & Stream  │ │  GitHub Latest Assets
                                                                ▼ │
                                                   ┌─────────────────────────┐
                                                   │    GitHub Releases      │
                                                   └─────────────────────────┘
```

```mermaid
flowchart TD
    Staff["0.1 Office Staff (PC and Mobile)"]
    PDFFolder["0.2 Local Year PDF Folder"]
    Firebase["0.3 Firebase Auth and Firestore"]
    Customers["0.4 Vehicle Owners (WhatsApp and SMS)"]
    LocalFS["0.5 Documents Backup and D: Exports"]
    GitHub["0.6 GitHub Releases API"]

    System["0.0 Shreenath Auto Application System"]

    Staff -->|Record Inputs, Templates, Branch Selection| System
    System -->|Metrics, Due Alerts, Previews, PDFs| Staff
    PDFFolder -->|Raw Policy PDF Bytes| System
    System <-->|Branch-Isolated Records, Pending, Sent Logs| Firebase
    System -->|Formatted Gujarati Messages and Contact Checks| Customers
    Customers -->|Delivery and Existence Status| System
    System -->|Daily 5 PM JSON Backup and Reports| LocalFS
    LocalFS -->|Manual JSON Restore Input| System
    GitHub -->|Release Version JSON and Setup Assets| System
```

---

## 2. DFD Level 1 — Core Application Processes (`P1–P7`)

```mermaid
flowchart TD
    Staff["Office Staff"]
    PDFFolder["Local Year PDF Folder"]
    Cloud["Firebase Firestore"]
    OpenWA["OpenWA :2785 or Mobile Apps"]
    Disk["Documents/Shreenath Auto"]
    GitHub["GitHub Releases"]

    subgraph Stores["Client & Cloud Data Stores"]
        D1["D1: Client YearData & 30-Day Trash"]
        D2["D2: Sent Reminders & Dispatch Ledger"]
        D3["D3: Pending Policy Drafts"]
        D4["D4: Settings, Templates & Branch Ledger"]
    end

    subgraph Processes["Core System Processes"]
        P1["P1: Records, Payments & Trash Recovery"]
        P2["P2: Expiry Evaluator & Urgency Grouping"]
        P3["P3: Queued Auto/Manual Dispatcher"]
        P4["P4: PDF Folder Watcher & Local Links"]
        P5["P5: Sharded Cloud Sync Manager"]
        P6["P6: 5 PM Auto-Backup & PDF Exporter"]
        P7["P7: Release Auto-Updater"]
    end

    Staff <-->|Add, Edit, Pay, Delete, Restore| P1
    P1 <--> D1
    P1 --> D4

    D1 -->|All Working Year Records| P2
    D2 -->|Handled and Suppressed Keys| P2
    P2 -->|Active Due Items| Staff
    P2 -->|Auto and Manual Candidates| P3

    D4 -->|Templates and OpenWA Config| P3
    P3 <-->|Locks and Outcomes| D2
    P3 -->|Verify Contact and Send Text| OpenWA

    PDFFolder -->|New Policy PDFs| P4
    D1 -->|Existing Vehicle Lookup| P4
    P4 -->|Extracted Draft + Match Flag| D3
    Staff -->|Add 10-Digit Mobile and Approve| P4
    P4 -->|Promote to Record| D1

    D1 <--> P5
    D2 <--> P5
    D3 <--> P5
    P5 <-->|Sharded Sync| Cloud

    D1 --> P6
    D4 --> P6
    P6 -->|Rolling 7-Day JSON and Reports| Disk

    GitHub -->|Version and Installer Stream| P7
    P7 -->|Prompt and Install Setup| Staff
```

---

## 3. DFD Level 2 — Smart Policy PDF Intake (`P4`)

```mermaid
flowchart TD
    Event["Folder Watcher Event or Manual Scan"] --> P41["4.1 Filter Unscanned Filenames (localStorage)"]
    P41 -->|PDF Bytes| P42["4.2 Extract Positioned Text Lines (pdfjs-dist)"]
    P42 -->|Normalized Schedule| P43["4.3 Detect Insurer, Vehicle, Model, Name, Expiry"]
    D1["D1: Existing YearData"] --> P44["4.4 Match Renewal Vehicle and Previous Owner"]
    P43 --> P44
    P44 -->|Stage Draft| D3["D3: Pending Insurance Store (Firestore)"]
    D3 <-->|Real-Time Sync| Review["Desktop and Mobile Pending View"]
    Review -->|Enter 10-Digit Mobile and Click Approve| P45["4.5 Create ClientRecord and Clear Pending Draft"]
    P45 --> D1
```

---

## 4. DFD Level 2 — Automated Reminder Dispatch Pipeline (`P3`)

```mermaid
flowchart TD
    Candidate["Expiring Notification Candidate"] --> P31["3.1 Dedupe Against Sent History and Ledger"]
    D2["D2: Sent History & Dispatch Ledger"] --> P31
    P31 -->|Eligible| P32["3.2 Acquire Web Lock and 5-10s Pacing Delay"]
    P32 --> P33["3.3 Render Gujarati Template and Branch Signature"]
    P33 --> P34["3.4 OpenWA Contact Check (/contacts/check)"]
    P34 -->|exists == false| NoWA["Record failed_no_whatsapp -> Route to Call List"]
    P34 -->|exists == true| P35["3.5 OpenWA Send Text (/messages/send-text)"]
    P35 -->|HTTP 200 OK| Success["Save success Entry -> Dismiss from Due List"]
    P35 -->|HTTP 4xx / Network Fail| Retry["Save failed_error -> Eligible for Retry after 2m"]
    P35 -->|HTTP 5xx / Lost Response| Hold["Set deliveryUncertain -> Hold Against Duplicate Send"]
```

> [!NOTE]
> Every DFD process executes locally in the client/Electron layer with automatic recovery when offline; Firestore acts strictly as a branch-isolated sync hub.

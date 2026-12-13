# 03 — Cloud Sync, Database Model & Firestore Sharding

How Shreenath Auto isolates **Jamkandorna** and **Dhoraji** branches cleanly in Firebase Firestore and prevents the `1 MiB` document limit from ever blocking growth (`src/types.ts`, `firestore.rules`, `src/services/firestoreShards.ts`, `src/hooks/useYearDataSync.ts`).

---

## 1. Domain Data Structure

```text
Branch ("jamkandorna" | "dhoraji")
 ├── Client YearData (/sharedYearData/{branch})
 │     ├── Manifest Document (yearsSummary, totalRecords, trashCount, chunkIds)
 │     └── chunks/{chunkId} (up to 400 ClientRecords or TrashRecordItems per shard)
 │           ├── Year chunks ({year}__{n})
 │           │     ├── vehicleNumber, clientName, phoneNumber
 │           │     ├── insurance?    (expiryDate, insuranceCompany, vehicleDetails, notes, notified)
 │           │     ├── puc?          (expiryDate, vehicleDetails, notes, notified)
 │           │     ├── fitness?      (expiryDate, vehicleDetails, notes, notified)
 │           │     ├── registration? (expiryDate, vehicleDetails, notes, notified)
 │           │     └── pending?      (expiryDate, amount, originalAmount?, payments[]?, notified)
 │           └── Trash chunks (__trash____{n}): 30-day TrashRecordItem undo recovery
 │
 ├── Pending Policy Intake (/sharedPendingInsurance/{branch})
 │     ├── Manifest Document
 │     └── chunks/{chunkId} (PendingInsuranceRecord drafts)
 │
 ├── Sent Reminder History (/sharedSentReminders/{branch})
 │     └── 100 recent entries + 60-day rolling log + active dispatch claims
 │
 └── Mutual Branch Ledger (/sharedBranchLedger/primary)
       ├── Manifest Document (kind: "branchLedger", totalEntries, chunkIds)
       └── chunks/{chunkId} (BranchLedgerEntry items: entry date + optional settledDate)
```

```mermaid
flowchart TD
    Branch["Active Branch (jamkandorna or dhoraji)"]
    YearDoc["YearData Collection (ClientRecords + __trash__ 30-Day Undo)"]
    Record["ClientRecord (vehicleNumber, clientName, phoneNumber)"]
    Categories["Category Sub-Objects (insurance, puc, fitness, registration, pending + payments)"]
    Pending["PendingInsuranceRecord (Scanned PDF Drafts Awaiting Mobile No.)"]
    Sent["SentReminderEntry (channel, deliveryStatus, deliveryUncertain, sentAt)"]
    Ledger["BranchLedgerEntry (Jamkandorna <-> Dhoraji entry + settledDate)"]

    Branch -->|Isolates| YearDoc
    Branch -->|Isolates| Pending
    Branch -->|Isolates| Sent
    Branch -->|Participates In| Ledger
    YearDoc -->|Contains Arrays Of| Record
    Record -->|Holds Up To 5 Optional| Categories
    Pending -->|Promoted On Approve| Record
    Record -->|Generates Dispatches Logged In| Sent
```

---

## 2. Branch Security Gate (`firestore.rules`)

```mermaid
flowchart TD
    Req["Firestore Read, Write or Shard Delete"] --> AuthCheck{"Authenticated & Non-Anonymous?"}
    AuthCheck -->|No| Deny["403 Permission Denied"]
    AuthCheck -->|Yes| NsCheck{"Namespace in primary, jamkandorna, dhoraji?"}
    NsCheck -->|No| Deny
    NsCheck -->|Yes| RootDelCheck{"Root Delete Attempted?"}
    RootDelCheck -->|Yes| Deny
    RootDelCheck -->|No| SchemaCheck{"Valid Payload Bounds? (chunkId 1-80, list <= 400 / 100)"}
    SchemaCheck -->|No| Deny
    SchemaCheck -->|Yes| Allow["Allow Read / Write / Chunk Delete"]
```

---

## 3. `400`-Record Differential Sharding Sync Sequence

```mermaid
sequenceDiagram
    autonumber
    participant User as Office Staff
    participant Hook as useYearDataSync.ts
    participant Cache as localStorage Cache
    participant Auth as firebaseAuth.ts
    participant Shards as firestoreShards.ts
    participant DB as Firestore Cloud

    User->>Hook: Switch Branch or Boot App
    Hook->>Cache: Load clientYearData_{branch} immediately (0ms UI render)
    Hook->>Auth: ensureSharedUser()
    Auth-->>Hook: Authenticated Token Ready
    Hook->>DB: subscribeToRemoteYearData(branchId)
    DB-->>Hook: Remote Manifest + Chunk Snapshot
    Hook->>Hook: canonicalizeYearData() & computeYearDataHash()
    Note over Hook: Updates UI and localStorage only if remote hash differs from local

    User->>Hook: Add, Edit or Delete ClientRecord
    Hook->>Cache: Persist update locally immediately
    Hook->>Shards: Split records into chunks (CHUNK_RECORD_LIMIT = 400)
    Shards->>Shards: Compute FNV-1a hashString() per chunk
    Shards->>DB: WriteBatch only for modified chunks + updated manifest
    DB-->>Hook: Confirm sync timestamp & online state
```

> [!NOTE]
> Even with **5,000+ vehicle records**, FNV-1a chunk hashing ensures editing 1 client record rewrites **only 1 shard chunk + manifest**, keeping Firestore bandwidth low and staying well below the 1 MiB single-document ceiling.

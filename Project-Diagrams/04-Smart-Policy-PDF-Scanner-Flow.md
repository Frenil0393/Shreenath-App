# 04 — Smart Policy PDF Scanner & Cross-Device Approval Flow

Complete pipeline explaining how policy PDFs dropped into a branch folder on PC are watched, parsed locally via `pdfjs-dist` (`src/utils/pdfInsuranceParser.ts`), matched against existing vehicle renewals (`src/utils/renewalMatcher.ts`), and approved into Client Records from either Desktop or Mobile.

---

## 1. System Workflow Overview

```text
Desktop PC Folder (e.g., D:\Policies\2026-2027)
   │  New .pdf detected (Electron fs watcher OR Web DirectoryHandle)
   ▼
pdfFolderWatcher.ts ──► Skip if already in pdf_scanned_files_{branch}_{year}
   │  ArrayBuffer (PDF stays 100% local; never uploaded to cloud)
   ▼
pdfInsuranceParser.ts (pdfjs-dist coordinate + regex engine)
   ├── Company     : Go Digit, Bajaj, ICICI, HDFC, Tata AIG, SBI, Royal Sundaram...
   ├── Vehicle No. : Validated against Indian state codes (GJ, MH, RJ...)
   ├── Model Name  : Honda City, Activa 6G, Brezza ZXi (ignores placeholder "Variant")
   ├── Client Name : Cleaned insured name (strips MR./MRS. and address suffixes)
   └── Expiry Date : Normalized YYYY-MM-DD + Policy Number
   │
   ▼
renewalMatcher.ts ──► Matches existing Vehicle across YearData?
   ├── Yes ──► Pre-fills existing phoneNumber + sets autoMatchedFromYear
   │           (Flags previousOwnerWarning if owner name differs!)
   └── No  ──► Leaves phoneNumber empty for staff review
   │
   ▼
pendingInsuranceRemote.ts (Firestore Shards per branch)
   │
   ├──► Desktop Pending View  (enter 10-digit phone -> Approve / Approve All)
   └──► Mobile Pending View   (instant cloud sync -> Approve on Android)
```

```mermaid
flowchart TD
    subgraph Ingestion["1. Local Folder Acquisition"]
        Env{"Running Inside Electron Desktop?"}
        WinWatch["Electron OS Watcher (pdf-intake:start-watcher)"]
        WebHandle["Web IndexedDB Directory Handle Scan"]
        DedupeFile{"Filename Already in Scanned History?"}

        Env -->|Yes| WinWatch
        Env -->|No| WebHandle
        WinWatch --> DedupeFile
        WebHandle --> DedupeFile
        DedupeFile -->|Yes| SkipFile["Ignore Already Scanned PDF"]
        DedupeFile -->|No| ReadBytes["Read PDF File Buffer"]
    end

    subgraph ParserEngine["2. Local PDF Extraction (pdfjs-dist)"]
        ExtractText["Extract Y/X Positioned Lines"]
        MatchCo["Identify Insurer (KNOWN_INSURANCE_COMPANIES)"]
        ParseFields["Parse Vehicle No, Model Details, Client Name, Policy No, Expiry"]
        ReadBytes --> ExtractText
        ExtractText --> MatchCo
        MatchCo --> ParseFields
    end

    subgraph RenewalCheck["3. Renewal Matcher & Staging"]
        Lookup["Compare Vehicle Against All YearData Records"]
        FoundOld{"Existing Vehicle Match Found?"}
        PrefillPhone["Pre-fill Existing Mobile & Set autoMatchedFromYear"]
        OwnerDiff{"Owner Name Changed?"}
        WarnOwner["Attach previousOwnerWarning Alert"]
        PushCloud["Push Lightweight Metadata to Firestore Pending Shards"]

        ParseFields --> Lookup
        Lookup --> FoundOld
        FoundOld -->|No| PushCloud
        FoundOld -->|Yes| PrefillPhone
        PrefillPhone --> OwnerDiff
        OwnerDiff -->|Yes| WarnOwner
        OwnerDiff -->|No| PushCloud
        WarnOwner --> PushCloud
    end

    subgraph Approval["4. Cross-Device Review & Promotion"]
        PendingUI["Desktop Pending View & Mobile Pending Tab"]
        EnterPhone["Staff Verifies Details & Enters 10-Digit Mobile"]
        Promote["Promote to Active ClientRecord & Delete Pending Draft"]

        PushCloud <--> PendingUI
        PendingUI --> EnterPhone
        EnterPhone --> Promote
    end
```

### Desktop Local Policy PDF Linking (`localPdfLinks.ts`, Zero Cloud Storage)
- Approved/auto-approved policies and manually attached local PDFs (`Attach PDF` / `Match PDFs`) map strictly on the Windows PC in `shreenath_local_pdf_links_v1` + `shreenath_scanned_pdf_index_v1`.
- Searching a client/vehicle/policy in Desktop `RecordsView` exposes a direct **`View PDF`** action opening `DesktopPdfPreviewModal` (`pdfjs-dist` zoomable viewer + Explorer reveal / system PDF launch).

---

## 2. Branch Isolation & Deduplication Rules

1. **Branch Lock**: Folder paths are stored under `shreenath_pdf_folder_{branchId}_{year}` — switching branches never scans local folders into the wrong office branch.
2. **Duplicate Guard**: `getScannedFiles(branchId, year)` avoids re-parsing the same PDF file unless manually reset, and approved renewals update or create active year records cleanly.

> [!NOTE]
> **Zero PDF Files Uploaded:** Only extracted structured metadata (`~400 bytes` JSON per policy) is synced via Firestore — keeping cloud storage fast and lightweight even across thousands of PDFs.

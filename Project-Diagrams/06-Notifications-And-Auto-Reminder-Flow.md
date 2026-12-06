# 06 — Notifications, Expiry Computation & Auto-Reminder Flow

Visual mechanics of urgency bucketing (`src/utils/notifications.ts`), duplicate protection (`src/utils/reminderState.ts`), Web-Lock queuing (`src/services/reminderQueue.ts`), and automated dispatch scheduling (`src/hooks/useAutoReminders.ts`).

---

## 1. Expiry Computation & Pending Grace Flow

```text
YearData Records ──► Exclude notified=true or missing expiryDate
   │
   ├──► [Insurance / PUC / Fitness / Registration]
   │        diffDays <= leadDays (3/7/15/30d, default 7)
   │        <0: expired | 0: today | 1: tomorrow | 2: in2days | 3..leadDays: inweek
   │
   └──► [Pending Fees (pending)]
            30-Day Grace + Day-24 Trigger:
            diffDays > -24  ──► Skip (not due yet)
            diffDays <= -24 ──► Shift days = diffDays + 30  ──► Classify into same buckets
   │
   ▼
Normalize reminderKey(vehicleNumber, type, expiryDate) -> Cross-Year Duplicate Guard
```

```mermaid
flowchart TD
    Scan["Scan All YearData Records"] --> CheckNotified{"notified == true or missing date?"}
    CheckNotified -->|Yes| SkipRecord["Exclude From Due Notifications"]
    CheckNotified -->|No| CalcDiff["diffDays = ceil(expiryDate - today)"]
    CalcDiff --> TypeCheck{"Is recordType == pending?"}

    TypeCheck -->|Yes - Pending Fee| GraceCheck{"diffDays > -24 (Under 24d overdue)?"}
    GraceCheck -->|Yes| SkipRecord
    GraceCheck -->|No - 24+ days overdue| AdjustDays["adjustedDays = diffDays + 30"]
    AdjustDays --> BucketGate

    TypeCheck -->|No - Vehicle Document| BucketGate{"Classify adjustedDays"}
    BucketGate -->|"< 0"| BExp["expired"]
    BucketGate -->|"== 0"| BTod["today"]
    BucketGate -->|"== 1"| BTom["tomorrow"]
    BucketGate -->|"== 2"| B2D["in2days"]
    BucketGate -->|"3 to leadDays"| BWk["inweek"]
    BucketGate -->|"> leadDays"| SkipRecord

    BExp --> DedupeKey["Normalize reminderKey(vehicleNumber, type, expiryDate)"]
    BTod --> DedupeKey
    BTom --> DedupeKey
    B2D --> DedupeKey
    BWk --> DedupeKey
```

---

## 2. Automated Dispatch Queue & Anti-Duplicate Safeguards

```mermaid
sequenceDiagram
    autonumber
    participant Auto as useAutoReminders
    participant Sched as reminderScheduler.ts
    participant Queue as reminderQueue.ts
    participant Lock as Web Locks & Local Ledger
    participant WA as whatsappAutomate.ts
    participant DB as Firestore Sent History

    Auto->>Sched: Wake on Enable / Focus / Online / Sync
    Sched->>Auto: Filter dispatchCandidates(..., 'auto')
    loop Each Due Candidate
        Auto->>Queue: dispatchReminder(candidate)
        Queue->>Lock: Acquire 'shreenath-reminder-dispatch' Lock
        Queue->>Queue: Wait 5,000-10,000ms Random Pacing Delay
        Queue->>WA: sendAutomatedWhatsApp(phoneWithCode, message)
        alt Number Absent on WhatsApp (exists == false)
            WA-->>Queue: failed_no_whatsapp
            Queue-->>Auto: Show Call Needed Toast (Never Retries Auto)
        else HTTP 5xx / Response Uncertain
            WA-->>Queue: failed_error + deliveryUncertain = true
            Queue-->>Lock: Hold Key to Prevent Double WhatsApp
        else Delivered Successfully (HTTP 200)
            WA-->>Queue: success
            Queue->>DB: Save Sent Entry & Dismiss From Due List
        end
    end
```

> [!NOTE]
> Mobile users tap **WhatsApp (`wa.me`)** or **SMS (`sms:`)** directly and are logged accurately with `deliveryStatus = 'opened'` (`Opened in app`), while desktop OpenWA verifies real delivery status.

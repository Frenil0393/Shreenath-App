# 05 — Embedded OpenWA & Windows 7 (32-bit) Native Engine Flow

Architecture explaining how **Shreenath Auto v5.5.0** automatically provisions OpenWA (`http://localhost:2785`), resolves system Chromium browsers, and natively supports both **Windows 10/11 (x64)** and **Windows 7 (32-bit `ia32`)**.

---

## 1. Zero-Config Startup & Windows 7 Shim Pipeline

```text
App Launch (main.cjs [Win10/11]  OR  main-win7.cjs [Win7 32-bit])
   │
   ├──► 1. DeviceAPIManager.resolveOpenWAKey() -> Zero manual config needed
   ├──► 2. extractOpenWAArchiveAsync() -> Atomic tar/AdmZip staging extraction
   ├──► 3. openwa-health.cjs -> Verify BOTH /api/health AND / HTML dashboard
   ├──► 4. resolvePuppeteerExecutablePath() -> Finds Chrome / Edge / Brave
   │
   ├── [If Windows 10/11 x64 (Electron 33 / Node 20)] ────────────────┐
   │    Fork electron/openwa-runner.cjs on port 2785                 │
   │     └── Injects markAsUncloneable (undici 8) & archiver ESM hook│
   │                                                                 │
   └── [If Windows 7 32-bit ia32 (Electron 22 / Node 16)] ───────────┤
        Fork electron/win7-openwa-runner.cjs                        │
         ├── Injects Web API polyfills: stream/web, Blob, File,     │
         │   DOMException, MessageChannel, structuredClone,         │
         │   crypto.webcrypto, AbortSignal.timeout, undici fetch    │
         └── Spawns win7-browser-host.cjs (--openwa-browser)        │
             with pinned WhatsApp Web version (2.3000.x-alpha)      │
                                                                    ▼
        OpenWAPage.tsx polls GET /api/health ──► Loads Live OpenWA Dashboard
```

```mermaid
flowchart TD
    Boot["Electron Startup (main.cjs or main-win7.cjs)"] --> KeyGen["resolveOpenWAKey() via DeviceAPIManager"]
    KeyGen --> HealthGate["Check Existing :2785 Has Both /api/health & HTML /"]
    HealthGate --> Unpack["extractOpenWAArchiveAsync() Atomic Staging Unpack"]
    Unpack --> FindChrome["resolvePuppeteerExecutablePath() (Chrome -> Edge -> Brave)"]
    FindChrome --> RuntimeCheck{"Legacy Runtime? (Windows 7 or ia32 or Electron <= 22)"}

    RuntimeCheck -->|No - Windows 10/11 x64| DirectSpawn["Fork electron/openwa-runner.cjs via utilityProcess (:2785)"]
    RuntimeCheck -->|Yes - Windows 7 32-bit| ForkShim["Fork win7-openwa-runner.cjs"]

    subgraph Win7Layer["Windows 7 Compatibility Layer"]
        Shims["Install Node 16 Web API Polyfills (Blob, File, crypto, fetch, streams)"]
        Host["Launch win7-browser-host.cjs Dedicated Browser Process"]
        Shims --> Host
    end

    ForkShim --> Shims
    DirectSpawn --> HealthPoll["OpenWAPage Polls http://localhost:2785/api/health"]
    Host --> HealthPoll
    HealthPoll -->|200 OK| Dashboard["Render Embedded OpenWA Dashboard & QR Pairing"]
```

---

## 2. Session Safety & Account Protection (`openwaConnection.ts`)

```mermaid
flowchart TD
    CheckConn["testWhatsAppConnection / sendAutomatedWhatsApp"] --> IsLocal{"Server URL is localhost?"}
    IsLocal -->|Yes| LocalCreds["Attach Auto-Provisioned Electron IPC API Key"]
    IsLocal -->|No - Remote URL| RemoteCreds["Preserve Configured Remote API Key & Session Strictly"]

    LocalCreds --> GetSessions["GET /sessions"]
    RemoteCreds --> GetSessions

    GetSessions --> MatchSaved{"Saved sessionId Matches Active ID or Name?"}
    MatchSaved -->|Yes| IsReady{"Session Status is READY?"}
    MatchSaved -->|No| CheckRecover{"Is Local AND Exactly 1 Ready Session Exists?"}

    CheckRecover -->|Yes| AutoRecover["Auto-Recover Single Stale Local Session"]
    CheckRecover -->|No| BlockMulti["Return Unlinked Error (Never Guesses Between Accounts)"]

    AutoRecover --> ReadyState["Connection Confirmed Ready"]
    IsReady -->|Yes| ReadyState
    IsReady -->|No| WaitQR["Needs QR Scan in OpenWA Tab"]
```

> [!NOTE]
> Once scanned in the **OpenWA** tab, session credentials persist locally across app restarts and software updates — preventing unexpected WhatsApp logouts.

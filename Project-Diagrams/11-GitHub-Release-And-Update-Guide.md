# 11 — How to Publish v5.5.0 on GitHub So Earlier Apps Auto-Update

Exact guide explaining how your installed **v5.4.5 / v5.4.0 / v5.0.0** apps (Windows 10/11 `x64`, Windows 7 `32-bit`, and Android `.apk`) check GitHub, match their platform installer automatically, and upgrade cleanly to **v5.5.0**.

---

## 1. How In-App Auto-Update Works Inside Installed Apps

Look at [`src/services/appUpdateService.ts`](../src/services/appUpdateService.ts):
1. When an earlier installed version opens (or the user checks Settings), it queries GitHub's public API:
   `https://api.github.com/repos/Frenil0393/Shreenath-App/releases/latest`
2. It reads `tag_name` (for example `v5.5.0`), strips the leading `v`, and compares `"5.5.0"` against `CURRENT_APP_VERSION` via `compareSemver()`.
3. Because `"5.5.0"` is newer, it inspects the release's **attached files (`release.assets`)** using `selectDesktopUpdateAsset()`:
   - **Android Phones (`com.shreenath.auto`)**: Automatically picks the **`.apk`** asset!
   - **Windows 7 (`32-bit` PC)**: Looks for `.exe` containing `win7` and/or `ia32` (for example **`Shreenath Auto Setup 5.5.0-ia32-win7.exe`**).
   - **Windows 10 / 11 (`64-bit` PC)**: Looks for `.exe` containing `x64` and NOT `win7` (for example **`Shreenath Auto Setup 5.5.0-x64.exe`**).
4. Once downloaded via real-time progress bar:
   - **Desktop PC** invokes `ipcRenderer.invoke('app:install-update')` -> gracefully shuts down OpenWA -> writes the `.exe` -> launches the installer -> closes the old app cleanly. *(Your OpenWA WhatsApp session, client data, and settings stay intact in AppData / Cloud!)*
   - **Android** downloads / opens the `.apk` package installer cleanly to upgrade (`applicationId "com.shreenath.auto"`, `versionCode 61` > prior builds, signed with the same release keystore).

---

## 2. Auto-Update Flow Diagram

```text
Installed App (PC Win10 / Win7 / Android < v5.5.0)
   │  Fetches /repos/Frenil0393/Shreenath-App/releases/latest
   ▼
GitHub Release (Tag: v5.5.0 — Published, NOT Draft/Pre-release)
   ├── Asset 1: Shreenath Auto Setup 5.5.0-x64.exe       ──► Picked by Win10/11 64-bit
   ├── Asset 2: Shreenath Auto Setup 5.5.0-ia32-win7.exe ──► Picked by Win7 32-bit
   └── Asset 3: Shreenath-Auto-v5.5.0.apk                ──► Picked by Android APK
   │
   ▼
Download With Progress -> Graceful OpenWA Stop -> In-Place Upgrade -> Launch v5.5.0
```

```mermaid
flowchart TD
    Prev["Installed App (Win64, Win7 32-bit, or Android)"] -->|GET releases/latest| GHApi["GitHub Release Tag: v5.5.0"]
    GHApi -->|"5.5.0 > current"| AssetRouter{"Match Platform Asset"}
    AssetRouter -->|Windows 10/11 x64| Pick64["Asset with x64 and .exe"]
    AssetRouter -->|Windows 7 32-bit| PickW7["Asset with win7 + ia32 and .exe"]
    AssetRouter -->|Android Phone| PickAPK["Asset ending with .apk"]

    Pick64 --> Download["Stream Download in UpdateModal"]
    PickW7 --> Download
    PickAPK --> Download

    Download -->|Desktop| ExecSetup["Stop OpenWA -> Run Installer -> Quit Old App"]
    Download -->|Android| InstallAPK["Prompt Android Package Installer Upgrade (versionCode 61)"]
```

---

## 3. Exact Step-by-Step Guide to Post `v5.5.0` on GitHub

1. **Make sure your GitHub repository `Frenil0393/Shreenath-App` is Public** (Note: `appUpdateService.ts` calls GitHub `/releases/latest` unauthenticated — if the repo is Private, GitHub returns `404` and installed devices won't see the update!).
2. Open your repository in browser:
   `https://github.com/Frenil0393/Shreenath-App/releases/new`
3. **Tag & Title:**
   - Click **Choose a tag** -> type **`v5.5.0`** -> click **Create new tag: v5.5.0 on publish** (target branch: **`main`**).
   - **Release title:** `Shreenath Auto v5.5.0 — Settings Customizations, Smooth Scroll, Templates Verification & Win7 OpenWA Fixes`
   - Write short Gujarati/English release notes describing the update (users see these notes right inside the Update Popup!), including:
     - New Settings options: Text size (`Default` / `Large`), Desktop compact/expanded Sidebar layout, Startup page & default category, customizable `3/7/15/30d` reminder lead window, custom Desktop backup schedule/retention/folder, and draft-verified Message Templates & Branch Signatures
     - Unified smooth trackpad & mouse scrolling on Desktop + critically damped Live Tour spotlight resize/maximize tracking
     - 8 system-themed Android Home Screen Widgets with demo picker previews & portrait-locked layout
     - Windows 7 & 11 OpenWA session persistence (`LocalAuth` flush on exit/shutdown) and PDF parser fixes
4. **Attach All 3 Exact Built Files (CRITICAL NAMING RULES!):**
   Drag and drop these exact 3 built binaries into **Attach binaries**:
   1. **`Shreenath Auto Setup 5.5.0-x64.exe`** *(must contain `x64` and end with `.exe`, must NOT contain `win7`)*
   2. **`Shreenath Auto Setup 5.5.0-ia32-win7.exe`** *(must contain `win7` and `ia32`, end with `.exe`)*
   3. **`Shreenath-Auto-v5.5.0.apk`** *(signed release `.apk` using `shreenath-auto-release-key.keystore`, must end with `.apk`)*
   > [!IMPORTANT]
   > Also check whether you want to upload the `.blockmap` files? Only the **`.exe`** and **`.apk`** files are needed for our in-app `appUpdateService.ts` updater (never upload debug APKs alongside the release `.apk`, because `appUpdateService.ts` picks the `.apk` loop asset cleanly when there is one canonical release `.apk`!).
5. **Release Options:**
   - **UNCHECK** `Set as a pre-release` (keep unchecked — `/releases/latest` ignores pre-releases!).
   - **CHECK** `Set as the latest release`.
   - Click green **Publish release**!
6. **Verify Instantly:**
   - Open any earlier PC or Android device -> click **Check for Updates** in Settings (or wait past the 15-minute GitHub cache window if just checked) -> the **Update Available (`5.5.0`)** modal appears automatically!
   - If the user taps **Later**, they get **7 days grace** before mandatory update prompts kick in.

> [!NOTE]
> **Critical Android Upgrade Rule:** Always sign every Android release `.apk` with the **exact same keystore** (`shreenath-auto-release-key.keystore`) and bump `versionCode` strictly higher (for example `50` -> `56` -> `60` -> **`61`**). If signed with a debug key instead of the release keystore, Android refuses to install over the previous release app without uninstalling first!

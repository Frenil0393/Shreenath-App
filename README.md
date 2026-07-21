# શ્રીનાથ ઑટો (Shreenath Auto)

વાહન વીમો, PUC, ફિટનેસ, રજિસ્ટ્રેશન અને બાકી ચુકવણીનું સંચાલન કરવા માટેની મોબાઇલ અને ડેસ્કટોપ એપ્લિકેશન

---

## ✨ Features (મુખ્ય વિશેષતાઓ)

* **૫ વિભાગો:** વીમો (Insurance), PUC, ફિટનેસ (Fitness), રજિસ્ટ્રેશન (Registration), બાકી ચુકવણી (Pending Fees)
* **OpenWA Desktop API & SMS Integration:** સીધા કમ્પ્યુટર અથવા સ્માર્ટફોનથી ગ્રાહકોને વન-ક્લિક રીમાઇન્ડર્સ મોકલો (OpenWA Rest API falling back to browser-based `wa.me` links).
* **Customizable Templates:** તમારા પોતાના ગ્રાહક સંદેશાઓ, સિગ્નેચર અને ટેમ્પલેટ્સને કસ્ટમાઇઝ કરો.
* **Dark/Light Mode:** આંખોને આરામદાયક થીમ્સ (લાઇટ મોડ, ડાર્ક મોડ, સિસ્ટમ ડિફોલ્ટ).
* **Gujarati Tutorial:** એપ્લિકેશન વાપરવા માટે સરળ ગુજરાતી માર્ગદર્શન.
* **Apple-Inspired Design:** SF Pro ફોન્ટ્સ, iOS 18 કલર પેલેટ, સ્મૂધ એનિમેશન અને ગ્લાસમોર્ફિઝમ ઇન્ટરફેસ.
* **Auto Sync:** Firestore મારફતે મલ્ટિ-ડિવાઇસ ક્લાયન્ટ ડેટા ઑટો-અપડેટ અને સિન્ક્રોનાઇઝ રાખો.

---

## 🚀 Prerequisites & Installation (પૂર્વજરૂરિયાતો અને ઇન્સ્ટોલેશન)

### Prerequisites (પૂર્વજરૂરિયાતો)
* **Node.js** (Windows 10/11 builds require Node.js 22+ for backend packaging; Windows 7 requires Node.js 16+)
* **Android SDK / Android Studio** (For building the Android APK)
* **Java Development Kit (JDK 17)**

### Installation Steps (ઇન્સ્ટોલેશન પગલાં)
1. Install root dependencies:
   ```bash
   npm install
   ```
2. Install OpenWA engine dependencies:
   ```bash
   cd OpenWA
   npm install
   ```
3. Setup Environment Configuration:
   ```bash
   cd ..
   cp .env.example .env
   ```
   * Open `.env` and enter your Firestore database configurations and shared credentials.

---

## 🔐 Secure API Key Setup (સુરક્ષિત API કી સેટઅપ)

The desktop app requires an API key to securely communicate with the OpenWA WhatsApp backend.

### Option A: Environment Variable (Recommended for Production)
Open PowerShell as **Administrator** and run:
```powershell
setx OPENWA_API_KEY "your-api-key-here"
```
*Note: Restart your terminal and application to load the newly set variable.*

### Option B: Local Secure Config File
Create the config file manually in the user AppData directory:
* **Path:** `%APPDATA%\ShreenathAuto\config\.config`
* **Contents:**
```json
{
  "openwa_key": "your-api-key-here"
}
```
*The app automatically secures this file with restricted `0o600` permissions (owner read/write only).*

---

## 🪟 Building Windows Installers (ડેસ્કટોપ બિલ્ડ)

We build separate installers to support both modern and legacy operating systems:

### 1. Windows 10 & 11 (Modern Build)
Uses **Electron 33** (modern APIs, `utilityProcess.fork` backend launcher).
```bash
npm run build:desktop
```
* **Output:** `release/Shreenath Auto Setup 4.0.0.exe` (Universal), `release/Shreenath Auto Setup 4.0.0-x64.exe` (64-bit).

### 2. Windows 7 (Legacy 32-bit Office PC Build)
Uses **Electron 22** (highest version natively supporting Windows 7, `child_process.fork` launcher).
```bash
npm run build:desktop-win7
```
* **Output:** `release/Shreenath Auto Setup 4.0.0-ia32-win7.exe` (Standalone 32-bit for Windows 7 Office PC).

### Key Upgrades & Optimizations:
* **Max Compression**: Bundles have maximum LZMA2/solid compression enabled, reducing files by ~55% (32-bit win7 setup is only ~207 MB).
* **In-place Upgrade Overwrites**: Running a newer version installer will overwrite/upgrade the app in place without requiring manual uninstalls.
* **Auto-Pruned Packages**: Excludes NestJS CLI/testing devDependencies dynamically from the bundled OpenWA archive to save space.

---

## 📱 Building Android Signed Release APK (મોબાઇલ બિલ્ડ)

The Android app runs on **Capacitor 6** and is compatible down to **Android 10**.

### Compiling and Syncing:
1. Sync React Web assets to the native Android environment:
   ```bash
   npm run build
   npx cap sync android
   ```
2. Build the signed release APK using Gradle:
   ```bash
   cd android
   .\gradlew assembleRelease
   ```
* **Signed Release APK Output:** `android/app/build/outputs/apk/release/app-release.apk`
* It compiles a signed release package signed with the embedded production key `shreenath-auto-release-key.keystore`.

---

## 💾 Storage & Firebase Data Sync (ડેટા સંગ્રહ અને સિન્ક્રોનાઇઝેશન)

1. **Firestore Database**: All client entries are saved globally on Firestore.
2. **Offline Mode**: Local storage caches records on the device, allowing full offline usage. Once an internet connection is established, it automatically syncs local edits to Firestore.
3. **Shared Logins**: Log in with the same credentials on multiple office computers and smartphones to access the client registry simultaneously.

---

## 🛠️ System Architecture & Verification (સિસ્ટમ આર્કિટેક્ચર અને વેરિફિકેશન)

```
┌─────────────────────────────────────────────┐
│          Shreenath Auto Application          │
├─────────────────────────────────────────────┤
│  Electron Main Process (main.cjs / main-win7.cjs)
│  ├─ SecureConfig Module
│  │  ├─ getOpenWAKey() - Secure API key loader
│  │  ├─ verifyAppIntegrity() - Checks files (dist/, index.html)
│  │  ├─ verifyOpenWAZip() - Validates OpenWA archive header/size
│  │  └─ verifyOpenWAServer() - HTTP endpoint health verification
│  │
│  ├─ OpenWA Backend (Node.js REST API Process)
│  │  └─ REST API listening on port 2785
│  │
│  └─ Log System
│     └─ %APPDATA%\ShreenathAuto\logs\openwa.log
└─────────────────────────────────────────────┘
```

### Self-Health Verification Process:
1. **Integrity Check**: On launch, the main Electron thread verifies that web assets exist (`dist/`, `index.html`, `icon.ico`).
2. **ZIP Verification**: Checks the header magic bytes (`PK\x03\x04`) and file size of `OpenWA.zip` to ensure there is no package corruption.
3. **Backend Health Check**: App queries `GET http://localhost:2785/health` with retries on startup to confirm the REST API gateway is fully functional.

---

## 🐛 Troubleshooting & Logging Guide (મુશ્કેલીનિવારણ)

### Viewing the Logs:
All process activities, startup messages, and debug streams are written to:
* **Windows**: `%APPDATA%\ShreenathAuto\logs\openwa.log`
* **Note**: The log file is automatically cleared on every new launch (`log file truncation`) to keep file sizes low and simplify debugging.

### Common Issues & Solutions:
* **"API Key Not Configured"**:
  Ensure you ran the `setx OPENWA_API_KEY "your-key"` command in Administrator Command Prompt and restarted the app.
* **"OpenWA Server Failed Health Check"**:
  Make sure port `2785` is not occupied by another program:
  ```powershell
  netstat -ano | findstr :2785
  ```
* **"App Won't Start on Windows 7"**:
  Make sure you installed **Visual C++ 2015-2022 Redistributable** on the user's PC. Older Windows 7 systems lack core runtime DLLs required by Node/Electron.
* **"Old Version upgrade fails"**:
  Simply close the running application and run the new installer. The installer automatically overwrites the old app. If it throws a lock error, terminate processes manually:
  ```powershell
  taskkill /f /im "Shreenath Auto.exe" /im node.exe
  ```

---

## 📝 App Usage & Templates (વપરાશ માર્ગદર્શિકા)

### Adding Records
1. Go to **Client Record** page.
2. Select target category (Insurance, PUC, Fitness, Registration, Pending).
3. Fill out Client Name, Vehicle Number, Phone, and Expiry Date.
4. Click **Save Record**.

### Reminders & Auto-Notification Removal
* Expiring records (expiring in 0-7 days) will list on the **Active Notifications** page.
* When you click the WhatsApp button, the app dispatches the message via the OpenWA rest client.
* **Successful Sends**: If a message is sent successfully, the system automatically removes the item from the **Active Notifications** list and adds it to the **Sent Reminders** registry.

### Message Placeholders:
Modify templates in Settings using these variables:
* `[Client Name]` - Client's name
* `[Vehicle Number]` - Vehicle number
* `[Expiry Date]` - Document expiry date
* `[Amount]` - Outstanding fees amount (For pending section)
* `[Signature]` - Custom signature

---

## 📞 Support & Contacts (સંપર્ક અને સપોર્ટ)

**શ્રીનાથ ઑટો એડવાઇઝર્સ (Shreenath Auto Advisers)**
* **મોબાઇલ:** 9825866262
* **મોબાઇલ:** 9925466261

---
Copyright © 2026 Shreenath Auto Advisers. All rights reserved.  
Made with ❤️ in Gujarat.

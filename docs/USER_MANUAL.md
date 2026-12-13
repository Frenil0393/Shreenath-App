# Shreenath Auto — User Manual (Desktop & Android)

Complete operational manual for **Shreenath Auto** (`v5.8.0` feature set) covering **Jamkandorna (`જામકંડોરણા`)** and **Dhoraji (`ધોરાજી`)** branch workflows across Windows 10/11 (64-bit), Windows 7 (32-bit), and Android.

---

## 1. Getting Started & Branch Selection

1. **Install the App:**
   - **Windows 10 / 11 (64-bit):** Run `Shreenath Auto Setup <version>-x64.exe`.
   - **Windows 7 (32-bit):** Run `Shreenath Auto Setup <version>-ia32-win7.exe` (ensure Google Chrome or Microsoft Edge and x86 VC++ Redistributable are installed).
   - **Android Mobile:** Install `Shreenath-Auto-v<version>.apk`.
2. **Select Active Branch:**
   - Go to **Settings -> Office branch** and choose **Jamkandorna** or **Dhoraji**.
   - Client records, working years, local PDF watch folders, due notifications, and WhatsApp branch signatures remain completely separate per branch.
3. **Database Sync Status:**
   - Check the badge in the top bar or **Settings -> Account & sync**.
   - Changes save locally first (works offline) and sync automatically to Firebase Firestore when internet is available. Use **Sync** or **Refresh** in Settings whenever you want a manual check.

---

## 2. Managing Client Records (5 Categories)

Open **Client records** (`Alt + 2` on Desktop) and switch categories from the left sidebar (`Desktop`) or bottom bar (`Mobile`):

1. **Insurance (`વીમો`):** Vehicle No., Client Name, 10-digit Mobile, Vehicle Details, Insurance Company, Expiry Date, Notes, and Desktop Local Policy PDF link.
2. **PUC (`PUC`):** Vehicle No., Client Name, Mobile, Vehicle Details, Expiry Date, Notes.
3. **Fitness (`ફિટનેસ`):** Vehicle No., Client Name, Mobile, Vehicle Details, Expiry Date, Notes.
4. **Registration (`રજીસ્ટ્રેશન`):** Vehicle No., Client Name, Mobile, Vehicle Details, Expiry Date, Notes.
5. **Pending Due (`બાકી રકમ`):** Vehicle No., Client Name, Mobile, Pending Balance Amount (`₹`), Due Date (Today or earlier), and itemized payment history.

### Daily Record Actions
- **Add Record:** Press `Ctrl + N` / **New record** on Desktop, or tap **`+`** on Mobile.
- **Edit Record:** Click any row on Desktop or tap a record row on Mobile.
- **Quick Preview (Mobile):** Press and hold any row on Mobile to open the record details popup.
- **Search:** Press `Ctrl + F` / `Ctrl + K` on Desktop or use the bottom search box on Mobile. Search matches vehicle numbers, client names, phone numbers, notes, policy details, and linked local PDF filenames.

---

## 3. Partial Payments (`જમા / બાકી`) & WhatsApp Receipts

When a Pending Due client pays part or all of their balance:

1. In the **Pending Due** category, click/tap the green **`₹`** (**Receive payment**) button on the client row (or open the Edit form and select **Receive payment (જમા)**).
2. Enter the **Received amount (`₹`)** or use quick-fill buttons (**`50%`** / **`100%`**).
3. Select the **Payment date** (defaults to Today) and **Payment mode** (**Cash**, **UPI**, or **Bank**).
4. Optional: Turn on **Send WhatsApp payment receipt (`રસીદ`)** if the client has a valid 10-digit phone number to send a formatted payment/balance confirmation directly.
5. Review the live remaining balance shown at the bottom and tap **Save / Record payment**:
   - **Partial Payment:** Subtracts the paid amount from the remaining balance and logs the entry (amount, date, mode) inside the Edit view, row subtitle, and PDF exports.
   - **Full Settlement (`₹0` left):** Marks the pending balance cleared and moves the settled record cleanly into **Recently Deleted (`Settled` tag)** with 30-day recovery.
   - **Mistake Recovery:** Inside the Edit form under **Payment history**, use **Undo** beside any recorded payment entry to add that amount back to the due balance.

---

## 4. Recently Deleted (`Trash` — 30-Day Recovery)

Deleted client records, deleted working years, and settled `₹0` pending dues are retained safely for **30 days** before automatic permanent removal:

1. **Instant Undo Banner:** Immediately after deleting a record, an **Undo** banner appears for 6.5 seconds for one-click recovery.
2. **Trash Browser:**
   - **Desktop:** Click **`Trash (N)`** in the Client Records toolbar or open **Settings -> Data & reports -> Recently deleted**.
   - **Mobile:** Open **Settings -> Data & backups -> Recently deleted**.
3. **Actions Inside Recently Deleted:**
   - Search by vehicle number, client name, phone, year, or category (or filter by *Record Deleted*, *Settled Pending*, *Year Deleted* on Desktop).
   - Click/tap **Restore** on a single item or **Restore All** to move everything back into its working year.
   - Click the trash icon or **Empty Trash** (with confirmation) to remove items permanently immediately.

---

## 5. Desktop Local Policy PDF Linking & Auto-Scanner

1. **Link a Working Year Folder (Settings -> Working years):** Click **Link Folder** beside any year (e.g., `2026`).
2. **Automatic Policy Extraction (`Pending policies`):** Dropping new policy PDFs into that folder automatically extracts vehicle number, model, owner name, insurer, policy number, and expiry date via local `pdfjs-dist` parsing. Existing vehicles pre-fill phone numbers from prior years.
3. **Approve to Client Records:** Enter/verify the 10-digit mobile number and click **Approve** (or **Approve All**). On Desktop, the approved record automatically retains a local link to the PDF file on your PC (files are never uploaded to Firebase).
4. **Match Existing PDFs (`Match PDFs`):** In Desktop Client Records (`Insurance` tab), click **`Match PDFs`** to link PDF files already sitting in your year folder directly to matching client records.
5. **View Linked PDFs:** Click the **`PDF`** icon on a client row to preview pages inside the app, open in your default PDF reader, or reveal in Windows Explorer.

---

## 6. Branch Ledger (`બ્રાન્ચ હિસાબ` — Jamkandorna ↔ Dhoraji)

Tracks inter-branch money transfers and mutual settlements:

1. **Live Net Balance Card:**
   - Positive (`+₹`): **Jamkandorna takes from Dhoraji**
   - Negative (`-₹`): **Dhoraji takes from Jamkandorna**
   - `₹0`: **All Hisab Settled (`ચુકતે`)**
2. **Add Entry:** Select **Who takes** (`Jamkandorna +` or `Dhoraji -`), enter **Amount (`₹`)**, choose **Entry Date** (defaults to Today), and write a brief **Reason / Note**.
3. **Settle Later With Separate Date:** When an older entry (e.g., Dec 9) is cleared on a later date (e.g., Dec 12), click **Settle** on the entry or **Settle Hisab** and choose the **Settled Date**. Both the original **Entry Date** and **Settled Date** are preserved in **All History**.
4. **Export PDF Statement:** Click the PDF button to export a clean A4 ledger report.

---

## 7. Automated WhatsApp (OpenWA) & SMS Reminders

### Notifications Center
- Records appear under **Due** when within your configured **Upcoming reminder window** (`3`, `7`, `15`, or `30` days — configured in **Settings**).
- Pending Due records begin alerting 24 days after their recorded due date.
- Sent or opened messages move to the **Sent** history tab.

### Desktop Embedded OpenWA (`Alt + 6`)
1. Open the **OpenWA** tab on Desktop. No manual server URL or API key setup is required.
2. Scan the WhatsApp QR code once from your phone's **Linked Devices** menu. Sessions remain saved in `%APPDATA%` across restarts and updates.
3. Turn **Auto Reminder** ON in the **Dashboard** (or click **Send all pending**) to queue automated WhatsApp messages with safe `5–10` second delays.
4. Contacts not registered on WhatsApp (`failed_no_whatsapp`) are placed cleanly in the **Follow-up Calls (`Calling List`)** panel so staff can call them manually.

### Message Templates & Branch Signatures
- Go to **Settings -> Customize Templates** (`Expand / Show Less`).
- Edit templates for all 5 categories using dynamic tags (`{clientName}`, `{vehicleNumber}`, `{expiryDate}`, `{amount}`, `{signature}`) and check the live preview before clicking **Save Changes**.

---

## 8. Settings, Backups, PDF Reports & Updates

- **Appearance & Workspace:** Switch between **Light**, **Dark**, or **System** theme; adjust **Text size** (`Default` / `Large`); choose Desktop startup sidebar width (`Expanded` / `Compact`), **Open on startup**, and **Default record category**.
- **Daily Auto-Backup (Desktop):** Saves `shreenath-auto-backup-YYYY-MM-DD.json` automatically at your scheduled time (default `5:00 PM`) into your chosen folder (default `Documents/Shreenath Auto`) and prunes older snapshots (`3 / 7 / 14 / 30` days).
- **Manual Backup & Restore:** Export both branches + Trash + Branch Ledger into a single `.json` file anytime, and restore selectively from Settings.
- **Category PDF Reports:** Export branded A4 printouts (`શ્રીનાથ ઓટો એડવાઇઝર્સ`) for any category or **All Records**, filtered by working year.
- **Software Updates:** Open **Settings -> Check for updates** to download and install the matching Windows `x64` setup, Windows 7 `ia32` setup, or signed Android `.apk`.

---

## 9. Desktop Keyboard Shortcuts & In-App Guide

Press **`F1`** anytime on Desktop (or open **App Guide / Help** in Settings on PC or Android) for the interactive Gujarati guide and Live Tour.

| Shortcut | Action |
| --- | --- |
| `Ctrl + N` | New client record |
| `Ctrl + S` / `Ctrl + Enter` | Save active form |
| `Ctrl + F` / `Ctrl + K` | Focus search |
| `Alt + 1–6` | Switch main section (`Dashboard`, `Records`, `Messages`, `Pending`, `Branch Ledger`, `OpenWA`) |
| `Alt + Shift + 1–5` | Switch record category (`Insurance`, `PUC`, `Fitness`, `Registration`, `Pending`) |
| `Ctrl + B` | Collapse / expand Desktop sidebar |
| `Ctrl + ,` | Open / close Settings |
| `F1` | Open Gujarati Help Guide |
| `Esc` | Close active modal (asks before discarding unsaved edits) |

---

## 10. Support

- **Technical Support:** `+91 98245 66262`
- **Jamkandorna Branch:** `+91 98258 66262` · `+91 99254 66261`
- **Dhoraji Branch:** `+91 90995 61439`

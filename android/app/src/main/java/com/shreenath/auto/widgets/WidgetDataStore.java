package com.shreenath.auto.widgets;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Persists and loads live Shreenath Auto widget snapshots, widget theme preferences,
 * local in-place Mark Settled toggles, and sync queue payloads back to the React app.
 */
public final class WidgetDataStore {
    private static final String PREFS_NAME = "shreenath_widget_prefs";
    private static final String KEY_SNAPSHOT_JSON = "widget_snapshot_json";
    private static final String KEY_SETTLED_REMINDERS = "widget_settled_reminders";
    private static final String KEY_SETTLED_FEES = "widget_settled_fees";
    private static final double MS_PER_DAY = 86400000.0;

    private WidgetDataStore() {
    }

    public static String reminderKey(String vehicleNumber, String recordType, String expiryDate) {
        String plate = vehicleNumber != null ? vehicleNumber.replaceAll("\\s+", "").toUpperCase(Locale.US) : "";
        String type = recordType != null ? recordType.trim() : "";
        String exp = expiryDate != null && expiryDate.length() >= 10 ? expiryDate.substring(0, 10) : (expiryDate != null ? expiryDate : "");
        return plate + "::" + type + "::" + exp;
    }

    public static synchronized void saveSnapshot(Context context, String json) {
        if (context == null || json == null || json.trim().isEmpty()) {
            return;
        }
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();
        editor.putString(KEY_SNAPSHOT_JSON, json);

        try {
            JSONObject root = new JSONObject(json);
            pruneSettledCaches(prefs, editor, root);
        } catch (Exception ignored) {
        }
        editor.commit();
    }

    public static String getWidgetTheme(Context context) {
        return WidgetTheme.resolveSystemKey(context);
    }

    /**
     * Toggles a due reminder row as settled in-place on Android widgets.
     */
    public static synchronized void toggleSettleReminder(
        Context context,
        String key,
        String vehicleNumber,
        String recordType,
        String expiryDate,
        String clientName
    ) {
        if (context == null || key == null || key.trim().isEmpty()) return;
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject map = loadJsonObject(prefs.getString(KEY_SETTLED_REMINDERS, "{}"));
        if (map.has(key)) {
            map.remove(key);
        } else {
            try {
                JSONObject entry = new JSONObject();
                entry.put("key", key);
                entry.put("vehicleNumber", vehicleNumber != null ? vehicleNumber : "");
                entry.put("recordType", recordType != null ? recordType : "");
                entry.put("expiryDate", expiryDate != null ? expiryDate : "");
                entry.put("clientName", clientName != null ? clientName : "");
                entry.put("settledAt", System.currentTimeMillis());
                map.put(key, entry);
            } catch (Exception ignored) {
            }
        }
        prefs.edit().putString(KEY_SETTLED_REMINDERS, map.toString()).commit();
    }

    /**
     * Toggles a pending fee collection row as settled in-place on Android widgets.
     */
    public static synchronized void toggleSettleFee(
        Context context,
        String recordId,
        String vehicleNumber,
        String clientName
    ) {
        if (context == null || recordId == null || recordId.trim().isEmpty()) return;
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject map = loadJsonObject(prefs.getString(KEY_SETTLED_FEES, "{}"));
        if (map.has(recordId)) {
            map.remove(recordId);
        } else {
            try {
                JSONObject entry = new JSONObject();
                entry.put("id", recordId);
                entry.put("vehicleNumber", vehicleNumber != null ? vehicleNumber : "");
                entry.put("clientName", clientName != null ? clientName : "");
                entry.put("settledAt", System.currentTimeMillis());
                map.put(recordId, entry);
            } catch (Exception ignored) {
            }
        }
        prefs.edit().putString(KEY_SETTLED_FEES, map.toString()).commit();
    }

    /**
     * Consumes and clears pending settlements queued from home screen widget ✓ taps
     * so the React app can persist notified=true and settle pending fees into cloud storage.
     */
    public static synchronized String consumePendingActionsJson(Context context) {
        if (context == null) return "";
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject remMap = loadJsonObject(prefs.getString(KEY_SETTLED_REMINDERS, "{}"));
        JSONObject feeMap = loadJsonObject(prefs.getString(KEY_SETTLED_FEES, "{}"));

        if (remMap.length() == 0 && feeMap.length() == 0) {
            return "";
        }

        JSONObject payload = new JSONObject();
        try {
            JSONArray remArr = new JSONArray();
            Iterator<String> rKeys = remMap.keys();
            while (rKeys.hasNext()) {
                remArr.put(remMap.optJSONObject(rKeys.next()));
            }
            JSONArray feeArr = new JSONArray();
            Iterator<String> fKeys = feeMap.keys();
            while (fKeys.hasNext()) {
                feeArr.put(feeMap.optJSONObject(fKeys.next()));
            }
            payload.put("settledReminders", remArr);
            payload.put("settledFees", feeArr);
        } catch (Exception ignored) {
            return "";
        }

        prefs.edit()
            .remove(KEY_SETTLED_REMINDERS)
            .remove(KEY_SETTLED_FEES)
            .commit();
        return payload.toString();
    }

    private static void pruneSettledCaches(
        SharedPreferences prefs,
        SharedPreferences.Editor editor,
        JSONObject incomingRoot
    ) {
        try {
            JSONObject remMap = loadJsonObject(prefs.getString(KEY_SETTLED_REMINDERS, "{}"));
            if (remMap.length() > 0) {
                Set<String> activeKeys = new HashSet<>();
                JSONObject expiries = incomingRoot.optJSONObject("expiries");
                JSONArray items = expiries != null ? expiries.optJSONArray("items") : null;
                if (items != null) {
                    for (int i = 0; i < items.length(); i++) {
                        JSONObject item = items.optJSONObject(i);
                        if (item == null) continue;
                        activeKeys.add(reminderKey(
                            item.optString("vehicleNumber", ""),
                            item.optString("recordType", ""),
                            item.optString("expiryDate", "")
                        ));
                    }
                }
                List<String> toRemove = new ArrayList<>();
                Iterator<String> it = remMap.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    if (!activeKeys.contains(k)) toRemove.add(k);
                }
                for (String k : toRemove) remMap.remove(k);
                editor.putString(KEY_SETTLED_REMINDERS, remMap.toString());
            }

            JSONObject feeMap = loadJsonObject(prefs.getString(KEY_SETTLED_FEES, "{}"));
            if (feeMap.length() > 0) {
                Set<String> activeFeeIds = new HashSet<>();
                JSONObject fees = incomingRoot.optJSONObject("pendingFees");
                JSONArray items = fees != null ? fees.optJSONArray("items") : null;
                if (items != null) {
                    for (int i = 0; i < items.length(); i++) {
                        JSONObject item = items.optJSONObject(i);
                        if (item != null) activeFeeIds.add(item.optString("id", ""));
                    }
                }
                List<String> toRemove = new ArrayList<>();
                Iterator<String> it = feeMap.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    if (!activeFeeIds.contains(k)) toRemove.add(k);
                }
                for (String k : toRemove) feeMap.remove(k);
                editor.putString(KEY_SETTLED_FEES, feeMap.toString());
            }
        } catch (Exception ignored) {
        }
    }

    private static JSONObject loadJsonObject(String raw) {
        if (raw == null || raw.trim().isEmpty()) return new JSONObject();
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static synchronized Snapshot loadSnapshot(Context context) {
        String systemTheme = WidgetTheme.resolveSystemKey(context);
        if (context == null) {
            return Snapshot.demoPreview(systemTheme);
        }
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_SNAPSHOT_JSON, null);
        if (raw == null || raw.trim().isEmpty()) {
            return Snapshot.demoPreview(systemTheme);
        }
        JSONObject settledReminders = loadJsonObject(prefs.getString(KEY_SETTLED_REMINDERS, "{}"));
        JSONObject settledFees = loadJsonObject(prefs.getString(KEY_SETTLED_FEES, "{}"));
        return parseAndRollDates(raw, systemTheme, settledReminders, settledFees);
    }

    private static Snapshot parseAndRollDates(
        String raw,
        String systemTheme,
        JSONObject settledReminders,
        JSONObject settledFees
    ) {
        Snapshot snapshot = new Snapshot();
        snapshot.hasSynced = true;
        snapshot.widgetTheme = WidgetTheme.normalize(systemTheme);
        try {
            JSONObject root = new JSONObject(raw);
            snapshot.branchId = root.optString("branchId", "jamkandorna");
            snapshot.branchLabel = root.optString("branchLabel", "Jamkandorna");
            snapshot.activeYear = root.optString("activeYear", "");
            snapshot.totalRecords = root.optInt("totalRecords", 0);
            snapshot.urgentCategory = root.optString("urgentCategory", "insurance");

            JSONObject cats = root.optJSONObject("categories");
            if (cats != null) {
                snapshot.catInsurance = cats.optInt("insurance", 0);
                snapshot.catPuc = cats.optInt("puc", 0);
                snapshot.catFitness = cats.optInt("fitness", 0);
                snapshot.catRegistration = cats.optInt("registration", 0);
                snapshot.catPending = cats.optInt("pending", 0);
            }

            JSONObject fees = root.optJSONObject("pendingFees");
            if (fees != null) {
                int rawCount = fees.optInt("count", 0);
                int rawOverdue = fees.optInt("overdueCount", 0);
                snapshot.pendingFeesPartialPaidCount = fees.optInt("partialPaidCount", 0);
                double rawAmount = fees.optDouble("amount", 0.0);
                int settledCount = 0;
                int settledOverdue = 0;
                double settledSum = 0.0;

                JSONArray fItems = fees.optJSONArray("items");
                if (fItems != null) {
                    long todayMidnight = getTodayMidnightMs();
                    SimpleDateFormat parser = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
                    parser.setLenient(false);
                    for (int i = 0; i < fItems.length(); i++) {
                        JSONObject item = fItems.optJSONObject(i);
                        if (item == null) continue;
                        PendingFeeItem f = new PendingFeeItem();
                        f.id = item.optString("id", String.valueOf(i));
                        f.vehicleNumber = item.optString("vehicleNumber", "");
                        f.clientName = item.optString("clientName", "Client");
                        f.phoneNumber = item.optString("phoneNumber", "");
                        f.amount = item.optString("amount", "");
                        f.numericAmount = parseNumericAmount(f.amount);
                        f.formattedAmount = item.optString("formattedAmount", "₹0");
                        f.paidAmount = item.optString("paidAmount", "");
                        f.hasPartialHistory = item.optBoolean("hasPartialHistory", false);
                        f.expiryDate = item.optString("expiryDate", "");
                        int fallbackOverdue = item.optInt("daysOverdue", 0);
                        f.daysOverdue = (f.expiryDate != null && f.expiryDate.trim().length() >= 10)
                            ? -recalculateDays(parser, todayMidnight, f.expiryDate, -fallbackOverdue)
                            : fallbackOverdue;
                        f.waUrl = item.optString("waUrl", "");
                        f.waWebUrl = item.optString("waWebUrl", "");
                        f.settled = settledFees.has(f.id);
                        if (f.settled) {
                            settledCount++;
                            settledSum += f.numericAmount;
                            if (f.daysOverdue > 0) settledOverdue++;
                        }
                        snapshot.pendingFeeItems.add(f);
                    }
                }

                snapshot.pendingFeesCount = Math.max(0, rawCount - settledCount);
                snapshot.pendingFeesOverdueCount = Math.max(0, rawOverdue - settledOverdue);
                double remAmount = Math.max(0.0, rawAmount - settledSum);
                snapshot.pendingFeesFormatted = formatIndianRupees(remAmount);
                snapshot.pendingFeesCompact = formatCompactRupees(remAmount);
            }

            JSONObject policies = root.optJSONObject("pendingPolicies");
            if (policies != null) {
                snapshot.pendingPolicyCount = policies.optInt("count", 0);
                snapshot.pendingPolicyWithPhone = policies.optInt("withPhoneCount", 0);
                snapshot.pendingPolicyMissingPhone = policies.optInt("missingPhoneCount", 0);
                JSONArray pItems = policies.optJSONArray("items");
                if (pItems != null) {
                    for (int i = 0; i < pItems.length(); i++) {
                        JSONObject item = pItems.optJSONObject(i);
                        if (item == null) continue;
                        PendingPolicyItem p = new PendingPolicyItem();
                        p.id = item.optString("id", "");
                        p.vehicleNumber = item.optString("vehicleNumber", "");
                        p.clientName = item.optString("clientName", "Client");
                        p.insuranceCompany = item.optString("insuranceCompany", "Insurance");
                        p.expiryDate = item.optString("expiryDate", "");
                        p.phoneNumber = item.optString("phoneNumber", "");
                        p.hasPhone = item.optBoolean("hasPhone", false);
                        snapshot.pendingPolicyItems.add(p);
                    }
                }
            }

            JSONObject ledger = root.optJSONObject("branchLedger");
            if (ledger != null) {
                snapshot.ledgerNetBalance = ledger.optDouble("netBalance", 0.0);
                snapshot.ledgerFormattedNet = ledger.optString("formattedNetBalance", "₹0");
                snapshot.ledgerCompactNet = ledger.optString("compactNetBalance", "₹0");
                snapshot.ledgerOpenCount = ledger.optInt("openCount", 0);
                snapshot.ledgerSettledCount = ledger.optInt("settledCount", 0);
                JSONArray lItems = ledger.optJSONArray("items");
                if (lItems != null) {
                    for (int i = 0; i < lItems.length(); i++) {
                        JSONObject item = lItems.optJSONObject(i);
                        if (item == null) continue;
                        LedgerItem l = new LedgerItem();
                        l.id = item.optString("id", String.valueOf(i));
                        l.date = item.optString("date", "");
                        l.direction = item.optString("direction", "jamkandorna_receives");
                        l.amount = item.optDouble("amount", 0.0);
                        l.formattedAmount = item.optString("formattedAmount", "₹0");
                        l.note = item.optString("note", "");
                        l.settledDate = item.optString("settledDate", "");
                        l.isSettled = item.optBoolean("isSettled", false);
                        snapshot.ledgerItems.add(l);
                    }
                }
            }

            JSONObject trash = root.optJSONObject("trash");
            if (trash != null) {
                snapshot.trashCount = trash.optInt("count", 0);
                snapshot.trashSettledCount = trash.optInt("settledPendingCount", 0);
                snapshot.trashLatestVehicle = trash.optString("latestVehicle", "");
                snapshot.trashLatestClient = trash.optString("latestClient", "");
                snapshot.trashLatestReason = trash.optString("latestReasonLabel", "");
                snapshot.trashNearestDaysLeft = trash.optInt("nearestDaysLeft", 30);
            }

            JSONObject expiries = root.optJSONObject("expiries");
            if (expiries != null) {
                snapshot.expiredCount = expiries.optInt("expiredCount", 0);
                snapshot.todayCount = expiries.optInt("todayCount", 0);
                snapshot.weekCount = expiries.optInt("weekCount", 0);
                snapshot.urgentCount = expiries.optInt("urgentCount", snapshot.expiredCount + snapshot.todayCount);
                snapshot.queueTotalCount = expiries.optInt(
                    "queueTotalCount",
                    snapshot.urgentCount + snapshot.weekCount
                );
                snapshot.allNotificationsCount = expiries.optInt(
                    "allNotificationsCount",
                    snapshot.queueTotalCount
                );

                JSONArray itemsArray = expiries.optJSONArray("items");
                if (itemsArray != null && itemsArray.length() > 0) {
                    long todayMidnight = getTodayMidnightMs();
                    SimpleDateFormat parser = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
                    parser.setLenient(false);

                    int calcExpired = 0;
                    int calcToday = 0;
                    int calcWeek = 0;

                    for (int i = 0; i < itemsArray.length(); i++) {
                        JSONObject item = itemsArray.optJSONObject(i);
                        if (item == null) continue;
                        ExpiryItem e = new ExpiryItem();
                        e.id = item.optString("id", String.valueOf(i));
                        e.vehicleNumber = item.optString("vehicleNumber", "");
                        e.clientName = item.optString("clientName", "Client");
                        e.phoneNumber = item.optString("phoneNumber", "");
                        e.recordType = item.optString("recordType", "insurance");
                        e.typeCode = item.optString("typeCode", "INS");
                        e.typeLabel = item.optString("typeLabel", "Insurance");
                        e.expiryDate = item.optString("expiryDate", "");
                        e.amount = item.optString("amount", "");
                        e.waUrl = item.optString("waUrl", "");
                        e.waWebUrl = item.optString("waWebUrl", "");
                        e.smsUrl = item.optString("smsUrl", "");
                        e.telUrl = item.optString("telUrl", "");
                        e.reminderKey = reminderKey(e.vehicleNumber, e.recordType, e.expiryDate);
                        e.settled = settledReminders.has(e.reminderKey);

                        int fallbackDays = item.optInt("daysUntilExpiry", 0);
                        int days = recalculateDays(parser, todayMidnight, e.expiryDate, fallbackDays);
                        e.daysUntilExpiry = days;

                        if ("pending".equals(e.recordType)) {
                            int shifted = days + 30;
                            e.effectiveUrgencyDays = shifted;
                            if (days <= -24 && !e.settled) {
                                if (shifted < 0) calcExpired++;
                                else if (shifted == 0) calcToday++;
                                else if (shifted <= 7) calcWeek++;
                            }
                        } else {
                            e.effectiveUrgencyDays = days;
                            if (!e.settled) {
                                if (days < 0) calcExpired++;
                                else if (days == 0) calcToday++;
                                else if (days <= 7) calcWeek++;
                            }
                        }
                        if (!"pending".equals(e.recordType) || days <= -24) {
                            snapshot.expiryItems.add(e);
                        }
                    }

                    Collections.sort(snapshot.expiryItems, new Comparator<ExpiryItem>() {
                        @Override
                        public int compare(ExpiryItem a, ExpiryItem b) {
                            return Integer.compare(a.effectiveUrgencyDays, b.effectiveUrgencyDays);
                        }
                    });

                    snapshot.expiredCount = calcExpired;
                    snapshot.todayCount = calcToday;
                    snapshot.weekCount = calcWeek;
                    snapshot.urgentCount = calcExpired + calcToday;
                    snapshot.queueTotalCount = snapshot.urgentCount + calcWeek;
                }
            }
        } catch (Exception ignored) {
            return Snapshot.empty();
        }
        return snapshot;
    }

    private static double parseNumericAmount(String raw) {
        if (raw == null) return 0.0;
        String cleaned = raw.replaceAll("[^0-9.-]", "");
        if (cleaned.isEmpty()) return 0.0;
        try {
            double parsed = Double.parseDouble(cleaned);
            return Double.isFinite(parsed) ? parsed : 0.0;
        } catch (Exception e) {
            return 0.0;
        }
    }

    private static String formatIndianRupees(double amount) {
        NumberFormat fmt = NumberFormat.getNumberInstance(new Locale("en", "IN"));
        fmt.setMaximumFractionDigits(0);
        return "₹" + fmt.format(Math.max(0, Math.round(amount)));
    }

    private static String formatCompactRupees(double amount) {
        if (amount >= 10000000.0) {
            return String.format(Locale.US, "₹%.1fCr", amount / 10000000.0).replace(".0Cr", "Cr");
        }
        if (amount >= 100000.0) {
            return String.format(Locale.US, "₹%.1fL", amount / 100000.0).replace(".0L", "L");
        }
        if (amount >= 1000.0) {
            return String.format(Locale.US, "₹%.1fK", amount / 1000.0).replace(".0K", "K");
        }
        return "₹" + Math.max(0, Math.round(amount));
    }

    private static long getTodayMidnightMs() {
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    private static int recalculateDays(
        SimpleDateFormat parser,
        long todayMidnightMs,
        String isoDate,
        int fallbackDays
    ) {
        if (isoDate == null || isoDate.trim().length() < 10) {
            return fallbackDays;
        }
        try {
            Date parsed = parser.parse(isoDate.trim().substring(0, 10));
            if (parsed == null) return fallbackDays;
            Calendar target = Calendar.getInstance();
            target.setTime(parsed);
            target.set(Calendar.HOUR_OF_DAY, 0);
            target.set(Calendar.MINUTE, 0);
            target.set(Calendar.SECOND, 0);
            target.set(Calendar.MILLISECOND, 0);
            long diff = target.getTimeInMillis() - todayMidnightMs;
            return (int) Math.round(diff / MS_PER_DAY);
        } catch (Exception e) {
            return fallbackDays;
        }
    }

    public static final class Snapshot {
        public boolean hasSynced = false;
        public boolean isDemoPreview = false;
        public String branchId = "jamkandorna";
        public String branchLabel = "Jamkandorna";
        public String activeYear = "";
        public String widgetTheme = WidgetTheme.LIGHT;
        public int totalRecords = 0;
        public String urgentCategory = "insurance";

        public int catInsurance = 0;
        public int catPuc = 0;
        public int catFitness = 0;
        public int catRegistration = 0;
        public int catPending = 0;

        public int expiredCount = 0;
        public int todayCount = 0;
        public int weekCount = 0;
        public int urgentCount = 0;
        public int queueTotalCount = 0;
        public int allNotificationsCount = 0;

        public int pendingFeesCount = 0;
        public int pendingFeesOverdueCount = 0;
        public int pendingFeesPartialPaidCount = 0;
        public String pendingFeesFormatted = "₹0";
        public String pendingFeesCompact = "₹0";

        public int pendingPolicyCount = 0;
        public int pendingPolicyWithPhone = 0;
        public int pendingPolicyMissingPhone = 0;

        public double ledgerNetBalance = 0.0;
        public String ledgerFormattedNet = "₹0";
        public String ledgerCompactNet = "₹0";
        public int ledgerOpenCount = 0;
        public int ledgerSettledCount = 0;

        public int trashCount = 0;
        public int trashSettledCount = 0;
        public String trashLatestVehicle = "";
        public String trashLatestClient = "";
        public String trashLatestReason = "";
        public int trashNearestDaysLeft = 30;

        public final List<ExpiryItem> expiryItems = new ArrayList<>();
        public final List<PendingPolicyItem> pendingPolicyItems = new ArrayList<>();
        public final List<PendingFeeItem> pendingFeeItems = new ArrayList<>();
        public final List<LedgerItem> ledgerItems = new ArrayList<>();

        public static Snapshot empty() {
            return new Snapshot();
        }

        public static Snapshot demoPreview(String themeKey) {
            Snapshot demo = new Snapshot();
            demo.hasSynced = false;
            demo.isDemoPreview = true;
            demo.widgetTheme = WidgetTheme.normalize(themeKey);
            demo.branchId = "jamkandorna";
            demo.branchLabel = "Jamkandorna (Demo)";
            demo.urgentCategory = "insurance";
            demo.expiredCount = 2;
            demo.todayCount = 3;
            demo.weekCount = 11;
            demo.urgentCount = 5;
            demo.queueTotalCount = 16;
            demo.allNotificationsCount = 16;

            demo.pendingPolicyCount = 4;
            demo.pendingPolicyWithPhone = 2;
            demo.pendingPolicyMissingPhone = 2;
            PendingPolicyItem pol = new PendingPolicyItem();
            pol.id = "demo-policy-1";
            pol.vehicleNumber = "GJ01KP4137";
            pol.clientName = "CHAVDA KANTIBHAI";
            pol.insuranceCompany = "Royal Sundaram";
            pol.expiryDate = "2027-04-18";
            pol.phoneNumber = "";
            pol.hasPhone = false;
            demo.pendingPolicyItems.add(pol);

            demo.pendingFeesCount = 14;
            demo.pendingFeesOverdueCount = 4;
            demo.pendingFeesPartialPaidCount = 4;
            demo.pendingFeesFormatted = "₹1,42,500";
            demo.pendingFeesCompact = "₹1.4L";

            demo.ledgerNetBalance = 6500.0;
            demo.ledgerFormattedNet = "+₹6,500";
            demo.ledgerCompactNet = "+₹6.5K";
            demo.ledgerOpenCount = 2;
            demo.ledgerSettledCount = 9;

            demo.trashCount = 3;
            demo.trashSettledCount = 2;
            demo.trashLatestVehicle = "GJ03AB4821";
            demo.trashLatestClient = "PATEL RAJESH";
            demo.trashLatestReason = "Settled ₹0";
            demo.trashNearestDaysLeft = 18;

            String[][] demoExpRows = {
                {"demo-e1", "GJ01KP4137", "CHAVDA KANTIBHAI", "insurance", "INS", "Insurance", "-2"},
                {"demo-e2", "GJ03AB4821", "PATEL RAJESH", "puc", "PUC", "PUC", "0"},
                {"demo-e3", "GJ13CC2966", "SOJITRA JASMIN", "fitness", "FIT", "Fitness", "3"},
                {"demo-e4", "GJ11CD9012", "DOSHI VIKRAM", "registration", "REG", "Passing", "5"},
            };
            for (String[] row : demoExpRows) {
                ExpiryItem e = new ExpiryItem();
                e.id = row[0];
                e.reminderKey = row[0];
                e.isDemo = true;
                e.settled = false;
                e.vehicleNumber = row[1];
                e.clientName = row[2];
                e.phoneNumber = "";
                e.recordType = row[3];
                e.typeCode = row[4];
                e.typeLabel = row[5];
                e.expiryDate = "";
                e.daysUntilExpiry = Integer.parseInt(row[6]);
                e.effectiveUrgencyDays = e.daysUntilExpiry;
                e.amount = "";
                e.waUrl = "";
                e.waWebUrl = "";
                e.smsUrl = "";
                e.telUrl = "";
                demo.expiryItems.add(e);
            }

            String[][] demoFeeRows = {
                {"demo-f1", "GJ01KP4137", "CHAVDA KANTIBHAI", "₹24,500", "₹5,000", "4", "false"},
                {"demo-f2", "GJ03AB4821", "PATEL RAJESH", "₹18,000", "", "0", "true"},
                {"demo-f3", "GJ13CC2966", "SOJITRA JASMIN", "₹12,500", "₹2,500", "-3", "false"},
                {"demo-f4", "GJ11CD9012", "DOSHI VIKRAM", "₹8,200", "", "-5", "false"},
            };
            for (String[] row : demoFeeRows) {
                PendingFeeItem f = new PendingFeeItem();
                f.id = row[0];
                f.isDemo = true;
                f.vehicleNumber = row[1];
                f.clientName = row[2];
                f.phoneNumber = "";
                f.amount = row[3];
                f.formattedAmount = row[3];
                f.paidAmount = row[4];
                f.hasPartialHistory = row[4] != null && !row[4].isEmpty();
                f.daysOverdue = Integer.parseInt(row[5]);
                f.settled = Boolean.parseBoolean(row[6]);
                f.waUrl = "";
                f.waWebUrl = "";
                demo.pendingFeeItems.add(f);
            }

            String[][] demoLedgerRows = {
                {"demo-l1", "2026-12-11", "jamkandorna_receives", "+₹8,000", "Cash sent with driver", "false"},
                {"demo-l2", "2026-12-10", "dhoraji_receives", "-₹1,500", "RTO passing expense", "false"},
                {"demo-l3", "2026-12-08", "jamkandorna_receives", "+₹3,000", "Policy collection settle", "true"},
            };
            for (String[] row : demoLedgerRows) {
                LedgerItem l = new LedgerItem();
                l.id = row[0];
                l.isDemo = true;
                l.date = row[1];
                l.direction = row[2];
                l.formattedAmount = row[3];
                l.note = row[4];
                l.isSettled = Boolean.parseBoolean(row[5]);
                l.settledDate = l.isSettled ? "2026-12-09" : "";
                demo.ledgerItems.add(l);
            }

            return demo;
        }
    }

    public static final class ExpiryItem {
        public String id;
        public String reminderKey;
        public boolean isDemo;
        public boolean settled;
        public String vehicleNumber;
        public String clientName;
        public String phoneNumber;
        public String recordType;
        public String typeCode;
        public String typeLabel;
        public String expiryDate;
        public int daysUntilExpiry;
        public int effectiveUrgencyDays;
        public String amount;
        public String waUrl;
        public String waWebUrl;
        public String smsUrl;
        public String telUrl;

        public String statusLabel() {
            if (settled) return "Settled";
            int d = effectiveUrgencyDays;
            if (d < 0) return "Exp " + Math.abs(d) + "d";
            if (d == 0) return "Due Today";
            if (d == 1) return "Tomorrow";
            return "In " + d + "d";
        }
    }

    public static final class PendingPolicyItem {
        public String id;
        public String vehicleNumber;
        public String clientName;
        public String insuranceCompany;
        public String expiryDate;
        public String phoneNumber;
        public boolean hasPhone;
    }

    public static final class PendingFeeItem {
        public String id;
        public boolean isDemo;
        public boolean settled;
        public String vehicleNumber;
        public String clientName;
        public String phoneNumber;
        public String amount;
        public double numericAmount;
        public String formattedAmount;
        public String paidAmount;
        public boolean hasPartialHistory;
        public String expiryDate;
        public int daysOverdue;
        public String waUrl;
        public String waWebUrl;

        public String statusLabel() {
            if (settled) return "Settled ✓";
            String base;
            if (daysOverdue > 0) base = "Overdue " + daysOverdue + "d";
            else if (daysOverdue == 0) base = "Due Today";
            else base = "In " + Math.abs(daysOverdue) + "d";
            if (hasPartialHistory && paidAmount != null && !paidAmount.isEmpty()) {
                return "Paid " + paidAmount + " · " + base;
            }
            return base;
        }
    }

    public static final class LedgerItem {
        public String id;
        public boolean isDemo;
        public String date;
        public String direction;
        public double amount;
        public String formattedAmount;
        public String note;
        public String settledDate;
        public boolean isSettled;

        public String subtitle() {
            String d = formatShortDate(date);
            String dir = "dhoraji_receives".equals(direction) ? "DH takes" : "JK takes";
            String status = isSettled
                ? ("Settled" + (settledDate != null && !settledDate.isEmpty() ? " " + formatShortDate(settledDate) : ""))
                : "Open";
            return (d.isEmpty() ? "" : d + " · ") + dir + " · " + status;
        }

        private static String formatShortDate(String iso) {
            if (iso == null || iso.length() < 10) return "";
            try {
                SimpleDateFormat in = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
                SimpleDateFormat out = new SimpleDateFormat("dd MMM", Locale.US);
                Date parsed = in.parse(iso.substring(0, 10));
                return parsed != null ? out.format(parsed) : iso;
            } catch (Exception e) {
                return iso;
            }
        }
    }
}

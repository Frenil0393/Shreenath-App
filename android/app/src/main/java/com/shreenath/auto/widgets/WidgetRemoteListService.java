package com.shreenath.auto.widgets;

import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import com.shreenath.auto.R;

import java.util.ArrayList;
import java.util.List;

/**
 * Provides genuine scrollable ListView rows for 4x2 Scrollable Expiries,
 * 4x4 Daily Desk, and 4x4 Pending Collections widgets across Light and Dark system themes.
 */
public class WidgetRemoteListService extends RemoteViewsService {
    public static final String EXTRA_WIDGET_KIND = "widget_kind";
    public static final String EXTRA_SCALE = "widget_scale";
    public static final String KIND_MEDIUM_EXPIRIES = "medium_expiries";
    public static final String KIND_DAILY_DESK = "daily_desk";
    public static final String KIND_COLLECTIONS = "collections";
    public static final String KIND_LEDGER = "branch_ledger";

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new ListRemoteViewsFactory(getApplicationContext(), intent);
    }

    private static final class ListRemoteViewsFactory implements RemoteViewsFactory {
        private final Context context;
        private final String kind;
        private WidgetDataStore.Snapshot snapshot = WidgetDataStore.Snapshot.empty();
        private WidgetTheme theme = WidgetTheme.fromKey(WidgetTheme.LIGHT);
        private final List<WidgetDataStore.ExpiryItem> expiryRows = new ArrayList<>();
        private final List<WidgetDataStore.PendingFeeItem> feeRows = new ArrayList<>();
        private final List<WidgetDataStore.LedgerItem> ledgerRows = new ArrayList<>();

        ListRemoteViewsFactory(Context context, Intent intent) {
            this.context = context.getApplicationContext();
            String k = intent != null ? intent.getStringExtra(EXTRA_WIDGET_KIND) : null;
            this.kind = k != null ? k : KIND_MEDIUM_EXPIRIES;
        }

        @Override
        public void onCreate() {
            reload();
        }

        @Override
        public void onDataSetChanged() {
            reload();
        }

        private void reload() {
            this.snapshot = WidgetDataStore.loadSnapshot(context);
            this.theme = WidgetTheme.fromContext(context);
            this.expiryRows.clear();
            this.feeRows.clear();
            this.ledgerRows.clear();
            if (KIND_COLLECTIONS.equals(kind)) {
                this.feeRows.addAll(snapshot.pendingFeeItems);
            } else if (KIND_LEDGER.equals(kind)) {
                this.ledgerRows.addAll(snapshot.ledgerItems);
            } else {
                this.expiryRows.addAll(snapshot.expiryItems);
            }
        }

        @Override
        public void onDestroy() {
            expiryRows.clear();
            feeRows.clear();
            ledgerRows.clear();
        }

        @Override
        public int getCount() {
            if (KIND_COLLECTIONS.equals(kind)) return feeRows.size();
            if (KIND_LEDGER.equals(kind)) return ledgerRows.size();
            return expiryRows.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0) return getLoadingView();
            if (KIND_COLLECTIONS.equals(kind)) {
                if (position >= feeRows.size()) return getLoadingView();
                return buildCollectionRow(feeRows.get(position));
            }
            if (KIND_LEDGER.equals(kind)) {
                if (position >= ledgerRows.size()) return getLoadingView();
                return buildLedgerRow(ledgerRows.get(position));
            }
            if (position >= expiryRows.size()) return getLoadingView();
            if (KIND_DAILY_DESK.equals(kind)) {
                return buildDailyDeskRow(expiryRows.get(position));
            }
            return buildMediumExpiryRow(expiryRows.get(position));
        }

        private RemoteViews buildMediumExpiryRow(WidgetDataStore.ExpiryItem item) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_row_medium_expiry);
            boolean settled = item.settled;

            rv.setInt(R.id.row_dot, "setColorFilter", theme.colorForCategoryDot(item.recordType));
            rv.setTextViewText(R.id.row_plate, item.vehicleNumber);
            rv.setTextColor(R.id.row_plate, settled ? theme.muted : theme.ink);

            rv.setTextViewText(R.id.row_name, item.clientName + " · ");
            rv.setTextColor(R.id.row_name, theme.muted);
            rv.setTextViewText(R.id.row_status, item.statusLabel());
            rv.setTextColor(
                R.id.row_status,
                settled ? theme.green : theme.colorForUrgency(item.effectiveUrgencyDays)
            );
            rv.setInt(R.id.row_hairline, "setBackgroundColor", theme.hairline);

            rv.setInt(R.id.row_sms_btn, "setBackgroundResource", theme.circleBtnBgRes);
            rv.setInt(R.id.row_sms_icon, "setColorFilter", theme.blue);
            rv.setInt(R.id.row_wa_btn, "setBackgroundResource", theme.waBtnBgRes);
            rv.setInt(R.id.row_wa_icon, "setColorFilter", theme.wa);

            Intent rowRoute = new Intent();
            rowRoute.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "route");
            rowRoute.putExtra(WidgetDispatchActivity.EXTRA_ROUTE, "notifications");
            rv.setOnClickFillInIntent(R.id.row_root, rowRoute);

            boolean hasPhone = item.phoneNumber != null && !item.phoneNumber.trim().isEmpty();
            if (item.isDemo) {
                rv.setViewVisibility(R.id.row_sms_btn, View.VISIBLE);
                rv.setViewVisibility(R.id.row_wa_btn, View.VISIBLE);
                rv.setOnClickFillInIntent(R.id.row_sms_btn, rowRoute);
                rv.setOnClickFillInIntent(R.id.row_wa_btn, rowRoute);
            } else {
                if (hasPhone && item.smsUrl != null && !item.smsUrl.trim().isEmpty()) {
                    rv.setViewVisibility(R.id.row_sms_btn, View.VISIBLE);
                    Intent smsIntent = new Intent();
                    smsIntent.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "sms");
                    smsIntent.putExtra(WidgetDispatchActivity.EXTRA_PRIMARY_URI, item.smsUrl);
                    rv.setOnClickFillInIntent(R.id.row_sms_btn, smsIntent);
                } else {
                    rv.setViewVisibility(R.id.row_sms_btn, View.GONE);
                }

                if (hasPhone && item.waUrl != null && !item.waUrl.trim().isEmpty()) {
                    rv.setViewVisibility(R.id.row_wa_btn, View.VISIBLE);
                    Intent waIntent = new Intent();
                    waIntent.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "whatsapp");
                    waIntent.putExtra(WidgetDispatchActivity.EXTRA_PRIMARY_URI, item.waUrl);
                    waIntent.putExtra(WidgetDispatchActivity.EXTRA_FALLBACK_URI, item.waWebUrl != null ? item.waWebUrl : "");
                    rv.setOnClickFillInIntent(R.id.row_wa_btn, waIntent);
                } else {
                    rv.setViewVisibility(R.id.row_wa_btn, View.GONE);
                }
            }

            return rv;
        }

        private RemoteViews buildDailyDeskRow(WidgetDataStore.ExpiryItem item) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_row_daily_desk);
            boolean settled = item.settled;

            rv.setInt(R.id.row_dot, "setColorFilter", theme.colorForCategoryDot(item.recordType));
            rv.setTextViewText(R.id.row_title, item.vehicleNumber + " · " + item.clientName);
            rv.setTextColor(R.id.row_title, settled ? theme.muted : theme.ink);

            rv.setTextViewText(R.id.row_type, item.typeCode + " · ");
            rv.setTextColor(R.id.row_type, theme.muted);
            rv.setTextViewText(R.id.row_status, item.statusLabel());
            rv.setTextColor(
                R.id.row_status,
                settled ? theme.green : theme.colorForUrgency(item.effectiveUrgencyDays)
            );
            rv.setInt(R.id.row_hairline, "setBackgroundColor", theme.hairline);

            rv.setInt(R.id.row_call_btn, "setBackgroundResource", theme.circleBtnBgRes);
            rv.setInt(R.id.row_call_icon, "setColorFilter", theme.muted);
            rv.setInt(R.id.row_wa_btn, "setBackgroundResource", theme.waBtnBgRes);
            rv.setInt(R.id.row_wa_icon, "setColorFilter", theme.wa);

            rv.setInt(
                R.id.row_settle_btn,
                "setBackgroundResource",
                settled ? theme.settleDoneBgRes : theme.settleIdleBgRes
            );
            rv.setInt(
                R.id.row_settle_icon,
                "setColorFilter",
                settled ? 0xFFFFFFFF : theme.muted
            );

            Intent rowRoute = new Intent();
            rowRoute.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "route");
            rowRoute.putExtra(WidgetDispatchActivity.EXTRA_ROUTE, "notifications");
            rv.setOnClickFillInIntent(R.id.row_root, rowRoute);

            boolean hasPhone = item.phoneNumber != null && !item.phoneNumber.trim().isEmpty();
            if (item.isDemo) {
                rv.setViewVisibility(R.id.row_call_btn, View.VISIBLE);
                rv.setViewVisibility(R.id.row_wa_btn, View.VISIBLE);
                rv.setOnClickFillInIntent(R.id.row_call_btn, rowRoute);
                rv.setOnClickFillInIntent(R.id.row_wa_btn, rowRoute);
                rv.setOnClickFillInIntent(R.id.row_settle_btn, rowRoute);
                return rv;
            }
            if (hasPhone && item.telUrl != null && !item.telUrl.trim().isEmpty()) {
                rv.setViewVisibility(R.id.row_call_btn, View.VISIBLE);
                Intent callIntent = new Intent();
                callIntent.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "tel");
                callIntent.putExtra(WidgetDispatchActivity.EXTRA_PRIMARY_URI, item.telUrl);
                rv.setOnClickFillInIntent(R.id.row_call_btn, callIntent);
            } else {
                rv.setViewVisibility(R.id.row_call_btn, View.GONE);
            }

            if (hasPhone && item.waUrl != null && !item.waUrl.trim().isEmpty()) {
                rv.setViewVisibility(R.id.row_wa_btn, View.VISIBLE);
                Intent waIntent = new Intent();
                waIntent.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "whatsapp");
                waIntent.putExtra(WidgetDispatchActivity.EXTRA_PRIMARY_URI, item.waUrl);
                waIntent.putExtra(WidgetDispatchActivity.EXTRA_FALLBACK_URI, item.waWebUrl != null ? item.waWebUrl : "");
                rv.setOnClickFillInIntent(R.id.row_wa_btn, waIntent);
            } else {
                rv.setViewVisibility(R.id.row_wa_btn, View.GONE);
            }

            Intent settleIntent = new Intent();
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "settle_reminder");
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_SETTLE_KEY, item.reminderKey);
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_VEHICLE_NUMBER, item.vehicleNumber);
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_RECORD_TYPE, item.recordType);
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_EXPIRY_DATE, item.expiryDate);
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_CLIENT_NAME, item.clientName);
            rv.setOnClickFillInIntent(R.id.row_settle_btn, settleIntent);

            return rv;
        }

        private RemoteViews buildCollectionRow(WidgetDataStore.PendingFeeItem item) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_row_collection);
            boolean settled = item.settled;

            rv.setTextViewText(R.id.row_title, item.vehicleNumber + " · " + item.clientName);
            rv.setTextColor(R.id.row_title, settled ? theme.muted : theme.ink);

            rv.setTextViewText(R.id.row_status, item.statusLabel());
            int statusColor = settled
                ? theme.green
                : (item.daysOverdue > 0 ? theme.red : (item.daysOverdue == 0 ? theme.amber : theme.blue));
            rv.setTextColor(R.id.row_status, statusColor);

            rv.setTextViewText(R.id.row_amount_btn, item.formattedAmount);
            boolean highUrgency = item.daysOverdue > 0;
            rv.setInt(
                R.id.row_amount_btn,
                "setBackgroundResource",
                highUrgency ? theme.amountPillGreenRes : theme.amountPillNeutralRes
            );
            rv.setTextColor(
                R.id.row_amount_btn,
                highUrgency ? theme.green : (item.daysOverdue == 0 ? theme.amber : theme.blue)
            );
            rv.setInt(R.id.row_hairline, "setBackgroundColor", theme.hairline);

            rv.setInt(
                R.id.row_settle_btn,
                "setBackgroundResource",
                settled ? theme.settleDoneBgRes : theme.settleIdleBgRes
            );
            rv.setInt(
                R.id.row_settle_icon,
                "setColorFilter",
                settled ? 0xFFFFFFFF : theme.muted
            );

            Intent rowRoute = new Intent();
            rowRoute.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "route");
            rowRoute.putExtra(WidgetDispatchActivity.EXTRA_ROUTE, "record:pending");
            rv.setOnClickFillInIntent(R.id.row_root, rowRoute);

            boolean hasWa = item.waUrl != null && !item.waUrl.trim().isEmpty();
            if (!item.isDemo && hasWa) {
                Intent waIntent = new Intent();
                waIntent.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "whatsapp");
                waIntent.putExtra(WidgetDispatchActivity.EXTRA_PRIMARY_URI, item.waUrl);
                waIntent.putExtra(WidgetDispatchActivity.EXTRA_FALLBACK_URI, item.waWebUrl != null ? item.waWebUrl : "");
                rv.setOnClickFillInIntent(R.id.row_amount_btn, waIntent);
            } else {
                rv.setOnClickFillInIntent(R.id.row_amount_btn, rowRoute);
            }

            if (item.isDemo) {
                rv.setOnClickFillInIntent(R.id.row_settle_btn, rowRoute);
                return rv;
            }

            Intent settleIntent = new Intent();
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "settle_fee");
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_SETTLE_KEY, item.id);
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_VEHICLE_NUMBER, item.vehicleNumber);
            settleIntent.putExtra(WidgetDispatchActivity.EXTRA_CLIENT_NAME, item.clientName);
            rv.setOnClickFillInIntent(R.id.row_settle_btn, settleIntent);

            return rv;
        }

        private RemoteViews buildLedgerRow(WidgetDataStore.LedgerItem item) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_row_ledger);
            boolean isJk = !"dhoraji_receives".equals(item.direction);

            rv.setInt(
                R.id.row_dot,
                "setColorFilter",
                item.isSettled ? theme.green : (isJk ? theme.blue : theme.amber)
            );
            rv.setTextViewText(R.id.row_title, item.note);
            rv.setTextColor(R.id.row_title, item.isSettled ? theme.muted : theme.ink);

            rv.setTextViewText(R.id.row_sub, item.subtitle());
            rv.setTextColor(R.id.row_sub, item.isSettled ? theme.green : theme.muted);

            rv.setTextViewText(R.id.row_amount, item.formattedAmount);
            rv.setTextColor(
                R.id.row_amount,
                item.isSettled ? theme.muted : (isJk ? theme.green : theme.amber)
            );
            rv.setInt(R.id.row_hairline, "setBackgroundColor", theme.hairline);

            Intent rowRoute = new Intent();
            rowRoute.putExtra(WidgetDispatchActivity.EXTRA_ACTION_TYPE, "route");
            rowRoute.putExtra(WidgetDispatchActivity.EXTRA_ROUTE, "ledger");
            rv.setOnClickFillInIntent(R.id.row_root, rowRoute);

            return rv;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}

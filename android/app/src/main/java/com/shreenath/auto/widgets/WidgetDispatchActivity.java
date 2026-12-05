package com.shreenath.auto.widgets;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.shreenath.auto.MainActivity;

/**
 * Translucent trampoline activity triggered by home screen widget actions so
 * in-place Mark Settled toggles, app routes, WhatsApp (with wa.me web fallback),
 * SMS (including OEM sms_body extra), and Call intents run cleanly on all Android SDKs.
 */
public class WidgetDispatchActivity extends Activity {
    public static final String EXTRA_ACTION_TYPE = "action_type";
    public static final String EXTRA_PRIMARY_URI = "primary_uri";
    public static final String EXTRA_FALLBACK_URI = "fallback_uri";
    public static final String EXTRA_ROUTE = "widget_route";
    public static final String EXTRA_SETTLE_KEY = "settle_key";
    public static final String EXTRA_VEHICLE_NUMBER = "vehicle_number";
    public static final String EXTRA_RECORD_TYPE = "record_type";
    public static final String EXTRA_EXPIRY_DATE = "expiry_date";
    public static final String EXTRA_CLIENT_NAME = "client_name";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean silentInPlace = dispatch(getIntent());
        finish();
        if (silentInPlace) {
            overridePendingTransition(0, 0);
        }
    }

    private boolean dispatch(Intent source) {
        if (source == null) {
            return true;
        }
        String type = source.getStringExtra(EXTRA_ACTION_TYPE);
        String primary = source.getStringExtra(EXTRA_PRIMARY_URI);
        String fallback = source.getStringExtra(EXTRA_FALLBACK_URI);

        if ("settle_reminder".equals(type)) {
            String key = source.getStringExtra(EXTRA_SETTLE_KEY);
            WidgetDataStore.toggleSettleReminder(
                this,
                key,
                source.getStringExtra(EXTRA_VEHICLE_NUMBER),
                source.getStringExtra(EXTRA_RECORD_TYPE),
                source.getStringExtra(EXTRA_EXPIRY_DATE),
                source.getStringExtra(EXTRA_CLIENT_NAME)
            );
            WidgetUpdater.updateAllWidgets(getApplicationContext());
            WidgetBridgePlugin.notifyActionsUpdated();
            return true;
        }

        if ("settle_fee".equals(type)) {
            String recordId = source.getStringExtra(EXTRA_SETTLE_KEY);
            WidgetDataStore.toggleSettleFee(
                this,
                recordId,
                source.getStringExtra(EXTRA_VEHICLE_NUMBER),
                source.getStringExtra(EXTRA_CLIENT_NAME)
            );
            WidgetUpdater.updateAllWidgets(getApplicationContext());
            WidgetBridgePlugin.notifyActionsUpdated();
            return true;
        }

        if ("route".equals(type)) {
            String route = source.getStringExtra(EXTRA_ROUTE);
            if (route != null && !route.trim().isEmpty()) {
                Intent appIntent = new Intent(this, MainActivity.class);
                appIntent.setAction(Intent.ACTION_VIEW);
                appIntent.setData(Uri.parse("shreenathauto://widget?target=" + Uri.encode(route)));
                appIntent.putExtra("widget_route", route);
                appIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
                );
                tryStart(appIntent);
            }
            return false;
        }

        if (primary == null || primary.trim().isEmpty()) {
            return true;
        }

        if ("sms".equals(type)) {
            launchSms(primary);
            return false;
        }

        if ("tel".equals(type)) {
            tryStart(new Intent(Intent.ACTION_DIAL, Uri.parse(primary)));
            return false;
        }

        // Default / WhatsApp: try native whatsapp:// first, then https://wa.me fallback
        if (!tryStart(new Intent(Intent.ACTION_VIEW, Uri.parse(primary)))
            && fallback != null
            && !fallback.trim().isEmpty()) {
            tryStart(new Intent(Intent.ACTION_VIEW, Uri.parse(fallback)));
        }
        return false;
    }

    private void launchSms(String smsUriString) {
        Uri fullUri = Uri.parse(smsUriString);
        String ssp = fullUri.getSchemeSpecificPart();
        String phone = ssp != null && ssp.contains("?") ? ssp.substring(0, ssp.indexOf('?')) : ssp;
        String body = extractBodyQueryParam(smsUriString);

        Intent smsIntent = new Intent(Intent.ACTION_SENDTO);
        smsIntent.setData(Uri.parse("smsto:" + (phone != null ? phone : "")));
        if (body != null && !body.isEmpty()) {
            smsIntent.putExtra("sms_body", body);
        }
        if (!tryStart(smsIntent)) {
            tryStart(new Intent(Intent.ACTION_VIEW, fullUri));
        }
    }

    private static String extractBodyQueryParam(String rawUri) {
        int idx = rawUri.indexOf("?body=");
        if (idx < 0) return null;
        String encoded = rawUri.substring(idx + 6);
        int amp = encoded.indexOf('&');
        if (amp >= 0) encoded = encoded.substring(0, amp);
        try {
            return Uri.decode(encoded);
        } catch (Exception e) {
            return null;
        }
    }

    private boolean tryStart(Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }
}

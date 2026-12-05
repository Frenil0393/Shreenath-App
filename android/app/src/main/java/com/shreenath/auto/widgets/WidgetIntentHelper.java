package com.shreenath.auto.widgets;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import com.shreenath.auto.MainActivity;

/**
 * Builds immutable and list-template PendingIntents with distinct requestCodes so
 * every widget tile, list row, button, and in-place action dispatches reliably.
 */
public final class WidgetIntentHelper {
    private WidgetIntentHelper() {
    }

    private static int immutableFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.FLAG_UPDATE_CURRENT;
    }

    private static int mutableTemplateFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE;
        }
        return PendingIntent.FLAG_UPDATE_CURRENT;
    }

    public static PendingIntent createAppRouteIntent(
        Context context,
        String route,
        int requestCode
    ) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("shreenathauto://widget?target=" + Uri.encode(route)));
        intent.putExtra("widget_route", route);
        intent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
        );
        return PendingIntent.getActivity(context, requestCode, intent, immutableFlags());
    }

    public static PendingIntent createDispatchTemplateIntent(
        Context context,
        int requestCode
    ) {
        Intent intent = new Intent(context, WidgetDispatchActivity.class);
        intent.setAction("com.shreenath.auto.WIDGET_LIST_TEMPLATE_" + requestCode);
        intent.setData(Uri.parse("shreenathauto://widget-template/" + requestCode));
        return PendingIntent.getActivity(context, requestCode, intent, mutableTemplateFlags());
    }
}

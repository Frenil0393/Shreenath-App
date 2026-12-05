package com.shreenath.auto.widgets;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Refreshes all home screen widgets at midnight date rollovers, time/timezone changes,
 * app updates, and explicit refresh broadcasts.
 */
public class WidgetRefreshReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null) {
            return;
        }
        WidgetUpdater.updateAllWidgets(context.getApplicationContext());
    }
}

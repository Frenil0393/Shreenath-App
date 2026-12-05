package com.shreenath.auto.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

public class WidgetCollectionsLargeProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        WidgetUpdater.updateCollectionsLarge(
            context, appWidgetManager, appWidgetIds, WidgetDataStore.loadSnapshot(context)
        );
    }

    @Override
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        Bundle newOptions
    ) {
        onUpdate(context, appWidgetManager, new int[]{appWidgetId});
    }
}

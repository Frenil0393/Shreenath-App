package com.shreenath.auto.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.ViewGroup;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Shared sizing and scaling utilities for responsive Home Screen widgets.
 * Ensures 2x2 and 4x4 square widgets preserve exact 1:1 proportions (matching Notion's
 * full-slot square layout) and scale icons, buttons, rings, and text when resized.
 */
final class WidgetScaleHelper {
    interface SizedRemoteViewsFactory {
        RemoteViews build(float availWidthDp, float availHeightDp, boolean canResizeViews);
    }

    private WidgetScaleHelper() {
    }

    static float screenNarrowestDp(Context context) {
        if (context == null) return 400f;
        DisplayMetrics dm = context.getResources().getDisplayMetrics();
        float density = Math.max(1f, dm.density);
        return Math.min(dm.widthPixels, dm.heightPixels) / density;
    }

    static float defaultSmallSideDp(Context context) {
        return clamp(screenNarrowestDp(context) * 0.405f, 140f, 188f);
    }

    static float defaultLargeSideDp(Context context) {
        return clamp(screenNarrowestDp(context) * 0.82f, 290f, 390f);
    }

    static float defaultMediumWidthDp(Context context) {
        return clamp(screenNarrowestDp(context) * 0.85f, 300f, 410f);
    }

    static float defaultMediumHeightDp(Context context) {
        return defaultSmallSideDp(context);
    }

    static float defaultBarHeightDp(Context context) {
        return clamp(screenNarrowestDp(context) * 0.155f, 56f, 74f);
    }

    static float clamp(float value, float min, float max) {
        return Math.max(min, Math.min(max, value));
    }

    static void updateWidgetsResponsively(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        float fallbackWidthDp,
        float fallbackHeightDp,
        SizedRemoteViewsFactory factory
    ) {
        if (context == null || manager == null || appWidgetIds == null) return;
        boolean supportsLayoutResize = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
        boolean isLandscape = context.getResources().getConfiguration().orientation
            == Configuration.ORIENTATION_LANDSCAPE;

        for (int appWidgetId : appWidgetIds) {
            Bundle opts = manager.getAppWidgetOptions(appWidgetId);

            if (supportsLayoutResize && opts != null) {
                ArrayList<SizeF> sizes = opts.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
                if (sizes != null && !sizes.isEmpty()) {
                    Map<SizeF, RemoteViews> sizeMap = new LinkedHashMap<>();
                    for (SizeF sz : sizes) {
                        if (sz != null && sz.getWidth() > 0f && sz.getHeight() > 0f) {
                            sizeMap.put(sz, factory.build(sz.getWidth(), sz.getHeight(), true));
                        }
                    }
                    if (!sizeMap.isEmpty()) {
                        manager.updateAppWidget(appWidgetId, new RemoteViews(sizeMap));
                        continue;
                    }
                }
            }

            float availW = 0f;
            float availH = 0f;
            if (opts != null) {
                int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
                int maxH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
                int maxW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0);
                int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
                if (isLandscape && maxW > 0 && minH > 0) {
                    availW = maxW;
                    availH = minH;
                } else if (minW > 0 && maxH > 0) {
                    availW = minW;
                    availH = maxH;
                }
            }

            if (availW <= 0f) availW = fallbackWidthDp;
            if (availH <= 0f) availH = fallbackHeightDp;

            RemoteViews views = factory.build(availW, availH, supportsLayoutResize);
            manager.updateAppWidget(appWidgetId, views);
        }
    }

    /**
     * Enforces an exact 1:1 square bounding box on the card view inside its widget slot.
     * In portrait cells (availW <= availH), width fills the slot edge-to-edge while height matches
     * availW; in wider cells (availW > availH), height fills vertically while width matches availH.
     */
    static float applySquareCardBounds(
        RemoteViews views,
        int cardViewId,
        float availWidthDp,
        float availHeightDp,
        float minSideDp,
        float maxSideDp,
        boolean canResizeViews
    ) {
        float sideDp = clamp(Math.min(availWidthDp, availHeightDp), minSideDp, maxSideDp);
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return sideDp;
        }
        if (availWidthDp <= availHeightDp) {
            views.setViewLayoutWidth(cardViewId, ViewGroup.LayoutParams.MATCH_PARENT, TypedValue.COMPLEX_UNIT_PX);
            views.setViewLayoutHeight(cardViewId, sideDp, TypedValue.COMPLEX_UNIT_DIP);
        } else {
            views.setViewLayoutWidth(cardViewId, sideDp, TypedValue.COMPLEX_UNIT_DIP);
            views.setViewLayoutHeight(cardViewId, ViewGroup.LayoutParams.MATCH_PARENT, TypedValue.COMPLEX_UNIT_PX);
        }
        return sideDp;
    }

    /**
     * Stretches a 4x2 wide card edge-to-edge across the entire allocated widget host cell.
     */
    static void applyFullSlotBounds(RemoteViews views, int cardViewId, boolean canResizeViews) {
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return;
        }
        views.setViewLayoutWidth(cardViewId, ViewGroup.LayoutParams.MATCH_PARENT, TypedValue.COMPLEX_UNIT_PX);
        views.setViewLayoutHeight(cardViewId, ViewGroup.LayoutParams.MATCH_PARENT, TypedValue.COMPLEX_UNIT_PX);
    }

    static int dpToPx(Context context, float dp) {
        float density = context != null ? context.getResources().getDisplayMetrics().density : 2f;
        return Math.max(0, Math.round(dp * density));
    }

    static void setSizeDp(RemoteViews views, int viewId, float widthDp, float heightDp, boolean canResizeViews) {
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        views.setViewLayoutWidth(viewId, widthDp, TypedValue.COMPLEX_UNIT_DIP);
        views.setViewLayoutHeight(viewId, heightDp, TypedValue.COMPLEX_UNIT_DIP);
    }

    static void setWidthDp(RemoteViews views, int viewId, float widthDp, boolean canResizeViews) {
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        views.setViewLayoutWidth(viewId, widthDp, TypedValue.COMPLEX_UNIT_DIP);
    }

    static void setHeightDp(RemoteViews views, int viewId, float heightDp, boolean canResizeViews) {
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        views.setViewLayoutHeight(viewId, heightDp, TypedValue.COMPLEX_UNIT_DIP);
    }

    static void setMarginStartDp(RemoteViews views, int viewId, float dp, boolean canResizeViews) {
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        views.setViewLayoutMargin(viewId, RemoteViews.MARGIN_START, dp, TypedValue.COMPLEX_UNIT_DIP);
    }

    static void setMarginEndDp(RemoteViews views, int viewId, float dp, boolean canResizeViews) {
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        views.setViewLayoutMargin(viewId, RemoteViews.MARGIN_END, dp, TypedValue.COMPLEX_UNIT_DIP);
    }

    static void setMarginTopDp(RemoteViews views, int viewId, float dp, boolean canResizeViews) {
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        views.setViewLayoutMargin(viewId, RemoteViews.MARGIN_TOP, dp, TypedValue.COMPLEX_UNIT_DIP);
    }

    static void setMarginBottomDp(RemoteViews views, int viewId, float dp, boolean canResizeViews) {
        if (!canResizeViews || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        views.setViewLayoutMargin(viewId, RemoteViews.MARGIN_BOTTOM, dp, TypedValue.COMPLEX_UNIT_DIP);
    }

    static void setPaddingDp(
        Context context,
        RemoteViews views,
        int viewId,
        float startDp,
        float topDp,
        float endDp,
        float bottomDp
    ) {
        views.setViewPadding(
            viewId,
            dpToPx(context, startDp),
            dpToPx(context, topDp),
            dpToPx(context, endDp),
            dpToPx(context, bottomDp)
        );
    }

    static void setUniformPaddingDp(Context context, RemoteViews views, int viewId, float dp) {
        int px = dpToPx(context, dp);
        views.setViewPadding(viewId, px, px, px, px);
    }

    static float safeSp(Context context, float sp) {
        float fontScale = context != null ? context.getResources().getConfiguration().fontScale : 1f;
        if (fontScale > 1.08f) {
            return sp * (1.08f / fontScale);
        }
        return sp;
    }

    static void setTextSp(RemoteViews views, int viewId, float sp) {
        views.setTextViewTextSize(viewId, TypedValue.COMPLEX_UNIT_SP, sp);
    }
}

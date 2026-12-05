package com.shreenath.auto.widgets;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;

import com.shreenath.auto.R;

/**
 * Central renderer pushing live Shreenath Auto snapshot data, soft feathered
 * dual progress rings, explicit Frosted Glass / Light / Dark widget themes,
 * genuine scrollable ListViews, responsive 1:1 scaling, and deep-link intents
 * across all 8 home screen widgets.
 */
public final class WidgetUpdater {
    private static final float BASE_SMALL_SIDE_DP = 176f;
    private static final float BASE_LARGE_SIDE_DP = 368f;
    private static final float BASE_MED_W_DP = 404f;
    private static final float BASE_MED_H_DP = 184f;
    private static final float BASE_BAR_H_DP = 62f;

    private WidgetUpdater() {
    }

    public static void updateAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;

        WidgetDataStore.Snapshot snapshot = WidgetDataStore.loadSnapshot(context);

        int[] smallIds = manager.getAppWidgetIds(new ComponentName(context, WidgetExpiriesSmallProvider.class));
        if (smallIds != null && smallIds.length > 0) {
            updateExpiriesSmall(context, manager, smallIds, snapshot);
        }

        int[] pendingIds = manager.getAppWidgetIds(new ComponentName(context, WidgetPendingPolicyProvider.class));
        if (pendingIds != null && pendingIds.length > 0) {
            updatePendingPolicy(context, manager, pendingIds, snapshot);
        }

        int[] quickCatIds = manager.getAppWidgetIds(new ComponentName(context, WidgetQuickCategoriesProvider.class));
        if (quickCatIds != null && quickCatIds.length > 0) {
            updateQuickCategories(context, manager, quickCatIds, snapshot);
        }

        int[] mediumIds = manager.getAppWidgetIds(new ComponentName(context, WidgetExpiriesMediumProvider.class));
        if (mediumIds != null && mediumIds.length > 0) {
            updateExpiriesMedium(context, manager, mediumIds, snapshot);
        }

        int[] combinedIds = manager.getAppWidgetIds(new ComponentName(context, WidgetCategoryOverviewProvider.class));
        if (combinedIds != null && combinedIds.length > 0) {
            updateCategoryOverview(context, manager, combinedIds, snapshot);
        }

        int[] deskIds = manager.getAppWidgetIds(new ComponentName(context, WidgetDailyDeskLargeProvider.class));
        if (deskIds != null && deskIds.length > 0) {
            updateDailyDeskLarge(context, manager, deskIds, snapshot);
        }

        int[] collectionsIds = manager.getAppWidgetIds(new ComponentName(context, WidgetCollectionsLargeProvider.class));
        if (collectionsIds != null && collectionsIds.length > 0) {
            updateCollectionsLarge(context, manager, collectionsIds, snapshot);
        }

        int[] barIds = manager.getAppWidgetIds(new ComponentName(context, WidgetCategoryBarProvider.class));
        if (barIds != null && barIds.length > 0) {
            updateCategoryBar(context, manager, barIds, snapshot);
        }
    }

    public static void updateExpiriesSmall(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        WidgetDataStore.Snapshot snapshot
    ) {
        float fallbackSide = WidgetScaleHelper.defaultSmallSideDp(context);
        WidgetScaleHelper.updateWidgetsResponsively(
            context,
            manager,
            appWidgetIds,
            fallbackSide,
            fallbackSide,
            (availW, availH, canResize) -> buildExpiriesSmallViews(
                context, snapshot, availW, availH, canResize
            )
        );
    }

    private static RemoteViews buildExpiriesSmallViews(
        Context context,
        WidgetDataStore.Snapshot snapshot,
        float availW,
        float availH,
        boolean canResize
    ) {
        WidgetTheme theme = WidgetTheme.fromKey(snapshot.widgetTheme);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_expiries_small);
        float sideDp = WidgetScaleHelper.applySquareCardBounds(
            views, android.R.id.background, availW, availH, 110f, 540f, canResize
        );
        float s = WidgetScaleHelper.clamp(sideDp / BASE_SMALL_SIDE_DP, 0.72f, 2.5f);

        views.setInt(android.R.id.background, "setBackgroundResource", theme.cardBgRes);

        int ringDp = Math.max(54, Math.round(92f * s));
        Bitmap ringBitmap = WidgetRingRenderer.renderDualExpiryRing(
            context, ringDp, snapshot.urgentCount, snapshot.weekCount, theme
        );
        views.setImageViewBitmap(R.id.ring_image, ringBitmap);
        views.setTextViewText(R.id.ring_center_value, String.valueOf(snapshot.urgentCount));
        views.setTextColor(R.id.ring_center_value, theme.ink);

        views.setTextViewText(R.id.legend_expired, snapshot.expiredCount + " Exp");
        views.setTextViewText(R.id.legend_today, snapshot.todayCount + " Today");
        views.setTextViewText(R.id.legend_week, snapshot.weekCount + " Wk");
        views.setTextColor(R.id.legend_expired, theme.ink);
        views.setTextColor(R.id.legend_today, theme.ink);
        views.setTextColor(R.id.legend_week, theme.ink);

        views.setInt(R.id.small_dot_exp, "setColorFilter", theme.redDot);
        views.setInt(R.id.small_dot_today, "setColorFilter", theme.amberDot);
        views.setInt(R.id.small_dot_week, "setColorFilter", theme.blue);

        WidgetScaleHelper.setPaddingDp(context, views, android.R.id.background, 14f * s, 14f * s, 14f * s, 13f * s);
        WidgetScaleHelper.setSizeDp(views, R.id.small_ring_box, ringDp, ringDp, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.ring_center_value, WidgetScaleHelper.safeSp(context, 24f * s));

        float dotDp = 6f * s;
        WidgetScaleHelper.setSizeDp(views, R.id.small_dot_exp, dotDp, dotDp, canResize);
        WidgetScaleHelper.setSizeDp(views, R.id.small_dot_today, dotDp, dotDp, canResize);
        WidgetScaleHelper.setSizeDp(views, R.id.small_dot_week, dotDp, dotDp, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.legend_expired, 4f * s, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.legend_today, 4f * s, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.legend_week, 4f * s, canResize);

        float legendSp = WidgetScaleHelper.safeSp(context, 10.5f * s);
        WidgetScaleHelper.setTextSp(views, R.id.legend_expired, legendSp);
        WidgetScaleHelper.setTextSp(views, R.id.legend_today, legendSp);
        WidgetScaleHelper.setTextSp(views, R.id.legend_week, legendSp);

        views.setOnClickPendingIntent(
            android.R.id.background,
            WidgetIntentHelper.createAppRouteIntent(context, "notifications", 101)
        );
        return views;
    }

    public static void updatePendingPolicy(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        WidgetDataStore.Snapshot snapshot
    ) {
        float fallbackSide = WidgetScaleHelper.defaultSmallSideDp(context);
        WidgetScaleHelper.updateWidgetsResponsively(
            context,
            manager,
            appWidgetIds,
            fallbackSide,
            fallbackSide,
            (availW, availH, canResize) -> buildPendingPolicyViews(
                context, snapshot, availW, availH, canResize
            )
        );
    }

    private static RemoteViews buildPendingPolicyViews(
        Context context,
        WidgetDataStore.Snapshot snapshot,
        float availW,
        float availH,
        boolean canResize
    ) {
        WidgetTheme theme = WidgetTheme.fromKey(snapshot.widgetTheme);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_pending_policy);
        float sideDp = WidgetScaleHelper.applySquareCardBounds(
            views, android.R.id.background, availW, availH, 110f, 540f, canResize
        );
        float s = WidgetScaleHelper.clamp(sideDp / BASE_SMALL_SIDE_DP, 0.72f, 2.5f);

        views.setInt(android.R.id.background, "setBackgroundResource", theme.cardBgRes);
        views.setInt(R.id.pending_doc_icon, "setColorFilter", theme.muted);
        views.setTextViewText(R.id.pending_branch_label, snapshot.branchLabel);
        views.setTextColor(R.id.pending_branch_label, theme.muted);

        views.setTextViewText(R.id.pending_policy_count, String.valueOf(snapshot.pendingPolicyCount));
        views.setTextColor(R.id.pending_policy_count, theme.ink);
        views.setTextViewText(
            R.id.pending_policy_unit,
            snapshot.pendingPolicyCount == 1 ? "Policy" : "Policies"
        );
        views.setTextColor(R.id.pending_policy_unit, theme.muted);
        views.setTextColor(R.id.pending_policy_preview, theme.muted);
        views.setTextColor(R.id.pending_action_text, theme.blue);

        if (!snapshot.hasSynced) {
            views.setTextViewText(R.id.pending_policy_preview, "Open app once to sync branch");
            views.setTextViewText(R.id.pending_ready_text, "Not Synced");
            views.setTextColor(R.id.pending_ready_text, theme.muted);
            views.setTextViewText(R.id.pending_action_text, "Open ›");
        } else if (snapshot.pendingPolicyCount == 0 || snapshot.pendingPolicyItems.isEmpty()) {
            views.setTextViewText(R.id.pending_policy_preview, "All scanned policies approved");
            views.setTextViewText(R.id.pending_ready_text, "All Done");
            views.setTextColor(R.id.pending_ready_text, theme.green);
            views.setTextViewText(R.id.pending_action_text, "Open ›");
        } else {
            WidgetDataStore.PendingPolicyItem top = snapshot.pendingPolicyItems.get(0);
            views.setTextViewText(R.id.pending_policy_preview, top.vehicleNumber + " · " + top.insuranceCompany);
            if (snapshot.pendingPolicyMissingPhone > 0) {
                views.setTextViewText(
                    R.id.pending_ready_text,
                    snapshot.pendingPolicyMissingPhone + " Need No."
                );
                views.setTextColor(R.id.pending_ready_text, theme.amber);
            } else {
                views.setTextViewText(
                    R.id.pending_ready_text,
                    snapshot.pendingPolicyWithPhone + " Ready"
                );
                views.setTextColor(R.id.pending_ready_text, theme.green);
            }
            views.setTextViewText(R.id.pending_action_text, "Review ›");
        }

        WidgetScaleHelper.setPaddingDp(context, views, android.R.id.background, 15f * s, 14f * s, 15f * s, 14f * s);
        WidgetScaleHelper.setSizeDp(views, R.id.pending_doc_icon, 20f * s, 20f * s, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.pending_branch_label, 6f * s, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.pending_branch_label, WidgetScaleHelper.safeSp(context, 11f * s));

        WidgetScaleHelper.setTextSp(views, R.id.pending_policy_count, WidgetScaleHelper.safeSp(context, 38f * s));
        WidgetScaleHelper.setMarginStartDp(views, R.id.pending_policy_unit, 6f * s, canResize);
        WidgetScaleHelper.setMarginBottomDp(views, R.id.pending_policy_unit, 4f * s, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.pending_policy_unit, WidgetScaleHelper.safeSp(context, 13f * s));
        WidgetScaleHelper.setMarginTopDp(views, R.id.pending_policy_preview, 4f * s, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.pending_policy_preview, WidgetScaleHelper.safeSp(context, 11.5f * s));

        WidgetScaleHelper.setTextSp(views, R.id.pending_ready_text, WidgetScaleHelper.safeSp(context, 11.5f * s));
        WidgetScaleHelper.setTextSp(views, R.id.pending_action_text, WidgetScaleHelper.safeSp(context, 12f * s));

        views.setOnClickPendingIntent(
            android.R.id.background,
            WidgetIntentHelper.createAppRouteIntent(context, "pending_policy", 201)
        );
        return views;
    }

    public static void updateQuickCategories(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        WidgetDataStore.Snapshot snapshot
    ) {
        float fallbackSide = WidgetScaleHelper.defaultSmallSideDp(context);
        WidgetScaleHelper.updateWidgetsResponsively(
            context,
            manager,
            appWidgetIds,
            fallbackSide,
            fallbackSide,
            (availW, availH, canResize) -> buildQuickCategoriesViews(
                context, snapshot, availW, availH, canResize
            )
        );
    }

    private static RemoteViews buildQuickCategoriesViews(
        Context context,
        WidgetDataStore.Snapshot snapshot,
        float availW,
        float availH,
        boolean canResize
    ) {
        WidgetTheme theme = WidgetTheme.fromKey(snapshot.widgetTheme);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_categories);
        float sideDp = WidgetScaleHelper.applySquareCardBounds(
            views, android.R.id.background, availW, availH, 110f, 540f, canResize
        );
        float s = WidgetScaleHelper.clamp(sideDp / BASE_SMALL_SIDE_DP, 0.72f, 2.5f);

        views.setInt(android.R.id.background, "setBackgroundResource", theme.cardBgRes);

        int[] tileIds = {
            R.id.quick_tile_ins, R.id.quick_tile_puc, R.id.quick_tile_fit,
            R.id.quick_tile_reg, R.id.quick_tile_pending
        };
        for (int tileId : tileIds) {
            views.setInt(tileId, "setBackgroundResource", theme.tileBgRes);
        }

        views.setInt(R.id.quick_icon_ins, "setColorFilter", theme.blue);
        views.setInt(R.id.quick_icon_puc, "setColorFilter", theme.green);
        views.setInt(R.id.quick_icon_fit, "setColorFilter", theme.purple);
        views.setInt(R.id.quick_icon_reg, "setColorFilter", theme.amber);
        views.setInt(R.id.quick_icon_pending, "setColorFilter", theme.redDot);

        int[] labelIds = {
            R.id.quick_label_ins, R.id.quick_label_puc, R.id.quick_label_fit,
            R.id.quick_label_reg, R.id.quick_pending_label
        };
        for (int labelId : labelIds) {
            views.setTextColor(labelId, theme.ink);
        }
        views.setTextViewText(R.id.quick_pending_count, snapshot.pendingFeesCount + " ›");
        views.setTextColor(R.id.quick_pending_count, theme.muted);

        WidgetScaleHelper.setUniformPaddingDp(context, views, android.R.id.background, 12f * s);
        WidgetScaleHelper.setMarginTopDp(views, R.id.quick_grid_row2, 7f * s, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.quick_tile_puc, 7f * s, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.quick_tile_reg, 7f * s, canResize);
        WidgetScaleHelper.setMarginTopDp(views, R.id.quick_tile_pending, 7f * s, canResize);

        float iconDp = 15f * s;
        float labelSp = WidgetScaleHelper.safeSp(context, 11.5f * s);
        int[] gridTiles = {R.id.quick_tile_ins, R.id.quick_tile_puc, R.id.quick_tile_fit, R.id.quick_tile_reg};
        int[] gridIcons = {R.id.quick_icon_ins, R.id.quick_icon_puc, R.id.quick_icon_fit, R.id.quick_icon_reg};
        int[] gridLabels = {R.id.quick_label_ins, R.id.quick_label_puc, R.id.quick_label_fit, R.id.quick_label_reg};
        for (int i = 0; i < gridTiles.length; i++) {
            WidgetScaleHelper.setPaddingDp(context, views, gridTiles[i], 10f * s, 8f * s, 10f * s, 8f * s);
            WidgetScaleHelper.setSizeDp(views, gridIcons[i], iconDp, iconDp, canResize);
            WidgetScaleHelper.setTextSp(views, gridLabels[i], labelSp);
        }

        WidgetScaleHelper.setPaddingDp(context, views, R.id.quick_tile_pending, 11f * s, 8f * s, 11f * s, 8f * s);
        WidgetScaleHelper.setSizeDp(views, R.id.quick_icon_pending, 14f * s, 14f * s, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.quick_pending_label, 6f * s, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.quick_pending_label, labelSp);
        WidgetScaleHelper.setTextSp(views, R.id.quick_pending_count, labelSp);

        views.setOnClickPendingIntent(
            R.id.quick_tile_ins,
            WidgetIntentHelper.createAppRouteIntent(context, "add:insurance", 602)
        );
        views.setOnClickPendingIntent(
            R.id.quick_tile_puc,
            WidgetIntentHelper.createAppRouteIntent(context, "add:puc", 603)
        );
        views.setOnClickPendingIntent(
            R.id.quick_tile_fit,
            WidgetIntentHelper.createAppRouteIntent(context, "add:fitness", 604)
        );
        views.setOnClickPendingIntent(
            R.id.quick_tile_reg,
            WidgetIntentHelper.createAppRouteIntent(context, "add:registration", 605)
        );
        views.setOnClickPendingIntent(
            R.id.quick_tile_pending,
            WidgetIntentHelper.createAppRouteIntent(context, "add:pending", 606)
        );
        return views;
    }

    public static void updateExpiriesMedium(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        WidgetDataStore.Snapshot snapshot
    ) {
        WidgetScaleHelper.updateWidgetsResponsively(
            context,
            manager,
            appWidgetIds,
            WidgetScaleHelper.defaultMediumWidthDp(context),
            WidgetScaleHelper.defaultMediumHeightDp(context),
            (availW, availH, canResize) -> buildExpiriesMediumViews(
                context, snapshot, availW, availH, canResize
            )
        );
        manager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.medium_list_view);
    }

    private static RemoteViews buildExpiriesMediumViews(
        Context context,
        WidgetDataStore.Snapshot snapshot,
        float availW,
        float availH,
        boolean canResize
    ) {
        WidgetTheme theme = WidgetTheme.fromKey(snapshot.widgetTheme);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_expiries_medium);
        WidgetScaleHelper.applyFullSlotBounds(views, android.R.id.background, canResize);

        float scaleW = availW / BASE_MED_W_DP;
        float scaleH = availH / BASE_MED_H_DP;
        float uniScale = WidgetScaleHelper.clamp(scaleW * 0.55f + scaleH * 0.45f, 0.72f, 1.85f);
        float textScale = WidgetScaleHelper.clamp(Math.min(scaleW * 1.15f, scaleW * 0.65f + scaleH * 0.35f), 0.75f, 1.65f);

        views.setInt(android.R.id.background, "setBackgroundResource", theme.cardBgRes);
        views.setInt(R.id.medium_divider, "setBackgroundColor", theme.hairline);

        int ringDp = Math.max(48, Math.round(72f * WidgetScaleHelper.clamp(Math.min(scaleW, scaleH), 0.72f, 1.9f)));
        Bitmap ringBitmap = WidgetRingRenderer.renderDualExpiryRing(
            context, ringDp, snapshot.urgentCount, snapshot.weekCount, theme
        );
        views.setImageViewBitmap(R.id.ring_image, ringBitmap);
        views.setTextViewText(R.id.ring_center_value, String.valueOf(snapshot.urgentCount));
        views.setTextColor(R.id.ring_center_value, theme.ink);
        views.setTextViewText(R.id.medium_week_link, snapshot.queueTotalCount + " Queue");
        views.setTextColor(R.id.medium_week_link, theme.muted);

        WidgetScaleHelper.setUniformPaddingDp(context, views, android.R.id.background, 14f * uniScale);
        WidgetScaleHelper.setWidthDp(views, R.id.left_summary_area, 90f * WidgetScaleHelper.clamp(scaleW, 0.75f, 1.55f), canResize);
        WidgetScaleHelper.setSizeDp(views, R.id.medium_ring_box, ringDp, ringDp, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.ring_center_value, WidgetScaleHelper.safeSp(context, 22f * uniScale));
        WidgetScaleHelper.setMarginTopDp(views, R.id.medium_week_link, 7f * uniScale, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.medium_week_link, WidgetScaleHelper.safeSp(context, 11.5f * textScale));

        float divMargin = 11f * textScale;
        WidgetScaleHelper.setMarginStartDp(views, R.id.medium_divider, divMargin, canResize);
        WidgetScaleHelper.setMarginEndDp(views, R.id.medium_divider, divMargin, canResize);

        views.setInt(R.id.medium_empty_box, "setBackgroundResource", theme.tileBgRes);
        views.setTextColor(R.id.medium_empty_title, theme.ink);
        views.setTextColor(R.id.medium_empty_sub, theme.muted);
        if (!snapshot.hasSynced) {
            views.setTextViewText(R.id.medium_empty_title, "Syncing Shreenath Auto");
            views.setTextViewText(R.id.medium_empty_sub, "Tap to open app & load data");
        } else if (snapshot.pendingPolicyCount > 0 && snapshot.expiryItems.isEmpty()) {
            views.setTextViewText(R.id.medium_empty_title, "No renewals due now");
            views.setTextViewText(R.id.medium_empty_sub, snapshot.pendingPolicyCount + " Pending Policies ›");
        } else {
            views.setTextViewText(R.id.medium_empty_title, "All caught up");
            views.setTextViewText(R.id.medium_empty_sub, "Tap to open Notifications ›");
        }

        Intent svcIntent = new Intent(context, WidgetRemoteListService.class);
        svcIntent.putExtra(WidgetRemoteListService.EXTRA_WIDGET_KIND, WidgetRemoteListService.KIND_MEDIUM_EXPIRIES);
        svcIntent.setData(Uri.parse(
            "shreenathauto://list/" + WidgetRemoteListService.KIND_MEDIUM_EXPIRIES + "/" + theme.key
        ));
        views.setRemoteAdapter(R.id.medium_list_view, svcIntent);
        views.setEmptyView(R.id.medium_list_view, R.id.medium_empty_box);
        views.setPendingIntentTemplate(
            R.id.medium_list_view,
            WidgetIntentHelper.createDispatchTemplateIntent(context, 330)
        );

        views.setOnClickPendingIntent(
            R.id.left_summary_area,
            WidgetIntentHelper.createAppRouteIntent(context, "notifications", 301)
        );
        views.setOnClickPendingIntent(
            R.id.medium_empty_box,
            WidgetIntentHelper.createAppRouteIntent(
                context,
                !snapshot.hasSynced
                    ? "dashboard"
                    : (snapshot.pendingPolicyCount > 0 && snapshot.expiryItems.isEmpty() ? "pending_policy" : "notifications"),
                302
            )
        );

        return views;
    }

    /**
     * 4B Combined 4x2 Widget: 1 · Expiries Ring (Left) + 3 · 5-Section Add (Right)
     */
    public static void updateCategoryOverview(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        WidgetDataStore.Snapshot snapshot
    ) {
        WidgetScaleHelper.updateWidgetsResponsively(
            context,
            manager,
            appWidgetIds,
            WidgetScaleHelper.defaultMediumWidthDp(context),
            WidgetScaleHelper.defaultMediumHeightDp(context),
            (availW, availH, canResize) -> buildCombinedMediumViews(
                context, snapshot, availW, availH, canResize
            )
        );
    }

    private static RemoteViews buildCombinedMediumViews(
        Context context,
        WidgetDataStore.Snapshot snapshot,
        float availW,
        float availH,
        boolean canResize
    ) {
        WidgetTheme theme = WidgetTheme.fromKey(snapshot.widgetTheme);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_category_overview);
        WidgetScaleHelper.applyFullSlotBounds(views, android.R.id.background, canResize);

        float scaleW = availW / BASE_MED_W_DP;
        float scaleH = availH / BASE_MED_H_DP;
        float uniScale = WidgetScaleHelper.clamp(scaleW * 0.5f + scaleH * 0.5f, 0.72f, 1.85f);
        float textScale = WidgetScaleHelper.clamp(Math.min(scaleW * 1.15f, scaleW * 0.65f + scaleH * 0.35f), 0.75f, 1.65f);

        views.setInt(android.R.id.background, "setBackgroundResource", theme.cardBgRes);
        views.setInt(R.id.combo_divider, "setBackgroundColor", theme.hairline);

        // Left: Expiries Ring
        int ringDp = Math.max(54, Math.round(88f * WidgetScaleHelper.clamp(Math.min(scaleW, scaleH), 0.72f, 1.9f)));
        Bitmap ringBitmap = WidgetRingRenderer.renderDualExpiryRing(
            context, ringDp, snapshot.urgentCount, snapshot.weekCount, theme
        );
        views.setImageViewBitmap(R.id.combo_ring_image, ringBitmap);
        views.setTextViewText(R.id.combo_ring_center, String.valueOf(snapshot.urgentCount));
        views.setTextColor(R.id.combo_ring_center, theme.ink);

        views.setTextViewText(R.id.combo_legend_exp, snapshot.expiredCount + " Exp");
        views.setTextViewText(R.id.combo_legend_today, snapshot.todayCount + " Today");
        views.setTextViewText(R.id.combo_legend_week, snapshot.weekCount + " Wk");
        views.setTextColor(R.id.combo_legend_exp, theme.ink);
        views.setTextColor(R.id.combo_legend_today, theme.ink);
        views.setTextColor(R.id.combo_legend_week, theme.ink);

        views.setInt(R.id.combo_dot_exp, "setColorFilter", theme.redDot);
        views.setInt(R.id.combo_dot_today, "setColorFilter", theme.amberDot);
        views.setInt(R.id.combo_dot_week, "setColorFilter", theme.blue);

        WidgetScaleHelper.setUniformPaddingDp(context, views, android.R.id.background, 13f * uniScale);
        WidgetScaleHelper.setSizeDp(views, R.id.combo_ring_box, ringDp, ringDp, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.combo_ring_center, WidgetScaleHelper.safeSp(context, 23f * uniScale));

        float dotDp = 6f * uniScale;
        WidgetScaleHelper.setSizeDp(views, R.id.combo_dot_exp, dotDp, dotDp, canResize);
        WidgetScaleHelper.setSizeDp(views, R.id.combo_dot_today, dotDp, dotDp, canResize);
        WidgetScaleHelper.setSizeDp(views, R.id.combo_dot_week, dotDp, dotDp, canResize);
        float legSp = WidgetScaleHelper.safeSp(context, 10f * textScale);
        WidgetScaleHelper.setTextSp(views, R.id.combo_legend_exp, legSp);
        WidgetScaleHelper.setTextSp(views, R.id.combo_legend_today, legSp);
        WidgetScaleHelper.setTextSp(views, R.id.combo_legend_week, legSp);

        float divM = 11f * textScale;
        WidgetScaleHelper.setMarginStartDp(views, R.id.combo_divider, divM, canResize);
        WidgetScaleHelper.setMarginEndDp(views, R.id.combo_divider, divM, canResize);

        // Right: 5-Section Add
        int[] tiles = {
            R.id.combo_tile_ins, R.id.combo_tile_puc, R.id.combo_tile_fit,
            R.id.combo_tile_reg, R.id.combo_tile_pending
        };
        for (int id : tiles) {
            views.setInt(id, "setBackgroundResource", theme.tileBgRes);
        }

        views.setInt(R.id.combo_ico_ins, "setColorFilter", theme.blue);
        views.setInt(R.id.combo_ico_puc, "setColorFilter", theme.green);
        views.setInt(R.id.combo_ico_fit, "setColorFilter", theme.purple);
        views.setInt(R.id.combo_ico_reg, "setColorFilter", theme.amber);
        views.setInt(R.id.combo_ico_pen, "setColorFilter", theme.redDot);

        int[] labels = {
            R.id.combo_lbl_ins, R.id.combo_lbl_puc, R.id.combo_lbl_fit,
            R.id.combo_lbl_reg, R.id.combo_lbl_pen
        };
        for (int id : labels) {
            views.setTextColor(id, theme.ink);
        }
        views.setTextViewText(R.id.combo_cnt_pen, snapshot.pendingFeesCount + " ›");
        views.setTextColor(R.id.combo_cnt_pen, theme.muted);

        WidgetScaleHelper.setMarginTopDp(views, R.id.combo_grid_row2, 6f * uniScale, canResize);
        WidgetScaleHelper.setMarginTopDp(views, R.id.combo_tile_pending, 6f * uniScale, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.combo_tile_puc, 6f * textScale, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.combo_tile_reg, 6f * textScale, canResize);

        float iconDp = 14f * uniScale;
        float tileSp = WidgetScaleHelper.safeSp(context, 10.5f * textScale);
        int[] gTiles = {R.id.combo_tile_ins, R.id.combo_tile_puc, R.id.combo_tile_fit, R.id.combo_tile_reg};
        int[] gIcons = {R.id.combo_ico_ins, R.id.combo_ico_puc, R.id.combo_ico_fit, R.id.combo_ico_reg};
        int[] gLabels = {R.id.combo_lbl_ins, R.id.combo_lbl_puc, R.id.combo_lbl_fit, R.id.combo_lbl_reg};
        for (int i = 0; i < gTiles.length; i++) {
            WidgetScaleHelper.setPaddingDp(context, views, gTiles[i], 8f * textScale, 6f * uniScale, 8f * textScale, 6f * uniScale);
            WidgetScaleHelper.setSizeDp(views, gIcons[i], iconDp, iconDp, canResize);
            WidgetScaleHelper.setTextSp(views, gLabels[i], tileSp);
        }

        WidgetScaleHelper.setPaddingDp(context, views, R.id.combo_tile_pending, 9f * textScale, 6f * uniScale, 9f * textScale, 6f * uniScale);
        WidgetScaleHelper.setSizeDp(views, R.id.combo_ico_pen, 13f * uniScale, 13f * uniScale, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.combo_lbl_pen, tileSp);
        WidgetScaleHelper.setTextSp(views, R.id.combo_cnt_pen, tileSp);

        views.setOnClickPendingIntent(
            R.id.combo_left_ring,
            WidgetIntentHelper.createAppRouteIntent(context, "notifications", 700)
        );
        views.setOnClickPendingIntent(
            R.id.combo_tile_ins,
            WidgetIntentHelper.createAppRouteIntent(context, "add:insurance", 701)
        );
        views.setOnClickPendingIntent(
            R.id.combo_tile_puc,
            WidgetIntentHelper.createAppRouteIntent(context, "add:puc", 702)
        );
        views.setOnClickPendingIntent(
            R.id.combo_tile_fit,
            WidgetIntentHelper.createAppRouteIntent(context, "add:fitness", 703)
        );
        views.setOnClickPendingIntent(
            R.id.combo_tile_reg,
            WidgetIntentHelper.createAppRouteIntent(context, "add:registration", 704)
        );
        views.setOnClickPendingIntent(
            R.id.combo_tile_pending,
            WidgetIntentHelper.createAppRouteIntent(context, "add:pending", 705)
        );
        return views;
    }

    public static void updateDailyDeskLarge(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        WidgetDataStore.Snapshot snapshot
    ) {
        float fallbackSide = WidgetScaleHelper.defaultLargeSideDp(context);
        WidgetScaleHelper.updateWidgetsResponsively(
            context,
            manager,
            appWidgetIds,
            fallbackSide,
            fallbackSide,
            (availW, availH, canResize) -> buildDailyDeskViews(
                context, snapshot, availW, availH, canResize
            )
        );
        manager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.desk_list_view);
    }

    private static RemoteViews buildDailyDeskViews(
        Context context,
        WidgetDataStore.Snapshot snapshot,
        float availW,
        float availH,
        boolean canResize
    ) {
        WidgetTheme theme = WidgetTheme.fromKey(snapshot.widgetTheme);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_daily_desk);
        float sideDp = WidgetScaleHelper.applySquareCardBounds(
            views, android.R.id.background, availW, availH, 160f, 580f, canResize
        );
        float s = WidgetScaleHelper.clamp(sideDp / BASE_LARGE_SIDE_DP, 0.62f, 1.75f);

        views.setInt(android.R.id.background, "setBackgroundResource", theme.cardBgRes);
        views.setInt(R.id.desk_top_hairline, "setBackgroundColor", theme.hairline);
        views.setInt(R.id.desk_bottom_hairline, "setBackgroundColor", theme.hairline);
        views.setInt(R.id.desk_kpi_div1, "setBackgroundColor", theme.hairline);
        views.setInt(R.id.desk_kpi_div2, "setBackgroundColor", theme.hairline);

        int ringDp = Math.max(34, Math.round(44f * s));
        Bitmap ringBitmap = WidgetRingRenderer.renderDualExpiryRing(
            context, ringDp, snapshot.urgentCount, snapshot.weekCount, theme
        );
        views.setImageViewBitmap(R.id.ring_image, ringBitmap);
        views.setTextViewText(R.id.ring_center_value, String.valueOf(snapshot.urgentCount));
        views.setTextColor(R.id.ring_center_value, theme.ink);

        views.setTextViewText(R.id.kpi_due_val, String.valueOf(snapshot.queueTotalCount));
        views.setTextColor(R.id.kpi_due_val, theme.ink);
        views.setTextColor(R.id.kpi_due_label, theme.red);

        views.setTextViewText(R.id.kpi_policies_val, String.valueOf(snapshot.pendingPolicyCount));
        views.setTextColor(R.id.kpi_policies_val, theme.ink);
        views.setTextColor(R.id.kpi_policies_label, theme.muted);

        views.setTextViewText(R.id.kpi_fees_val, snapshot.pendingFeesCompact);
        views.setTextColor(R.id.kpi_fees_val, theme.ink);
        views.setTextColor(R.id.kpi_fees_label, theme.muted);

        WidgetScaleHelper.setPaddingDp(context, views, android.R.id.background, 17f * s, 16f * s, 17f * s, 16f * s);
        WidgetScaleHelper.setSizeDp(views, R.id.desk_ring_container, ringDp, ringDp, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.ring_center_value, WidgetScaleHelper.safeSp(context, 13f * s));

        float kpiValSp = WidgetScaleHelper.safeSp(context, 18f * s);
        float kpiLblSp = WidgetScaleHelper.safeSp(context, 10.5f * s);
        WidgetScaleHelper.setTextSp(views, R.id.kpi_due_val, kpiValSp);
        WidgetScaleHelper.setTextSp(views, R.id.kpi_policies_val, kpiValSp);
        WidgetScaleHelper.setTextSp(views, R.id.kpi_fees_val, kpiValSp);
        WidgetScaleHelper.setTextSp(views, R.id.kpi_due_label, kpiLblSp);
        WidgetScaleHelper.setTextSp(views, R.id.kpi_policies_label, kpiLblSp);
        WidgetScaleHelper.setTextSp(views, R.id.kpi_fees_label, kpiLblSp);
        WidgetScaleHelper.setMarginStartDp(views, R.id.desk_kpi_div1, 13f * s, canResize);
        WidgetScaleHelper.setMarginEndDp(views, R.id.desk_kpi_div1, 13f * s, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.desk_kpi_div2, 13f * s, canResize);
        WidgetScaleHelper.setMarginEndDp(views, R.id.desk_kpi_div2, 13f * s, canResize);

        // Bottom 5 Section mini buttons
        int[] miniTiles = {
            R.id.desk_add_ins, R.id.desk_add_puc, R.id.desk_add_fit,
            R.id.desk_add_reg, R.id.desk_add_pen
        };
        for (int id : miniTiles) {
            views.setInt(id, "setBackgroundResource", theme.miniTileBgRes);
            WidgetScaleHelper.setPaddingDp(context, views, id, 4f * s, 6f * s, 4f * s, 6f * s);
        }
        views.setInt(R.id.desk_ico_ins, "setColorFilter", theme.blue);
        views.setInt(R.id.desk_ico_puc, "setColorFilter", theme.green);
        views.setInt(R.id.desk_ico_fit, "setColorFilter", theme.purple);
        views.setInt(R.id.desk_ico_reg, "setColorFilter", theme.amber);
        views.setInt(R.id.desk_ico_pen, "setColorFilter", theme.redDot);

        int[] miniIcons = {
            R.id.desk_ico_ins, R.id.desk_ico_puc, R.id.desk_ico_fit,
            R.id.desk_ico_reg, R.id.desk_ico_pen
        };
        int[] miniLabels = {
            R.id.desk_lbl_ins, R.id.desk_lbl_puc, R.id.desk_lbl_fit,
            R.id.desk_lbl_reg, R.id.desk_lbl_pen
        };
        float miniIconDp = 14f * s;
        float miniLblSp = WidgetScaleHelper.safeSp(context, 10f * s);
        for (int i = 0; i < miniIcons.length; i++) {
            WidgetScaleHelper.setSizeDp(views, miniIcons[i], miniIconDp, miniIconDp, canResize);
            WidgetScaleHelper.setTextSp(views, miniLabels[i], miniLblSp);
            views.setTextColor(miniLabels[i], theme.ink);
        }
        WidgetScaleHelper.setMarginTopDp(views, R.id.desk_btn_row, 8f * s, canResize);

        views.setTextColor(R.id.desk_empty_title, theme.ink);
        views.setTextColor(R.id.desk_empty_sub, theme.muted);
        if (!snapshot.hasSynced) {
            views.setTextViewText(R.id.desk_empty_title, "Open app once to sync");
            views.setTextViewText(R.id.desk_empty_sub, "Live vehicles & pending policies appear here");
        } else {
            views.setTextViewText(R.id.desk_empty_title, "All reminders caught up");
            views.setTextViewText(R.id.desk_empty_sub, "Tap any section below to add a record");
        }

        Intent svcIntent = new Intent(context, WidgetRemoteListService.class);
        svcIntent.putExtra(WidgetRemoteListService.EXTRA_WIDGET_KIND, WidgetRemoteListService.KIND_DAILY_DESK);
        svcIntent.setData(Uri.parse(
            "shreenathauto://list/" + WidgetRemoteListService.KIND_DAILY_DESK + "/" + theme.key
        ));
        views.setRemoteAdapter(R.id.desk_list_view, svcIntent);
        views.setEmptyView(R.id.desk_list_view, R.id.desk_empty_view);
        views.setPendingIntentTemplate(
            R.id.desk_list_view,
            WidgetIntentHelper.createDispatchTemplateIntent(context, 430)
        );

        views.setOnClickPendingIntent(
            R.id.desk_ring_container,
            WidgetIntentHelper.createAppRouteIntent(context, "notifications", 404)
        );
        views.setOnClickPendingIntent(
            R.id.kpi_due_btn,
            WidgetIntentHelper.createAppRouteIntent(context, "notifications", 405)
        );
        views.setOnClickPendingIntent(
            R.id.kpi_policies_btn,
            WidgetIntentHelper.createAppRouteIntent(context, "pending_policy", 406)
        );
        views.setOnClickPendingIntent(
            R.id.kpi_fees_btn,
            WidgetIntentHelper.createAppRouteIntent(context, "record:pending", 407)
        );
        views.setOnClickPendingIntent(
            R.id.desk_add_ins,
            WidgetIntentHelper.createAppRouteIntent(context, "add:insurance", 408)
        );
        views.setOnClickPendingIntent(
            R.id.desk_add_puc,
            WidgetIntentHelper.createAppRouteIntent(context, "add:puc", 409)
        );
        views.setOnClickPendingIntent(
            R.id.desk_add_fit,
            WidgetIntentHelper.createAppRouteIntent(context, "add:fitness", 410)
        );
        views.setOnClickPendingIntent(
            R.id.desk_add_reg,
            WidgetIntentHelper.createAppRouteIntent(context, "add:registration", 411)
        );
        views.setOnClickPendingIntent(
            R.id.desk_add_pen,
            WidgetIntentHelper.createAppRouteIntent(context, "add:pending", 412)
        );

        return views;
    }

    public static void updateCollectionsLarge(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        WidgetDataStore.Snapshot snapshot
    ) {
        float fallbackSide = WidgetScaleHelper.defaultLargeSideDp(context);
        WidgetScaleHelper.updateWidgetsResponsively(
            context,
            manager,
            appWidgetIds,
            fallbackSide,
            fallbackSide,
            (availW, availH, canResize) -> buildCollectionsLargeViews(
                context, snapshot, availW, availH, canResize
            )
        );
        manager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.coll_list_view);
    }

    private static RemoteViews buildCollectionsLargeViews(
        Context context,
        WidgetDataStore.Snapshot snapshot,
        float availW,
        float availH,
        boolean canResize
    ) {
        WidgetTheme theme = WidgetTheme.fromKey(snapshot.widgetTheme);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_collections_large);
        float sideDp = WidgetScaleHelper.applySquareCardBounds(
            views, android.R.id.background, availW, availH, 160f, 580f, canResize
        );
        float s = WidgetScaleHelper.clamp(sideDp / BASE_LARGE_SIDE_DP, 0.62f, 1.75f);

        views.setInt(android.R.id.background, "setBackgroundResource", theme.cardBgRes);
        views.setInt(R.id.coll_top_hairline, "setBackgroundColor", theme.hairline);
        views.setInt(R.id.coll_bottom_hairline, "setBackgroundColor", theme.hairline);

        views.setTextViewText(R.id.coll_total_amount, snapshot.pendingFeesFormatted);
        views.setTextColor(R.id.coll_total_amount, theme.ink);

        views.setInt(R.id.coll_dot_overdue, "setColorFilter", theme.redDot);
        views.setTextViewText(R.id.coll_overdue_label, snapshot.pendingFeesOverdueCount + " Overdue");
        views.setTextColor(R.id.coll_overdue_label, theme.red);
        views.setTextColor(R.id.coll_accounts_sep, theme.muted);
        views.setTextViewText(R.id.coll_accounts_label, snapshot.pendingFeesCount + " Accounts");
        views.setTextColor(R.id.coll_accounts_label, theme.muted);

        views.setTextViewText(R.id.coll_branch_badge, snapshot.branchLabel);
        views.setTextColor(R.id.coll_branch_badge, theme.muted);

        views.setTextColor(R.id.coll_all_prefix, theme.muted);
        views.setTextViewText(R.id.coll_all_label, "All " + snapshot.pendingFeesCount + " ›");
        views.setTextColor(R.id.coll_all_label, theme.blue);

        WidgetScaleHelper.setPaddingDp(context, views, android.R.id.background, 17f * s, 16f * s, 17f * s, 16f * s);
        WidgetScaleHelper.setTextSp(views, R.id.coll_total_amount, WidgetScaleHelper.safeSp(context, 28f * s));
        WidgetScaleHelper.setSizeDp(views, R.id.coll_dot_overdue, 6f * s, 6f * s, canResize);
        float subSp = WidgetScaleHelper.safeSp(context, 11.5f * s);
        WidgetScaleHelper.setTextSp(views, R.id.coll_overdue_label, subSp);
        WidgetScaleHelper.setTextSp(views, R.id.coll_accounts_sep, subSp);
        WidgetScaleHelper.setTextSp(views, R.id.coll_accounts_label, subSp);
        WidgetScaleHelper.setTextSp(views, R.id.coll_branch_badge, WidgetScaleHelper.safeSp(context, 11f * s));
        WidgetScaleHelper.setTextSp(views, R.id.coll_all_prefix, WidgetScaleHelper.safeSp(context, 11f * s));
        WidgetScaleHelper.setTextSp(views, R.id.coll_all_label, WidgetScaleHelper.safeSp(context, 12f * s));

        views.setTextColor(R.id.coll_empty_title, theme.ink);
        views.setTextColor(R.id.coll_empty_sub, theme.muted);
        if (!snapshot.hasSynced) {
            views.setTextViewText(R.id.coll_empty_title, "Open app once to sync");
            views.setTextViewText(R.id.coll_empty_sub, "Unpaid balance accounts appear here");
        } else {
            views.setTextViewText(R.id.coll_empty_title, "No pending fees");
            views.setTextViewText(R.id.coll_empty_sub, "All client accounts are settled");
        }

        Intent svcIntent = new Intent(context, WidgetRemoteListService.class);
        svcIntent.putExtra(WidgetRemoteListService.EXTRA_WIDGET_KIND, WidgetRemoteListService.KIND_COLLECTIONS);
        svcIntent.setData(Uri.parse(
            "shreenathauto://list/" + WidgetRemoteListService.KIND_COLLECTIONS + "/" + theme.key
        ));
        views.setRemoteAdapter(R.id.coll_list_view, svcIntent);
        views.setEmptyView(R.id.coll_list_view, R.id.coll_empty_box);
        views.setPendingIntentTemplate(
            R.id.coll_list_view,
            WidgetIntentHelper.createDispatchTemplateIntent(context, 930)
        );

        views.setOnClickPendingIntent(
            R.id.coll_hero_card,
            WidgetIntentHelper.createAppRouteIntent(context, "record:pending", 901)
        );
        views.setOnClickPendingIntent(
            R.id.coll_all_btn,
            WidgetIntentHelper.createAppRouteIntent(context, "record:pending", 902)
        );
        return views;
    }

    public static void updateCategoryBar(
        Context context,
        AppWidgetManager manager,
        int[] appWidgetIds,
        WidgetDataStore.Snapshot snapshot
    ) {
        WidgetScaleHelper.updateWidgetsResponsively(
            context,
            manager,
            appWidgetIds,
            WidgetScaleHelper.defaultMediumWidthDp(context),
            WidgetScaleHelper.defaultBarHeightDp(context),
            (availW, availH, canResize) -> buildCategoryBarViews(
                context, snapshot, availW, availH, canResize
            )
        );
    }

    private static RemoteViews buildCategoryBarViews(
        Context context,
        WidgetDataStore.Snapshot snapshot,
        float availW,
        float availH,
        boolean canResize
    ) {
        WidgetTheme theme = WidgetTheme.fromKey(snapshot != null ? snapshot.widgetTheme : WidgetTheme.LIGHT);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_category_bar);

        views.setInt(android.R.id.background, "setBackgroundResource", theme.pillBgRes);
        views.setInt(R.id.bar_search_btn, "setBackgroundResource", theme.capsuleBgRes);
        views.setInt(R.id.bar_search_icon, "setColorFilter", theme.muted);
        views.setTextColor(R.id.bar_search_label, theme.muted);
        views.setInt(R.id.bar_add_btn, "setBackgroundResource", theme.blueSolidBtnBgRes);
        views.setInt(R.id.bar_message_btn, "setBackgroundResource", theme.blueSoftBtnBgRes);
        views.setInt(R.id.bar_message_icon, "setColorFilter", theme.blue);

        float shellH = WidgetScaleHelper.clamp(availH * 0.84f, 54f, 114f);
        float scaleW = availW / 245f;
        float scaleH = shellH / BASE_BAR_H_DP;
        float s = WidgetScaleHelper.clamp(Math.min(scaleW, scaleH), 0.80f, 1.75f);

        float pillH = 48f * s;
        float vPad = Math.max(4f, (shellH - pillH) * 0.5f);
        float hPad = Math.max(6f, 7f * s);
        WidgetScaleHelper.setHeightDp(views, android.R.id.background, shellH, canResize);
        WidgetScaleHelper.setPaddingDp(context, views, android.R.id.background, hPad, vPad, hPad, vPad);

        WidgetScaleHelper.setHeightDp(views, R.id.bar_search_btn, pillH, canResize);
        WidgetScaleHelper.setPaddingDp(context, views, R.id.bar_search_btn, 15f * s, 0f, 15f * s, 0f);
        WidgetScaleHelper.setSizeDp(views, R.id.bar_search_icon, 17f * s, 17f * s, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.bar_search_label, 9f * s, canResize);
        WidgetScaleHelper.setTextSp(views, R.id.bar_search_label, WidgetScaleHelper.safeSp(context, 14f * s));

        float btnGap = 7f * s;
        float btnIcon = 20f * s;
        WidgetScaleHelper.setSizeDp(views, R.id.bar_add_btn, pillH, pillH, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.bar_add_btn, btnGap, canResize);
        WidgetScaleHelper.setSizeDp(views, R.id.bar_add_icon, btnIcon, btnIcon, canResize);

        WidgetScaleHelper.setSizeDp(views, R.id.bar_message_btn, pillH, pillH, canResize);
        WidgetScaleHelper.setMarginStartDp(views, R.id.bar_message_btn, btnGap, canResize);
        WidgetScaleHelper.setSizeDp(views, R.id.bar_message_icon, btnIcon * 0.95f, btnIcon * 0.95f, canResize);

        views.setOnClickPendingIntent(
            android.R.id.background,
            WidgetIntentHelper.createAppRouteIntent(context, "search", 500)
        );
        views.setOnClickPendingIntent(
            R.id.bar_search_btn,
            WidgetIntentHelper.createAppRouteIntent(context, "search", 501)
        );
        views.setOnClickPendingIntent(
            R.id.bar_add_btn,
            WidgetIntentHelper.createAppRouteIntent(context, "add", 502)
        );
        views.setOnClickPendingIntent(
            R.id.bar_message_btn,
            WidgetIntentHelper.createAppRouteIntent(context, "instant", 503)
        );
        return views;
    }
}

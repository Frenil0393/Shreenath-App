package com.shreenath.auto.widgets;

import android.content.Context;
import android.content.res.Configuration;

import com.shreenath.auto.R;

/**
 * Resolves Android widget visual palettes ("light" and "dark") directly from
 * the device system night-mode configuration so every card surface, hairline,
 * button, dot, icon tint, and dual progress ring follows the Android OS theme.
 */
public final class WidgetTheme {
    public static final String LIGHT = "light";
    public static final String DARK = "dark";

    public final String key;
    public final boolean isDarkSurface;

    // Text & divider colors
    public final int ink;
    public final int muted;
    public final int faint;
    public final int hairline;

    // Semantic accent colors
    public final int blue;
    public final int blueSolid;
    public final int green;
    public final int wa;
    public final int red;
    public final int redDot;
    public final int amber;
    public final int amberDot;
    public final int purple;
    public final int ringRed;
    public final int ringRedTrack;
    public final int ringBlue;
    public final int ringBlueTrack;

    // Drawable resources (resolved automatically via Day/Night qualifiers too)
    public final int cardBgRes;
    public final int pillBgRes;
    public final int tileBgRes;
    public final int miniTileBgRes;
    public final int capsuleBgRes;
    public final int circleBtnBgRes;
    public final int waBtnBgRes;
    public final int blueSolidBtnBgRes;
    public final int blueSoftBtnBgRes;
    public final int settleIdleBgRes;
    public final int settleDoneBgRes;
    public final int amountPillGreenRes;
    public final int amountPillNeutralRes;

    private WidgetTheme(
        String key,
        boolean isDarkSurface,
        int ink,
        int muted,
        int faint,
        int hairline,
        int blue,
        int blueSolid,
        int green,
        int wa,
        int red,
        int redDot,
        int amber,
        int amberDot,
        int purple,
        int ringRed,
        int ringRedTrack,
        int ringBlue,
        int ringBlueTrack
    ) {
        this.key = key;
        this.isDarkSurface = isDarkSurface;
        this.ink = ink;
        this.muted = muted;
        this.faint = faint;
        this.hairline = hairline;
        this.blue = blue;
        this.blueSolid = blueSolid;
        this.green = green;
        this.wa = wa;
        this.red = red;
        this.redDot = redDot;
        this.amber = amber;
        this.amberDot = amberDot;
        this.purple = purple;
        this.ringRed = ringRed;
        this.ringRedTrack = ringRedTrack;
        this.ringBlue = ringBlue;
        this.ringBlueTrack = ringBlueTrack;
        this.cardBgRes = R.drawable.widget_bg_system;
        this.pillBgRes = R.drawable.widget_pill_system;
        this.tileBgRes = R.drawable.widget_tile_system;
        this.miniTileBgRes = R.drawable.widget_tile_mini_system;
        this.capsuleBgRes = R.drawable.widget_capsule_system;
        this.circleBtnBgRes = R.drawable.widget_btn_circle_system;
        this.waBtnBgRes = R.drawable.widget_btn_wa_system;
        this.blueSolidBtnBgRes = R.drawable.widget_btn_blue_solid_system;
        this.blueSoftBtnBgRes = R.drawable.widget_btn_blue_soft_system;
        this.settleIdleBgRes = R.drawable.widget_settle_idle_system;
        this.settleDoneBgRes = R.drawable.widget_settle_done_system;
        this.amountPillGreenRes = R.drawable.widget_amount_pill_green_system;
        this.amountPillNeutralRes = R.drawable.widget_amount_pill_neutral_system;
    }

    public static boolean isSystemDarkMode(Context context) {
        if (context == null) return false;
        int nightMask = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMask == Configuration.UI_MODE_NIGHT_YES;
    }

    public static String resolveSystemKey(Context context) {
        return isSystemDarkMode(context) ? DARK : LIGHT;
    }

    public static WidgetTheme fromContext(Context context) {
        return fromKey(resolveSystemKey(context));
    }

    public static String normalize(String raw) {
        if (raw == null) return LIGHT;
        String cleaned = raw.trim().toLowerCase();
        if (DARK.equals(cleaned)) return DARK;
        return LIGHT;
    }

    public static WidgetTheme fromKey(String rawKey) {
        String key = normalize(rawKey);
        if (DARK.equals(key)) {
            return new WidgetTheme(
                DARK,
                true,
                0xFFF5F5F7,
                0xFFA1A1A6,
                0xFF6E6E73,
                0x1FFFFFFF,
                0xFF2997FF,
                0xFF0A84FF,
                0xFF32D74B,
                0xFF25D366,
                0xFFFF6961,
                0xFFFF453A,
                0xFFFFB340,
                0xFFFF9F0A,
                0xFFDA8FFF,
                0xFFFF453A,
                0x38FF453A,
                0xFF0A84FF,
                0x382997FF
            );
        }

        return new WidgetTheme(
            LIGHT,
            false,
            0xFF1D1D1F,
            0xFF6E6E73,
            0xFF8E8E93,
            0x173C3C43,
            0xFF0066CC,
            0xFF0066CC,
            0xFF248A3D,
            0xFF22C55E,
            0xFFD70015,
            0xFFFF3B30,
            0xFFB25000,
            0xFFFF9500,
            0xFF8944AB,
            0xFFFF3B30,
            0x1FFF3B30,
            0xFF007AFF,
            0x1F0066CC
        );
    }

    public int colorForCategoryDot(String recordType) {
        if ("puc".equals(recordType)) return green;
        if ("fitness".equals(recordType)) return purple;
        if ("registration".equals(recordType)) return amberDot;
        if ("pending".equals(recordType)) return redDot;
        return blue;
    }

    public int colorForUrgency(int days) {
        if (days < 0) return red;
        if (days == 0) return amber;
        return blue;
    }
}

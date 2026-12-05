package com.shreenath.auto.widgets;

import com.shreenath.auto.R;

/**
 * Resolves explicit Android widget visual theme palettes ("frosted", "light", "dark")
 * chosen from Mobile Settings so every card surface, hairline, button, dot, icon tint,
 * and dual progress ring renders cohesively across all 8 home screen widgets.
 */
public final class WidgetTheme {
    public static final String LIGHT = "light";
    public static final String DARK = "dark";
    public static final String FROSTED = "frosted";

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

    // Drawable resources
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
        int ringBlueTrack,
        int cardBgRes,
        int pillBgRes,
        int tileBgRes,
        int miniTileBgRes,
        int capsuleBgRes,
        int circleBtnBgRes,
        int waBtnBgRes,
        int blueSolidBtnBgRes,
        int blueSoftBtnBgRes,
        int settleIdleBgRes,
        int settleDoneBgRes,
        int amountPillGreenRes,
        int amountPillNeutralRes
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
        this.cardBgRes = cardBgRes;
        this.pillBgRes = pillBgRes;
        this.tileBgRes = tileBgRes;
        this.miniTileBgRes = miniTileBgRes;
        this.capsuleBgRes = capsuleBgRes;
        this.circleBtnBgRes = circleBtnBgRes;
        this.waBtnBgRes = waBtnBgRes;
        this.blueSolidBtnBgRes = blueSolidBtnBgRes;
        this.blueSoftBtnBgRes = blueSoftBtnBgRes;
        this.settleIdleBgRes = settleIdleBgRes;
        this.settleDoneBgRes = settleDoneBgRes;
        this.amountPillGreenRes = amountPillGreenRes;
        this.amountPillNeutralRes = amountPillNeutralRes;
    }

    public static String normalize(String raw) {
        if (raw == null) return LIGHT;
        String cleaned = raw.trim().toLowerCase();
        if (DARK.equals(cleaned)) return DARK;
        if (FROSTED.equals(cleaned) || "glass".equals(cleaned) || "frosted-glass".equals(cleaned)) {
            return FROSTED;
        }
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
                0x382997FF,
                R.drawable.widget_bg_dark,
                R.drawable.widget_pill_dark,
                R.drawable.widget_tile_dark,
                R.drawable.widget_tile_mini_dark,
                R.drawable.widget_capsule_dark,
                R.drawable.widget_btn_circle_dark,
                R.drawable.widget_btn_wa_dark,
                R.drawable.widget_btn_blue_solid_dark,
                R.drawable.widget_btn_blue_soft_dark,
                R.drawable.widget_settle_idle_dark,
                R.drawable.widget_settle_done_dark,
                R.drawable.widget_amount_pill_green_dark,
                R.drawable.widget_amount_pill_neutral_dark
            );
        }

        if (FROSTED.equals(key)) {
            return new WidgetTheme(
                FROSTED,
                true,
                0xFFFFFFFF,
                0xD4FFFFFF,
                0x99FFFFFF,
                0x30FFFFFF,
                0xFFFFFFFF,
                0xFF0A84FF,
                0xFF8EF5A7,
                0xFF30D158,
                0xFFFFB4AE,
                0xFFFF6961,
                0xFFFFD79A,
                0xFFFFB340,
                0xFFEEC7FF,
                0xFFFF453A,
                0x38FFFFFF,
                0xFF0A84FF,
                0x2EFFFFFF,
                R.drawable.widget_bg_glass,
                R.drawable.widget_pill_glass,
                R.drawable.widget_tile_glass,
                R.drawable.widget_tile_mini_glass,
                R.drawable.widget_capsule_glass,
                R.drawable.widget_btn_circle_glass,
                R.drawable.widget_btn_wa_glass,
                R.drawable.widget_btn_blue_solid_dark,
                R.drawable.widget_btn_blue_soft_glass,
                R.drawable.widget_settle_idle_glass,
                R.drawable.widget_settle_done_glass,
                R.drawable.widget_amount_pill_green_glass,
                R.drawable.widget_amount_pill_neutral_glass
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
            0x1F0066CC,
            R.drawable.widget_bg_light,
            R.drawable.widget_pill_light,
            R.drawable.widget_tile_light,
            R.drawable.widget_tile_mini_light,
            R.drawable.widget_capsule_light,
            R.drawable.widget_btn_circle_light,
            R.drawable.widget_btn_wa_light,
            R.drawable.widget_btn_blue_solid_light,
            R.drawable.widget_btn_blue_soft_light,
            R.drawable.widget_settle_idle_light,
            R.drawable.widget_settle_done_light,
            R.drawable.widget_amount_pill_green_light,
            R.drawable.widget_amount_pill_neutral_light
        );
    }

    public int colorForCategoryDot(String recordType) {
        if ("puc".equals(recordType)) return green;
        if ("fitness".equals(recordType)) return purple;
        if ("registration".equals(recordType)) return amberDot;
        if ("pending".equals(recordType)) return redDot;
        return FROSTED.equals(key) ? 0xFF70B8FF : blue;
    }

    public int colorForUrgency(int days) {
        if (days < 0) return red;
        if (days == 0) return amber;
        return blue;
    }
}

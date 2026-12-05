package com.shreenath.auto.widgets;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BlurMaskFilter;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RectF;
import android.graphics.SweepGradient;

/**
 * Renders minimal concentric activity rings with smoothly decreasing feathered tip shadows
 * masked strictly inside each circular track so the active arc tip casts natural depth onto
 * the inactive track underneath without bleeding onto the widget background.
 */
public final class WidgetRingRenderer {
    private WidgetRingRenderer() {
    }

    public static Bitmap renderDualExpiryRing(
        Context context,
        int sizeDp,
        int urgentCount,
        int weekCount,
        WidgetTheme theme
    ) {
        WidgetTheme palette = theme != null ? theme : WidgetTheme.fromKey(WidgetTheme.LIGHT);
        float density = context != null
            ? Math.max(1.5f, Math.min(3f, context.getResources().getDisplayMetrics().density))
            : 2f;
        int sizePx = Math.max(84, Math.min(280, Math.round(sizeDp * density)));

        Bitmap bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);

        float stroke = sizePx * 0.092f;
        float gap = sizePx * 0.028f;

        float outerPad = stroke * 0.65f;
        RectF outerRect = new RectF(outerPad, outerPad, sizePx - outerPad, sizePx - outerPad);

        float innerInset = outerPad + stroke + gap;
        RectF innerRect = new RectF(innerInset, innerInset, sizePx - innerInset, sizePx - innerInset);

        Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        trackPaint.setStyle(Paint.Style.STROKE);
        trackPaint.setStrokeWidth(stroke);
        trackPaint.setStrokeCap(Paint.Cap.ROUND);

        int totalQueue = Math.max(1, urgentCount + weekCount);
        float outerSweep = computeMinimalSweep(urgentCount, totalQueue);
        float innerSweep = computeMinimalSweep(weekCount, totalQueue);

        // Outer ring: Track -> Masked Soft Decreasing Tip Shadow -> Solid Active Arc
        trackPaint.setColor(palette.ringRedTrack);
        canvas.drawOval(outerRect, trackPaint);
        drawTrackMaskedTipShadow(canvas, sizePx, outerRect, stroke, -90f, outerSweep, palette.isDarkSurface);
        if (outerSweep > 0f) {
            Paint outerArcPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            outerArcPaint.setStyle(Paint.Style.STROKE);
            outerArcPaint.setStrokeWidth(stroke);
            outerArcPaint.setStrokeCap(Paint.Cap.ROUND);
            outerArcPaint.setColor(palette.ringRed);
            canvas.drawArc(outerRect, -90f, outerSweep, false, outerArcPaint);
        }

        // Inner ring: Track -> Masked Soft Decreasing Tip Shadow -> Solid Active Arc
        trackPaint.setColor(palette.ringBlueTrack);
        canvas.drawOval(innerRect, trackPaint);
        drawTrackMaskedTipShadow(canvas, sizePx, innerRect, stroke, -90f, innerSweep, palette.isDarkSurface);
        if (innerSweep > 0f) {
            Paint innerArcPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            innerArcPaint.setStyle(Paint.Style.STROKE);
            innerArcPaint.setStrokeWidth(stroke);
            innerArcPaint.setStrokeCap(Paint.Cap.ROUND);
            innerArcPaint.setColor(palette.ringBlue);
            canvas.drawArc(innerRect, -90f, innerSweep, false, innerArcPaint);
        }

        return bitmap;
    }

    private static void drawTrackMaskedTipShadow(
        Canvas canvas,
        int sizePx,
        RectF rect,
        float stroke,
        float startAngle,
        float sweepAngle,
        boolean darkSurface
    ) {
        if (sweepAngle <= 5f || sweepAngle >= 357f) {
            return;
        }

        float tipAngle = startAngle + sweepAngle;
        float leadOverlap = 4f;
        float gapAvailable = Math.max(6f, 358f - sweepAngle);
        float shadowTail = Math.min(48f, gapAvailable);
        float totalSpan = shadowTail + leadOverlap;
        if (totalSpan <= 6f) {
            return;
        }

        float cx = rect.centerX();
        float cy = rect.centerY();
        float tailFrac = Math.min(0.95f, totalSpan / 360f);

        int a0 = darkSurface ? 0x52 : 0x3A;
        int a1 = darkSurface ? 0x32 : 0x22;
        int a2 = darkSurface ? 0x16 : 0x0F;
        int a3 = darkSurface ? 0x06 : 0x04;

        int[] colors = {
            (a0 << 24),
            (a1 << 24),
            (a2 << 24),
            (a3 << 24),
            0x00000000,
            0x00000000
        };
        float[] positions = {
            0f,
            0.22f * tailFrac,
            0.48f * tailFrac,
            0.76f * tailFrac,
            tailFrac,
            1f
        };

        SweepGradient gradient = new SweepGradient(cx, cy, colors, positions);
        Matrix matrix = new Matrix();
        matrix.setRotate(tipAngle - leadOverlap, cx, cy);
        gradient.setLocalMatrix(matrix);

        Paint shadowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        shadowPaint.setStyle(Paint.Style.STROKE);
        shadowPaint.setStrokeWidth(stroke * 1.18f);
        shadowPaint.setStrokeCap(Paint.Cap.BUTT);
        shadowPaint.setShader(gradient);
        float blurRadius = Math.max(1.5f, stroke * 0.24f);
        shadowPaint.setMaskFilter(new BlurMaskFilter(blurRadius, BlurMaskFilter.Blur.NORMAL));

        Paint maskPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        maskPaint.setStyle(Paint.Style.STROKE);
        maskPaint.setStrokeWidth(stroke);
        maskPaint.setColor(0xFFFFFFFF);
        maskPaint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));

        int layer = canvas.saveLayer(0f, 0f, sizePx, sizePx, null);
        canvas.drawArc(rect, tipAngle - leadOverlap, totalSpan, false, shadowPaint);
        canvas.drawOval(rect, maskPaint);
        maskPaint.setXfermode(null);
        canvas.restoreToCount(layer);
    }

    private static float computeMinimalSweep(int value, int total) {
        if (value <= 0) {
            return 0f;
        }
        float ratio = Math.min(1f, Math.max(0f, value / (float) Math.max(1, total)));
        float sweep = Math.max(28f, ratio * 360f);
        return Math.min(359.5f, sweep);
    }
}

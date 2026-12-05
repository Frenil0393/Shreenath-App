package com.shreenath.auto.widgets;

import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor plugin registered before Bridge creation so Android home-screen widgets
 * receive live snapshots, theme selections, cold-start/warm-resume routes, and
 * in-place Mark Settled actions reliably.
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    private static volatile WidgetBridgePlugin activeInstance;
    private static volatile String pendingWidgetRoute;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    public static void captureRoute(String route, boolean emitEvent) {
        if (route == null || route.trim().isEmpty()) {
            return;
        }
        String cleaned = route.trim();
        pendingWidgetRoute = cleaned;
        if (emitEvent) {
            WidgetBridgePlugin instance = activeInstance;
            if (instance != null) {
                instance.notifyRouteRetained(cleaned);
            }
        }
    }

    public static void notifyActionsUpdated() {
        WidgetBridgePlugin instance = activeInstance;
        if (instance != null) {
            try {
                instance.notifyListeners("widgetActionsUpdated", new JSObject(), true);
            } catch (Exception ignored) {
            }
        }
    }

    public static String consumePendingRouteValue() {
        String route = pendingWidgetRoute;
        pendingWidgetRoute = null;
        return route != null ? route : "";
    }

    private void notifyRouteRetained(String route) {
        try {
            JSObject payload = new JSObject();
            payload.put("route", route);
            notifyListeners("widgetRoute", payload, true);
        } catch (Exception ignored) {
        }
    }

    @PluginMethod
    public void syncWidgetState(PluginCall call) {
        String json = call.getString("json", "");
        if (json == null || json.trim().isEmpty()) {
            call.resolve();
            return;
        }
        final Context appContext = getContext().getApplicationContext();
        WidgetDataStore.saveSnapshot(appContext, json);
        getBridge().executeOnMainThread(() -> WidgetUpdater.updateAllWidgets(appContext));
        call.resolve();
    }

    @PluginMethod
    public void consumePendingRoute(PluginCall call) {
        JSObject result = new JSObject();
        result.put("route", consumePendingRouteValue());
        call.resolve(result);
    }

    @PluginMethod
    public void consumePendingWidgetActions(PluginCall call) {
        final Context appContext = getContext().getApplicationContext();
        String actionsJson = WidgetDataStore.consumePendingActionsJson(appContext);
        JSObject result = new JSObject();
        result.put("actionsJson", actionsJson);
        call.resolve(result);
    }

    @PluginMethod
    public void refreshWidgets(PluginCall call) {
        final Context appContext = getContext().getApplicationContext();
        getBridge().executeOnMainThread(() -> WidgetUpdater.updateAllWidgets(appContext));
        call.resolve();
    }
}

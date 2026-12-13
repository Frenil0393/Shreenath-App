import { useEffect, useMemo, useRef } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type {
  BranchId,
  BranchLedgerEntry,
  MessageTemplate,
  PendingInsuranceRecord,
  TrashRecordItem,
  YearData,
} from '../types';
import type { ExpiryNotification } from '../utils/notifications';
import { buildWidgetSnapshot } from '../utils/widgetSnapshot';

interface AndroidWidgetBridgeApi {
  syncWidgetState?: (json: string) => void;
  consumePendingRoute?: () => string;
  consumePendingWidgetActions?: () => string;
}

interface WidgetBridgePluginApi {
  syncWidgetState(options: { json: string }): Promise<void>;
  consumePendingRoute(): Promise<{ route?: string }>;
  consumePendingWidgetActions(): Promise<{ actionsJson?: string }>;
  refreshWidgets(): Promise<void>;
  addListener(
    eventName: 'widgetRoute' | 'widgetActionsUpdated',
    listenerFunc: (event: { route?: string }) => void,
  ): Promise<PluginListenerHandle>;
}

const NativeWidgetBridge = registerPlugin<WidgetBridgePluginApi>('WidgetBridge');

const getAndroidWidgetBridge = (): AndroidWidgetBridgeApi | null => {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { AndroidWidgetBridge?: AndroidWidgetBridgeApi }).AndroidWidgetBridge ?? null;
};

const hasNativeWidgetPlugin = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('WidgetBridge');

export interface SettledReminderAction {
  key?: string;
  vehicleNumber?: string;
  recordType?: string;
  expiryDate?: string;
  clientName?: string;
}

export interface SettledFeeAction {
  id?: string;
  vehicleNumber?: string;
  clientName?: string;
}

export interface WidgetActionsPayload {
  settledReminders: SettledReminderAction[];
  settledFees: SettledFeeAction[];
}

export interface UseWidgetSyncParams {
  yearDataList: YearData[];
  expiringNotifications: ExpiryNotification[];
  pendingRecords: PendingInsuranceRecord[];
  branchLedgerEntries?: BranchLedgerEntry[];
  trashItems?: TrashRecordItem[];
  activeBranch: BranchId;
  activeYear: string;
  templates: MessageTemplate;
  signature: string;
  theme?: 'light' | 'dark' | 'system';
  leadDays?: number;
  notificationDay: string;
  onWidgetRoute: (route: string) => void;
  onWidgetActions?: (actions: WidgetActionsPayload) => void;
}

/**
 * Keeps Android home screen widgets synchronized with live app state (records,
 * expiring notifications, pending policies, pending fees, and active branch),
 * persists in-place widget Mark Settled actions back to the app, and dispatches routes.
 */
export function useWidgetSync({
  yearDataList,
  expiringNotifications,
  pendingRecords,
  branchLedgerEntries = [],
  trashItems = [],
  activeBranch,
  activeYear,
  templates,
  signature,
  theme = 'system',
  leadDays = 7,
  notificationDay,
  onWidgetRoute,
  onWidgetActions,
}: UseWidgetSyncParams) {
  const onRouteRef = useRef(onWidgetRoute);
  onRouteRef.current = onWidgetRoute;
  const onActionsRef = useRef(onWidgetActions);
  onActionsRef.current = onWidgetActions;
  const isAndroidWidgetHost = Capacitor.isNativePlatform() || Boolean(getAndroidWidgetBridge());

  const snapshot = useMemo(() => {
    if (!isAndroidWidgetHost) {
      return null;
    }
    return buildWidgetSnapshot({
      yearDataList,
      expiringNotifications,
      pendingRecords,
      branchLedgerEntries,
      trashItems,
      activeBranch,
      activeYear,
      templates,
      signature,
      theme,
      leadDays,
    });
    // Include notificationDay so midnight date transitions recompute cleanly
  }, [
    isAndroidWidgetHost,
    yearDataList,
    expiringNotifications,
    pendingRecords,
    branchLedgerEntries,
    trashItems,
    activeBranch,
    activeYear,
    templates,
    signature,
    theme,
    leadDays,
    notificationDay,
  ]);

  // Exclude updatedAt from equality fingerprint to avoid redundant native broadcasts
  const fingerprint = useMemo(() => {
    if (!snapshot) return '';
    const { updatedAt: _omit, ...stable } = snapshot;
    return JSON.stringify(stable);
  }, [snapshot]);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const fingerprintRef = useRef(fingerprint);
  fingerprintRef.current = fingerprint;
  const lastSyncedFingerprintRef = useRef('');

  const pushToAndroid = (force = false) => {
    const currentSnapshot = snapshotRef.current;
    if (!isAndroidWidgetHost || !currentSnapshot) return;
    const fp = fingerprintRef.current;
    if (!force && lastSyncedFingerprintRef.current === fp) return;
    const payload = JSON.stringify(currentSnapshot);
    if (!payload) return;

    if (hasNativeWidgetPlugin()) {
      lastSyncedFingerprintRef.current = fp;
      void NativeWidgetBridge.syncWidgetState({ json: payload }).catch(() => {
        const legacy = getAndroidWidgetBridge();
        if (legacy?.syncWidgetState) {
          legacy.syncWidgetState(payload);
        }
      });
      return;
    }

    const bridge = getAndroidWidgetBridge();
    if (!bridge?.syncWidgetState) return;
    try {
      bridge.syncWidgetState(payload);
      lastSyncedFingerprintRef.current = fp;
    } catch (error) {
      console.warn('[WidgetSync] Failed to push widget snapshot:', error);
    }
  };

  // Sync immediately (micro-debounced) whenever data/branch/day/pending policies change
  useEffect(() => {
    if (!isAndroidWidgetHost) return;
    const timer = window.setTimeout(() => {
      pushToAndroid(false);
    }, 80);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAndroidWidgetHost, fingerprint]);

  // Flush synchronously when backgrounding and consume widget launch routes on resume/startup
  useEffect(() => {
    if (!isAndroidWidgetHost) return;
    let lastDispatchedRoute = '';
    let lastDispatchedAt = 0;

    const dispatchRoute = (rawRoute?: string | null) => {
      const cleaned = rawRoute?.trim() ?? '';
      if (!cleaned) return;
      const now = Date.now();
      // Deduplicate simultaneous Capacitor retained-event + legacy WebView event emissions
      if (cleaned === lastDispatchedRoute && now - lastDispatchedAt < 350) {
        return;
      }
      lastDispatchedRoute = cleaned;
      lastDispatchedAt = now;
      onRouteRef.current(cleaned);
    };

    const consumePendingActions = () => {
      const applyRaw = (rawJson?: string | null) => {
        const cleaned = rawJson?.trim() ?? '';
        if (!cleaned) return;
        try {
          const parsed = JSON.parse(cleaned) as Partial<WidgetActionsPayload>;
          const settledReminders = Array.isArray(parsed.settledReminders) ? parsed.settledReminders : [];
          const settledFees = Array.isArray(parsed.settledFees) ? parsed.settledFees : [];
          if (settledReminders.length > 0 || settledFees.length > 0) {
            onActionsRef.current?.({ settledReminders, settledFees });
          }
        } catch {
          /* ignore malformed queue payload */
        }
      };

      if (hasNativeWidgetPlugin()) {
        void NativeWidgetBridge.consumePendingWidgetActions()
          .then((res) => {
            if (res?.actionsJson) {
              applyRaw(res.actionsJson);
              return;
            }
            applyRaw(getAndroidWidgetBridge()?.consumePendingWidgetActions?.());
          })
          .catch(() => {
            applyRaw(getAndroidWidgetBridge()?.consumePendingWidgetActions?.());
          });
        return;
      }
      applyRaw(getAndroidWidgetBridge()?.consumePendingWidgetActions?.());
    };

    const consumePending = () => {
      consumePendingActions();
      if (hasNativeWidgetPlugin()) {
        void NativeWidgetBridge.consumePendingRoute()
          .then((res) => {
            if (res?.route) {
              dispatchRoute(res.route);
              return;
            }
            dispatchRoute(getAndroidWidgetBridge()?.consumePendingRoute?.());
          })
          .catch(() => {
            dispatchRoute(getAndroidWidgetBridge()?.consumePendingRoute?.());
          });
        return;
      }
      dispatchRoute(getAndroidWidgetBridge()?.consumePendingRoute?.());
    };

    consumePending();

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        pushToAndroid(false);
      } else if (document.visibilityState === 'visible') {
        consumePendingActions();
        pushToAndroid(true);
        consumePending();
      }
    };

    const handleNativeRouteEvent = (event: Event) => {
      const custom = event as CustomEvent<{ route?: string }>;
      const route = custom.detail?.route?.trim();
      if (route) {
        getAndroidWidgetBridge()?.consumePendingRoute?.();
        if (hasNativeWidgetPlugin()) {
          void NativeWidgetBridge.consumePendingRoute().catch(() => {});
        }
        dispatchRoute(route);
      } else {
        consumePending();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('shreenath-widget-route', handleNativeRouteEvent);

    let appStateHandle: Promise<PluginListenerHandle> | null = null;
    let widgetRouteHandle: Promise<PluginListenerHandle> | null = null;
    let widgetActionsHandle: Promise<PluginListenerHandle> | null = null;

    if (Capacitor.isNativePlatform()) {
      appStateHandle = CapacitorApp.addListener('appStateChange', (state) => {
        if (!state.isActive) {
          pushToAndroid(false);
        } else {
          consumePendingActions();
          pushToAndroid(true);
          consumePending();
        }
      });

      if (hasNativeWidgetPlugin()) {
        widgetRouteHandle = NativeWidgetBridge.addListener('widgetRoute', (event) => {
          const route = event?.route?.trim();
          if (route) {
            void NativeWidgetBridge.consumePendingRoute().catch(() => {});
            dispatchRoute(route);
          }
        });
        widgetActionsHandle = NativeWidgetBridge.addListener('widgetActionsUpdated', () => {
          consumePendingActions();
        });
      }
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('shreenath-widget-route', handleNativeRouteEvent);
      if (appStateHandle) {
        void appStateHandle.then((h) => h.remove());
      }
      if (widgetRouteHandle) {
        void widgetRouteHandle.then((h) => h.remove());
      }
      if (widgetActionsHandle) {
        void widgetActionsHandle.then((h) => h.remove());
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

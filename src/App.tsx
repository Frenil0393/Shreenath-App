import MobileLoader from './components/mobile/MobileLoader';
import MobileKeyboard from './components/mobile/MobileKeyboard';
import { mobileLiveTourSteps } from './data/mobileTour';
import { MobileHeader, MobileCategoryBar } from './components/mobile/MobileNavigation';
import { supportsOpenWA } from './utils/platformCapabilities';
import { dismissHandledReminders, dismissReminderKeys, handledReminderKeys, reminderKey } from './utils/reminderState';
import { desktopLiveTourSteps } from './data/desktopTour';
import CategoryTransition from './components/desktop/CategoryTransition';
import { mobilePageMotion, pageMotion } from './utils/motion';
import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense, lazy } from 'react';
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from 'motion/react';
import type { Variants, Transition } from 'motion/react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import ConfirmationModal from './components/ConfirmationModal';
import { checkForAppUpdate, type AppUpdateInfo } from './services/appUpdateService';

import { closeTopIosDialog } from './components/IosDialog';
import AppLoader from './components/AppLoader';
import AppHeader from './components/AppHeader';
import WorkspaceLoader from './components/WorkspaceLoader';
import type { ClientRecordPageHandle } from './components/ClientRecordPage';
import type { InstantMessagePageHandle } from './components/InstantMessagePage';

// Lazy-load non-critical routes, overlays, and platform-specific views to keep cold boot fast
const ClientRecordPage = lazy(() => import('./components/ClientRecordPage'));
const InstantMessagePage = lazy(() => import('./components/InstantMessagePage'));
const DesktopDashboard = lazy(() => import('./components/DesktopDashboard'));
const MobileOverview = lazy(() => import('./components/mobile/MobileOverview'));
const DesktopSidebar = lazy(() => import('./components/DesktopSidebar'));
const OpenWAPage = lazy(() => import('./components/OpenWAPage'));
const DesktopPendingView = lazy(() => import('./components/desktop/DesktopPendingView'));
const MobilePendingView = lazy(() => import('./components/mobile/MobilePendingView'));
const DesktopBranchLedgerView = lazy(() => import('./components/desktop/DesktopBranchLedgerView'));
const MobileBranchLedgerView = lazy(() => import('./components/mobile/MobileBranchLedgerView'));
const Settings = lazy(() => import('./components/Settings'));
const NotificationPage = lazy(() => import('./components/NotificationPage'));
const LiveTourOverlay = lazy(() => import('./components/LiveTourOverlay'));
const TutorialModal = lazy(() => import('./components/TutorialModal'));
const UpdateModal = lazy(() => import('./components/UpdateModal'));
const MobileNotifications = lazy(() => import('./components/mobile/MobileNotifications'));
const RecentlyDeletedModal = lazy(() => import('./components/RecentlyDeletedModal'));
import { useLocalStorage } from './hooks/useLocalStorage';
import { useYearDataSync, type SyncStatus } from './hooks/useYearDataSync';
import { usePendingInsuranceSync } from './hooks/usePendingInsuranceSync';
import { useBranchLedgerSync } from './hooks/useBranchLedgerSync';
import {
  estimateYearDataCloudBytes,
  fetchBranchSummaryMetrics,
  readCachedBranchMetrics,
  writeCachedBranchMetrics,
  type BranchSummaryMetrics,
} from './services/yearDataRemote';
import { getCloudStorageMode, onCloudStorageModeChange, type CloudStorageMode } from './services/firestoreShards';
import { hasSharedAuthCredentials } from './services/firebaseAuth';
import { getIntakeFolderPath, INTAKE_FOLDER_CHANGED_EVENT, startFolderAutoWatch } from './services/pdfFolderWatcher';
import {
  ensurePendingRecordPdfLinked,
  isLocalPdfFeatureAvailable,
  linkLocalPdfToRecordBatch,
  normalizeVehicleKey,
} from './services/localPdfLinks';
import { startDesktopAutoBackup } from './services/desktopAutoBackup';
import { buildFullAppBackup } from './utils/backupPayload';
import { processScannedPolicies } from './utils/renewalMatcher';
import {
  createTrashItemFromSection,
  restoreMultipleTrashItemsIntoYearData,
  restoreTrashItemIntoYearData,
} from './utils/trash';

import { useSentRemindersSync } from './hooks/useSentRemindersSync';
import { useAutoReminders } from './hooks/useAutoReminders';
import { useWidgetSync, type WidgetActionsPayload } from './hooks/useWidgetSync';
import { useTheme } from './hooks/useTheme';
import { useSharedAuth } from './hooks/useSharedAuth';
import { useDesktopSmoothScroll } from './hooks/useDesktopSmoothScroll';
import { RecordType, AppMode, Settings as SettingsType, DEFAULT_TEMPLATES, DesktopView, BranchId, PendingInsuranceRecord, ClientRecord, StartupPage, SidebarDefaultMode, TrashRecordItem, getBranchSignature } from './types';
import { collectExpiringNotifications, notificationStatus } from './utils/notifications';
import { DEFAULT_OPENWA_SERVER_URL, getElectronOpenWAConfig, getElectronSystemInfo, resolveDesktopOpenWAServerUrl } from './utils/openwaConfig';

// Web-compatible haptics stub
const Haptics = {
  impact: async () => Promise.resolve(),
};

const DEFAULT_INSURANCE_COMPANIES = [
  'Bajaj Allianz',
  'Go Digit',
  'HDFC ERGO',
  'ICICI Lombard',
  'Reliance General',
  'Tata AIG',
  'SBI General',
  'Royal Sundaram',
  'The New India Assurance',
  'United India Insurance',
  'National Insurance',
  'The Oriental Insurance',
  'Cholamandalam MS',
  'Shriram General',
  'Bharti AXA',
  'L&T General',
  'Kshema General',
  'IFFCO Tokio',
  'Liberty General',
  'Future Generali',
  'Zurich Kotak',
  'Acko General',
  'Magma HDI',
];

const iosEase = [0.16, 1, 0.3, 1] as const;

const landingVariants: Variants = {
  hidden: { opacity: 0, y: 0, scale: 1 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.22,
      ease: iosEase,
    },
  },
};

const landingTransition: Transition = {
  duration: 0.22,
  ease: iosEase,
};

const SYNC_STATUS_PRIORITY: Record<SyncStatus, number> = {
  error: 5,
  offline: 4,
  syncing: 3,
  connecting: 2,
  online: 1,
};

const getSyncLabel = (status: SyncStatus): string => {
  switch (status) {
    case 'online':
      return 'Synced';
    case 'syncing':
      return 'Syncing…';
    case 'connecting':
      return 'Connecting…';
    case 'error':
      return 'Sync issue';
    default:
      return 'Offline';
  }
};

const getSyncTextClass = (status: SyncStatus): string => {
  switch (status) {
    case 'online':
      return 'text-ios-gray-500 dark:text-white/60';
    case 'syncing':
      return 'text-ios-blue dark:text-[#0A84FF]';
    case 'connecting':
      return 'text-ios-blue/80 dark:text-[#0A84FF]';
    case 'error':
      return 'text-ios-red dark:text-[#FF453A]';
    default:
      return 'text-ios-gray-400 dark:text-ios-gray-500';
  }
};

const pickDominantStatus = (statuses: SyncStatus[]): SyncStatus => {
  if (!statuses.length) {
    return 'offline';
  }
  const [first, ...rest] = statuses;
  return rest.reduce<SyncStatus>(
    (worst, current) => (SYNC_STATUS_PRIORITY[current] > SYNC_STATUS_PRIORITY[worst] ? current : worst),
    first,
  );
};




const WORKSPACE_TOUR_TARGET_IDS = new Set([
  'tour-workspace',
  'tour-desktop-sidebar',
  'tour-sidebar-add',
  'tour-mobile-tabs',
  'tour-bottom-nav',
  'tour-fab',
]);

const NOTIFICATION_TOUR_TARGET_IDS = new Set([
  'tour-notifications-header',
  'tour-notifications-summary',
  'tour-notifications-list',
  'tour-notifications-sent',
]);

const VALID_RECORD_TABS = new Set<RecordType>(['insurance', 'puc', 'fitness', 'registration', 'pending']);
const VALID_STARTUP_PAGES = new Set<StartupPage>(['dashboard', 'record', 'instant', 'pending', 'notifications', 'ledger']);

function readInitialWorkspacePrefs(): {
  startupPage: StartupPage;
  defaultCategory: RecordType;
  sidebarCompact: boolean;
} {
  if (typeof window === 'undefined') {
    return { startupPage: 'record', defaultCategory: 'insurance', sidebarCompact: false };
  }
  try {
    const raw = window.localStorage.getItem('settings');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SettingsType>;
      const startupPage =
        parsed.startupPage && VALID_STARTUP_PAGES.has(parsed.startupPage) ? parsed.startupPage : 'record';
      const defaultCategory =
        parsed.defaultCategory && VALID_RECORD_TABS.has(parsed.defaultCategory)
          ? parsed.defaultCategory
          : 'insurance';
      const sidebarCompact = parsed.desktopSidebarDefault === 'compact';
      return { startupPage, defaultCategory, sidebarCompact };
    }
  } catch {
    // ignore corrupt JSON in storage
  }
  return { startupPage: 'record', defaultCategory: 'insurance', sidebarCompact: false };
}

const App: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const initialPrefs = useMemo(() => readInitialWorkspacePrefs(), []);
  const [appMode, setAppMode] = useState<AppMode>(() =>
    initialPrefs.startupPage === 'instant' ? 'instant' : 'record',
  );
  const [activeTab, setActiveTab] = useState<RecordType | 'settings' | 'notifications'>(() =>
    initialPrefs.startupPage === 'notifications' ? 'notifications' : initialPrefs.defaultCategory,
  );
  const [showTutorial, setShowTutorial] = useState(false);
  const [hasOpenedTutorial, setHasOpenedTutorial] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [autoUpdateInfo, setAutoUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [showAutoUpdateModal, setShowAutoUpdateModal] = useState(false);
  const [hasOpenedAutoUpdate, setHasOpenedAutoUpdate] = useState(false);

  useEffect(() => {
    // Check for updates quietly after boot
    const timer = setTimeout(async () => {
      try {
        const res = await checkForAppUpdate();
        if (res.hasUpdate) {
          const dismissed = sessionStorage.getItem(`shreenath_dismissed_${res.latestVersion}`);
          if (res.isMandatory || !dismissed) {
            setAutoUpdateInfo(res);
            setShowAutoUpdateModal(true);
          }
        }
      } catch {
        // Silent catch for background check
      }
    }, 3500);

    return () => {
      clearTimeout(timer);
    };
  }, []);
  const [isLiveTourOpen, setIsLiveTourOpen] = useState(false);
  const [hasOpenedLiveTour, setHasOpenedLiveTour] = useState(false);

  useEffect(() => {
    if (showTutorial && !hasOpenedTutorial) setHasOpenedTutorial(true);
  }, [showTutorial, hasOpenedTutorial]);
  useEffect(() => {
    if (showAutoUpdateModal && !hasOpenedAutoUpdate) setHasOpenedAutoUpdate(true);
  }, [showAutoUpdateModal, hasOpenedAutoUpdate]);
  useEffect(() => {
    if (isLiveTourOpen && !hasOpenedLiveTour) setHasOpenedLiveTour(true);
  }, [isLiveTourOpen, hasOpenedLiveTour]);
  const [liveTourStepId, setLiveTourStepId] = useState<string | null>(null);
  const [liveTourRefreshKey, setLiveTourRefreshKey] = useState(0);
  const [isBooting, setIsBooting] = useState(
    () => typeof document !== 'undefined' && document.readyState === 'loading',
  );
  const hasBooted = !isBooting;
  const [lastMainTab, setLastMainTab] = useState<RecordType>(() => initialPrefs.defaultCategory);
  // remember last active tab per app mode so switching modes restores where the user left off
  const [lastInstantTab, setLastInstantTab] = useState<RecordType>(() => initialPrefs.defaultCategory);
  const [lastRecordTab, setLastRecordTab] = useState<RecordType>(() => initialPrefs.defaultCategory);
  const [isNotificationDetailOpen, setIsNotificationDetailOpen] = useState(false);
  const [notificationDetailCloseSignal, setNotificationDetailCloseSignal] = useState(0);
  const [openNewRecordTrigger, setOpenNewRecordTrigger] = useState(0);

  const [keyboardState, setKeyboardState] = useState({ isVisible: false, height: 0 });
  const initialViewportHeight = useMemo(() => (typeof window !== 'undefined' ? Math.round(window.innerHeight) : 0), []);
  const [viewportHeight, setViewportHeight] = useState(initialViewportHeight);
  const [viewportBaseline, setViewportBaseline] = useState(initialViewportHeight);
  const viewportBaselineRef = useRef(initialViewportHeight);
  useEffect(() => {
    viewportBaselineRef.current = viewportBaseline;
  }, [viewportBaseline]);
  const keyboardBlurTimeoutRef = useRef<number | undefined>();
  const activeTextInputsRef = useRef(0);
  const [isTextInputFocused, setIsTextInputFocused] = useState(false);
  const [desktopView, setDesktopView] = useState<DesktopView>(() =>
    initialPrefs.startupPage === 'notifications'
      ? 'record'
      : (initialPrefs.startupPage as DesktopView),
  );
  const [desktopSidebarWidth, setDesktopSidebarWidth] = useState(() =>
    initialPrefs.sidebarCompact ? 64 : 208,
  );
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const pendingSearchFocus = useRef(false);
  const [isDesktopLayout, setIsDesktopLayout] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false,
  );
  useDesktopSmoothScroll(isDesktopLayout);
  useEffect(() => {
    if (!supportsOpenWA() && desktopView === 'openwa') setDesktopView('dashboard');
  }, [isDesktopLayout, desktopView]);
  const liveTourSteps = useMemo(
    () => (isDesktopLayout && supportsOpenWA() ? desktopLiveTourSteps : mobileLiveTourSteps),
    [isDesktopLayout],
  );
  const closeOverlaysForLiveTour = useCallback(() => {
    setIsNotificationDetailOpen(false);
    setActiveTab((prev) => {
      if (prev === 'settings' || prev === 'notifications') {
        return lastMainTab;
      }
      return prev;
    });
  }, [lastMainTab]);

  const openOverlayTab = useCallback(
    (target: 'settings' | 'notifications') => {
      setIsNotificationDetailOpen(false);
      setActiveTab((prev) => {
        if (prev === target) {
          return prev;
        }
        if (prev !== 'settings' && prev !== 'notifications') {
          setLastMainTab(prev as RecordType);
        }
        return target;
      });
    },
    [setLastMainTab],
  );

  const handleTextInputFocusChange = useCallback((focused?: boolean) => {
    const activeEl = document.activeElement;
    const isActuallyFocused = Boolean(
      focused || (
        activeEl &&
        activeEl.isConnected &&
        activeEl.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="file"]),textarea')
      )
    );
    activeTextInputsRef.current = isActuallyFocused ? 1 : 0;
    setIsTextInputFocused(isActuallyFocused);
  }, []);
  const isKeyboardVisible = keyboardState.isVisible;
  const keyboardHeight = keyboardState.height;

  // Native Capacitor Keyboard listeners for Android
  useEffect(() => {
    if (!Capacitor.isPluginAvailable('Keyboard')) return;
    let subShow: PluginListenerHandle | undefined;
    let subWillHide: PluginListenerHandle | undefined;
    let subDidHide: PluginListenerHandle | undefined;

    Keyboard.addListener('keyboardWillShow', (info) => {
      document.body.setAttribute('data-keyboard', 'true');
      document.documentElement.style.setProperty('--m-kb-height', `${info.keyboardHeight}px`);
      setKeyboardState({ isVisible: true, height: info.keyboardHeight });
    }).then((h) => {
      subShow = h;
    });

    const resetKeyboard = () => {
      document.body.removeAttribute('data-keyboard');
      document.body.classList.remove('search-focused');
      document.documentElement.style.setProperty('--m-kb-height', '0px');
      setIsTextInputFocused(false);
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      ) {
        active.blur();
      }
      setKeyboardState({ isVisible: false, height: 0 });
    };
    Keyboard.addListener('keyboardWillHide', resetKeyboard).then((h) => {
      subWillHide = h;
    });
    Keyboard.addListener('keyboardDidHide', resetKeyboard).then((h) => {
      subDidHide = h;
    });

    return () => {
      subShow?.remove();
      subWillHide?.remove();
      subDidHide?.remove();
    };
  }, []);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktopLayout(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const tourOrigin = useRef<{
    view: DesktopView;
    mode: AppMode;
    tab: RecordType | 'settings' | 'notifications';
    mainTab: RecordType;
    recordTab: RecordType;
    instantTab: RecordType;
  } | null>(null);
  const handleCloseLiveTour = useCallback(() => {
    setIsLiveTourOpen(false);
    setLiveTourStepId(null);
    const origin = tourOrigin.current;
    if (origin) {
      setDesktopView(origin.view);
      setAppMode(origin.mode);
      setActiveTab(origin.tab);
      setLastMainTab(origin.mainTab);
      setLastRecordTab(origin.recordTab);
      setLastInstantTab(origin.instantTab);
      tourOrigin.current = null;
    } else closeOverlaysForLiveTour();
  }, [closeOverlaysForLiveTour]);







  const [settings, setSettings] = useLocalStorage<SettingsType>('settings', {
    theme: 'system',
    showTutorial: true,
    language: 'gu',
    messageTemplates: DEFAULT_TEMPLATES,
    branchSignatures: {},
    notificationLeadDays: 7,
    startupPage: 'record',
    defaultCategory: 'insurance',
    desktopSidebarDefault: 'expanded',
    textScale: 'default',
    autoBackup: { folderPath: '', hour: 17, minute: 0, retentionDays: 7 },
    activeYear: '',
    insuranceCompanies: [...DEFAULT_INSURANCE_COMPANIES],
    autoReminderEnabled: true,
    openwaSafeDelay: true,
    whatsappAutomateUrl: DEFAULT_OPENWA_SERVER_URL,
    whatsappAutomateApiKey: '',
    whatsappAutomateSessionId: 'default',
    mockWhatsAppAutomate: false,
  });
  useEffect(() => {
    const storedCompanies = (settings as unknown as { insuranceCompanies?: unknown }).insuranceCompanies;
    if (!Array.isArray(storedCompanies)) {
      setSettings({
        ...settings,
        insuranceCompanies: [...DEFAULT_INSURANCE_COMPANIES],
      });
    }
  }, [settings, setSettings]);

  // One-time migration: reset Railway URL back to localhost
  useEffect(() => {
    const url = settings.whatsappAutomateUrl || '';
    if (url.includes('railway.app') || url.includes('localhost:8080') || url === '') {
      setSettings((prev: typeof settings) => ({
        ...prev,
        whatsappAutomateUrl: DEFAULT_OPENWA_SERVER_URL,
        whatsappAutomateSessionId: 'default',
        mockWhatsAppAutomate: false,
        autoReminderEnabled: true,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const desktopConfig = getElectronOpenWAConfig();
    if (!desktopConfig.apiKey) {
      return;
    }

    setSettings((prev) => {
      const targetUrl = resolveDesktopOpenWAServerUrl(prev.whatsappAutomateUrl);
      if (
        prev.whatsappAutomateApiKey === desktopConfig.apiKey &&
        prev.whatsappAutomateUrl === targetUrl &&
        prev.whatsappAutomateSessionId === (desktopConfig.sessionId || 'default')
      ) {
        return prev;
      }

      return {
        ...prev,
        whatsappAutomateUrl: targetUrl,
        whatsappAutomateApiKey: desktopConfig.apiKey,
        whatsappAutomateSessionId: desktopConfig.sessionId || 'default',
      };
    });
  }, [setSettings]);

  const clientRecordPageRef = useRef<ClientRecordPageHandle | null>(null);
  const instantMessagePageRef = useRef<InstantMessagePageHandle | null>(null);

  useEffect(() => {
    if (!isBooting) return;
    const ready = () => setIsBooting(false);
    if (document.readyState !== 'loading') ready();
    else document.addEventListener('DOMContentLoaded', ready, { once: true });
    return () => document.removeEventListener('DOMContentLoaded', ready);
  }, [isBooting]);

  // Warm-preload lazy workspace views on idle after boot so first navigation has zero chunk jitter
  useEffect(() => {
    if (isBooting) return;
    const warmChunks = () => {
      void import('./components/ClientRecordPage');
      void import('./components/InstantMessagePage');
      void import('./components/DesktopDashboard');
      void import('./components/desktop/DesktopPendingView');
      void import('./components/mobile/MobilePendingView');
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warmChunks, { timeout: 1200 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmChunks, 350);
    return () => window.clearTimeout(timer);
  }, [isBooting]);

  const [activeBranch, setActiveBranch] = useLocalStorage<BranchId>('activeBranch', 'jamkandorna');
  const activeSignature = useMemo(
    () => getBranchSignature(activeBranch, settings.branchSignatures),
    [activeBranch, settings.branchSignatures],
  );
  const notificationLeadDays = settings.notificationLeadDays ?? 7;
  const effectiveSettings = useMemo(
    () => ({
      ...settings,
      notificationLeadDays,
      messageTemplates: {
        ...DEFAULT_TEMPLATES,
        ...settings.messageTemplates,
        signature: activeSignature,
      },
    }),
    [settings, activeSignature, notificationLeadDays],
  );

  const {
    yearDataList,
    setYearDataList,
    trashItems,
    setTrashItems,
    commitYearAndTrash,
    status: yearDataSyncStatus,
    error: yearDataSyncError,
    isRemoteEnabled: isYearDataRemoteEnabled,
    isInitialSyncComplete: isYearDataInitialSyncComplete,
    lastSyncedAt: yearDataLastSyncedAt,
    triggerSync,
    refreshFromRemote: refreshYearDataFromRemote,
  } = useYearDataSync(activeBranch);

  const [isTrashModalOpen, setIsTrashModalOpen] = useState(false);
  const [hasOpenedTrashModal, setHasOpenedTrashModal] = useState(false);
  const handleOpenTrashModal = useCallback(() => {
    setHasOpenedTrashModal(true);
    setIsTrashModalOpen(true);
  }, []);

  const handleRestoreTrashItem = useCallback(
    (item: TrashRecordItem) => {
      commitYearAndTrash((prev) => ({
        years: restoreTrashItemIntoYearData(prev.years, item),
        trash: prev.trash.filter((t) => t.id !== item.id),
      }));
    },
    [commitYearAndTrash],
  );

  const handleRestoreAllTrash = useCallback(() => {
    commitYearAndTrash((prev) => ({
      years: restoreMultipleTrashItemsIntoYearData(prev.years, prev.trash),
      trash: [],
    }));
  }, [commitYearAndTrash]);

  const handleDeleteTrashPermanent = useCallback(
    (id: string) => {
      setTrashItems((prev) => prev.filter((item) => item.id !== id));
    },
    [setTrashItems],
  );

  const handleEmptyTrash = useCallback(() => {
    setTrashItems([]);
  }, [setTrashItems]);

  const [notificationDay, setNotificationDay] = useState(() => new Date().toDateString());
  useEffect(() => {
    const refreshDay = () => setNotificationDay(new Date().toDateString());
    const timer = window.setInterval(() => {
      if (!document.hidden) refreshDay();
    }, 60000);
    window.addEventListener('focus', refreshDay);
    document.addEventListener('visibilitychange', refreshDay);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refreshDay);
      document.removeEventListener('visibilitychange', refreshDay);
    };
  }, []);

  const {
    user: sharedAuthUser,
    status: sharedAuthStatus,
    error: sharedAuthError,
    isConfigured: isSharedAuthConfigured,
    signIn: signInSharedUser,
    signOut: signOutSharedUser,
    refresh: refreshSharedUser,
  } = useSharedAuth();

  const {
    sentReminders,
    setSentReminders,
    status: sentRemindersSyncStatus,
    lastSyncedAt: sentRemindersLastSyncedAt,
    isRemoteEnabled: isSentRemindersRemoteEnabled,
    triggerSync: triggerSentRemindersSync,
    refreshFromRemote: refreshSentRemindersFromRemote,
  } = useSentRemindersSync(activeBranch);

  const {
    pendingRecords,
    pendingCount,
    addPendingRecords,
    removePendingRecord,
    removePendingRecords,
    refreshFromRemote: refreshPendingFromRemote,
  } = usePendingInsuranceSync(activeBranch);

  const {
    entries: branchLedgerEntries,
    setEntries: setBranchLedgerEntries,
    status: branchLedgerSyncStatus,
    lastSyncedAt: branchLedgerLastSyncedAt,
    isRemoteEnabled: isBranchLedgerRemoteEnabled,
    triggerSync: triggerBranchLedgerSync,
    refreshFromRemote: refreshBranchLedgerFromRemote,
  } = useBranchLedgerSync();

  // Process freshly scanned policy records: auto-approves renewals or pre-fills phone numbers
  const handleProcessScannedRecords = useCallback(
    async (
      scannedList: PendingInsuranceRecord[],
    ): Promise<{ autoApproved: number; addedToPending: number; total: number }> => {
      if (!scannedList || scannedList.length === 0) {
        return { autoApproved: 0, addedToPending: 0, total: 0 };
      }

      const targetYear = settings.activeYear || new Date().getFullYear().toString();
      const autoApprove = settings.autoApproveRenewals ?? true;

      const processed = processScannedPolicies({
        scannedRecords: scannedList,
        yearDataList,
        currentYear: targetYear,
        autoApproveRenewals: autoApprove,
      });

      // 1. If any were auto-approved, batch-add them into yearDataList
      if (processed.autoApprovedRecords.length > 0) {
        const currentYearRecords = yearDataList.find((y) => y.year === targetYear)?.records ?? [];
        const existingIdByVeh = new Map<string, string>();
        for (const rec of currentYearRecords) {
          const norm = normalizeVehicleKey(rec.vehicleNumber);
          if (norm && !existingIdByVeh.has(norm)) {
            existingIdByVeh.set(norm, rec.id);
          }
        }

        setYearDataList((currentList) => {
          let yearExists = false;
          const updatedList = currentList.map((y) => {
            if (y.year === targetYear) {
              yearExists = true;
              const existingIndexByVeh = new Map<string, number>();
              const nextRecords = [...y.records];
              nextRecords.forEach((r, idx) => {
                const nv = normalizeVehicleKey(r.vehicleNumber);
                if (nv && !existingIndexByVeh.has(nv)) {
                  existingIndexByVeh.set(nv, idx);
                }
              });
              const newRecordsToAdd: ClientRecord[] = [];

              for (const item of processed.autoApprovedRecords) {
                const veh = normalizeVehicleKey(item.clientRecord.vehicleNumber);
                const existingIdx = existingIndexByVeh.get(veh);
                if (existingIdx !== undefined) {
                  const existing = nextRecords[existingIdx];
                  nextRecords[existingIdx] = {
                    ...existing,
                    insurance: {
                      ...existing.insurance,
                      ...item.clientRecord.insurance,
                      expiryDate: item.clientRecord.insurance?.expiryDate || existing.insurance?.expiryDate || '',
                    },
                    updatedAt: Date.now(),
                  };
                } else {
                  newRecordsToAdd.push(item.clientRecord);
                }
              }

              return {
                ...y,
                records: [...newRecordsToAdd, ...nextRecords],
              };
            }
            return y;
          });

          if (!yearExists) {
            const newRecords = processed.autoApprovedRecords.map((a) => a.clientRecord);
            return [...updatedList, { year: targetYear, records: newRecords }];
          }
          return updatedList;
        });

        if (isLocalPdfFeatureAvailable()) {
          linkLocalPdfToRecordBatch(
            processed.autoApprovedRecords
              .filter((item) => Boolean(item.originalPending.sourceFileName))
              .map((item) => {
                const normVeh = normalizeVehicleKey(item.clientRecord.vehicleNumber);
                return {
                  branchId: activeBranch,
                  year: targetYear,
                  recordId: existingIdByVeh.get(normVeh) ?? item.clientRecord.id,
                  recordType: 'insurance' as const,
                  vehicleNumber: item.clientRecord.vehicleNumber,
                  policyNumber: item.clientRecord.insurance?.policyNumber,
                  fileName: item.originalPending.sourceFileName!,
                };
              }),
          );
          for (const item of processed.autoApprovedRecords) {
            const normVeh = normalizeVehicleKey(item.clientRecord.vehicleNumber);
            void ensurePendingRecordPdfLinked({
              branchId: activeBranch,
              year: targetYear,
              activeYear: settings.activeYear,
              recordId: existingIdByVeh.get(normVeh) ?? item.clientRecord.id,
              vehicleNumber: item.clientRecord.vehicleNumber,
              policyNumber: item.clientRecord.insurance?.policyNumber,
              notes: item.clientRecord.insurance?.notes,
              preferredFileName: item.originalPending.sourceFileName,
              userCompanies: settings.insuranceCompanies ?? [],
            });
          }
        }
      }

      // 2. Add remaining records to pending
      let addedToPending = 0;
      if (processed.pendingRecordsToAdd.length > 0) {
        addedToPending = await addPendingRecords(processed.pendingRecordsToAdd);
      }

      return {
        autoApproved: processed.autoApprovedRecords.length,
        addedToPending,
        total: scannedList.length,
      };
    },
    [activeBranch, settings.activeYear, settings.autoApproveRenewals, settings.insuranceCompanies, yearDataList, addPendingRecords, setYearDataList],
  );

  // Batch approve multiple pending records in one atomic update
  const handleBatchApprovePendingRecords = useCallback(
    async (items: { record: PendingInsuranceRecord; phoneNumber: string }[]) => {
      if (!items.length) return;
      const targetYear = settings.activeYear || new Date().getFullYear().toString();
      const currentYearRecords = yearDataList.find((y) => y.year === targetYear)?.records ?? [];
      const existingByVeh = new Map<string, ClientRecord>();
      for (const rec of currentYearRecords) {
        const nv = normalizeVehicleKey(rec.vehicleNumber);
        if (nv && !existingByVeh.has(nv)) {
          existingByVeh.set(nv, rec);
        }
      }

      const clientRecordsToAdd: ClientRecord[] = [];
      const clientRecordsToUpdateByVeh = new Map<string, ClientRecord>();
      const pendingIdsToRemove: string[] = [];
      const pendingLinksToSave: Array<{
        recordId: string;
        vehicleNumber: string;
        policyNumber?: string;
        notes?: string;
        fileName?: string;
      }> = [];

      for (const item of items) {
        const { record, phoneNumber } = item;
        const phone = phoneNumber.trim();
        if (phone.length < 10) continue;

        const derivedVehicleModel =
          record.vehicleDetails ||
          (record.notes
            ? record.notes
                .replace(/\s*\(Policy:.*?\)/i, '')
                .replace(/\s*•\s*Policy:.*$/i, '')
                .trim()
            : undefined);
        const autoNotes = record.notes || (record.policyNumber ? `Policy: ${record.policyNumber}` : undefined);
        const normVeh = normalizeVehicleKey(record.vehicleNumber);
        const existingTarget = normVeh ? existingByVeh.get(normVeh) : undefined;

        const resolvedId = existingTarget
          ? existingTarget.id
          : `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

        const builtRecord: ClientRecord = {
          id: resolvedId,
          vehicleNumber: record.vehicleNumber.trim().toUpperCase(),
          clientName: (record.clientName || existingTarget?.clientName || 'CLIENT').trim().toUpperCase(),
          phoneNumber: phone,
          insurance: {
            ...(existingTarget?.insurance || {}),
            expiryDate: record.expiryDate,
            insuranceCompany: record.insuranceCompany,
            policyNumber: record.policyNumber,
            vehicleDetails: derivedVehicleModel || existingTarget?.insurance?.vehicleDetails,
            notes: autoNotes || existingTarget?.insurance?.notes,
            notified: false,
          },
          createdAt: existingTarget?.createdAt ?? Date.now(),
          updatedAt: Date.now(),
        };

        if (existingTarget) {
          clientRecordsToUpdateByVeh.set(normVeh, builtRecord);
        } else {
          clientRecordsToAdd.push(builtRecord);
        }

        pendingLinksToSave.push({
          recordId: resolvedId,
          vehicleNumber: builtRecord.vehicleNumber,
          policyNumber: record.policyNumber,
          notes: autoNotes,
          fileName: record.sourceFileName,
        });
        pendingIdsToRemove.push(record.id);
      }

      if (clientRecordsToAdd.length > 0 || clientRecordsToUpdateByVeh.size > 0) {
        setYearDataList((currentList) => {
          let yearExists = false;
          const updatedList = currentList.map((y) => {
            if (y.year === targetYear) {
              yearExists = true;
              const updatedExisting = y.records.map((rec) => {
                const replacement = clientRecordsToUpdateByVeh.get(normalizeVehicleKey(rec.vehicleNumber));
                return replacement ? { ...rec, ...replacement } : rec;
              });
              return { ...y, records: [...clientRecordsToAdd, ...updatedExisting] };
            }
            return y;
          });
          if (!yearExists) {
            return [...updatedList, { year: targetYear, records: [...clientRecordsToAdd, ...clientRecordsToUpdateByVeh.values()] }];
          }
          return updatedList;
        });
        if (isLocalPdfFeatureAvailable()) {
          linkLocalPdfToRecordBatch(
            pendingLinksToSave
              .filter((entry) => Boolean(entry.fileName))
              .map((entry) => ({
                branchId: activeBranch,
                year: targetYear,
                recordId: entry.recordId,
                recordType: 'insurance' as const,
                vehicleNumber: entry.vehicleNumber,
                policyNumber: entry.policyNumber,
                fileName: entry.fileName!,
              })),
          );
          for (const entry of pendingLinksToSave) {
            void ensurePendingRecordPdfLinked({
              branchId: activeBranch,
              year: targetYear,
              activeYear: settings.activeYear,
              recordId: entry.recordId,
              vehicleNumber: entry.vehicleNumber,
              policyNumber: entry.policyNumber,
              notes: entry.notes,
              preferredFileName: entry.fileName,
              userCompanies: settings.insuranceCompanies ?? [],
            });
          }
        }
        await removePendingRecords(pendingIdsToRemove);
      }
    },
    [activeBranch, settings.activeYear, settings.insuranceCompanies, yearDataList, setYearDataList, removePendingRecords],
  );

  const handleProcessScannedRef = useRef(handleProcessScannedRecords);
  handleProcessScannedRef.current = handleProcessScannedRecords;
  const insuranceCompaniesRef = useRef(settings.insuranceCompanies ?? []);
  insuranceCompaniesRef.current = settings.insuranceCompanies ?? [];
  const backupBuilderRef = useRef(() => buildFullAppBackup(activeBranch, settings, yearDataList, trashItems));
  backupBuilderRef.current = () => buildFullAppBackup(activeBranch, settings, yearDataList, trashItems);
  const [intakeFolderVersion, setIntakeFolderVersion] = useState(0);

  useEffect(() => {
    const onFolderChange = () => setIntakeFolderVersion((v) => v + 1);
    window.addEventListener(INTAKE_FOLDER_CHANGED_EVENT, onFolderChange);
    return () => window.removeEventListener(INTAKE_FOLDER_CHANGED_EVENT, onFolderChange);
  }, []);

  const hasElectronDesktop = typeof window !== 'undefined' && Boolean(window.electronAPI);

  // Automatic PDF Intake Watcher on Desktop (Electron) — stays active across tray/background mode
  useEffect(() => {
    if ((!isDesktopLayout && !hasElectronDesktop) || !settings.activeYear) return;
    const folder = getIntakeFolderPath(activeBranch, settings.activeYear);
    if (!folder) return;

    const stopWatcher = startFolderAutoWatch(
      folder,
      settings.activeYear,
      activeBranch,
      (newRecords) => {
        void handleProcessScannedRef.current(newRecords);
      },
      () => insuranceCompaniesRef.current,
    );

    return () => {
      stopWatcher();
    };
  }, [isDesktopLayout, hasElectronDesktop, activeBranch, settings.activeYear, intakeFolderVersion]);

  // Daily Automated Backup in configured desktop folder (default: 5:00 PM, 7-day retention)
  useEffect(() => {
    if (!isDesktopLayout && !hasElectronDesktop) return;
    const stopAutoBackup = startDesktopAutoBackup(
      () => backupBuilderRef.current(),
      settings.autoBackup,
    );
    return () => {
      stopAutoBackup();
    };
  }, [
    isDesktopLayout,
    hasElectronDesktop,
    settings.autoBackup?.folderPath,
    settings.autoBackup?.hour,
    settings.autoBackup?.minute,
    settings.autoBackup?.retentionDays,
  ]);

  // Handle approving a pending insurance record into active client records
  const handleApprovePendingRecord = useCallback(
    async (pendingRecord: PendingInsuranceRecord, phoneNumber: string) => {
      const targetYear = pendingRecord.year || settings.activeYear || new Date().getFullYear().toString();
      const derivedVehicleModel =
        pendingRecord.vehicleDetails ||
        (pendingRecord.notes
          ? pendingRecord.notes.replace(/\s*\(Policy:.*?\)/i, '').replace(/\s*•\s*Policy:.*$/i, '').trim()
          : undefined);
      const autoNotes =
        pendingRecord.notes || (pendingRecord.policyNumber ? `Policy: ${pendingRecord.policyNumber}` : undefined);

      const normalizedTargetVeh = normalizeVehicleKey(pendingRecord.vehicleNumber);
      const existingTarget = yearDataList
        .find((y) => y.year === targetYear)
        ?.records.find((r) => normalizeVehicleKey(r.vehicleNumber) === normalizedTargetVeh);

      const newClientRecord: ClientRecord = {
        id: existingTarget?.id || `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        vehicleNumber: pendingRecord.vehicleNumber.trim().toUpperCase(),
        clientName: (pendingRecord.clientName || 'CLIENT').trim().toUpperCase(),
        phoneNumber: phoneNumber.trim(),
        insurance: {
          expiryDate: pendingRecord.expiryDate,
          insuranceCompany: pendingRecord.insuranceCompany,
          policyNumber: pendingRecord.policyNumber,
          vehicleDetails: derivedVehicleModel,
          notes: autoNotes,
          notified: false,
        },
        createdAt: existingTarget?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
      };

      setYearDataList((currentList) => {
        let yearExists = false;
        const updatedList = currentList.map((y) => {
          if (y.year === targetYear) {
            yearExists = true;
            const existingIdx = y.records.findIndex(
              (r) => normalizeVehicleKey(r.vehicleNumber) === normalizedTargetVeh,
            );
            if (existingIdx >= 0) {
              const recs = [...y.records];
              recs[existingIdx] = {
                ...recs[existingIdx],
                clientName: (newClientRecord.clientName || recs[existingIdx].clientName || 'CLIENT').trim().toUpperCase(),
                phoneNumber: newClientRecord.phoneNumber || recs[existingIdx].phoneNumber,
                insurance: {
                  ...recs[existingIdx].insurance,
                  ...newClientRecord.insurance,
                  vehicleDetails: derivedVehicleModel || recs[existingIdx].insurance?.vehicleDetails,
                  notes: autoNotes || recs[existingIdx].insurance?.notes,
                  expiryDate:
                    newClientRecord.insurance?.expiryDate ||
                    recs[existingIdx].insurance?.expiryDate ||
                    pendingRecord.expiryDate,
                },
                updatedAt: Date.now(),
              };
              return { ...y, records: recs };
            }
            return { ...y, records: [newClientRecord, ...y.records] };
          }
          return y;
        });

        if (!yearExists) {
          return [...updatedList, { year: targetYear, records: [newClientRecord] }];
        }
        return updatedList;
      });

      if (isLocalPdfFeatureAvailable()) {
        await ensurePendingRecordPdfLinked({
          branchId: activeBranch,
          year: targetYear,
          activeYear: settings.activeYear,
          recordId: newClientRecord.id,
          vehicleNumber: newClientRecord.vehicleNumber,
          policyNumber: newClientRecord.insurance?.policyNumber,
          notes: newClientRecord.insurance?.notes,
          preferredFileName: pendingRecord.sourceFileName,
          userCompanies: settings.insuranceCompanies ?? [],
        });
      }

      await removePendingRecord(pendingRecord.id);
    },
    [activeBranch, settings.activeYear, settings.insuranceCompanies, yearDataList, setYearDataList, removePendingRecord],
  );

  const expiringNotifications = useMemo(() => {
    const handled = handledReminderKeys(sentReminders);
    return collectExpiringNotifications(yearDataList, Math.max(30, notificationLeadDays)).filter(
      (item) => !handled.has(reminderKey(item.record.vehicleNumber, item.type, item.expiryDate)),
    );
  }, [yearDataList, sentReminders, notificationDay, notificationLeadDays]);

  // Persist handled renewal state for every send path and every synced device.
  // Wait until initial remote sync is complete to never overwrite cloud data on fresh devices!
  useEffect(() => {
    if (isYearDataRemoteEnabled && !isYearDataInitialSyncComplete) return;
    const next = dismissHandledReminders(yearDataList, sentReminders);
    if (next !== yearDataList) setYearDataList((current) => dismissHandledReminders(current, sentReminders));
  }, [yearDataList, sentReminders, setYearDataList, isYearDataRemoteEnabled, isYearDataInitialSyncComplete]);

  // Trigger background automated reminders scanner and sender (stays active in desktop tray/background mode)
  useAutoReminders(
    (hasElectronDesktop || (isDesktopLayout && supportsOpenWA())) && (effectiveSettings.autoReminderEnabled ?? false),
    expiringNotifications,
    sentReminders,
    setSentReminders,
    effectiveSettings,
  );

  const isCloudSyncEnabled =
    isYearDataRemoteEnabled || isSentRemindersRemoteEnabled || isBranchLedgerRemoteEnabled;

  const activeSyncStatuses = useMemo(() => {
    const statuses: SyncStatus[] = [];
    if (isYearDataRemoteEnabled) {
      statuses.push(yearDataSyncStatus);
    }
    if (isSentRemindersRemoteEnabled) {
      statuses.push(sentRemindersSyncStatus);
    }
    if (isBranchLedgerRemoteEnabled) {
      statuses.push(branchLedgerSyncStatus);
    }
    return statuses;
  }, [
    branchLedgerSyncStatus,
    isBranchLedgerRemoteEnabled,
    isSentRemindersRemoteEnabled,
    isYearDataRemoteEnabled,
    sentRemindersSyncStatus,
    yearDataSyncStatus,
  ]);
  const overallSyncStatus = pickDominantStatus(activeSyncStatuses);

  const overallSyncLabel = useMemo(() => getSyncLabel(overallSyncStatus), [overallSyncStatus]);
  const overallSyncClassName = useMemo(() => getSyncTextClass(overallSyncStatus), [overallSyncStatus]);

  const aggregatedLastSyncedAt = useMemo(() => {
    const candidates: Date[] = [];
    if (isYearDataRemoteEnabled && yearDataLastSyncedAt) {
      candidates.push(yearDataLastSyncedAt);
    }
    if (isSentRemindersRemoteEnabled && sentRemindersLastSyncedAt) {
      candidates.push(sentRemindersLastSyncedAt);
    }
    if (isBranchLedgerRemoteEnabled && branchLedgerLastSyncedAt) {
      candidates.push(branchLedgerLastSyncedAt);
    }
    if (!candidates.length) {
      return null;
    }
    return candidates.reduce((latest, current) => (current.getTime() > latest.getTime() ? current : latest));
  }, [
    branchLedgerLastSyncedAt,
    isBranchLedgerRemoteEnabled,
    isSentRemindersRemoteEnabled,
    isYearDataRemoteEnabled,
    sentRemindersLastSyncedAt,
    yearDataLastSyncedAt,
  ]);

  const [cloudStorageMode, setCloudStorageMode] = useState<CloudStorageMode>(() => getCloudStorageMode());
  useEffect(() => onCloudStorageModeChange(setCloudStorageMode), []);

  const otherBranch: BranchId = activeBranch === 'jamkandorna' ? 'dhoraji' : 'jamkandorna';
  const [otherBranchMetrics, setOtherBranchMetrics] = useState<BranchSummaryMetrics>({
    recordsCount: 0,
    approxBytes: 0,
  });

  const activeBranchMetrics = useMemo(() => {
    if (activeTab !== 'settings') {
      return { recordsCount: 0, approxBytes: 0 };
    }
    const recordsCount = yearDataList.reduce((sum, y) => sum + (y.records?.length || 0), 0);
    const approxBytes = estimateYearDataCloudBytes(yearDataList, true);
    const summary = { recordsCount, approxBytes };
    writeCachedBranchMetrics(activeBranch, summary);
    return summary;
  }, [yearDataList, activeTab, activeBranch]);

  useEffect(() => {
    if (activeTab !== 'settings') return;
    setOtherBranchMetrics(readCachedBranchMetrics(otherBranch));

    if (!isCloudSyncEnabled || !isSharedAuthConfigured) return;
    let cancelled = false;
    void fetchBranchSummaryMetrics(otherBranch)
      .then((metrics) => {
        if (!cancelled) {
          setOtherBranchMetrics(metrics);
        }
      })
      .catch(() => {
        // Keep cached metrics for the inactive branch when offline
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, otherBranch, isCloudSyncEnabled, isSharedAuthConfigured, sharedAuthStatus, yearDataLastSyncedAt]);

  const cloudMetrics = useMemo(
    () => ({
      recordsCount: activeBranchMetrics.recordsCount + otherBranchMetrics.recordsCount,
      approxBytes: activeBranchMetrics.approxBytes + otherBranchMetrics.approxBytes,
    }),
    [activeBranchMetrics, otherBranchMetrics],
  );

  const [initialCloudWaitTimedOut, setInitialCloudWaitTimedOut] = useState(false);

  // Attempt automatic shared-account sign-in once when auth finishes loading and shared credentials are bundled.
  const autoSignInTriedRef = useRef(false);
  useEffect(() => {
    if (!isCloudSyncEnabled || !isSharedAuthConfigured) return;

    const handleOnlineRetry = () => {
      if (sharedAuthStatus === 'signed-out' || sharedAuthStatus === 'error') {
        autoSignInTriedRef.current = false;
      }
    };
    window.addEventListener('online', handleOnlineRetry);

    if (autoSignInTriedRef.current || sharedAuthStatus === 'loading' || sharedAuthStatus === 'signed-in') {
      return () => window.removeEventListener('online', handleOnlineRetry);
    }

    if (!hasSharedAuthCredentials()) {
      return () => window.removeEventListener('online', handleOnlineRetry);
    }

    autoSignInTriedRef.current = true;
    (async () => {
      try {
        await signInSharedUser();
      } catch (err) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          autoSignInTriedRef.current = false;
        }
        console.warn('Automatic shared-account sign-in failed', err);
      }
    })();

    return () => window.removeEventListener('online', handleOnlineRetry);
  }, [
    isCloudSyncEnabled,
    isSharedAuthConfigured,
    sharedAuthStatus,
    signInSharedUser,
  ]);

  const isWaitingForInitialCloud =
    isCloudSyncEnabled &&
    isSharedAuthConfigured &&
    yearDataList.length === 0 &&
    !isYearDataInitialSyncComplete &&
    !initialCloudWaitTimedOut &&
    sharedAuthStatus !== 'signed-out' &&
    sharedAuthStatus !== 'error' &&
    yearDataSyncStatus !== 'offline' &&
    yearDataSyncStatus !== 'error' &&
    (typeof navigator === 'undefined' || navigator.onLine);

  useEffect(() => {
    if (!isWaitingForInitialCloud) return;
    const timer = window.setTimeout(() => setInitialCloudWaitTimedOut(true), 10000);
    return () => clearTimeout(timer);
  }, [isWaitingForInitialCloud]);
  useEffect(() => {
    if (yearDataSyncError) {
      console.error('Year data sync error', yearDataSyncError);
    }
  }, [yearDataSyncError]);

  // Compute visible notifications count using same rules as NotificationPage
  const visibleNotificationsCount = useMemo(() => {
    let count = 0;
    for (const notification of expiringNotifications) {
      const status = notificationStatus(notification.type, notification.daysUntilExpiry, notificationLeadDays);
      if (status) count++;
    }
    return count;
  }, [expiringNotifications, notificationLeadDays]);

  useEffect(() => {
    if (yearDataList.length === 0) {
      if (settings.activeYear) {
        setSettings((prev) => (prev.activeYear ? { ...prev, activeYear: '' } : prev));
      }
      return;
    }

    const hasActiveYear = settings.activeYear ? yearDataList.some((year) => year.year === settings.activeYear) : false;

    if (!hasActiveYear) {
      const fallbackYear = yearDataList[0]?.year ?? '';
      if (fallbackYear && fallbackYear !== settings.activeYear) {
        setSettings((prev) => (prev.activeYear === fallbackYear ? prev : { ...prev, activeYear: fallbackYear }));
      }
    }
  }, [yearDataList, settings.activeYear, setSettings]);

  // Theme hook
  const { setTheme } = useTheme();

  // Sync theme and readable text scale with settings
  useEffect(() => {
    setTheme(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (settings.textScale === 'large') {
      document.documentElement.dataset.textScale = 'large';
    } else {
      delete document.documentElement.dataset.textScale;
    }
  }, [settings.textScale]);

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.electronAPI?.backup : undefined;
    if (!api?.getAutoConfig) return;
    void api
      .getAutoConfig()
      .then((cfg) => {
        setSettings((prev) => {
          if (prev.autoBackup) return prev;
          return {
            ...prev,
            autoBackup: {
              folderPath: cfg.folderPath,
              hour: cfg.hour,
              minute: cfg.minute,
              retentionDays: cfg.retentionDays,
            },
          };
        });
      })
      .catch(() => {});
  }, [setSettings]);

  const reinforceHistoryEntry = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }
    window.history.pushState(null, '', window.location.href);
  }, []);

  const handleBackButton = useCallback(
    (event?: Event) => {
      event?.preventDefault?.();
      event?.stopPropagation?.();

      if (closeTopIosDialog()) {
        reinforceHistoryEntry();
        return;
      }

      if (window.matchMedia('(max-width: 1023px)').matches && document.querySelector('.anchored-popover,.calendar-backdrop,.m-calendar-dialog')) {
        reinforceHistoryEntry();
        return;
      }
      if (window.matchMedia('(max-width: 1023px)').matches && document.querySelector('[data-mobile-overlay="true"]')) {
        window.dispatchEvent(new Event('mobile-dismiss-overlay', { cancelable: true }));
        reinforceHistoryEntry();
        return;
      }

      if (isTrashModalOpen) {
        setIsTrashModalOpen(false);
        reinforceHistoryEntry();
        return;
      }

      if (appMode === 'record' && clientRecordPageRef.current && clientRecordPageRef.current.handleBackPress()) {
        reinforceHistoryEntry();
        return;
      }

      if (activeTab === 'notifications' && isNotificationDetailOpen) {
        setNotificationDetailCloseSignal((signal) => signal + 1);
        setIsNotificationDetailOpen(false);
        reinforceHistoryEntry();
        return;
      }

      if (isLiveTourOpen) {
        handleCloseLiveTour();
      } else if (showTutorial) {
        setShowTutorial(false);
      } else if (showExitConfirm) {
        setShowExitConfirm(false);
      } else if (activeTab === 'settings' || activeTab === 'notifications') {
        setActiveTab(lastMainTab);
      } else {
        setShowExitConfirm(true);
      }

      reinforceHistoryEntry();
    },
    [
      activeTab,
      appMode,
      handleCloseLiveTour,
      isLiveTourOpen,
      isNotificationDetailOpen,
      isTrashModalOpen,
      lastMainTab,
      reinforceHistoryEntry,
      showExitConfirm,
      showTutorial,
    ],
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    reinforceHistoryEntry();

    const handlePopState = (event: PopStateEvent) => {
      event.preventDefault();
      handleBackButton(event);
    };

    const handleDocumentBack = (event: Event) => handleBackButton(event);

    window.addEventListener('popstate', handlePopState);
    if (typeof document !== 'undefined') {
      document.addEventListener('backbutton', handleDocumentBack as EventListener);
    }

    let capacitorHandle: PluginListenerHandle | undefined;
    if (CapacitorApp && typeof CapacitorApp.addListener === 'function') {
      CapacitorApp.addListener('backButton', () => handleBackButton())
        .then((listener) => {
          capacitorHandle = listener;
        })
        .catch(() => {
          capacitorHandle = undefined;
        });
    }

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (typeof document !== 'undefined') {
        document.removeEventListener('backbutton', handleDocumentBack as EventListener);
      }
      capacitorHandle?.remove?.();
    };
  }, [handleBackButton, reinforceHistoryEntry]);

  // Keyboard and focus handling
  useEffect(() => {
    return () => {
      if (keyboardBlurTimeoutRef.current !== undefined) {
        window.clearTimeout(keyboardBlurTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let visualViewport: VisualViewport | null = null;
    let rafId: number | null = null;
    let disposed = false;

    const setVisibility = (visible: boolean, height = 0) => {
      if (disposed) {
        return;
      }
      if (visible && keyboardBlurTimeoutRef.current !== undefined) {
        window.clearTimeout(keyboardBlurTimeoutRef.current);
        keyboardBlurTimeoutRef.current = undefined;
      }
      if (!visible && keyboardBlurTimeoutRef.current !== undefined) {
        window.clearTimeout(keyboardBlurTimeoutRef.current);
        keyboardBlurTimeoutRef.current = undefined;
      }
      if (visible) {
        activeTextInputsRef.current = Math.max(activeTextInputsRef.current, 1);
        setIsTextInputFocused(true);
      } else {
        activeTextInputsRef.current = 0;
        setIsTextInputFocused(false);
      }
      setKeyboardState((prev) => {
        if (visible) {
          const nextHeight = height > 0 ? height : prev.height;
          if (prev.isVisible && prev.height === nextHeight) {
            return prev;
          }
          if (typeof window !== 'undefined') {
            const estimatedViewport = Math.max(0, Math.round(window.innerHeight - nextHeight));
            if (estimatedViewport > 0) {
              setViewportHeight((prevHeight) =>
                Math.abs(prevHeight - estimatedViewport) > 1 ? estimatedViewport : prevHeight,
              );
            }
          }
          return { isVisible: true, height: nextHeight };
        }
        if (!prev.isVisible) {
          if (typeof window !== 'undefined') {
            const estimatedViewport = Math.round(window.innerHeight);
            if (estimatedViewport > 0) {
              setViewportHeight((prevHeight) =>
                Math.abs(prevHeight - estimatedViewport) > 1 ? estimatedViewport : prevHeight,
              );
              setViewportBaseline((prevBaseline) =>
                Math.abs(prevBaseline - estimatedViewport) > 1 ? estimatedViewport : prevBaseline,
              );
            }
          }
          return prev.height === 0 ? prev : { isVisible: false, height: 0 };
        }
        if (typeof window !== 'undefined') {
          const estimatedViewport = Math.round(window.innerHeight);
          if (estimatedViewport > 0) {
            setViewportHeight((prevHeight) =>
              Math.abs(prevHeight - estimatedViewport) > 1 ? estimatedViewport : prevHeight,
            );
            setViewportBaseline((prevBaseline) =>
              Math.abs(prevBaseline - estimatedViewport) > 1 ? estimatedViewport : prevBaseline,
            );
          }
        }
        return { isVisible: false, height: 0 };
      });
    };

    const handleViewportChange = () => {
      if (!visualViewport) {
        return;
      }
      const rawDiff = window.innerHeight - visualViewport.height - visualViewport.offsetTop;
      const nextViewportHeight = Math.round(visualViewport.height + visualViewport.offsetTop);
      const baseline = viewportBaselineRef.current > 0 ? viewportBaselineRef.current : nextViewportHeight;
      const heightDelta = baseline > 0 ? Math.max(0, baseline - nextViewportHeight) : 0;
      const visible = rawDiff > 50 || heightDelta > 28;
      const effectiveHeight = visible ? (rawDiff > 0 ? rawDiff : heightDelta) : 0;

      if (!disposed && nextViewportHeight > 0) {
        setViewportHeight((prevHeight) =>
          Math.abs(prevHeight - nextViewportHeight) > 16 ? nextViewportHeight : prevHeight,
        );
        if (!visible) {
          setViewportBaseline((prevBaseline) =>
            Math.abs(prevBaseline - nextViewportHeight) > 16 ? nextViewportHeight : prevBaseline,
          );
        }
      }

      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        // MobileKeyboard.tsx handles --toolbar-kb-offset; this only drives React state
        setVisibility(visible, visible ? effectiveHeight : 0);
      });
    };

    if (typeof window !== 'undefined' && 'visualViewport' in window) {
      visualViewport = window.visualViewport;
      if (visualViewport) {
        visualViewport.addEventListener('resize', handleViewportChange);
        handleViewportChange();
      }
    }

    return () => {
      disposed = true;
      if (visualViewport) {
        visualViewport.removeEventListener('resize', handleViewportChange);
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleResize = () => {
      const next = Math.round(window.innerHeight);
      if (next > 0) {
        setViewportBaseline((prevBaseline) => (Math.abs(prevBaseline - next) > 1 ? next : prevBaseline));
        setViewportHeight((prevHeight) => (Math.abs(prevHeight - next) > 1 ? next : prevHeight));
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (activeTab === 'settings' || activeTab === 'notifications') {
    }
  }, [activeTab]);

  const handleTabChange = async (tab: RecordType) => {
    if (tab !== activeTab) {
      void Haptics.impact().catch(() => {});
      setLastMainTab(tab);
      // store per-mode last tab
      if (appMode === 'instant') {
        setLastInstantTab(tab);
      } else {
        setLastRecordTab(tab);
      }
      setActiveTab(tab);
    }
  };



  const handleMobileDesktopNavigate = useCallback(
    (view: DesktopView) => {
      if (view === 'openwa' && !supportsOpenWA()) return;
      void Haptics.impact();
      setDesktopView(view);
      setActiveTab((current) => {
        if (current === 'settings' || current === 'notifications') {
          return lastMainTab;
        }
        return current;
      });
    },
    [lastMainTab],
  );

  const handleSettingsBack = useCallback(() => {
    void Haptics.impact();
    setActiveTab(lastMainTab);
  }, [lastMainTab]);

  const handleExitConfirm = useCallback(() => {
    // Close the confirmation dialog immediately for crisp mobile UX
    setShowExitConfirm(false);
    try {
      closeTopIosDialog?.();
    } catch (err) {
      /* ignore */
    }

    // If Capacitor App exit API is available, call it. This covers Android native builds
    // and some webview hosts that provide the App plugin. Try to call directly rather
    // than relying solely on platform string detection.
    try {
      if (CapacitorApp && typeof (CapacitorApp as any).exitApp === 'function') {
        (CapacitorApp as any).exitApp();
        return;
      }
    } catch (e) {
      // ignore and fallthrough
    }

    // Fallback: try platform detection and call exit if running on Android
    try {
      const platform =
        typeof Capacitor !== 'undefined' && typeof Capacitor.getPlatform === 'function'
          ? Capacitor.getPlatform()
          : typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
            ? 'android'
            : 'web';
      if (platform === 'android') {
        try {
          CapacitorApp.exitApp();
        } catch (e) {
          /* ignore */
        }
      }
    } catch (e) {
      // nothing more to do
    }
  }, [setShowExitConfirm]);

  const handleSettingsClick = async () => {
    void Haptics.impact().catch(() => {});
    if (activeTab === 'settings') {
      setActiveTab(lastMainTab);
      return;
    }
    if (activeTab === 'notifications') {
      setActiveTab('settings');
      return;
    }
    setLastMainTab(activeTab as RecordType);
    setActiveTab('settings');
  };

  const handleNotificationClick = async () => {
    void Haptics.impact().catch(() => {});
    if (activeTab === 'notifications') {
      setActiveTab(lastMainTab);
      return;
    }
    if (activeTab === 'settings') {
      setActiveTab('notifications');
      return;
    }
    setLastMainTab(activeTab as RecordType);
    setActiveTab('notifications');
  };

  const handleModeChange = async (mode: AppMode) => {
    void Haptics.impact().catch(() => {});
    setAppMode(mode);
    // restore the last tab the user had in the target mode
    if (mode === 'instant') {
      setActiveTab(lastInstantTab);
      setLastMainTab(lastInstantTab);
      setDesktopView('instant');
    } else {
      setActiveTab(lastRecordTab); // Will show client record page with the last active record tab
      setLastMainTab(lastRecordTab);
      setDesktopView('record');
    }
  };

  const handleWidgetRoute = useCallback(
    (route: string) => {
      if (!route) return;
      const cleaned = route.trim().toLowerCase();
      setShowTutorial(false);
      setShowExitConfirm(false);
      setIsLiveTourOpen(false);
      setIsNotificationDetailOpen(false);
      try {
        closeTopIosDialog?.();
      } catch {
        /* ignore */
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('mobile-dismiss-overlay', { cancelable: true }));
      }

      if (cleaned === 'notifications') {
        setLastMainTab((prev) => (activeTab === 'settings' || activeTab === 'notifications' ? prev : (activeTab as RecordType)));
        setActiveTab('notifications');
        return;
      }

      if (cleaned === 'dashboard') {
        setActiveTab(lastMainTab);
        setDesktopView('dashboard');
        return;
      }

      if (cleaned === 'pending_policy' || cleaned === 'pending-policy') {
        setIsTrashModalOpen(false);
        setActiveTab(lastMainTab);
        setDesktopView('pending');
        return;
      }

      if (cleaned === 'ledger') {
        setIsTrashModalOpen(false);
        setActiveTab(lastMainTab);
        setDesktopView('ledger');
        return;
      }

      if (cleaned === 'trash') {
        setDesktopView('record');
        setAppMode('record');
        setActiveTab(lastRecordTab);
        setLastMainTab(lastRecordTab);
        handleOpenTrashModal();
        return;
      }

      if (cleaned === 'search') {
        setDesktopView('record');
        setAppMode('record');
        setActiveTab(lastRecordTab);
        setLastMainTab(lastRecordTab);
        pendingSearchFocus.current = true;
        window.requestAnimationFrame(() => {
          if (clientRecordPageRef.current?.focusSearch()) {
            pendingSearchFocus.current = false;
          } else {
            window.setTimeout(() => {
              if (clientRecordPageRef.current?.focusSearch()) {
                pendingSearchFocus.current = false;
              }
            }, 160);
          }
        });
        return;
      }

      if (cleaned === 'add') {
        setDesktopView('record');
        setAppMode('record');
        setActiveTab(lastRecordTab);
        setLastMainTab(lastRecordTab);
        setOpenNewRecordTrigger((prev) => Math.max(Date.now(), prev + 1));
        return;
      }

      const [scope, rawCategory] = cleaned.split(':');
      const validCategories: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];
      const category = validCategories.includes(rawCategory as RecordType) ? (rawCategory as RecordType) : null;

      if (scope === 'add') {
        const targetTab = category ?? lastRecordTab;
        setDesktopView('record');
        setAppMode('record');
        setLastRecordTab(targetTab);
        setLastMainTab(targetTab);
        setActiveTab(targetTab);
        setOpenNewRecordTrigger((prev) => Math.max(Date.now(), prev + 1));
        return;
      }

      if (scope === 'instant') {
        const targetTab = category ?? lastInstantTab;
        setDesktopView('instant');
        setAppMode('instant');
        setLastInstantTab(targetTab);
        setLastMainTab(targetTab);
        setActiveTab(targetTab);
        return;
      }

      if (scope === 'record') {
        const targetTab = category ?? lastRecordTab;
        setDesktopView('record');
        setAppMode('record');
        setLastRecordTab(targetTab);
        setLastMainTab(targetTab);
        setActiveTab(targetTab);
      }
    },
    [activeTab, handleOpenTrashModal, lastInstantTab, lastMainTab, lastRecordTab],
  );

  const handleWidgetActions = useCallback(
    (payload: WidgetActionsPayload) => {
      const settledReminderKeys = new Set<string>();
      for (const item of payload.settledReminders ?? []) {
        if (item.key?.trim()) {
          settledReminderKeys.add(item.key.trim());
        }
        if (item.vehicleNumber && item.recordType && item.expiryDate) {
          settledReminderKeys.add(reminderKey(item.vehicleNumber, item.recordType, item.expiryDate));
        }
      }

      const settledFeeIds = new Set<string>();
      const settledFeeVehicles = new Set<string>();
      for (const fee of payload.settledFees ?? []) {
        if (fee.id?.trim()) settledFeeIds.add(fee.id.trim());
        if (fee.vehicleNumber?.trim()) settledFeeVehicles.add(fee.vehicleNumber.replace(/\s+/g, '').toUpperCase());
      }

      if (settledReminderKeys.size === 0 && settledFeeIds.size === 0 && settledFeeVehicles.size === 0) {
        return;
      }

      commitYearAndTrash((prev) => {
        let next = settledReminderKeys.size > 0 ? dismissReminderKeys(prev.years, settledReminderKeys) : prev.years;
        let nextTrash = prev.trash;
        if (settledFeeIds.size > 0 || settledFeeVehicles.size > 0) {
          let changed = false;
          const newlyArchived: TrashRecordItem[] = [];
          const mapped = next.map((year) => {
            let yearChanged = false;
            const records = year.records
              .map((record) => {
                if (!record.pending) return record;
                const recVehicle = (record.vehicleNumber || '').replace(/\s+/g, '').toUpperCase();
                const matchesId = Boolean(record.id && settledFeeIds.has(record.id));
                const matchesFallback = !record.id && Boolean(recVehicle && settledFeeVehicles.has(recVehicle));
                if (!matchesId && !matchesFallback) return record;

                yearChanged = changed = true;
                const archived = createTrashItemFromSection({
                  record,
                  year: year.year,
                  section: 'pending',
                  reason: 'pending_settled',
                });
                if (archived) newlyArchived.push(archived);

                const updated: ClientRecord = {
                  ...record,
                  pending: undefined,
                  updatedAt: Date.now(),
                };
                const stillHasSection = Boolean(
                  updated.insurance || updated.puc || updated.fitness || updated.registration,
                );
                return stillHasSection ? updated : null;
              })
              .filter((rec): rec is ClientRecord => Boolean(rec));
            return yearChanged ? { ...year, records } : year;
          });
          if (changed) next = mapped;
          if (newlyArchived.length > 0) {
            nextTrash = [...newlyArchived, ...nextTrash];
          }
        }
        return { years: next, trash: nextTrash };
      });
    },
    [commitYearAndTrash],
  );

  const handleConsumeNewRecordTrigger = useCallback(() => {
    setOpenNewRecordTrigger(0);
  }, []);

  useWidgetSync({
    yearDataList,
    expiringNotifications,
    pendingRecords,
    branchLedgerEntries,
    trashItems,
    activeBranch,
    activeYear: settings.activeYear ?? '',
    templates: effectiveSettings.messageTemplates,
    signature: activeSignature,
    theme: settings.theme,
    leadDays: notificationLeadDays,
    notificationDay,
    onWidgetRoute: handleWidgetRoute,
    onWidgetActions: handleWidgetActions,
  });

  const handleStartLiveTour = useCallback(() => {
    tourOrigin.current = {
      view: desktopView,
      mode: appMode,
      tab: activeTab,
      mainTab: lastMainTab,
      recordTab: lastRecordTab,
      instantTab: lastInstantTab,
    };
    setShowTutorial(false);
    closeOverlaysForLiveTour();
    if (desktopView !== 'record' && desktopView !== 'instant') {
      setDesktopView('record');
    }
    setAppMode('record');
    setActiveTab(lastRecordTab);
    const initialStepId = liveTourSteps[0]?.id ?? null;
    setLiveTourStepId(initialStepId);
    const open = () => setIsLiveTourOpen(true);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(open);
    } else {
      open();
    }
  }, [
    appMode,
    activeTab,
    lastMainTab,
    lastRecordTab,
    lastInstantTab,
    closeOverlaysForLiveTour,
    desktopView,
    liveTourSteps,
  ]);

  // Show live tour on first launch instead of legacy tutorial modal
  useEffect(() => {
    if (!settings.showTutorial) {
      return;
    }
    setSettings((prev) => ({ ...prev, showTutorial: false }));
    handleStartLiveTour();
  }, [settings.showTutorial, setSettings, handleStartLiveTour]);

  const handleUpdateSettings = (newSettings: SettingsType) => {
    if (newSettings.desktopSidebarDefault !== settings.desktopSidebarDefault) {
      setDesktopSidebarWidth(newSettings.desktopSidebarDefault === 'compact' ? 64 : 208);
    }
    if (newSettings.autoBackup && window.electronAPI?.backup?.setAutoConfig) {
      void window.electronAPI.backup.setAutoConfig(newSettings.autoBackup).catch(() => {});
    }
    setSettings(newSettings);
  };

  const handleDesktopSidebarWidthChange = useCallback(
    (nextWidth: number) => {
      setDesktopSidebarWidth(nextWidth);
      const nextDefault: SidebarDefaultMode = nextWidth <= 64 ? 'compact' : 'expanded';
      setSettings((prev) =>
        (prev.desktopSidebarDefault ?? 'expanded') === nextDefault
          ? prev
          : { ...prev, desktopSidebarDefault: nextDefault },
      );
    },
    [setSettings],
  );

  const handleRecordModeTabChange = useCallback(
    (tab: RecordType) => {
      setActiveTab((current) => (current === 'settings' || current === 'notifications' ? current : tab));
      setLastRecordTab(tab);
      setLastMainTab(tab);
    },
    [setActiveTab, setLastRecordTab, setLastMainTab],
  );

  const handleInstantModeTabChange = useCallback(
    (tab: RecordType) => {
      setActiveTab((current) => (current === 'settings' || current === 'notifications' ? current : tab));
      setLastInstantTab(tab);
      setLastMainTab(tab);
    },
    [setActiveTab, setLastInstantTab, setLastMainTab],
  );

  useEffect(() => {
    if (!isLiveTourOpen || !liveTourStepId) {
      return;
    }

    const tourPage = liveTourSteps.find((step) => step.id === liveTourStepId)?.page;
    if (tourPage) {
      if (tourPage === 'settings' || tourPage === 'notifications') {
        openOverlayTab(tourPage);
      } else {
        closeOverlaysForLiveTour();
        setDesktopView(tourPage);
        if (tourPage === 'record' || tourPage === 'instant') {
          setAppMode(tourPage);
          setActiveTab('insurance');
          setLastMainTab('insurance');
        }
      }
      return;
    }

    if (liveTourStepId === 'tour-dashboard') {
      closeOverlaysForLiveTour();
      if (desktopView !== 'dashboard') {
        setDesktopView('dashboard');
      }
      return;
    }

    if (NOTIFICATION_TOUR_TARGET_IDS.has(liveTourStepId)) {
      openOverlayTab('notifications');
      return;
    }

    if (liveTourStepId === 'tour-settings') {
      openOverlayTab('settings');
      return;
    }

    if (WORKSPACE_TOUR_TARGET_IDS.has(liveTourStepId)) {
      closeOverlaysForLiveTour();
      if (desktopView !== 'record' && desktopView !== 'instant') {
        setDesktopView('record');
      }
      if (appMode !== 'record') {
        void handleModeChange('record');
      }
    }
  }, [
    appMode,
    closeOverlaysForLiveTour,
    desktopView,
    handleModeChange,
    isLiveTourOpen,
    liveTourStepId,
    liveTourSteps,
    openOverlayTab,
  ]);

  useEffect(() => {
    if (!isLiveTourOpen || typeof window === 'undefined') {
      return undefined;
    }
    const handle = window.requestAnimationFrame(() => {
      setLiveTourRefreshKey((prev) => prev + 1);
    });
    return () => window.cancelAnimationFrame(handle);
  }, [activeTab, appMode, desktopView, isLiveTourOpen, liveTourStepId]);

  const isSettingsOpen = activeTab === 'settings';
  const isNotificationsOpen = activeTab === 'notifications';

  const showDesktopEnhancements = isDesktopLayout;
  const showDesktopSidebar = showDesktopEnhancements && (desktopView === 'record' || desktopView === 'instant');
  const isWorkspaceTourStepActive =
    isLiveTourOpen && liveTourStepId !== null && WORKSPACE_TOUR_TARGET_IDS.has(liveTourStepId);
  const shouldHighlightClientRecordShell = showDesktopSidebar && appMode === 'record' && isWorkspaceTourStepActive;

  const mainInsetClass = desktopView === 'openwa' ? 'px-0' : showDesktopSidebar ? 'lg:pr-8' : 'lg:px-8';
  const mainInsetStyle = useMemo(
    () => ({
      paddingTop: desktopView === 'openwa' ? '64px' : 'calc(env(safe-area-inset-top, 0px) + 64px)',
      ...(showDesktopSidebar ? { paddingLeft: desktopSidebarWidth } : {}),
    }),
    [showDesktopSidebar, desktopView, desktopSidebarWidth],
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const handleKeyboardShortcuts = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      const key = event.key.toLowerCase();
      const navigationKey = /^Digit[1-6]$/.test(event.code) ? event.code.slice(-1) : key;
      const modifier = event.ctrlKey || event.metaKey;
      const target = event.target as HTMLElement | null;
      const isTextFieldTarget = Boolean(
        target &&
        (target.isContentEditable || ['input', 'textarea', 'select'].includes(target.tagName?.toLowerCase() ?? '')),
      );

      const overlaysActive =
        showTutorial || showExitConfirm || isLiveTourOpen || Boolean(document.querySelector('[aria-modal="true"]'));
      const blockRecordShortcuts = overlaysActive || isSettingsOpen || isNotificationsOpen || desktopView !== 'record';
      const openRecords = () => {
        setAppMode('record');
        setActiveTab(lastRecordTab);
        setLastMainTab(lastRecordTab);
        setDesktopView('record');
      };

      if (key === 'f1') {
        event.preventDefault();
        if (!overlaysActive) setShowTutorial(true);
        return;
      }
      if (overlaysActive) {
        if (modifier && ['n', 'f', 'k', 'b'].includes(key)) event.preventDefault();
        return;
      }
      if (!modifier && !event.altKey && key === 'escape' && (isSettingsOpen || isNotificationsOpen)) {
        event.preventDefault();
        setActiveTab(lastMainTab);
        return;
      }
      if (event.altKey && !modifier && /^[1-6]$/.test(navigationKey) && !isTextFieldTarget) {
        event.preventDefault();
        if (event.shiftKey && /^[1-5]$/.test(navigationKey)) {
          const category = (['insurance', 'puc', 'fitness', 'registration', 'pending'] as RecordType[])[
            Number(navigationKey) - 1
          ];
          openRecords();
          setActiveTab(category);
          setLastRecordTab(category);
          setLastMainTab(category);
        } else if (!event.shiftKey) {
          setActiveTab(lastMainTab);
          const view = (['dashboard', 'record', 'instant', 'pending', 'ledger', 'openwa'] as const)[
            Number(navigationKey) - 1
          ];
          if (view === 'openwa' && !supportsOpenWA()) return;
          if (view === 'record' || view === 'instant') void handleModeChange(view);
          else setDesktopView(view);
        }
        return;
      }
      if (!modifier) return;
      if ((key === ',' || event.code === 'Comma') && !event.altKey) {
        event.preventDefault();
        void handleSettingsClick();
        return;
      }
      if (key === 'b' && !event.altKey && !isTextFieldTarget && showDesktopSidebar && !isSettingsOpen && !isNotificationsOpen) {
        event.preventDefault();
        setDesktopSidebarWidth((width) => (width === 64 ? 208 : 64));
        return;
      }

      if (key === 'n' && !event.altKey) {
        event.preventDefault();
        if (desktopView === 'record' && appMode === 'record' && !isSettingsOpen && !isNotificationsOpen && clientRecordPageRef.current) {
          clientRecordPageRef.current.openNewRecord();
          return;
        }
        openRecords();
        setOpenNewRecordTrigger((prev) => Math.max(Date.now(), prev + 1));
        return;
      }

      if (key === 'tab') {
        if (appMode !== 'record' || blockRecordShortcuts) {
          return;
        }
        event.preventDefault();
        clientRecordPageRef.current?.cycleTab(event.shiftKey ? -1 : 1);
        return;
      }

      if ((key === 'f' || key === 'k') && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        pendingSearchFocus.current = true;
        openRecords();
        if (clientRecordPageRef.current?.focusSearch()) {
          pendingSearchFocus.current = false;
        } else {
          window.requestAnimationFrame(() => {
            if (pendingSearchFocus.current && clientRecordPageRef.current?.focusSearch()) {
              pendingSearchFocus.current = false;
            }
          });
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyboardShortcuts);
    return () => window.removeEventListener('keydown', handleKeyboardShortcuts);
  }, [
    appMode,
    desktopView,
    handleModeChange,
    handleSettingsClick,
    isNotificationsOpen,
    isSettingsOpen,
    lastRecordTab,
    lastMainTab,
    showExitConfirm,
    showTutorial,
    isLiveTourOpen,
    showDesktopSidebar,
  ]);
  const baseTab = (isSettingsOpen || isNotificationsOpen ? lastMainTab : activeTab) as RecordType;
  const computedViewportHeight = viewportHeight > 0 ? viewportHeight : undefined;
  const viewportKeyboardGap =
    computedViewportHeight && viewportBaseline > 0 ? Math.max(0, viewportBaseline - computedViewportHeight) : 0;
  const KEYBOARD_GAP_THRESHOLD = 28;
  const fallbackKeyboardActive =
    viewportKeyboardGap > KEYBOARD_GAP_THRESHOLD && (isKeyboardVisible || isTextInputFocused);
  const keyboardActive = isKeyboardVisible || fallbackKeyboardActive;
  const fallbackKeyboardHeight = fallbackKeyboardActive ? Math.max(viewportKeyboardGap, 1) : 0;
  const effectiveKeyboardHeight = keyboardActive
    ? keyboardHeight > 0
      ? keyboardHeight
      : fallbackKeyboardHeight > 0
        ? fallbackKeyboardHeight
        : 1
    : 0;
  // Keep navbar visible for overlays; only hide when keyboard is on-screen
  const bottomNavTemporarilyDisabled = isSettingsOpen || isNotificationsOpen || keyboardActive || isLiveTourOpen;

  useEffect(() => {
    if (!isNotificationsOpen) {
      setIsNotificationDetailOpen(false);
    }
  }, [isNotificationsOpen]);

  const handleManualSync = useCallback(async () => {
    if (!isCloudSyncEnabled) {
      throw new Error('Cloud sync is disabled.');
    }

    await refreshSharedUser();
    const tasks: Promise<void>[] = [];
    if (isYearDataRemoteEnabled) {
      tasks.push(triggerSync());
    }
    if (isSentRemindersRemoteEnabled) {
      tasks.push(triggerSentRemindersSync());
    }
    if (isBranchLedgerRemoteEnabled) {
      tasks.push(triggerBranchLedgerSync());
    }
    if (!tasks.length) {
      throw new Error('No sync targets are available.');
    }
    await Promise.all(tasks);
  }, [
    isBranchLedgerRemoteEnabled,
    isCloudSyncEnabled,
    isSentRemindersRemoteEnabled,
    isYearDataRemoteEnabled,
    refreshSharedUser,
    triggerBranchLedgerSync,
    triggerSentRemindersSync,
    triggerSync,
  ]);

  const handleRefreshFromServer = useCallback(async () => {
    if (!isCloudSyncEnabled) {
      throw new Error('Cloud sync is disabled.');
    }

    await refreshSharedUser();
    const tasks: Promise<void>[] = [];
    if (isYearDataRemoteEnabled) {
      tasks.push(refreshYearDataFromRemote());
    }
    if (isSentRemindersRemoteEnabled) {
      tasks.push(refreshSentRemindersFromRemote());
    }
    if (isBranchLedgerRemoteEnabled) {
      tasks.push(refreshBranchLedgerFromRemote());
    }
    tasks.push(refreshPendingFromRemote());
    if (!tasks.length) {
      throw new Error('No sync targets are available.');
    }
    await Promise.all(tasks);
  }, [
    isBranchLedgerRemoteEnabled,
    isCloudSyncEnabled,
    isSentRemindersRemoteEnabled,
    isYearDataRemoteEnabled,
    refreshBranchLedgerFromRemote,
    refreshPendingFromRemote,
    refreshSentRemindersFromRemote,
    refreshSharedUser,
    refreshYearDataFromRemote,
  ]);

  const showStartupLoader = isBooting || isWaitingForInitialCloud;
  const startupLoaderMessage = isWaitingForInitialCloud ? 'Syncing cloud records…' : 'Opening workspace…';

  return (
    <>
      <AppLoader isVisible={isDesktopLayout && showStartupLoader} message={startupLoaderMessage} />
      {!isDesktopLayout && (
        <>
          <MobileLoader
            visible={showStartupLoader}
            message={isWaitingForInitialCloud ? 'Syncing records…' : 'Loading'}
          />
          <MobileKeyboard onFocusChange={setIsTextInputFocused} />
          {!showStartupLoader && (
            <Suspense fallback={null}>
              <MobileNotifications
                years={yearDataList}
                sent={sentReminders}
                leadDays={notificationLeadDays}
                onOpen={handleNotificationClick}
              />
            </Suspense>
          )}
        </>
      )}
      <motion.div
        className={`desktop-app relative flex h-full min-h-0 flex-col bg-ios-gray-50 text-[15px] font-sf dark:bg-[#08080b] ${
          showStartupLoader ? 'pointer-events-none' : ''
        }`}
        aria-hidden={showStartupLoader}
        data-keyboard={keyboardActive}
        data-mobile-page={
          !isDesktopLayout
            ? isSettingsOpen
              ? 'settings'
              : isNotificationsOpen
              ? 'notifications'
              : desktopView
            : undefined
        }
        data-mobile-categories={!isDesktopLayout && !isSettingsOpen && !isNotificationsOpen && (desktopView === 'record' || desktopView === 'instant')}
        initial="hidden"
        animate={hasBooted ? 'visible' : 'hidden'}
        variants={landingVariants}
        transition={landingTransition}
        style={{
          minHeight: '100dvh',
        }}
      >
        {isDesktopLayout ? <AppHeader
          activeBranch={activeBranch}
          showOpenWA={supportsOpenWA()}
          onNotificationClick={handleNotificationClick}
          onSettingsClick={handleSettingsClick}
          activeTab={activeTab}
          visibleNotificationsCount={visibleNotificationsCount}
          cloudSyncStatusLabel={overallSyncLabel}
          cloudSyncStatusClassName={overallSyncClassName}
          cloudSyncStatus={overallSyncStatus}
          isCloudSyncEnabled={isCloudSyncEnabled}
          isNotificationDetailOpen={isNotificationDetailOpen}
          desktopView={desktopView}
          pendingCount={pendingCount}
          onDesktopViewChange={(view) => {
            setDesktopView(view);
            if (view === 'record') {
              setAppMode('record');
              setActiveTab(lastRecordTab);
              setLastMainTab(lastRecordTab);
            } else if (view === 'instant') {
              setAppMode('instant');
              setActiveTab(lastInstantTab);
              setLastMainTab(lastInstantTab);
            }
          }}
        /> : <MobileHeader activeBranch={activeBranch} title={isSettingsOpen ? 'Settings' : isNotificationsOpen ? 'Notifications' : desktopView === 'pending' ? 'Pending policies' : desktopView === 'ledger' ? 'Branch ledger' : desktopView === 'dashboard' ? 'Dashboard' : desktopView === 'instant' ? 'Messages' : 'Client records'} active={isSettingsOpen ? 'settings' : isNotificationsOpen ? 'notifications' : desktopView === 'openwa' ? 'dashboard' : desktopView} status={overallSyncLabel} count={visibleNotificationsCount} pendingCount={pendingCount} onNotifications={handleNotificationClick} onBack={undefined} onNavigate={page => { if (page === 'settings') { void handleSettingsClick(); return; } if (page === 'notifications') { void handleNotificationClick(); return; } handleMobileDesktopNavigate(page); if (page === 'record' || page === 'instant') void handleModeChange(page); }} />}

        {/* Desktop Sidebar - only show on large screens when not in settings/notifications */}
        {showDesktopSidebar && (
          <Suspense fallback={<div className="absolute left-0 top-0 h-full w-72 bg-transparent" />}>
            <DesktopSidebar
              activeTab={baseTab}
              onTabChange={handleTabChange}
              appMode={appMode}
              onAddRecord={() => {
                setOpenNewRecordTrigger((prev) => prev + 1);
              }}
              onWidthChange={handleDesktopSidebarWidthChange}
              width={desktopSidebarWidth}
              onResizingChange={setSidebarResizing}
            />
          </Suspense>
        )}

        <div
          className={`desktop-main flex-1 overflow-hidden ${mainInsetClass}`}
          data-sidebar-resizing={sidebarResizing}
          aria-hidden={isSettingsOpen || isNotificationsOpen}
          ref={node => node?.toggleAttribute('inert', isSettingsOpen || isNotificationsOpen)}
          style={mainInsetStyle}
        >
          <div className="flex h-full flex-col">
            <main
              data-tour-id="tour-workspace"
              className={`desktop-workspace ${desktopView === 'dashboard' ? 'desktop-workspace-edge' : ''} flex-1 overflow-hidden bg-transparent dark:bg-transparent ${
                desktopView === 'openwa'
                  ? 'w-full max-w-none px-0 pt-0'
                  : 'lg:mx-auto lg:w-full lg:max-w-6xl lg:px-6 lg:pt-4'
              } ${
                shouldHighlightClientRecordShell
                  ? 'lg:rounded-[18px] lg:outline lg:outline-2 lg:outline-[var(--apple-blue)]'
                  : ''
              }`}
              style={{ touchAction: 'auto' }}
            >
              <div className="relative h-full overflow-hidden">
                <CategoryTransition value={desktopView}>
                  {desktopView === 'record' || desktopView === 'instant' ? (
                    <div className="absolute inset-0">
                        {appMode === 'instant' ? (
                          <div className="absolute inset-0">
                            <Suspense fallback={<WorkspaceLoader />}>
                              <InstantMessagePage
                                onSetSentReminders={setSentReminders}
                                ref={instantMessagePageRef as any}
                                initialTab={baseTab}
                                templates={effectiveSettings.messageTemplates}
                                signature={activeSignature}
                                settings={effectiveSettings}
                                isBottomNavHidden={bottomNavTemporarilyDisabled}
                                keyboardHeight={effectiveKeyboardHeight}
                                onTextInputFocusChange={handleTextInputFocusChange}
                                onActiveTabChange={handleInstantModeTabChange}
                              />
                            </Suspense>
                          </div>
                        ) : (
                          <div className="absolute inset-0">
                            <Suspense fallback={<WorkspaceLoader />}>
                              <ClientRecordPage
                                ref={(instance: ClientRecordPageHandle | null) => {
                                  clientRecordPageRef.current = instance;
                                  if (instance && pendingSearchFocus.current && instance.focusSearch())
                                    pendingSearchFocus.current = false;
                                }}
                                activeBranch={activeBranch}
                                initialTab={baseTab}
                                yearDataList={yearDataList}
                                onYearDataChange={setYearDataList}
                                trashItems={trashItems}
                                onCommitYearAndTrash={commitYearAndTrash}
                                onOpenTrash={handleOpenTrashModal}
                                selectedYear={settings.activeYear ?? ''}
                                templates={effectiveSettings.messageTemplates}
                                signature={activeSignature}
                                insuranceCompanies={settings.insuranceCompanies ?? []}
                                isKeyboardVisible={keyboardActive}
                                keyboardHeight={effectiveKeyboardHeight}
                                onTextInputFocusChange={handleTextInputFocusChange}
                                onActiveTabChange={handleRecordModeTabChange}
                                openNewRecordTrigger={openNewRecordTrigger}
                                onConsumeNewRecordTrigger={handleConsumeNewRecordTrigger}
                                settings={effectiveSettings}
                                onSetSentReminders={setSentReminders}
                              />
                            </Suspense>
                          </div>
                        )}
                    </div>
                  ) : desktopView === 'pending' ? (
                    <div key="pending-view" className="absolute inset-0 overflow-hidden">
                      <Suspense fallback={<WorkspaceLoader />}>
                        {isDesktopLayout ? (
                          <DesktopPendingView
                            activeBranch={activeBranch}
                            activeYear={settings.activeYear ?? ''}
                            availableYears={yearDataList.map((y) => y.year)}
                            pendingRecords={pendingRecords}
                            insuranceCompanies={settings.insuranceCompanies ?? []}
                            onRemovePendingRecord={removePendingRecord}
                            onApproveRecord={handleApprovePendingRecord}
                            onBatchApproveRecords={handleBatchApprovePendingRecords}
                            onAddPendingRecords={handleProcessScannedRecords}
                          />
                        ) : (
                          <MobilePendingView
                            activeBranch={activeBranch}
                            pendingRecords={pendingRecords}
                            onRemovePendingRecord={removePendingRecord}
                            onApproveRecord={handleApprovePendingRecord}
                            onBatchApproveRecords={handleBatchApprovePendingRecords}
                          />
                        )}
                      </Suspense>
                    </div>
                  ) : desktopView === 'ledger' ? (
                    <div key="ledger-view" className="absolute inset-0 overflow-hidden">
                      <Suspense fallback={<WorkspaceLoader />}>
                        {isDesktopLayout ? (
                          <DesktopBranchLedgerView
                            entries={branchLedgerEntries}
                            onEntriesChange={setBranchLedgerEntries}
                            activeBranch={activeBranch}
                          />
                        ) : (
                          <MobileBranchLedgerView
                            entries={branchLedgerEntries}
                            onEntriesChange={setBranchLedgerEntries}
                            activeBranch={activeBranch}
                          />
                        )}
                      </Suspense>
                    </div>
                  ) : desktopView === 'openwa' && isDesktopLayout && supportsOpenWA() ? (
                    <div key="openwa-view" className="absolute inset-0 overflow-hidden">
                      <Suspense fallback={<WorkspaceLoader />}>
                        <OpenWAPage settings={settings} onUpdateSettings={setSettings} />
                      </Suspense>
                    </div>
                  ) : (
                    <div
                      key="dashboard-view"
                      data-tour-id="tour-dashboard"
                      className="absolute inset-0 overflow-hidden"
                    >

                        <Suspense fallback={<WorkspaceLoader />}>
                          {isDesktopLayout && supportsOpenWA() ? <DesktopDashboard
                            yearDataList={yearDataList}
                            onYearDataChange={setYearDataList}
                            expiringNotifications={expiringNotifications}
                            sentReminders={sentReminders}
                            onSetSentReminders={setSentReminders}
                            settings={effectiveSettings}
                            onUpdateSettings={setSettings}
                            branchLedgerEntries={branchLedgerEntries}
                            onOpenBranchLedger={() => setDesktopView('ledger')}
                            onOpenWorkspace={() => setDesktopView('record')}
                            onOpenSettings={handleSettingsClick}
                            onOpenNotifications={handleNotificationClick}
                          /> : (
                            <MobileOverview
                              yearDataList={yearDataList}
                              onYearDataChange={setYearDataList}
                              expiringNotifications={expiringNotifications}
                              sentReminders={sentReminders}
                              onSetSentReminders={setSentReminders}
                              branchLedgerEntries={branchLedgerEntries}
                              leadDays={notificationLeadDays}
                              onOpenNotifications={handleNotificationClick}
                              onOpenBranchLedger={() => handleMobileDesktopNavigate('ledger')}
                              onOpenRecords={(category) => {
                                handleMobileDesktopNavigate('record');
                                void handleModeChange('record');
                                void handleTabChange(category);
                              }}
                              onOpenNewRecord={() => {
                                handleMobileDesktopNavigate('record');
                                void handleModeChange('record');
                                setOpenNewRecordTrigger(Date.now());
                              }}
                              onOpenInstant={() => {
                                handleMobileDesktopNavigate('instant');
                                void handleModeChange('instant');
                              }}
                            />
                          )}
                        </Suspense>

                    </div>
                  )}
                </CategoryTransition>
              </div>
            </main>
          </div>
        </div>

        {!isDesktopLayout && !isBooting && (
          <MobileCategoryBar
            value={baseTab}
            onChange={handleTabChange}
            hidden={
              keyboardActive ||
              isSettingsOpen ||
              isNotificationsOpen ||
              (desktopView !== 'record' && desktopView !== 'instant')
            }
          />
        )}

        <AnimatePresence mode="wait">
          {isNotificationsOpen && (
            <motion.div
              key="notifications-overlay"
              data-tour-id="tour-notifications"
              {...(isDesktopLayout ? pageMotion : mobilePageMotion(reducedMotion))}
              className="desktop-page-overlay fixed inset-0 z-[40] bg-white dark:bg-[#08080b]"
              style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 64px)' }}
            >
              <Suspense fallback={<WorkspaceLoader />}>
                <NotificationPage
                  yearDataList={yearDataList}
                  onUpdateYearData={setYearDataList}
                  templates={effectiveSettings.messageTemplates}
                  signature={activeSignature}
                  settings={effectiveSettings}
                  notificationsOverride={expiringNotifications}
                  onDetailVisibilityChange={setIsNotificationDetailOpen}
                  detailCloseSignal={notificationDetailCloseSignal}
                  sentReminders={sentReminders}
                  onSetSentReminders={setSentReminders}
                />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {isSettingsOpen && (
            <motion.div
              key="settings-overlay"
              data-tour-id="tour-settings"
              {...(isDesktopLayout ? pageMotion : mobilePageMotion(reducedMotion))}
              className="desktop-page-overlay fixed inset-0 z-40 bg-white dark:bg-[#08080b]"
              style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 64px)' }}
            >
              <Suspense fallback={<WorkspaceLoader />}>
                <Settings
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  activeBranch={activeBranch}
                  onBranchChange={setActiveBranch}
                  yearDataList={yearDataList}
                  onYearDataChange={setYearDataList}
                  trashItems={trashItems}
                  onTrashChange={setTrashItems}
                  onCommitYearAndTrash={commitYearAndTrash}
                  onOpenTrash={handleOpenTrashModal}
                  onShowTutorial={() => setShowTutorial(true)}
                  onStartLiveTour={handleStartLiveTour}
                  remoteAccount={{
                    isConfigured: isCloudSyncEnabled && isSharedAuthConfigured,
                    authStatus: sharedAuthStatus,
                    authEmail: sharedAuthUser?.email ?? '',
                    authDisplayName: sharedAuthUser?.displayName ?? '',
                    authErrorMessage: sharedAuthError?.message ?? null,
                    syncStatus: overallSyncStatus,
                    syncStatusLabel: overallSyncLabel,
                    lastSyncedAt: aggregatedLastSyncedAt,
                    storageBytes: cloudMetrics.approxBytes,
                    totalRecords: cloudMetrics.recordsCount,
                    storageMode: cloudStorageMode,
                  }}
                  onSignIn={() => signInSharedUser().then(() => undefined)}
                  onSignOut={() => signOutSharedUser().then(() => undefined)}
                  onManualSync={() => handleManualSync()}
                  onManualRefresh={() => handleRefreshFromServer()}
                  onBack={handleSettingsBack}
                  onSetSentReminders={setSentReminders}
                />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>

        {(hasOpenedLiveTour || isLiveTourOpen) && (
          <Suspense fallback={null}>
            <LiveTourOverlay
              isOpen={isLiveTourOpen}
              steps={liveTourSteps}
              onClose={handleCloseLiveTour}
              onStepChange={(stepId) => setLiveTourStepId(stepId)}
              refreshKey={liveTourRefreshKey}
            />
          </Suspense>
        )}

        {(hasOpenedTutorial || showTutorial) && (
          <Suspense fallback={null}>
            <TutorialModal isOpen={showTutorial} onClose={() => setShowTutorial(false)} onStartTour={handleStartLiveTour} />
          </Suspense>
        )}

        <ConfirmationModal
          isOpen={showExitConfirm}
          onClose={() => setShowExitConfirm(false)}
          onConfirm={handleExitConfirm}
          title="Exit App"
          message="Are you sure you want to exit the app?"
        />

        {(hasOpenedAutoUpdate || showAutoUpdateModal) && (
          <Suspense fallback={null}>
            <UpdateModal
              isOpen={showAutoUpdateModal}
              updateInfo={autoUpdateInfo}
              onClose={() => setShowAutoUpdateModal(false)}
            />
          </Suspense>
        )}

        {(hasOpenedTrashModal || isTrashModalOpen) && (
          <Suspense fallback={null}>
            <RecentlyDeletedModal
              isOpen={isTrashModalOpen}
              items={trashItems}
              onClose={() => setIsTrashModalOpen(false)}
              onRestore={handleRestoreTrashItem}
              onRestoreAll={handleRestoreAllTrash}
              onDeletePermanent={handleDeleteTrashPermanent}
              onEmptyTrash={handleEmptyTrash}
            />
          </Suspense>
        )}
      </motion.div>
    </>
  );
};

const NotificationPreview = import.meta.env.DEV ? lazy(() => import('./components/NotificationPreview')) : null;

export default function AppEntry() {
  const win7Runtime = getElectronSystemInfo().isWin7;
  if (win7Runtime && typeof document !== 'undefined') {
    document.documentElement.dataset.win7 = 'true';
  }
  if (NotificationPreview && new URLSearchParams(window.location.search).get('notificationPreview') === '1') {
    return (
      <MotionConfig reducedMotion={win7Runtime ? 'never' : 'user'}>
        <Suspense fallback={<WorkspaceLoader />}>
          <NotificationPreview />
        </Suspense>
      </MotionConfig>
    );
  }
  return (
    <MotionConfig reducedMotion={win7Runtime ? 'never' : 'user'}>
      <App />
    </MotionConfig>
  );
}

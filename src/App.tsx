import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense, lazy } from 'react';
import { useSwipeable } from 'react-swipeable';
import { motion, AnimatePresence, useTransform, useMotionValue, animate } from 'motion/react';
import type { Variants, Transition } from 'motion/react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { LayoutDashboard, NotebookPen, MessageCircle, Settings as SettingsGlyph, ChevronRight } from 'lucide-react';
import IOS18BottomNav from './components/iOS18BottomNav';
import FloatingActionButton from './components/FloatingActionButton';
import ConfirmationModal from './components/ConfirmationModal';
import Settings from './components/Settings';

import NotificationPage from './components/NotificationPage';
import { closeTopIosDialog } from './components/IosDialog';
import AppLoader from './components/AppLoader';
import AppHeader from './components/AppHeader';
import TutorialModal from './components/TutorialModal';
import LiveTourOverlay, { type LiveTourStep } from './components/LiveTourOverlay';
import type { ClientRecordPageHandle } from './components/ClientRecordPage';
import type { InstantMessagePageHandle } from './components/InstantMessagePage';

// Lazy-load heavy workspace/dashboard components to reduce production bundle parse cost
const ClientRecordPage = lazy(() => import('./components/ClientRecordPage'));
const InstantMessagePage = lazy(() => import('./components/InstantMessagePage'));

const DesktopDashboard = lazy(() => import('./components/DesktopDashboard'));
const MobileDashboard = lazy(() => import('./components/MobileDashboard'));
const DesktopSidebar = lazy(() => import('./components/DesktopSidebar'));
const OpenWAPage = lazy(() => import('./components/OpenWAPage'));
import { useLocalStorage } from './hooks/useLocalStorage';
import { useYearDataSync, type SyncStatus } from './hooks/useYearDataSync';

import { useSentRemindersSync } from './hooks/useSentRemindersSync';
import { useAutoReminders } from './hooks/useAutoReminders';
import { useTheme } from './hooks/useTheme';
import { useSharedAuth } from './hooks/useSharedAuth';
import {
  RecordType,
  AppMode,
  Settings as SettingsType,
  DEFAULT_TEMPLATES,
  DesktopView,
} from './types';
import { collectExpiringNotifications } from './utils/notifications';
import { DEFAULT_OPENWA_SERVER_URL, getElectronOpenWAConfig } from './utils/openwaConfig';

// Web-compatible haptics stub
const Haptics = {
  impact: async () => Promise.resolve()
};

const DEFAULT_INSURANCE_COMPANIES = [
  'Bajaj Allianz',
  'HDFC ERGO',
  'ICICI Lombard',
  'Reliance General',
];

const MIN_BOOT_DURATION_MS = 1000;

const iosEase = [0.16, 1, 0.3, 1] as const;

const landingVariants: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.6,
      ease: iosEase,
    },
  },
};

const landingTransition: Transition = {
  duration: 0.6,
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
  return rest.reduce<SyncStatus>((worst, current) => (
    SYNC_STATUS_PRIORITY[current] > SYNC_STATUS_PRIORITY[worst] ? current : worst
  ), first);
};

type SwipeDirection = 'left' | 'right' | null;

const modeTransitionVariants: Variants = {
  enter: (direction: SwipeDirection = 'left') => ({
    opacity: 0,
    x: direction === 'right' ? -30 : 30,
    scale: 0.95,
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
  },
  exit: (direction: SwipeDirection = 'left') => ({
    opacity: 0,
    x: direction === 'left' ? -30 : 30,
    scale: 0.95,
  }),
};

const pageOverlayInitial = { opacity: 0, scale: 0.99 };
const pageOverlayAnimate = { opacity: 1, scale: 1 };
const pageOverlayTransition: Transition = { duration: 0.22, ease: [0.16, 1, 0.3, 1] };



const MOBILE_MENU_CONTENT_OFFSET = 'calc(env(safe-area-inset-top, 0px) + 8px)';
const MOBILE_MENU_BODY_OFFSET = 'calc(env(safe-area-inset-top, 0px) + 62px)';

const desktopLiveTourSteps: LiveTourStep[] = [
  {
    id: 'tour-header',
    title: 'મુખ્ય હેડર નિયંત્રણો',
    description:
      'અહીંથી સૂચનાઓ, ક્લાઉડ સિંક સૂચક અને ઝડપી કાર્યો સંભાળી શકો છો. ટોચથી જ આખા એપનો સ્ટેટસ નજરે પડે છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-dashboard',
    title: 'ડેશબોર્ડ રૂપરેખા',
    description:
      'આ વિભાગમાં સમગ્ર વ્યવસાયની ઝાંખી, બાકીનું મુદત અને તાજેતરની ક્રિયાઓ એક સ્થળે દેખાય છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-workspace',
    title: 'વર્કસ્પેસ વિસ્તાર',
    description:
      'ગ્રાહકની વિગત, ઇન્સ્ટન્ટ મેસેજ અને ફોર્મ્સ અહીં ભરી શકો છો. દરેક એન્ટ્રી ટીમ સાથે તરત શેર થાય છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-desktop-sidebar',
    title: 'વર્કસ્પેસ સાઇડબાર',
    description:
      'ડાબી બાજુનો આ પેનલ અલગ-alag કેટેગરીઝ અને નવો રેકોર્ડ ઉમેરવા માટે શૉર્ટકટ આપે છે.',
    placement: 'right',
  },
  {
    id: 'tour-sidebar-add',
    title: 'નવો રેકોર્ડ ઉમેરો',
    description:
      'શોર્ટકટ બટનથી નવી ક્લાયન્ટ એન્રી સાદી રીતે બનાવો, પછી ફોર્મને તરત પૂરો કરો.',
    placement: 'top',
  },

  {
    id: 'tour-notifications-header',
    title: 'સૂચનાઓ કમાન્ડ સેન્ટર',
    description:
      'સ્ટીકિ હેડરમાંથી ક્લિયર-ઓલ, સ્ક્રોલ સ્થિતિ અને દસ્તાવેજ પ્રકાર પ્રમાણે ઝાંખી જળવાઈ રહે છે.',
    placement: 'left',
  },
  {
    id: 'tour-notifications-summary',
    title: 'ઝડપી આંકડા',
    description:
      'લાલ, નારંગી અને નીલાં કાર્ડ્સ expires/દ્વારે/ફી માટે કેટલા કેસ છે તે દર્શાવે છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-notifications-list',
    title: 'રિમાઇન્ડર સૂચિ',
    description:
      'અહીંથી એક ક્લિકમાં વોટ્સએપ/એસએમએસ મોકલો, નોંધો વાંચો અથવા bucket મુજબ ક્લિયર કરો.',
    placement: 'right',
  },
  {
    id: 'tour-notifications-sent',
    title: 'મોકલેલા રિમાઇન્ડર્સ',
    description:
      'જેને જે દિવસે સંદેશ મોકલ્યો તેનું પુરાવું અહીં સુરક્ષિત રહે છે, જેથી ટીમ અપડેટ રહે.',
    placement: 'left',
  },
  {
    id: 'tour-settings',
    title: 'સેટિંગ્સ પેજ',
    description:
      'થીમ, ટેમ્પ્લેટ્સ, બેકઅપ અને લાઇવ ટૂર જેવી સુવિધાઓ અહીંથી સંચાલિત થાય છે.',
    placement: 'left',
  },
  {
    id: 'tour-fab',
    title: 'ઝડપથી નવો રેકોર્ડ ઉમેરો',
    description:
      'નિલો ફ્લોટિંગ બટન ક્યાંયથી પણ નવો રેકોર્ડ શરૂ કરે છે અને સીધા ક્લાયન્ટ રેકોર્ડ મોડમાં લઈ જાય છે.',
    placement: 'left',
  },
];

const mobileLiveTourSteps: LiveTourStep[] = [
  {
    id: 'tour-header',
    title: 'ટોચનો બાર',
    description:
      'મોબાઇલ હેડરમાંથી સૂચનાઓ, ક્લાઉડ સ્ટેટસ અને સેટિંગ્સ વિકલ્પો તરત ઍક્સેસ કરો.',
    placement: 'bottom',
  },
  {
    id: 'tour-dashboard',
    title: 'મોબાઇલ ડેશબોર્ડ',
    description:
      'મુખ્ય મેટ્રિક્સ, બ્રાન્ચ સ્ટેટસ અને પેન્ડિંગ આઇટમ્સ અહીં જ દેખાય છે, જેથી એક નજરે સમજાય.',
    placement: 'bottom',
  },
  {
    id: 'tour-mobile-tabs',
    title: 'મોડ સ્વિચ',
    description:
      'ઇન્સ્ટન્ટ મેસેજ અને ક્લાયન્ટ રેકોર્ડ વચ્ચે ટપાલ કરવા માટે ઉપરનો સેગમેન્ટ કંટ્રોલ ઉપયોગ કરો.',
    placement: 'bottom',
  },
  {
    id: 'tour-workspace',
    title: 'વર્કસ્પેસ વિસ્તાર',
    description:
      'ફોર્મ્સ, ચેટ અને બધી વિગત અહીં દેખાય છે. સ્ક્રોલ કરતી વેળાએ એપ આપમેળે safe area પ્રત્યે એડજસ્ટ થાય છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-bottom-nav',
    title: 'તળિયાનો નેવિગેશન',
    description:
      'વીમો, PUC, ફિટનેસ અને અન્ય કેટેગરીઝ માત્ર એક ટૅપથી બદલો. એક્ટિવ ટેબ હાઇલાઇટ થઈ જાય છે.',
    placement: 'top',
  },
  {
    id: 'tour-settings',
    title: 'સેટિંગ્સ પેજ',
    description:
      'થીમ, બેકઅપ અને લાઇવ ટૂર જેવા વિકલ્પો એક જ સ્થાને છે જેથી વ્યવસ્થા સરળ રહે.',
    placement: 'left',
  },
  {
    id: 'tour-fab',
    title: 'ઝડપી ક્રિયા બટન',
    description:
      'સ્ક્રીનની જમણી બાજુયે તરંગતો બટન તરત નવો રેકોર્ડ બનાવે છે, એટલે મેનુ ખોલવાની જરૂર નથી.',
    placement: 'left',
  },
];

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

const App: React.FC = () => {
  const [appMode, setAppMode] = useState<AppMode>('record');
  const [activeTab, setActiveTab] = useState<RecordType | 'settings' | 'notifications'>('insurance');
  const [showTutorial, setShowTutorial] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [isLiveTourOpen, setIsLiveTourOpen] = useState(false);
  const [liveTourStepId, setLiveTourStepId] = useState<string | null>(null);
  const [liveTourRefreshKey, setLiveTourRefreshKey] = useState(0);
  const [isBooting, setIsBooting] = useState(() => {
    if (typeof document === 'undefined') {
      return false;
    }
    return true;
  });
  const [hasBooted, setHasBooted] = useState(false);
  const [lastMainTab, setLastMainTab] = useState<RecordType>('insurance');
  // remember last active tab per app mode so switching modes restores where the user left off
  const [lastInstantTab, setLastInstantTab] = useState<RecordType>('insurance');
  const [lastRecordTab, setLastRecordTab] = useState<RecordType>('insurance');
  const [isNotificationDetailOpen, setIsNotificationDetailOpen] = useState(false);
  const [notificationDetailCloseSignal, setNotificationDetailCloseSignal] = useState(0);
  const [openNewRecordTrigger, setOpenNewRecordTrigger] = useState(0);

  const [keyboardState, setKeyboardState] = useState({ isVisible: false, height: 0 });
  const initialViewportHeight = useMemo(
    () => (typeof window !== 'undefined' ? Math.round(window.innerHeight) : 0),
    [],
  );
  const [viewportHeight, setViewportHeight] = useState(initialViewportHeight);
  const [viewportBaseline, setViewportBaseline] = useState(initialViewportHeight);
  const viewportBaselineRef = useRef(initialViewportHeight);
  useEffect(() => {
    viewportBaselineRef.current = viewportBaseline;
  }, [viewportBaseline]);
  const keyboardBlurTimeoutRef = useRef<number | undefined>();
  const activeTextInputsRef = useRef(0);
  const [isTextInputFocused, setIsTextInputFocused] = useState(false);
  const [desktopView, setDesktopView] = useState<DesktopView>('record');
  const [desktopSidebarWidth, setDesktopSidebarWidth] = useState(288);
  const [isDesktopLayout, setIsDesktopLayout] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : false));
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const liveTourSteps = useMemo(() => (isDesktopLayout ? desktopLiveTourSteps : mobileLiveTourSteps), [isDesktopLayout]);
  const closeOverlaysForLiveTour = useCallback(() => {
    setIsMobileMenuOpen(false);
    setIsNotificationDetailOpen(false);
    setActiveTab(prev => {
      if (prev === 'settings' || prev === 'notifications') {
        return lastMainTab;
      }
      return prev;
    });
  }, [lastMainTab]);

  const openOverlayTab = useCallback((target: 'settings' | 'notifications') => {
    setIsMobileMenuOpen(false);
    setIsNotificationDetailOpen(false);
    setActiveTab(prev => {
      if (prev === target) {
        return prev;
      }
      if (prev !== 'settings' && prev !== 'notifications') {
        setLastMainTab(prev as RecordType);
      }
      return target;
    });
  }, [setLastMainTab]);

  const handleCloseLiveTour = useCallback(() => {
    setIsLiveTourOpen(false);
    setLiveTourStepId(null);
    closeOverlaysForLiveTour();
  }, [closeOverlaysForLiveTour]);
  const mobileMenuProgress = useMotionValue(0);
  const mobileMenuBlurFilter = useTransform(mobileMenuProgress, value => `blur(${(value ?? 0) * 4}px)`);
  const mobileMenuBackdropColor = useTransform(mobileMenuProgress, value => `rgba(0,0,0,${0.45 * (value ?? 0)})`);
  const mobileMenuTransform = useTransform(mobileMenuProgress, value => `translateX(${(1 - (value ?? 0)) * 100}%)`);
  const handleTextInputFocusChange = useCallback((isFocused: boolean) => {
    activeTextInputsRef.current = Math.max(0, activeTextInputsRef.current + (isFocused ? 1 : -1));
    setIsTextInputFocused(activeTextInputsRef.current > 0);
  }, []);
  const isKeyboardVisible = keyboardState.isVisible;
  const keyboardHeight = keyboardState.height;
  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const handleDesktopResize = () => {
      setIsDesktopLayout(window.innerWidth >= 1024);
    };
    window.addEventListener('resize', handleDesktopResize);
    return () => window.removeEventListener('resize', handleDesktopResize);
  }, []);

  useEffect(() => {
    setDesktopView('record');
  }, []);

  useEffect(() => {
    if (isDesktopLayout && isMobileMenuOpen) {
      setIsMobileMenuOpen(false);
    }
  }, [isDesktopLayout, isMobileMenuOpen]);

  useEffect(() => {
    const controls = animate(mobileMenuProgress, isMobileMenuOpen ? 1 : 0, {
      type: 'spring',
      stiffness: 420,
      damping: 38,
      mass: 0.9,
    });

    return () => {
      controls.stop();
    };
  }, [isMobileMenuOpen, mobileMenuProgress]);

  const [settings, setSettings] = useLocalStorage<SettingsType>('settings', {
    theme: 'system',
    showTutorial: true,
    language: 'gu',
    messageTemplates: DEFAULT_TEMPLATES,
    activeYear: '',
    insuranceCompanies: [...DEFAULT_INSURANCE_COMPANIES],
    autoReminderEnabled: true,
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

    setSettings(prev => {
      if (
        prev.whatsappAutomateApiKey === desktopConfig.apiKey &&
        prev.whatsappAutomateUrl === (desktopConfig.serverUrl || DEFAULT_OPENWA_SERVER_URL) &&
        prev.whatsappAutomateSessionId === (desktopConfig.sessionId || 'default')
      ) {
        return prev;
      }

      return {
        ...prev,
        whatsappAutomateUrl: desktopConfig.serverUrl || DEFAULT_OPENWA_SERVER_URL,
        whatsappAutomateApiKey: desktopConfig.apiKey,
        whatsappAutomateSessionId: desktopConfig.sessionId || 'default',
      };
    });
  }, [setSettings]);


  const clientRecordPageRef = useRef<ClientRecordPageHandle | null>(null);
  const instantMessagePageRef = useRef<InstantMessagePageHandle | null>(null);

  
  useEffect(() => {
    if (!isBooting) {
      return;
    }

    if (typeof window === 'undefined') {
      setIsBooting(false);
      return;
    }

  let cancelled = false;
  let timeoutId: number | undefined;
  const minDuration = MIN_BOOT_DURATION_MS;
    const start = performance.now();

    const completeBoot = () => {
      const elapsed = performance.now() - start;
      const remaining = Math.max(0, minDuration - elapsed);
      timeoutId = window.setTimeout(() => {
        if (!cancelled) {
          setIsBooting(false);
        }
        timeoutId = undefined;
      }, remaining);
    };

    if (document.readyState === 'complete') {
      completeBoot();
    } else {
      const handleLoad = () => {
        window.removeEventListener('load', handleLoad);
        completeBoot();
      };
      window.addEventListener('load', handleLoad);

      return () => {
        cancelled = true;
        if (timeoutId !== undefined) {
          window.clearTimeout(timeoutId);
        }
        window.removeEventListener('load', handleLoad);
      };
    }

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [isBooting]);

  useEffect(() => {
    if (isBooting || hasBooted) {
      return;
    }

    let timer: number | undefined;

    if (typeof window !== 'undefined') {
      timer = window.setTimeout(() => setHasBooted(true), 90);
    } else {
      setHasBooted(true);
    }

    return () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [isBooting, hasBooted]);

  const {
    yearDataList,
    setYearDataList,
    status: yearDataSyncStatus,
    error: yearDataSyncError,
    isRemoteEnabled: isYearDataRemoteEnabled,
    lastSyncedAt: yearDataLastSyncedAt,
    triggerSync,
    refreshFromRemote: refreshYearDataFromRemote,
  } = useYearDataSync();

  const expiringNotifications = useMemo(
    () => collectExpiringNotifications(yearDataList),
    [yearDataList]
  );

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
  } = useSentRemindersSync();

  // Trigger background automated reminders scanner and sender
  useAutoReminders(
    settings.autoReminderEnabled ?? false,
    expiringNotifications,
    sentReminders,
    setSentReminders,
    settings
  );

  const isCloudSyncEnabled = isYearDataRemoteEnabled || isSentRemindersRemoteEnabled;

  const activeSyncStatuses = useMemo(() => {
    const statuses: SyncStatus[] = [];
    if (isYearDataRemoteEnabled) {
      statuses.push(yearDataSyncStatus);
    }
    if (isSentRemindersRemoteEnabled) {
      statuses.push(sentRemindersSyncStatus);
    }
    return statuses;
  }, [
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
    if (!candidates.length) {
      return null;
    }
    return candidates.reduce((latest, current) => (
      current.getTime() > latest.getTime() ? current : latest
    ));
  }, [
    isSentRemindersRemoteEnabled,
    isYearDataRemoteEnabled,
    sentRemindersLastSyncedAt,
    yearDataLastSyncedAt,
  ]);

  // Attempt automatic shared-account sign-in once when remote sync is available.
  const autoSignInTriedRef = useRef(false);
  useEffect(() => {
    if (autoSignInTriedRef.current) return;
    if (!isCloudSyncEnabled || !isSharedAuthConfigured) return;

    autoSignInTriedRef.current = true;

    (async () => {
      try {
        // If not already signed in, try to sign in using the configured shared credentials
        if (sharedAuthStatus !== 'signed-in') {
          await signInSharedUser();
        }
        // Trigger an initial sync after sign-in (or if already signed-in)
        const syncTasks: Promise<void>[] = [];
        if (isYearDataRemoteEnabled) {
          syncTasks.push(triggerSync());
        }
        if (syncTasks.length) {
          await Promise.all(syncTasks);
        }
      } catch (err) {
        // Non-fatal: preserve app UX but log for diagnostics
        console.warn('Automatic shared-account sign-in or initial sync failed', err);
      }
    })();
  }, [
    isCloudSyncEnabled,
    isSharedAuthConfigured,
    isYearDataRemoteEnabled,
    sharedAuthStatus,
    signInSharedUser,
    triggerSync,
  ]);
  useEffect(() => {
    if (yearDataSyncError) {
      console.error('Year data sync error', yearDataSyncError);
    }
  }, [yearDataSyncError]);



  // Compute visible notifications count using same rules as NotificationPage
  const visibleNotificationsCount = useMemo(() => {
    const getStatusFromDays = (daysUntilExpiry: number) => {
      if (daysUntilExpiry < 0) return 'expired';
      if (daysUntilExpiry === 0) return 'today';
      if (daysUntilExpiry === 1) return 'tomorrow';
      if (daysUntilExpiry === 2) return 'in2days';
      if (daysUntilExpiry <= 7) return 'inweek';
      return null;
    };

    const resolvePendingStatus = (notification: any) => {
      if (notification.daysUntilExpiry >= 0) return null;
      const overdueDays = Math.abs(notification.daysUntilExpiry);
      if (overdueDays > 30) return 'expired';
      if (overdueDays === 30) return 'today';
      if (overdueDays === 29) return 'tomorrow';
      if (overdueDays === 28) return 'in2days';
      if (overdueDays >= 24) return 'inweek';
      return null;
    };

    let count = 0;
    for (const notification of expiringNotifications) {
      const status = notification.type === 'pending'
        ? resolvePendingStatus(notification)
        : getStatusFromDays(notification.daysUntilExpiry);
      if (status) count++;
    }
    return count;
  }, [expiringNotifications]);

  useEffect(() => {
    if (yearDataList.length === 0) {
      if (settings.activeYear) {
        setSettings({ ...settings, activeYear: '' });
      }
      return;
    }

    const hasActiveYear = settings.activeYear
      ? yearDataList.some(year => year.year === settings.activeYear)
      : false;

    if (!hasActiveYear) {
      const fallbackYear = yearDataList[0]?.year ?? '';
      if (fallbackYear && fallbackYear !== settings.activeYear) {
        setSettings({ ...settings, activeYear: fallbackYear });
      }
    }
  }, [yearDataList, settings.activeYear]);

  // Theme hook
  const { setTheme } = useTheme();

  // Sync theme with settings
  useEffect(() => {
    setTheme(settings.theme);
  }, [settings.theme]);

  const reinforceHistoryEntry = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }
    window.history.pushState(null, '', window.location.href);
  }, []);

  const handleBackButton = useCallback((event?: Event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();

    if (closeTopIosDialog()) {
      reinforceHistoryEntry();
      return;
    }

    if (
      appMode === 'record' &&
      clientRecordPageRef.current &&
      clientRecordPageRef.current.handleBackPress()
    ) {
      reinforceHistoryEntry();
      return;
    }

    if (activeTab === 'notifications' && isNotificationDetailOpen) {
      setNotificationDetailCloseSignal(signal => signal + 1);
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
  }, [activeTab, appMode, handleCloseLiveTour, isLiveTourOpen, isNotificationDetailOpen, lastMainTab, reinforceHistoryEntry, showExitConfirm, showTutorial]);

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
        .then(listener => {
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
      setKeyboardState(prev => {
        if (visible) {
          const nextHeight = height > 0 ? height : prev.height;
          if (prev.isVisible && prev.height === nextHeight) {
            return prev;
          }
          if (typeof window !== 'undefined') {
            const estimatedViewport = Math.max(0, Math.round(window.innerHeight - nextHeight));
            if (estimatedViewport > 0) {
              setViewportHeight(prevHeight =>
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
              setViewportHeight(prevHeight =>
                Math.abs(prevHeight - estimatedViewport) > 1 ? estimatedViewport : prevHeight,
              );
              setViewportBaseline(prevBaseline =>
                Math.abs(prevBaseline - estimatedViewport) > 1 ? estimatedViewport : prevBaseline,
              );
            }
          }
          return prev.height === 0 ? prev : { isVisible: false, height: 0 };
        }
        if (typeof window !== 'undefined') {
          const estimatedViewport = Math.round(window.innerHeight);
          if (estimatedViewport > 0) {
            setViewportHeight(prevHeight =>
              Math.abs(prevHeight - estimatedViewport) > 1 ? estimatedViewport : prevHeight,
            );
            setViewportBaseline(prevBaseline =>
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
          setViewportHeight(prevHeight =>
            Math.abs(prevHeight - nextViewportHeight) > 1 ? nextViewportHeight : prevHeight,
          );
          if (!visible) {
            setViewportBaseline(prevBaseline =>
              Math.abs(prevBaseline - nextViewportHeight) > 1 ? nextViewportHeight : prevBaseline,
            );
          }
        }

        if (rafId !== null) {
          cancelAnimationFrame(rafId);
        }
        rafId = window.requestAnimationFrame(() => setVisibility(visible, visible ? effectiveHeight : 0));
    };

    if (typeof window !== 'undefined' && 'visualViewport' in window) {
      visualViewport = window.visualViewport;
      if (visualViewport) {
        visualViewport.addEventListener('resize', handleViewportChange);
        visualViewport.addEventListener('scroll', handleViewportChange);
        handleViewportChange();
      }
    }

    return () => {
      disposed = true;
      if (visualViewport) {
        visualViewport.removeEventListener('resize', handleViewportChange);
        visualViewport.removeEventListener('scroll', handleViewportChange);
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
        setViewportBaseline(prevBaseline =>
          Math.abs(prevBaseline - next) > 1 ? next : prevBaseline,
        );
        setViewportHeight(prevHeight =>
          Math.abs(prevHeight - next) > 1 ? next : prevHeight,
        );
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (activeTab === 'settings' || activeTab === 'notifications') {
      setIsMobileMenuOpen(false);
    }
  }, [activeTab]);

  const handleTabChange = async (tab: RecordType) => {
    if (tab !== activeTab) {
      await Haptics.impact();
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

  const handleMobileMenuToggle = useCallback(() => {
    void Haptics.impact();
    setIsMobileMenuOpen(prev => !prev);
  }, []);

  const handleMobileDesktopNavigate = useCallback((view: DesktopView) => {
    void Haptics.impact();
    setDesktopView(view);
    setIsMobileMenuOpen(false);
    setActiveTab(current => {
      if (current === 'settings' || current === 'notifications') {
        return lastMainTab;
      }
      return current;
    });
  }, [lastMainTab]);

  const handleSettingsBack = useCallback(() => {
    void Haptics.impact();
    setActiveTab(lastMainTab);
  }, [lastMainTab]);

  const handleExitConfirm = useCallback(() => {
    // Close the confirmation dialog immediately for web/iOS UX
    setShowExitConfirm(false);
    try { closeTopIosDialog?.(); } catch (err) { /* ignore */ }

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
      const platform = (typeof Capacitor !== 'undefined' && typeof Capacitor.getPlatform === 'function')
        ? Capacitor.getPlatform()
        : (typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent) ? 'android' : 'web');
      if (platform === 'android') {
        try { CapacitorApp.exitApp(); } catch (e) { /* ignore */ }
      }
    } catch (e) {
      // nothing more to do
    }
  }, [setShowExitConfirm]);

  const handleSettingsClick = async () => {
    await Haptics.impact();
    setIsMobileMenuOpen(false);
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
    await Haptics.impact();
    setIsMobileMenuOpen(false);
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
    await Haptics.impact();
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

  const handleStartLiveTour = useCallback(() => {
    setShowTutorial(false);
    closeOverlaysForLiveTour();
    if (desktopView !== 'record' && desktopView !== 'instant') {
      setDesktopView('record');
    }
    if (appMode !== 'record') {
      void handleModeChange('record');
    }
    const initialStepId = liveTourSteps[0]?.id ?? null;
    setLiveTourStepId(initialStepId);
    const open = () => setIsLiveTourOpen(true);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(open);
    } else {
      open();
    }
  }, [appMode, closeOverlaysForLiveTour, desktopView, handleModeChange, liveTourSteps]);

  // Show live tour on first launch instead of legacy tutorial modal
  useEffect(() => {
    if (!settings.showTutorial) {
      return;
    }
    setSettings(prev => ({ ...prev, showTutorial: false }));
    handleStartLiveTour();
  }, [settings.showTutorial, setSettings, handleStartLiveTour]);

  const handleUpdateSettings = (newSettings: SettingsType) => {
    setSettings(newSettings);
  };

  const handleRecordModeTabChange = useCallback(
    (tab: RecordType) => {
      setActiveTab(current => (current === tab ? current : tab));
      setLastRecordTab(tab);
      setLastMainTab(tab);
    },
    [setActiveTab, setLastRecordTab, setLastMainTab]
  );

  const handleInstantModeTabChange = useCallback(
    (tab: RecordType) => {
      setActiveTab(current => (current === tab ? current : tab));
      setLastInstantTab(tab);
      setLastMainTab(tab);
    },
    [setActiveTab, setLastInstantTab, setLastMainTab]
  );

  useEffect(() => {
    if (!isLiveTourOpen || !liveTourStepId) {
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
  }, [appMode, closeOverlaysForLiveTour, desktopView, handleModeChange, isLiveTourOpen, liveTourStepId, openOverlayTab]);

  useEffect(() => {
    if (!isLiveTourOpen || typeof window === 'undefined') {
      return undefined;
    }
    const handle = window.requestAnimationFrame(() => {
      setLiveTourRefreshKey(prev => prev + 1);
    });
    return () => window.cancelAnimationFrame(handle);
  }, [activeTab, appMode, desktopView, isLiveTourOpen, liveTourStepId]);

  const isSettingsOpen = activeTab === 'settings';
  const isNotificationsOpen = activeTab === 'notifications';

  const showDesktopEnhancements = isDesktopLayout;
  const showDesktopSidebar = showDesktopEnhancements && (desktopView === 'record' || desktopView === 'instant');
  const isWorkspaceTourStepActive = isLiveTourOpen && liveTourStepId !== null && WORKSPACE_TOUR_TARGET_IDS.has(liveTourStepId);
  const shouldHighlightClientRecordShell = showDesktopSidebar && appMode === 'record' && isWorkspaceTourStepActive;

  const desktopSidebarOffset = showDesktopSidebar ? desktopSidebarWidth : 0;
  const mainInsetClass = desktopView === 'openwa' ? 'px-0' : (showDesktopSidebar ? 'lg:pr-8' : 'lg:px-8');
  const mainInsetStyle = useMemo(() => ({
    paddingTop: desktopView === 'openwa' ? '64px' : 'calc(env(safe-area-inset-top, 0px) + 64px)',
    ...(showDesktopSidebar ? { paddingLeft: 'var(--desktop-sidebar-offset, 0px)' } : {}),
  }), [showDesktopSidebar, desktopView]);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return undefined;
    }
    const root = document.documentElement;
    const nextValue = showDesktopSidebar ? `${desktopSidebarOffset}px` : '0px';
    root.style.setProperty('--desktop-sidebar-offset', nextValue);
    return () => {
      if (!showDesktopSidebar) {
        root.style.setProperty('--desktop-sidebar-offset', '0px');
      }
    };
  }, [desktopSidebarOffset, showDesktopSidebar]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const handleKeyboardShortcuts = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) {
        return;
      }

      const key = event.key.toLowerCase();
      const target = event.target as (HTMLElement | null);
      const isTextFieldTarget = Boolean(
        target &&
          (target.getAttribute('contenteditable') === 'true' ||
            ['input', 'textarea', 'select'].includes(target.tagName?.toLowerCase() ?? ''))
      );

      const overlaysActive = showTutorial || showExitConfirm || isLiveTourOpen;
      const blockRecordShortcuts = overlaysActive || isSettingsOpen || isNotificationsOpen;

      if (key === 'n' && !event.altKey) {
        event.preventDefault();
        if (overlaysActive) {
          return;
        }
        if (appMode !== 'record') {
          void handleModeChange('record');
          setOpenNewRecordTrigger(prev => prev + 1);
          return;
        }
        if (isSettingsOpen || isNotificationsOpen) {
          setActiveTab(lastRecordTab);
          setOpenNewRecordTrigger(prev => prev + 1);
          return;
        }
        if (clientRecordPageRef.current) {
          clientRecordPageRef.current.openNewRecord();
          return;
        }
        setOpenNewRecordTrigger(prev => prev + 1);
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

      if (key === 'f' && !event.shiftKey && !event.altKey) {
        if (appMode !== 'record' || overlaysActive) {
          return;
        }
        event.preventDefault();
        if (isSettingsOpen || isNotificationsOpen) {
          setActiveTab(lastRecordTab);
        }
        const focused = clientRecordPageRef.current?.focusSearch();
        if (!focused && !isTextFieldTarget) {
          target?.blur?.();
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyboardShortcuts);
    return () => window.removeEventListener('keydown', handleKeyboardShortcuts);
  }, [appMode, handleModeChange, isNotificationsOpen, isSettingsOpen, lastRecordTab, showExitConfirm, showTutorial]);
  const baseTab = (isSettingsOpen || isNotificationsOpen ? lastMainTab : activeTab) as RecordType;
  const computedViewportHeight = viewportHeight > 0 ? viewportHeight : undefined;
  const viewportKeyboardGap = computedViewportHeight && viewportBaseline > 0
    ? Math.max(0, viewportBaseline - computedViewportHeight)
    : 0;
  const KEYBOARD_GAP_THRESHOLD = 28;
  const fallbackKeyboardActive = viewportKeyboardGap > KEYBOARD_GAP_THRESHOLD && (isKeyboardVisible || isTextInputFocused);
  const keyboardActive = isKeyboardVisible || isTextInputFocused || fallbackKeyboardActive;
  const fallbackKeyboardHeight = fallbackKeyboardActive ? Math.max(viewportKeyboardGap, 1) : 0;
  const effectiveKeyboardHeight = keyboardActive
    ? keyboardHeight > 0
      ? keyboardHeight
      : fallbackKeyboardHeight > 0
        ? fallbackKeyboardHeight
        : 1
    : 0;
  // Keep navbar visible for overlays; only hide when keyboard is on-screen
  const bottomNavShouldHide = keyboardActive;
  const bottomNavTemporarilyDisabled = isSettingsOpen || isNotificationsOpen || keyboardActive || isLiveTourOpen;

  // Always render navbar (except during boot)
  const navShouldRender = !isBooting;
  const dynamicRootHeight = keyboardActive && computedViewportHeight
    ? `${computedViewportHeight}px`
    : undefined;

  const [swipeDirection, setSwipeDirection] = useState<'left' | 'right' | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const ignoreSwipeStartRef = useRef(false);

  const mobileMenuSwipeHandlers = useSwipeable({
    onSwipedLeft: () => setIsMobileMenuOpen(false),
    onSwipedRight: () => setIsMobileMenuOpen(false),
    preventScrollOnSwipe: true,
    trackMouse: false,
    delta: 35,
  });

  // Workspace swipe handlers: allow horizontal swipes on the workspace to switch
  // between `instant` and `record` modes on mobile devices.
  const workspaceSwipeHandlers = useSwipeable({
    onSwipeStart: (data: any, event?: Event) => {
      void data?.dir;
      try {
        const targetEl = (event?.target as Element | null) ?? null;
        if (targetEl && typeof targetEl.closest === 'function') {
          const skip = targetEl.closest('[data-ignore-top-swipe="true"]');
          if (skip) {
            ignoreSwipeStartRef.current = true;
            return;
          }
        }
      } catch (e) {
        // ignore
      }
      ignoreSwipeStartRef.current = false;
    },
    onSwiping: (data: any, event?: Event) => {
      void data?.dir; void event?.type;
      if (ignoreSwipeStartRef.current) return;
      // no-op; presence prevents react-swipeable from preemptively handling
    },
    onSwipedLeft: (data: any, event?: Event) => {
      void data?.dir; void event?.type;
      if (ignoreSwipeStartRef.current) return;
      setSwipeDirection('left');
      if (appMode === 'instant') {
        void handleModeChange('record');
      }
    },
    onSwipedRight: (data: any, event?: Event) => {
      void data?.dir; void event?.type;
      if (ignoreSwipeStartRef.current) return;
      setSwipeDirection('right');
      if (appMode === 'record') {
        void handleModeChange('instant');
      }
    },
    preventScrollOnSwipe: true,
    trackTouch: true,
    trackMouse: false,
    delta: 35,
  });

  // Raw touch listener (capture) to detect horizontal swipes before child handlers
  // This ensures a workspace-wide swipe can switch modes even if inner components
  // handle their own swipe gestures for paging.
  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return;

    const touchStartXRef = { current: null as number | null };
    const touchStartYRef = { current: null as number | null };

    const onTouchStart = (ev: TouchEvent) => {
      const t = ev.touches && ev.touches[0];
      if (!t) return;
      // If the touch starts inside an element that opts-out of top-level
      // mode-swipes (e.g. the instant message page's paging area), ignore
      // the capture-phase handler so inner components can handle paging.
      try {
        const targetEl = ev.target as Element | null;
        if (targetEl && typeof targetEl.closest === 'function') {
          const skip = targetEl.closest('[data-ignore-top-swipe="true"]');
          if (skip) {
            ignoreSwipeStartRef.current = true;
            touchStartXRef.current = null;
            touchStartYRef.current = null;
            return;
          }
        }
      } catch (e) {
        // ignore DOM access issues and fall back to normal behavior
      }

      ignoreSwipeStartRef.current = false;
      touchStartXRef.current = t.clientX;
      touchStartYRef.current = t.clientY;
    };

    const onTouchEnd = (ev: TouchEvent) => {
      // If this touch sequence was marked as ignored, clear and return
      if (ignoreSwipeStartRef.current) {
        ignoreSwipeStartRef.current = false;
        touchStartXRef.current = null;
        touchStartYRef.current = null;
        return;
      }

      const startX = touchStartXRef.current;
      const startY = touchStartYRef.current;
      touchStartXRef.current = null;
      touchStartYRef.current = null;
      if (startX == null || startY == null) return;
      const t = ev.changedTouches && ev.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const SWIPE_THRESHOLD = 50;
      const VERTICAL_LIMIT = 40;
      if (absDx > SWIPE_THRESHOLD && absDy < VERTICAL_LIMIT) {
        if (dx < 0 && appMode === 'instant') {
          setSwipeDirection('left');
          void handleModeChange('record');
          ev.preventDefault();
          ev.stopPropagation();
        } else if (dx > 0 && appMode === 'record') {
          setSwipeDirection('right');
          void handleModeChange('instant');
          ev.preventDefault();
          ev.stopPropagation();
        }
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    el.addEventListener('touchend', onTouchEnd, { passive: false, capture: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart, true as any);
      el.removeEventListener('touchend', onTouchEnd, true as any);
    };
  }, [appMode, handleModeChange]);

  // Merge swipe handlers with ref to avoid duplicate `ref` prop when spreading handlers.
  // Only attach the parent workspace swipe handlers when in `instant` mode so
  // that `ClientRecordPage` can fully handle its own horizontal paging.
  const mergedWorkspaceHandlers = useMemo(() => {
    if (appMode === 'instant') {
      return { ...(workspaceSwipeHandlers as object), ref: workspaceRef };
    }
    return { ref: workspaceRef };
  }, [workspaceSwipeHandlers, appMode]);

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
    if (!tasks.length) {
      throw new Error('No sync targets are available.');
    }
    await Promise.all(tasks);
  }, [
    isCloudSyncEnabled,
    isSentRemindersRemoteEnabled,
    isYearDataRemoteEnabled,
    refreshSharedUser,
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
    if (!tasks.length) {
      throw new Error('No sync targets are available.');
    }
    await Promise.all(tasks);
  }, [
    isCloudSyncEnabled,
    isSentRemindersRemoteEnabled,
    isYearDataRemoteEnabled,
    refreshSentRemindersFromRemote,
    refreshSharedUser,
    refreshYearDataFromRemote,
  ]);



  return (
    <>
  <AppLoader isVisible={isBooting} message="Just a moment..." />
      <motion.div
        className={`relative flex h-screen flex-col bg-ios-gray-50 text-[15px] font-sf dark:bg-[#08080b] ${
          isBooting ? 'pointer-events-none' : ''
        }`}
        aria-hidden={isBooting}
        initial="hidden"
        animate={hasBooted ? 'visible' : 'hidden'}
        variants={landingVariants}
        transition={landingTransition}
        style={{
          willChange: 'opacity, transform',
          minHeight: dynamicRootHeight ?? '100dvh',
          height: dynamicRootHeight,
        }}
      >
      <AppHeader
        onNotificationClick={handleNotificationClick}
        onSettingsClick={handleSettingsClick}
        onMobileMenuToggle={handleMobileMenuToggle}
        activeTab={activeTab}
        visibleNotificationsCount={visibleNotificationsCount}
        cloudSyncStatusLabel={overallSyncLabel}
        cloudSyncStatusClassName={overallSyncClassName}
        cloudSyncStatus={overallSyncStatus}
        isCloudSyncEnabled={isCloudSyncEnabled}
        isNotificationDetailOpen={isNotificationDetailOpen}
        desktopView={desktopView}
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
        isMobileMenuOpen={isMobileMenuOpen}
      />

      <AnimatePresence>
        {isMobileMenuOpen && !isDesktopLayout && (
          <motion.div
            key="mobile-nav-menu"
            className="fixed left-0 right-0 bottom-0 z-[45] lg:hidden"
            style={{ top: 0 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="absolute inset-0"
              style={{
                backdropFilter: mobileMenuBlurFilter,
                WebkitBackdropFilter: mobileMenuBlurFilter,
                backgroundColor: mobileMenuBackdropColor,
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: iosEase }}
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <motion.div
              {...mobileMenuSwipeHandlers}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: iosEase }}
              className="absolute right-0 bottom-0 top-0 flex h-full w-[min(380px,80vw)] flex-col border-l border-black/10 bg-white shadow-2xl dark:border-white/10 dark:bg-black"
              style={{ paddingTop: MOBILE_MENU_CONTENT_OFFSET, transform: mobileMenuTransform }}
            >
              <div className="px-5 pb-4" style={{ marginTop: MOBILE_MENU_BODY_OFFSET }}>
                <p className="text-[13px] font-medium text-ios-gray-500 dark:text-white/60">
                  Quick access
                </p>
                <div className="mt-4 space-y-3">
                  {/* Dashboard Action */}
                  <button
                    type="button"
                    onClick={() => handleMobileDesktopNavigate('dashboard')}
                    className={`flex w-full items-center justify-between gap-3 rounded-[20px] border px-4 py-3 text-left transition-all duration-200 ${
                      desktopView === 'dashboard'
                        ? 'border-transparent bg-[#0A84FF] text-white'
                        : 'border-black/8 bg-white text-ios-gray-900 hover:border-ios-blue/40 hover:bg-white dark:border-white/10 dark:bg-[#14141c] dark:text-white/85'
                    }`}
                  >
                    <div className="flex flex-1 items-center gap-3">
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-[18px] border text-[0] ${
                          desktopView === 'dashboard'
                            ? 'border-transparent bg-white/15 text-white'
                            : 'border-black/10 bg-white text-ios-gray-500 dark:border-white/15 dark:bg-[#1b1b24]/80 dark:text-white/70'
                        }`}
                      >
                        <LayoutDashboard className="h-5 w-5" />
                      </span>
                      <div className="flex flex-1 flex-col">
                        <p className={`text-[16px] font-semibold tracking-tight ${desktopView === 'dashboard' ? 'text-white' : 'text-ios-gray-900 dark:text-white'}`}>
                          Dashboard
                        </p>
                        <p className={`text-[13px] leading-tight ${desktopView === 'dashboard' ? 'text-white/80' : 'text-ios-gray-500 dark:text-white/60'}`}>
                          Automation overview
                        </p>
                      </div>
                    </div>
                    <ChevronRight className={`h-5 w-5 ${desktopView === 'dashboard' ? 'text-white/80' : 'text-ios-gray-400 dark:text-white/50'}`} />
                  </button>

                  {/* Instant Workspace Action */}
                  <button
                    type="button"
                    onClick={() => {
                      handleMobileDesktopNavigate('instant');
                      handleModeChange('instant');
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-[20px] border px-4 py-3 text-left transition-all duration-200 ${
                      desktopView === 'instant' && appMode === 'instant'
                        ? 'border-transparent bg-[#0A84FF] text-white'
                        : 'border-black/8 bg-white text-ios-gray-900 hover:border-ios-blue/40 hover:bg-white dark:border-white/10 dark:bg-[#14141c] dark:text-white/85'
                    }`}
                  >
                    <div className="flex flex-1 items-center gap-3">
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-[18px] border text-[0] ${
                          desktopView === 'instant' && appMode === 'instant'
                            ? 'border-transparent bg-white/15 text-white'
                            : 'border-black/10 bg-white text-ios-gray-500 dark:border-white/15 dark:bg-[#1b1b24]/80 dark:text-white/70'
                        }`}
                      >
                        <MessageCircle className="h-5 w-5" />
                      </span>
                      <div className="flex flex-1 flex-col">
                        <p className={`text-[16px] font-semibold tracking-tight ${desktopView === 'instant' && appMode === 'instant' ? 'text-white' : 'text-ios-gray-900 dark:text-white'}`}>
                          Instant Message
                        </p>
                        <p className={`text-[13px] leading-tight ${desktopView === 'instant' && appMode === 'instant' ? 'text-white/80' : 'text-ios-gray-500 dark:text-white/60'}`}>
                          Quick whatsapp template
                        </p>
                      </div>
                    </div>
                    <ChevronRight className={`h-5 w-5 ${desktopView === 'instant' && appMode === 'instant' ? 'text-white/80' : 'text-ios-gray-400 dark:text-white/50'}`} />
                  </button>

                  {/* Client Records Action */}
                  <button
                    type="button"
                    onClick={() => {
                      handleMobileDesktopNavigate('record');
                      handleModeChange('record');
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-[20px] border px-4 py-3 text-left transition-all duration-200 ${
                      desktopView === 'record' && appMode === 'record'
                        ? 'border-transparent bg-[#0A84FF] text-white'
                        : 'border-black/8 bg-white text-ios-gray-900 hover:border-ios-blue/40 hover:bg-white dark:border-white/10 dark:bg-[#14141c] dark:text-white/85'
                    }`}
                  >
                    <div className="flex flex-1 items-center gap-3">
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-[18px] border text-[0] ${
                          desktopView === 'record' && appMode === 'record'
                            ? 'border-transparent bg-white/15 text-white'
                            : 'border-black/10 bg-white text-ios-gray-500 dark:border-white/15 dark:bg-[#1b1b24]/80 dark:text-white/70'
                        }`}
                      >
                        <NotebookPen className="h-5 w-5" />
                      </span>
                      <div className="flex flex-1 flex-col">
                        <p className={`text-[16px] font-semibold tracking-tight ${desktopView === 'record' && appMode === 'record' ? 'text-white' : 'text-ios-gray-900 dark:text-white'}`}>
                          Client Records
                        </p>
                        <p className={`text-[13px] leading-tight ${desktopView === 'record' && appMode === 'record' ? 'text-white/80' : 'text-ios-gray-500 dark:text-white/60'}`}>
                          Database & year logs
                        </p>
                      </div>
                    </div>
                    <ChevronRight className={`h-5 w-5 ${desktopView === 'record' && appMode === 'record' ? 'text-white/80' : 'text-ios-gray-400 dark:text-white/50'}`} />
                  </button>
                </div>
              </div>

              <div className="mt-auto border-t border-black/5 px-5 pb-7 pt-4 dark:border-white/5">
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    void handleSettingsClick();
                  }}
                  className="flex w-full items-center gap-3 rounded-[24px] border border-black/10 bg-white px-4 py-3 text-left shadow-ios-md transition-colors hover:border-ios-blue/30 dark:border-white/15 dark:bg-[#1b1b24]/90"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-[18px] bg-ios-blue/15 text-ios-blue">
                    <SettingsGlyph className="h-5 w-5" />
                  </span>
                  <div className="flex flex-col">
                    <span className="text-[16px] font-semibold text-ios-gray-900 dark:text-white">Settings</span>
                    <span className="text-[13px] text-ios-gray-500 dark:text-white/60">Manage preferences</span>
                  </div>
                  <ChevronRight className="ml-auto h-5 w-5 text-ios-gray-400 dark:text-white/50" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Sidebar - only show on large screens when not in settings/notifications */}
      {showDesktopSidebar && (
        <Suspense fallback={<div className="absolute left-0 top-0 h-full w-72 bg-transparent" />}>
          <DesktopSidebar
            activeTab={baseTab}
            onTabChange={handleTabChange}
            appMode={appMode}
            onAddRecord={() => {
              setOpenNewRecordTrigger(prev => prev + 1);
            }}
            onWidthChange={setDesktopSidebarWidth}
          />
        </Suspense>
      )}

      <div
        className={`flex-1 overflow-hidden ${mainInsetClass}`}
        style={mainInsetStyle}
      >
        <div className="flex h-full flex-col">

          <main
            data-tour-id="tour-workspace"
            className={`flex-1 overflow-hidden bg-transparent dark:bg-transparent ${
              desktopView === 'openwa' 
                ? 'w-full max-w-none px-0 pt-0' 
                : 'lg:mx-auto lg:w-full lg:max-w-6xl lg:px-6 lg:pt-4'
            } ${
              shouldHighlightClientRecordShell
                ? 'lg:rounded-[32px] lg:border-[2px] lg:border-[#FFD60A] lg:bg-white/85 lg:shadow-[0_24px_60px_rgba(15,15,38,0.3)] dark:lg:bg-white/5'
                : ''
            }`}
            style={{ touchAction: 'auto' }}
          >
            <div {...(mergedWorkspaceHandlers as any)} className="relative h-full overflow-hidden">
              {(desktopView === 'record' || desktopView === 'instant') ? (
                <div className="absolute inset-0">
                  <AnimatePresence initial={false} custom={swipeDirection}>
                    {appMode === 'instant' ? (
                      <motion.div
                        key="instant-mode"
                        custom={swipeDirection}
                        variants={modeTransitionVariants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{
                          type: 'spring',
                          stiffness: 400,
                          damping: 35,
                          mass: 0.7,
                          opacity: { duration: 0.2 },
                        }}
                        className="absolute inset-0"
                      >
                        <Suspense fallback={<div className="h-full w-full flex items-center justify-center">Loading…</div>}>
                          <InstantMessagePage
                            ref={instantMessagePageRef as any}
                            initialTab={baseTab}
                            templates={settings.messageTemplates}
                            signature={settings.messageTemplates.signature}
                            isBottomNavHidden={bottomNavTemporarilyDisabled}
                            keyboardHeight={effectiveKeyboardHeight}
                            onTextInputFocusChange={handleTextInputFocusChange}
                            onActiveTabChange={handleInstantModeTabChange}
                          />
                        </Suspense>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="record-mode"
                        custom={swipeDirection}
                        variants={modeTransitionVariants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{
                          type: 'spring',
                          stiffness: 400,
                          damping: 35,
                          mass: 0.7,
                          opacity: { duration: 0.2 },
                        }}
                        className="absolute inset-0"
                      >
                        <Suspense fallback={<div className="h-full w-full flex items-center justify-center">Loading…</div>}>
                          <ClientRecordPage
                            ref={clientRecordPageRef as any}
                            initialTab={baseTab}
                            yearDataList={yearDataList}
                            onYearDataChange={setYearDataList}
                            selectedYear={settings.activeYear ?? ''}
                            templates={settings.messageTemplates}
                            signature={settings.messageTemplates.signature}
                            insuranceCompanies={settings.insuranceCompanies ?? []}
                            isKeyboardVisible={keyboardActive}
                            keyboardHeight={effectiveKeyboardHeight}
                            onTextInputFocusChange={handleTextInputFocusChange}
                            onActiveTabChange={handleRecordModeTabChange}
                            openNewRecordTrigger={openNewRecordTrigger}
                            settings={settings}
                            onSetSentReminders={setSentReminders}
                          />
                        </Suspense>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : desktopView === 'openwa' ? (
                <motion.div
                  key="openwa-view"
                  className="absolute inset-0 overflow-hidden"
                  initial={pageOverlayInitial}
                  animate={pageOverlayAnimate}
                  transition={pageOverlayTransition}
                >
                  <Suspense fallback={<div className="h-full w-full flex items-center justify-center">Loading…</div>}>
                    <OpenWAPage
                      settings={settings}
                      onUpdateSettings={setSettings}
                    />
                  </Suspense>
                </motion.div>
              ) : (
                <motion.div
                  key="dashboard-view"
                  data-tour-id="tour-dashboard"
                  className="absolute inset-0 overflow-hidden"
                  initial={pageOverlayInitial}
                  animate={pageOverlayAnimate}
                  transition={pageOverlayTransition}
                >
                  {isDesktopLayout ? (
                    <Suspense fallback={<div className="h-full w-full flex items-center justify-center">Loading…</div>}>
                      <DesktopDashboard
                        yearDataList={yearDataList}
                        onYearDataChange={setYearDataList}
                        expiringNotifications={expiringNotifications}
                        sentReminders={sentReminders}
                        onSetSentReminders={setSentReminders}
                        settings={settings}
                        onUpdateSettings={setSettings}
                        onOpenWorkspace={() => setDesktopView('record')}
                        onOpenSettings={handleSettingsClick}
                        onOpenNotifications={handleNotificationClick}
                      />
                    </Suspense>
                  ) : (
                    <Suspense fallback={<div className="h-full w-full flex items-center justify-center">Loading…</div>}>
                      <MobileDashboard
                        yearDataList={yearDataList}
                        onYearDataChange={setYearDataList}
                        expiringNotifications={expiringNotifications}
                        sentReminders={sentReminders}
                        onSetSentReminders={setSentReminders}
                        onOpenWorkspace={() => setDesktopView('record')}
                        onOpenSettings={handleSettingsClick}
                        onOpenNotifications={handleNotificationClick}
                      />
                    </Suspense>
                  )}
                </motion.div>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Bottom Navigation - iOS 18 Style for Mobile */}
      {navShouldRender && (desktopView === 'record' || desktopView === 'instant') && (
        <IOS18BottomNav
          activeTab={baseTab}
          onTabChange={handleTabChange}
          isHidden={bottomNavShouldHide}
        />
      )}

      {/* Floating Action Button - Only in Record Mode */}
      <AnimatePresence>
        {!isSettingsOpen && !isNotificationsOpen && !isBooting && !keyboardActive && appMode === 'record' && (desktopView === 'record' || desktopView === 'instant') && (
          <FloatingActionButton
            onClick={() => {
              setOpenNewRecordTrigger(prev => prev + 1);
            }}
            isHidden={false}
          />
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {isNotificationsOpen && (
          <motion.div
            key="notifications-overlay"
            data-tour-id="tour-notifications"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 35, stiffness: 400, mass: 0.9, velocity: 2 }}
            className="fixed inset-0 z-[40] bg-white dark:bg-[#08080b]"
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 64px)' }}
          >
            <NotificationPage
              yearDataList={yearDataList}
              onUpdateYearData={setYearDataList}
              templates={settings.messageTemplates}
              signature={settings.messageTemplates.signature}
              settings={settings}
              notificationsOverride={expiringNotifications}
              onDetailVisibilityChange={setIsNotificationDetailOpen}
              detailCloseSignal={notificationDetailCloseSignal}
              sentReminders={sentReminders}
              onSetSentReminders={setSentReminders}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {isSettingsOpen && (
          <motion.div
            key="settings-overlay"
            data-tour-id="tour-settings"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 35, stiffness: 400, mass: 0.9, velocity: 2 }}
            className="fixed inset-0 z-40 bg-white dark:bg-[#08080b]"
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 64px)' }}
          >
            <Settings
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              yearDataList={yearDataList}
              onYearDataChange={setYearDataList}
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
              }}
              onSignIn={() => signInSharedUser().then(() => undefined)}
              onSignOut={() => signOutSharedUser().then(() => undefined)}
              onManualSync={() => handleManualSync()}
              onManualRefresh={() => handleRefreshFromServer()}
              onBack={handleSettingsBack}
              onSetSentReminders={setSentReminders}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <LiveTourOverlay
        isOpen={isLiveTourOpen}
        steps={liveTourSteps}
        onClose={handleCloseLiveTour}
        onStepChange={(stepId) => setLiveTourStepId(stepId)}
        refreshKey={liveTourRefreshKey}
      />

      <TutorialModal isOpen={showTutorial} onClose={() => setShowTutorial(false)} />

      <ConfirmationModal
        isOpen={showExitConfirm}
        onClose={() => setShowExitConfirm(false)}
        onConfirm={handleExitConfirm}
        title="Exit App"
        message="Are you sure you want to exit the app?"
      />
      </motion.div>
    </>
  );
};

export default App;

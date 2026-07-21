import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  Menu,
  Settings as SettingsIcon,
  X,
} from 'lucide-react';
import { DesktopView } from '../types';

type SyncStatus = 'offline' | 'connecting' | 'syncing' | 'online' | 'error';
import AppLogo from '../../icon-mobile.png';

interface AppHeaderProps {
  onNotificationClick: () => void;
  onSettingsClick: () => void;
  onMobileMenuToggle?: () => void;
  activeTab: string;
  visibleNotificationsCount: number;
  cloudSyncStatusLabel?: string;
  cloudSyncStatusClassName?: string;
  cloudSyncStatus?: SyncStatus;
  isCloudSyncEnabled?: boolean;
  isNotificationDetailOpen?: boolean;
  desktopView?: DesktopView;
  onDesktopViewChange?: (view: DesktopView) => void;
  isMobileMenuOpen?: boolean;
}

const AppHeader: React.FC<AppHeaderProps> = ({
  onNotificationClick,
  onSettingsClick,
  onMobileMenuToggle,
  activeTab,
  visibleNotificationsCount,
  cloudSyncStatusLabel,
  cloudSyncStatusClassName,
  cloudSyncStatus,
  isCloudSyncEnabled,
  isNotificationDetailOpen = false,
  desktopView = 'record',
  onDesktopViewChange,
  isMobileMenuOpen = false,
}) => {
  const headerSurfaceClass = isNotificationDetailOpen
    ? 'pointer-events-none bg-white/45 saturate-150 shadow-[0_1px_0_rgba(255,255,255,0.14)] dark:bg-[#121218]/70 dark:shadow-[0_1px_0_rgba(255,255,255,0.06)]'
    : 'pointer-events-auto bg-white/70 shadow-none dark:bg-[#121218]/85';

  const hideDesktopTabs = activeTab === 'settings' || activeTab === 'notifications';

  const desktopTabs = useMemo(() => ([
    { id: 'dashboard' as DesktopView, label: 'Dashboard' },
    { id: 'record' as DesktopView, label: 'Client Record' },
    { id: 'instant' as DesktopView, label: 'Instant Message' },
    { id: 'openwa' as DesktopView, label: 'OpenWA' },
  ]), []);

  const showConnecting = cloudSyncStatus === 'connecting';
  const showError = cloudSyncStatus === 'error';
  const syncStatusClassName = cloudSyncStatusClassName ?? 'text-ios-gray-500 dark:text-white/60';
  const showStatusLabel = Boolean(isCloudSyncEnabled && cloudSyncStatusLabel && !showConnecting && !showError);

  return (
    <header
      data-tour-id="tour-header"
      className={`fixed left-0 right-0 top-0 z-50 border-b border-black/10 backdrop-blur-2xl transition-all duration-300 dark:border-white/10 ios-safe-top ${headerSurfaceClass}`}
    >
      {/* Mobile & Tablet Header */}
      <div className="flex items-center justify-between px-4 py-2 md:px-5 lg:hidden">
        <div className="flex items-center gap-3">
          <img
            src={AppLogo}
            alt="Shreenath Auto"
            className="h-9 w-9 rounded-2xl shadow-ios-lg"
          />
          <div className="flex flex-col justify-center">
            <h1 className="text-[19px] leading-tight text-ios-gray-900 dark:text-white" style={{ fontWeight: 700, letterSpacing: '-0.02em' }}>
              Shreenath Auto
            </h1>
            {showConnecting && (
              <span className="text-[11px] leading-tight text-ios-blue" style={{ fontWeight: 500 }}>Connecting…</span>
            )}
            {showError && (
              <span className="text-[11px] leading-tight text-ios-red" style={{ fontWeight: 500 }}>Sync issue</span>
            )}
            {showStatusLabel && (
              <span className={`text-[11px] leading-tight ${syncStatusClassName}`} style={{ fontWeight: 500 }}>{cloudSyncStatusLabel}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <motion.button
            onClick={onNotificationClick}
            className={`relative flex h-10 w-10 items-center justify-center rounded-full border border-black/10 shadow-ios-sm transition-all duration-200 dark:border-white/10 ${
              activeTab === 'notifications'
                ? 'scale-105 bg-ios-blue text-white shadow-ios-md'
                : 'bg-white/70 text-ios-gray-600 hover:scale-105 hover:shadow-ios-md active:scale-95 dark:bg-[#1b1b24]/85 dark:text-white/85'
            }`}
            whileTap={{ scale: 0.92 }}
          >
            <Bell className="h-6 w-6" />
            {visibleNotificationsCount > 0 && (
              <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-[#FF3B30]" />
            )}
          </motion.button>
          <motion.button
            onClick={() => onMobileMenuToggle?.()}
            aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
            className={`flex h-10 w-10 items-center justify-center rounded-full border border-black/10 shadow-ios-sm transition-all duration-200 dark:border-white/10 ${
              isMobileMenuOpen
                ? 'scale-105 bg-ios-blue text-white shadow-ios-md'
                : 'bg-white/70 text-ios-gray-600 hover:scale-105 hover:shadow-ios-md active:scale-95 dark:bg-[#1b1b24]/85 dark:text-white/85'
            }`}
            whileTap={{ scale: 0.92 }}
          >
            {isMobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </motion.button>
        </div>
      </div>

      {/* Desktop Header */}
      <div className="hidden lg:block">
        <div className="px-10 py-3">
          <div className="grid grid-cols-[1fr,max-content,1fr] items-center gap-6 w-full">
            {/* Left: Logo and Title */}
            <div className="flex items-center gap-4 justify-start justify-self-start">
              <motion.img
                src={AppLogo}
                alt="Shreenath Auto"
                className="h-12 w-12 rounded-[20px] shadow-ios-lg"
                whileHover={{ scale: 1.05 }}
                transition={{ type: "spring", stiffness: 400, damping: 17 }}
              />
              <div className="flex flex-col justify-center">
                <h1 className="text-[22px] leading-tight text-ios-gray-900 dark:text-white" style={{ fontWeight: 700, letterSpacing: '-0.02em' }}>
                  Shreenath Auto
                </h1>
                {showConnecting && (
                  <span className="text-[12px] leading-tight text-ios-blue" style={{ fontWeight: 500 }}>Connecting…</span>
                )}
                {showError && (
                  <span className="text-[12px] leading-tight text-ios-red" style={{ fontWeight: 500 }}>Sync issue</span>
                )}
                {showStatusLabel && (
                  <span className={`text-[12px] leading-tight ${syncStatusClassName}`} style={{ fontWeight: 500 }}>{cloudSyncStatusLabel}</span>
                )}
              </div>
            </div>

            {/* Center: Desktop view tabs */}
            <div className="flex justify-center">
              {onDesktopViewChange && (
                <div
                  className={`w-full max-w-[560px] px-2 transition-all duration-200 ${
                    hideDesktopTabs
                      ? 'pointer-events-none opacity-0 translate-y-1'
                      : 'opacity-100 translate-y-0'
                  }`}
                  aria-hidden={hideDesktopTabs}
                >
                  <div className="flex items-center gap-1 rounded-full border border-black/10 bg-[#e6e6e8] p-1 shadow-[inset_0_1px_3px_rgba(255,255,255,0.6)] dark:border-white/10 dark:bg-[#3a3a3f]">
                    {desktopTabs.map(option => {
                      const isActive = desktopView === option.id;
                      return (
                        <motion.button
                          key={option.id}
                          type="button"
                          onClick={() => onDesktopViewChange(option.id)}
                          className={`relative flex flex-1 items-center justify-center rounded-full px-6 py-2 text-sm font-semibold transition ${
                            isActive ? 'text-[#0A84FF]' : 'text-black/70 dark:text-white/80'
                          }`}
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          {isActive && (
                            <motion.div
                              layoutId="headerDesktopViewPill"
                              className="absolute inset-0 rounded-full bg-white"
                              transition={{ type: 'spring', stiffness: 350, damping: 30 }}
                            />
                          )}
                          <span className="relative z-10 whitespace-nowrap tracking-tight">
                            {option.label}
                          </span>

                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Action Buttons */}
            <div className="flex items-center gap-3 justify-end justify-self-end">
              <motion.button
                onClick={onNotificationClick}
                className={`relative flex h-11 min-w-[170px] items-center justify-center gap-2 rounded-full border border-black/10 px-4 shadow-ios-sm transition-all duration-200 dark:border-white/10 ${
                  activeTab === 'notifications'
                    ? 'bg-ios-blue text-white shadow-ios-lg'
                    : 'bg-white/70 text-ios-gray-700 hover:bg-white/90 hover:shadow-ios-md dark:bg-[#1b1b24]/85 dark:text-white/85 dark:hover:bg-[#1b1b24]'
                }`}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <Bell className="h-5 w-5" />
                <span className="text-[14px]" style={{ fontWeight: 600 }}>Notifications</span>
                {visibleNotificationsCount > 0 && (
                  <span className="ml-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#FF3B30] px-1.5 text-[11px] text-white" style={{ fontWeight: 600 }}>
                    {visibleNotificationsCount}
                  </span>
                )}
              </motion.button>
              <motion.button
                onClick={onSettingsClick}
                className={`flex h-11 min-w-[150px] items-center justify-center gap-2 rounded-full border border-black/10 px-4 shadow-ios-sm transition-all duration-200 dark:border-white/10 ${
                  activeTab === 'settings'
                    ? 'bg-ios-blue text-white shadow-ios-lg'
                    : 'bg-white/70 text-ios-gray-700 hover:bg-white/90 hover:shadow-ios-md dark:bg-[#1b1b24]/85 dark:text-white/85 dark:hover:bg-[#1b1b24]'
                }`}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <SettingsIcon className="h-5 w-5" />
                <span className="text-[14px] font-semibold">Settings</span>
              </motion.button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};

export default AppHeader;

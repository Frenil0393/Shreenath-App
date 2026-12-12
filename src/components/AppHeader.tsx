import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { Bell, Settings as SettingsIcon, Building2 } from 'lucide-react';
import { DesktopView, BranchId } from '../types';

type SyncStatus = 'offline' | 'connecting' | 'syncing' | 'online' | 'error';
import { SmallAppIcon } from './SmallAppIcon';
import DatabaseStatus from './DatabaseStatus';
import WindowTrafficLights from './WindowTrafficLights';
import { interfaceTransition } from '../utils/motion';

interface AppHeaderProps {
  onNotificationClick: () => void;
  onSettingsClick: () => void;
  activeTab: string;
  visibleNotificationsCount: number;
  cloudSyncStatusLabel?: string;
  cloudSyncStatusClassName?: string;
  cloudSyncStatus?: SyncStatus;
  isCloudSyncEnabled?: boolean;
  isNotificationDetailOpen?: boolean;
  desktopView?: DesktopView;
  onDesktopViewChange?: (view: DesktopView) => void;
  showOpenWA?: boolean;
  activeBranch?: BranchId;
  pendingCount?: number;
}

const AppHeader: React.FC<AppHeaderProps> = ({
  onNotificationClick,
  onSettingsClick,
  activeTab,
  visibleNotificationsCount,
  cloudSyncStatus,
  isCloudSyncEnabled,
  isNotificationDetailOpen = false,
  desktopView = 'record',
  onDesktopViewChange,
  showOpenWA = true,
  activeBranch = 'jamkandorna',
  pendingCount = 0,
}) => {
  const headerSurfaceClass = isNotificationDetailOpen
    ? 'pointer-events-none bg-white/45 saturate-150 shadow-[0_1px_0_rgba(255,255,255,0.14)] dark:bg-[#121218]/70 dark:shadow-[0_1px_0_rgba(255,255,255,0.06)]'
    : 'pointer-events-auto bg-white/70 shadow-none dark:bg-[#121218]/85';

  const hideDesktopTabs = activeTab === 'settings' || activeTab === 'notifications';
  const hasCustomWindowControls =
    typeof window !== 'undefined' && Boolean(window.electronAPI?.windowControls?.enabled);

  const desktopTabs = useMemo(
    () => [
      { id: 'dashboard' as DesktopView, label: 'Dashboard' },
      { id: 'record' as DesktopView, label: 'Client records' },
      { id: 'instant' as DesktopView, label: 'Messages' },
      { id: 'pending' as DesktopView, label: 'Pending policies' },
      { id: 'ledger' as DesktopView, label: 'Branch ledger' },
      { id: 'openwa' as DesktopView, label: 'OpenWA' },
    ].filter(tab => showOpenWA || tab.id !== 'openwa'),
    [showOpenWA],
  );


  return (
    <header
      data-tour-id="tour-header"
      data-custom-chrome={hasCustomWindowControls ? 'true' : undefined}
      className={`fixed left-0 right-0 top-0 z-50 border-b border-black/10 backdrop-blur-2xl transition-colors duration-300 dark:border-white/10 ios-safe-top ${headerSurfaceClass} ${
        hasCustomWindowControls && !isNotificationDetailOpen ? 'desktop-header-custom-chrome' : ''
      }`}
    >
      {/* Desktop navigation retains the existing views and handlers. */}
      <div className="desktop-toolbar">
        <div className="desktop-brand">
          {hasCustomWindowControls && (
            <>
              <WindowTrafficLights />
              <span className="desktop-chrome-divider" aria-hidden="true" />
            </>
          )}
          <SmallAppIcon />
          <strong>Shreenath Auto</strong>
          <div
            className="desktop-branch-badge"
            data-tour-id="tour-branch-badge"
            title={`Active Office Branch: ${activeBranch === 'dhoraji' ? 'Dhoraji' : 'Jamkandorna'}`}
          >
            <Building2 size={13} className="text-[#007aff]" />
            <span className="font-semibold text-[12px]">
              {activeBranch === 'dhoraji' ? 'Dhoraji' : 'Jamkandorna'}
            </span>
          </div>
        </div>
        {hideDesktopTabs && (
          <span className="desktop-current-page">{activeTab === 'settings' ? 'Settings' : 'Notifications'}</span>
        )}
        <nav
          className="desktop-view-switcher"
          aria-label="Workspace"
          style={{ display: hideDesktopTabs ? 'none' : undefined }}
        >
          {desktopTabs.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-current={desktopView === option.id ? 'page' : undefined}
              onClick={() => onDesktopViewChange?.(option.id)}
            >
              {desktopView === option.id && (
                <motion.span
                  className="desktop-tab-indicator"
                  layoutId="desktop-header-selection"
                  transition={interfaceTransition}
                />
              )}
              <span className="desktop-tab-label inline-flex items-center gap-1.5">
                <span>{option.label}</span>
                {option.id === 'pending' && pendingCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-[#007aff] text-white">
                    {pendingCount}
                  </span>
                )}
              </span>
            </button>
          ))}
        </nav>
        <div className="desktop-toolbar-actions">
          <DatabaseStatus status={cloudSyncStatus} enabled={isCloudSyncEnabled} />
          <button
            type="button"
            className="desktop-icon-button"
            onClick={onNotificationClick}
            aria-label={activeTab === 'notifications' ? 'Close notifications' : 'Notifications'}
            aria-pressed={activeTab === 'notifications'}
            title="Notifications"
          >
            <Bell size={19} />
            {visibleNotificationsCount > 0 && (
              <span className="desktop-count">
                {visibleNotificationsCount > 99 ? '99+' : visibleNotificationsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className="desktop-icon-button"
            onClick={onSettingsClick}
            aria-label={activeTab === 'settings' ? 'Close settings' : 'Settings'}
            aria-pressed={activeTab === 'settings'}
            title="Settings"
          >
            <SettingsIcon size={19} />
          </button>
        </div>
      </div>
    </header>
  );
};

export default React.memo(AppHeader);

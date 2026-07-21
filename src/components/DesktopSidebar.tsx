import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Shield,
  FileText,
  Activity,
  FileCheck,
  Clock,
  Plus,
} from 'lucide-react';
import { RecordType, AppMode } from '../types';

interface DesktopSidebarProps {
  activeTab: RecordType;
  onTabChange: (tab: RecordType) => void;
  appMode: AppMode;
  onAddRecord?: () => void;
  onWidthChange?: (width: number) => void;
}

const DEFAULT_WIDTH = 288;
// Minimum sidebar width allowed by the UI. Set to 100px per request.
const MIN_WIDTH = 110;
const MAX_WIDTH = 380;
const COMPACT_THRESHOLD = 250;
// When the sidebar reaches this width, switch to icon-only mode (hide labels).
// Match it to `MIN_WIDTH` so hiding occurs at the practical minimum width.
const ICON_ONLY_THRESHOLD = MIN_WIDTH;
// Ultra-compact used for very narrow icon-only styling (practically unreachable; labels will remain visible)
const ULTRA_COMPACT_THRESHOLD = 40;

const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  activeTab,
  onTabChange,
  appMode,
  onAddRecord,
  onWidthChange,
}) => {
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const isCompact = sidebarWidth <= COMPACT_THRESHOLD;
  const isIconOnly = sidebarWidth <= ICON_ONLY_THRESHOLD;
  const isUltraCompact = sidebarWidth <= ULTRA_COMPACT_THRESHOLD;

  const applySidebarOffset = useCallback((value: number) => {
    if (typeof document === 'undefined') {
      return;
    }
    document.documentElement.style.setProperty('--desktop-sidebar-offset', `${value}px`);
  }, []);

  const tabs = [
    { id: 'insurance' as RecordType, label: 'Insurance', Icon: Shield, color: '#007AFF' },
    { id: 'puc' as RecordType, label: 'PUC', Icon: FileText, color: '#34C759' },
    { id: 'fitness' as RecordType, label: 'Fitness', Icon: Activity, color: '#FF3B30' },
    { id: 'registration' as RecordType, label: 'Registration', Icon: FileCheck, color: '#FF9500' },
    { id: 'pending' as RecordType, label: 'Pending', Icon: Clock, color: '#AF52DE' },
  ];



  useEffect(() => {
    if (!isResizing) {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      return;
    }

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing]);

  const updateSidebarWidth = useCallback((nextWidth: number) => {
    setSidebarWidth(nextWidth);
    applySidebarOffset(nextWidth);
    onWidthChange?.(nextWidth);
  }, [applySidebarOffset, onWidthChange]);

  useEffect(() => {
    applySidebarOffset(DEFAULT_WIDTH);
    onWidthChange?.(DEFAULT_WIDTH);
    return () => {
      applySidebarOffset(0);
    };
  }, [applySidebarOffset, onWidthChange]);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!isResizing) {
        return;
      }
      const nextWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, event.clientX));
      updateSidebarWidth(nextWidth);
    };

    const handleMouseUp = () => {
      if (isResizing) {
        setIsResizing(false);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  const startResize = (event: React.MouseEvent) => {
    event.preventDefault();
    setIsResizing(true);
  };

  return (
    <motion.aside
      data-tour-id="tour-desktop-sidebar"
      className="fixed left-0 top-[73px] hidden h-[calc(100vh-73px)] border-r border-black/[0.08] bg-gradient-to-b from-white/95 to-white/85 backdrop-blur-3xl dark:border-white/[0.12] dark:from-[#1c1c1e]/95 dark:to-[#1c1c1e]/90 lg:block"
      style={{ width: `${sidebarWidth}px` }}
      initial={{ x: -100, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{
        type: "spring",
        damping: 28,
        stiffness: 180,
      }}
    >
      <div className="relative h-full">
        <div className={`flex h-full flex-col ${isCompact ? 'px-4 py-5' : 'px-5 py-6'}`}>
          {/* Title */}
          <div className="mb-5">
            {!isIconOnly ? (
              <>
                <h2 className="text-[22px] tracking-tight text-[#1D1D1F] dark:text-white max-w-full truncate" style={{ fontWeight: 700, letterSpacing: '-0.02em' }}>
                  Workspace
                </h2>
                <p className="mt-1 text-[13px] text-[#86868B] dark:text-[#98989D] max-w-full truncate" style={{ fontWeight: 400 }}>
                  Pick your flow & category
                </p>
              </>
            ) : (
              <span className="sr-only">Workspace</span>
            )}
          </div>

          {/* Add Record Button */}
          {appMode === 'record' && onAddRecord && (
            <motion.button
              data-tour-id="tour-sidebar-add"
              onClick={onAddRecord}
              className={`group relative mb-6 overflow-hidden flex w-full min-w-0 items-center justify-center rounded-[16px] bg-[#007AFF] shadow-ios-lg dark:shadow-ios-xl ${
                isUltraCompact ? 'px-2 py-3' : isIconOnly ? 'px-3.5 py-3.5' : 'px-5 py-4'
              } ${isIconOnly ? 'gap-0' : 'gap-2.5'}`}
              whileHover={{ scale: 1.02, y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{
                type: "spring",
                damping: 20,
                stiffness: 400,
              }}
            >
              <motion.div
                className="absolute inset-0 rounded-[16px] bg-gradient-to-tr from-[#007AFF] via-[#0A84FF] to-[#5AC8FA] opacity-0 group-hover:opacity-100"
                transition={{ duration: 0.18 }}
              />

              <Plus className="relative z-10 h-5 w-5 text-white" strokeWidth={2.5} />
              {!isIconOnly ? (
                <span className="relative z-10 text-[15px] leading-tight tracking-tight text-white truncate" style={{ fontWeight: 600 }}>
                  Add New Record
                </span>
              ) : (
                <span className="sr-only">Add New Record</span>
              )}
            </motion.button>
          )}

          <div className={`flex-1 ${isCompact ? 'space-y-1.5' : 'space-y-2'}`}>
            {tabs.map((tab) => {
              const { Icon } = tab;
              const isActive = activeTab === tab.id;
              const spacingClasses = isUltraCompact
                ? 'justify-center px-1.5 py-2'
                : isIconOnly
                  ? 'gap-1.5 px-2 py-2.5'
                  : isCompact
                  ? 'gap-3 px-3.5 py-3 text-left'
                  : 'gap-3.5 px-4 py-3.5 text-left';
              const iconWrapperClasses = isUltraCompact ? 'h-8 w-8' : isIconOnly ? 'h-10 w-10' : 'h-9 w-9';
              // Ensure labels remain visible at MIN_WIDTH: switch to small/truncate instead of hiding.
              const labelBase = sidebarWidth <= MIN_WIDTH
                ? 'block text-[13px] font-medium tracking-tight transition-colors duration-150 whitespace-nowrap truncate overflow-hidden'
                : 'block text-[15px] font-medium tracking-tight transition-colors duration-150 whitespace-nowrap text-ellipsis overflow-hidden';
              const labelClasses = `${labelBase} ${isActive ? 'font-semibold text-white' : 'text-[#1D1D1F] dark:text-white/90'}`;

              return (
                <motion.button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`group relative flex w-full min-w-0 items-center rounded-[14px] transition-all duration-200 ${
                    spacingClasses
                  } ${
                    isActive
                      ? ''
                      : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                  whileHover={!isActive ? { scale: 1.015, x: 3 } : {}}
                  whileTap={{ scale: 0.985 }}
                  transition={{
                    type: "spring",
                    damping: 25,
                    stiffness: 400,
                  }}
                >
                  {isActive && (
                    <motion.div
                      layoutId={isResizing ? undefined : 'desktopTabSwitcher'}
                      className="absolute inset-0 rounded-[14px]"
                      style={{
                        background: `linear-gradient(135deg, ${tab.color}f5, ${tab.color}cc)`,
                        boxShadow: `0 4px 18px -2px ${tab.color}50, 0 2px 8px -2px ${tab.color}70`,
                      }}
                      transition={isResizing ? { duration: 0 } : { type: 'spring', damping: 24, stiffness: 280 }}
                    />
                  )}

                  <div className={`relative z-10 flex items-center justify-center ${iconWrapperClasses}`}>
                    <motion.div
                      animate={{
                        scale: isActive ? [1, 1.15, 1] : 1,
                      }}
                      transition={{
                        duration: 0.4,
                        ease: [0.34, 1.56, 0.64, 1],
                      }}
                    >
                      <Icon
                        className={`h-5 w-5 transition-colors duration-200 ${
                          isActive
                            ? 'text-white drop-shadow-sm'
                            : 'text-[#86868B] dark:text-[#98989D]'
                        }`}
                        strokeWidth={isActive ? 2.5 : 2}
                      />
                    </motion.div>
                  </div>

                    <div className="relative z-10 flex-1 min-w-0 overflow-hidden">
                      {!isIconOnly ? (
                        <span className={`${labelClasses} truncate`}> 
                          {tab.label}
                        </span>
                      ) : (
                        <span className="sr-only">{tab.label}</span>
                      )}
                    </div>

                  {isActive && (
                    <motion.div
                      className="relative z-10"
                      initial={{ opacity: 0, x: -5 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <svg
                        className="h-4 w-4 text-white/80"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={3}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                    </motion.div>
                  )}

                  {!isActive && (
                    <motion.div
                      className="absolute right-4 h-1.5 w-1.5 rounded-full opacity-0 transition-opacity group-hover:opacity-60"
                      style={{ backgroundColor: tab.color }}
                    />
                  )}
                </motion.button>
              );
            })}
          </div>

        </div>

        <button
          type="button"
          aria-label="Resize sidebar"
          onMouseDown={startResize}
          className="absolute right-0 top-0 hidden h-full w-2 cursor-col-resize bg-transparent lg:block"
        >
        </button>
      </div>
    </motion.aside>
  );
};

export default DesktopSidebar;

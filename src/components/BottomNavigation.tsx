import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RecordType } from '../types';
import { triggerSelectionHaptic } from '../utils/haptics';

interface BottomNavigationProps {
  activeTab: RecordType;
  onTabChange: (tab: RecordType) => void;
  isHidden?: boolean;
  keyboardHeight?: number;
  hideReason?: 'keyboard' | 'overlay' | 'boot' | 'none';
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({
  activeTab,
  onTabChange,
  isHidden = false,
  keyboardHeight = 0,
  hideReason = 'none',
}) => {
  const tabs = [
    { id: 'insurance' as RecordType, label: 'Insurance', icon: ShieldIcon },
    { id: 'puc' as RecordType, label: 'PUC', icon: CheckCircleIcon },
    { id: 'fitness' as RecordType, label: 'Fitness', icon: HeartIcon },
    { id: 'registration' as RecordType, label: 'Registration', icon: DocumentIcon },
    { id: 'pending' as RecordType, label: 'Pending', icon: ClockIcon },
  ];
  const keyboardLift = keyboardHeight > 0 ? keyboardHeight + 12 : 0;

  if (isHidden && hideReason === 'keyboard') {
    return null;
  }

  return (
    <AnimatePresence initial={false}>
      {!isHidden && (
        <motion.nav
          key="bottom-nav"
          className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-3"
          initial={{ y: 90, opacity: 0, scale: 0.94 }}
          animate={{ y: -keyboardLift, opacity: 1, scale: 1 }}
          exit={{ y: 90, opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.28, ease: [0.22, 0.61, 0.36, 1], y: { type: 'spring', damping: 26, stiffness: 320, mass: 0.8 } }}
          aria-hidden={false}
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}
        >
          <div
            className="pointer-events-auto relative flex w-full max-w-[380px] items-center justify-between rounded-[26px] border border-black/12 bg-white/85 px-1 py-1 shadow-[0_14px_32px_-18px_rgba(0,0,0,0.32)] backdrop-blur-3xl transition-colors duration-300 dark:border-white/12 dark:bg-[#131319]/90"
          >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <motion.button
              key={tab.id}
              onClick={() => {
                if (!isActive) {
                  void triggerSelectionHaptic();
                }
                onTabChange(tab.id);
              }}
              style={{ WebkitTapHighlightColor: 'transparent' }}
              className={`relative flex min-w-[56px] flex-1 flex-col items-center gap-0.5 rounded-[20px] px-2.5 py-1.5 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ios-blue/70 active:scale-95 ${
                isActive
                  ? 'bg-ios-blue/95 text-white dark:bg-[#315FFF] active:bg-ios-blue/90 dark:active:bg-[#274EE5]'
                  : 'bg-transparent active:bg-white/55 dark:active:bg-white/12'
              }`}
              aria-current={isActive}
              whileTap={{ scale: 0.9 }}
              whileHover={!isActive ? { scale: 1.04 } : undefined}
            >
              <Icon
                className={`relative z-10 transition-all duration-200 ${
                  isActive
                    ? 'h-[20px] w-[20px] text-white'
                    : 'h-[18px] w-[18px] text-ios-gray-500 dark:text-white/65'
                }`}
              />
              <span
                className={`relative z-10 text-[10px] tracking-[0.02em] transition-colors duration-200 ${
                  isActive
                    ? 'font-semibold text-white'
                    : 'font-medium text-ios-gray-600 dark:text-white/65'
                }`}
              >
                {tab.label}
              </span>
            </motion.button>
          );
        })}
      </div>
        </motion.nav>
      )}
    </AnimatePresence>
  );
};

// iOS-style Icons
const ShieldIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
  </svg>
);

const CheckCircleIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const HeartIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
  </svg>
);

const DocumentIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
  </svg>
);

const ClockIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

export default BottomNavigation;

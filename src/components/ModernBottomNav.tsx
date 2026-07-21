import React from 'react';
import { motion } from 'motion/react';
import { Shield, FileText, Activity, FileCheck, Clock } from 'lucide-react';
import { RecordType } from '../types';

interface ModernBottomNavProps {
  activeTab: RecordType;
  onTabChange: (tab: RecordType) => void;
  isHidden?: boolean;
  keyboardHeight?: number;
}

const TAB_CONFIG: Record<RecordType, { icon: React.FC<{ className?: string }>; label: string }> = {
  insurance: { icon: Shield, label: 'Insurance' },
  puc: { icon: FileText, label: 'PUC' },
  fitness: { icon: Activity, label: 'Fitness' },
  registration: { icon: FileCheck, label: 'Registration' },
  pending: { icon: Clock, label: 'Pending' },
};

const ModernBottomNav: React.FC<ModernBottomNavProps> = ({
  activeTab,
  onTabChange,
  isHidden = false,
  keyboardHeight = 0,
}) => {
  const tabs: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];

  return (
    <motion.nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-black/5 bg-white/80 backdrop-blur-2xl dark:border-white/10 dark:bg-[#1c1c1e]/90"
      initial={{ y: 0 }}
      animate={{
        y: isHidden ? 100 : 0,
        opacity: isHidden ? 0 : 1,
      }}
      transition={{
        type: 'spring',
        stiffness: 300,
        damping: 30,
      }}
      style={{
        paddingBottom: `max(env(safe-area-inset-bottom, 0px), ${keyboardHeight}px)`,
      }}
    >
      <div className="flex items-center justify-around px-2 pt-2 pb-1">
        {tabs.map((tab) => {
          const config = TAB_CONFIG[tab];
          const Icon = config.icon;
          const isActive = activeTab === tab;

          return (
            <button
              key={tab}
              onClick={() => onTabChange(tab)}
              className="relative flex flex-col items-center justify-center gap-1 px-4 py-2 transition-transform duration-200 active:scale-95"
              aria-label={config.label}
              aria-current={isActive ? 'page' : undefined}
            >
              {/* Active indicator background */}
              {isActive && (
                <motion.div
                  layoutId="active-tab-bg"
                  className="absolute inset-0 rounded-[14px] bg-black/8 dark:bg-white/12"
                  transition={{
                    type: 'spring',
                    stiffness: 380,
                    damping: 30,
                  }}
                />
              )}

              {/* Icon */}
              <div className="relative">
                <Icon
                  className={`h-[22px] w-[22px] transition-colors duration-200 ${
                    isActive
                      ? 'text-[#007AFF] dark:text-[#0A84FF]'
                      : 'text-[#8E8E93] dark:text-[#98989D]'
                  }`}
                />
              </div>

              {/* Label */}
              <span
                className={`relative text-[10px] font-medium tracking-tight transition-colors duration-200 ${
                  isActive
                    ? 'text-[#007AFF] dark:text-[#0A84FF]'
                    : 'text-[#8E8E93] dark:text-[#98989D]'
                }`}
                style={{ fontVariationSettings: "'wdth' 100" }}
              >
                {config.label}
              </span>
            </button>
          );
        })}
      </div>
    </motion.nav>
  );
};

export default ModernBottomNav;

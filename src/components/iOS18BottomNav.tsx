import { motion } from 'motion/react';
import { Shield, FileText, Activity, FileCheck, Clock, type LucideIcon } from 'lucide-react';
import { RecordType } from '../types';
import { triggerSelectionHaptic } from '../utils/haptics';

interface iOS18BottomNavProps {
  activeTab: RecordType;
  onTabChange: (tab: RecordType) => void;
  isHidden?: boolean;
}

const TAB_CONFIG: Record<RecordType, { icon: LucideIcon; label: string }> = {
  insurance: { icon: Shield, label: 'Insurance' },
  puc: { icon: FileText, label: 'PUC' },
  fitness: { icon: Activity, label: 'Fitness' },
  registration: { icon: FileCheck, label: 'Registration' },
  pending: { icon: Clock, label: 'Pending' },
};

const IOS18BottomNav = ({
  activeTab,
  onTabChange,
  isHidden = false,
}: iOS18BottomNavProps) => {
  const tabs: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];

  const handleTabClick = (tab: RecordType) => {
    if (activeTab !== tab) {
      void triggerSelectionHaptic();
      onTabChange(tab);
    }
  };

  return (
    <motion.nav
      data-tour-id="tour-bottom-nav"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden"
      initial={{ y: 0 }}
      animate={{
        y: isHidden ? 120 : 0,
        opacity: isHidden ? 0 : 1,
      }}
      transition={{
        type: 'spring',
        stiffness: 380,
        damping: 38,
        mass: 0.85,
      }}
      style={{
        paddingBottom: `env(safe-area-inset-bottom, 0px)`,
      }}
    >
      {/* iOS 18 Translucent Background */}
      <div className="relative">
        {/* Backdrop blur layer */}
        <div className="absolute inset-0 bg-white/80 backdrop-blur-3xl backdrop-saturate-[1.8] dark:bg-[#1c1c1e]/90" />
        
        {/* Separator line */}
        <div className="absolute left-0 right-0 top-0 h-px bg-gradient-to-r from-transparent via-black/[0.08] to-transparent dark:via-white/[0.12]" />

        {/* Content */}
        <div className="relative px-2 pt-1 pb-0.5">
          <div className="flex items-end justify-around">
            {tabs.map((tab) => {
              const config = TAB_CONFIG[tab];
              const Icon = config.icon;
              const isActive = activeTab === tab;

              return (
                <button
                  key={tab}
                  onClick={() => handleTabClick(tab)}
                  className="group relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-3 min-w-[64px] flex-1"
                  aria-label={config.label}
                  aria-current={isActive ? 'page' : undefined}
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  {/* Icon Container */}
                  <div className="relative flex items-center justify-center h-[30px]">
                    <motion.div
                      animate={{
                        scale: isActive ? 1 : 1,
                        y: isActive ? -2 : 0,
                      }}
                      transition={{
                        type: 'spring',
                        stiffness: 400,
                        damping: 25,
                        mass: 0.5,
                      }}
                      className="relative"
                    >
                      {/* iOS 18 Active Background Pill */}
                      {isActive && (
                        <motion.div
                          layoutId="ios18-active-bg"
                          className="absolute inset-0 -inset-x-4 -inset-y-1.5 rounded-full bg-[#007AFF]/10 dark:bg-[#0A84FF]/15"
                          transition={{
                            type: 'spring',
                            stiffness: 400,
                            damping: 30,
                            mass: 0.6,
                          }}
                        />
                      )}

                      {/* Icon */}
                      <Icon
                        className={`relative z-10 h-[26px] w-[26px] transition-all duration-200 ${
                          isActive
                            ? 'text-[#007AFF] dark:text-[#0A84FF]'
                            : 'text-[#8E8E93] dark:text-[#98989D]'
                        }`}
                        strokeWidth={isActive ? 2.5 : 2}
                      />
                    </motion.div>
                  </div>

                  {/* Label */}
                  <motion.span
                    animate={{
                      opacity: isActive ? 1 : 0.85,
                      scale: isActive ? 1 : 0.96,
                    }}
                    transition={{
                      duration: 0.2,
                      ease: 'easeOut',
                    }}
                    className={`relative text-[11px] tracking-tight transition-colors duration-200 ${
                      isActive
                        ? 'font-semibold text-[#007AFF] dark:text-[#0A84FF]'
                        : 'font-medium text-[#8E8E93] dark:text-[#98989D]'
                    }`}
                    style={{ 
                      fontVariationSettings: "'wdth' 100",
                      letterSpacing: '-0.01em',
                    }}
                  >
                    {config.label}
                  </motion.span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </motion.nav>
  );
};

export default IOS18BottomNav;

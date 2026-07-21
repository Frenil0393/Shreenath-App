import React from 'react';
import { motion } from 'motion/react';
import { Shield, CheckCircle, Heart, FileText, Clock } from 'lucide-react';
import { RecordType } from '../types';
import { triggerSelectionHaptic } from '../utils/haptics';

interface LiquidGlassNavBarProps {
  activeTab: RecordType;
  onTabChange: (tab: RecordType) => void;
  isHidden?: boolean;
  keyboardHeight?: number;
}

// Liquid glass background components (preserved from Figma)
function Mask() {
  return (
    <div className="absolute bg-white inset-[-50px]" data-name="Mask">
      <div className="absolute bg-black inset-[76px] rounded-[1000px]" data-name="Shape" />
    </div>
  );
}

function Blur() {
  return <div className="absolute backdrop-blur-[20px] backdrop-filter bg-[rgba(0,0,0,0.04)] blur-[10px] filter inset-[28px_26px_24px_26px] mix-blend-hard-light rounded-[1000px]" data-name="Blur" />;
}

function Blur1() {
  return (
    <div className="absolute inset-[-26px] opacity-[0.67]" data-name="Blur">
      <Mask />
      <Blur />
    </div>
  );
}

function Fill() {
  return (
    <div className="absolute inset-0 rounded-[296px]" data-name="Fill">
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-[296px]">
        <div className="absolute bg-[#333333] dark:bg-[#1a1a1a] inset-0 mix-blend-color-dodge dark:mix-blend-normal rounded-[296px]" />
        <div className="absolute inset-0 rounded-[296px]" style={{ backgroundImage: "linear-gradient(90deg, rgb(247, 247, 247) 0%, rgb(247, 247, 247) 100%), linear-gradient(90deg, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0.5) 100%)" }} />
      </div>
    </div>
  );
}

function GlassEffect() {
  return <div className="absolute bg-[rgba(0,0,0,0)] inset-0 rounded-[296px]" data-name="Glass Effect" />;
}

function Bg() {
  return (
    <div className="absolute inset-[-4px]" data-name="BG">
      <Blur1 />
      <Fill />
      <GlassEffect />
    </div>
  );
}

const LiquidGlassNavBar: React.FC<LiquidGlassNavBarProps> = ({
  activeTab,
  onTabChange,
  isHidden = false,
  keyboardHeight = 0,
}) => {
  const tabs = [
    { id: 'insurance' as RecordType, label: 'Insurance', Icon: Shield },
    { id: 'puc' as RecordType, label: 'PUC', Icon: CheckCircle },
    { id: 'fitness' as RecordType, label: 'Fitness', Icon: Heart },
    { id: 'registration' as RecordType, label: 'Registration', Icon: FileText },
    { id: 'pending' as RecordType, label: 'Pending', Icon: Clock },
  ];

  const keyboardLift = keyboardHeight > 0 ? keyboardHeight + 12 : 0;

  if (isHidden) {
    return null;
  }

  return (
    <motion.nav
      className="pointer-events-none fixed inset-x-0 z-50 flex justify-center lg:hidden"
      initial={{ y: 100, opacity: 0, scale: 0.9 }}
      animate={{ y: -keyboardLift, opacity: 1, scale: 1 }}
      exit={{ y: 100, opacity: 0, scale: 0.85 }}
      transition={{
        type: 'spring',
        damping: 28,
        stiffness: 360,
        mass: 0.7,
        opacity: { duration: 0.3 },
      }}
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}
    >
      <div className="relative w-full max-w-[380px] px-[25px]">
        {/* Liquid Glass Container */}
        <div className="pointer-events-auto relative h-[68px]">
          <div className="basis-0 box-border content-stretch flex grow items-start justify-center min-h-px min-w-px pl-0 pr-[5.5px] py-0 relative shrink-0 h-full">
            {/* Background with liquid glass effect */}
            <Bg />

            {/* Tab Buttons */}
            {tabs.map((tab) => {
              const { Icon } = tab;
              const isActive = activeTab === tab.id;

              return (
                <div
                  key={tab.id}
                  className="basis-0 grow min-h-px min-w-px mr-[-5.5px] relative shrink-0"
                >
                  <div className="flex flex-col items-center justify-center size-full">
                    <motion.button
                      onClick={() => {
                        if (!isActive) {
                          void triggerSelectionHaptic();
                        }
                        onTabChange(tab.id);
                      }}
                      className="box-border content-stretch flex flex-col gap-px items-center justify-center pb-[7px] pt-[6px] px-[8px] relative w-full"
                      whileTap={{ scale: 0.92 }}
                      style={{ WebkitTapHighlightColor: 'transparent' }}
                    >
                      {/* Selection background */}
                      <motion.div
                        className="absolute bg-[#121212] dark:bg-[#2c2c2e] bottom-0 left-0 right-[0.2px] rounded-[100px] top-0"
                        initial={false}
                        animate={{
                          opacity: isActive ? 1 : 0,
                          scale: isActive ? 1 : 0.85,
                        }}
                        transition={{
                          type: 'spring',
                          damping: 20,
                          stiffness: 300,
                          mass: 0.5,
                        }}
                      />

                      {/* Icon */}
                      <motion.div
                        className="relative z-10 flex items-center justify-center"
                        animate={{
                          scale: isActive ? 1.08 : 1,
                        }}
                        transition={{
                          type: 'spring',
                          damping: 18,
                          stiffness: 280,
                        }}
                      >
                        <Icon
                          className={`transition-colors duration-200 ${
                            isActive
                              ? 'text-[#5cb8ff] dark:text-[#0A84FF] h-[18px] w-[18px]'
                              : 'text-[#bfbfbf] dark:text-[#8E8E93] h-[17px] w-[17px]'
                          }`}
                          strokeWidth={isActive ? 2.5 : 2}
                        />
                      </motion.div>

                      {/* Label */}
                      <motion.p
                        className={`relative z-10 text-[10px] text-center tracking-[-0.1px] ${
                          isActive
                            ? "font-['SF_Pro:Semibold',sans-serif] font-[590] text-[#5cb8ff] dark:text-[#0A84FF]"
                            : "font-['SF_Pro:Medium',sans-serif] font-[510] text-[#bfbfbf] dark:text-[#8E8E93]"
                        }`}
                        style={{ fontVariationSettings: "'wdth' 100" }}
                        animate={{
                          opacity: isActive ? 1 : 0.75,
                        }}
                        transition={{ duration: 0.2 }}
                      >
                        {tab.label}
                      </motion.p>
                    </motion.button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </motion.nav>
  );
};

export default LiquidGlassNavBar;

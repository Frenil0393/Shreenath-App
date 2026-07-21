import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useState } from 'react';
import { triggerSoftHaptic } from '../utils/haptics';

interface AppLoaderProps {
  isVisible: boolean;
  message?: string;
}

const AUTO_HIDE_DURATION = 2200;

const AppLoader: React.FC<AppLoaderProps> = ({ isVisible, message = 'Preparing app...' }) => {
  const spinnerSegments = useMemo(() => Array.from({ length: 12 }), []);
  const [showOverlay, setShowOverlay] = useState(isVisible);
  useEffect(() => {
    if (!isVisible) {
      return;
    }

    triggerSoftHaptic().catch(() => undefined);
  }, [isVisible]);

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | undefined;

    if (isVisible) {
      setShowOverlay(true);
      hideTimer = setTimeout(() => setShowOverlay(false), AUTO_HIDE_DURATION);
    } else {
      hideTimer = setTimeout(() => setShowOverlay(false), 0);
    }

    return () => {
      if (hideTimer) {
        clearTimeout(hideTimer);
      }
    };
  }, [isVisible]);

  return (
    <AnimatePresence>
      {showOverlay && (
        <motion.div
          key="app-loader"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-[#f4f4f6] px-6 dark:bg-[#050507]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.02 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        >
          <motion.div
            className="flex w-full max-w-xs flex-col items-center gap-5 rounded-[26px] border border-black/5 bg-white/90 px-6 py-7 text-center shadow-ios-lg dark:border-white/10 dark:bg-[#0b0b11]/95"
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="ios-spinner" role="status" aria-label="Loading">
              {spinnerSegments.map((_, index) => (
                <span
                  key={index}
                  className="ios-spinner-line"
                  style={{
                    transform: `translate(-50%, -50%) rotate(${index * 30}deg) translateY(-12px)`,
                    animationDelay: `${-index * (1 / spinnerSegments.length)}s`,
                  }}
                />
              ))}
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-semibold tracking-[0.2em] text-[#4c4c50] dark:text-[#d0d0d6]">
                Loading...
              </span>
              <span className="text-sm text-[#7b7b80] dark:text-[#b3b3bb]">{message}</span>
            </div>

            <div className="ios-progress-track" aria-hidden="true">
              <div className="ios-progress-fill" />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default AppLoader;

import { AnimatePresence, motion } from 'motion/react';
import IosSpinner from './icons/IosSpinner';

export default function AppLoader({
  isVisible,
  message = 'Opening workspace…',
}: {
  isVisible: boolean;
  message?: string;
}) {
  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          className="app-startup"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <IosSpinner size={32} className="text-[#007aff] dark:text-[#0a84ff]" />
          <span>{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

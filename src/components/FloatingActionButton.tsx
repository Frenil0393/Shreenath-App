import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Plus } from 'lucide-react';
import { triggerSoftHaptic, ImpactStyle } from '../utils/haptics';

interface FloatingActionButtonProps {
  onClick: () => void;
  isHidden?: boolean;
}

const FloatingActionButton: React.FC<FloatingActionButtonProps> = ({
  onClick,
  isHidden = false,
}) => {
  const getIsDesktopLayout = () => {
    if (typeof window === 'undefined') {
      return false;
    }
    return window.matchMedia('(min-width: 1024px)').matches;
  };

  const [isDesktopLayout, setIsDesktopLayout] = useState(getIsDesktopLayout);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleChange = (event: MediaQueryListEvent) => {
      setIsDesktopLayout(event.matches);
    };

    mediaQuery.addEventListener('change', handleChange);

    // Ensure we sync once on mount in case matchMedia was unavailable during state init
    setIsDesktopLayout(mediaQuery.matches);

    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

  if (isHidden) {
    return null;
  }

  const handleClick = () => {
    void triggerSoftHaptic(ImpactStyle.Medium);
    onClick();
  };

  const { buttonSize, buttonBottom, buttonRight } = useMemo(() => {
    if (isDesktopLayout) {
      return {
        buttonSize: 76,
        buttonBottom: 32,
        buttonRight: 32,
      };
    }

    return {
      buttonSize: 60,
      buttonBottom: 'calc(env(safe-area-inset-bottom, 0px) + 100px)',
      buttonRight: 'calc(env(safe-area-inset-right, 0px) + 20px)',
    };
  }, [isDesktopLayout]);

  return (
    <motion.button
      data-tour-id="tour-fab"
      onClick={handleClick}
      className="fixed z-40 flex items-center justify-center rounded-full shadow-ios-xl backdrop-blur-xl"
      style={{
        bottom: buttonBottom,
        right: buttonRight,
        width: buttonSize,
        height: buttonSize,
        background: 'linear-gradient(135deg, #0a84ff 0%, #007aff 100%)',
        boxShadow: '0 24px 48px rgba(8, 10, 24, 0.4)',
        WebkitTapHighlightColor: 'transparent',
      }}
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0, opacity: 0 }}
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.92 }}
      transition={{
        type: 'spring',
        damping: 20,
        stiffness: 400,
        mass: 0.8,
      }}
      aria-label="Add New Record"
    >
      {/* Subtle pulse effect */}
      <motion.div
        className="absolute inset-0 rounded-full bg-white/10"
        animate={{
          scale: [1, 1.15, 1],
          opacity: [0.3, 0, 0.3],
        }}
        transition={{
          duration: 2.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Icon - Static, no rotation */}
      <Plus className="relative z-10 h-7 w-7 text-white" strokeWidth={2.5} />

      {/* Glow effect */}
      <div
        className="absolute inset-0 rounded-full opacity-40 blur-xl"
        style={{
          background: 'linear-gradient(135deg, #0a84ff 0%, #007aff 100%)',
        }}
      />
    </motion.button>
  );
};

export default FloatingActionButton;

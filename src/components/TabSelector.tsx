import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AppMode } from '../types';
import '../styles/tabselector-legacy-font.css';

type SegmentedColorMode = 'IC-light' | 'IC-dark';

const getColorModeFromDocument = (): SegmentedColorMode => {
  if (typeof document === 'undefined') {
    return 'IC-light';
  }

  const current = document.documentElement.dataset.colorsMode;
  return current === 'dark' ? 'IC-dark' : 'IC-light';
};

interface TabSelectorProps {
  activeMode: AppMode;
  onModeChange: (mode: AppMode) => void;
  variant?: 'stacked' | 'inline';
  wrapperClassName?: string;
  containerClassName?: string;
  ariaLabel?: string;
  useLegacyFont?: boolean;
  layoutId?: string;
}

const SEGMENTS: Array<{ id: AppMode; label: string; ariaControls: string }> = [
  { id: 'instant', label: 'Instant Message', ariaControls: 'instant-panel' },
  { id: 'record', label: 'Client Record', ariaControls: 'record-panel' },
];

const TabSelector: React.FC<TabSelectorProps> = ({
  activeMode,
  onModeChange,
  variant = 'stacked',
  wrapperClassName,
  containerClassName = 'segmented-control-container lg:w-auto lg:min-w-[420px]',
  ariaLabel = 'Switch between instant messaging and client record modes',
  useLegacyFont = true,
  layoutId = 'segmented-control-indicator',
}) => {
  const [colorMode, setColorMode] = useState<SegmentedColorMode>(() => getColorModeFromDocument());

  useEffect(() => {
    if (typeof document === 'undefined') {
      return undefined;
    }

    const root = document.documentElement;
    const updateColorMode = () => {
      setColorMode(getColorModeFromDocument());
    };

    updateColorMode();

    const observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes' && mutation.attributeName === 'data-colors-mode') {
          updateColorMode();
          break;
        }
      }
    });

    observer.observe(root, { attributes: true, attributeFilter: ['data-colors-mode'] });

    return () => observer.disconnect();
  }, []);

  const baseWrapperClass = variant === 'inline'
    ? 'flex justify-center'
    : 'px-4 pb-2 lg:flex lg:justify-center lg:pt-2';
  const wrapperClasses = [baseWrapperClass, wrapperClassName].filter(Boolean).join(' ');
  const containerClasses = [containerClassName].filter(Boolean).join(' ');

  return (
    <div className={wrapperClasses}>
      <div
        className={containerClasses}
        role="tablist"
        aria-label={ariaLabel}
        data-colors-mode={colorMode}
      >
        {SEGMENTS.map(segment => {
          const isActive = activeMode === segment.id;

          return (
            <button
              key={segment.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={segment.ariaControls}
              onClick={() => !isActive && onModeChange(segment.id)}
              className="segmented-control-tab"
            >
              {isActive && (
                <motion.span
                  layoutId={layoutId}
                  transition={{ type: 'spring', stiffness: 500, damping: 40, mass: 0.8 }}
                  className="segmented-control-indicator"
                />
              )}

              <span
                className={[
                  'segmented-control-label',
                  isActive ? 'segmented-control-label-active' : '',
                  useLegacyFont ? 'legacy-tabselector-font' : '',
                ].filter(Boolean).join(' ')}
              >
                {segment.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default TabSelector;

import { Check, ChevronDown } from 'lucide-react';
import type { MutableRefObject } from 'react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';

type ButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'value' | 'onChange'>;

export interface IosSelectOption {
  value: string;
  label: string;
  description?: string;
}

interface IosSelectProps extends ButtonProps {
  value: string;
  onChange: (nextValue: string) => void;
  options: IosSelectOption[];
  placeholder?: string;
  title?: string;
}

const IosSelect = forwardRef<HTMLButtonElement, IosSelectProps>(function IosSelect(
  { value, onChange, options, placeholder = 'Select', title = 'Select Option', className, disabled, ...buttonProps },
  forwardedRef,
) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const closeSelect = useCallback(() => {
    setIsOpen(false);
    requestAnimationFrame(() => buttonRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') {
      return;
    }

    const { body, documentElement } = document;
    const previousBodyOverflow = body.style.overflow;
    const previousHtmlOverflow = documentElement.style.overflow;
    const previousBodyTouchAction = body.style.touchAction;

    body.style.overflow = 'hidden';
    documentElement.style.overflow = 'hidden';
    body.style.touchAction = 'none';

    return () => {
      body.style.overflow = previousBodyOverflow;
      documentElement.style.overflow = previousHtmlOverflow;
      body.style.touchAction = previousBodyTouchAction;
    };
  }, [isOpen]);

  const assignButtonRef = useCallback(
    (node: HTMLButtonElement | null) => {
      buttonRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        (forwardedRef as MutableRefObject<HTMLButtonElement | null>).current = node;
      }
    },
    [forwardedRef],
  );

  const currentOption = useMemo(() => options.find(option => option.value === value), [options, value]);
  const isPlaceholderSelected = useMemo(() => {
    if (value === '' || value == null) {
      return true;
    }
    if (!currentOption) {
      return true;
    }
    return currentOption.value === '';
  }, [currentOption, value]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeSelect();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, closeSelect]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleBackButton = (event?: Event) => {
      event?.preventDefault?.();
      closeSelect();
    };

    document.addEventListener('backbutton', handleBackButton as EventListener);

    let nativeListener: PluginListenerHandle | undefined;
    if (Capacitor?.isNativePlatform?.()) {
      CapacitorApp.addListener('backButton', () => handleBackButton())
        .then(listener => {
          nativeListener = listener;
        })
        .catch(() => {
          nativeListener = undefined;
        });
    }

    return () => {
      document.removeEventListener('backbutton', handleBackButton as EventListener);
      nativeListener?.remove?.();
    };
  }, [isOpen, closeSelect]);

  const handleToggle = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      if (disabled) {
        return;
      }
      if (buttonProps.onClick) {
        buttonProps.onClick(event);
      }
      if (event.defaultPrevented) {
        return;
      }
      setIsOpen(prev => !prev);
    },
    [disabled, buttonProps],
  );

  const handleSelect = useCallback(
    (nextValue: string) => {
      onChange(nextValue);
      closeSelect();
    },
    [onChange, closeSelect],
  );

  const selectInputBase =
    'h-10 rounded-[12px] border border-ios-gray-300 bg-white/80 px-3 py-2 text-[15px] font-medium text-ios-gray-900 shadow-ios-sm backdrop-blur-xl placeholder:text-ios-gray-500 dark:border-[#38383d] dark:bg-[#1c1c1e]/80 dark:text-white dark:placeholder:text-ios-gray-400 ios-focus-ring';

  const buttonClasses = `${selectInputBase} group flex w-full items-center justify-between gap-3 text-left leading-[1.2] transition-all duration-200 ${
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer active:scale-[0.98]'
  } ${className ?? ''}`;

  const valueLabel = isPlaceholderSelected ? placeholder : currentOption?.label ?? placeholder;
  const valueClasses = isPlaceholderSelected
    ? 'text-ios-gray-500 dark:text-ios-gray-400'
    : 'text-ios-gray-900 dark:text-white';

  const overlay = useMemo(() => {
    if (typeof document === 'undefined') {
      return null;
    }

    return createPortal(
      <AnimatePresence initial={false} mode="wait">
        {isOpen && (
          <motion.div
            key="ios-select-overlay"
            className="fixed inset-0 z-[140] flex items-center justify-center px-4 py-10 bg-black/25 backdrop-blur-[2px] dark:bg-black/55"
            role="presentation"
            onPointerDown={event => {
              event.stopPropagation();
              if (event.target === event.currentTarget) {
                event.preventDefault();
                closeSelect();
              }
            }}
            onTouchMove={event => {
              if (event.target === event.currentTarget) {
                event.preventDefault();
              }
            }}
            onWheel={event => {
              if (event.target === event.currentTarget) {
                event.preventDefault();
              }
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.17, 0.55, 0.35, 1] }}
          >
            <motion.div
              className="w-full max-w-[320px] rounded-[22px] border border-black/5 bg-white p-3.5 shadow-[0_28px_64px_-24px_rgba(0,0,0,0.45)] backdrop-blur-2xl dark:border-white/12 dark:bg-[#1b1b20] dark:shadow-[0_36px_88px_-30px_rgba(0,0,0,0.9)]"
              role="dialog"
              aria-modal="true"
              onPointerDown={event => event.stopPropagation()}
              onTouchMove={event => event.stopPropagation()}
              onWheel={event => event.stopPropagation()}
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            >
              <div
                className="mb-2 flex items-center justify-between text-[14px] font-semibold text-gray-500 dark:text-white/60"
                style={{ fontFamily: 'SF Pro Text, -apple-system, BlinkMacSystemFont, "Inter", sans-serif', letterSpacing: '0.04em' }}
              >
                <span>{title}</span>
                <button
                  type="button"
                  className="rounded-full px-3 py-1 text-[12px] font-semibold text-ios-blue transition hover:bg-ios-blue/10 dark:hover:bg-ios-blue/15"
                  onClick={closeSelect}
                >
                  Cancel
                </button>
              </div>
              <div className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
                {options.map(option => {
                  const isSelected = option.value === value;
                  return (
                    <motion.button
                      key={option.value}
                      type="button"
                      className={`flex w-full items-center justify-between gap-3 rounded-[16px] px-4 py-3 text-left transition-all duration-150 ${
                        isSelected
                          ? 'bg-[#0A84FF]/10 text-ios-blue shadow-[0_8px_24px_-18px_rgba(10,132,255,0.8)]'
                          : 'text-gray-900 hover:bg-black/5 active:scale-[0.97] dark:text-white dark:hover:bg-white/10'
                      }`}
                      onClick={() => handleSelect(option.value)}
                      whileTap={{ scale: 0.96 }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-semibold">
                          {option.label}
                        </div>
                        {option.description && (
                          <div className="mt-0.5 truncate text-[12px] font-medium text-gray-400 dark:text-white/55">
                            {option.description}
                          </div>
                        )}
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-ios-blue" strokeWidth={2.5} />}
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
    );
  }, [isOpen, closeSelect, options, value, handleSelect, title]);

  return (
    <div className="relative">
      <button
        {...buttonProps}
        ref={assignButtonRef}
        type="button"
        className={buttonClasses}
        onClick={handleToggle}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <div className="flex-1 text-left">
          <div className={`${valueClasses} truncate`}>{valueLabel}</div>
          {currentOption?.description && (
            <div className="mt-0.5 text-[12px] font-medium text-gray-400 dark:text-white/45">
              {currentOption.description}
            </div>
          )}
        </div>
        <span className="pr-1 text-ios-gray-400 transition group-hover:text-ios-gray-500 dark:text-ios-gray-500">
          <ChevronDown className="h-4 w-4" strokeWidth={2.5} />
        </span>
      </button>

      {overlay}
    </div>
  );
});

export default IosSelect;

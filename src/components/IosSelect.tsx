import AnchoredPopover from './AnchoredPopover';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import Check from './icons/Checkmark';
import { ChevronDown } from 'lucide-react';
import type { MutableRefObject } from 'react';
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  { value, onChange, options, placeholder = 'Select', title = 'Select option', className, disabled, ...buttonProps },
  forwardedRef,
) {
  const desktop = useDesktopLayout();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const visibleOptions = useMemo(
    () => options.filter((option) => option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
    [options, query],
  );

  const closeSelect = useCallback(() => {
    setIsOpen(false);
  }, []);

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

  const currentOption = useMemo(() => options.find((option) => option.value === value), [options, value]);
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
      if (!desktop && event.key === 'Escape') {
        closeSelect();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, closeSelect, desktop]);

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
        .then((listener) => {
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
      if (!isOpen) setQuery('');
      setIsOpen((prev) => !prev);
    },
    [disabled, buttonProps, isOpen],
  );

  const handleSelect = useCallback(
    (nextValue: string) => {
      onChange(nextValue);
      closeSelect();
    },
    [onChange, closeSelect],
  );

  const selectInputBase =
    'h-10 rounded-[12px] border border-ios-gray-300 bg-white/80 px-3 py-2 text-[15px] font-medium text-ios-gray-900 shadow-ios-sm placeholder:text-ios-gray-500 dark:border-[#38383d] dark:bg-[#1c1c1e]/80 dark:text-white dark:placeholder:text-ios-gray-400 ios-focus-ring font-gu-rounded';

  const buttonClasses = `${selectInputBase} group flex w-full items-center justify-between gap-3 text-left leading-[1.2] transition-colors duration-200 ${
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
  } ${className ?? ''}`;

  const valueLabel = isPlaceholderSelected ? placeholder : (currentOption?.label ?? placeholder);
  const valueClasses = isPlaceholderSelected
    ? 'text-ios-gray-500 dark:text-ios-gray-400 font-gu-rounded'
    : 'text-ios-gray-900 dark:text-white font-gu-rounded';


  return (
    <div className="relative font-gu-rounded" style={{ fontFamily: 'var(--apple-gu-font), var(--apple-font)' }}>
      <button
        {...buttonProps}
        ref={assignButtonRef}
        type="button"
        className={buttonClasses}
        style={{ fontFamily: 'var(--apple-gu-font), var(--apple-font)' }}
        onClick={handleToggle}
        disabled={disabled}
        aria-haspopup="dialog"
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

      {(
        <AnchoredPopover open={isOpen} anchor={buttonRef} onClose={closeSelect} label={title}>
          <div
            className="anchored-select-content"
            onKeyDown={(event) => {
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
              if (event.target instanceof HTMLInputElement && ['Home', 'End'].includes(event.key)) return;
              const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'));
              if (!items.length) return;
              event.preventDefault();
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? items.length - 1
                    : event.key === 'ArrowDown'
                      ? (index + 1) % items.length
                      : (index - 1 + items.length) % items.length;
              items[next].focus({ preventScroll: true });
              items[next].scrollIntoView({ block: 'nearest' });
            }}
          >
            {options.length > 6 && (
              <input
                className="picker-search"
                type="search"
                data-initial-focus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find an option…"
                aria-label={'Search ' + title.toLowerCase()}
              />
            )}
            <div className="picker-options" role="listbox" aria-label={title}>
              {visibleOptions.map((option) => (
                <button
                  type="button"
                  role="option"
                  key={option.value}
                  aria-selected={option.value === value}
                  className="picker-option font-gu-rounded"
                  style={{ fontFamily: 'var(--apple-gu-font), var(--apple-font)' }}
                  onClick={() => {
                    handleSelect(option.value);
                    buttonRef.current?.focus({ preventScroll: true });
                  }}
                >
                  <span className="min-w-0 flex-1 font-gu-rounded" style={{ fontFamily: 'var(--apple-gu-font), var(--apple-font)' }}>
                    <span className="picker-option-title font-gu-rounded" style={{ fontFamily: 'var(--apple-gu-font), var(--apple-font)' }}>{option.label}</span>
                    {option.description && <small>{option.description}</small>}
                  </span>
                  <Check size={16} aria-hidden="true" style={{ opacity: option.value === value ? 1 : 0 }} />
                </button>
              ))}
            </div>
            {!visibleOptions.length && (
              <p className="picker-empty" role="status">
                No matching options
              </p>
            )}
          </div>
        </AnchoredPopover>
      )}
    </div>
  );
});

export default IosSelect;

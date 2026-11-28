import AnchoredPopover from './AnchoredPopover';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type MutableRefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import MobileDialog from './mobile/MobileDialog';
import { localDateISO, parseCalendarDate } from '../utils/calendar';
import { triggerSelectionHaptic } from '../utils/haptics';
import '../styles/calendar.css';

type DatePickerProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
};
const displayDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const monthDate = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });
const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthStart = (date: Date) => {
  const next = new Date(date);
  next.setDate(1);
  return next;
};
function shiftMonth(date: Date, offset: number) {
  const next = monthStart(date);
  next.setMonth(next.getMonth() + offset);
  return next;
}
function CalendarDialog({
  value,
  min,
  max,
  onChange,
  onClose,
  anchored = false,
}: Pick<DatePickerProps, 'value' | 'min' | 'max' | 'onChange'> & { onClose: () => void; anchored?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const today = localDateISO(new Date());
  const lower = parseCalendarDate(min) ? min! : '0001-01-01';
  const upper = parseCalendarDate(max) ? max! : '9999-12-31';
  const selected = parseCalendarDate(value);
  const initial = localDateISO(selected ?? new Date());
  const clamped = initial < lower ? lower : initial > upper ? upper : initial;
  const [month, setMonth] = useState(() => monthStart(parseCalendarDate(clamped)!));
  const [mode, setMode] = useState<'days' | 'months'>('days');
  const [cursor, setCursor] = useState(clamped);
  const focusDay = useRef('');
  const allowed = (day: string) => day >= lower && day <= upper;
  const monthAllowed = (candidate: Date) => {
    const first = localDateISO(monthStart(candidate));
    const last = new Date(candidate);
    last.setMonth(last.getMonth() + 1, 0);
    return (
      candidate.getFullYear() >= 1 && candidate.getFullYear() <= 9999 && first <= upper && localDateISO(last) >= lower
    );
  };
  const yearAllowed = (year: number) =>
    year >= 1 &&
    year <= 9999 &&
    `${year.toString().padStart(4, '0')}-01-01` <= upper &&
    `${year.toString().padStart(4, '0')}-12-31` >= lower;
  const dismiss = useCallback(() => {
    if (mode === 'months') setMode('days');
    else onClose();
  }, [mode, onClose]);
  useEffect(() => {
    const back = (event?: Event) => {
      event?.preventDefault();
      event?.stopPropagation();
      dismiss();
    };
    document.addEventListener('backbutton', back);
    let listener: PluginListenerHandle | undefined;
    let disposed = false;
    if (Capacitor.isNativePlatform())
      void CapacitorApp.addListener('backButton', () => back())
        .then((handle) => {
          if (disposed) void handle.remove();
          else listener = handle;
        })
        .catch(() => undefined);
    return () => {
      disposed = true;
      document.removeEventListener('backbutton', back);
      void listener?.remove();
    };
  }, [dismiss]);
  useEffect(() => {
    if (!focusDay.current || mode !== 'days') return;
    panel.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${focusDay.current}"]`)
      ?.focus({ preventScroll: true });
    focusDay.current = '';
  }, [month, cursor, mode]);
  const cells = useMemo(() => {
    const offset = month.getDay();
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return Array.from({ length: 42 }, (_, index) => {
      const day = index - offset + 1;
      if (day < 1 || day > count) return null;
      const date = new Date(month);
      date.setDate(day);
      return { date, iso: localDateISO(date), day };
    });
  }, [month]);
  const focusable =
    cells.find((cell) => cell?.iso === cursor && allowed(cell.iso))?.iso ??
    cells.find((cell) => cell && allowed(cell.iso))?.iso;
  const select = (iso: string) => {
    if (!allowed(iso)) return;
    void triggerSelectionHaptic().catch(() => undefined);
    onChange(iso);
    onClose();
  };
  const move = (offset: number) => {
    if (mode === 'months') {
      const year = month.getFullYear() + offset;
      if (yearAllowed(year)) {
        const next = new Date(month);
        next.setFullYear(year);
        setMonth(next);
      }
    } else {
      const next = shiftMonth(month, offset);
      if (monthAllowed(next)) setMonth(next);
    }
  };
  const keyboardDate = (event: KeyboardEvent<HTMLDivElement>) => {
    const iso = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-date]')?.dataset.date;
    const base = parseCalendarDate(iso);
    if (!base) return;
    let next = new Date(base);
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (event.key in offsets) next.setDate(base.getDate() + offsets[event.key]);
    else if (event.key === 'Home' || event.key === 'End')
      next.setDate(base.getDate() + (event.key === 'Home' ? -base.getDay() : 6 - base.getDay()));
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      next = shiftMonth(base, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1));
      next.setDate(Math.min(base.getDate(), new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
    } else return;
    event.preventDefault();
    event.stopPropagation();
    const nextISO = localDateISO(next);
    if (!allowed(nextISO) || next.getFullYear() < 1 || next.getFullYear() > 9999) return;
    focusDay.current = nextISO;
    setCursor(nextISO);
    setMonth(monthStart(next));
  };
  const previousAllowed =
    mode === 'months' ? yearAllowed(month.getFullYear() - 1) : monthAllowed(shiftMonth(month, -1));
  const nextAllowed = mode === 'months' ? yearAllowed(month.getFullYear() + 1) : monthAllowed(shiftMonth(month, 1));
  const content = (
    <div
      ref={panel}
      className="apple-calendar"
      role={anchored ? 'dialog' : undefined}
      aria-labelledby={titleId}
      tabIndex={-1}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        }
      }}
    >
      <header className="calendar-heading">
        <span className="calendar-symbol">
          <CalendarDays size={20} />
        </span>
        <div>
          <h2 id={titleId}>Choose date</h2>
          <p>{selected ? displayDate.format(selected) : 'Select a day'}</p>
        </div>
        <button type="button" className="calendar-close" aria-label="Close calendar" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      <div className="calendar-navigation">
        <button
          type="button"
          className="calendar-month-label"
          aria-expanded={mode === 'months'}
          onClick={() => setMode(mode === 'days' ? 'months' : 'days')}
        >
          <span aria-live="polite">{mode === 'months' ? month.getFullYear() : monthDate.format(month)}</span>
          <ChevronDown size={15} className={mode === 'months' ? 'expanded' : ''} />
        </button>
        <div className="calendar-arrows">
          <button
            type="button"
            disabled={!previousAllowed}
            aria-label={mode === 'months' ? 'Previous year' : 'Previous month'}
            onClick={() => move(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            disabled={!nextAllowed}
            aria-label={mode === 'months' ? 'Next year' : 'Next month'}
            onClick={() => move(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="calendar-content">
        <div className="calendar-view" aria-hidden={mode !== 'months'}>
          <div className="calendar-month-grid" role="group" aria-label={'Months in ' + month.getFullYear()}>
            {monthNames.map((name, index) => {
              const candidate = new Date(month);
              candidate.setMonth(index);
              return (
                <button
                  type="button"
                  key={name}
                  disabled={!monthAllowed(candidate)}
                  aria-pressed={month.getMonth() === index}
                  onClick={() => {
                    setMonth(candidate);
                    setMode('days');
                    panel.current
                      ?.querySelector<HTMLButtonElement>('.calendar-month-label')
                      ?.focus({ preventScroll: true });
                  }}
                >
                  {name.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="calendar-view" aria-hidden={mode !== 'days'}>
          <div className="calendar-weekdays" aria-hidden="true">
            {weekdays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div
            className="calendar-date-grid"
            role="group"
            aria-label={monthDate.format(month)}
            onKeyDown={keyboardDate}
          >
            {cells.map((cell, index) =>
              cell ? (
                <button
                  type="button"
                  key={cell.iso}
                  data-date={cell.iso}
                  aria-label={displayDate.format(cell.date)}
                  aria-pressed={cell.iso === value}
                  aria-current={cell.iso === today ? 'date' : undefined}
                  tabIndex={cell.iso === focusable ? 0 : -1}
                  disabled={!allowed(cell.iso)}
                  onClick={() => select(cell.iso)}
                >
                  {cell.day}
                </button>
              ) : (
                <span key={'blank-' + index} aria-hidden="true" />
              ),
            )}
          </div>
        </div>
      </div>
      <footer className="calendar-footer">
        <button type="button" className="calendar-today" disabled={!allowed(today)} onClick={() => select(today)}>
          Today
        </button>
        <span>{displayDate.format(new Date())}</span>
      </footer>
    </div>
  );
  return anchored ? (
    content
  ) : (
    <MobileDialog labelledBy={titleId} onClose={dismiss} className="m-calendar-dialog" origin="center">
      {content}
    </MobileDialog>
  );
}
const DatePicker = forwardRef<HTMLButtonElement, DatePickerProps>(function DatePicker(
  { value, onChange, min, max, placeholder = 'Select date', className = '', disabled, onClick, ...props },
  forwardedRef,
) {
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const button = useRef<HTMLButtonElement | null>(null);
  const ref = useCallback(
    (node: HTMLButtonElement | null) => {
      button.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) (forwardedRef as MutableRefObject<HTMLButtonElement | null>).current = node;
    },
    [forwardedRef],
  );
  const selected = parseCalendarDate(value);
  return (
    <div className="date-picker-field">
      <button
        {...props}
        type="button"
        ref={ref}
        className={'ios-input date-picker-trigger ' + className}
        disabled={disabled}
        data-filled={Boolean(selected)}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) setOpen((previous) => !previous);
        }}
      >
        <span>{selected ? displayDate.format(selected) : placeholder}</span>
        <CalendarDays size={17} aria-hidden="true" />
      </button>
      {desktop && (
        <AnchoredPopover
          open={open}
          anchor={button}
          onClose={close}
          width={340}
          label="Choose date"
          className="anchored-calendar"
        >
          <CalendarDialog anchored value={value} min={min} max={max} onChange={onChange} onClose={close} />
        </AnchoredPopover>
      )}
      {!desktop &&
        typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <CalendarDialog key="calendar" value={value} min={min} max={max} onChange={onChange} onClose={close} />
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
});
export default DatePicker;

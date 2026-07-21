import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { AnimatePresence, motion } from "motion/react";
import type { HTMLMotionProps } from "motion/react";
import { ImpactStyle } from "../utils/haptics";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import type { MutableRefObject } from "react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { triggerSelectionHaptic, triggerSoftHaptic } from "../utils/haptics";

type ButtonProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  | "value"
  | "onChange"
  | "onAnimationStart"
  | "onAnimationEnd"
  | "onAnimationIteration"
  | "onAnimationStartCapture"
  | "onAnimationEndCapture"
  | "onAnimationIterationCapture"
>;

interface DatePickerProps extends ButtonProps {
  value: string;
  onChange: (nextValue: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
}

interface CalendarMonth {
  year: number;
  month: number; // zero-indexed
}

interface DayCell {
  key: string;
  type: "day" | "placeholder";
  label?: number;
  isoValue?: string;
  disabled?: boolean;
  isToday?: boolean;
  isSelected?: boolean;
}

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});

const DISPLAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const WEEKDAY_LABELS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const toISODate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseISODate = (value?: string): Date | null => {
  if (!value) {
    return null;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr) - 1;
  const day = Number(dayStr);
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) {
    return null;
  }
  const instance = new Date(year, month, day);
  if (Number.isNaN(instance.getTime())) {
    return null;
  }
  instance.setHours(0, 0, 0, 0);
  return instance;
};

const isSameDay = (a: Date | null, b: Date | null) => {
  if (!a || !b) {
    return false;
  }
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
};

const isBefore = (date: Date, compareTo: Date | null) => {
  if (!compareTo) {
    return false;
  }
  return date.getTime() < compareTo.getTime();
};

const isAfter = (date: Date, compareTo: Date | null) => {
  if (!compareTo) {
    return false;
  }
  return date.getTime() > compareTo.getTime();
};

const getCalendarMonth = (
  month: CalendarMonth,
  selectedDate: Date | null,
  today: Date,
  minDate: Date | null,
  maxDate: Date | null
): DayCell[] => {
  const firstDay = new Date(month.year, month.month, 1);
  const daysInMonth = new Date(month.year, month.month + 1, 0).getDate();
  const leadingPlaceholders = firstDay.getDay();
  const totalCells = Math.ceil((leadingPlaceholders + daysInMonth) / 7) * 7;

  const cells: DayCell[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const currentDayNumber = i - leadingPlaceholders + 1;
    if (currentDayNumber < 1 || currentDayNumber > daysInMonth) {
      cells.push({
        key: `placeholder-${month.year}-${month.month}-${i}`,
        type: "placeholder",
      });
      continue;
    }

    const currentDate = new Date(month.year, month.month, currentDayNumber);
    currentDate.setHours(0, 0, 0, 0);
    const isoValue = toISODate(currentDate);

    cells.push({
      key: isoValue,
      type: "day",
      label: currentDayNumber,
      isoValue,
      isToday: isSameDay(currentDate, today),
      isSelected: isSameDay(currentDate, selectedDate),
      disabled: isBefore(currentDate, minDate) || isAfter(currentDate, maxDate),
    });
  }

  return cells;
};

const clampMonth = (year: number, month: number): CalendarMonth => {
  let nextMonth = month;
  let nextYear = year;
  if (nextMonth < 0) {
    nextMonth = 11;
    nextYear -= 1;
  } else if (nextMonth > 11) {
    nextMonth = 0;
    nextYear += 1;
  }
  return { year: nextYear, month: nextMonth };
};

const DatePicker = forwardRef<HTMLButtonElement, DatePickerProps>(
  function DatePicker(
    {
      value,
      onChange,
      min,
      max,
      placeholder = "Select date",
      className,
      disabled,
      ...buttonProps
    },
    forwardedRef
  ) {
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [isMonthMenuOpen, setIsMonthMenuOpen] = useState(false);

    const { onClick: userOnClick, ...restButtonProps } = buttonProps;
    const typedButtonProps = restButtonProps as HTMLMotionProps<"button">;

    const closePicker = useCallback(() => {
      setIsOpen(false);
      setIsMonthMenuOpen(false);
      requestAnimationFrame(() => buttonRef.current?.focus());
    }, []);

    useEffect(() => {
      if (!isOpen || typeof document === "undefined") {
        return;
      }

      const { body, documentElement } = document;
      const previousBodyOverflow = body.style.overflow;
      const previousHtmlOverflow = documentElement.style.overflow;
      const previousBodyTouchAction = body.style.touchAction;

      body.style.overflow = "hidden";
      documentElement.style.overflow = "hidden";
      body.style.touchAction = "none";

      return () => {
        body.style.overflow = previousBodyOverflow;
        documentElement.style.overflow = previousHtmlOverflow;
        body.style.touchAction = previousBodyTouchAction;
      };
    }, [isOpen]);

    useEffect(() => {
      if (!isOpen) {
        return;
      }

      const handleBackButton = (event?: Event) => {
        event?.preventDefault?.();
        if (isMonthMenuOpen) {
          setIsMonthMenuOpen(false);
          return;
        }
        closePicker();
      };

      document.addEventListener("backbutton", handleBackButton);

      let nativeBackHandler: PluginListenerHandle | undefined;
      if (Capacitor?.isNativePlatform?.()) {
        CapacitorApp.addListener("backButton", () => {
          handleBackButton();
        })
          .then((listener) => {
            nativeBackHandler = listener;
          })
          .catch(() => {
            nativeBackHandler = undefined;
          });
      }

      return () => {
        document.removeEventListener("backbutton", handleBackButton);
        nativeBackHandler?.remove?.();
      };
    }, [isOpen, closePicker, isMonthMenuOpen]);

    useEffect(() => {
      if (!isOpen) {
        setIsMonthMenuOpen(false);
      }
    }, [isOpen]);

    useEffect(() => {
      if (isOpen) {
        triggerSelectionHaptic().catch(() => undefined);
      }
    }, [isOpen]);

    const today = useMemo(() => {
      const instance = new Date();
      instance.setHours(0, 0, 0, 0);
      return instance;
    }, []);

    const selectedDate = useMemo(() => parseISODate(value), [value]);
    const minDate = useMemo(() => parseISODate(min), [min]);
    const maxDate = useMemo(() => parseISODate(max), [max]);

    const [visibleMonth, setVisibleMonth] = useState<CalendarMonth>(() => {
      const base = selectedDate ?? today;
      return { year: base.getFullYear(), month: base.getMonth() };
    });

    useEffect(() => {
      if (!isOpen) {
        return;
      }
      const base = selectedDate ?? today;
      setVisibleMonth({ year: base.getFullYear(), month: base.getMonth() });
    }, [isOpen, selectedDate, today]);

    const assignButtonRef = useCallback(
      (node: HTMLButtonElement | null) => {
        buttonRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef) {
          (forwardedRef as MutableRefObject<HTMLButtonElement | null>).current =
            node;
        }
      },
      [forwardedRef]
    );

    useEffect(() => {
      if (!isOpen) {
        return;
      }

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          if (isMonthMenuOpen) {
            setIsMonthMenuOpen(false);
            return;
          }
          closePicker();
        }
      };

      document.addEventListener("keydown", handleKeyDown);

      return () => {
        document.removeEventListener("keydown", handleKeyDown);
      };
    }, [isOpen, closePicker, isMonthMenuOpen]);

    const days = useMemo(
      () =>
        getCalendarMonth(visibleMonth, selectedDate, today, minDate, maxDate),
      [visibleMonth, selectedDate, today, minDate, maxDate]
    );

    const currentMonthDisplay = useMemo(() => {
      const monthDate = new Date(visibleMonth.year, visibleMonth.month, 1);
      return MONTH_FORMATTER.format(monthDate);
    }, [visibleMonth]);

    const canGoPrev = useMemo(() => {
      if (!minDate) {
        return true;
      }
      const prevMonthLastDay = new Date(
        visibleMonth.year,
        visibleMonth.month,
        0
      );
      prevMonthLastDay.setHours(0, 0, 0, 0);
      return !isBefore(prevMonthLastDay, minDate);
    }, [minDate, visibleMonth]);

    const canGoNext = useMemo(() => {
      if (!maxDate) {
        return true;
      }
      const nextMonthFirstDay = new Date(
        visibleMonth.year,
        visibleMonth.month + 1,
        1
      );
      nextMonthFirstDay.setHours(0, 0, 0, 0);
      return !isAfter(nextMonthFirstDay, maxDate);
    }, [maxDate, visibleMonth]);

    const canGoPrevYear = useMemo(() => {
      if (!minDate) {
        return true;
      }
      const prevYearLastDay = new Date(visibleMonth.year - 1, 11, 31);
      prevYearLastDay.setHours(0, 0, 0, 0);
      return !isBefore(prevYearLastDay, minDate);
    }, [minDate, visibleMonth]);

    const canGoNextYear = useMemo(() => {
      if (!maxDate) {
        return true;
      }
      const nextYearFirstDay = new Date(visibleMonth.year + 1, 0, 1);
      nextYearFirstDay.setHours(0, 0, 0, 0);
      return !isAfter(nextYearFirstDay, maxDate);
    }, [maxDate, visibleMonth]);

    const handleSelectDay = (cell: DayCell) => {
      if (cell.type !== "day" || !cell.isoValue || cell.disabled) {
        return;
      }
      triggerSoftHaptic(ImpactStyle.Light).catch(() => undefined);
      onChange(cell.isoValue);
      closePicker();
    };

    const handleMonthMenuToggle = () => {
      setIsMonthMenuOpen((prev) => !prev);
      triggerSelectionHaptic().catch(() => undefined);
    };

    const handleButtonClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      if (disabled) {
        return;
      }
      if (userOnClick) {
        userOnClick(event);
      }
      if (event.defaultPrevented) {
        return;
      }
      triggerSelectionHaptic().catch(() => undefined);
      setIsOpen((prev) => !prev);
    };

    const pickerInputBase =
      "ios-input text-[17px] font-semibold text-[#101014] dark:text-white placeholder:font-normal placeholder:text-[#8E8E93] dark:placeholder:text-[#8E8E93]/80";

    const buttonClasses = `${pickerInputBase} group flex w-full items-center justify-between gap-3 text-left leading-[1.2] transition-all duration-200 ${
      disabled
        ? "cursor-not-allowed opacity-60"
        : "cursor-pointer active:scale-[0.98]"
    } ${className ?? ""}`;

    const displayValue = selectedDate
      ? DISPLAY_FORMATTER.format(selectedDate)
      : placeholder;
    const valueClasses = selectedDate
      ? "text-ios-gray-900 dark:text-white"
      : "text-ios-gray-400 dark:text-ios-gray-500 font-normal";

    const overlay =
      typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {isOpen && (
                <motion.div
                  key="datepicker-overlay"
                  className="fixed inset-0 z-[120] flex items-center justify-center px-4 py-10 bg-black/25 backdrop-blur-[2px] transition-opacity dark:bg-black/60"
                  role="presentation"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    if (event.target === event.currentTarget) {
                      event.preventDefault();
                      closePicker();
                    }
                  }}
                  onTouchMove={(event) => {
                    if (event.target === event.currentTarget) {
                      event.preventDefault();
                    }
                  }}
                  onWheel={(event) => {
                    if (event.target === event.currentTarget) {
                      event.preventDefault();
                    }
                  }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: [0.17, 0.55, 0.35, 1] }}
                >
                  <motion.div
                    className="relative w-full max-w-[320px] rounded-[24px] border border-black/5 bg-white p-4 shadow-[0_32px_72px_-24px_rgba(0,0,0,0.45)] backdrop-blur-2xl dark:border-white/12 dark:bg-[#1b1b20] dark:shadow-[0_40px_90px_-34px_rgba(0,0,0,0.9)]"
                    role="dialog"
                    aria-modal="true"
                    onPointerDown={(event) => event.stopPropagation()}
                    onTouchMove={(event) => event.stopPropagation()}
                    onWheel={(event) => event.stopPropagation()}
                    initial={{ opacity: 0, scale: 0.96, y: 18 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 12 }}
                    transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <button
                        type="button"
                        className="flex items-center gap-1 rounded-full px-3 py-1.5 text-[15px] font-semibold text-gray-900 transition hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] dark:text-white dark:hover:bg-white/10"
                        style={{
                          fontFamily:
                            'SF Pro Text, -apple-system, BlinkMacSystemFont, "Inter", sans-serif',
                        }}
                        onClick={handleMonthMenuToggle}
                      >
                        <span>{currentMonthDisplay}</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${
                            isMonthMenuOpen ? "rotate-180" : ""
                          }`}
                          strokeWidth={2.5}
                        />
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                            canGoPrev
                              ? "text-ios-blue hover:bg-ios-blue/10 dark:hover:bg-ios-blue/15"
                              : "cursor-not-allowed text-gray-400 dark:text-white/30"
                          }`}
                          onClick={() => {
                            if (!canGoPrev) {
                              return;
                            }
                            triggerSelectionHaptic().catch(() => undefined);
                            setVisibleMonth((prev) =>
                              clampMonth(prev.year, prev.month - 1)
                            );
                            setIsMonthMenuOpen(false);
                          }}
                          aria-label="Previous month"
                          disabled={!canGoPrev}
                        >
                          <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
                        </button>
                        <button
                          type="button"
                          className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                            canGoNext
                              ? "text-ios-blue hover:bg-ios-blue/10 dark:hover:bg-ios-blue/15"
                              : "cursor-not-allowed text-gray-400 dark:text-white/30"
                          }`}
                          onClick={() => {
                            if (!canGoNext) {
                              return;
                            }
                            triggerSelectionHaptic().catch(() => undefined);
                            setVisibleMonth((prev) =>
                              clampMonth(prev.year, prev.month + 1)
                            );
                            setIsMonthMenuOpen(false);
                          }}
                          aria-label="Next month"
                          disabled={!canGoNext}
                        >
                          <ChevronRight className="h-4 w-4" strokeWidth={2.5} />
                        </button>
                      </div>
                    </div>

                    <AnimatePresence>
                      {isMonthMenuOpen && (
                        <motion.div
                          key="month-menu"
                          className="absolute inset-0 z-20 flex flex-col rounded-[24px] border border-black/5 bg-white/98 p-4 shadow-[0_32px_72px_-26px_rgba(0,0,0,0.55)] backdrop-blur-xl dark:border-white/12 dark:bg-[#1c1c21]/98 dark:shadow-[0_40px_90px_-36px_rgba(0,0,0,0.92)]"
                          role="dialog"
                          aria-label="Select month"
                          onPointerDown={(event) => event.stopPropagation()}
                          onTouchMove={(event) => event.stopPropagation()}
                          onWheel={(event) => event.stopPropagation()}
                          initial={{ opacity: 0, scale: 0.98, y: 12 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.98, y: 12 }}
                          transition={{
                            duration: 0.22,
                            ease: [0.2, 0.8, 0.2, 1],
                          }}
                        >
                          <div className="mb-4 flex items-center justify-between">
                            <button
                              type="button"
                              className="rounded-full px-3 py-1.5 text-[14px] font-semibold text-[#0A84FF] transition hover:bg-[#0A84FF]/12 active:scale-[0.97] dark:text-[#5fb2ff] dark:hover:bg-[#0A84FF]/18"
                              onClick={() => {
                                triggerSelectionHaptic().catch(() => undefined);
                                setIsMonthMenuOpen(false);
                              }}
                            >
                              Close
                            </button>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                                  canGoPrevYear
                                    ? "text-ios-blue hover:bg-ios-blue/10 dark:text-[#5fb2ff] dark:hover:bg-ios-blue/15"
                                    : "cursor-not-allowed text-gray-400 dark:text-white/30"
                                }`}
                                onClick={() => {
                                  if (!canGoPrevYear) {
                                    return;
                                  }
                                  triggerSelectionHaptic().catch(
                                    () => undefined
                                  );
                                  setVisibleMonth((prev) => ({
                                    year: prev.year - 1,
                                    month: prev.month,
                                  }));
                                }}
                                aria-label="Previous year"
                                disabled={!canGoPrevYear}
                              >
                                <ChevronLeft
                                  className="h-4 w-4"
                                  strokeWidth={2.5}
                                />
                              </button>
                              <span className="text-[15px] font-semibold text-gray-900 dark:text-white">
                                {visibleMonth.year}
                              </span>
                              <button
                                type="button"
                                className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                                  canGoNextYear
                                    ? "text-ios-blue hover:bg-ios-blue/10 dark:text-[#5fb2ff] dark:hover:bg-ios-blue/15"
                                    : "cursor-not-allowed text-gray-400 dark:text-white/30"
                                }`}
                                onClick={() => {
                                  if (!canGoNextYear) {
                                    return;
                                  }
                                  triggerSelectionHaptic().catch(
                                    () => undefined
                                  );
                                  setVisibleMonth((prev) => ({
                                    year: prev.year + 1,
                                    month: prev.month,
                                  }));
                                }}
                                aria-label="Next year"
                                disabled={!canGoNextYear}
                              >
                                <ChevronRight
                                  className="h-4 w-4"
                                  strokeWidth={2.5}
                                />
                              </button>
                            </div>
                          </div>
                          <div className="grid flex-1 grid-cols-3 gap-2">
                            {MONTH_NAMES.map((label, index) => {
                              const candidateFirstDay = new Date(
                                visibleMonth.year,
                                index,
                                1
                              );
                              candidateFirstDay.setHours(0, 0, 0, 0);
                              const candidateLastDay = new Date(
                                visibleMonth.year,
                                index + 1,
                                0
                              );
                              candidateLastDay.setHours(0, 0, 0, 0);
                              const isDisabled =
                                (isBefore(candidateLastDay, minDate) &&
                                  !isSameDay(candidateLastDay, minDate)) ||
                                (isAfter(candidateFirstDay, maxDate) &&
                                  !isSameDay(candidateFirstDay, maxDate));
                              const isActive = visibleMonth.month === index;
                              const isCurrentMonth =
                                today.getFullYear() === visibleMonth.year &&
                                today.getMonth() === index;
                              const baseClasses =
                                "flex h-11 items-center justify-center rounded-[14px] border border-transparent text-[14px] font-semibold transition-all duration-150";
                              const stateClasses = isActive
                                ? "bg-[#0A84FF] text-white shadow-[0_10px_28px_-20px_rgba(10,132,255,1)]"
                                : isDisabled
                                ? "cursor-not-allowed text-gray-300 dark:text-white/30"
                                : "cursor-pointer text-gray-900 hover:bg-[#0A84FF]/14 active:scale-[0.97] dark:text-white dark:hover:bg-[#0A84FF]/18";
                              const currentClasses =
                                !isActive && !isDisabled && isCurrentMonth
                                  ? "border-[#0A84FF]/55 text-[#0A84FF] dark:border-[#0A84FF]/40"
                                  : "";

                              return (
                                <motion.button
                                  key={label}
                                  type="button"
                                  className={`${baseClasses} ${stateClasses} ${currentClasses}`.trim()}
                                  onClick={() => {
                                    if (isDisabled) {
                                      return;
                                    }
                                    triggerSelectionHaptic().catch(
                                      () => undefined
                                    );
                                    setVisibleMonth((prev) => ({
                                      year: prev.year,
                                      month: index,
                                    }));
                                    setIsMonthMenuOpen(false);
                                  }}
                                  disabled={isDisabled}
                                  aria-pressed={isActive}
                                  aria-label={`${label} ${visibleMonth.year}`}
                                  whileTap={
                                    isDisabled ? undefined : { scale: 0.94 }
                                  }
                                  whileHover={
                                    !isDisabled && !isActive
                                      ? { scale: 1.03 }
                                      : undefined
                                  }
                                >
                                  {label.slice(0, 3)}
                                </motion.button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="grid grid-cols-7 gap-x-[6px] gap-y-1 text-center text-[11px] font-semibold tracking-[0.12em] text-gray-400 dark:text-white/45">
                      {WEEKDAY_LABELS.map((label) => (
                        <span key={label}>{label}</span>
                      ))}
                    </div>

                    <div className="mt-1.5 grid grid-cols-7 gap-[6px]">
                      {days.map((cell) => {
                        if (cell.type === "placeholder") {
                          return <span key={cell.key} />;
                        }

                        const {
                          disabled: isDisabled,
                          isSelected,
                          isToday,
                        } = cell;
                        const parsedCellDate = cell.isoValue
                          ? parseISODate(cell.isoValue)
                          : null;
                        const baseClasses =
                          "flex h-10 w-10 items-center justify-center rounded-full border border-transparent text-[15px] font-semibold transition-all duration-150";
                        const stateClasses = isSelected
                          ? "bg-[#0A84FF] text-white shadow-[0_6px_18px_-12px_rgba(10,132,255,1)]"
                          : isDisabled
                          ? "cursor-not-allowed text-gray-300 dark:text-white/25"
                          : "cursor-pointer text-gray-900 hover:bg-[#0A84FF]/12 active:scale-[0.96] dark:text-white dark:hover:bg-[#0A84FF]/20";
                        const todayClasses = isToday
                          ? isSelected
                            ? "ring-2 ring-offset-2 ring-offset-transparent ring-[#0A84FF]/70"
                            : "border-[#0A84FF]/65 bg-[#0A84FF]/14 text-[#0A84FF] ring-1 ring-inset ring-[#0A84FF]/55 dark:border-[#0A84FF]/50 dark:bg-[#0A84FF]/18 dark:text-[#64b5ff]"
                          : "";

                        return (
                          <motion.button
                            key={cell.key}
                            type="button"
                            className={`${baseClasses} ${stateClasses} ${todayClasses}`.trim()}
                            onClick={() => handleSelectDay(cell)}
                            disabled={isDisabled}
                            aria-pressed={isSelected}
                            aria-label={
                              parsedCellDate
                                ? DISPLAY_FORMATTER.format(parsedCellDate)
                                : undefined
                            }
                            whileTap={isDisabled ? undefined : { scale: 0.94 }}
                            whileHover={
                              !isDisabled && !isSelected
                                ? { scale: 1.05 }
                                : undefined
                            }
                          >
                            {cell.label}
                          </motion.button>
                        );
                      })}
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>,
            document.body
          )
        : null;

    return (
      <div className="relative">
        <motion.button
          {...typedButtonProps}
          ref={assignButtonRef}
          type="button"
          className={buttonClasses}
          onClick={handleButtonClick}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          whileTap={disabled ? undefined : { scale: 0.97 }}
          whileHover={disabled ? undefined : { scale: 1.01 }}
        >
          <span className={`flex-1 text-left ${valueClasses}`}>
            {displayValue}
          </span>
          <span className="text-ios-gray-400 transition group-hover:text-ios-gray-500 dark:text-ios-gray-500">
            <ChevronDown className="h-4 w-4" strokeWidth={2.5} />
          </span>
        </motion.button>

        {overlay}
      </div>
    );
  }
);

export default DatePicker;

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ImpactStyle } from '../utils/haptics';
import DatePicker from './DatePicker';
import { RecordType, MessageTemplate } from '../types';
import { formatMessageDate } from '../utils/template';
import { triggerSoftHaptic } from '../utils/haptics';
import { WhatsAppIcon, SmsIcon } from './icons/MessagingIcons';
import { openWhatsAppLink } from '../utils/whatsapp';

interface FormPageProps {
  type: RecordType;
  templates: MessageTemplate;
  signature: string;
  isBottomNavHidden?: boolean;
  keyboardHeight?: number;
  onTextInputFocusChange?: (isFocused: boolean) => void;
}

type InstantMessageField = 'vehicleNumber' | 'clientName' | 'phoneNumber' | 'expiryDate' | 'amount';

interface SanitizedFormValues {
  vehicleNumber: string;
  clientName: string;
  phone: string;
  phoneWithCode: string;
  expiryDate: string;
  amount: string;
}

const FormPage: React.FC<FormPageProps> = ({
  type,
  templates,
  signature,
  isBottomNavHidden = false,
  keyboardHeight = 0,
  onTextInputFocusChange,
}) => {
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [clientName, setClientName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [amount, setAmount] = useState('');

  const formRef = useRef<HTMLFormElement>(null);
  const vehicleNumberRef = useRef<HTMLInputElement>(null);
  const clientNameRef = useRef<HTMLInputElement>(null);
  const phoneNumberRef = useRef<HTMLInputElement>(null);
  const expiryDateRef = useRef<HTMLButtonElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const activeInputCountRef = useRef(0);
  const focusCheckTimeoutRef = useRef<number | null>(null);

  const [errors, setErrors] = useState<Partial<Record<InstantMessageField, string>>>({});

  const fieldVariants = {
    hidden: { opacity: 0, y: 12 },
    visible: { opacity: 1, y: 0 },
  };
  const fieldTransition = { duration: 0.22, ease: [0.2, 0.8, 0.2, 1] } as const;
  const layoutShiftTransition = { type: 'spring', stiffness: 520, damping: 42, mass: 0.85 } as const;

  const handleFieldFocus = () => {
    triggerSoftHaptic();
  };

  const cancelScheduledFocusCheck = useCallback(() => {
    if (focusCheckTimeoutRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(focusCheckTimeoutRef.current);
      focusCheckTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelScheduledFocusCheck();
      activeInputCountRef.current = 0;
    };
  }, [cancelScheduledFocusCheck]);

  const fieldRefs: Record<InstantMessageField, React.RefObject<any>> = {
    vehicleNumber: vehicleNumberRef,
    clientName: clientNameRef,
    phoneNumber: phoneNumberRef,
    expiryDate: expiryDateRef,
    amount: amountRef,
  };

  const inputBase =
    'h-10 w-full rounded-[12px] border border-ios-gray-300 bg-white/80 px-3 py-2 text-[15px] font-medium text-ios-gray-900 shadow-ios-sm backdrop-blur-xl transition-all placeholder:text-ios-gray-500 dark:border-[#38383d] dark:bg-[#1c1c1e]/80 dark:text-white dark:placeholder:text-ios-gray-400 ios-focus-ring';

  const inputClass = (field: InstantMessageField) =>
    `${inputBase}${errors[field] ? ' border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`;

  const clearError = (field: InstantMessageField) => {
    setErrors(prev => {
      if (!prev[field]) {
        return prev;
      }
      const { [field]: _, ...rest } = prev;
      return rest;
    });
  };

  const focusFirstError = (errorMap: Partial<Record<InstantMessageField, string>>) => {
    const order: InstantMessageField[] = ['vehicleNumber', 'clientName', 'phoneNumber', 'expiryDate', 'amount'];
    const firstField = order.find(field => errorMap[field]);
    if (firstField) {
      const ref = fieldRefs[firstField];
      requestAnimationFrame(() => ref.current?.focus());
    }
  };

  const validateAndSanitize = (): SanitizedFormValues | null => {
    const newErrors: Partial<Record<InstantMessageField, string>> = {};

    const normalizedVehicleNumber = vehicleNumber.trim().toUpperCase();
    const normalizedClientName = clientName.trim();
    const sanitizedPhone = phoneNumber.replace(/\D/g, '');
    const normalizedExpiry = expiryDate.trim();
    const normalizedAmount = amount.trim();

    if (!normalizedVehicleNumber) newErrors.vehicleNumber = 'Required field';
    if (!normalizedClientName) newErrors.clientName = 'Required field';
    if (sanitizedPhone.length !== 10) newErrors.phoneNumber = 'Enter 10-digit number';
    if (!normalizedExpiry) {
      newErrors.expiryDate = 'Required field';
    } else if (type === 'pending' && normalizedExpiry > todayISO) {
      newErrors.expiryDate = 'Choose today or earlier';
    }
    if (type === 'pending' && !normalizedAmount) newErrors.amount = 'Required field';

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      focusFirstError(newErrors);
      return null;
    }

    setErrors({});

    const phoneWithCode = sanitizedPhone.startsWith('91') ? sanitizedPhone : `91${sanitizedPhone}`;

    return {
      vehicleNumber: normalizedVehicleNumber,
      clientName: normalizedClientName,
      phone: sanitizedPhone,
      phoneWithCode,
      expiryDate: normalizedExpiry,
      amount: normalizedAmount,
    };
  };

  const buildMessage = (values: SanitizedFormValues) => {
    const formattedDate = formatMessageDate(values.expiryDate) || values.expiryDate;
    let message = templates[type]
      .replace('[Client Name]', values.clientName)
      .replace('[Vehicle Number]', values.vehicleNumber)
      .replace('[Expiry Date]', formattedDate)
      .replace('[Due Date]', formattedDate);

    message = applySignaturePlaceholder(message);

    if (message.includes('[Amount]')) {
      const amountValue = type === 'pending' ? `₹${values.amount}` : '';
      message = message.replace('[Amount]', amountValue);
    }

    return message;
  };

  const handleSend = (channel: 'whatsapp' | 'sms') => {
    const values = validateAndSanitize();
    if (!values) {
      return;
    }

    triggerSoftHaptic(ImpactStyle.Medium);

    const message = buildMessage(values);

    if (channel === 'whatsapp') {
      openWhatsAppLink(values.phoneWithCode, message);
    } else {
      const url = `sms:${values.phone}?body=${encodeURIComponent(message)}`;
      window.open(url, '_blank');
    }
  };

  useEffect(() => {
    if (type !== 'pending') {
      setErrors(prev => {
        if (!prev.amount) {
          return prev;
        }
        const { amount: _amount, ...rest } = prev;
        return rest;
      });
    }
  }, [type]);

  const getTitleByType = (type: RecordType) => {
    const titles = {
      insurance: 'Insurance',
      puc: 'PUC',
      fitness: 'Fitness',
      registration: 'Registration',
      pending: 'Pending Payment',
    };
    return titles[type];
  };

  const handleKeyDown = (e: React.KeyboardEvent<any>, nextFieldRef: React.RefObject<any>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      nextFieldRef.current?.focus();
    }
  };

  const applySignaturePlaceholder = (value: string) =>
    value.replace(/\[(?:Company )?Signature\]/g, signature);
  
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSend('whatsapp');
  };

  const sendWhatsApp = () => handleSend('whatsapp');

  const sendSMS = () => handleSend('sms');

  const title = getTitleByType(type);
  const dateLabel = type === 'pending' ? 'Due Date' : 'Expiry Date';
  const todayISO = React.useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);

  const isKeyboardLifted = keyboardHeight > 0;
  const bottomPaddingClass = isKeyboardLifted ? 'pb-0' : isBottomNavHidden ? 'pb-6' : 'pb-20';
  const scrollContainerClasses = [
    'h-full overflow-y-auto',
    !isKeyboardLifted ? 'ios-safe-bottom' : undefined,
    bottomPaddingClass,
  ].filter(Boolean).join(' ');
  const spacerHeight = isBottomNavHidden || isKeyboardLifted ? 0 : 96;

  const handleFocusCapture = useCallback(
    (event: React.FocusEvent<HTMLElement>) => {
      if (!onTextInputFocusChange) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase?.() ?? '';
      if (tag !== 'input' && tag !== 'textarea') {
        return;
      }
      activeInputCountRef.current += 1;
      if (activeInputCountRef.current === 1) {
        cancelScheduledFocusCheck();
        onTextInputFocusChange(true);
      }
    },
    [onTextInputFocusChange, cancelScheduledFocusCheck],
  );

  const handleBlurCapture = useCallback(
    (event: React.FocusEvent<HTMLElement>) => {
      if (!onTextInputFocusChange) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase?.() ?? '';
      if (tag !== 'input' && tag !== 'textarea') {
        return;
      }

      if (activeInputCountRef.current > 0) {
        activeInputCountRef.current -= 1;
      }

      cancelScheduledFocusCheck();

      if (typeof window === 'undefined') {
        if (activeInputCountRef.current === 0) {
          onTextInputFocusChange(false);
        }
        return;
      }

      focusCheckTimeoutRef.current = window.setTimeout(() => {
        focusCheckTimeoutRef.current = null;

        if (activeInputCountRef.current > 0) {
          return;
        }

        const activeElement = document.activeElement as HTMLElement | null;
        const stillInsideForm =
          !!activeElement &&
          formRef.current?.contains(activeElement) &&
          ['input', 'textarea'].includes(activeElement.tagName.toLowerCase());

        if (stillInsideForm) {
          activeInputCountRef.current = 1;
          onTextInputFocusChange(true);
          return;
        }

        onTextInputFocusChange(false);
      }, 40);
    },
    [onTextInputFocusChange, cancelScheduledFocusCheck],
  );

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={type}
        className={scrollContainerClasses}
        style={{ WebkitOverflowScrolling: 'touch', overscrollBehaviorY: 'contain', touchAction: 'pan-y' }}
        initial={{ opacity: 0.85, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -12 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      >
        <motion.div className="p-4 pt-2" layout transition={layoutShiftTransition}>
          <motion.form
            ref={formRef}
            onSubmit={handleSubmit}
            className="ios-card space-y-4 text-[15px]"
            initial={{ opacity: 0.9, scale: 0.995 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
            onFocusCapture={handleFocusCapture}
            onBlurCapture={handleBlurCapture}
          >
            <motion.h2
              className="text-xl font-semibold text-gray-900 dark:text-white mb-4"
            >
              Send {title} Message to Client
            </motion.h2>

            <motion.div
              className="relative"
              variants={fieldVariants}
              initial="hidden"
              animate="visible"
              transition={fieldTransition}
            >
              <label className="ios-label" htmlFor="instant-vehicle">
                Vehicle Number
                <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>
              </label>
              <input
                id="instant-vehicle"
                ref={vehicleNumberRef}
                type="text"
                value={vehicleNumber}
                onFocus={handleFieldFocus}
                onChange={(e) => {
                  setVehicleNumber(e.target.value.toUpperCase());
                  clearError('vehicleNumber');
                }}
                placeholder="GJ01AB1234"
                className={`${inputClass('vehicleNumber')}${vehicleNumber ? ' pr-10' : ''}`}
                aria-invalid={Boolean(errors.vehicleNumber)}
                aria-describedby={errors.vehicleNumber ? 'instant-vehicle-error' : undefined}
                onKeyDown={(e) => handleKeyDown(e, clientNameRef)}
              />
              {vehicleNumber && (
                <button
                  type="button"
                  aria-label="Clear vehicle number"
                  onClick={() => {
                    setVehicleNumber('');
                    clearError('vehicleNumber');
                    vehicleNumberRef.current?.focus();
                    triggerSoftHaptic();
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/5 p-1 text-ios-gray-500 transition hover:bg-black/10 active:scale-95 dark:bg-white/10 dark:text-ios-gray-300"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
              {errors.vehicleNumber && (
                <p id="instant-vehicle-error" className="mt-1 text-xs text-red-500">
                  {errors.vehicleNumber}
                </p>
              )}
            </motion.div>

            <motion.div
              className="relative"
              variants={fieldVariants}
              initial="hidden"
              animate="visible"
              transition={fieldTransition}
            >
              <label className="ios-label" htmlFor="instant-client">
                Client Name
                <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>
              </label>
              <input
                id="instant-client"
                ref={clientNameRef}
                type="text"
                value={clientName}
                onFocus={handleFieldFocus}
                onChange={(e) => {
                  setClientName(e.target.value);
                  clearError('clientName');
                }}
                placeholder="Enter name"
                className={`${inputClass('clientName')}${clientName ? ' pr-10' : ''}`}
                aria-invalid={Boolean(errors.clientName)}
                aria-describedby={errors.clientName ? 'instant-client-error' : undefined}
                onKeyDown={(e) => handleKeyDown(e, phoneNumberRef)}
              />
              {clientName && (
                <button
                  type="button"
                  aria-label="Clear client name"
                  onClick={() => {
                    setClientName('');
                    clearError('clientName');
                    clientNameRef.current?.focus();
                    triggerSoftHaptic();
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/5 p-1 text-ios-gray-500 transition hover:bg-black/10 active:scale-95 dark:bg-white/10 dark:text-ios-gray-300"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
              {errors.clientName && (
                <p id="instant-client-error" className="mt-1 text-xs text-red-500">
                  {errors.clientName}
                </p>
              )}
            </motion.div>

            <motion.div
              className="relative"
              variants={fieldVariants}
              initial="hidden"
              animate="visible"
              transition={fieldTransition}
            >
              <label className="ios-label" htmlFor="instant-phone">
                Mobile Number
                <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>
              </label>
              <input
                id="instant-phone"
                ref={phoneNumberRef}
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phoneNumber}
                onFocus={handleFieldFocus}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                  setPhoneNumber(digitsOnly);
                  clearError('phoneNumber');
                }}
                placeholder="1234567890"
                className={`${inputClass('phoneNumber')}${phoneNumber ? ' pr-10' : ''}`}
                aria-invalid={Boolean(errors.phoneNumber)}
                aria-describedby={errors.phoneNumber ? 'instant-phone-error' : undefined}
                onKeyDown={(e) => handleKeyDown(e, expiryDateRef)}
              />
              {phoneNumber && (
                <button
                  type="button"
                  aria-label="Clear mobile number"
                  onClick={() => {
                    setPhoneNumber('');
                    clearError('phoneNumber');
                    phoneNumberRef.current?.focus();
                    triggerSoftHaptic();
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/5 p-1 text-ios-gray-500 transition hover:bg-black/10 active:scale-95 dark:bg-white/10 dark:text-ios-gray-300"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
              {errors.phoneNumber && (
                <p id="instant-phone-error" className="mt-1 text-xs text-red-500">
                  {errors.phoneNumber}
                </p>
              )}
            </motion.div>

            <motion.div
              className="relative"
              variants={fieldVariants}
              initial="hidden"
              animate="visible"
              transition={fieldTransition}
            >
              <label className="ios-label" htmlFor="instant-date">
                {dateLabel}
                <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>
              </label>
              <DatePicker
                id="instant-date"
                ref={expiryDateRef}
                value={expiryDate}
                max={type === 'pending' ? todayISO : undefined}
                onFocus={handleFieldFocus}
                onChange={nextValue => {
                  setExpiryDate(nextValue);
                  clearError('expiryDate');
                }}
                placeholder="Select date"
                className={inputClass('expiryDate')}
                aria-invalid={Boolean(errors.expiryDate)}
                aria-describedby={errors.expiryDate ? 'instant-date-error' : undefined}
                onKeyDown={e => handleKeyDown(e, type === 'pending' ? amountRef : vehicleNumberRef)}
              />
              {errors.expiryDate && (
                <p id="instant-date-error" className="mt-1 text-xs text-red-500">
                  {errors.expiryDate}
                </p>
              )}
            </motion.div>

            <AnimatePresence initial={false}>
              {type === 'pending' && (
                <motion.div
                  key="instant-amount"
                  className="relative"
                  variants={fieldVariants}
                  initial="hidden"
                  animate="visible"
                  exit={{ opacity: 0, y: -10 }}
                  transition={fieldTransition}
                >
                  <label className="ios-label" htmlFor="instant-amount">
                    Amount (₹)
                    <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="instant-amount"
                    ref={amountRef}
                    type="number"
                    value={amount}
                    onFocus={handleFieldFocus}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      clearError('amount');
                    }}
                    placeholder="Enter amount"
                    className={inputClass('amount')}
                    aria-invalid={Boolean(errors.amount)}
                    aria-describedby={errors.amount ? 'instant-amount-error' : undefined}
                    onKeyDown={(e) => handleKeyDown(e, vehicleNumberRef)}
                  />
                  {errors.amount && (
                    <p id="instant-amount-error" className="mt-1 text-xs text-red-500">
                      {errors.amount}
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.div className="flex gap-3 pt-2">
              <motion.button
                type="button"
                onClick={sendWhatsApp}
                className="flex-1 flex items-center justify-center gap-2 ios-btn-whatsapp"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <WhatsAppIcon className="w-5 h-5" />
                WhatsApp
              </motion.button>
              <motion.button
                type="button"
                onClick={sendSMS}
                className="flex-1 flex items-center justify-center gap-2 ios-btn-primary ios-btn-sms"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <SmsIcon className="w-5 h-5" />
                SMS
              </motion.button>
            </motion.div>
          </motion.form>
        </motion.div>
        <div style={{ height: `${spacerHeight}px` }} />
      </motion.div>
    </AnimatePresence>
  );
};

export default FormPage;

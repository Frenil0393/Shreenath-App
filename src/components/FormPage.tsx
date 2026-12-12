import FieldFeedback from './desktop/FieldFeedback';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import { PageHeading, GlassCard } from './desktop/Glass';
import { MessageSquare, UserRound, X, ChevronsUpDown, Check } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import AnchoredPopover from './AnchoredPopover';
import { ImpactStyle } from '../utils/haptics';
import DatePicker from './DatePicker';
import { DEFAULT_TEMPLATES, RecordType, MessageTemplate, SentReminderEntry, Settings } from '../types';
import { formatMessageDate } from '../utils/template';
import { triggerSoftHaptic } from '../utils/haptics';
import MobileChannelActions from './mobile/MobileChannelActions';
import { WhatsAppIcon, SmsIcon } from './icons/MessagingIcons';
import IosSpinner from './icons/IosSpinner';
import { supportsOpenWA } from '../utils/platformCapabilities';
import { showNotification } from '../utils/notifications';
import {
  checkDesktopOpenWAReady,
  sendDesktopWhatsApp,
  type DesktopWhatsAppPhase,
} from '../services/desktopWhatsApp';

interface FormPageProps {
  type: RecordType;
  onSetSentReminders?: (value: SentReminderEntry[] | ((previous: SentReminderEntry[]) => SentReminderEntry[])) => void;
  templates: MessageTemplate;
  signature: string;
  settings?: Settings;
  isBottomNavHidden?: boolean;
  keyboardHeight?: number;
  onTextInputFocusChange?: (isFocused: boolean) => void;
}

type InstantMessageField = 'vehicleNumber' | 'clientName' | 'phoneNumber' | 'expiryDate' | 'amount';
export type ClientNameSuffix = 'bhai' | 'sinh' | 'none';

export const getClientNameWithSuffix = (name: string, suffix: ClientNameSuffix): string => {
  const trimmed = name.trim();
  if (!trimmed || suffix === 'none') return trimmed;
  const isGu = /[\u0A80-\u0AFF]/.test(trimmed);
  const suffixText = suffix === 'sinh' ? (isGu ? 'સિંહ' : 'sinh') : (isGu ? 'ભાઈ' : 'bhai');
  if (isGu) {
    if (trimmed.endsWith(suffixText)) return trimmed;
  } else {
    if (trimmed.toLowerCase().endsWith(suffixText.toLowerCase())) return trimmed;
  }
  return `${trimmed}${suffixText}`;
};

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
  settings,
  onTextInputFocusChange,
  onSetSentReminders,
}) => {
  const isDesktop = useDesktopLayout();
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [clientName, setClientName] = useState('');
  const [nameSuffix, setNameSuffix] = useState<ClientNameSuffix>('bhai');
  const [suffixOpen, setSuffixOpen] = useState(false);
  const mobileSuffixBtnRef = useRef<HTMLButtonElement | null>(null);
  const desktopSuffixBtnRef = useRef<HTMLButtonElement | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [amount, setAmount] = useState('');
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [sendPhase, setSendPhase] = useState<DesktopWhatsAppPhase | null>(null);
  const [openwaConnected, setOpenwaConnected] = useState<boolean | null>(null);
  const [sendStatusNotice, setSendStatusNotice] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);
  const mountedRef = useRef(true);
  const sendingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isDesktop || !supportsOpenWA()) {
      setOpenwaConnected(null);
      return;
    }
    let cancelled = false;
    const refreshStatus = async () => {
      const status = await checkDesktopOpenWAReady(settings, 2500);
      if (!cancelled && mountedRef.current) {
        setOpenwaConnected(status.ready);
      }
    };
    void refreshStatus();
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void refreshStatus();
      }
    }, 8000);
    const onVisibility = () => {
      if (!document.hidden) {
        void refreshStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isDesktop, settings?.whatsappAutomateUrl, settings?.whatsappAutomateApiKey, settings?.whatsappAutomateSessionId, settings?.mockWhatsAppAutomate]);

  const formRef = useRef<HTMLFormElement>(null);
  const vehicleNumberRef = useRef<HTMLInputElement>(null);
  const clientNameRef = useRef<HTMLInputElement>(null);
  const phoneNumberRef = useRef<HTMLInputElement>(null);
  const expiryDateRef = useRef<HTMLButtonElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const activeInputCountRef = useRef(0);
  const focusCheckTimeoutRef = useRef<number | null>(null);

  const [errors, setErrors] = useState<Partial<Record<InstantMessageField, string>>>({});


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



  const clearError = (field: InstantMessageField) => {
    setErrors((prev) => {
      if (!prev[field]) {
        return prev;
      }
      const { [field]: _, ...rest } = prev;
      return rest;
    });
  };

  const focusFirstError = (errorMap: Partial<Record<InstantMessageField, string>>) => {
    const order: InstantMessageField[] = ['vehicleNumber', 'clientName', 'phoneNumber', 'expiryDate', 'amount'];
    const firstField = order.find((field) => errorMap[field]);
    if (firstField) {
      const ref = fieldRefs[firstField];
      requestAnimationFrame(() => ref.current?.focus({ preventScroll: isDesktop }));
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
    const finalClientName = getClientNameWithSuffix(normalizedClientName, nameSuffix);

    return {
      vehicleNumber: normalizedVehicleNumber,
      clientName: finalClientName,
      phone: sanitizedPhone,
      phoneWithCode,
      expiryDate: normalizedExpiry,
      amount: normalizedAmount,
    };
  };

  const buildMessage = (values: SanitizedFormValues) => {
    const formattedDate = formatMessageDate(values.expiryDate) || values.expiryDate;
    let message = (templates?.[type] || DEFAULT_TEMPLATES[type] || '')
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

  const handleSend = async (channel: 'whatsapp' | 'sms') => {
    if (channel === 'whatsapp' && sendingRef.current) {
      return;
    }
    const values = validateAndSanitize();
    if (!values) {
      return;
    }

    triggerSoftHaptic(ImpactStyle.Medium);

    const message = buildMessage(values);
    const now = Date.now();
    const due = new Date(values.expiryDate);
    due.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((due.getTime() - today.getTime()) / 86400000);
    const computedStatus: SentReminderEntry['status'] =
      days < 0 ? 'expired' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === 2 ? 'in2days' : 'inweek';

    if (channel === 'sms') {
      const url = `sms:${values.phone}?body=${encodeURIComponent(message)}`;
      window.open(url, '_blank');
      onSetSentReminders?.((previous) => [
        {
          id: 'message-' + now + '-' + Math.random().toString(36).slice(2),
          vehicleNumber: values.vehicleNumber,
          clientName: values.clientName,
          phoneNumber: values.phone,
          recordType: type,
          documentType: getTitleByType(type),
          expiryDateISO: values.expiryDate,
          amount: type === 'pending' ? values.amount : undefined,
          status: computedStatus,
          sentAt: now,
          channel,
          deliveryStatus: 'opened',
        },
        ...previous,
      ]);
      return;
    }

    sendingRef.current = true;
    setSendingWhatsApp(true);
    setSendPhase('checking');
    setSendStatusNotice(null);

    try {
      const outcome = await sendDesktopWhatsApp({
        phoneWithCode: values.phoneWithCode,
        message,
        settings,
        immediate: true,
        onPhase: (phase) => {
          if (mountedRef.current) {
            setSendPhase(phase);
          }
        },
      });

      if (outcome.transport === 'openwa') {
        if (mountedRef.current) {
          setOpenwaConnected(true);
          if (outcome.deliveryStatus === 'success') {
            setSendStatusNotice({ tone: 'success', text: `Sent via OpenWA to ${values.clientName}.` });
          } else if (outcome.deliveryStatus === 'failed_no_whatsapp') {
            setSendStatusNotice({ tone: 'error', text: outcome.deliveryError || 'This number is not registered on WhatsApp.' });
          } else {
            setSendStatusNotice({ tone: 'error', text: outcome.deliveryError || 'OpenWA could not confirm delivery.' });
          }
        }
        if (outcome.deliveryStatus === 'success') {
          showNotification('WhatsApp sent', `${values.clientName} (${values.vehicleNumber})`);
        } else if (outcome.deliveryError) {
          showNotification('WhatsApp status', outcome.deliveryError);
        }
      } else if (outcome.transport === 'web' && mountedRef.current) {
        setOpenwaConnected(false);
        setSendStatusNotice({ tone: 'info', text: 'OpenWA is not connected — opened WhatsApp Web.' });
      }

      onSetSentReminders?.((previous) => [
        {
          id: 'message-' + now + '-' + Math.random().toString(36).slice(2),
          vehicleNumber: values.vehicleNumber,
          clientName: values.clientName,
          phoneNumber: values.phone,
          recordType: type,
          documentType: getTitleByType(type),
          expiryDateISO: values.expiryDate,
          amount: type === 'pending' ? values.amount : undefined,
          status: computedStatus,
          sentAt: now,
          channel: 'whatsapp',
          deliveryStatus: outcome.deliveryStatus,
          deliveryError: outcome.deliveryError,
          deliveryUncertain: outcome.deliveryUncertain,
        },
        ...previous,
      ]);
    } finally {
      sendingRef.current = false;
      if (mountedRef.current) {
        setSendingWhatsApp(false);
        setSendPhase(null);
      }
    }
  };

  useEffect(() => {
    if (type !== 'pending') {
      setErrors((prev) => {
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
      nextFieldRef.current?.focus({ preventScroll: isDesktop });
    }
  };

  const applySignaturePlaceholder = (value: string) => value.replace(/\[(?:Company )?Signature\]/g, signature);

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

  {
    const fields = [
      {
        key: 'vehicleNumber' as const,
        label: 'Vehicle Number',
        value: vehicleNumber,
        set: setVehicleNumber,
        ref: vehicleNumberRef,
        next: clientNameRef,
        placeholder: 'GJ01AB1234',
        kind: 'text',
        isClientName: false,
      },
      {
        key: 'clientName' as const,
        label: 'Client Name',
        value: clientName,
        set: setClientName,
        ref: clientNameRef,
        next: phoneNumberRef,
        placeholder: 'Enter Name',
        kind: 'text',
        isClientName: true,
      },
      {
        key: 'phoneNumber' as const,
        label: 'Mobile Number',
        value: phoneNumber,
        set: setPhoneNumber,
        ref: phoneNumberRef,
        next: expiryDateRef,
        placeholder: '1234567890',
        kind: 'tel',
        isClientName: false,
      },
    ];

    const suffixOptions: { value: ClientNameSuffix; label: string }[] = [
      { value: 'bhai', label: 'Bhai' },
      { value: 'sinh', label: 'Sinh' },
      { value: 'none', label: 'None' },
    ];

    const suffixPopover = (
      <AnchoredPopover
        open={suffixOpen}
        anchor={isDesktop ? desktopSuffixBtnRef : mobileSuffixBtnRef}
        onClose={() => setSuffixOpen(false)}
        label="Honorific Suffix"
        width={130}
      >
        <div
          className="anchored-select-content"
          onKeyDown={(event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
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
          <div className="picker-options" role="listbox" aria-label="Honorific Suffix">
            {suffixOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={nameSuffix === opt.value}
                className="picker-option font-gu-rounded"
                onClick={() => {
                  setNameSuffix(opt.value);
                  setSuffixOpen(false);
                  triggerSoftHaptic();
                }}
              >
                <span className="min-w-0 flex-1 font-medium font-gu-rounded text-[14px]">
                  {opt.label}
                </span>
                <Check size={16} strokeWidth={2.2} style={{ opacity: nameSuffix === opt.value ? 1 : 0 }} />
              </button>
            ))}
          </div>
        </div>
      </AnchoredPopover>
    );

    if (!isDesktop) {
      const pageTitle = `Send ${title === 'Pending Payment' ? 'Payment' : title} Message to Client`;
      return (
        <div className="m-compose glass-scroll-page">
          <h2>{pageTitle}</h2>
          <form
            ref={formRef}
            onSubmit={handleSubmit}
            onFocusCapture={handleFocusCapture}
            onBlurCapture={handleBlurCapture}
            data-tour-id="tour-message-form"
          >
            <div className="m-form-group">
              {fields.map((field) => {
                const hasError = Boolean(errors[field.key]);
                return (
                  <div
                    className={`m-form-row ${hasError ? 'm-row-error' : ''}`}
                    key={field.key}
                  >
                    {field.isClientName ? (
                      <div className="flex items-center gap-1.5 flex-none">
                        <label
                          htmlFor={'mobile-instant-' + field.key}
                          className={hasError ? 'm-label-error' : ''}
                        >
                          {field.label}
                        </label>
                        <button
                          type="button"
                          ref={mobileSuffixBtnRef}
                          className="m-name-suffix-pill inline-flex items-center gap-1 text-[#007aff] dark:text-[#0a84ff] font-semibold text-[15px] leading-none whitespace-nowrap"
                          onClick={() => {
                            setSuffixOpen((prev) => !prev);
                            triggerSoftHaptic();
                          }}
                          aria-haspopup="dialog"
                          aria-expanded={suffixOpen}
                          title="Choose honorific suffix (Bhai / Sinh / None)"
                        >
                          <span className="leading-none">
                            {nameSuffix === 'sinh'
                              ? 'Sinh'
                              : nameSuffix === 'none'
                              ? 'None'
                              : 'Bhai'}
                          </span>
                          <ChevronsUpDown size={13} strokeWidth={2.5} className="text-[#007aff] dark:text-[#0a84ff] shrink-0" />
                        </button>
                      </div>
                    ) : (
                      <label
                        htmlFor={'mobile-instant-' + field.key}
                        className={hasError ? 'm-label-error' : ''}
                      >
                        {field.label}
                      </label>
                    )}

                    <div className="m-field-control">
                      <input
                        id={'mobile-instant-' + field.key}
                        ref={field.ref}
                        value={field.value}
                        type={field.kind}
                        className="m-field-input"
                        inputMode={field.kind === 'tel' ? 'numeric' : 'text'}
                        enterKeyHint="next"
                        maxLength={field.key === 'phoneNumber' ? 10 : undefined}
                        placeholder={field.placeholder}
                        onChange={(event) => {
                          const value = event.target.value;
                          field.set(
                            field.key === 'phoneNumber'
                              ? value.replace(/\D/g, '').slice(0, 10)
                              : field.key === 'vehicleNumber'
                              ? value.toUpperCase()
                              : value
                          );
                          clearError(field.key);
                        }}
                        onKeyDown={(event) => handleKeyDown(event, field.next)}
                        aria-invalid={hasError}
                        aria-describedby={hasError ? 'mobile-error-' + field.key : undefined}
                      />
                      <button
                        type="button"
                        aria-label={'Clear ' + field.label}
                        className="m-field-clear-btn"
                        tabIndex={field.value ? 0 : -1}
                        style={{ opacity: field.value ? 0.8 : 0.35 }}
                        onClick={() => {
                          field.set('');
                          clearError(field.key);
                          field.ref.current?.focus();
                          triggerSoftHaptic();
                        }}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {type === 'pending' && (
                <div className={`m-form-row ${Boolean(errors.amount) ? 'm-row-error' : ''}`}>
                  <label
                    htmlFor="mobile-instant-amount"
                    className={Boolean(errors.amount) ? 'm-label-error' : ''}
                  >
                    Amount (₹)
                  </label>
                  <div className="m-field-control">
                    <input
                      id="mobile-instant-amount"
                      ref={amountRef}
                      onKeyDown={(event) => handleKeyDown(event, expiryDateRef)}
                      enterKeyHint="next"
                      type="number"
                      inputMode="decimal"
                      className="m-field-input"
                      value={amount}
                      placeholder="Enter amount"
                      onChange={(event) => {
                        setAmount(event.target.value);
                        clearError('amount');
                      }}
                      aria-invalid={Boolean(errors.amount)}
                      aria-describedby={errors.amount ? 'mobile-error-amount' : undefined}
                    />
                    <button
                      type="button"
                      aria-label="Clear amount"
                      className="m-field-clear-btn"
                      tabIndex={amount ? 0 : -1}
                      style={{ opacity: amount ? 0.8 : 0.35 }}
                      onClick={() => {
                        setAmount('');
                        clearError('amount');
                        amountRef.current?.focus();
                        triggerSoftHaptic();
                      }}
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              )}

              <div className={`m-form-row ${Boolean(errors.expiryDate) ? 'm-row-error' : ''}`}>
                <label
                  htmlFor="mobile-instant-date"
                  className={Boolean(errors.expiryDate) ? 'm-label-error' : ''}
                >
                  {dateLabel}
                </label>
                <div className="m-date-box-wrap">
                  <DatePicker
                    id="mobile-instant-date"
                    ref={expiryDateRef}
                    value={expiryDate}
                    max={type === 'pending' ? todayISO : undefined}
                    onChange={(value) => {
                      setExpiryDate(value);
                      clearError('expiryDate');
                    }}
                    aria-invalid={Boolean(errors.expiryDate)}
                    aria-describedby={errors.expiryDate ? 'mobile-error-date' : undefined}
                    className="m-date-control"
                  />
                </div>
              </div>
            </div>

            <div className="m-compose-actions">
              <MobileChannelActions onWhatsApp={sendWhatsApp} onSms={sendSMS} />
            </div>

            <div className="m-compose-preview-card" data-tour-id="tour-message-preview">
              <div className="m-compose-preview-header">
                <MessageSquare size={15} className="text-[#007aff]" />
                <span>Message Preview</span>
              </div>
              <div className="glass-message-bubble font-gu-rounded" lang="gu">
                {buildMessage({
                  vehicleNumber: vehicleNumber || '[Vehicle Number]',
                  clientName: getClientNameWithSuffix(clientName, nameSuffix) || '[Client Name]',
                  phone: phoneNumber,
                  phoneWithCode: '91' + phoneNumber,
                  expiryDate: expiryDate || '[Expiry Date]',
                  amount: amount || '[Amount]',
                })}
              </div>
            </div>
          </form>
          {suffixPopover}
        </div>
      );
    }
    return (
      <div className="glass-scroll-page glass-compose-page">
        <PageHeading title={title + ' message'} description="Send a reminder using your saved template." />
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          onFocusCapture={handleFocusCapture}
          onBlurCapture={handleBlurCapture}
          className="glass-compose-layout"
        >
          <GlassCard
            tourId="tour-message-form"
            title="Client details"
            description="Enter the recipient and vehicle information."
            icon={<UserRound size={21} />}
          >
            <div className="glass-fields">
              {fields.map((field) => (
                <div className="glass-field" key={field.key}>
                  <div className="glass-field-label-row flex items-center gap-2 mb-1.5">
                    <label htmlFor={'desktop-instant-' + field.key} className="!mb-0 inline-flex items-center">
                      {field.label}
                      <span className="text-[var(--glass-rose)] ml-1">*</span>
                    </label>
                    {field.isClientName && (
                      <button
                        type="button"
                        ref={desktopSuffixBtnRef}
                        className="desktop-name-suffix-pill inline-flex items-center gap-1 text-[#007aff] dark:text-[#0a84ff] font-semibold text-[13px] leading-none whitespace-nowrap px-1.5 py-0.5 rounded-md hover:bg-blue-500/10 active:bg-blue-500/20 transition-all cursor-pointer select-none"
                        onClick={() => {
                          setSuffixOpen((prev) => !prev);
                          triggerSoftHaptic();
                        }}
                        aria-haspopup="dialog"
                        aria-expanded={suffixOpen}
                        title="Choose honorific suffix (Bhai / Sinh / None)"
                      >
                        <span className="leading-none">{nameSuffix === 'sinh' ? 'Sinh' : nameSuffix === 'none' ? 'None' : 'Bhai'}</span>
                        <ChevronsUpDown size={12} strokeWidth={2.5} className="text-[#007aff] dark:text-[#0a84ff] shrink-0" />
                      </button>
                    )}
                  </div>
                  <div className="glass-input-wrap">
                    <input
                      id={'desktop-instant-' + field.key}
                      ref={field.ref}
                      value={field.value}
                      type={field.kind}
                      maxLength={field.key === 'phoneNumber' ? 10 : undefined}
                      inputMode={field.kind === 'tel' ? 'numeric' : 'text'}
                      placeholder={field.placeholder}
                      onFocus={handleFieldFocus}
                      onChange={(event) => {
                        const value = event.target.value;
                        field.set(
                          field.key === 'phoneNumber'
                            ? value.replace(/\D/g, '').slice(0, 10)
                            : field.key === 'vehicleNumber'
                              ? value.toUpperCase()
                              : value,
                        );
                        clearError(field.key);
                      }}
                      onKeyDown={(event) => handleKeyDown(event, field.next)}
                      aria-invalid={Boolean(errors[field.key])}
                      aria-describedby={errors[field.key] ? 'desktop-error-' + field.key : undefined}
                    />
                    {field.value && (
                      <button
                        type="button"
                        aria-label={'Clear ' + field.label.toLowerCase()}
                        onClick={() => {
                          field.set('');
                          clearError(field.key);
                          field.ref.current?.focus({ preventScroll: isDesktop });
                          triggerSoftHaptic();
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <FieldFeedback id={'desktop-error-' + field.key} message={errors[field.key]} />
                </div>
              ))}
              <div className="glass-field">
                <label htmlFor="desktop-instant-date">
                  {dateLabel}
                  <span>*</span>
                </label>
                <DatePicker
                  id="desktop-instant-date"
                  ref={expiryDateRef}
                  value={expiryDate}
                  max={type === 'pending' ? todayISO : undefined}
                  onFocus={handleFieldFocus}
                  onChange={(value) => {
                    setExpiryDate(value);
                    clearError('expiryDate');
                  }}
                  onKeyDown={(event) => handleKeyDown(event, type === 'pending' ? amountRef : vehicleNumberRef)}
                  aria-invalid={Boolean(errors.expiryDate)}
                  aria-describedby={errors.expiryDate ? 'desktop-instant-date-error' : undefined}
                  className="glass-date-button"
                />
                <FieldFeedback id="desktop-instant-date-error" message={errors.expiryDate} />
              </div>
              {type === 'pending' && (
                <div className="glass-field">
                  <label htmlFor="desktop-instant-amount">
                    Amount (₹)<span>*</span>
                  </label>
                  <input
                    id="desktop-instant-amount"
                    ref={amountRef}
                    type="number"
                    value={amount}
                    placeholder="Enter amount"
                    onFocus={handleFieldFocus}
                    onChange={(event) => {
                      setAmount(event.target.value);
                      clearError('amount');
                    }}
                    onKeyDown={(event) => handleKeyDown(event, vehicleNumberRef)}
                    aria-invalid={Boolean(errors.amount)}
                    aria-describedby={errors.amount ? 'desktop-instant-amount-error' : undefined}
                  />
                  <FieldFeedback id="desktop-instant-amount-error" message={errors.amount} />
                </div>
              )}
            </div>
            {supportsOpenWA() && (
              <div className="glass-openwa-send-bar">
                <span className={`glass-openwa-pill ${openwaConnected ? 'online' : 'offline'}`}>
                  <i />
                  {openwaConnected === null
                    ? 'Checking OpenWA…'
                    : openwaConnected
                      ? 'OpenWA connected · sends instantly'
                      : 'OpenWA offline · uses WhatsApp Web'}
                </span>
              </div>
            )}
            <div className="glass-form-actions">
              <button type="button" className="glass-button green" onClick={sendWhatsApp} disabled={sendingWhatsApp}>
                {sendingWhatsApp ? <IosSpinner size={16} color="#ffffff" /> : <WhatsAppIcon className="h-5 w-5" />}
                {sendingWhatsApp
                  ? sendPhase === 'sending'
                    ? 'Sending via OpenWA…'
                    : 'Checking OpenWA…'
                  : 'WhatsApp'}
              </button>
              <button type="button" className="glass-button primary" onClick={sendSMS}>
                <SmsIcon className="h-5 w-5" />
                SMS
              </button>
            </div>
            {sendStatusNotice && (
              <p role="status" className={`glass-send-status ${sendStatusNotice.tone}`}>
                {sendStatusNotice.text}
              </p>
            )}
          </GlassCard>
          <GlassCard
            tourId="tour-message-preview"
            title="Message preview"
            description="Your current template and signature."
            icon={<MessageSquare size={21} />}
            className="glass-preview-card"
          >
            <div className="glass-message-bubble" lang="gu">
              {buildMessage({
                vehicleNumber: vehicleNumber || '[Vehicle Number]',
                clientName: getClientNameWithSuffix(clientName, nameSuffix) || '[Client Name]',
                phone: phoneNumber,
                phoneWithCode: '91' + phoneNumber,
                expiryDate: expiryDate || '[Expiry Date]',
                amount: amount || '[Amount]',
              })}
            </div>
            <p className="glass-footnote">
              The selected channel opens with your message. Required fields are checked before you continue.
            </p>
          </GlassCard>
        </form>
        {suffixPopover}
      </div>
    );
  }

};

export default FormPage;

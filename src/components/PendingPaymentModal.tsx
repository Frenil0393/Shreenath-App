import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { CalendarDays, History, IndianRupee, Wallet, X } from 'lucide-react';
import Check from './icons/Checkmark';
import { WhatsAppIcon } from './icons/MessagingIcons';
import ModalBackdrop from './ModalBackdrop';
import MobileDialog from './mobile/MobileDialog';
import DatePicker from './DatePicker';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import type { ClientRecord } from '../types';
import { localDateISO } from '../utils/calendar';
import {
  formatPendingAmountValue,
  formatRupeeDisplay,
  getPendingPaymentSummary,
  parsePendingAmount,
} from '../utils/pendingPayments';

export interface PendingPaymentTarget {
  recordId: string;
  year: string;
  vehicleNumber: string;
  clientName: string;
  phoneNumber: string;
  pending: NonNullable<ClientRecord['pending']>;
}

interface PendingPaymentModalProps {
  target: PendingPaymentTarget | null;
  onClose: () => void;
  onConfirm: (payload: {
    target: PendingPaymentTarget;
    amount: string;
    date: string;
    note?: string;
    sendWhatsAppReceipt: boolean;
  }) => void;
}

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank'] as const;
type PaymentMode = (typeof PAYMENT_MODES)[number];

const PendingPaymentModal: React.FC<PendingPaymentModalProps> = ({ target, onClose, onConfirm }) => {
  const titleId = useId();
  const isDesktop = useDesktopLayout();
  const [amountInput, setAmountInput] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => localDateISO(new Date()));
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [sendReceipt, setSendReceipt] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const summary = useMemo(() => getPendingPaymentSummary(target?.pending), [target?.pending]);

  useEffect(() => {
    if (!target) return;
    setAmountInput('');
    setPaymentDate(localDateISO(new Date()));
    setPaymentMode('Cash');
    setSendReceipt(false);
    setSubmitAttempted(false);
    setShowHistory(false);
  }, [target]);

  useEffect(() => {
    if (!target || !isDesktop) return;
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      if (document.querySelector('[role="alertdialog"]') || document.querySelector('.anchored-popover')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [target, isDesktop, onClose]);

  if (typeof document === 'undefined') return null;

  const parsedInput = parsePendingAmount(amountInput);
  const isOverRemaining = summary.remaining > 0 && parsedInput > summary.remaining;
  const remainingAfter =
    parsedInput > 0 && !isOverRemaining
      ? Math.max(0, Math.round((summary.remaining - parsedInput) * 100) / 100)
      : summary.remaining;
  const willSettle = parsedInput > 0 && !isOverRemaining && remainingAfter <= 0;
  const hasValidPhone = (target?.phoneNumber || '').replace(/\D/g, '').length >= 10;
  const halfAmount = summary.remaining >= 20 ? Math.round((summary.remaining / 2) * 100) / 100 : 0;

  const balanceTone: 'neutral' | 'active' | 'settled' | 'error' =
    isOverRemaining || (submitAttempted && parsedInput <= 0)
      ? 'error'
      : willSettle
        ? 'settled'
        : parsedInput > 0
          ? 'active'
          : 'neutral';

  const balanceText = isOverRemaining
    ? `Amount cannot exceed ₹${formatRupeeDisplay(summary.remaining)}`
    : submitAttempted && parsedInput <= 0
      ? 'Enter a valid amount greater than ₹0'
      : willSettle
        ? 'Full balance cleared (30-day archive)'
        : parsedInput > 0
          ? 'Remaining due after payment'
          : 'Remaining balance due';

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!target) return;
    setSubmitAttempted(true);
    const payVal = parsePendingAmount(amountInput);
    if (payVal <= 0) return;
    if (summary.remaining > 0 && payVal > summary.remaining) return;
    onConfirm({
      target,
      amount: formatPendingAmountValue(payVal),
      date: paymentDate || localDateISO(new Date()),
      note: paymentMode,
      sendWhatsAppReceipt: sendReceipt && hasValidPhone,
    });
  };

  const titleText = 'Receive payment (જમા)';
  const submitLabel = willSettle ? 'Settle ₹0 due' : 'Record payment';

  return createPortal(
    <AnimatePresence>
      {target &&
        (isDesktop ? (
          <ModalBackdrop
            className="desktop-form-backdrop fixed inset-0 z-[140] flex items-center justify-center px-4"
            onClick={onClose}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="desktop-form-panel desktop-payment-panel w-full max-w-md lg:max-w-4xl overflow-hidden rounded-3xl border border-black/5 bg-white/95 shadow-2xl dark:border-white/10 dark:bg-[rgba(28,28,30,0.95)]"
            >
              <form className="glass-record-editor" onSubmit={handleSubmit} noValidate>
                <header className="glass-editor-header">
                  <span className="glass-tile-icon">
                    <IndianRupee size={22} />
                  </span>
                  <div>
                    <span className="glass-eyebrow">Pending payment · {target.vehicleNumber}</span>
                    <h2 id={titleId}>{titleText}</h2>
                  </div>
                  <button
                    type="button"
                    className="glass-icon-action"
                    aria-label="Close payment form"
                    onClick={onClose}
                  >
                    <X size={20} />
                  </button>
                </header>

                <div className="glass-editor-body overflow-y-auto">
                  <section className="glass-editor-section">
                    <h3>
                      <Wallet size={17} />
                      Client balance
                    </h3>
                    <div className="glass-payment-hero">
                      <div className="glass-payment-hero-meta">
                        <strong>{target.clientName || 'Unnamed client'}</strong>
                        <small>
                          {target.vehicleNumber}
                          {summary.hasPartialHistory
                            ? ` · Paid ₹${formatRupeeDisplay(summary.paidTotal)} of ₹${formatRupeeDisplay(summary.originalTotal)}`
                            : ''}
                        </small>
                      </div>

                      {summary.hasPartialHistory && (
                        <button
                          type="button"
                          className="glass-button secondary !min-h-[32px] !py-1 !px-3 text-xs"
                          onClick={() => setShowHistory((prev) => !prev)}
                        >
                          <History size={13} />
                          <span>{showHistory ? 'Hide' : `${summary.payments.length} paid`}</span>
                        </button>
                      )}

                      <div className="glass-payment-hero-amount">
                        <span>Balance due</span>
                        <strong>₹{formatRupeeDisplay(summary.remaining)}</strong>
                      </div>
                    </div>

                    {showHistory && summary.payments.length > 0 && (
                      <div className="glass-payment-log-list">
                        {summary.payments.map((entry) => (
                          <div key={entry.id} className="glass-payment-log-row">
                            <span>
                              {entry.date.split('-').reverse().join('/')}
                              {entry.note ? ` · ${entry.note}` : ''}
                            </span>
                            <strong>+₹{formatRupeeDisplay(parsePendingAmount(entry.amount))}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="glass-editor-section">
                    <h3>
                      <CalendarDays size={17} />
                      Payment details
                    </h3>

                    <div className="glass-fields">
                      <div className="glass-field">
                        <label htmlFor={`${titleId}-amount`}>
                          Received amount (₹)
                          <span>*</span>
                        </label>
                        <input
                          id={`${titleId}-amount`}
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          placeholder="Enter amount"
                          value={amountInput}
                          autoFocus
                          aria-required="true"
                          aria-invalid={isOverRemaining || (submitAttempted && parsedInput <= 0)}
                          onChange={(e) => {
                            setAmountInput(e.target.value);
                            setSubmitAttempted(false);
                          }}
                        />
                      </div>

                      <div className="glass-field">
                        <label>Quick fill (50% / 100%)</label>
                        <div
                          className={
                            halfAmount > 0
                              ? 'glass-payment-grid-actions'
                              : 'glass-payment-grid-actions !grid-cols-1'
                          }
                        >
                          {halfAmount > 0 && (
                            <button
                              type="button"
                              className="glass-button secondary"
                              onClick={() => {
                                setAmountInput(formatPendingAmountValue(halfAmount));
                                setSubmitAttempted(false);
                              }}
                            >
                              50% · ₹{formatRupeeDisplay(halfAmount)}
                            </button>
                          )}
                          <button
                            type="button"
                            className="glass-button green-soft"
                            onClick={() => {
                              setAmountInput(formatPendingAmountValue(summary.remaining));
                              setSubmitAttempted(false);
                            }}
                          >
                            100% · ₹{formatRupeeDisplay(summary.remaining)}
                          </button>
                        </div>
                      </div>

                      <div className="glass-field">
                        <label htmlFor={`${titleId}-date`}>
                          Payment date
                          <span>*</span>
                        </label>
                        <DatePicker
                          id={`${titleId}-date`}
                          value={paymentDate}
                          max={localDateISO(new Date())}
                          onChange={(next) => setPaymentDate(next || localDateISO(new Date()))}
                          placeholder="Today"
                          className="glass-date-button"
                        />
                      </div>

                      <div className="glass-field">
                        <label>Payment mode</label>
                        <div className="glass-payment-grid-modes" role="radiogroup" aria-label="Payment mode">
                          {PAYMENT_MODES.map((mode) => {
                            const active = paymentMode === mode;
                            return (
                              <button
                                key={mode}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                className={`glass-button ${active ? 'primary' : 'secondary'}`}
                                onClick={() => setPaymentMode(mode)}
                              >
                                {mode}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div
                      className="glass-payment-balance-bar"
                      data-tone={balanceTone}
                      role={balanceTone === 'error' ? 'alert' : 'status'}
                    >
                      <span>{balanceText}</span>
                      <strong>
                        ₹{formatRupeeDisplay(isOverRemaining ? summary.remaining : remainingAfter)}
                      </strong>
                    </div>

                    {hasValidPhone && (
                      <label className="glass-payment-receipt-row">
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <WhatsAppIcon className="h-[17px] w-[17px] text-[#25d366] shrink-0" />
                          <span className="truncate">Send WhatsApp payment receipt (રસીદ)</span>
                        </span>
                        <span className="relative inline-flex items-center cursor-pointer flex-none">
                          <input
                            type="checkbox"
                            checked={sendReceipt}
                            onChange={(e) => setSendReceipt(e.target.checked)}
                            className="sr-only peer"
                          />
                          <span className="m-payment-switch-track" />
                        </span>
                      </label>
                    )}
                  </section>
                </div>

                <footer className="glass-editor-footer">
                  <small>Fields marked * are required</small>
                  <button type="button" className="glass-button secondary" onClick={onClose}>
                    Cancel
                  </button>
                  <button type="submit" className="glass-button primary">
                    <Check size={17} />
                    {submitLabel}
                  </button>
                </footer>
              </form>
            </div>
          </ModalBackdrop>
        ) : (
          <MobileDialog labelledBy={titleId} label={titleText} onClose={onClose} origin="center">
            <form className="m-editor" onSubmit={handleSubmit} noValidate>
              <header className="sr-only">
                <h2 id={titleId}>{titleText}</h2>
              </header>

              <div className="m-payment-summary-strip" data-drag-handle="true">
                <div className="m-payment-summary-client">
                  <strong>{target.vehicleNumber}</strong>
                  <small>
                    {target.clientName || 'Unnamed client'}
                    {summary.hasPartialHistory ? ` · Paid ₹${formatRupeeDisplay(summary.paidTotal)}` : ''}
                  </small>
                </div>
                {summary.hasPartialHistory && (
                  <button
                    type="button"
                    onClick={() => setShowHistory((prev) => !prev)}
                    className="m-payment-chip !h-7 !text-[11px]"
                  >
                    <History size={11} />
                    {showHistory ? 'Hide' : `${summary.payments.length}`}
                  </button>
                )}
                <div className="m-payment-summary-due">
                  <small>Balance due</small>
                  <strong>₹{formatRupeeDisplay(summary.remaining)}</strong>
                </div>
              </div>

              <div className="m-editor-scroll">
                <div className="m-form-group">
                  <div className="m-form-row">
                    <label htmlFor={`${titleId}-m-amount`}>Amount (₹)</label>
                    <div className="m-field-control">
                      <input
                        id={`${titleId}-m-amount`}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        className="m-field-input"
                        placeholder="Enter amount"
                        value={amountInput}
                        onChange={(e) => {
                          setAmountInput(e.target.value);
                          setSubmitAttempted(false);
                        }}
                      />
                      <button
                        type="button"
                        aria-label="Clear amount"
                        className="m-field-clear-btn"
                        tabIndex={amountInput ? 0 : -1}
                        style={{ opacity: amountInput ? 0.8 : 0.35 }}
                        onClick={() => {
                          setAmountInput('');
                          setSubmitAttempted(false);
                          document.getElementById(`${titleId}-m-amount`)?.focus();
                        }}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="m-form-row">
                    <label>Quick fill</label>
                    <div className="m-payment-chip-group">
                      {halfAmount > 0 && (
                        <button
                          type="button"
                          className={`m-payment-chip ${amountInput === formatPendingAmountValue(halfAmount) ? 'is-active' : ''}`}
                          onClick={() => {
                            setAmountInput(formatPendingAmountValue(halfAmount));
                            setSubmitAttempted(false);
                          }}
                        >
                          50%
                        </button>
                      )}
                      <button
                        type="button"
                        className={`m-payment-chip ${amountInput === formatPendingAmountValue(summary.remaining) ? 'is-green' : ''}`}
                        onClick={() => {
                          setAmountInput(formatPendingAmountValue(summary.remaining));
                          setSubmitAttempted(false);
                        }}
                      >
                        100%
                      </button>
                    </div>
                  </div>

                  <div className="m-form-row">
                    <label htmlFor={`${titleId}-m-date`}>Date</label>
                    <div className="m-date-box-wrap">
                      <DatePicker
                        id={`${titleId}-m-date`}
                        value={paymentDate}
                        max={localDateISO(new Date())}
                        onChange={(next) => setPaymentDate(next || localDateISO(new Date()))}
                        placeholder="Today"
                        className="m-date-control"
                      />
                    </div>
                  </div>

                  <div className="m-form-row">
                    <label>Mode</label>
                    <div className="m-payment-chip-group" role="radiogroup" aria-label="Payment mode">
                      {PAYMENT_MODES.map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          role="radio"
                          aria-checked={paymentMode === mode}
                          className={`m-payment-chip ${paymentMode === mode ? 'is-active' : ''}`}
                          onClick={() => setPaymentMode(mode)}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  {hasValidPhone && (
                    <label className="m-form-row cursor-pointer select-none">
                      <span className="inline-flex items-center gap-2 text-[14px] font-medium">
                        <WhatsAppIcon className="h-[17px] w-[17px] text-[#25d366] shrink-0" />
                        <span>WhatsApp receipt</span>
                      </span>
                      <span className="relative inline-flex items-center cursor-pointer flex-none">
                        <input
                          type="checkbox"
                          checked={sendReceipt}
                          onChange={(e) => setSendReceipt(e.target.checked)}
                          className="sr-only peer"
                        />
                        <span className="m-payment-switch-track" />
                      </span>
                    </label>
                  )}

                  <div
                    className="m-form-row m-payment-balance-row"
                    data-tone={balanceTone}
                    role={balanceTone === 'error' ? 'alert' : 'status'}
                  >
                    <label className="m-payment-balance-label">
                      {isOverRemaining
                        ? `Max ₹${formatRupeeDisplay(summary.remaining)}`
                        : submitAttempted && parsedInput <= 0
                          ? 'Enter amount > ₹0'
                          : willSettle
                            ? 'Cleared'
                            : parsedInput > 0
                              ? 'Remaining due'
                              : 'Balance due'}
                    </label>
                    <span className="m-payment-balance-value">
                      ₹{formatRupeeDisplay(isOverRemaining ? summary.remaining : remainingAfter)}
                    </span>
                  </div>
                </div>

                {showHistory && summary.payments.length > 0 && (
                  <div className="m-payment-history-inline">
                    {summary.payments.map((entry) => (
                      <div key={entry.id} className="m-payment-history-line">
                        <span>
                          {entry.date.split('-').reverse().join('/')}
                          {entry.note ? ` · ${entry.note}` : ''}
                        </span>
                        <strong>+₹{formatRupeeDisplay(parsePendingAmount(entry.amount))}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <footer className="m-dialog-footer">
                <button type="button" className="m-form-cancel-btn" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="m-form-save-btn">
                  {willSettle ? 'Settle ₹0' : 'Save'}
                </button>
              </footer>
            </form>
          </MobileDialog>
        ))}
    </AnimatePresence>,
    document.body,
  );
};

export default PendingPaymentModal;

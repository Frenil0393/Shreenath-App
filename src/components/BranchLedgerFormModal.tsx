import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowDownLeft, ArrowUpRight, CalendarCheck2, X } from 'lucide-react';
import AppleModalSurface from './AppleModalSurface';
import MobileDialog from './mobile/MobileDialog';
import IosDialog from './IosDialog';
import DatePicker from './DatePicker';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import type { BranchLedgerDirection } from '../types';
import type { LedgerFormInitialValues } from '../hooks/useBranchLedgerController';
import { normalizeLedgerAmount } from '../utils/branchLedger';
import { localDateISO } from '../utils/calendar';
import { appleUnitSpring } from '../utils/motion';

interface BranchLedgerFormModalProps {
  initialValues: LedgerFormInitialValues | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    direction: BranchLedgerDirection;
    amount: number;
    date: string;
    settledDate?: string | null;
    note: string;
  }) => boolean;
}

const BranchLedgerFormModal: React.FC<BranchLedgerFormModalProps> = ({
  initialValues,
  onClose,
  onSave,
}) => {
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const openCountRef = useRef(0);
  const wasOpenRef = useRef(false);
  const isOpen = Boolean(initialValues);
  if (isOpen && !wasOpenRef.current) {
    openCountRef.current += 1;
  }
  wasOpenRef.current = isOpen;

  useEffect(() => {
    if (!initialValues) {
      setShowDiscardConfirm(false);
    }
  }, [initialValues]);

  const handleConfirmDiscard = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setShowDiscardConfirm(false);
    onClose();
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      <AnimatePresence>
        {initialValues && (
          <BranchLedgerFormSession
            key={`ledger-form-session-${openCountRef.current}`}
            initialValues={initialValues}
            onCloseClean={handleConfirmDiscard}
            onRequestDiscard={() => setShowDiscardConfirm(true)}
            onSave={onSave}
          />
        )}
      </AnimatePresence>

      <IosDialog
        isOpen={showDiscardConfirm}
        onClose={() => setShowDiscardConfirm(false)}
        onConfirm={handleConfirmDiscard}
        title="Discard changes?"
        message="You have unsaved edits. Are you sure you want to close without saving?"
        type="confirm"
        confirmText="Discard"
        cancelText="Keep Editing"
      />
    </>,
    document.body,
  );
};

interface BranchLedgerFormSessionProps {
  initialValues: LedgerFormInitialValues;
  onCloseClean: () => void;
  onRequestDiscard: () => void;
  onSave: BranchLedgerFormModalProps['onSave'];
}

const BranchLedgerFormSession: React.FC<BranchLedgerFormSessionProps> = ({
  initialValues,
  onCloseClean,
  onRequestDiscard,
  onSave,
}) => {
  const titleId = useId();
  const isDesktop = useDesktopLayout();
  const amountInputRef = useRef<HTMLInputElement>(null);
  const reducedMotion = useReducedMotion();

  const initialSnapshot = useMemo(
    () => ({
      direction: initialValues.direction,
      amountText: initialValues.amount,
      date: initialValues.date || localDateISO(new Date()),
      settledDate: initialValues.settledDate || null,
      note: initialValues.note,
    }),
    // Snapshot initial form values once per modal session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [direction, setDirection] = useState<BranchLedgerDirection>(initialSnapshot.direction);
  const [amountText, setAmountText] = useState(initialSnapshot.amountText);
  const [date, setDate] = useState(initialSnapshot.date);
  const [settledDate, setSettledDate] = useState<string | null>(initialSnapshot.settledDate);
  const [note, setNote] = useState(initialSnapshot.note);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isDesktop) return;
    const t = window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(t);
  }, [isDesktop]);

  const isEditing = Boolean(initialValues.id);
  const formHeading = isEditing ? 'Edit Ledger Entry' : 'New Branch Ledger Entry';

  const hasChanges = useMemo(() => {
    if (!isEditing) {
      return (
        amountText.trim() !== '' ||
        note.trim() !== '' ||
        direction !== initialSnapshot.direction ||
        date !== initialSnapshot.date
      );
    }
    return (
      direction !== initialSnapshot.direction ||
      amountText.trim() !== initialSnapshot.amountText.trim() ||
      date !== initialSnapshot.date ||
      (settledDate ?? null) !== (initialSnapshot.settledDate ?? null) ||
      note !== initialSnapshot.note
    );
  }, [isEditing, amountText, note, direction, date, settledDate, initialSnapshot]);

  const handleRequestClose = useCallback(() => {
    if (hasChanges) {
      onRequestDiscard();
    } else {
      onCloseClean();
    }
  }, [hasChanges, onCloseClean, onRequestDiscard]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const validAmount = normalizeLedgerAmount(amountText);
    if (!validAmount) {
      setErrorMsg('Please enter a valid amount greater than ₹0.');
      amountInputRef.current?.focus();
      return;
    }
    const cleanNote = note.trim();
    if (!cleanNote) {
      setErrorMsg('Please enter a short note explaining the reason.');
      return;
    }

    onSave({
      id: initialValues.id,
      direction,
      amount: validAmount,
      date: date || localDateISO(new Date()),
      settledDate,
      note: cleanNote,
    });
  };

  const renderFormBody = () => (
    <>
      {/* 1. Who Takes (+ / -) */}
      <div>
        <span className="block text-[12px] font-semibold text-[#6e6e73] dark:text-[#98989d] mb-2">
          Who takes this amount?
        </span>
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Ledger direction">
          <motion.button
            type="button"
            role="radio"
            aria-checked={direction === 'jamkandorna_receives'}
            whileTap={reducedMotion ? undefined : { scale: 0.97 }}
            transition={appleUnitSpring}
            onClick={() => {
              setDirection('jamkandorna_receives');
              setErrorMsg(null);
            }}
            className={`ledger-modal-dir-tile flex flex-col items-start gap-0.5 rounded-[14px] border px-3 py-2.5 text-left transition-colors cursor-pointer outline-none focus:outline-none ${
              direction === 'jamkandorna_receives'
                ? 'border-[#0a84ff] bg-[#007aff]/15 text-[#005bb5] dark:bg-[#0a84ff]/20 dark:text-[#66b3ff] shadow-sm'
                : 'border-black/10 dark:border-white/15 bg-[#f1f2f4]/70 dark:bg-[#2c2c2e] text-black dark:text-white hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c]'
            }`}
          >
            <div className="flex items-center gap-1 text-[12.5px] font-bold whitespace-nowrap">
              <ArrowDownLeft size={14} className="shrink-0 text-[#16a34a] dark:text-[#34d399]" />
              <span>Jamkandorna (+)</span>
            </div>
            <span className="text-[11px] opacity-80 leading-snug">
              Takes from Dhoraji
            </span>
          </motion.button>

          <motion.button
            type="button"
            role="radio"
            aria-checked={direction === 'dhoraji_receives'}
            whileTap={reducedMotion ? undefined : { scale: 0.97 }}
            transition={appleUnitSpring}
            onClick={() => {
              setDirection('dhoraji_receives');
              setErrorMsg(null);
            }}
            className={`ledger-modal-dir-tile flex flex-col items-start gap-0.5 rounded-[14px] border px-3 py-2.5 text-left transition-colors cursor-pointer outline-none focus:outline-none ${
              direction === 'dhoraji_receives'
                ? 'border-[#ff9500] bg-[#ff9500]/15 text-[#b25900] dark:bg-[#ff9f0a]/20 dark:text-[#ffb340] shadow-sm'
                : 'border-black/10 dark:border-white/15 bg-[#f1f2f4]/70 dark:bg-[#2c2c2e] text-black dark:text-white hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c]'
            }`}
          >
            <div className="flex items-center gap-1 text-[12.5px] font-bold whitespace-nowrap">
              <ArrowUpRight size={14} className="shrink-0 text-[#ea580c] dark:text-[#fb923c]" />
              <span>Dhoraji (-)</span>
            </div>
            <span className="text-[11px] opacity-80 leading-snug">
              Takes from JK
            </span>
          </motion.button>
        </div>
      </div>

      {/* 2 & 3. Amount + Entry Date (Default Today) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#98989d]">
            Amount (₹)
          </span>
          <input
            ref={amountInputRef}
            type="number"
            inputMode="decimal"
            step="any"
            min="1"
            placeholder="0"
            value={amountText}
            onChange={(e) => {
              setAmountText(e.target.value);
              setErrorMsg(null);
            }}
            className="ledger-modal-amount-input h-11 w-full rounded-full border border-black/[0.08] dark:border-white/10 bg-[#f1f2f4] dark:bg-[#2c2c2e] px-4 text-[15px] font-semibold text-[#1c1c1e] dark:text-white tabular-nums outline-none focus:border-[#007aff] transition-colors"
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#98989d]">
            Entry Date
          </span>
          <DatePicker
            value={date}
            onChange={(nextDate) => {
              setDate(nextDate || localDateISO(new Date()));
              setErrorMsg(null);
            }}
            placeholder="Select date"
            className="ledger-modal-date-btn w-full justify-between"
          />
        </div>
      </div>

      {/* Settled Date appears cleanly only when editing an already settled entry */}
      {isEditing && settledDate && (
        <div className="rounded-[14px] border border-[#16a34a]/25 bg-[#16a34a]/[0.06] p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[#15803d] dark:text-[#34d399] inline-flex items-center gap-1.5">
              <CalendarCheck2 size={14} />
              <span>Settled Date</span>
            </span>
            <button
              type="button"
              onClick={() => setSettledDate(null)}
              className="ledger-modal-action-btn px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-[#6e6e73] dark:text-[#d1d1d6] bg-black/5 dark:bg-white/10"
            >
              Mark Open
            </button>
          </div>
          <DatePicker
            value={settledDate}
            onChange={(next) => setSettledDate(next || localDateISO(new Date()))}
            placeholder="Settled date"
            className="ledger-modal-date-btn w-full justify-between"
          />
        </div>
      )}

      {/* 4. Reason / Note */}
      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#98989d]">
          Reason / Note (કેમ લેવાના / આપ્યા)
        </span>
        <textarea
          rows={2}
          maxLength={240}
          placeholder="e.g. Cash sent with driver, RTO fee paid for Dhoraji vehicle GJ03…"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setErrorMsg(null);
          }}
          className="w-full min-h-[76px] resize-none rounded-[14px] border border-black/[0.08] dark:border-white/10 bg-[#f1f2f4] dark:bg-[#2c2c2e] px-3.5 py-2.5 text-[14px] text-[#1c1c1e] dark:text-white outline-none focus:border-[#007aff] transition-colors"
        />
      </label>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[12px] bg-[#ff3b30]/15 border border-[#ff3b30]/25 px-3 py-2 text-[12.5px] font-medium text-[#d70015] dark:text-[#ff6961]"
        >
          {errorMsg}
        </div>
      )}
    </>
  );

  if (!isDesktop) {
    return (
      <MobileDialog
        labelledBy={titleId}
        label={formHeading}
        onClose={handleRequestClose}
        origin={isEditing ? 'center' : 'fab'}
      >
        <div
          data-drag-handle="true"
          className="flex items-center justify-between gap-3 px-4 pt-1 pb-3 border-b border-black/[0.06] dark:border-white/10 flex-none touch-none select-none"
        >
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[16px] font-bold tracking-tight text-black dark:text-white m-0 leading-snug truncate"
            >
              {formHeading}
            </h2>
            <p className="text-[11.5px] text-[#6e6e73] dark:text-[#98989d] mt-0.5 mb-0 leading-tight truncate">
              Jamkandorna ↔ Dhoraji mutual Hisab
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="Close form"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#f1f2f4] dark:bg-[#2c2c2e] text-[#6e6e73] dark:text-[#d1d1d6] shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col min-h-0 flex-1 overflow-hidden"
          noValidate
        >
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <div className="p-4 flex flex-col gap-3.5">
              {renderFormBody()}
            </div>
          </div>

          <footer className="m-dialog-footer">
            <button
              type="button"
              onClick={handleRequestClose}
              className="m-form-cancel-btn"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="m-form-save-btn"
            >
              {isEditing ? 'Update' : 'Save'}
            </button>
          </footer>
        </form>
      </MobileDialog>
    );
  }

  return (
    <AppleModalSurface
      onClose={handleRequestClose}
      zIndexClass="z-[140]"
      containerClassName="p-3 sm:p-4"
      panelClassName="w-full max-w-[480px] max-h-[92vh] overflow-hidden rounded-[24px] bg-white dark:bg-[#1c1c1e] border border-black/10 dark:border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.2)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.65)] flex flex-col outline-none focus:outline-none"
      panelStyle={{ fontFamily: 'var(--apple-font), var(--apple-gu-font)' }}
      ariaLabel={formHeading}
    >
      {({ onHeaderPointerDown }) => (
        <>
          <div
            onPointerDown={onHeaderPointerDown}
            className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-black/[0.06] dark:border-white/10 flex-none"
          >
            <div>
              <h2
                id={titleId}
                className="text-[17px] font-bold tracking-tight text-black dark:text-white m-0"
              >
                {formHeading}
              </h2>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] mt-0.5 mb-0">
                Jamkandorna ↔ Dhoraji mutual Hisab entry
              </p>
            </div>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Close form"
              className="w-8 h-8 rounded-full flex items-center justify-center bg-black/5 dark:bg-white/10 text-[#6e6e73] dark:text-[#d1d1d6] hover:bg-black/10 dark:hover:bg-white/15 shrink-0"
            >
              <X size={15} />
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4"
            noValidate
          >
            {renderFormBody()}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={handleRequestClose}
                className="m-form-cancel-btn w-full h-11 rounded-full bg-[#f1f2f4] dark:bg-[#2c2c2e] text-[15px] font-semibold text-[#ff3b30] dark:text-[#ff453a] hover:opacity-90 transition-opacity"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="m-form-save-btn w-full h-11 rounded-full bg-[#007aff] text-white text-[15px] font-semibold shadow-[0_4px_14px_rgba(0,122,255,0.32)] hover:opacity-95 transition-opacity"
              >
                {isEditing ? 'Update' : 'Save'}
              </button>
            </div>
          </form>
        </>
      )}
    </AppleModalSurface>
  );
};

export default BranchLedgerFormModal;

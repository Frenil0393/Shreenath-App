import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { CalendarCheck2, CheckCircle2, X } from 'lucide-react';
import AppleModalSurface from './AppleModalSurface';
import MobileDialog from './mobile/MobileDialog';
import DatePicker from './DatePicker';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import type { LedgerSettleTarget } from '../hooks/useBranchLedgerController';
import {
  formatLedgerDateShort,
  formatRupee,
  formatSignedRupee,
} from '../utils/branchLedger';
import { localDateISO } from '../utils/calendar';

interface BranchLedgerSettleModalProps {
  target: LedgerSettleTarget;
  onClose: () => void;
  onConfirm: (settledDateIso: string) => void;
}

const BranchLedgerSettleModal: React.FC<BranchLedgerSettleModalProps> = ({
  target,
  onClose,
  onConfirm,
}) => {
  const titleId = useId();
  const isDesktop = useDesktopLayout();
  const [settledDate, setSettledDate] = useState(() => localDateISO(new Date()));

  useEffect(() => {
    if (target) {
      setSettledDate(localDateISO(new Date()));
    }
  }, [target]);

  if (typeof document === 'undefined') return null;

  const titleText =
    target?.mode === 'single' ? 'Settle Ledger Entry' : 'Settle Current Hisab';

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onConfirm(settledDate || localDateISO(new Date()));
  };

  const renderSettleBody = () => {
    if (!target) return null;
    return (
      <>
        <div className="rounded-[14px] border border-black/10 dark:border-white/10 bg-[#f1f2f4]/70 dark:bg-[#2c2c2e] p-3.5 flex flex-col gap-1.5">
          {target.mode === 'single' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#98989d]">
                  Entry Date: {formatLedgerDateShort(target.row.date)}
                </span>
                <span
                  className={`text-[14px] font-bold tabular-nums ${
                    target.row.direction === 'jamkandorna_receives'
                      ? 'text-[#15803d] dark:text-[#34d399]'
                      : 'text-[#c2410c] dark:text-[#fb923c]'
                  }`}
                >
                  {target.row.direction === 'jamkandorna_receives' ? '+' : '-'}
                  {formatRupee(target.row.amount)}
                </span>
              </div>
              <p className="text-[14px] font-semibold text-black dark:text-white m-0">
                {target.row.note || 'No note'}
              </p>
              <span className="text-[11.5px] text-[#6e6e73] dark:text-[#98989d]">
                {target.row.direction === 'jamkandorna_receives'
                  ? 'Jamkandorna to take from Dhoraji'
                  : 'Dhoraji to take from Jamkandorna'}
              </span>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#98989d]">
                  {target.count} open {target.count === 1 ? 'entry' : 'entries'}
                </span>
                <span className="text-[15px] font-bold tabular-nums text-black dark:text-white">
                  Net: {formatSignedRupee(target.netBalance)}
                </span>
              </div>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] m-0 leading-relaxed">
                Each entry keeps its original entry date and saves this settled date.
              </p>
            </>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#98989d] inline-flex items-center gap-1.5">
            <CalendarCheck2 size={14} className="text-[#16a34a] dark:text-[#34d399]" />
            <span>Settled / Clear Date (હિસાબ ચુકતે તારીખ)</span>
          </span>
          <DatePicker
            value={settledDate}
            onChange={(next) => setSettledDate(next || localDateISO(new Date()))}
            placeholder="Today"
            className="ledger-modal-date-btn w-full justify-between"
          />
        </div>
      </>
    );
  };

  return createPortal(
    <AnimatePresence>
      {target &&
        (!isDesktop ? (
          <MobileDialog
            labelledBy={titleId}
            label={titleText}
            onClose={onClose}
            origin="center"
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
                  {titleText}
                </h2>
                <p className="text-[11.5px] text-[#6e6e73] dark:text-[#98989d] mt-0.5 mb-0 leading-tight truncate">
                  Saves clear date while keeping entry date
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settle modal"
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
                  {renderSettleBody()}
                </div>
              </div>

              <footer className="m-dialog-footer">
                <button
                  type="button"
                  onClick={onClose}
                  className="m-form-cancel-btn"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ledger-modal-action-btn w-full h-11 rounded-full bg-[#16a34a] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(22,163,74,0.3)]"
                >
                  <CheckCircle2 size={16} />
                  <span>Mark Settled</span>
                </button>
              </footer>
            </form>
          </MobileDialog>
        ) : (
          <AppleModalSurface
            onClose={onClose}
            zIndexClass="z-[140]"
            containerClassName="p-3 sm:p-4"
            panelClassName="w-full max-w-[430px] overflow-hidden rounded-[24px] bg-white dark:bg-[#1c1c1e] border border-black/10 dark:border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.2)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.65)] flex flex-col outline-none focus:outline-none"
            panelStyle={{ fontFamily: 'var(--apple-font), var(--apple-gu-font)' }}
            ariaLabel={titleText}
          >
            {({ onHeaderPointerDown }) => (
              <>
                <div
                  onPointerDown={onHeaderPointerDown}
                  className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-black/[0.06] dark:border-white/10 flex-none"
                >
                  <div className="min-w-0">
                    <h2
                      id={titleId}
                      className="text-[17px] font-bold tracking-tight text-black dark:text-white m-0"
                    >
                      {titleText}
                    </h2>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] mt-0.5 mb-0">
                      Saves clear date while keeping original entry date
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close settle modal"
                    className="w-8 h-8 rounded-full flex items-center justify-center bg-black/5 dark:bg-white/10 text-[#6e6e73] dark:text-[#d1d1d6] hover:bg-black/10 dark:hover:bg-white/15 shrink-0"
                  >
                    <X size={15} />
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="px-5 py-4 flex flex-col gap-4" noValidate>
                  {renderSettleBody()}

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="ledger-modal-action-btn w-full h-11 rounded-full bg-[#f1f2f4] dark:bg-[#2c2c2e] text-[15px] font-semibold text-[#ff3b30] dark:text-[#ff453a] hover:opacity-90 transition-opacity"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="ledger-modal-action-btn w-full h-11 rounded-full bg-[#16a34a] hover:bg-[#15803d] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(22,163,74,0.3)] transition-colors"
                    >
                      <CheckCircle2 size={16} />
                      <span>Mark Settled</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </AppleModalSurface>
        ))}
    </AnimatePresence>,
    document.body,
  );
};

export default BranchLedgerSettleModal;

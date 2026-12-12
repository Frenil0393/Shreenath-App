import React, { useEffect, useId, useRef } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import IosSpinner from '../icons/IosSpinner';
import type { BranchId, BranchLedgerEntry } from '../../types';
import {
  useBranchLedgerController,
  type LedgerCycleFilter,
  type LedgerDirectionFilter,
} from '../../hooks/useBranchLedgerController';
import {
  formatLedgerDateShort,
  formatRupee,
  formatSignedRupee,
} from '../../utils/branchLedger';
import {
  mobileFabSpring,
  mobilePillSpring,
  mobileSpring,
} from '../../utils/motion';
import BranchLedgerFormModal from '../BranchLedgerFormModal';
import BranchLedgerSettleModal from '../BranchLedgerSettleModal';
import ConfirmationModal from '../ConfirmationModal';
import SearchField from '../desktop/SearchField';
import { LiquidGlassFab } from './LiquidGlass';
import ScrollToTopButton from '../ScrollToTopButton';
import { useScrollHideToolbar } from '../../hooks/useScrollHideToolbar';

interface MobileBranchLedgerViewProps {
  entries: BranchLedgerEntry[];
  onEntriesChange: (
    value: BranchLedgerEntry[] | ((prev: BranchLedgerEntry[]) => BranchLedgerEntry[]),
  ) => void;
  activeBranch: BranchId;
}

const MobileBranchLedgerView: React.FC<MobileBranchLedgerViewProps> = ({
  entries,
  onEntriesChange,
  activeBranch,
}) => {
  const {
    summary,
    statusCopy,
    cycleFilter,
    setCycleFilter,
    directionFilter,
    setDirectionFilter,
    searchQuery,
    setSearchQuery,
    filteredRows,
    formInitialValues,
    openAddModal,
    openEditModal,
    closeFormModal,
    handleSaveEntry,
    settleTarget,
    openSettleSingleModal,
    openSettleAllModal,
    closeSettleModal,
    confirmSettle,
    handleReopenEntry,
    deleteTarget,
    requestDeleteEntry,
    cancelDeleteEntry,
    confirmDeleteEntry,
    isExportingPdf,
    handleExportPdf,
  } = useBranchLedgerController({ entries, onEntriesChange, activeBranch });

  const segGroupId = useId();
  const dirGroupId = useId();
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const { onScroll, forceShow } = useScrollHideToolbar(toolbarRef, {
    bodyClass: 'ledger-scroll-hiding',
  });

  // Always reveal toolbar/FAB when filtered results are empty so "+ Add" stays reachable.
  useEffect(() => {
    if (filteredRows.length === 0) {
      forceShow();
    }
  }, [filteredRows.length, forceShow]);

  // Ensure transient body focus/scroll classes do not leak across page switches.
  useEffect(() => {
    return () => {
      document.body.classList.remove('search-focused', 'ledger-scroll-hiding');
      window.dispatchEvent(new CustomEvent('mobile-search-focus', { detail: false }));
    };
  }, []);

  const heroColorClass =
    statusCopy.state === 'settled'
      ? 'text-[#15803d] dark:text-[#34d399]'
      : statusCopy.state === 'jamkandorna_takes'
      ? 'text-[#0066cc] dark:text-[#5ac8fa]'
      : 'text-[#c2410c] dark:text-[#fb923c]';

  const cardTransition = reducedMotion ? { duration: 0.08 } : mobileSpring;
  const tapButton = reducedMotion ? undefined : { scale: 0.92 };
  const tapPill = reducedMotion ? undefined : { scale: 0.96 };

  return (
    <div
      className="m-notifications-container relative flex flex-col h-full overflow-hidden"
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 flex-none border-b border-black/[0.06] dark:border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-[20px] font-bold tracking-tight text-black dark:text-white truncate">
            Branch Ledger
          </h1>
          <span className="text-[11px] font-semibold text-[#007aff] px-2 py-0.5 rounded-full bg-[#007aff]/10 tabular-nums">
            {summary.totalEntriesCount}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-none">
          <motion.button
            type="button"
            whileTap={tapButton}
            transition={mobileFabSpring}
            onClick={handleExportPdf}
            disabled={summary.totalEntriesCount === 0 || isExportingPdf}
            aria-label="Export Branch Ledger PDF"
            className="w-9 h-9 rounded-full flex items-center justify-center bg-[#ff3b30]/[0.12] dark:bg-[#ff453a]/[0.20] border border-[#ff3b30]/25 dark:border-[#ff453a]/35 shadow-sm text-[#ff3b30] dark:text-[#ff453a] hover:bg-[#ff3b30]/[0.18] dark:hover:bg-[#ff453a]/[0.28] transition-colors disabled:opacity-40"
          >
            {isExportingPdf ? <IosSpinner size={15} color="currentColor" /> : <FileText size={18} strokeWidth={2} />}
          </motion.button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="m-notification-scroll m-ledger-scroll flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-3 relative"
        style={{
          paddingBottom: 'calc(max(16px, calc(var(--m-safe-bottom) + 8px)) + 76px)',
          overscrollBehaviorY: 'contain',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {/* Hero Net Balance Card */}
        <section
          data-tour-id="tour-branch-ledger-mobile"
          className="rounded-2xl bg-white/85 dark:bg-[#1c1c1e]/85 border border-black/10 dark:border-white/10 p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#8e8e93] whitespace-nowrap truncate">
              Net Hisab · JK ↔ DH
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[8px] text-[10.5px] font-semibold bg-black/5 dark:bg-white/10 text-[#6e6e73] dark:text-[#d1d1d6] whitespace-nowrap shrink-0">
              <ArrowLeftRight size={11} />
              <span>{statusCopy.shortLabel}</span>
            </span>
          </div>

          <div className={`text-[30px] font-bold tracking-tight tabular-nums mt-1 ${heroColorClass}`}>
            {formatSignedRupee(summary.netBalance)}
          </div>
          <p className="text-[13px] font-semibold text-black dark:text-white mt-0.5 m-0">
            {statusCopy.headline}
          </p>
          <p lang="gu" className="text-[12px] text-[#6e6e73] dark:text-[#98989d] mt-0.5 m-0">
            {statusCopy.gujHeadline}
          </p>

          <div className="grid grid-cols-2 gap-2 mt-3">
            <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.05] px-3 py-2">
              <span className="text-[10.5px] font-semibold text-[#6e6e73] dark:text-[#98989d] flex items-center gap-1">
                <ArrowDownLeft size={12} className="text-[#16a34a]" />
                <span>JK (+) Total</span>
              </span>
              <strong className="block text-[14px] font-bold text-black dark:text-white tabular-nums mt-0.5">
                {formatRupee(summary.jamkandornaReceivableEntriesTotal)}
              </strong>
            </div>
            <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.05] px-3 py-2">
              <span className="text-[10.5px] font-semibold text-[#6e6e73] dark:text-[#98989d] flex items-center gap-1">
                <ArrowUpRight size={12} className="text-[#ea580c]" />
                <span>DH (-) Total</span>
              </span>
              <strong className="block text-[14px] font-bold text-black dark:text-white tabular-nums mt-0.5">
                {formatRupee(summary.dhorajiReceivableEntriesTotal)}
              </strong>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {summary.openEntriesCount > 0 && (
              <motion.div
                key="settle-all-wrap"
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={cardTransition}
                className="overflow-hidden"
              >
                <motion.button
                  type="button"
                  whileTap={tapPill}
                  transition={mobilePillSpring}
                  onClick={openSettleAllModal}
                  className="m-ledger-settle-btn mt-3 w-full h-10 rounded-[12px] bg-[#16a34a] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <CheckCircle2 size={15} />
                  <span>Settle Hisab</span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Simple 2-Tab Cycle + Direction Filters */}
        <div className="flex flex-col gap-2">
          <LayoutGroup id={segGroupId}>
            <div className="m-ledger-segmented" role="group" aria-label="Cycle filter">
              {(
                [
                  { id: 'current' as LedgerCycleFilter, label: `Current (${summary.openEntriesCount})` },
                  { id: 'all' as LedgerCycleFilter, label: `All History (${summary.totalEntriesCount})` },
                ]
              ).map((tab) => {
                const isActive = cycleFilter === tab.id;
                return (
                  <motion.button
                    key={tab.id}
                    type="button"
                    whileTap={tapPill}
                    transition={mobilePillSpring}
                    aria-pressed={isActive}
                    onClick={() => {
                      setCycleFilter(tab.id);
                      forceShow();
                    }}
                    className="m-ledger-segmented-btn"
                  >
                    {isActive && (
                      <motion.span
                        layoutId="ledger-cycle-pill"
                        className="m-ledger-segmented-pill"
                        transition={reducedMotion ? { duration: 0 } : mobileSpring}
                      />
                    )}
                    <span>{tab.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </LayoutGroup>

          <LayoutGroup id={dirGroupId}>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all' as LedgerDirectionFilter, label: 'All' },
                  { id: 'jamkandorna_receives' as LedgerDirectionFilter, label: 'JK Takes (+)' },
                  { id: 'dhoraji_receives' as LedgerDirectionFilter, label: 'DH Takes (-)' },
                ]
              ).map((dir) => {
                const isSelected = directionFilter === dir.id;
                return (
                  <motion.button
                    key={dir.id}
                    type="button"
                    whileTap={tapPill}
                    transition={mobilePillSpring}
                    onClick={() => {
                      setDirectionFilter(dir.id);
                      forceShow();
                    }}
                    className={`m-ledger-dir-btn relative py-1.5 rounded-full text-[11.5px] font-semibold border transition-colors ${
                      isSelected
                        ? 'text-white border-[#007aff]'
                        : 'bg-white/75 dark:bg-[#1c1c1e]/75 text-[#6e6e73] dark:text-[#d1d1d6] border-black/10 dark:border-white/10'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="ledger-dir-pill"
                        className="absolute inset-0 rounded-full bg-[#007aff] shadow-sm pointer-events-none"
                        transition={reducedMotion ? { duration: 0 } : mobileSpring}
                      />
                    )}
                    <span className="relative z-[1]">{dir.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </LayoutGroup>
        </div>

        {/* History List */}
        {filteredRows.length === 0 ? (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={cardTransition}
            className="rounded-2xl bg-white/75 dark:bg-[#1c1c1e]/75 border border-black/5 dark:border-white/10 p-6 text-center shadow-sm"
          >
            <ArrowLeftRight size={28} className="mx-auto text-[#8e8e93] mb-2" />
            <p className="text-[14px] font-semibold text-black dark:text-white m-0">
              {searchQuery || directionFilter !== 'all'
                ? 'No matching entries'
                : cycleFilter === 'current' && summary.openEntriesCount === 0 && summary.totalEntriesCount > 0
                ? 'Hisab settled (₹0)'
                : 'No entries yet'}
            </p>
            <p className="text-[12px] text-[#8e8e93] mt-1 mb-0">
              {searchQuery || directionFilter !== 'all'
                ? 'Try clearing search or filter.'
                : cycleFilter === 'current' && summary.openEntriesCount === 0 && summary.totalEntriesCount > 0
                ? 'Tap All History above to see both Entry & Settled dates.'
                : 'Tap + below to add your first branch Hisab entry.'}
            </p>
          </motion.div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredRows.map((row) => {
                const isJk = row.direction === 'jamkandorna_receives';
                const amountLabel = `${isJk ? '+' : '-'}${formatRupee(row.amount)}`;

                return (
                  <motion.article
                    key={row.id}
                    layout={reducedMotion ? false : 'position'}
                    initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                    transition={cardTransition}
                    className="rounded-2xl bg-white/85 dark:bg-[#1c1c1e]/85 border border-black/10 dark:border-white/10 p-3.5 shadow-sm flex flex-col gap-2 will-change-transform"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[12px] font-semibold text-[#8e8e93] tabular-nums">
                            {formatLedgerDateShort(row.date)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold whitespace-nowrap ${
                              isJk
                                ? 'bg-[#007aff]/10 text-[#0066cc] dark:text-[#66b3ff]'
                                : 'bg-[#f97316]/15 text-[#c2410c] dark:text-[#fdba74]'
                            }`}
                          >
                            {isJk ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
                            <span>{isJk ? 'JK takes' : 'DH takes'}</span>
                          </span>
                        </div>
                        <p className="text-[14px] font-semibold text-black dark:text-white m-0 mt-0.5 break-words">
                          {row.note || '—'}
                        </p>
                      </div>

                      <div className="text-right flex-none">
                        <div
                          className={`text-[16px] font-bold tabular-nums ${
                            isJk
                              ? 'text-[#15803d] dark:text-[#34d399]'
                              : 'text-[#c2410c] dark:text-[#fb923c]'
                          }`}
                        >
                          {amountLabel}
                        </div>
                        {row.isSettled && row.settledDate ? (
                          <div className="text-[11px] font-semibold text-[#15803d] dark:text-[#34d399] tabular-nums mt-0.5">
                            Settled: {formatLedgerDateShort(row.settledDate)}
                          </div>
                        ) : (
                          <div className="text-[11px] font-semibold text-[#0066cc] dark:text-[#5ac8fa] mt-0.5">
                            Open
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-black/5 dark:border-white/10">
                      <div className="grid grid-cols-3 gap-2 w-full">
                        {!row.isSettled ? (
                          <motion.button
                            type="button"
                            whileTap={tapButton}
                            transition={mobilePillSpring}
                            onClick={() => openSettleSingleModal(row)}
                            aria-label="Settle entry"
                            className="m-ledger-row-action-btn w-full h-[27px] px-2 rounded-full bg-[#16a34a]/15 text-[#15803d] dark:text-[#4ade80] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1"
                          >
                            <Check size={12} />
                            <span>Settle</span>
                          </motion.button>
                        ) : (
                          <motion.button
                            type="button"
                            whileTap={tapButton}
                            transition={mobilePillSpring}
                            onClick={() => handleReopenEntry(row)}
                            aria-label="Reopen entry"
                            className="m-ledger-row-action-btn w-full h-[27px] px-2 rounded-full bg-black/5 dark:bg-white/10 text-[#6e6e73] dark:text-[#d1d1d6] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1"
                          >
                            <RotateCcw size={12} />
                            <span>Reopen</span>
                          </motion.button>
                        )}
                        <motion.button
                          type="button"
                          whileTap={tapButton}
                          transition={mobilePillSpring}
                          onClick={() => openEditModal(row)}
                          aria-label="Edit entry"
                          className="m-ledger-row-action-btn w-full h-[27px] px-2 rounded-full bg-[#007aff]/10 text-[#007aff] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1"
                        >
                          <Pencil size={12} />
                          <span>Edit</span>
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={tapButton}
                          transition={mobilePillSpring}
                          onClick={() => requestDeleteEntry(row)}
                          aria-label="Delete entry"
                          className="m-ledger-row-action-btn w-full h-[27px] px-2 rounded-full bg-[#ff3b30]/10 text-[#ff3b30] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1"
                        >
                          <Trash2 size={12} />
                          <span>Delete</span>
                        </motion.button>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Bottom Gradient Shader — forwards touch scrolling smoothly through to scrollRef */}
      <div
        className="m-ledger-bottom-shader"
        aria-hidden="true"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0].clientY;
        }}
        onTouchMove={(e) => {
          if (touchStartY.current !== null && scrollRef.current) {
            const deltaY = touchStartY.current - e.touches[0].clientY;
            scrollRef.current.scrollTop += deltaY;
            touchStartY.current = e.touches[0].clientY;
          }
        }}
        onTouchEnd={() => {
          touchStartY.current = null;
        }}
        onTouchCancel={() => {
          touchStartY.current = null;
        }}
      />

      {/* Bottom Floating Search & + FAB */}
      <div ref={toolbarRef} className="m-ledger-toolbar">
        <SearchField
          value={searchQuery}
          onChange={setSearchQuery}
          label="Search branch ledger"
          placeholder="Search note, amount"
          onFocus={() => {
            forceShow();
            document.body.classList.add('search-focused');
            window.dispatchEvent(new CustomEvent('mobile-search-focus', { detail: true }));
          }}
          onBlur={() => {
            document.body.classList.remove('search-focused');
            window.dispatchEvent(new CustomEvent('mobile-search-focus', { detail: false }));
          }}
        />
        <LiquidGlassFab
          className="m-add"
          onClick={openAddModal}
          icon={Plus}
          aria-label="Add ledger entry"
        />
      </div>

      {/* Floating Centered Scroll to Top Button (above floating Search/Add bar) */}
      <ScrollToTopButton
        containerRef={scrollRef}
        bottomOffset="calc(max(16px, calc(var(--m-safe-bottom) + 8px)) + 52px)"
        watchDep={`${cycleFilter}:${directionFilter}:${searchQuery}`}
      />

      <BranchLedgerFormModal
        initialValues={formInitialValues}
        onClose={closeFormModal}
        onSave={handleSaveEntry}
      />

      <BranchLedgerSettleModal
        target={settleTarget}
        onClose={closeSettleModal}
        onConfirm={confirmSettle}
      />

      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        onClose={cancelDeleteEntry}
        onConfirm={confirmDeleteEntry}
        title="Delete Ledger Entry?"
        message={
          deleteTarget
            ? `Remove ${deleteTarget.direction === 'jamkandorna_receives' ? '+' : '-'}${formatRupee(deleteTarget.amount)} (${deleteTarget.note || 'No note'}) dated ${formatLedgerDateShort(deleteTarget.date)}? Net balance will recalculate automatically.`
            : ''
        }
        confirmText="Delete Entry"
        cancelText="Cancel"
      />
    </div>
  );
};

export default React.memo(MobileBranchLedgerView);

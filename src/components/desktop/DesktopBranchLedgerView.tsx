import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarCheck2,
  Check,
  CheckCircle2,
  FileDown,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { BranchId, BranchLedgerDirection, BranchLedgerEntry } from '../../types';
import {
  useBranchLedgerController,
  type LedgerCycleFilter,
  type LedgerDirectionFilter,
} from '../../hooks/useBranchLedgerController';
import {
  formatLedgerDateShort,
  formatRupee,
  formatSignedRupee,
  normalizeLedgerAmount,
} from '../../utils/branchLedger';
import { localDateISO } from '../../utils/calendar';
import { appleMotionSpring, appleUnitSpring } from '../../utils/motion';
import BranchLedgerSettleModal from '../BranchLedgerSettleModal';
import ConfirmationModal from '../ConfirmationModal';
import DatePicker from '../DatePicker';
import { EmptyState, PageHeading } from './Glass';
import SearchField from './SearchField';
import ScrollToTopButton from '../ScrollToTopButton';
import '../../styles/branch-ledger.css';

interface DesktopBranchLedgerViewProps {
  entries: BranchLedgerEntry[];
  onEntriesChange: (
    value: BranchLedgerEntry[] | ((prev: BranchLedgerEntry[]) => BranchLedgerEntry[]),
  ) => void;
  activeBranch: BranchId;
}

const QUICK_REASON_CHIPS = ['Cash transfer', 'Client fee', 'RTO expense', 'Policy payment'];

const DesktopBranchLedgerView: React.FC<DesktopBranchLedgerViewProps> = ({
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
    statusMessage,
  } = useBranchLedgerController({ entries, onEntriesChange, activeBranch });

  const reducedMotion = useReducedMotion();
  const cycleSegId = useId();
  const dirSegId = useId();

  // Simple 4-field Left Composer (Settled Date editor appears only when editing an already-settled row)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingSettledDate, setEditingSettledDate] = useState<string | null>(null);
  const [direction, setDirection] = useState<BranchLedgerDirection>(() =>
    activeBranch === 'dhoraji' ? 'dhoraji_receives' : 'jamkandorna_receives',
  );
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(() => localDateISO(new Date()));
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const amountInputRef = useRef<HTMLInputElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);

  const resetComposer = () => {
    setEditingId(null);
    setEditingSettledDate(null);
    setDirection(activeBranch === 'dhoraji' ? 'dhoraji_receives' : 'jamkandorna_receives');
    setAmountText('');
    setDate(localDateISO(new Date()));
    setNote('');
    setFormError(null);
  };

  useEffect(() => {
    if (editingId && !entries.some((e) => e.id === editingId)) {
      resetComposer();
    }
  }, [entries, editingId]);

  const handleLoadEdit = (row: (typeof filteredRows)[number]) => {
    setEditingId(row.id);
    setEditingSettledDate(row.settledDate);
    setDirection(row.direction);
    setAmountText(String(row.amount));
    setDate(row.date);
    setNote(row.note);
    setFormError(null);
    window.requestAnimationFrame(() => amountInputRef.current?.focus());
  };

  const handleComposerSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const validAmount = normalizeLedgerAmount(amountText);
    if (!validAmount) {
      setFormError('Enter a valid amount greater than ₹0.');
      amountInputRef.current?.focus();
      return;
    }
    const cleanNote = note.trim();
    if (!cleanNote) {
      setFormError('Enter a short reason or note for this entry.');
      return;
    }

    const ok = handleSaveEntry({
      id: editingId ?? undefined,
      direction,
      amount: validAmount,
      date: date || localDateISO(new Date()),
      settledDate: editingId ? editingSettledDate : null,
      note: cleanNote,
    });
    if (ok) {
      resetComposer();
    }
  };

  const stateTone =
    statusCopy.state === 'settled'
      ? 'settled'
      : statusCopy.state === 'jamkandorna_takes'
      ? 'jk'
      : 'dh';

  const openJkCount = summary.openChronologicalRows.filter(
    (r) => r.direction === 'jamkandorna_receives',
  ).length;
  const openDhCount = summary.openChronologicalRows.filter(
    (r) => r.direction === 'dhoraji_receives',
  ).length;

  const spring = reducedMotion ? { duration: 0.08 } : appleMotionSpring;
  const unitSpring = reducedMotion ? { duration: 0.08 } : appleUnitSpring;
  const tapSoft = reducedMotion ? undefined : { scale: 0.97 };
  const tapIcon = reducedMotion ? undefined : { scale: 0.91 };

  return (
    <motion.div
      className="ledger-workspace"
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring}
    >
      {/* Top Page Header */}
      <PageHeading
        title="Branch Ledger"
        description="Jamkandorna ↔ Dhoraji mutual settlement & history"
        action={
          <div className="ledger-header-actions">
            <AnimatePresence initial={false}>
              {statusMessage && (
                <motion.span
                  key={statusMessage}
                  role="status"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.96 }}
                  transition={unitSpring}
                  className="ledger-status-pill"
                >
                  <CheckCircle2 size={14} />
                  <span>{statusMessage}</span>
                </motion.span>
              )}
            </AnimatePresence>
            <motion.button
              type="button"
              whileTap={tapSoft}
              transition={unitSpring}
              onClick={handleExportPdf}
              className="glass-button secondary ledger-export-btn"
              disabled={summary.totalEntriesCount === 0 || isExportingPdf}
              title="Export ledger statement as PDF"
            >
              <FileDown size={15} />
              <span>{isExportingPdf ? 'Exporting…' : 'Export PDF'}</span>
            </motion.button>
          </div>
        }
      />

      {/* 3-Card Apple Stat Strip */}
      <div
        data-tour-id="tour-branch-ledger-summary"
        className="ledger-stats-row"
        aria-label="Branch Ledger Net Summary"
      >
        <article className="ledger-hero-card">
          <div className="min-w-0 flex-1">
            <div className="ledger-hero-meta">
              <span className="ledger-hero-eyebrow">Net Balance · Jamkandorna ↔ Dhoraji</span>
              <span className={`ledger-state-badge ${stateTone}`}>
                <ArrowLeftRight size={11} />
                <span>{statusCopy.shortLabel}</span>
              </span>
            </div>

            <div className="ledger-hero-figure-row">
              <motion.strong
                key={summary.netBalance}
                initial={reducedMotion ? false : { opacity: 0.45, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={unitSpring}
                data-testid="branch-ledger-net-amount"
                className={`ledger-hero-amount ${stateTone}`}
              >
                {formatSignedRupee(summary.netBalance)}
              </motion.strong>
              <div className="ledger-hero-desc">
                <strong>{statusCopy.headline}</strong>
                <span lang="gu">{statusCopy.gujHeadline}</span>
              </div>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {summary.openEntriesCount > 0 && (
              <motion.button
                type="button"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                whileTap={tapSoft}
                transition={unitSpring}
                onClick={openSettleAllModal}
                className="ledger-settle-btn"
                title="Pick settle date to clear open entries while keeping original entry dates"
              >
                <CheckCircle2 size={15} />
                <span>Settle Hisab</span>
              </motion.button>
            )}
          </AnimatePresence>
        </article>

        <article className="ledger-stat-card">
          <div className="ledger-stat-head">
            <span>Jamkandorna (+) Total</span>
            <ArrowDownLeft size={16} className="green" />
          </div>
          <strong className="ledger-stat-value">
            {formatRupee(summary.jamkandornaReceivableEntriesTotal)}
          </strong>
          <small className="ledger-stat-foot">
            {openJkCount} pending · Credits from Dhoraji
          </small>
        </article>

        <article className="ledger-stat-card">
          <div className="ledger-stat-head">
            <span>Dhoraji (-) Total</span>
            <ArrowUpRight size={16} className="amber" />
          </div>
          <strong className="ledger-stat-value">
            {formatRupee(summary.dhorajiReceivableEntriesTotal)}
          </strong>
          <small className="ledger-stat-foot">
            {openDhCount} pending · Credits from JK
          </small>
        </article>
      </div>

      {/* Native macOS 2-Column Split Workspace */}
      <div className="ledger-split-grid">
        {/* Left: Clean 4-Field Composer */}
        <section
          data-tour-id="tour-ledger-composer"
          className="ledger-composer-card"
          aria-label={editingId ? 'Edit Ledger Entry' : 'New Ledger Entry'}
        >
          <div className="ledger-composer-head">
            <h2>{editingId ? 'Edit Entry' : 'New Entry'}</h2>
            {editingId ? (
              <motion.button
                type="button"
                whileTap={tapSoft}
                transition={unitSpring}
                onClick={resetComposer}
                className="ledger-cancel-edit"
              >
                Cancel
              </motion.button>
            ) : (
              <span className="ledger-composer-tag">4 quick fields</span>
            )}
          </div>

          <form
            onSubmit={handleComposerSubmit}
            className="flex flex-col gap-3.5 flex-1 min-h-0"
            noValidate
          >
            {/* 1. Direction (Crisp Rounded Rectangles) */}
            <div>
              <span className="ledger-field-label">1. Who takes this amount?</span>
              <div className="ledger-direction-grid" role="radiogroup" aria-label="Ledger direction">
                <motion.button
                  type="button"
                  role="radio"
                  aria-checked={direction === 'jamkandorna_receives'}
                  whileTap={tapSoft}
                  transition={unitSpring}
                  onClick={() => {
                    setDirection('jamkandorna_receives');
                    setFormError(null);
                  }}
                  className="ledger-direction-tile jk"
                >
                  <span className="ledger-direction-title">
                    <ArrowDownLeft size={14} className="green" />
                    <span>Jamkandorna (+)</span>
                  </span>
                  <span className="ledger-direction-sub">Takes from Dhoraji</span>
                </motion.button>

                <motion.button
                  type="button"
                  role="radio"
                  aria-checked={direction === 'dhoraji_receives'}
                  whileTap={tapSoft}
                  transition={unitSpring}
                  onClick={() => {
                    setDirection('dhoraji_receives');
                    setFormError(null);
                  }}
                  className="ledger-direction-tile dh"
                >
                  <span className="ledger-direction-title">
                    <ArrowUpRight size={14} className="amber" />
                    <span>Dhoraji (-)</span>
                  </span>
                  <span className="ledger-direction-sub">Takes from JK</span>
                </motion.button>
              </div>
            </div>

            {/* 2 & 3. Amount + Entry Date (Default Today) */}
            <div className="ledger-amount-date-row">
              <div>
                <label htmlFor="ledger-amount-input" className="ledger-field-label">
                  2. Amount (₹)
                </label>
                <div className="ledger-amount-wrap">
                  <span className="ledger-currency-prefix" aria-hidden="true">
                    ₹
                  </span>
                  <input
                    id="ledger-amount-input"
                    ref={amountInputRef}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="1"
                    placeholder="0"
                    value={amountText}
                    onChange={(e) => {
                      setAmountText(e.target.value);
                      setFormError(null);
                    }}
                    className="ledger-amount-input"
                  />
                </div>
              </div>

              <div>
                <span className="ledger-field-label">3. Date</span>
                <DatePicker
                  value={date}
                  onChange={(nextDate) => {
                    setDate(nextDate || localDateISO(new Date()));
                    setFormError(null);
                  }}
                  placeholder="Today"
                  className="glass-date-button ledger-date-btn w-full justify-between"
                />
              </div>
            </div>

            {/* Settled Date editor (ONLY shown when editing an already-settled entry) */}
            <AnimatePresence initial={false}>
              {editingId && editingSettledDate && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring}
                  className="ledger-settled-toggle-card overflow-hidden"
                >
                  <div className="ledger-settled-toggle-row">
                    <span className="ledger-settled-toggle-label">
                      <CalendarCheck2 size={14} className="green" />
                      <span>Settled Date</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingSettledDate(null)}
                      className="ledger-cancel-edit"
                    >
                      Mark Open
                    </button>
                  </div>
                  <DatePicker
                    value={editingSettledDate}
                    onChange={(nextDate) =>
                      setEditingSettledDate(nextDate || localDateISO(new Date()))
                    }
                    placeholder="Settled date"
                    className="glass-date-button ledger-date-btn ledger-settled-date-btn w-full justify-between"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* 4. Reason / Note */}
            <div>
              <label htmlFor="ledger-note-input" className="ledger-field-label">
                4. Reason / Note (કેમ લેવાના / આપ્યા)
              </label>
              <textarea
                id="ledger-note-input"
                maxLength={240}
                placeholder="Reason (e.g. Cash transfer, RTO fee, policy payment...)"
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setFormError(null);
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleComposerSubmit(e);
                  }
                }}
                className="ledger-note-textarea"
              />
              <div className="ledger-quick-notes">
                {QUICK_REASON_CHIPS.map((preset) => (
                  <motion.button
                    key={preset}
                    type="button"
                    whileTap={tapSoft}
                    transition={unitSpring}
                    onClick={() => {
                      setNote(preset);
                      setFormError(null);
                    }}
                    className="ledger-quick-chip"
                  >
                    {preset}
                  </motion.button>
                ))}
              </div>
            </div>

            <AnimatePresence initial={false}>
              {formError && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={unitSpring}
                  className="ledger-form-error"
                  role="alert"
                >
                  {formError}
                </motion.div>
              )}
            </AnimatePresence>

            <div className="ledger-submit-row">
              {editingId && (
                <motion.button
                  type="button"
                  whileTap={tapSoft}
                  transition={unitSpring}
                  onClick={resetComposer}
                  className="glass-button secondary ledger-submit-btn"
                  style={{ flex: '0 0 auto' }}
                >
                  Cancel
                </motion.button>
              )}
              <motion.button
                type="submit"
                whileTap={tapSoft}
                transition={unitSpring}
                className="glass-button primary ledger-submit-btn"
              >
                <Check size={15} />
                <span>{editingId ? 'Save Changes' : 'Add to Ledger'}</span>
              </motion.button>
            </div>
          </form>
        </section>

        {/* Right: Clean Statement History (2 Tabs: Current vs All History) */}
        <section
          data-tour-id="tour-branch-ledger-list"
          className="ledger-history-card"
          aria-label="Branch Ledger History"
        >
          <div className="ledger-history-toolbar">
            <LayoutGroup id={cycleSegId}>
              <div className="ledger-segmented-track" role="group" aria-label="Cycle view">
                {(
                  [
                    { id: 'current' as LedgerCycleFilter, label: `Current (${summary.openEntriesCount})` },
                    { id: 'all' as LedgerCycleFilter, label: `All History (${summary.totalEntriesCount})` },
                  ]
                ).map((tab) => {
                  const isActive = cycleFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setCycleFilter(tab.id)}
                      className="ledger-segmented-btn"
                    >
                      {isActive && (
                        <motion.span
                          layoutId="desktop-ledger-cycle-pill"
                          className="ledger-seg-pill"
                          transition={unitSpring}
                        />
                      )}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>

            <LayoutGroup id={dirSegId}>
              <div className="ledger-segmented-track" role="group" aria-label="Direction filter">
                {(
                  [
                    { id: 'all' as LedgerDirectionFilter, label: 'All' },
                    { id: 'jamkandorna_receives' as LedgerDirectionFilter, label: 'JK (+)' },
                    { id: 'dhoraji_receives' as LedgerDirectionFilter, label: 'DH (-)' },
                  ]
                ).map((dir) => {
                  const isActive = directionFilter === dir.id;
                  return (
                    <button
                      key={dir.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setDirectionFilter(dir.id)}
                      className="ledger-segmented-btn"
                    >
                      {isActive && (
                        <motion.span
                          layoutId="desktop-ledger-dir-pill"
                          className="ledger-seg-pill"
                          transition={unitSpring}
                        />
                      )}
                      <span>{dir.label}</span>
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>

            <div className="ledger-search-slot">
              <SearchField
                value={searchQuery}
                onChange={setSearchQuery}
                label="Search branch ledger"
                placeholder="Search note, amount"
              />
            </div>
          </div>

          <div className="ledger-grid-head" aria-hidden="true">
            <span>Date</span>
            <span>Reason / Note</span>
            <span>Direction</span>
            <span>Amount (+ / -)</span>
            <span>Settled Date</span>
            <span>Actions</span>
          </div>

          <div ref={listScrollRef} className="ledger-grid-scroll">
            {filteredRows.length === 0 ? (
              <EmptyState
                icon={<ArrowLeftRight size={30} strokeWidth={1.5} />}
                title={
                  searchQuery || directionFilter !== 'all'
                    ? 'No matching ledger entries'
                    : cycleFilter === 'current' &&
                      summary.openEntriesCount === 0 &&
                      summary.totalEntriesCount > 0
                    ? 'Current Hisab settled (₹0)'
                    : 'No entries yet'
                }
                description={
                  searchQuery || directionFilter !== 'all'
                    ? 'Clear the search filter or try All History.'
                    : cycleFilter === 'current' &&
                      summary.openEntriesCount === 0 &&
                      summary.totalEntriesCount > 0
                    ? `All previous entries are cleared${summary.lastSettledDate ? ` (latest on ${formatLedgerDateShort(summary.lastSettledDate)})` : ''}. Click All History above to review both Entry & Settled dates.`
                    : 'Use the left form to log your first inter-branch amount.'
                }
              />
            ) : (
              <AnimatePresence initial={false}>
                {filteredRows.map((row) => {
                  const isJk = row.direction === 'jamkandorna_receives';
                  const rowTone = isJk ? 'jk' : 'dh';
                  const isEditingRow = editingId === row.id;

                  return (
                    <motion.div
                      key={row.id}
                      layout={reducedMotion ? false : 'position'}
                      initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -16, scale: 0.985 }}
                      transition={spring}
                      className={`ledger-grid-row${isEditingRow ? ' is-editing' : ''}`}
                    >
                      <span className="ledger-row-date">{formatLedgerDateShort(row.date)}</span>

                      <div className="ledger-row-note-col">
                        <span className="ledger-row-note">{row.note || '—'}</span>
                        <span className="ledger-row-meta">
                          via {row.loggedByBranch === 'dhoraji' ? 'Dhoraji' : 'Jamkandorna'}
                        </span>
                      </div>

                      <span className={`ledger-dir-pill ${rowTone}`}>
                        {isJk ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                        <span>{isJk ? 'Jamkandorna (+)' : 'Dhoraji (-)'}</span>
                      </span>

                      <span className={`ledger-row-amount ${rowTone}`}>
                        {`${isJk ? '+' : '-'} ${formatRupee(row.amount)}`}
                      </span>

                      <div className="ledger-status-col">
                        {row.isSettled && row.settledDate ? (
                          <span className="ledger-settled-badge">
                            <CheckCircle2 size={12} />
                            <span>{formatLedgerDateShort(row.settledDate)}</span>
                          </span>
                        ) : (
                          <span className="ledger-open-badge">Open</span>
                        )}
                      </div>

                      <div className="ledger-row-actions">
                        {!row.isSettled ? (
                          <motion.button
                            type="button"
                            whileTap={tapIcon}
                            transition={unitSpring}
                            onClick={() => openSettleSingleModal(row)}
                            className="ledger-row-settle-btn"
                            title="Mark this entry settled and save clear date"
                            aria-label="Settle entry"
                          >
                            <Check size={13} />
                            <span>Settle</span>
                          </motion.button>
                        ) : (
                          <motion.button
                            type="button"
                            whileTap={tapIcon}
                            transition={unitSpring}
                            onClick={() => handleReopenEntry(row)}
                            className="glass-icon-action"
                            title="Reopen entry"
                            aria-label="Reopen entry"
                          >
                            <RotateCcw size={13} />
                          </motion.button>
                        )}
                        <motion.button
                          type="button"
                          whileTap={tapIcon}
                          transition={unitSpring}
                          onClick={() => handleLoadEdit(row)}
                          className="glass-icon-action blue"
                          title="Edit entry"
                          aria-label="Edit entry"
                        >
                          <Pencil size={13} />
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={tapIcon}
                          transition={unitSpring}
                          onClick={() => requestDeleteEntry(row)}
                          className="glass-icon-action rose"
                          title="Delete entry"
                          aria-label="Delete entry"
                        >
                          <Trash2 size={13} />
                        </motion.button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>

          <ScrollToTopButton
            containerRef={listScrollRef}
            bottomOffset="16px"
            watchDep={`${cycleFilter}:${directionFilter}:${searchQuery}`}
          />
        </section>
      </div>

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
    </motion.div>
  );
};

export default React.memo(DesktopBranchLedgerView);

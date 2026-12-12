import { useCallback, useMemo, useRef, useState } from 'react';
import type { BranchId, BranchLedgerDirection, BranchLedgerEntry } from '../types';
import {
  computeBranchLedgerSummary,
  formatLedgerDateShort,
  getLedgerNetStatusCopy,
  normalizeLedgerAmount,
  normalizeLedgerDate,
  normalizeOptionalSettledDate,
  type BranchLedgerTimelineRow,
} from '../utils/branchLedger';
import { exportBranchLedgerPdf } from '../utils/exportRecords';
import { localDateISO } from '../utils/calendar';

export type LedgerCycleFilter = 'current' | 'all';
export type LedgerDirectionFilter = 'all' | BranchLedgerDirection;

export interface LedgerFormInitialValues {
  id?: string;
  direction: BranchLedgerDirection;
  amount: string;
  date: string;
  settledDate?: string | null;
  note: string;
}

export type LedgerSettleTarget =
  | { mode: 'single'; row: BranchLedgerTimelineRow }
  | { mode: 'all'; count: number; netBalance: number }
  | null;

export function useBranchLedgerController({
  entries,
  onEntriesChange,
  activeBranch,
}: {
  entries: BranchLedgerEntry[];
  onEntriesChange: (
    value: BranchLedgerEntry[] | ((prev: BranchLedgerEntry[]) => BranchLedgerEntry[]),
  ) => void;
  activeBranch: BranchId;
}) {
  const [cycleFilter, setCycleFilter] = useState<LedgerCycleFilter>('current');
  const [directionFilter, setDirectionFilter] = useState<LedgerDirectionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [formInitialValues, setFormInitialValues] = useState<LedgerFormInitialValues | null>(null);
  const [settleTarget, setSettleTarget] = useState<LedgerSettleTarget>(null);
  const [deleteTarget, setDeleteTarget] = useState<BranchLedgerTimelineRow | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const showStatus = useCallback((message: string, durationMs = 3200) => {
    setStatusMessage(message);
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      statusTimerRef.current = null;
    }, durationMs);
  }, []);

  const summary = useMemo(() => computeBranchLedgerSummary(entries), [entries]);
  const statusCopy = useMemo(
    () => getLedgerNetStatusCopy(summary.netBalance, summary.openEntriesCount),
    [summary.netBalance, summary.openEntriesCount],
  );

  const effectiveCycleRows = useMemo(() => {
    if (cycleFilter === 'current') return summary.openNewestFirstRows;
    return summary.newestFirstRows;
  }, [cycleFilter, summary]);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return effectiveCycleRows.filter((row) => {
      if (directionFilter !== 'all' && row.direction !== directionFilter) {
        return false;
      }
      if (!query) return true;
      const note = row.note.toLowerCase();
      const date = row.date.toLowerCase();
      const shortDate = formatLedgerDateShort(row.date).toLowerCase();
      const settled = row.settledDate
        ? `${row.settledDate} ${formatLedgerDateShort(row.settledDate)} settled`.toLowerCase()
        : 'open pending';
      const amountText = String(row.amount);
      const dirLabel =
        row.direction === 'jamkandorna_receives'
          ? 'jamkandorna takes +'
          : 'dhoraji takes -';
      const branchLabel = row.loggedByBranch === 'dhoraji' ? 'dhoraji' : 'jamkandorna';
      return (
        note.includes(query) ||
        date.includes(query) ||
        shortDate.includes(query) ||
        settled.includes(query) ||
        amountText.includes(query) ||
        dirLabel.includes(query) ||
        branchLabel.includes(query)
      );
    });
  }, [directionFilter, effectiveCycleRows, searchQuery]);

  const openAddModal = useCallback(() => {
    const defaultDirection: BranchLedgerDirection =
      activeBranch === 'dhoraji' ? 'dhoraji_receives' : 'jamkandorna_receives';
    setFormInitialValues({
      direction: defaultDirection,
      amount: '',
      date: localDateISO(new Date()),
      settledDate: null,
      note: '',
    });
  }, [activeBranch]);

  const openEditModal = useCallback((row: BranchLedgerTimelineRow) => {
    setFormInitialValues({
      id: row.id,
      direction: row.direction,
      amount: String(row.amount),
      date: row.date,
      settledDate: row.settledDate,
      note: row.note,
    });
  }, []);

  const closeFormModal = useCallback(() => {
    setFormInitialValues(null);
  }, []);

  const handleSaveEntry = useCallback(
    (payload: {
      id?: string;
      direction: BranchLedgerDirection;
      amount: number | string;
      date: string;
      settledDate?: string | null;
      note: string;
    }) => {
      const normalizedAmount = normalizeLedgerAmount(payload.amount);
      if (!normalizedAmount) return false;
      const normalizedDate = normalizeLedgerDate(payload.date);
      const normalizedSettled = normalizeOptionalSettledDate(payload.settledDate);
      const trimmedNote = payload.note.trim().slice(0, 240);
      const now = Date.now();

      onEntriesChange((prev) => {
        if (payload.id) {
          return prev.map((item) => {
            if (item.id !== payload.id) return item;
            const resolvedSettled =
              payload.settledDate === undefined
                ? item.settledDate
                : normalizedSettled ?? undefined;
            const updated: BranchLedgerEntry = {
              id: item.id,
              date: normalizedDate,
              direction: payload.direction,
              amount: normalizedAmount,
              note: trimmedNote,
              loggedByBranch: activeBranch,
              ...(resolvedSettled ? { settledDate: resolvedSettled } : {}),
              createdAt: item.createdAt,
              updatedAt: now,
            };
            return updated;
          });
        }

        const nextEntry: BranchLedgerEntry = {
          id: `ledger_${now}_${Math.random().toString(36).slice(2, 7)}`,
          date: normalizedDate,
          direction: payload.direction,
          amount: normalizedAmount,
          note: trimmedNote,
          loggedByBranch: activeBranch,
          ...(normalizedSettled ? { settledDate: normalizedSettled } : {}),
          createdAt: now,
          updatedAt: now,
        };
        return [...prev, nextEntry];
      });

      setFormInitialValues(null);
      showStatus(payload.id ? 'Ledger entry updated' : 'Ledger entry added');
      return true;
    },
    [activeBranch, onEntriesChange, showStatus],
  );

  const openSettleSingleModal = useCallback((row: BranchLedgerTimelineRow) => {
    setSettleTarget({ mode: 'single', row });
  }, []);

  const openSettleAllModal = useCallback(() => {
    if (summary.openEntriesCount === 0) return;
    setSettleTarget({
      mode: 'all',
      count: summary.openEntriesCount,
      netBalance: summary.netBalance,
    });
  }, [summary.netBalance, summary.openEntriesCount]);

  const closeSettleModal = useCallback(() => {
    setSettleTarget(null);
  }, []);

  const confirmSettle = useCallback(
    (settledDateIso: string) => {
      if (!settleTarget) return;
      const cleanSettledDate = normalizeLedgerDate(settledDateIso);
      const now = Date.now();
      const targetSnapshot = settleTarget;

      onEntriesChange((prev) =>
        prev.map((item) => {
          if (targetSnapshot.mode === 'single') {
            if (item.id !== targetSnapshot.row.id) return item;
            return { ...item, settledDate: cleanSettledDate, updatedAt: now };
          }
          if (item.settledDate) return item;
          return { ...item, settledDate: cleanSettledDate, updatedAt: now };
        }),
      );

      setSettleTarget(null);
      showStatus(
        targetSnapshot.mode === 'single'
          ? `Settled (${formatLedgerDateShort(cleanSettledDate)})`
          : `All ${targetSnapshot.count} entries settled (${formatLedgerDateShort(cleanSettledDate)})`,
      );
    },
    [onEntriesChange, settleTarget, showStatus],
  );

  const handleReopenEntry = useCallback(
    (row: BranchLedgerTimelineRow) => {
      const now = Date.now();
      onEntriesChange((prev) =>
        prev.map((item) => {
          if (item.id !== row.id) return item;
          const { settledDate: _removed, ...rest } = item;
          return { ...rest, updatedAt: now };
        }),
      );
      showStatus('Entry reopened');
    },
    [onEntriesChange, showStatus],
  );

  const requestDeleteEntry = useCallback((row: BranchLedgerTimelineRow) => {
    setDeleteTarget(row);
  }, []);

  const cancelDeleteEntry = useCallback(() => {
    setDeleteTarget(null);
  }, []);

  const confirmDeleteEntry = useCallback(() => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    onEntriesChange((prev) => prev.filter((item) => item.id !== targetId));
    setDeleteTarget(null);
    showStatus('Ledger entry deleted');
  }, [deleteTarget, onEntriesChange, showStatus]);

  const handleExportPdf = useCallback(async () => {
    const targetRows = filteredRows.length > 0 ? filteredRows : summary.newestFirstRows;
    if (!targetRows.length) {
      showStatus('No entries to export');
      return;
    }
    setIsExportingPdf(true);
    try {
      const scopeLabel = cycleFilter === 'current' ? 'Current Open' : 'All History';
      const res = await exportBranchLedgerPdf(entries, scopeLabel, targetRows);
      if (res && !res.cancelled) {
        showStatus(`PDF saved (${res.pdfFileName})`);
      }
    } catch (err) {
      console.error('Failed to export branch ledger PDF:', err);
      showStatus('Failed to export PDF');
    } finally {
      setIsExportingPdf(false);
    }
  }, [cycleFilter, entries, filteredRows, showStatus, summary.newestFirstRows]);

  return {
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
    statusMessage,
  };
}

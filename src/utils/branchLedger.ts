import type { BranchId, BranchLedgerDirection, BranchLedgerEntry } from '../types';
import { localDateISO, parseCalendarDate } from './calendar';

export interface BranchLedgerTimelineRow extends BranchLedgerEntry {
  signedAmount: number;
  isSettled: boolean;
  settledDate: string | null;
  /** Running balance across currently Open (unsettled) entries in chronological order; null once settled. */
  openRunningBalance: number | null;
}

export interface BranchLedgerSummary {
  chronologicalRows: BranchLedgerTimelineRow[];
  newestFirstRows: BranchLedgerTimelineRow[];
  openChronologicalRows: BranchLedgerTimelineRow[];
  openNewestFirstRows: BranchLedgerTimelineRow[];
  settledNewestFirstRows: BranchLedgerTimelineRow[];
  /** Open net balance across unsettled entries (+ JK takes from DH, - DH takes from JK, 0 Settled). */
  netBalance: number;
  /** Sum of currently Open Jamkandorna (+) credits. */
  jamkandornaReceivableEntriesTotal: number;
  /** Sum of currently Open Dhoraji (-) credits. */
  dhorajiReceivableEntriesTotal: number;
  /** Historical sums of already settled entries (for reference). */
  jamkandornaSettledTotal: number;
  dhorajiSettledTotal: number;
  lastSettledDate: string | null;
  openEntriesCount: number;
  settledEntriesCount: number;
  totalEntriesCount: number;
}

const MAX_LEDGER_ENTRIES = 2000;

/** Converts INR number to integer paise to prevent floating-point drift in running sums. */
export function toPaise(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromPaise(paise: number): number {
  const rounded = Math.round(paise) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function normalizeLedgerAmount(raw: unknown): number | null {
  const num = typeof raw === 'number' ? raw : Number(String(raw ?? '').replace(/,/g, '').trim());
  if (!Number.isFinite(num)) return null;
  const paise = toPaise(num);
  if (paise <= 0) return null;
  return fromPaise(paise);
}

export function normalizeLedgerDate(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed && parseCalendarDate(trimmed)) {
    return trimmed;
  }
  return localDateISO(new Date());
}

export function normalizeOptionalSettledDate(raw: unknown): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;
  return parseCalendarDate(trimmed) ? trimmed : null;
}

export function canonicalizeBranchLedgerEntries(raw: unknown): BranchLedgerEntry[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, BranchLedgerEntry>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const amount = normalizeLedgerAmount(obj.amount);
    if (!amount) continue;

    const id = typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `ledger_${Math.round(Number(obj.createdAt) || Date.now())}_${Math.random().toString(36).slice(2, 7)}`;

    const direction: BranchLedgerDirection =
      obj.direction === 'dhoraji_receives' ? 'dhoraji_receives' : 'jamkandorna_receives';
    const loggedByBranch: BranchId = obj.loggedByBranch === 'dhoraji' ? 'dhoraji' : 'jamkandorna';
    const date = normalizeLedgerDate(obj.date);
    const settledDate = normalizeOptionalSettledDate(obj.settledDate);
    const note = typeof obj.note === 'string' ? obj.note.trim().slice(0, 240) : '';
    const createdAtRaw = Number(obj.createdAt);
    const createdAt = Number.isFinite(createdAtRaw) && createdAtRaw > 0 ? Math.round(createdAtRaw) : Date.now();
    const updatedAtRaw = Number(obj.updatedAt);
    const updatedAt =
      Number.isFinite(updatedAtRaw) && updatedAtRaw >= createdAt ? Math.round(updatedAtRaw) : createdAt;

    const normalized: BranchLedgerEntry = {
      id,
      date,
      direction,
      amount,
      note,
      loggedByBranch,
      ...(settledDate ? { settledDate } : {}),
      createdAt,
      updatedAt,
    };

    const existing = byId.get(id);
    if (!existing || normalized.updatedAt >= existing.updatedAt) {
      byId.set(id, normalized);
    }
  }

  return [...byId.values()]
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return a.id.localeCompare(b.id);
    })
    .slice(-MAX_LEDGER_ENTRIES);
}

/**
 * Computes two-date Inter-Branch Hisab summary:
 * - Each entry keeps its original work `date` AND optional independent `settledDate`.
 * - Only Open (unsettled) entries count toward the active mutual Net Balance.
 * - `+` = Jamkandorna to take from Dhoraji, `-` = Dhoraji to take from Jamkandorna, `0` = Settled.
 */
export function computeBranchLedgerSummary(entries: BranchLedgerEntry[]): BranchLedgerSummary {
  const chronological = canonicalizeBranchLedgerEntries(entries);
  let openRunningPaise = 0;
  let openJkPaise = 0;
  let openDhPaise = 0;
  let settledJkPaise = 0;
  let settledDhPaise = 0;
  let lastSettledDate: string | null = null;

  const chronologicalRows: BranchLedgerTimelineRow[] = chronological.map((entry) => {
    const entryPaise = toPaise(entry.amount);
    const signedPaise = entry.direction === 'jamkandorna_receives' ? entryPaise : -entryPaise;
    const settledDate = entry.settledDate ?? null;
    const isSettled = Boolean(settledDate);

    let openRunningBalance: number | null = null;
    if (isSettled) {
      if (entry.direction === 'jamkandorna_receives') {
        settledJkPaise += entryPaise;
      } else {
        settledDhPaise += entryPaise;
      }
      if (!lastSettledDate || (settledDate && settledDate > lastSettledDate)) {
        lastSettledDate = settledDate;
      }
    } else {
      if (entry.direction === 'jamkandorna_receives') {
        openJkPaise += entryPaise;
      } else {
        openDhPaise += entryPaise;
      }
      openRunningPaise += signedPaise;
      openRunningBalance = fromPaise(openRunningPaise);
    }

    return {
      ...entry,
      signedAmount: fromPaise(signedPaise),
      isSettled,
      settledDate,
      openRunningBalance,
    };
  });

  const openChronologicalRows = chronologicalRows.filter((row) => !row.isSettled);
  const newestFirstRows = [...chronologicalRows].reverse();
  const openNewestFirstRows = [...openChronologicalRows].reverse();
  const settledNewestFirstRows = chronologicalRows
    .filter((row) => row.isSettled)
    .sort((a, b) => {
      const sA = a.settledDate || '';
      const sB = b.settledDate || '';
      if (sA !== sB) return sB.localeCompare(sA);
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt - a.createdAt;
    });

  return {
    chronologicalRows,
    newestFirstRows,
    openChronologicalRows,
    openNewestFirstRows,
    settledNewestFirstRows,
    netBalance: fromPaise(openRunningPaise),
    jamkandornaReceivableEntriesTotal: fromPaise(openJkPaise),
    dhorajiReceivableEntriesTotal: fromPaise(openDhPaise),
    jamkandornaSettledTotal: fromPaise(settledJkPaise),
    dhorajiSettledTotal: fromPaise(settledDhPaise),
    lastSettledDate,
    openEntriesCount: openChronologicalRows.length,
    settledEntriesCount: settledNewestFirstRows.length,
    totalEntriesCount: chronologicalRows.length,
  };
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatRupee(amount: number): string {
  const abs = Math.abs(fromPaise(toPaise(amount)));
  return `₹${inrFormatter.format(abs)}`;
}

export function formatSignedRupee(net: number): string {
  const clean = fromPaise(toPaise(net));
  if (clean === 0) return '₹0';
  const absFormatted = inrFormatter.format(Math.abs(clean));
  return clean > 0 ? `+ ₹${absFormatted}` : `- ₹${absFormatted}`;
}

const ledgerDateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const ledgerDateCache = new Map<string, string>();

export function formatLedgerDateShort(isoDate: string): string {
  const cached = ledgerDateCache.get(isoDate);
  if (cached !== undefined) return cached;
  const parsed = parseCalendarDate(isoDate);
  if (!parsed) return isoDate;
  const formatted = ledgerDateFormatter.format(parsed);
  if (ledgerDateCache.size >= 2000) ledgerDateCache.clear();
  ledgerDateCache.set(isoDate, formatted);
  return formatted;
}

export function getLedgerNetStatusCopy(
  netBalance: number,
  openEntriesCount = 0,
): {
  state: 'settled' | 'jamkandorna_takes' | 'dhoraji_takes';
  headline: string;
  gujHeadline: string;
  shortLabel: string;
} {
  const clean = fromPaise(toPaise(netBalance));
  if (clean === 0) {
    if (openEntriesCount > 0) {
      return {
        state: 'settled',
        headline: `Open Hisab Balanced (${openEntriesCount} unsettled)`,
        gujHeadline: `બાકી હિસાબ બરાબર (${openEntriesCount} એન્ટ્રી ચુકતે બાકી)`,
        shortLabel: 'Balanced (Open)',
      };
    }
    return {
      state: 'settled',
      headline: 'Both Branch Hisab Done (Settled)',
      gujHeadline: 'બંને શાખાનો હિસાબ ચુકતે (પૂરો)',
      shortLabel: 'Settled ✓',
    };
  }
  if (clean > 0) {
    return {
      state: 'jamkandorna_takes',
      headline: `Jamkandorna to take ${formatRupee(clean)} from Dhoraji`,
      gujHeadline: `જામકંડોરણાએ ધોરાજી પાસેથી ${formatRupee(clean)} લેવાના`,
      shortLabel: 'Jamkandorna takes (+)',
    };
  }
  return {
    state: 'dhoraji_takes',
    headline: `Dhoraji to take ${formatRupee(clean)} from Jamkandorna`,
    gujHeadline: `ધોરાજીએ જામકંડોરણા પાસેથી ${formatRupee(clean)} લેવાના`,
    shortLabel: 'Dhoraji takes (-)',
  };
}

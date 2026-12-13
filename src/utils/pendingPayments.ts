import type { ClientRecord, PendingPaymentEntry } from '../types';

export interface PendingPaymentSummary {
  remaining: number;
  paidTotal: number;
  originalTotal: number;
  payments: PendingPaymentEntry[];
  hasPartialHistory: boolean;
}

export interface PartialPaymentResult {
  settled: boolean;
  paidAmount: number;
  remainingAfter: number;
  nextPending: ClientRecord['pending'] | undefined;
  /** Preserved copy of the pending section including this final payment (used for 30-day settled archive). */
  settledSnapshot: NonNullable<ClientRecord['pending']>;
  entry: PendingPaymentEntry;
}

const generatePaymentId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** Parses rupee strings (including commas/spaces) into a finite non-negative number, or 0 if invalid. */
export function parsePendingAmount(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : 0;
  }
  if (typeof value !== 'string') return 0;
  const cleaned = value.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : 0;
}

/** Formats a numeric rupee amount cleanly without trailing .00 for whole numbers. */
export function formatPendingAmountValue(amount: number): string {
  const rounded = Math.max(0, Math.round(amount * 100) / 100);
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

/** Computes remaining, cumulative paid, and original billed total for a pending fee section. */
export function getPendingPaymentSummary(pending?: ClientRecord['pending'] | null): PendingPaymentSummary {
  if (!pending) {
    return {
      remaining: 0,
      paidTotal: 0,
      originalTotal: 0,
      payments: [],
      hasPartialHistory: false,
    };
  }

  const remaining = parsePendingAmount(pending.amount);
  const payments = Array.isArray(pending.payments)
    ? pending.payments.filter((item) => item && parsePendingAmount(item.amount) > 0)
    : [];
  const paidTotal = Math.round(payments.reduce((sum, item) => sum + parsePendingAmount(item.amount), 0) * 100) / 100;
  const parsedOriginal = parsePendingAmount(pending.originalAmount);
  const computedTotal = Math.round((remaining + paidTotal) * 100) / 100;
  const originalTotal = parsedOriginal > 0 ? Math.max(parsedOriginal, computedTotal) : computedTotal;

  return {
    remaining,
    paidTotal,
    originalTotal,
    payments,
    hasPartialHistory: payments.length > 0 && paidTotal > 0,
  };
}

/**
 * Records a received partial or full payment against `ClientRecord['pending']`.
 * When the remaining balance reaches 0, `settled` is `true` and `nextPending` is `undefined`.
 */
export function applyPartialPayment(
  pending: NonNullable<ClientRecord['pending']>,
  input: { amount: number | string; date: string; note?: string },
): PartialPaymentResult {
  const payAmount = parsePendingAmount(input.amount);
  if (payAmount <= 0) {
    throw new Error('Enter a payment amount greater than zero.');
  }

  const summary = getPendingPaymentSummary(pending);
  const effectivePay = summary.remaining > 0 ? Math.min(payAmount, summary.remaining) : payAmount;
  const remainingAfter = Math.max(0, Math.round((summary.remaining - effectivePay) * 100) / 100);

  const entry: PendingPaymentEntry = {
    id: generatePaymentId(),
    date: input.date.trim(),
    amount: formatPendingAmountValue(effectivePay),
    note: input.note?.trim() || undefined,
    createdAt: Date.now(),
  };

  const nextPayments = [...summary.payments, entry];
  const originalAmountStr = formatPendingAmountValue(summary.originalTotal || summary.remaining);

  const settledSnapshot: NonNullable<ClientRecord['pending']> = {
    expiryDate: pending.expiryDate,
    amount: formatPendingAmountValue(remainingAfter),
    originalAmount: originalAmountStr,
    payments: nextPayments,
    notified: pending.notified,
  };

  if (remainingAfter <= 0) {
    return {
      settled: true,
      paidAmount: effectivePay,
      remainingAfter: 0,
      nextPending: undefined,
      settledSnapshot,
      entry,
    };
  }

  return {
    settled: false,
    paidAmount: effectivePay,
    remainingAfter,
    nextPending: settledSnapshot,
    settledSnapshot,
    entry,
  };
}

/**
 * Reverses a single recorded partial payment entry and restores that amount back onto the pending balance.
 */
export function undoPendingPaymentEntry(
  pending: NonNullable<ClientRecord['pending']>,
  paymentId: string,
): NonNullable<ClientRecord['pending']> {
  const existing = Array.isArray(pending.payments) ? pending.payments : [];
  const target = existing.find((item) => item.id === paymentId);
  if (!target) return pending;

  const restoredAmount = parsePendingAmount(pending.amount) + parsePendingAmount(target.amount);
  const remainingPayments = existing.filter((item) => item.id !== paymentId);

  return {
    expiryDate: pending.expiryDate,
    amount: formatPendingAmountValue(restoredAmount),
    originalAmount: remainingPayments.length > 0 ? pending.originalAmount : undefined,
    payments: remainingPayments.length > 0 ? remainingPayments : undefined,
    notified: pending.notified,
  };
}

/** Formats Indian rupee values for payment receipt messages (e.g. `2,500`). */
export function formatRupeeDisplay(amount: number): string {
  const rounded = Math.max(0, Math.round(amount * 100) / 100);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rounded);
}

/** Builds a crisp Gujarati WhatsApp payment receipt after partial or full pending settlement. */
export function buildPaymentReceiptWhatsAppMessage(params: {
  clientName: string;
  vehicleNumber: string;
  paidAmount: number;
  remainingAfter: number;
  paymentDate: string;
  note?: string;
  signature: string;
}): string {
  const name = params.clientName?.trim() || 'ગ્રાહકશ્રી';
  const vehicle = params.vehicleNumber?.trim().toUpperCase() || '';
  const paidText = `₹${formatRupeeDisplay(params.paidAmount)}`;
  const dateText = params.paymentDate.split('-').reverse().join('/');
  const modeSuffix = params.note?.trim() ? ` (${params.note.trim()})` : '';

  if (params.remainingAfter <= 0) {
    return (
      `પ્રતિ શ્રી ${name},\n` +
      `આપના વાહન નંબર *${vehicle}* ની બાકી રકમમાંથી તારીખ *${dateText}* ના રોજ *${paidText}*${modeSuffix} જમા મળેલ છે.\n` +
      `હવે આપનો બાકી હિસાબ *સંપૂર્ણ ચુકતે (₹0)* થઈ ગયેલ છે. આભાર!\n\n` +
      `${params.signature}`
    );
  }

  const remainingText = `₹${formatRupeeDisplay(params.remainingAfter)}`;
  return (
    `પ્રતિ શ્રી ${name},\n` +
    `આપના વાહન નંબર *${vehicle}* ના બાકી હિસાબ પેટે તારીખ *${dateText}* ના રોજ *${paidText}*${modeSuffix} જમા મળેલ છે.\n` +
    `બાકી રહેતી રકમ: *${remainingText}*\n\n` +
    `${params.signature}`
  );
}

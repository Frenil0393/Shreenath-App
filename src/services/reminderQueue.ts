import type { SentReminderEntry, Settings } from '../types';
import { getBranchSignature } from '../types';
import { notificationStatus, type ExpiryNotification } from '../utils/notifications';
import { candidateKey, entryKey, blocksDispatch } from '../utils/reminderDispatch';
import { formatMessageDate } from '../utils/template';
import { sendAutomatedWhatsApp } from './whatsappAutomate';
import { claimReminderDispatch, finishReminderDispatch, cancelReminderDispatch } from './sentRemindersRemote';
import { DEFAULT_OPENWA_SERVER_URL, getElectronOpenWAConfig } from '../utils/openwaConfig';

const LEDGER_KEY = 'reminderDispatchLedger.v1';
type LedgerEntry = { state: 'sending' | 'complete' | 'retryable'; retryAt?: number; entry?: SentReminderEntry };
type Ledger = Record<string, LedgerEntry>;
let queue: Promise<unknown> = Promise.resolve();
let nextSendAt = 0;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const readLedger = (): Ledger => JSON.parse(localStorage.getItem(LEDGER_KEY) || '{}');
function storeLedger(key: string, value: LedgerEntry) {
  localStorage.setItem(LEDGER_KEY, JSON.stringify({ ...readLedger(), [key]: value }));
}
const documents = {
  insurance: 'Insurance',
  puc: 'Pollution Certificate',
  fitness: 'Fitness Certificate',
  registration: 'Registration',
  pending: 'Pending Fees',
};

export interface DispatchOptions {
  candidate: ExpiryNotification;
  settings: Settings;
  history: () => SentReminderEntry[];
  save: (entry: SentReminderEntry) => void;
  cancelled?: () => boolean;
  message?: string;
}
export type DispatchResult = { entry?: SentReminderEntry; skipped?: string };

/** Auto and dashboard dispatches share one queue, persistent deduplication, and pacing. */
export function dispatchReminder(options: DispatchOptions): Promise<DispatchResult> {
  const run = async (): Promise<DispatchResult> =>
    typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('shreenath-reminder-dispatch', () => dispatch(options))
      : dispatch(options);
  const task = queue.then(run, run);
  queue = task.catch(() => undefined);
  return task;
}

async function dispatch({
  candidate,
  settings,
  history,
  save,
  cancelled,
  message: customMessage,
}: DispatchOptions): Promise<DispatchResult> {
  const key = candidateKey(candidate);
  if (cancelled?.()) return { skipped: 'Cancelled' };
  const recent = [
    ...history(),
    ...(JSON.parse(localStorage.getItem('sentReminderHistory') || '[]') as SentReminderEntry[]),
  ];
  if (recent.some((entry) => entry.channel === 'whatsapp' && entryKey(entry) === key && blocksDispatch(entry)))
    return { skipped: 'Already handled for this renewal' };
  const previous = readLedger()[key];
  if (previous && (previous.state !== 'retryable' || Date.now() < (previous.retryAt || 0))) {
    if (previous.entry && !recent.some((e) => e.id === previous.entry!.id)) save(previous.entry);
    return {
      skipped:
        previous.state === 'sending'
          ? 'Delivery needs review in WhatsApp before another send'
          : 'Already handled or waiting to retry',
    };
  }
  const sharedNext = Number(localStorage.getItem('reminderDispatchNextAt') || 0);
  // The first automatic/manual queued attempt is paced too. Subsequent attempts
  // retain the deadline saved after the previous send, including across reloads.
  if (!nextSendAt && !(Number.isFinite(sharedNext) && sharedNext > 0))
    nextSendAt = Date.now() + 5000 + Math.floor(Math.random() * 5001);
  const wait = Math.max(nextSendAt, Number.isFinite(sharedNext) ? sharedNext : 0) - Date.now();
  if (wait > 0) await pause(wait);
  if (cancelled?.()) return { skipped: 'Cancelled' };
  const { record, type, expiryDate, daysUntilExpiry } = candidate;
  const date = formatMessageDate(expiryDate) || expiryDate;
  const vehicle = record.vehicleNumber.replace(/\s+/g, '').toUpperCase();
  const rawMessage =
    customMessage ??
    settings.messageTemplates[type]
      .split('[Client Name]')
      .join(record.clientName)
      .split('[Vehicle Number]')
      .join(vehicle)
      .split('[Expiry Date]')
      .join(date)
      .split('[Due Date]')
      .join(date)
      .split('[Amount]')
      .join(candidate.amount ? `₹${candidate.amount}` : '');
  const effectiveSig = settings.messageTemplates?.signature || getBranchSignature();
  const message = rawMessage.replace(/\[(?:Company )?Signature\]/g, effectiveSig);
  const phone = record.phoneNumber?.replace(/\D/g, '') || '';
  const token = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join('-');
  if (!(await claimReminderDispatch(key, token))) return { skipped: 'Already handled or reserved by another device' };
  if (cancelled?.()) {
    await cancelReminderDispatch(key, token);
    return { skipped: 'Cancelled' };
  }
  storeLedger(key, { state: 'sending' });
  const result = await sendAutomatedWhatsApp(phone.length === 10 ? `91${phone}` : phone, message, {
    enabled: true,
    url: settings.whatsappAutomateUrl || DEFAULT_OPENWA_SERVER_URL,
    apiKey: settings.whatsappAutomateApiKey || getElectronOpenWAConfig().apiKey,
    sessionId: settings.whatsappAutomateSessionId || 'default',
    mock: settings.mockWhatsAppAutomate ?? false,
  });
  nextSendAt = Date.now() + 5000 + Math.floor(Math.random() * 5001);
  localStorage.setItem('reminderDispatchNextAt', String(nextSendAt));
  const entry: SentReminderEntry = {
    id: `dispatch-${token}`,
    vehicleNumber: vehicle,
    clientName: record.clientName,
    documentType: documents[type],
    recordType: type,
    status: notificationStatus(type, daysUntilExpiry) || 'inweek',
    sentAt: Date.now(),
    channel: 'whatsapp',
    expiryDateISO: expiryDate,
    amount: candidate.amount,
    notes: type === 'pending' ? undefined : record[type]?.notes,
    phoneNumber: record.phoneNumber,
    deliveryStatus: result.status,
    deliveryError: result.error,
    deliveryUncertain: result.deliveryUncertain,
  };
  storeLedger(key, { state: blocksDispatch(entry) ? 'complete' : 'retryable', retryAt: nextSendAt, entry });
  save(entry);
  try {
    await finishReminderDispatch(key, token, entry);
  } catch {
    // History sync will retry separately. Keep the claim closed to prevent another device resending.
    console.warn('Reminder result is saved locally; shared delivery reservation awaits synchronization.');
  }
  return { entry };
}

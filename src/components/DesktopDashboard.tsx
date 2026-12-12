import { CheckmarkCircle as CheckCircle } from './icons/Checkmark';
import ProgressBar from './ProgressBar';
import IosSpinner from './icons/IosSpinner';
import {
  CheckedSquareSymbol,
  WarningTriangleSymbol,
  PhoneCallSymbol,
  CheckCircleSymbol,
} from './icons/WorkspaceSymbols';
import { PageHeading, GlassCard, GlassSwitch, EmptyState } from './desktop/Glass';
import React, { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import type { BranchLedgerEntry, YearData, SentReminderEntry, Settings as SettingsType } from '../types';
import type { ExpiryNotification } from '../utils/notifications';
import { collectExpiringNotifications } from '../utils/notifications';
import { dispatchReminder, isOpenWASafeDelayEnabled } from '../services/reminderQueue';
import { dispatchCandidates, dispatchSummary, reminderCallList, candidateKey } from '../utils/reminderDispatch';
import { dismissReminderKeys } from '../utils/reminderState';
import {
  computeBranchLedgerSummary,
  formatRupee,
  formatSignedRupee,
  getLedgerNetStatusCopy,
} from '../utils/branchLedger';
import {
  Send,
  Phone,
  UsersRound,
  CalendarDays,
  Clock3,
  MessageSquare,
  Radio,
  RotateCcw,
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
} from 'lucide-react';
import {
  resolveDesktopOpenWAApiKey,
  resolveDesktopOpenWAServerUrl,
  isLocalOpenWAUrl,
} from '../utils/openwaConfig';
import { getOpenWAConnection } from '../services/openwaConnection';

import { useDashboardMetrics } from '../hooks/useDashboardMetrics';

type OpenWADashboardStatus = 'checking' | 'online' | 'connecting' | 'offline';

const APP_BOOT_TIME = Date.now();
const LOCAL_STARTUP_GRACE_MS = 35000;
const STARTING_SESSION_STATUSES = new Set([
  'created',
  'initializing',
  'authenticating',
  'starting',
  'connecting',
]);
const openwaStatusCache = new Map<
  string,
  { status: OpenWADashboardStatus; issue: string; reachedServer: boolean }
>();

function isNetworkConnectionError(rawMessage: string): boolean {
  return /^(failed to fetch|load failed|networkerror|fetch failed|the signal has been aborted|operation was aborted)/i.test(
    rawMessage.trim(),
  );
}

function formatConnectionIssue(rawMessage: string, sessionStatus?: string): string {
  const msg = (rawMessage || '').trim();
  if (sessionStatus === 'qr_ready') {
    return 'Scan QR in OpenWA';
  }
  if (!msg) {
    if (sessionStatus === 'disconnected') return 'WhatsApp disconnected';
    if (sessionStatus === 'failed') return 'Session failed';
    return 'OpenWA unavailable';
  }
  if (isNetworkConnectionError(msg)) {
    return 'Server unreachable';
  }
  return msg;
}

interface DesktopDashboardProps {
  yearDataList: YearData[];
  onYearDataChange: (value: YearData[]) => void;
  expiringNotifications: ExpiryNotification[];
  sentReminders: SentReminderEntry[];
  onSetSentReminders: (value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[])) => void;
  settings: SettingsType;
  onUpdateSettings?: (settings: SettingsType) => void;
  branchLedgerEntries?: BranchLedgerEntry[];
  onOpenBranchLedger?: () => void;
  onOpenWorkspace?: () => void;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
}

const DesktopDashboard: React.FC<DesktopDashboardProps> = ({
  yearDataList,
  onYearDataChange,
  expiringNotifications,
  sentReminders,
  onSetSentReminders,
  settings,
  onUpdateSettings,
  branchLedgerEntries = [],
  onOpenBranchLedger,
}) => {
  const leadDays = settings.notificationLeadDays ?? 7;
  const metrics = useDashboardMetrics(yearDataList, expiringNotifications, leadDays);

  const serverUrl = resolveDesktopOpenWAServerUrl(settings.whatsappAutomateUrl);
  const apiKey = resolveDesktopOpenWAApiKey(settings.whatsappAutomateApiKey, serverUrl);
  const sessionId = settings.whatsappAutomateSessionId?.trim() || 'default';
  const mockOpenWA = settings.mockWhatsAppAutomate ?? false;
  const endpointKey = `${serverUrl}|${sessionId}|${apiKey}|${mockOpenWA}`;
  const cachedEndpoint = openwaStatusCache.get(endpointKey);

  const [status, setStatus] = useState<OpenWADashboardStatus>(() =>
    mockOpenWA ? 'online' : cachedEndpoint?.status ?? 'connecting',
  );
  const [sendingState, setSendingState] = useState<{
    active: boolean;
    message?: string;
    logs: string[];
    completed: number;
    total: number;
  }>({
    active: false,
    logs: [],
    completed: 0,
    total: 0,
  });

  const [connectionIssue, setConnectionIssue] = useState(() =>
    mockOpenWA ? '' : cachedEndpoint?.issue ?? '',
  );
  const serverReachableOnceRef = useRef<boolean>(cachedEndpoint?.reachedServer ?? false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const applyConnectionState = useCallback(
    (nextStatus: OpenWADashboardStatus, nextIssue: string, reachedServer: boolean) => {
      serverReachableOnceRef.current = serverReachableOnceRef.current || reachedServer;
      openwaStatusCache.set(endpointKey, {
        status: nextStatus,
        issue: nextIssue,
        reachedServer: serverReachableOnceRef.current,
      });
      if (!mounted.current) return;
      setStatus(nextStatus);
      setConnectionIssue(nextIssue);
    },
    [endpointKey],
  );

  const checkStatus = useCallback(async (): Promise<OpenWADashboardStatus> => {
    if (mockOpenWA) {
      applyConnectionState('online', '', true);
      return 'online';
    }
    const withinStartupGrace =
      isLocalOpenWAUrl(serverUrl) &&
      !serverReachableOnceRef.current &&
      Date.now() - APP_BOOT_TIME < LOCAL_STARTUP_GRACE_MS;

    try {
      const connection = await getOpenWAConnection({ url: serverUrl, apiKey, sessionId }, 4000);
      if (connection.ready) {
        applyConnectionState('online', '', true);
        return 'online';
      }
      const sessionStatus = (connection.session?.status || '').toLowerCase();
      if (
        STARTING_SESSION_STATUSES.has(sessionStatus) ||
        (!sessionStatus && withinStartupGrace)
      ) {
        applyConnectionState('connecting', '', Boolean(connection.session));
        return 'connecting';
      }
      applyConnectionState(
        'offline',
        formatConnectionIssue(connection.message, sessionStatus),
        true,
      );
      return 'offline';
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : 'OpenWA could not be reached.';
      if (withinStartupGrace && isNetworkConnectionError(rawMessage)) {
        applyConnectionState('connecting', '', false);
        return 'connecting';
      }
      applyConnectionState('offline', formatConnectionIssue(rawMessage), false);
      return 'offline';
    }
  }, [serverUrl, apiKey, sessionId, mockOpenWA, applyConnectionState]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cached = openwaStatusCache.get(endpointKey);
    serverReachableOnceRef.current = cached?.reachedServer ?? false;
    setStatus(mockOpenWA ? 'online' : cached?.status ?? 'connecting');
    setConnectionIssue(mockOpenWA ? '' : cached?.issue ?? '');

    const poll = async () => {
      const nextStatus = await checkStatus();
      if (cancelled) return;
      const delay =
        !serverReachableOnceRef.current && nextStatus === 'connecting'
          ? 900
          : nextStatus === 'connecting' || nextStatus === 'checking'
            ? 2000
            : 8000;
      timer = setTimeout(poll, delay);
    };

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [checkStatus, endpointKey, mockOpenWA]);

  const live = useRef({ sentReminders, yearDataList, settings, onSetSentReminders });
  live.current = { sentReminders, yearDataList, settings, onSetSentReminders };
  const running = useRef(false);
  const pendingReminders = useMemo(
    () => dispatchCandidates(collectExpiringNotifications(yearDataList, Math.max(30, leadDays)), sentReminders, 'pending', leadDays),
    [yearDataList, sentReminders, leadDays],
  );
  const failedReminders = useMemo(
    () => dispatchCandidates(collectExpiringNotifications(yearDataList, Math.max(30, leadDays)), sentReminders, 'retry', leadDays),
    [yearDataList, sentReminders, leadDays],
  );
  const todayMetrics = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return dispatchSummary(sentReminders, today.getTime());
  }, [sentReminders]);
  const allTimeMetrics = useMemo(() => dispatchSummary(sentReminders), [sentReminders]);
  const dailyCallList = useMemo(() => reminderCallList(yearDataList, sentReminders), [yearDataList, sentReminders]);
  const ledgerSummary = useMemo(
    () => computeBranchLedgerSummary(branchLedgerEntries),
    [branchLedgerEntries],
  );
  const ledgerStatus = useMemo(
    () => getLedgerNetStatusCopy(ledgerSummary.netBalance, ledgerSummary.openEntriesCount),
    [ledgerSummary.netBalance, ledgerSummary.openEntriesCount],
  );

  const safeDelayEnabled = isOpenWASafeDelayEnabled(settings);

  const toggleAutoReminders = () => {
    if (onUpdateSettings) {
      onUpdateSettings({
        ...settings,
        autoReminderEnabled: !settings.autoReminderEnabled,
      });
    }
  };

  const toggleSafeDelay = () => {
    if (onUpdateSettings) {
      onUpdateSettings({
        ...settings,
        openwaSafeDelay: !safeDelayEnabled,
      });
    }
  };

  const processSendingLoop = async (list: typeof pendingReminders) => {
    if (running.current || !list.length) return;
    running.current = true;
    setSendingState({ active: true, message: 'Preparing reminders…', logs: [], completed: 0, total: list.length });
    try {
      for (let i = 0; i < list.length; i++) {
        if (!mounted.current) break;
        const candidate = list[i];
        setSendingState((prev) => ({
          ...prev,
          message: 'Sending ' + (i + 1) + '/' + list.length + ': ' + candidate.record.clientName,
        }));
        try {
          const result = await dispatchReminder({
            candidate,
            settings: { ...live.current.settings, whatsappAutomateUrl: serverUrl },
            history: () => live.current.sentReminders,
            save: (entry) =>
              live.current.onSetSentReminders((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]),
            cancelled: () =>
              !mounted.current ||
              !collectExpiringNotifications(live.current.yearDataList).some(
                (n) => candidateKey(n) === candidateKey(candidate),
              ),
          });
          const outcome =
            result.skipped ||
            (result.entry?.deliveryStatus === 'success'
              ? 'Sent'
              : result.entry?.deliveryStatus === 'failed_no_whatsapp'
                ? 'Added to calling list'
                : result.entry?.deliveryError || 'Send failed');
          if (mounted.current)
            setSendingState((prev) => ({
              ...prev,
              completed: i + 1,
              logs: [...prev.logs, candidate.record.clientName + ': ' + outcome],
            }));
        } catch (error) {
          if (mounted.current)
            setSendingState((prev) => ({
              ...prev,
              logs: [
                ...prev.logs,
                'Sending paused: ' + (error instanceof Error ? error.message : 'Connection unavailable'),
              ],
            }));
          break;
        }
      }
    } finally {
      running.current = false;
      if (mounted.current) setSendingState((prev) => ({ ...prev, active: false, message: 'Queue finished.' }));
    }
  };
  const forceSendAll = () => processSendingLoop(pendingReminders);
  const forceSendFailedOnly = () => processSendingLoop(failedReminders);
  const handleMarkAsCalled = (item: { recordType: ExpiryNotification['type']; notification: ExpiryNotification }) => {
    onYearDataChange(dismissReminderKeys(yearDataList, new Set([candidateKey(item.notification)])));
  };

  return (
    <div className="glass-scroll-page glass-dashboard-page">
      <PageHeading
        title="Overview"
        description="Client records, renewals and reminders."
        action={
          <div className="glass-connection-group">
            {connectionIssue && (
              <span className={'glass-connection-issue ' + status} role="status" title={connectionIssue}>
                <WarningTriangleSymbol size={14} />
                <span>{connectionIssue}</span>
              </span>
            )}
            <span className={'glass-connection ' + status}>
              <i />
              <span>
                OpenWA ·{' '}
                {{ online: 'Connected', offline: 'Offline', checking: 'Connecting…', connecting: 'Connecting…' }[status]}
              </span>
            </span>
          </div>
        }
      />
      <div className="glass-overview-metrics" data-tour-id="tour-dashboard-metrics">
        {[
          {
            title: 'Client records',
            value: metrics.totalRecords,
            detail: 'Across all working years',
            Icon: UsersRound,
            tone: 'blue',
          },
          {
            title: leadDays === 7 ? 'Due this week' : `Due in ${leadDays}d`,
            value: metrics.soonExpiring,
            detail: 'Upcoming document renewals',
            Icon: CalendarDays,
            tone: 'amber',
          },
          {
            title: 'Overdue',
            value: metrics.overdueExpiring,
            detail: 'Renewals needing attention',
            Icon: Clock3,
            tone: 'rose',
          },
          {
            title: 'Sent today',
            value: todayMetrics.success,
            detail: 'Successful WhatsApp dispatches',
            Icon: MessageSquare,
            tone: 'green',
          },
        ].map(({ title, value, detail, Icon, tone }) => (
          <article className={'glass-stat ' + tone} key={title}>
            <span className="glass-stat-icon">
              <Icon size={20} strokeWidth={1.7} />
            </span>
            <span>{title}</span>
            <strong>{value.toLocaleString('en-IN')}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </div>
      <section
        data-tour-id="tour-dashboard-ledger"
        aria-label="Branch ledger summary"
        className="glass-card -mt-3 mb-6 px-[18px] py-3.5 flex items-center justify-between gap-5 flex-wrap"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
              ledgerStatus.state === 'settled'
                ? 'bg-[#16a34a]/12 text-[#15803d] dark:text-[#34d399]'
                : ledgerStatus.state === 'jamkandorna_takes'
                  ? 'bg-[#007aff]/12 text-[#0066cc] dark:text-[#66b3ff]'
                  : 'bg-[#f97316]/14 text-[#c2410c] dark:text-[#fb923c]'
            }`}
          >
            <ArrowLeftRight size={18} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[12.5px] font-semibold text-[#6e6e73] dark:text-[#98989d]">
                Branch Ledger · Jamkandorna ↔ Dhoraji
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  ledgerStatus.state === 'settled'
                    ? 'bg-[#16a34a]/12 text-[#15803d] dark:text-[#34d399]'
                    : ledgerStatus.state === 'jamkandorna_takes'
                      ? 'bg-[#007aff]/12 text-[#0066cc] dark:text-[#66b3ff]'
                      : 'bg-[#f97316]/14 text-[#c2410c] dark:text-[#fb923c]'
                }`}
              >
                {ledgerSummary.openEntriesCount > 0
                  ? `${ledgerSummary.openEntriesCount} open`
                  : ledgerStatus.shortLabel}
              </span>
            </div>
            <div className="flex items-baseline gap-2.5 flex-wrap mt-0.5">
              <strong
                className={`text-[22px] font-bold tracking-tight tabular-nums leading-tight ${
                  ledgerStatus.state === 'settled'
                    ? 'text-[#15803d] dark:text-[#34d399]'
                    : ledgerStatus.state === 'jamkandorna_takes'
                      ? 'text-[#0066cc] dark:text-[#5ac8fa]'
                      : 'text-[#c2410c] dark:text-[#fb923c]'
                }`}
              >
                {formatSignedRupee(ledgerSummary.netBalance)}
              </strong>
              <span className="text-[13px] font-medium text-black/75 dark:text-white/80 truncate">
                {ledgerStatus.headline}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-5 flex-wrap ml-auto">
          <div className="h-8 w-px bg-black/[0.08] dark:bg-white/10 hidden xl:block" />
          <div className="flex items-center gap-6">
            <div>
              <span className="text-[11.5px] font-medium text-[#6e6e73] dark:text-[#98989d] inline-flex items-center gap-1">
                <ArrowDownLeft size={12} className="text-[#16a34a]" />
                <span>JK (+)</span>
              </span>
              <strong className="block text-[15px] font-semibold text-black dark:text-white tabular-nums">
                {formatRupee(ledgerSummary.jamkandornaReceivableEntriesTotal)}
              </strong>
            </div>
            <div>
              <span className="text-[11.5px] font-medium text-[#6e6e73] dark:text-[#98989d] inline-flex items-center gap-1">
                <ArrowUpRight size={12} className="text-[#ea580c]" />
                <span>DH (-)</span>
              </span>
              <strong className="block text-[15px] font-semibold text-black dark:text-white tabular-nums">
                {formatRupee(ledgerSummary.dhorajiReceivableEntriesTotal)}
              </strong>
            </div>
          </div>
          {onOpenBranchLedger && (
            <button
              type="button"
              className="glass-button secondary"
              onClick={onOpenBranchLedger}
            >
              <span>Open Ledger</span>
              <ChevronRight size={15} />
            </button>
          )}
        </div>
      </section>
      <GlassCard
        tourId="tour-dashboard-reminders"
        title="Reminders"
        description="Automatic reminders for upcoming renewals."
        icon={<Radio size={22} />}
        action={
          <div className="glass-switch-group">
            <div className="glass-switch-label" title="Random 5–10s pause between OpenWA messages to protect your WhatsApp account">
              <span>{safeDelayEnabled ? 'Anti-ban delay on' : 'Anti-ban delay off'}</span>
              <GlassSwitch
                checked={safeDelayEnabled}
                onChange={toggleSafeDelay}
                label="Anti-ban random delay"
              />
            </div>
            <div className="glass-switch-label">
              <span>{settings.autoReminderEnabled ? 'Automation on' : 'Automation off'}</span>
              <GlassSwitch
                checked={settings.autoReminderEnabled ?? false}
                onChange={toggleAutoReminders}
                label="Automatic reminders"
              />
            </div>
          </div>
        }
      >
        <div className="glass-dispatch-layout">
          <div className="glass-dispatch-copy">
            <h3>{pendingReminders.length} reminders waiting</h3>
            <p>
              {safeDelayEnabled
                ? 'Automatic and notification OpenWA sends wait a random 5–10-second anti-ban pause between messages. Instant messages and client record buttons send immediately.'
                : 'Anti-ban delay is turned off — all OpenWA reminders send immediately without pausing between messages.'}
            </p>
          </div>
          <div className="glass-dispatch-actions">
            <button
              className="glass-button primary"
              onClick={forceSendAll}
              disabled={sendingState.active || status !== 'online' || pendingReminders.length === 0}
            >
              {sendingState.active ? <IosSpinner size={17} color="#ffffff" /> : <Send size={17} />}{' '}
              {sendingState.active ? 'Sending reminders…' : 'Send all pending (' + pendingReminders.length + ')'}
            </button>
            <button
              className="glass-button secondary"
              onClick={forceSendFailedOnly}
              disabled={sendingState.active || status !== 'online' || failedReminders.length === 0}
            >
              <RotateCcw size={17} />
              Retry failed sends ({failedReminders.length})
            </button>
          </div>
        </div>
        {sendingState.logs.length > 0 && (
          <div className="glass-send-progress">
            <div role="status" aria-live="polite">
              <strong>{sendingState.message || 'Dispatch activity'}</strong>
            </div>
            <ProgressBar label="Reminders processed" value={sendingState.completed} max={sendingState.total || 1} />
            <div className="glass-send-log overflow-y-auto">
              {sendingState.logs
                .slice()
                .reverse()
                .map((log, index) => (
                  <p key={index}>{log}</p>
                ))}
            </div>
          </div>
        )}
      </GlassCard>
      <div className="glass-dashboard-summaries">
        {[
          { title: "Today's dispatch", description: 'Message activity since midnight', data: todayMetrics, Icon: Send },
          {
            title: 'All-time dispatch',
            description: 'Unique reminders in saved history',
            data: allTimeMetrics,
            Icon: CheckedSquareSymbol,
          },
        ].map(({ title, description, data, Icon }) => (
          <GlassCard
            key={title}
            title={title}
            description={description}
            icon={<Icon size={21} />}
            action={<span className="glass-badge">{data.total} total</span>}
          >
            <div className="glass-dispatch-summary">
              {[
                { label: 'Dispatched', value: data.total, tone: 'blue' },
                { label: 'Sent successfully', value: data.success, tone: 'green' },
                { label: 'Call needed', value: data.failedNoWA, tone: 'amber' },
                { label: 'Send errors', value: data.failedError, tone: 'rose' },
              ].map((item) => (
                <div key={item.label} className={item.tone}>
                  <span>
                    <i />
                    {item.label}
                  </span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          </GlassCard>
        ))}
      </div>
      <GlassCard
        tourId="tour-dashboard-calls"
        title="Calling list"
        description="Clients without WhatsApp. Mark them as called after speaking to them."
        icon={<Phone size={21} />}
        action={<span className="glass-badge">{dailyCallList.length} follow-ups</span>}
      >
        {dailyCallList.length === 0 ? (
          <EmptyState
            icon={<CheckCircle size={30} strokeWidth={1.5} />}
            title="You're all caught up"
            description="No clients are waiting for a call."
          />
        ) : (
          <div className="glass-call-list">
            {dailyCallList.map((client, index) => (
              <article className="glass-call-row" key={index}>
                <div className="glass-call-client">
                  <strong>{client.name}</strong>
                  <small>
                    {client.vehicle} · {client.document}
                  </small>
                  <a href={'tel:' + client.phone}>{client.phone}</a>
                </div>
                <div className="glass-call-actions">
                  <span className="glass-call-pill status">
                    <WarningTriangleSymbol size={15} />
                    <span>{client.reason}</span>
                  </span>
                  <a
                    className="glass-call-pill call"
                    href={'tel:' + client.phone.replace(/\D/g, '')}
                    aria-label={`Call ${client.name}`}
                  >
                    <PhoneCallSymbol size={15} />
                    <span>Call</span>
                  </a>
                  <button
                    type="button"
                    className="glass-call-pill done"
                    onClick={() => handleMarkAsCalled(client.item)}
                  >
                    <CheckCircleSymbol size={15} />
                    <span>Mark called</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
};

export default React.memo(DesktopDashboard);

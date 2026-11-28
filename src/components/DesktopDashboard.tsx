import { CheckmarkCircle as CheckCircle } from './icons/Checkmark';
import ProgressBar from './ProgressBar';
import IosSpinner from './icons/IosSpinner';
import { CheckedSquareSymbol } from './icons/WorkspaceSymbols';
import { PageHeading, GlassCard, GlassSwitch, EmptyState } from './desktop/Glass';
import React, { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import type { YearData, SentReminderEntry, Settings as SettingsType } from '../types';
import type { ExpiryNotification } from '../utils/notifications';
import { collectExpiringNotifications } from '../utils/notifications';
import { dispatchReminder } from '../services/reminderQueue';
import { dispatchCandidates, dispatchSummary, reminderCallList, candidateKey } from '../utils/reminderDispatch';
import { dismissReminderKeys } from '../utils/reminderState';
import {
  Send,
  AlertTriangle,
  Phone,
  UsersRound,
  CalendarDays,
  Clock3,
  MessageSquare,
  Radio,
  RotateCcw,
} from 'lucide-react';
import { DEFAULT_OPENWA_SERVER_URL, getElectronOpenWAConfig } from '../utils/openwaConfig';
import { getOpenWAConnection } from '../services/openwaConnection';

import { useDashboardMetrics } from '../hooks/useDashboardMetrics';

interface DesktopDashboardProps {
  yearDataList: YearData[];
  onYearDataChange: (value: YearData[]) => void;
  expiringNotifications: ExpiryNotification[];
  sentReminders: SentReminderEntry[];
  onSetSentReminders: (value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[])) => void;
  settings: SettingsType;
  onUpdateSettings?: (settings: SettingsType) => void;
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
}) => {
  const metrics = useDashboardMetrics(yearDataList, expiringNotifications);

  const [status, setStatus] = useState<'checking' | 'online' | 'connecting' | 'offline'>('checking');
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

  const rawUrl = (settings.whatsappAutomateUrl || '').replace(/\/$/, '');
  const serverUrl = rawUrl && !rawUrl.includes('railway.app') ? rawUrl : DEFAULT_OPENWA_SERVER_URL;
  const apiKey = settings.whatsappAutomateApiKey || getElectronOpenWAConfig().apiKey || '';
  const [connectionIssue, setConnectionIssue] = useState('');
  const sessionId = settings.whatsappAutomateSessionId?.trim() || 'default';

  const checkStatus = useCallback(async () => {
    try {
      const connection = await getOpenWAConnection({ url: serverUrl, apiKey, sessionId });
      setStatus(connection.ready ? 'online' : 'connecting');
      setConnectionIssue(connection.ready ? '' : connection.message);
    } catch (error) {
      setStatus('offline');
      setConnectionIssue(error instanceof Error ? error.message : 'OpenWA could not be reached.');
    }
  }, [serverUrl, apiKey, sessionId]);

  useEffect(() => {
    setStatus('checking');
    checkStatus();
    const interval = setInterval(checkStatus, 8000);
    return () => clearInterval(interval);
  }, [checkStatus]);

  const live = useRef({ sentReminders, yearDataList, settings, onSetSentReminders });
  live.current = { sentReminders, yearDataList, settings, onSetSentReminders };
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const pendingReminders = useMemo(
    () => dispatchCandidates(collectExpiringNotifications(yearDataList), sentReminders, 'pending'),
    [yearDataList, sentReminders],
  );
  const failedReminders = useMemo(
    () => dispatchCandidates(collectExpiringNotifications(yearDataList), sentReminders, 'retry'),
    [yearDataList, sentReminders],
  );
  const todayMetrics = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return dispatchSummary(sentReminders, today.getTime());
  }, [sentReminders]);
  const allTimeMetrics = useMemo(() => dispatchSummary(sentReminders), [sentReminders]);
  const dailyCallList = useMemo(() => reminderCallList(yearDataList, sentReminders), [yearDataList, sentReminders]);

  const toggleAutoReminders = () => {
    if (onUpdateSettings) {
      onUpdateSettings({
        ...settings,
        autoReminderEnabled: !settings.autoReminderEnabled,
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
      {connectionIssue && (
        <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
          {connectionIssue}
        </p>
      )}
      <PageHeading
        title="Overview"
        description="Client records, renewals and reminders."
        action={
          <span className={'glass-connection ' + status}>
            <i />
            OpenWA ·{' '}
            {{ online: 'Connected', offline: 'Offline', checking: 'Checking…', connecting: 'Connecting…' }[status]}
          </span>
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
            title: 'Due this week',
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
      <GlassCard
        tourId="tour-dashboard-reminders"
        title="Reminders"
        description="Automatic reminders for upcoming renewals."
        icon={<Radio size={22} />}
        action={
          <div className="glass-switch-label">
            <span>{settings.autoReminderEnabled ? 'Automation on' : 'Automation off'}</span>
            <GlassSwitch
              checked={settings.autoReminderEnabled ?? false}
              onChange={toggleAutoReminders}
              label="Automatic reminders"
            />
          </div>
        }
      >
        <div className="glass-dispatch-layout">
          <div className="glass-dispatch-copy">
            <h3>{pendingReminders.length} reminders waiting</h3>
            <p>
              Automatic dispatch picks up new records as they sync, with a random 5–10-second pause between messages.
              Confirmed failures wait 2 minutes before another automatic attempt.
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
                <div>
                  <strong>{client.name}</strong>
                  <small>
                    {client.vehicle} · {client.document}
                  </small>
                  <a href={'tel:' + client.phone}>{client.phone}</a>
                </div>
                <span className="glass-badge amber">
                  <AlertTriangle size={13} />
                  {client.reason}
                </span>
                <div className="glass-call-actions">
                  <a className="glass-button secondary" href={'tel:' + client.phone.replace(/\D/g, '')}>
                    <Phone size={15} />
                    Call
                  </a>
                  <button className="glass-button green-soft" onClick={() => handleMarkAsCalled(client.item)}>
                    <CheckCircle size={15} />
                    Mark called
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

export default DesktopDashboard;

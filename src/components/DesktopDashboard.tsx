import React, { useMemo, useState, useCallback, useEffect } from 'react';
import type { YearData, SentReminderEntry, Settings as SettingsType } from '../types';
import type { ExpiryNotification } from '../utils/notifications';
import { collectExpiringNotifications } from '../utils/notifications';
import { formatMessageDate } from '../utils/template';
import { sendAutomatedWhatsApp, WhatsAppAutomateConfig } from '../services/whatsappAutomate';
import { showNotification } from '../utils/notifications';
import { Send, Loader, AlertTriangle, Phone, CheckCircle, XCircle, CheckSquare } from 'lucide-react';
import { DEFAULT_OPENWA_SERVER_URL, getElectronOpenWAConfig } from '../utils/openwaConfig';

const IOS_FONT_STACK = "'SF Pro Display', 'SF Pro Text', -apple-system, 'Helvetica Neue', 'Segoe UI', sans-serif";

import {
  useDashboardMetrics,
} from '../hooks/useDashboardMetrics';

interface DesktopDashboardProps {
  yearDataList: YearData[];
  onYearDataChange: (value: YearData[]) => void;
  expiringNotifications: ExpiryNotification[];
  sentReminders: SentReminderEntry[];
  onSetSentReminders: (
    value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[]),
  ) => void;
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
  useDashboardMetrics(yearDataList, expiringNotifications);
  
  const [status, setStatus] = useState<'checking' | 'online' | 'connecting' | 'offline'>('checking');
  const [sendingState, setSendingState] = useState<{ active: boolean; message?: string; logs: string[] }>({
    active: false,
    logs: [],
  });

  const rawUrl = (settings.whatsappAutomateUrl || '').replace(/\/$/, '');
  const serverUrl = (rawUrl && !rawUrl.includes('railway.app')) ? rawUrl : DEFAULT_OPENWA_SERVER_URL;
  const apiKey = settings.whatsappAutomateApiKey || getElectronOpenWAConfig().apiKey || '';
  const sessionId = settings.whatsappAutomateSessionId?.trim() || 'default';

  const checkStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (apiKey) headers['x-api-key'] = apiKey;
      const response = await fetch(`${serverUrl}/api/sessions`, { method: 'GET', headers });
      if (response.ok) {
        const rawData = await response.json().catch(() => null);
        const sessions: any[] = Array.isArray(rawData) 
          ? rawData 
          : (rawData && Array.isArray(rawData.value)) 
            ? rawData.value 
            : [];
        const found = sessions.find((s) => s.id === sessionId || s.name === sessionId);
        if (found) {
          setStatus(found.status === 'ready' || found.status === 'CONNECTED' || found.status === 'online' ? 'online' : 'connecting');
        } else if (sessions.length > 0) {
          setStatus(sessions[0].status === 'ready' || sessions[0].status === 'CONNECTED' || sessions[0].status === 'online' ? 'online' : 'connecting');
        } else {
          setStatus('connecting');
        }
      } else {
        setStatus('offline');
      }
    } catch {
      setStatus('offline');
    }
  }, [serverUrl, apiKey, sessionId]);

  useEffect(() => {
    setStatus('checking');
    checkStatus();
    const interval = setInterval(checkStatus, 8000);
    return () => clearInterval(interval);
  }, [checkStatus]);

  // Extract pending auto-send candidate reminders (expiring in 0-7 days)
  const pendingReminders = useMemo(() => {
    const allExpiring = collectExpiringNotifications(yearDataList);
    const candidates = allExpiring.filter((item) => item.daysUntilExpiry >= 0 && item.daysUntilExpiry <= 7);

    // Filter out already sent ones, those confirmed as not on WhatsApp, or already notified/marked as called
    const formatVehicle = (v: string) => v.replace(/\s+/g, '').toUpperCase();
    const sentMap = new Set<string>();
    sentReminders.forEach((reminder) => {
      if (reminder.channel === 'whatsapp') {
        const key = `${formatVehicle(reminder.vehicleNumber)}::${reminder.recordType}::${reminder.expiryDateISO}`;
        sentMap.add(key);
      }
    });

    return candidates.filter((c) => {
      const key = `${formatVehicle(c.record.vehicleNumber)}::${c.type}::${c.expiryDate}`;
      
      // If the message has already been sent/tried
      if (sentMap.has(key)) return false;

      // If document is already marked as notified (called/notified by the user)
      const docEntry = c.record[c.type];
      if (docEntry && (docEntry as any).notified) return false;

      // If the user has already failed with failed_no_whatsapp today or previously, check if they are in sent history as failed_no_whatsapp
      const hasFailedNoWhatsApp = sentReminders.some(
        (r) =>
          r.channel === 'whatsapp' &&
          r.deliveryStatus === 'failed_no_whatsapp' &&
          formatVehicle(r.vehicleNumber) === formatVehicle(c.record.vehicleNumber) &&
          r.recordType === c.type
      );
      if (hasFailedNoWhatsApp) return false;

      return true;
    });
  }, [yearDataList, sentReminders]);

  // Extract reminders that have explicitly failed
  const failedReminders = useMemo(() => {
    const allExpiring = collectExpiringNotifications(yearDataList);
    const candidates = allExpiring.filter((item) => item.daysUntilExpiry >= 0 && item.daysUntilExpiry <= 7);

    const failedMap = new Set<string>();
    const excludeMap = new Set<string>();

    const formatVehicle = (v: string) => v.replace(/\s+/g, '').toUpperCase();

    sentReminders.forEach((reminder) => {
      if (reminder.channel === 'whatsapp') {
        const key = `${formatVehicle(reminder.vehicleNumber)}::${reminder.recordType}::${reminder.expiryDateISO}`;
        if (reminder.deliveryStatus === 'success' || reminder.deliveryStatus === 'failed_no_whatsapp') {
          // If ever succeeded or confirmed not on whatsapp, absolutely exclude from retry lists
          excludeMap.add(key);
        } else if (reminder.deliveryStatus === 'failed_error') {
          failedMap.add(key);
        }
      }
    });

    return candidates.filter((c) => {
      const key = `${formatVehicle(c.record.vehicleNumber)}::${c.type}::${c.expiryDate}`;
      // Must have failed before, must NOT be excluded (no success, no confirmed failed_no_whatsapp)
      return failedMap.has(key) && !excludeMap.has(key);
    });
  }, [yearDataList, sentReminders]);

  // Get Today's metrics (since midnight)
  const todayMetrics = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startTimestamp = startOfToday.getTime();

    const todaySent = sentReminders.filter((r) => r.channel === 'whatsapp' && r.sentAt >= startTimestamp);
    
    const success = todaySent.filter((r) => r.deliveryStatus === 'success').length;
    const failedNoWA = todaySent.filter((r) => r.deliveryStatus === 'failed_no_whatsapp').length;
    const failedError = todaySent.filter((r) => r.deliveryStatus === 'failed_error').length;

    return {
      total: todaySent.length,
      success,
      failedNoWA,
      failedError,
    };
  }, [sentReminders]);

  // Get all-time metrics
  const allTimeMetrics = useMemo(() => {
    const allSent = sentReminders.filter((r) => r.channel === 'whatsapp');
    const success = allSent.filter((r) => r.deliveryStatus === 'success').length;
    const failedNoWA = allSent.filter((r) => r.deliveryStatus === 'failed_no_whatsapp').length;
    const failedError = allSent.filter((r) => r.deliveryStatus === 'failed_error').length;

    return {
      total: allSent.length,
      success,
      failedNoWA,
      failedError,
    };
  }, [sentReminders]);

  // Call list logic: Expiring candidate reminders whose sends failed today with failed_no_whatsapp
  const dailyCallList = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startTimestamp = startOfToday.getTime();

    const todayFailedSends = sentReminders.filter(
      (r) => 
        r.channel === 'whatsapp' && 
        r.sentAt >= startTimestamp && 
        r.deliveryStatus === 'failed_no_whatsapp'
    );

    const callsMap = new Map<string, { name: string; phone: string; vehicle: string; document: string; reason: string; item: any }>();
    todayFailedSends.forEach((item) => {
      const key = `${item.vehicleNumber.trim().toUpperCase()}::${item.recordType}`;
      if (!callsMap.has(key)) {
        // Find matching notification
        const matchingNotif = expiringNotifications.find(
          n => n.record.vehicleNumber.trim().toUpperCase() === item.vehicleNumber.trim().toUpperCase() && n.type === item.recordType
        );
        
        callsMap.set(key, {
          name: item.clientName,
          phone: item.phoneNumber || '—',
          vehicle: item.vehicleNumber,
          document: item.documentType,
          reason: 'No WhatsApp',
          item: {
            recordType: item.recordType,
            notification: matchingNotif || {
              record: {
                id: item.id.replace('auto-', '').split('-')[0],
                vehicleNumber: item.vehicleNumber,
                clientName: item.clientName,
                phoneNumber: item.phoneNumber || '',
              },
              type: item.recordType,
              expiryDate: item.expiryDateISO,
              daysUntilExpiry: 0
            }
          }
        });
      }
    });

    return Array.from(callsMap.values());
  }, [sentReminders, expiringNotifications]);

  const toggleAutoReminders = () => {
    if (onUpdateSettings) {
      onUpdateSettings({
        ...settings,
        autoReminderEnabled: !settings.autoReminderEnabled,
      });
    }
  };

  const processSendingLoop = async (list: typeof pendingReminders) => {
    setSendingState({ active: true, message: 'Preparing reminders...', logs: ['Sending process started...'] });

    const config: WhatsAppAutomateConfig = {
      enabled: true,
      url: serverUrl,
      apiKey,
      sessionId,
      mock: false,
    };

    for (let i = 0; i < list.length; i++) {
      const candidate = list[i];
      const { record, type, expiryDate, daysUntilExpiry } = candidate;
      const vehicleNumberText = record.vehicleNumber.trim().toUpperCase();

      setSendingState((prev) => ({
        ...prev,
        message: `Sending ${i + 1}/${list.length}: ${record.clientName} (${vehicleNumberText})`,
        logs: [...prev.logs, `Sending message to ${record.clientName} for vehicle ${vehicleNumberText}...`],
      }));

      try {
        const formattedDate = formatMessageDate(expiryDate) || expiryDate;
        let message = settings.messageTemplates[type]
          .replace('[Client Name]', record.clientName)
          .replace('[Vehicle Number]', vehicleNumberText)
          .replace('[Expiry Date]', formattedDate)
          .replace('[Due Date]', formattedDate);

        const signature = settings.messageTemplates.signature;
        message = message.replace(/\[(?:Company )?Signature\]/g, signature);

        if (type === 'pending' && candidate.amount) {
          message = message.replace('[Amount]', `₹${candidate.amount}`);
        }

        const phone = record.phoneNumber?.replace(/\D/g, '');
        if (!phone) {
          setSendingState((prev) => ({
            ...prev,
            logs: [...prev.logs, `⚠️ Skipped: Phone number missing for ${record.clientName}`],
          }));
          continue;
        }

        const phoneWithCode = phone.startsWith('91') ? phone : `91${phone}`;
        const result = await sendAutomatedWhatsApp(phoneWithCode, message, config);

        const timestamp = Date.now();
        let reminderStatus: SentReminderEntry['status'] = 'inweek';
        if (daysUntilExpiry < 0) reminderStatus = 'expired';
        else if (daysUntilExpiry === 0) reminderStatus = 'today';
        else if (daysUntilExpiry === 1) reminderStatus = 'tomorrow';
        else if (daysUntilExpiry === 2) reminderStatus = 'in2days';

        const documentTypeLabel =
          type === 'insurance'
            ? 'Insurance'
            : type === 'puc'
            ? 'Pollution Certificate'
            : type === 'fitness'
            ? 'Fitness Certificate'
            : type === 'registration'
            ? 'Registration'
            : 'Pending Fees';

        const reminderEntry: SentReminderEntry = {
          id: `auto-${record.id}-${type}-${timestamp}`,
          vehicleNumber: vehicleNumberText,
          clientName: record.clientName,
          documentType: documentTypeLabel,
          recordType: type,
          status: reminderStatus,
          sentAt: timestamp,
          channel: 'whatsapp',
          expiryDateISO: expiryDate,
          amount: type === 'pending' ? candidate.amount : undefined,
          notes: (record[type] as any)?.notes ?? undefined,
          phoneNumber: record.phoneNumber,
          deliveryStatus: result.status,
          deliveryError: result.error,
        };

        if (onSetSentReminders) {
          onSetSentReminders((prev) => [reminderEntry, ...prev]);
        }

        if (result.status === 'success') {
          showNotification('WhatsApp Reminder Sent', `Auto-reminder sent to ${record.clientName} (${vehicleNumberText})`);
          setSendingState((prev) => ({
            ...prev,
            logs: [...prev.logs, `✅ Success: Sent to ${record.clientName} (${vehicleNumberText})`],
          }));
        } else {
          setSendingState((prev) => ({
            ...prev,
            logs: [...prev.logs, `❌ Failed: ${result.error || 'Server error'} for ${record.clientName}`],
          }));
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        setSendingState((prev) => ({
          ...prev,
          logs: [...prev.logs, `❌ Error sending to ${record.clientName}: ${errorMsg}`],
        }));
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    setSendingState((prev) => ({
      ...prev,
      active: false,
      message: 'All messages processed.',
      logs: [...prev.logs, 'Process finished.'],
    }));
  };

  const forceSendAll = () => processSendingLoop(pendingReminders);
  const forceSendFailedOnly = () => processSendingLoop(failedReminders);

  const handleMarkAsCalled = (item: {
    recordType: 'insurance' | 'puc' | 'fitness' | 'registration' | 'pending';
    notification: ExpiryNotification;
  }) => {
    const updatedYearData = yearDataList.map((year) => {
      let yearChanged = false;
      const updatedRecords = year.records.map((record) => {
        if (record.id === item.notification.record.id) {
          const typeKey = item.recordType;
          const entry = record[typeKey];
          if (entry) {
            yearChanged = true;
            return {
              ...record,
              [typeKey]: {
                ...entry,
                notified: true,
              },
            };
          }
        }
        return record;
      });
      if (yearChanged) {
        return { ...year, records: updatedRecords };
      }
      return year;
    });
    onYearDataChange(updatedYearData);
  };

  return (
    <div
      className="h-full overflow-y-auto px-4 pb-20 pt-6 text-[#0b0b0f] dark:text-white sm:px-6 lg:px-10"
      style={{ fontFamily: IOS_FONT_STACK }}
    >
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-ios-gray-900 dark:text-white">Dashboard</h1>
            <p className="text-sm text-ios-gray-500 dark:text-white/60">Overview of WhatsApp automations and call reminders</p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex h-2.5 w-2.5 rounded-full ${status === 'online' ? 'bg-emerald-500' : 'bg-rose-500'} ${status === 'checking' ? 'animate-pulse' : ''}`} />
            <span className="text-xs font-semibold text-ios-gray-500">
              OpenWA Status: {status === 'online' ? 'Connected ✓' : 'Offline'}
            </span>
          </div>
        </div>

        {/* Dispatch Controls & Automation Configuration */}
        <section className="rounded-[32px] border border-black/5 bg-white/80 p-6 shadow-[0_16px_40px_-32px_rgba(10,10,15,0.32)] backdrop-blur-2xl dark:border-white/10 dark:bg-[#0f1013]/90 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-black/5 dark:border-white/5">
            <div>
              <h2 className="text-lg font-semibold text-black/75 dark:text-white/90">Automated Reminder Dispatch</h2>
              <p className="text-xs text-ios-gray-500 dark:text-white/60 mt-0.5">
                Automatically scans and delivers reminders for expiring documents every 2 minutes.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-ios-gray-800 dark:text-zinc-300">
                {settings.autoReminderEnabled ? 'Active (ON)' : 'Disabled (OFF)'}
              </span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoReminderEnabled ?? false}
                  onChange={toggleAutoReminders}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-ios-gray-200 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-[#34C759]"></div>
              </label>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <button
              onClick={forceSendAll}
              disabled={sendingState.active || status !== 'online' || pendingReminders.length === 0}
              className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-6 py-3 font-semibold text-white hover:bg-[#0066d6] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md"
            >
              {sendingState.active ? (
                <>
                  <Loader className="h-4 w-4 animate-spin" />
                  Sending Reminders...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Force Send All Pending ({pendingReminders.length})
                </>
              )}
            </button>
            <button
              onClick={forceSendFailedOnly}
              disabled={sendingState.active || status !== 'online' || failedReminders.length === 0}
              className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#FF9500] px-6 py-3 font-semibold text-white hover:bg-[#e08400] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md"
            >
              <AlertTriangle className="h-4 w-4" />
              Force Retry Failed Sends ({failedReminders.length})
            </button>
          </div>

          {/* Active logs display */}
          {sendingState.logs.length > 0 && (
            <div className="rounded-2xl bg-black/5 dark:bg-white/5 p-4 border border-black/5 dark:border-white/5">
              <p className="text-xs font-semibold text-ios-gray-400 uppercase tracking-wider mb-2">Process Logs</p>
              {sendingState.message && (
                <div className="text-sm font-medium text-[#007AFF] dark:text-[#30d158] mb-2 animate-pulse">
                  {sendingState.message}
                </div>
              )}
              <div className="max-h-[150px] overflow-y-auto space-y-1 font-mono text-[11px] text-ios-gray-600 dark:text-white/70">
                {sendingState.logs.slice().reverse().map((log, index) => (
                  <div key={index} className="truncate">
                    {log}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* WhatsApp Automation & Call List Section */}
        <section className="grid gap-6 lg:grid-cols-2">
          {/* Today's Message Status */}
          <div className="rounded-[32px] border border-black/5 bg-white/80 p-6 shadow-ios-md dark:border-white/10 dark:bg-[#0f1013]/90 flex flex-col justify-between">
            <div>
              <h3 className="text-md font-semibold text-black/85 dark:text-white/95 mb-4 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#007AFF] animate-pulse" />
                Today's Dispatch Summary
              </h3>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Total Dispatched', value: todayMetrics.total, color: 'text-ios-gray-900 dark:text-white' },
                  { label: 'Delivered Success', value: todayMetrics.success, color: 'text-emerald-500' },
                  { label: 'No WhatsApp Found', value: todayMetrics.failedNoWA, color: 'text-amber-500' },
                  { label: 'API Send Error', value: todayMetrics.failedError, color: 'text-rose-500' },
                ].map(({ label, value, color }) => (
                  <div key={label} className="bg-black/[0.02] dark:bg-white/[0.03] rounded-2xl p-4 border border-black/5 dark:border-white/5">
                    <span className="text-[11px] text-ios-gray-400 uppercase tracking-wider block">{label}</span>
                    <span className={`text-2xl font-bold block mt-1 ${color}`}>{value}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 border-t border-black/5 dark:border-white/5 pt-4 flex justify-between items-center text-xs text-black/50 dark:text-white/40">
              <span>Today's Total Operations</span>
              <span className="font-semibold text-black/80 dark:text-white/80">{todayMetrics.total} messages</span>
            </div>
          </div>

          {/* All Time Status */}
          <div className="rounded-[32px] border border-black/5 bg-white/80 p-6 shadow-ios-md dark:border-white/10 dark:bg-[#0f1013]/90 flex flex-col justify-between">
            <div>
              <h3 className="text-md font-semibold text-black/85 dark:text-white/95 mb-4 flex items-center gap-2">
                <CheckSquare className="text-emerald-500 h-4.5 w-4.5" />
                All-Time Dispatch Statistics
              </h3>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Total Dispatched', value: allTimeMetrics.total, color: 'text-ios-gray-900 dark:text-white' },
                  { label: 'Delivered Success', value: allTimeMetrics.success, color: 'text-emerald-500' },
                  { label: 'No WhatsApp Found', value: allTimeMetrics.failedNoWA, color: 'text-amber-500' },
                  { label: 'API Send Errors', value: allTimeMetrics.failedError, color: 'text-rose-500' },
                ].map(({ label, value, color }) => (
                  <div key={label} className="bg-black/[0.02] dark:bg-white/[0.03] rounded-2xl p-4 border border-black/5 dark:border-white/5">
                    <span className="text-[11px] text-ios-gray-400 uppercase tracking-wider block">{label}</span>
                    <span className={`text-2xl font-bold block mt-1 ${color}`}>{value}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 border-t border-black/5 dark:border-white/5 pt-4 flex justify-between items-center text-xs text-black/50 dark:text-white/40">
              <span>All-Time Total Operations</span>
              <span className="font-semibold text-black/80 dark:text-white/80">{allTimeMetrics.total} messages</span>
            </div>
          </div>
        </section>

        {/* Daily Call List */}
        <section className="rounded-[32px] border border-black/5 bg-white/80 p-6 shadow-ios-md dark:border-white/10 dark:bg-[#0f1013]/90">
          <h2 className="text-lg font-semibold text-black/75 dark:text-white/90 flex items-center gap-2 mb-1">
            <Phone className="h-5 w-5 text-[#34C759]" />
            Daily Call List
          </h2>
          <p className="text-xs text-ios-gray-500 dark:text-white/60 mb-4">
            Below clients failed to receive WhatsApp updates today. Call them to resolve issues. (Resets daily at midnight)
          </p>

          {dailyCallList.length === 0 ? (
            <div className="text-center py-8 bg-black/[0.01] dark:bg-white/[0.02] rounded-2xl border border-dashed border-black/10 dark:border-white/10">
              <CheckCircle className="h-10 w-10 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-semibold text-ios-gray-800 dark:text-white">All Clear!</p>
              <p className="text-xs text-ios-gray-400 mt-0.5">No failed dispatches requiring manual phone calls today.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-black/5 dark:border-white/5 text-[11px] text-ios-gray-400 uppercase tracking-wider font-semibold">
                    <th className="pb-2">Client Name</th>
                    <th className="pb-2">Phone Number</th>
                    <th className="pb-2">Vehicle</th>
                    <th className="pb-2">Document</th>
                    <th className="pb-2">Failure Reason</th>
                    <th className="pb-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/5 text-sm">
                  {dailyCallList.map((client, idx) => (
                    <tr key={idx} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 font-semibold text-ios-gray-900 dark:text-white">{client.name}</td>
                      <td className="py-3 text-[#007AFF] font-medium hover:underline">
                        <a href={`tel:${client.phone}`}>{client.phone}</a>
                      </td>
                      <td className="py-3 text-ios-gray-600 dark:text-white/70">{client.vehicle}</td>
                      <td className="py-3 text-ios-gray-600 dark:text-white/70">{client.document}</td>
                      <td className="py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${client.reason === 'No WhatsApp' ? 'bg-amber-500/10 text-amber-500' : 'bg-rose-500/10 text-rose-500'}`}>
                          <XCircle className="h-3.5 w-3.5" />
                          {client.reason}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <a
                            href={`tel:${client.phone.replace(/\D/g, '')}`}
                            className="flex h-8 w-8 items-center justify-center rounded-xl bg-ios-blue text-white shadow-sm hover:bg-blue-600 transition-colors"
                            title="Call Client"
                          >
                            <Phone className="h-4 w-4" />
                          </a>
                          <button
                            onClick={() => handleMarkAsCalled(client.item)}
                            className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm hover:bg-emerald-600 transition-colors"
                            title="Mark as Called & Notified"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default DesktopDashboard;

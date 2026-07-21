import React, { useMemo } from 'react';
import type { YearData, SentReminderEntry } from '../types';
import type { ExpiryNotification } from '../utils/notifications';
import { useDashboardMetrics } from '../hooks/useDashboardMetrics';

interface MobileDashboardProps {
  yearDataList: YearData[];
  onYearDataChange: (value: YearData[]) => void;
  expiringNotifications: ExpiryNotification[];
  sentReminders: SentReminderEntry[];
  onSetSentReminders: (
    value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[]),
  ) => void;
  onOpenWorkspace?: () => void;
  onOpenNotifications?: () => void;
  onOpenSettings?: () => void;
}

const IOS_FONT_STACK = "'SF Pro Display', 'SF Pro Text', -apple-system, 'Helvetica Neue', 'Segoe UI', sans-serif";


const MobileDashboard: React.FC<MobileDashboardProps> = ({
  yearDataList,
  onYearDataChange,
  expiringNotifications,
  sentReminders,
}) => {
  useDashboardMetrics(yearDataList, expiringNotifications);

  // Today's metrics (since midnight)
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

  // All-time metrics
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

  const handleMarkAsCalled = (item: { recordType: string; notification: ExpiryNotification }) => {
    if (!item.notification?.record?.id) return;
    
    const updatedYearData = yearDataList.map((year) => {
      let yearChanged = false;
      const updatedRecords = year.records.map((record) => {
        if (record.id === item.notification.record.id) {
          const typeKey = item.recordType as 'insurance' | 'puc' | 'fitness' | 'registration' | 'pending';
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
      return yearChanged ? { ...year, records: updatedRecords } : year;
    });
    onYearDataChange(updatedYearData);
  };

  return (
    <div
      className="h-full overflow-y-auto px-4 pb-24 pt-4 text-[#0f1115] dark:text-white"
      style={{ fontFamily: IOS_FONT_STACK }}
    >
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-[12px] text-black/50 dark:text-white/50 mt-0.5">Overview of WhatsApp automations and call reminders</p>
      </div>

      {/* Today's Dispatch Summary */}
      <section className="rounded-2xl border border-black/[0.06] bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.03)] dark:border-white/[0.08] dark:bg-[#15151f] mb-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-semibold text-black/85 dark:text-white/90">Today's Dispatch</h2>
            <p className="text-[11px] text-black/50 dark:text-white/50">WhatsApp sends processed today</p>
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/10 text-blue-500">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-500/[0.04] border border-emerald-500/[0.08] p-2.5 text-center">
            <p className="text-[10px] text-black/50 dark:text-white/50 font-medium">Sent</p>
            <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{todayMetrics.success}</p>
          </div>
          <div className="rounded-xl bg-rose-500/[0.04] border border-rose-500/[0.08] p-2.5 text-center">
            <p className="text-[10px] text-black/50 dark:text-white/50 font-medium">No WA</p>
            <p className="text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">{todayMetrics.failedNoWA}</p>
          </div>
          <div className="rounded-xl bg-amber-500/[0.04] border border-amber-500/[0.08] p-2.5 text-center">
            <p className="text-[10px] text-black/50 dark:text-white/50 font-medium">Failed</p>
            <p className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5">{todayMetrics.failedError}</p>
          </div>
        </div>
      </section>

      {/* All-Time Statistics */}
      <section className="rounded-2xl border border-black/[0.06] bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.03)] dark:border-white/[0.08] dark:bg-[#15151f] mb-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-semibold text-black/85 dark:text-white/90">All-Time Statistics</h2>
            <p className="text-[11px] text-black/50 dark:text-white/50">Overall reminder dispatch history</p>
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-500">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-500/[0.04] border border-emerald-500/[0.08] p-2.5 text-center">
            <p className="text-[10px] text-black/50 dark:text-white/50 font-medium">Sent</p>
            <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{allTimeMetrics.success}</p>
          </div>
          <div className="rounded-xl bg-rose-500/[0.04] border border-rose-500/[0.08] p-2.5 text-center">
            <p className="text-[10px] text-black/50 dark:text-white/50 font-medium">No WA</p>
            <p className="text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">{allTimeMetrics.failedNoWA}</p>
          </div>
          <div className="rounded-xl bg-amber-500/[0.04] border border-amber-500/[0.08] p-2.5 text-center">
            <p className="text-[10px] text-black/50 dark:text-white/50 font-medium">Failed</p>
            <p className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5">{allTimeMetrics.failedError}</p>
          </div>
        </div>
      </section>

      {/* Daily Call List */}
      <section className="rounded-2xl border border-black/[0.06] bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.03)] dark:border-white/[0.08] dark:bg-[#15151f]">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold text-black/85 dark:text-white/90">Daily Call List</h2>
              {dailyCallList.length > 0 && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                  {dailyCallList.length}
                </span>
              )}
            </div>
            <p className="text-[11px] text-black/50 dark:text-white/50">Clients to call today (not on WhatsApp)</p>
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h2a2 2 0 012 2v2.5a2 2 0 01-.2 1l-1.5 2a11.022 11.022 0 005.5 5.5l2-1.5a2 2 0 011-.2H20a2 2 0 012 2V20a2 2 0 01-2 2h-2C9.003 22 2 14.997 2 6V5z" />
            </svg>
          </span>
        </div>

        <div className="space-y-2 mt-2">
          {dailyCallList.length === 0 ? (
            <div className="py-6 text-center text-xs text-black/40 dark:text-white/40">
              No voice reminders required today.
            </div>
          ) : (
            dailyCallList.map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/[0.02] border border-black/[0.04] dark:bg-white/[0.02] dark:border-white/[0.04]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="font-semibold text-xs text-black/90 dark:text-white truncate">{item.name}</p>
                    <span className="px-1 py-0.5 rounded text-[8px] font-bold bg-rose-500/10 text-rose-500 uppercase tracking-wide">
                      {item.document}
                    </span>
                  </div>
                  <p className="text-[10px] text-black/45 dark:text-white/45 mt-0.5">
                    {item.vehicle} • {item.phone}
                  </p>
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <a
                    href={`tel:${item.phone.replace(/\D/g, '')}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500 text-white shadow-sm"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h2a2 2 0 012 2v2.5a2 2 0 01-.2 1l-1.5 2a11.022 11.022 0 005.5 5.5l2-1.5a2 2 0 011-.2H20a2 2 0 012 2V20a2 2 0 01-2 2h-2C9.003 22 2 14.997 2 6V5z" />
                    </svg>
                  </a>
                  <button
                    onClick={() => handleMarkAsCalled(item.item)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-white shadow-sm"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};

export default MobileDashboard;

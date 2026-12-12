import { useMemo } from 'react';
import type {
  RecordType,
  YearData,
} from '../types';
import type { ExpiryNotification } from '../utils/notifications';

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'PUC',
  fitness: 'Fitness',
  registration: 'Registration',
  pending: 'Pending',
};

const normalizeAmount = (value?: string): number => {
  if (!value) {
    return 0;
  }
  const numeric = Number.parseFloat(value.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(numeric) ? numeric : 0;
};

export const formatIndianAmount = (value: number): string => {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value);
};

export const getRenewalDateMeta = (value?: string) => {
  if (!value) {
    return { weekday: '--', dateLabel: '--' };
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return { weekday: '--', dateLabel: value };
  }

  return {
    weekday: parsed.toLocaleDateString('en-IN', { weekday: 'short' }),
    dateLabel: parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
  };
};

export type DashboardMonthlyBucket = {
  key: string;
  label: string;
  newRecords: number;
  renewals: number;
  pendingRaised: number;
};

export interface DashboardMetrics {
  totalRecords: number;
  uniqueClients: number;
  pendingRecords: number;
  pendingAmount: number;
  newInThirtyDays: number;
  typeBreakdown: Record<RecordType, number>;
  yearLeaders: Array<{ year: string; total: number; pending: number }>;
  soonExpiring: number;
  overdueExpiring: number;
  monthlyBuckets: DashboardMonthlyBucket[];
}

export const useDashboardMetrics = (
  yearDataList: YearData[],
  expiringNotifications: ExpiryNotification[],
  leadDays = 7,
): DashboardMetrics => {
  return useMemo(() => {
    const recordWrappers = yearDataList.flatMap(year =>
      year.records.map(record => ({ year: year.year, record })),
    );
    const totalRecords = recordWrappers.length;
    const uniqueClients = new Set(
      recordWrappers.map(item => `${item.record.vehicleNumber}|${item.record.clientName}`.toUpperCase()),
    );
    const pendingRecords = recordWrappers.filter(item => Boolean(item.record.pending));
    const pendingAmount = pendingRecords.reduce(
      (sum, item) => sum + normalizeAmount(item.record.pending?.amount),
      0,
    );
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const newInThirtyDays = recordWrappers.filter(item =>
      typeof item.record.createdAt === 'number' && now - item.record.createdAt <= thirtyDaysMs,
    ).length;

    const typeBreakdown: Record<RecordType, number> = {
      insurance: 0,
      puc: 0,
      fitness: 0,
      registration: 0,
      pending: 0,
    };
    recordWrappers.forEach(({ record }) => {
      (Object.keys(typeBreakdown) as RecordType[]).forEach(type => {
        if (record[type]) {
          typeBreakdown[type] += 1;
        }
      });
    });

    const yearLeaders = [...yearDataList]
      .sort((a, b) => b.records.length - a.records.length)
      .slice(0, 5)
      .map(year => ({
        year: year.year,
        total: year.records.length,
        pending: year.records.filter(record => record.pending).length,
      }));

    const effectiveLead = Math.max(1, Math.min(30, Math.round(leadDays || 7)));
    const soonExpiring = expiringNotifications.filter(item => item.daysUntilExpiry >= 0 && item.daysUntilExpiry <= effectiveLead).length;
    const overdueExpiring = expiringNotifications.filter(item => item.daysUntilExpiry < 0).length;

    const monthlyBuckets: DashboardMonthlyBucket[] = [];

    for (let offset = 5; offset >= 0; offset -= 1) {
      const ref = new Date();
      ref.setDate(1);
      ref.setHours(0, 0, 0, 0);
      ref.setMonth(ref.getMonth() - offset);
      const key = `${ref.getFullYear()}-${ref.getMonth()}`;
      monthlyBuckets.push({
        key,
        label: ref.toLocaleString('en-US', { month: 'short' }),
        newRecords: 0,
        renewals: 0,
        pendingRaised: 0,
      });
    }

    const bucketMap = new Map(monthlyBuckets.map(bucket => [bucket.key, bucket]));

    const bucketKeyFromDateStr = (value: string): string | null => {
      if (value.length >= 7 && value.charCodeAt(4) === 45) {
        const y = Number(value.slice(0, 4));
        const m = Number(value.slice(5, 7));
        if (Number.isInteger(y) && Number.isInteger(m) && m >= 1 && m <= 12) {
          return `${y}-${m - 1}`;
        }
      }
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${d.getMonth()}`;
    };

    recordWrappers.forEach(({ record }) => {
      if (typeof record.createdAt === 'number') {
        const created = new Date(record.createdAt);
        const bucket = bucketMap.get(`${created.getFullYear()}-${created.getMonth()}`);
        if (bucket) {
          bucket.newRecords += 1;
        }
      }
      if (record.pending && typeof record.pending.expiryDate === 'string') {
        const bKey = bucketKeyFromDateStr(record.pending.expiryDate);
        const bucket = bKey ? bucketMap.get(bKey) : undefined;
        if (bucket) {
          bucket.pendingRaised += 1;
        }
      }
    });

    expiringNotifications.forEach(notification => {
      const bKey = bucketKeyFromDateStr(notification.expiryDate);
      const bucket = bKey ? bucketMap.get(bKey) : undefined;
      if (bucket) {
        bucket.renewals += 1;
      }
    });

    return {
      totalRecords,
      uniqueClients: uniqueClients.size,
      pendingRecords: pendingRecords.length,
      pendingAmount,
      newInThirtyDays,
      typeBreakdown,
      yearLeaders,
      soonExpiring,
      overdueExpiring,
      monthlyBuckets,
    };
  }, [yearDataList, expiringNotifications, leadDays]);
};

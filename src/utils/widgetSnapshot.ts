import {
  BRANCHES,
  DEFAULT_TEMPLATES,
  type BranchId,
  type MessageTemplate,
  type PendingInsuranceRecord,
  type RecordType,
  type YearData,
  type WidgetTheme,
} from '../types';
import { formatIndianAmount } from '../hooks/useDashboardMetrics';
import { notificationStatus, type ExpiryNotification } from './notifications';
import { formatMessageDate } from './template';

export interface WidgetExpiryItem {
  id: string;
  vehicleNumber: string;
  clientName: string;
  phoneNumber: string;
  recordType: RecordType;
  typeCode: string;
  typeLabel: string;
  expiryDate: string;
  daysUntilExpiry: number;
  amount: string;
  waUrl: string;
  waWebUrl: string;
  smsUrl: string;
  telUrl: string;
}

export interface WidgetPendingPolicyItem {
  id: string;
  vehicleNumber: string;
  clientName: string;
  insuranceCompany: string;
  expiryDate: string;
  phoneNumber: string;
  hasPhone: boolean;
  policyNumber: string;
}

export interface WidgetPendingFeeItem {
  id: string;
  vehicleNumber: string;
  clientName: string;
  phoneNumber: string;
  amount: string;
  formattedAmount: string;
  expiryDate: string;
  daysOverdue: number;
  waUrl: string;
  waWebUrl: string;
}

export interface WidgetSnapshot {
  schemaVersion: number;
  updatedAt: number;
  branchId: BranchId;
  branchLabel: string;
  activeYear: string;
  theme: 'light' | 'dark' | 'system';
  widgetTheme: WidgetTheme;
  totalRecords: number;
  expiries: {
    expiredCount: number;
    todayCount: number;
    weekCount: number;
    urgentCount: number;
    queueTotalCount: number;
    allNotificationsCount: number;
    items: WidgetExpiryItem[];
  };
  categories: Record<RecordType, number>;
  urgentCategory: RecordType;
  pendingFees: {
    count: number;
    overdueCount: number;
    amount: number;
    formattedAmount: string;
    compactAmount: string;
    items: WidgetPendingFeeItem[];
  };
  pendingPolicies: {
    count: number;
    withPhoneCount: number;
    missingPhoneCount: number;
    items: WidgetPendingPolicyItem[];
  };
}

const TYPE_CODES: Record<RecordType, string> = {
  insurance: 'INS',
  puc: 'PUC',
  fitness: 'FIT',
  registration: 'REG',
  pending: 'PEN',
};

const TYPE_LABELS: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'PUC',
  fitness: 'Fitness',
  registration: 'Passing',
  pending: 'Pending Fee',
};

const normalizeAmount = (value?: string): number => {
  if (!value) return 0;
  const parsed = Number.parseFloat(value.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatCompactRupees = (amount: number): string => {
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  }
  if (amount >= 1000) {
    return `₹${(amount / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return `₹${Math.round(amount)}`;
};

const cleanDigits = (raw?: string): string => (raw ? raw.replace(/\D/g, '') : '');

const buildMessageUrls = (
  phoneRaw: string | undefined,
  type: RecordType,
  vehicleNumber: string,
  clientName: string,
  expiryDate: string,
  amount: string | undefined,
  templates: MessageTemplate,
  signature: string,
) => {
  const digits = cleanDigits(phoneRaw);
  if (!digits) {
    return { waUrl: '', waWebUrl: '', smsUrl: '', telUrl: '' };
  }

  const phoneWithCode = digits.length === 10 ? `91${digits}` : digits;
  const localPhone = digits.length > 10 ? digits.slice(-10) : digits;
  const formattedDate = formatMessageDate(expiryDate) || expiryDate;
  const templateBody = templates?.[type] || DEFAULT_TEMPLATES[type];

  let message = templateBody
    .replace(/\[Client Name\]/g, clientName || 'Client')
    .replace(/\[Vehicle Number\]/g, vehicleNumber.trim().toUpperCase())
    .replace(/\[Expiry Date\]/g, formattedDate)
    .replace(/\[Due Date\]/g, formattedDate)
    .replace(/\[(?:Company )?Signature\]/g, signature || templates.signature || DEFAULT_TEMPLATES.signature);

  if (type === 'pending' && amount) {
    message = message.replace(/\[Amount\]/g, `₹${amount}`);
  }

  const encoded = encodeURIComponent(message);
  return {
    waUrl: `whatsapp://send?phone=${phoneWithCode}&text=${encoded}`,
    waWebUrl: `https://wa.me/${phoneWithCode}?text=${encoded}`,
    smsUrl: `sms:${localPhone}?body=${encoded}`,
    telUrl: `tel:${localPhone}`,
  };
};

export interface BuildWidgetSnapshotInput {
  yearDataList: YearData[];
  expiringNotifications: ExpiryNotification[];
  pendingRecords: PendingInsuranceRecord[];
  activeBranch: BranchId;
  activeYear: string;
  templates: MessageTemplate;
  signature: string;
  theme?: 'light' | 'dark' | 'system';
  widgetTheme?: WidgetTheme;
}

/**
 * Builds a complete offline-resilient widget payload using real in-app records,
 * notifications, saved message templates, pending fee balances, and branch-filtered pending policies.
 */
export function buildWidgetSnapshot({
  yearDataList,
  expiringNotifications,
  pendingRecords,
  activeBranch,
  activeYear,
  templates,
  signature,
  theme = 'system',
  widgetTheme = 'light',
}: BuildWidgetSnapshotInput): WidgetSnapshot {
  const branchInfo = BRANCHES.find((b) => b.id === activeBranch);
  const categories: Record<RecordType, number> = {
    insurance: 0,
    puc: 0,
    fitness: 0,
    registration: 0,
    pending: 0,
  };

  let totalRecords = 0;
  let pendingFeeAmount = 0;
  let pendingFeeCount = 0;
  let pendingFeeOverdueCount = 0;
  const rawPendingFees: Array<WidgetPendingFeeItem & { numericAmount: number }> = [];

  const todayMidnight = new Date();
  todayMidnight.setHours(0, 0, 0, 0);

  for (const year of yearDataList) {
    for (const record of year.records || []) {
      totalRecords += 1;
      (Object.keys(categories) as RecordType[]).forEach((type) => {
        if (record[type]) {
          categories[type] += 1;
        }
      });
      if (record.pending) {
        pendingFeeCount += 1;
        const amtNum = normalizeAmount(record.pending.amount);
        pendingFeeAmount += amtNum;

        const vehicle = (record.vehicleNumber || '').trim().toUpperCase();
        const client = (record.clientName || '').trim() || 'Client';
        const dueStr = record.pending.expiryDate || '';
        const parsedDue = dueStr ? new Date(dueStr) : null;
        let daysOverdue = 0;
        if (parsedDue && !Number.isNaN(parsedDue.getTime())) {
          parsedDue.setHours(0, 0, 0, 0);
          daysOverdue = Math.round((todayMidnight.getTime() - parsedDue.getTime()) / 86400000);
        }
        if (daysOverdue >= 1) {
          pendingFeeOverdueCount += 1;
        }

        const feeUrls = buildMessageUrls(
          record.phoneNumber,
          'pending',
          vehicle,
          client,
          dueStr,
          record.pending.amount,
          templates,
          signature,
        );
        rawPendingFees.push({
          id: record.id || `${vehicle}-${rawPendingFees.length}`,
          vehicleNumber: vehicle,
          clientName: client,
          phoneNumber: cleanDigits(record.phoneNumber),
          amount: record.pending.amount || String(Math.round(amtNum)),
          formattedAmount: `₹${formatIndianAmount(amtNum)}`,
          expiryDate: dueStr,
          daysOverdue,
          waUrl: feeUrls.waUrl,
          waWebUrl: feeUrls.waWebUrl,
          numericAmount: amtNum,
        });
      }
    }
  }

  rawPendingFees.sort((a, b) => {
    if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
    return b.numericAmount - a.numericAmount;
  });
  const pendingFeeItems: WidgetPendingFeeItem[] = rawPendingFees
    .slice(0, 60)
    .map(({ numericAmount: _drop, ...item }) => item);

  const dueByType: Record<RecordType, number> = {
    insurance: 0,
    puc: 0,
    fitness: 0,
    registration: 0,
    pending: 0,
  };

  let expiredCount = 0;
  let todayCount = 0;
  let weekCount = 0;

  const activeQueueItems: Array<{ item: ExpiryNotification; urgencyDays: number }> = [];

  for (const notif of expiringNotifications) {
    const status = notificationStatus(notif.type, notif.daysUntilExpiry);
    if (!status) continue;
    const urgencyDays = notif.type === 'pending' ? notif.daysUntilExpiry + 30 : notif.daysUntilExpiry;
    if (status === 'expired') {
      expiredCount += 1;
    } else if (status === 'today') {
      todayCount += 1;
    } else {
      weekCount += 1;
    }
    dueByType[notif.type] = (dueByType[notif.type] || 0) + 1;
    activeQueueItems.push({ item: notif, urgencyDays });
  }

  activeQueueItems.sort((a, b) => a.urgencyDays - b.urgencyDays);

  const branchPendingPolicies = pendingRecords
    .filter((rec) => !rec.branchId || rec.branchId === activeBranch)
    .sort((a, b) => (b.scannedAt || 0) - (a.scannedAt || 0));

  let withPhoneCount = 0;
  const pendingPolicyItems: WidgetPendingPolicyItem[] = [];
  for (const rec of branchPendingPolicies) {
    const digits = cleanDigits(rec.phoneNumber);
    const hasPhone = digits.length >= 10;
    if (hasPhone) withPhoneCount += 1;
    if (pendingPolicyItems.length < 4) {
      pendingPolicyItems.push({
        id: rec.id,
        vehicleNumber: (rec.vehicleNumber || '').trim().toUpperCase(),
        clientName: (rec.clientName || '').trim() || 'New Client',
        insuranceCompany: (rec.insuranceCompany || '').trim() || 'Insurance Policy',
        expiryDate: rec.expiryDate || '',
        phoneNumber: digits,
        hasPhone,
        policyNumber: (rec.policyNumber || '').trim(),
      });
    }
  }

  const urgentCategory = (Object.keys(dueByType) as RecordType[]).reduce<RecordType>(
    (best, current) => (dueByType[current] > dueByType[best] ? current : best),
    branchPendingPolicies.length > 0 && expiringNotifications.length === 0 ? 'pending' : 'insurance',
  );

  // Store up to 120 nearest expiring queued items so Android recalculates dates cleanly at midnight
  const storedExpiries = activeQueueItems.slice(0, 120).map(({ item }, idx): WidgetExpiryItem => {
    const vehicle = (item.record.vehicleNumber || '').trim().toUpperCase();
    const client = (item.record.clientName || '').trim() || 'Client';
    const urls = buildMessageUrls(
      item.record.phoneNumber,
      item.type,
      vehicle,
      client,
      item.expiryDate,
      item.amount,
      templates,
      signature,
    );
    return {
      id: `${item.record.id || idx}-${item.type}`,
      vehicleNumber: vehicle,
      clientName: client,
      phoneNumber: cleanDigits(item.record.phoneNumber),
      recordType: item.type,
      typeCode: TYPE_CODES[item.type],
      typeLabel: TYPE_LABELS[item.type],
      expiryDate: item.expiryDate,
      daysUntilExpiry: item.daysUntilExpiry,
      amount: item.amount || '',
      waUrl: urls.waUrl,
      waWebUrl: urls.waWebUrl,
      smsUrl: urls.smsUrl,
      telUrl: urls.telUrl,
    };
  });

  return {
    schemaVersion: 1,
    updatedAt: Date.now(),
    branchId: activeBranch,
    branchLabel: branchInfo?.name || 'Jamkandorna',
    activeYear: activeYear || '',
    theme,
    widgetTheme,
    totalRecords,
    expiries: {
      expiredCount,
      todayCount,
      weekCount,
      urgentCount: expiredCount + todayCount,
      queueTotalCount: expiredCount + todayCount + weekCount,
      allNotificationsCount: activeQueueItems.length,
      items: storedExpiries,
    },
    categories,
    urgentCategory,
    pendingFees: {
      count: pendingFeeCount,
      overdueCount: pendingFeeOverdueCount,
      amount: pendingFeeAmount,
      formattedAmount: `₹${formatIndianAmount(pendingFeeAmount)}`,
      compactAmount: formatCompactRupees(pendingFeeAmount),
      items: pendingFeeItems,
    },
    pendingPolicies: {
      count: branchPendingPolicies.length,
      withPhoneCount,
      missingPhoneCount: Math.max(0, branchPendingPolicies.length - withPhoneCount),
      items: pendingPolicyItems,
    },
  };
}

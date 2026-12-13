export interface Record {
  id: string;
  vehicleNumber: string;
  clientName: string;
  phoneNumber: string;
  expiryDate: string;
  createdAt: number;
  amount?: string; // For pending payments
}

export type RecordType = 'insurance' | 'puc' | 'fitness' | 'registration' | 'pending';

export type NotificationStatus = 'expired' | 'today' | 'tomorrow' | 'in2days' | 'inweek';

export type SendChannel = 'whatsapp' | 'sms';

export interface SentReminderEntry {
  id: string;
  vehicleNumber: string;
  clientName: string;
  documentType: string;
  recordType: RecordType;
  status: NotificationStatus;
  sentAt: number;
  channel: SendChannel;
  expiryDateISO: string;
  amount?: string;
  notes?: string;
  phoneNumber?: string;
  deliveryStatus?: 'success' | 'opened' | 'failed_no_whatsapp' | 'failed_error';
  deliveryUncertain?: boolean;
  deliveryError?: string;
}

export type AppMode = 'instant' | 'record';

export interface PendingPaymentEntry {
  id: string;
  date: string; // YYYY-MM-DD payment received date
  amount: string; // Positive INR amount string
  note?: string; // Optional mode/remark (Cash, UPI, etc.)
  createdAt?: number;
}

export interface ClientRecord {
  id: string;
  vehicleNumber: string;
  clientName: string;
  phoneNumber: string;
  insurance?: {
    expiryDate: string;
    vehicleDetails?: string;
    insuranceCompany?: string;
    policyNumber?: string;
    notes?: string;
    notified?: boolean;
  };
  puc?: {
    expiryDate: string;
    vehicleDetails?: string;
    notes?: string;
    notified?: boolean;
  };
  fitness?: {
    expiryDate: string;
    vehicleDetails?: string;
    notes?: string;
    notified?: boolean;
  };
  registration?: {
    expiryDate: string;
    vehicleDetails?: string;
    notes?: string;
    notified?: boolean;
  };
  pending?: {
    expiryDate: string;
    amount: string; // Remaining balance (canonical across dashboard, widgets, notifications & PDF)
    originalAmount?: string;
    payments?: PendingPaymentEntry[];
    notified?: boolean;
  };
  createdAt: number;
  updatedAt: number;
}

export type TrashReason = 'deleted' | 'year_deleted' | 'pending_settled';

export interface TrashRecordItem {
  id: string;
  year: string;
  deletedAt: number;
  expiresAt: number;
  reason?: TrashReason;
  deletedCategory?: RecordType | 'all';
  record: ClientRecord;
}

export interface YearData {
  year: string;
  records: ClientRecord[];
}

export interface MessageTemplate {
  insurance: string;
  puc: string;
  fitness: string;
  registration: string;
  pending: string;
  signature: string;
}

export type StartupPage = 'dashboard' | 'record' | 'instant' | 'pending' | 'notifications' | 'ledger';
export type TextScaleMode = 'default' | 'large';
export type SidebarDefaultMode = 'expanded' | 'compact';

export interface AutoBackupConfig {
  folderPath?: string;
  hour?: number;
  minute?: number;
  retentionDays?: number;
}

export type BranchSignatureMap = { [key in BranchId]?: string };

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  showTutorial: boolean;
  language: 'gu';
  messageTemplates: MessageTemplate;
  branchSignatures?: BranchSignatureMap;
  notificationLeadDays?: number;
  startupPage?: StartupPage;
  defaultCategory?: RecordType;
  desktopSidebarDefault?: SidebarDefaultMode;
  textScale?: TextScaleMode;
  autoBackup?: AutoBackupConfig;
  activeYear?: string;
  insuranceCompanies: string[];
  autoReminderEnabled?: boolean;
  autoApproveRenewals?: boolean;
  openwaSafeDelay?: boolean;
  whatsappAutomateUrl?: string;
  whatsappAutomateApiKey?: string;
  whatsappAutomateSessionId?: string;
  mockWhatsAppAutomate?: boolean;
}

export const DEFAULT_TEMPLATES: MessageTemplate = {
  insurance: `પ્રતિ શ્રી [Client Name],\n        આપના વાહન નંબર *[Vehicle Number]* નો વીમો તારીખ - *[Expiry Date]* ના રોજ પૂરો થાય છે તો રીન્યુ કરવા આજે જ સંપર્ક કરો.\n\n[Company Signature]`,
  puc: `પ્રતિ શ્રી [Client Name],\n        આપના વાહન નંબર *[Vehicle Number]* નું PUC પ્રમાણપત્ર તારીખ - *[Expiry Date]* ના રોજ સમાપ્ત થાય છે તો તેનું નવિનીકરણ કરવા આજે જ સંપર્ક કરો.\n\n[Company Signature]`,
  fitness: `પ્રતિ શ્રી [Client Name],\n        આપના વાહન નંબર *[Vehicle Number]* નું ફિટનેસ પ્રમાણપત્ર તારીખ - *[Expiry Date]* ના રોજ પૂર્ણ થાય છે તો તેને નવિનીકરણ કરવા માટે આજે જ સંપર્ક કરો.\n\n[Company Signature]`,
  registration: `પ્રતિ શ્રી [Client Name],\n        આપના વાહન નંબર *[Vehicle Number]* નું રજીસ્ટ્રેશન તારીખ - *[Expiry Date]* ના રોજ પૂર્ણ થાય છે તો તેને સમયસર નવિનીકરણ કરવા માટે આજે જ સંપર્ક કરો.\n\n[Company Signature]`,
  pending: `પ્રતિ શ્રી [Client Name],\n        આપના વાહન નંબર *[Vehicle Number]* ની બાકી રકમ *[Amount]* ચુકવવાની બાકી છે. કૃપા કરીને તારીખ - *[Expiry Date]* પહેલા ચુકવણી માટે આજે જ સંપર્ક કરો.\n\n[Company Signature]`,
  signature: `શ્રીનાથ ઑટો એડવાઇઝર\nMo. 9825866262\nMo. 9925466261`,
};

export type DesktopView = 'record' | 'instant' | 'dashboard' | 'openwa' | 'pending' | 'ledger';

export type BranchLedgerDirection = 'jamkandorna_receives' | 'dhoraji_receives';

export interface BranchLedgerEntry {
  id: string;
  /** Original work / entry date (YYYY-MM-DD), defaults to Today */
  date: string;
  direction: BranchLedgerDirection;
  amount: number; // Positive INR amount
  note: string;
  loggedByBranch: BranchId;
  /** Date on which this entry was cleared/settled (YYYY-MM-DD); omitted while Open */
  settledDate?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PendingInsuranceRecord {
  id: string;
  branchId: BranchId;
  year: string;
  vehicleNumber: string;
  clientName: string;
  phoneNumber: string;
  expiryDate: string; // YYYY-MM-DD
  insuranceCompany: string;
  policyNumber?: string;
  vehicleDetails?: string;
  notes?: string;
  scannedAt: number;
  sourceFileName?: string;
  autoMatchedFromYear?: string;
  previousOwnerWarning?: string;
}

export type BranchId = 'jamkandorna' | 'dhoraji';

export interface BranchInfo {
  id: BranchId;
  name: string;
  gujName: string;
}

export const BRANCHES: BranchInfo[] = [
  { id: 'jamkandorna', name: 'Jamkandorna', gujName: 'જામકંડોરણા' },
  { id: 'dhoraji', name: 'Dhoraji', gujName: 'ધોરાજી' },
];

export const DEFAULT_BRANCH_ID: BranchId = 'jamkandorna';

export const BRANCH_SIGNATURES: { [key in BranchId]: string } = {
  jamkandorna: `શ્રીનાથ ઑટો એડવાઇઝર\nMo. 9825866262\nMo. 9925466261`,
  dhoraji: `શ્રીનાથ ઑટો એડવાઇઝર\nMo. 9099561439`,
};

export const getBranchSignature = (
  branchId?: BranchId | null,
  customSignatures?: BranchSignatureMap | null,
): string => {
  const resolved: BranchId = branchId === 'dhoraji' ? 'dhoraji' : 'jamkandorna';
  const custom = customSignatures?.[resolved]?.trim();
  if (custom) {
    return custom;
  }
  return BRANCH_SIGNATURES[resolved];
};

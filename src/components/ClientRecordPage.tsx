import MobileRecordsView from './mobile/MobileRecordsView';
import RecordsView from './desktop/RecordsView';
import DesktopPdfPreviewModal from './desktop/DesktopPdfPreviewModal';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import { forwardRef, memo, useImperativeHandle, useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import {
  RecordType,
  YearData,
  MessageTemplate,
  ClientRecord,
  SentReminderEntry,
  TrashRecordItem,
  type BranchId,
  DEFAULT_BRANCH_ID,
} from '../types';
import type { Settings as SettingsType } from '../types';
import type { YearAndTrashState } from '../hooks/useYearDataSync';
import { sendDesktopWhatsApp } from '../services/desktopWhatsApp';
import { showNotification } from '../utils/notifications';
import {
  applyPartialPayment,
  buildPaymentReceiptWhatsAppMessage,
  formatPendingAmountValue,
  formatRupeeDisplay,
  getPendingPaymentSummary,
  parsePendingAmount,
  undoPendingPaymentEntry,
} from '../utils/pendingPayments';
import { createTrashItemFromSection, restoreTrashItemIntoYearData } from '../utils/trash';
import {
  getIntakeFolderPath,
  INTAKE_FOLDER_CHANGED_EVENT,
  promptIntakeFolder,
  setIntakeFolderPath,
} from '../services/pdfFolderWatcher';
import {
  getLocalPdfLink,
  isLocalPdfFeatureAvailable,
  linkLocalPdfToRecord,
  LOCAL_PDF_LINKS_CHANGED_EVENT,
  matchFolderPdfsToRecords,
  pickLocalPdfViaElectron,
  resolveExistingLocalPdfPath,
  syncFolderFilenamesToIndex,
  unlinkLocalPdfFromRecord,
  type LocalPdfLink,
} from '../services/localPdfLinks';
import IosDialog from './IosDialog';
import RecordFormModal, { RecordFormData } from './RecordFormModal';
import PendingPaymentModal, { type PendingPaymentTarget } from './PendingPaymentModal';


export interface ClientRecordPageHandle {
  handleBackPress: () => boolean;
  openNewRecord: () => void;
  focusSearch: () => boolean;
  cycleTab: (direction: 1 | -1) => void;
}

interface ClientRecordPageProps {
  activeBranch?: BranchId;
  initialTab: RecordType;
  yearDataList: YearData[];
  onYearDataChange: (data: YearData[]) => void;
  trashItems?: TrashRecordItem[];
  onCommitYearAndTrash?: (updater: (prev: YearAndTrashState) => YearAndTrashState) => void;
  onOpenTrash?: () => void;
  selectedYear: string;
  templates: MessageTemplate;
  signature: string;
  insuranceCompanies: string[];
  isKeyboardVisible: boolean;
  keyboardHeight: number;
  onTextInputFocusChange?: (isFocused: boolean) => void;
  onActiveTabChange?: (tab: RecordType) => void;
  openNewRecordTrigger?: number;
  onConsumeNewRecordTrigger?: () => void;
  settings?: SettingsType;
  onSetSentReminders?: (value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[])) => void;
}

interface RecordView {
  id: string;
  vehicleNumber: string;
  clientName: string;
  phoneNumber: string;
  expiryDate: string;
  amount?: string;
  pendingSection?: ClientRecord['pending'];
  insuranceCompany?: string;
  policyNumber?: string;
  vehicleDetails?: string;
  notes?: string;
  type: RecordType;
}


const TAB_ORDER: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];
const TAB_LABELS: Record<RecordType, string> = {
  insurance: 'Insurance policy',
  puc: 'PUC',
  fitness: 'Fitness certificate',
  registration: 'Registration',
  pending: 'Pending payment',
};

const IOS_FONT_STACK = "'SF Pro Display', 'SF Pro Text', -apple-system, 'Helvetica Neue', 'Segoe UI', sans-serif";

const buildReminderMessage = (record: RecordView, tab: RecordType) => {
  const label = TAB_LABELS[tab] ?? 'record';
  const clientName = record.clientName || 'there';
  const expiryPart = record.expiryDate ? ` expiring on ${record.expiryDate}` : '';
  return `Hi ${clientName}, your ${label}${expiryPart}. Please let me know once it is updated.`;
};

const hasSections = (record: ClientRecord) =>
  Boolean(record.insurance || record.puc || record.fitness || record.registration || record.pending);

const generateRecordId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `rec_${Date.now()}_${Math.random().toString(36).slice(2)}`;

const normalizeUpper = (value: string) => value.trim().toUpperCase();
const normalizeText = (value: string) => value.trim();
const normalizeOptional = (value: string) => {
  const trimmed = normalizeText(value);
  return trimmed ? trimmed : undefined;
};

const buildInsuranceSection = (formData: RecordFormData, existing?: ClientRecord): ClientRecord['insurance'] => ({
  expiryDate: formData.expiryDate,
  insuranceCompany: normalizeOptional(formData.insuranceCompany),
  vehicleDetails: normalizeOptional(formData.vehicleDetails),
  notes: normalizeOptional(formData.notes),
  policyNumber: existing?.insurance?.policyNumber,
});

const buildStandardSection = (formData: RecordFormData) => ({
  expiryDate: formData.expiryDate,
  vehicleDetails: normalizeOptional(formData.vehicleDetails),
  notes: normalizeOptional(formData.notes),
});

const buildPendingSection = (formData: RecordFormData, existing?: ClientRecord): ClientRecord['pending'] => {
  const nextAmountStr = normalizeText(formData.amount);
  const existingPending = existing?.pending;
  if (!existingPending?.payments?.length) {
    return {
      expiryDate: formData.expiryDate,
      amount: nextAmountStr,
    };
  }
  const summary = getPendingPaymentSummary(existingPending);
  const nextNumeric = parsePendingAmount(nextAmountStr);
  const adjustedOriginal =
    nextNumeric > 0 && summary.paidTotal > 0
      ? formatPendingAmountValue(nextNumeric + summary.paidTotal)
      : existingPending.originalAmount;
  return {
    expiryDate: formData.expiryDate,
    amount: nextAmountStr,
    ...(adjustedOriginal ? { originalAmount: adjustedOriginal } : {}),
    payments: existingPending.payments,
  };
};

const createOrUpdateRecord = (formData: RecordFormData, type: RecordType, existing?: ClientRecord): ClientRecord => {
  const timestamp = Date.now();
  const base: ClientRecord = existing
    ? { ...existing }
    : ({
        id: generateRecordId(),
        vehicleNumber: normalizeUpper(formData.vehicleNumber),
        clientName: normalizeText(formData.clientName),
        phoneNumber: normalizeText(formData.phoneNumber),
        createdAt: timestamp,
        updatedAt: timestamp,
      } as ClientRecord);

  base.vehicleNumber = normalizeUpper(formData.vehicleNumber);
  base.clientName = normalizeText(formData.clientName);
  base.phoneNumber = normalizeText(formData.phoneNumber);
  base.updatedAt = timestamp;

  switch (type) {
    case 'insurance':
      base.insurance = buildInsuranceSection(formData, existing);
      break;
    case 'puc':
      base.puc = buildStandardSection(formData);
      break;
    case 'fitness':
      base.fitness = buildStandardSection(formData);
      break;
    case 'registration':
      base.registration = buildStandardSection(formData);
      break;
    case 'pending':
      base.pending = buildPendingSection(formData, existing);
      break;
    default:
      break;
  }

  const previousSection = existing?.[type];
  const nextSection = base[type];
  if (nextSection && previousSection?.expiryDate === nextSection.expiryDate) {
    nextSection.notified = previousSection.notified;
  }
  return base;
};

const ClientRecordPage = forwardRef<ClientRecordPageHandle, ClientRecordPageProps>((props, ref) => {
  const {
    activeBranch = DEFAULT_BRANCH_ID,
    initialTab,
    yearDataList,
    onYearDataChange,
    trashItems = [],
    onCommitYearAndTrash,
    onOpenTrash,
    selectedYear,
    insuranceCompanies,
    openNewRecordTrigger,
    onConsumeNewRecordTrigger,
    onActiveTabChange,
    settings,
    onSetSentReminders,
    templates,
    signature,
  } = props;
  const isDesktop = useDesktopLayout();
  const hasElectronPdf = isDesktop && isLocalPdfFeatureAvailable();
  const [activeTab, setActiveTab] = useState<RecordType>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewRecordDialog, setShowNewRecordDialog] = useState(false);
  const [editingRecord, setEditingRecord] = useState<RecordView | null>(null);
  const [showMissingInfoDialog, setShowMissingInfoDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [recordToDelete, setRecordToDelete] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<PendingPaymentTarget | null>(null);
  const [undoBanner, setUndoBanner] = useState<{ label: string; trashItem: TrashRecordItem } | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [pdfLinksRevision, setPdfLinksRevision] = useState(0);
  const [draftLocalPdf, setDraftLocalPdf] = useState<LocalPdfLink | null>(null);
  const [matchingFolderPdfs, setMatchingFolderPdfs] = useState(false);
  const [pdfAlertDialog, setPdfAlertDialog] = useState<{ title: string; message: string } | null>(null);
  const [missingPdfDialog, setMissingPdfDialog] = useState<{
    record: RecordView;
    fileName: string;
    filePath: string;
  } | null>(null);
  const [pdfPreviewState, setPdfPreviewState] = useState<{
    isOpen: boolean;
    record: RecordView | null;
    fileName: string;
    filePath: string;
    pdfBuffer: ArrayBuffer | null;
    loading: boolean;
    error: string | null;
  }>({
    isOpen: false,
    record: null,
    fileName: '',
    filePath: '',
    pdfBuffer: null,
    loading: false,
    error: null,
  });

  useEffect(() => {
    if (!hasElectronPdf) return;
    const onLinksChanged = () => setPdfLinksRevision((prev) => prev + 1);
    window.addEventListener(LOCAL_PDF_LINKS_CHANGED_EVENT, onLinksChanged);
    return () => window.removeEventListener(LOCAL_PDF_LINKS_CHANGED_EVENT, onLinksChanged);
  }, [hasElectronPdf]);

  // Lightweight filename index sync when viewing Insurance on Desktop so vehicle-named PDFs appear immediately
  useEffect(() => {
    if (!hasElectronPdf || activeTab !== 'insurance' || !selectedYear) return;
    void syncFolderFilenamesToIndex(activeBranch, selectedYear);
    const onFolderChange = () => {
      void syncFolderFilenamesToIndex(activeBranch, selectedYear);
    };
    window.addEventListener(INTAKE_FOLDER_CHANGED_EVENT, onFolderChange);
    return () => window.removeEventListener(INTAKE_FOLDER_CHANGED_EVENT, onFolderChange);
  }, [hasElectronPdf, activeTab, activeBranch, selectedYear]);

  // Form state
  const [formData, setFormData] = useState<RecordFormData>({
    vehicleNumber: '',
    clientName: '',
    phoneNumber: '',
    expiryDate: '',
    amount: '',
    insuranceCompany: '',
    vehicleDetails: '',
    notes: '',
  });

  const prevInitialTabRef = useRef<RecordType>(initialTab);
  const effectiveTabRef = useRef<RecordType>(initialTab);
  effectiveTabRef.current = prevInitialTabRef.current !== initialTab ? initialTab : activeTab;
  const lastOpenRecordTriggerRef = useRef<number>(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sendingWhatsAppIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (prevInitialTabRef.current === initialTab) {
      return;
    }
    setActiveTab(initialTab);
    prevInitialTabRef.current = initialTab;
  }, [initialTab]);

  const handleQuickMessage = useCallback(
    async (record: RecordView, channel: 'whatsapp' | 'sms') => {
      const digits = (record.phoneNumber ?? '').replace(/\D/g, '');
      if (!digits) {
        return;
      }

      let message = '';
      if (templates && templates[activeTab]) {
        const vehicleNumberText = record.vehicleNumber || '';
        const formattedDate = record.expiryDate || '';
        message = templates[activeTab]
          .replace('[Client Name]', record.clientName)
          .replace('[Vehicle Number]', vehicleNumberText)
          .replace('[Expiry Date]', formattedDate)
          .replace('[Due Date]', formattedDate);
        if (activeTab === 'pending' && record.amount) {
          message = message.replace('[Amount]', `₹${record.amount}`);
        }
        message = message.replace(/\[(?:Company )?Signature\]/g, signature);
      } else {
        message = buildReminderMessage(record, activeTab);
      }

      if (typeof window === 'undefined') {
        return;
      }

      const phoneWithCode = digits.length === 10 ? `91${digits}` : digits;

      if (channel === 'whatsapp') {
        if (sendingWhatsAppIdsRef.current.has(record.id)) {
          return;
        }
        sendingWhatsAppIdsRef.current.add(record.id);
        try {
          const outcome = await sendDesktopWhatsApp({
            phoneWithCode,
            message,
            settings,
            immediate: true,
          });

          if (outcome.transport === 'openwa') {
            if (outcome.deliveryStatus === 'success') {
              showNotification('Message sent', `${record.clientName} (${record.vehicleNumber})`);
            } else {
              showNotification('Reminder status', outcome.deliveryError || 'Send failed.');
            }
          }

          if (onSetSentReminders) {
            const timestamp = Date.now();
            const reminderEntry: SentReminderEntry = {
              id: `manual-${record.id}-${activeTab}-${timestamp}`,
              vehicleNumber: record.vehicleNumber,
              clientName: record.clientName,
              documentType: TAB_LABELS[activeTab] || 'Document',
              recordType: activeTab,
              status: 'inweek',
              sentAt: timestamp,
              channel: 'whatsapp',
              expiryDateISO: record.expiryDate,
              amount: record.amount,
              notes: record.notes,
              phoneNumber: record.phoneNumber,
              deliveryStatus: outcome.deliveryStatus,
              deliveryError: outcome.deliveryError,
              deliveryUncertain: outcome.deliveryUncertain,
            };
            onSetSentReminders((prev) => [reminderEntry, ...prev]);
          }
        } finally {
          sendingWhatsAppIdsRef.current.delete(record.id);
        }
      } else {
        const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
        const separator = isAndroid ? '?' : '&';
        const smsUrl = `sms:${digits}${separator}body=${encodeURIComponent(message)}`;
        window.location.href = smsUrl;

        if (onSetSentReminders) {
          const timestamp = Date.now();
          const reminderEntry: SentReminderEntry = {
            id: `manual-${record.id}-${activeTab}-${timestamp}`,
            vehicleNumber: record.vehicleNumber,
            clientName: record.clientName,
            documentType: TAB_LABELS[activeTab] || 'Document',
            recordType: activeTab,
            status: 'inweek',
            sentAt: timestamp,
            channel: 'sms',
            expiryDateISO: record.expiryDate,
            amount: record.amount,
            notes: record.notes,
            phoneNumber: record.phoneNumber,
            deliveryStatus: 'opened',
          };
          onSetSentReminders((prev) => [reminderEntry, ...prev]);
        }
      }
    },
    [activeTab, settings, templates, signature, onSetSentReminders],
  );

  const resetForm = useCallback(() => {
    setFormData({
      vehicleNumber: '',
      clientName: '',
      phoneNumber: '',
      expiryDate: '',
      amount: '',
      insuranceCompany: '',
      vehicleDetails: '',
      notes: '',
    });
  }, []);

  const handleTabChange = useCallback(
    (newTab: RecordType) => {
      setActiveTab(newTab);
      onActiveTabChange?.(newTab);
    },
    [onActiveTabChange],
  );

  const handleAddNewRecord = useCallback(() => {
    resetForm();
    setEditingRecord(null);
    setDraftLocalPdf(null);

    const isKeyboardUp = !isDesktop && typeof document !== 'undefined' && (
      document.body.hasAttribute('data-keyboard') ||
      document.body.classList.contains('search-focused') ||
      (document.activeElement instanceof HTMLElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'))
    );

    if (isKeyboardUp) {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      window.dispatchEvent(new CustomEvent('mobile-keyboard-dismiss'));
      document.body.removeAttribute('data-keyboard');
      document.body.classList.remove('search-focused');
      document.documentElement.style.setProperty('--m-kb-height', '0px');
      window.setTimeout(() => {
        setShowNewRecordDialog(true);
      }, 180);
    } else {
      setShowNewRecordDialog(true);
    }
  }, [resetForm, isDesktop]);

  const cycleTab = useCallback(
    (direction: 1 | -1) => {
      const currentTab = effectiveTabRef.current;
      const currentIndex = TAB_ORDER.indexOf(currentTab);
      if (currentIndex === -1) {
        return;
      }
      const nextIndex = (currentIndex + direction + TAB_ORDER.length) % TAB_ORDER.length;
      effectiveTabRef.current = TAB_ORDER[nextIndex];
      handleTabChange(TAB_ORDER[nextIndex]);
    },
    [handleTabChange],
  );

  const focusSearchInput = useCallback(() => {
    if (!searchInputRef.current) {
      return false;
    }
    searchInputRef.current.focus();
    searchInputRef.current.select();
    return true;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      handleBackPress: () => {
        if (showNewRecordDialog || editingRecord) {
          setShowNewRecordDialog(false);
          setEditingRecord(null);
          resetForm();
          return true;
        }
        return false;
      },
      openNewRecord: () => {
        handleAddNewRecord();
      },
      focusSearch: () => focusSearchInput(),
      cycleTab,
    }),
    [cycleTab, focusSearchInput, handleAddNewRecord, resetForm, showNewRecordDialog, editingRecord],
  );

  useEffect(() => {
    if (!openNewRecordTrigger || openNewRecordTrigger <= 0) {
      lastOpenRecordTriggerRef.current = 0;
      return;
    }

    if (openNewRecordTrigger !== lastOpenRecordTriggerRef.current) {
      lastOpenRecordTriggerRef.current = openNewRecordTrigger;
      handleAddNewRecord();
      window.setTimeout(() => {
        onConsumeNewRecordTrigger?.();
      }, 0);
    }
  }, [openNewRecordTrigger, handleAddNewRecord, onConsumeNewRecordTrigger]);

  const handleEditRecord = (record: RecordView) => {
    setFormData({
      vehicleNumber: record.vehicleNumber,
      clientName: record.clientName,
      phoneNumber: record.phoneNumber,
      expiryDate: record.expiryDate,
      amount: record.amount || '',
      insuranceCompany: record.insuranceCompany || '',
      vehicleDetails: record.vehicleDetails || '',
      notes: record.notes || '',
    });

    const isKeyboardUp = !isDesktop && typeof document !== 'undefined' && (
      document.body.hasAttribute('data-keyboard') ||
      document.body.classList.contains('search-focused') ||
      (document.activeElement instanceof HTMLElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'))
    );

    if (isKeyboardUp) {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      window.dispatchEvent(new CustomEvent('mobile-keyboard-dismiss'));
      document.body.removeAttribute('data-keyboard');
      document.body.classList.remove('search-focused');
      document.documentElement.style.setProperty('--m-kb-height', '0px');
      window.setTimeout(() => {
        setEditingRecord(record);
        setShowNewRecordDialog(true);
      }, 180);
    } else {
      setEditingRecord(record);
      setShowNewRecordDialog(true);
    }
  };

  const handleSaveRecord = (savedFormData: RecordFormData) => {
    if (!savedFormData.vehicleNumber || !savedFormData.clientName || !savedFormData.phoneNumber) {
      setShowMissingInfoDialog(true);
      return;
    }

    if (!selectedYear) {
      window.alert('Please select a year before adding records.');
      return;
    }

    const ensureYearList = yearDataList.some((yd) => yd.year === selectedYear)
      ? yearDataList
      : [...yearDataList, { year: selectedYear, records: [] }];

    const nextYearData = ensureYearList.map((yd) => {
      if (yd.year !== selectedYear) {
        return yd;
      }

      const updatedRecords = (() => {
        if (editingRecord) {
          return yd.records.map((record) =>
            record.id === editingRecord.id ? createOrUpdateRecord(savedFormData, activeTab, record) : record,
          );
        }
        const newRecord = createOrUpdateRecord(savedFormData, activeTab);
        if (hasElectronPdf && activeTab !== 'pending' && draftLocalPdf) {
          linkLocalPdfToRecord({
            branchId: activeBranch,
            year: selectedYear,
            recordId: newRecord.id,
            recordType: activeTab,
            vehicleNumber: newRecord.vehicleNumber,
            policyNumber: newRecord.insurance?.policyNumber,
            filePath: draftLocalPdf.filePath,
            fileName: draftLocalPdf.fileName,
          });
        }
        return [...yd.records, newRecord];
      })();

      updatedRecords.sort((a, b) => a.vehicleNumber.localeCompare(b.vehicleNumber));
      return { ...yd, records: updatedRecords };
    });

    onYearDataChange(nextYearData);
    setShowNewRecordDialog(false);
    setEditingRecord(null);
    setDraftLocalPdf(null);
    resetForm();
  };

  const handleDeleteRecord = (recordId: string) => {
    setRecordToDelete(recordId);
    setShowDeleteDialog(true);
  };

  const handleDeleteFromModal = () => {
    if (!editingRecord) {
      return;
    }
    handleDeleteRecord(editingRecord.id);
  };

  const confirmDeleteRecord = () => {
    if (!recordToDelete || !selectedYear) return;
    const deletingCurrentRecord = editingRecord?.id === recordToDelete;
    const removedRecord = currentYearData?.records.find((r) => r.id === recordToDelete);
    if (hasElectronPdf) {
      unlinkLocalPdfFromRecord({
        branchId: activeBranch,
        year: selectedYear,
        recordId: recordToDelete,
        vehicleNumber: removedRecord?.vehicleNumber,
        recordType: activeTab,
        recordOnly: true,
      });
    }

    const trashSnapshot = removedRecord
      ? createTrashItemFromSection({
          record: removedRecord,
          year: selectedYear,
          section: activeTab,
          reason: 'deleted',
        })
      : null;

    const applyRecordDeletion = (years: YearData[]): YearData[] =>
      years.map((yd) => {
        if (yd.year !== selectedYear) {
          return yd;
        }
        const nextRecords = yd.records
          .map((record) => {
            if (record.id !== recordToDelete) {
              return record;
            }
            const updatedRecord: ClientRecord = { ...record, updatedAt: Date.now() };
            updatedRecord[activeTab] = undefined;
            return hasSections(updatedRecord) ? updatedRecord : null;
          })
          .filter((record): record is ClientRecord => Boolean(record));
        return { ...yd, records: nextRecords };
      });

    if (onCommitYearAndTrash) {
      onCommitYearAndTrash((prev) => ({
        years: applyRecordDeletion(prev.years),
        trash: trashSnapshot ? [trashSnapshot, ...prev.trash.filter((t) => t.id !== trashSnapshot.id)] : prev.trash,
      }));
    } else {
      onYearDataChange(applyRecordDeletion(yearDataList));
    }

    if (trashSnapshot) {
      showUndoToast(
        `${removedRecord?.vehicleNumber || 'Record'} moved to Recently Deleted`,
        trashSnapshot,
      );
    }

    setShowDeleteDialog(false);
    setRecordToDelete(null);

    if (deletingCurrentRecord) {
      setShowNewRecordDialog(false);
      setEditingRecord(null);
      resetForm();
    }
  };

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const showUndoToast = useCallback((label: string, trashItem: TrashRecordItem) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoBanner({ label, trashItem });
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null;
      setUndoBanner(null);
    }, 6500);
  }, []);

  const handleQuickUndoTrash = useCallback(() => {
    if (!undoBanner) return;
    const item = undoBanner.trashItem;
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoBanner(null);
    if (onCommitYearAndTrash) {
      onCommitYearAndTrash((prev) => ({
        years: restoreTrashItemIntoYearData(prev.years, item),
        trash: prev.trash.filter((t) => t.id !== item.id),
      }));
    } else {
      onYearDataChange(restoreTrashItemIntoYearData(yearDataList, item));
    }
  }, [undoBanner, onCommitYearAndTrash, onYearDataChange, yearDataList]);

  // Get current year's records
  const currentYearData = useMemo(() => {
    return yearDataList.find((yd) => yd.year === selectedYear) ?? null;
  }, [yearDataList, selectedYear]);

  const activeRecords = useMemo(() => {
    if (!currentYearData) {
      return [];
    }

    return currentYearData.records
      .map((record): RecordView | null => {
        const section = record[activeTab];
        if (!section || !('expiryDate' in section) || !section.expiryDate) {
          return null;
        }

        if (activeTab === 'pending') {
          const pending = section as NonNullable<ClientRecord['pending']>;
          return {
            id: record.id,
            vehicleNumber: record.vehicleNumber,
            clientName: record.clientName,
            phoneNumber: record.phoneNumber,
            expiryDate: pending.expiryDate,
            amount: pending.amount,
            pendingSection: pending,
            type: activeTab,
          };
        }

        if (activeTab === 'insurance') {
          const insurance = section as NonNullable<ClientRecord['insurance']>;
          return {
            id: record.id,
            vehicleNumber: record.vehicleNumber,
            clientName: record.clientName,
            phoneNumber: record.phoneNumber,
            expiryDate: insurance.expiryDate,
            policyNumber: insurance.policyNumber,
            insuranceCompany: insurance.insuranceCompany,
            vehicleDetails: insurance.vehicleDetails,
            notes: insurance.notes,
            type: activeTab,
          };
        }

        return {
          id: record.id,
          vehicleNumber: record.vehicleNumber,
          clientName: record.clientName,
          phoneNumber: record.phoneNumber,
          expiryDate: section.expiryDate,
          vehicleDetails: (section as ClientRecord['puc'])?.vehicleDetails,
          notes: (section as ClientRecord['puc'])?.notes,
          type: activeTab,
        };
      })
      .filter((record): record is RecordView => Boolean(record));
  }, [currentYearData, activeTab]);

  const linkedPdfMap = useMemo<Record<string, LocalPdfLink>>(() => {
    void pdfLinksRevision;
    if (!hasElectronPdf || !selectedYear || activeTab === 'pending') {
      return {};
    }
    const next: Record<string, LocalPdfLink> = {};
    for (const rec of activeRecords) {
      const link = getLocalPdfLink({
        branchId: activeBranch,
        year: selectedYear,
        recordId: rec.id,
        vehicleNumber: rec.vehicleNumber,
        policyNumber: rec.policyNumber,
        notes: rec.notes,
        recordType: activeTab,
      });
      if (link) {
        next[rec.id] = link;
      }
    }
    return next;
  }, [hasElectronPdf, selectedYear, activeTab, activeBranch, activeRecords, pdfLinksRevision]);

  const handleLinkRecordPdf = useCallback(
    async (record: RecordView) => {
      if (!hasElectronPdf || !selectedYear || activeTab === 'pending') return;
      const defaultFolder = getIntakeFolderPath(activeBranch, selectedYear) || undefined;
      const picked = await pickLocalPdfViaElectron(defaultFolder);
      if (!picked) return;
      linkLocalPdfToRecord({
        branchId: activeBranch,
        year: selectedYear,
        recordId: record.id,
        recordType: activeTab,
        vehicleNumber: record.vehicleNumber,
        policyNumber: record.policyNumber,
        filePath: picked.fullPath,
        fileName: picked.name,
      });
    },
    [hasElectronPdf, selectedYear, activeTab, activeBranch],
  );

  const handleOpenRecordPdf = useCallback(
    async (record: RecordView) => {
      if (!hasElectronPdf || !selectedYear || activeTab === 'pending') return;
      const link =
        linkedPdfMap[record.id] ||
        getLocalPdfLink({
          branchId: activeBranch,
          year: selectedYear,
          recordId: record.id,
          vehicleNumber: record.vehicleNumber,
          policyNumber: record.policyNumber,
          notes: record.notes,
          recordType: activeTab,
        });

      if (!link) {
        await handleLinkRecordPdf(record);
        return;
      }

      const resolved = await resolveExistingLocalPdfPath({
        branchId: activeBranch,
        year: selectedYear,
        recordId: record.id,
        recordType: activeTab,
        vehicleNumber: record.vehicleNumber,
        policyNumber: record.policyNumber,
        notes: record.notes,
        link,
      });

      if (!resolved.exists) {
        setMissingPdfDialog({
          record,
          fileName: resolved.fileName || link.fileName,
          filePath: resolved.resolvedPath || link.filePath,
        });
        return;
      }

      setPdfPreviewState({
        isOpen: true,
        record,
        fileName: resolved.fileName,
        filePath: resolved.resolvedPath,
        pdfBuffer: null,
        loading: true,
        error: null,
      });

      try {
        const fileData = await window.electronAPI?.pdfIntake?.readFile?.(resolved.resolvedPath);
        if (!fileData?.buffer) {
          setPdfPreviewState((prev) => ({
            ...prev,
            loading: false,
            error: 'Could not read the PDF bytes in preview. Use "Open with Windows Viewer" below.',
          }));
          return;
        }
        setPdfPreviewState((prev) => ({
          ...prev,
          loading: false,
          pdfBuffer: fileData.buffer,
        }));
      } catch (err: any) {
        setPdfPreviewState((prev) => ({
          ...prev,
          loading: false,
          error: err?.message || 'Unable to load policy PDF.',
        }));
      }
    },
    [hasElectronPdf, selectedYear, activeTab, activeBranch, linkedPdfMap, handleLinkRecordPdf],
  );

  const handlePickForModal = useCallback(async () => {
    if (!hasElectronPdf) return;
    const defaultFolder = (selectedYear ? getIntakeFolderPath(activeBranch, selectedYear) : '') || undefined;
    const picked = await pickLocalPdfViaElectron(defaultFolder);
    if (!picked) return;

    if (editingRecord && selectedYear) {
      linkLocalPdfToRecord({
        branchId: activeBranch,
        year: selectedYear,
        recordId: editingRecord.id,
        recordType: activeTab,
        vehicleNumber: editingRecord.vehicleNumber,
        policyNumber: editingRecord.policyNumber,
        filePath: picked.fullPath,
        fileName: picked.name,
      });
    } else {
      setDraftLocalPdf({
        filePath: picked.fullPath,
        fileName: picked.name,
        linkedAt: Date.now(),
        vehicleNumber: formData.vehicleNumber,
      });
    }
  }, [hasElectronPdf, activeBranch, selectedYear, editingRecord, activeTab, formData.vehicleNumber]);

  const handleMatchFolderPdfs = useCallback(async () => {
    if (!hasElectronPdf) return;
    if (!selectedYear) {
      setPdfAlertDialog({
        title: 'Working Year Required',
        message: 'Please select a working year in Settings before matching policy PDFs.',
      });
      return;
    }

    let folder = getIntakeFolderPath(activeBranch, selectedYear);
    if (!folder) {
      const picked = await promptIntakeFolder(activeBranch, selectedYear, '');
      if (!picked) return;
      setIntakeFolderPath(activeBranch, selectedYear, picked, { skipInitialCatchup: true });
      folder = picked;
    }

    setMatchingFolderPdfs(true);
    try {
      const recordsInYear = currentYearData?.records ?? [];
      const res = await matchFolderPdfsToRecords({
        branchId: activeBranch,
        year: selectedYear,
        records: recordsInYear,
        userCompanies: insuranceCompanies,
      });

      if (res.totalFiles === 0) {
        setPdfAlertDialog({
          title: 'No PDFs Found',
          message: `No .pdf files were found in ${res.folderPath || folder}.`,
        });
      } else {
        setPdfAlertDialog({
          title: 'Local Policy PDFs Matched',
          message: `Checked ${res.totalFiles} PDF${res.totalFiles === 1 ? '' : 's'} in ${res.folderPath}: linked ${res.newlyMatched} new client record${res.newlyMatched === 1 ? '' : 's'} (${res.alreadyLinked} already linked).`,
        });
      }
    } finally {
      setMatchingFolderPdfs(false);
    }
  }, [hasElectronPdf, selectedYear, activeBranch, currentYearData, insuranceCompanies]);

  const handleOpenPayment = useCallback(
    (record: RecordView) => {
      if (!selectedYear || activeTab !== 'pending') return;
      const fullRecord = currentYearData?.records.find((r) => r.id === record.id);
      const pendingSec = fullRecord?.pending ?? record.pendingSection;
      if (!pendingSec) return;
      setPaymentTarget({
        recordId: record.id,
        year: selectedYear,
        vehicleNumber: record.vehicleNumber,
        clientName: record.clientName,
        phoneNumber: record.phoneNumber,
        pending: pendingSec,
      });
    },
    [selectedYear, activeTab, currentYearData],
  );

  const handleConfirmPayment = useCallback(
    async ({
      target,
      amount,
      date,
      note,
      sendWhatsAppReceipt,
    }: {
      target: PendingPaymentTarget;
      amount: string;
      date: string;
      note?: string;
      sendWhatsAppReceipt: boolean;
    }) => {
      const result = applyPartialPayment(target.pending, { amount, date, note });
      const targetYear = target.year;
      const existingYear = yearDataList.find((yd) => yd.year === targetYear);
      const existingFullRecord = existingYear?.records.find((r) => r.id === target.recordId);

      const settledTrash =
        result.settled && existingFullRecord
          ? createTrashItemFromSection({
              record: existingFullRecord,
              year: targetYear,
              section: 'pending',
              reason: 'pending_settled',
              overridePendingSection: result.settledSnapshot,
            })
          : null;

      const applyPaymentToYears = (years: YearData[]): YearData[] =>
        years.map((yd) => {
          if (yd.year !== targetYear) return yd;
          const nextRecords = yd.records
            .map((rec) => {
              if (rec.id !== target.recordId) return rec;
              const nextRec: ClientRecord = {
                ...rec,
                pending: result.settled ? undefined : result.nextPending,
                updatedAt: Date.now(),
              };
              return hasSections(nextRec) ? nextRec : null;
            })
            .filter((rec): rec is ClientRecord => Boolean(rec));
          return { ...yd, records: nextRecords };
        });

      if (onCommitYearAndTrash) {
        onCommitYearAndTrash((prev) => ({
          years: applyPaymentToYears(prev.years),
          trash: settledTrash ? [settledTrash, ...prev.trash.filter((t) => t.id !== settledTrash.id)] : prev.trash,
        }));
      } else {
        onYearDataChange(applyPaymentToYears(yearDataList));
      }

      setPaymentTarget(null);

      // Keep Edit modal in sync or close cleanly on settlement
      if (editingRecord?.id === target.recordId) {
        setShowNewRecordDialog(false);
        setEditingRecord(null);
        resetForm();
      }

      if (settledTrash) {
        showUndoToast(`${target.vehicleNumber} settled ₹0 (archived 30d)`, settledTrash);
      } else {
        showNotification(
          'Payment Recorded',
          `₹${formatRupeeDisplay(result.paidAmount)} received · Remaining ₹${formatRupeeDisplay(result.remainingAfter)}`,
        );
      }

      if (sendWhatsAppReceipt) {
        const digits = (target.phoneNumber || '').replace(/\D/g, '');
        if (digits.length >= 10) {
          const phoneWithCode = digits.length === 10 ? `91${digits}` : digits;
          const message = buildPaymentReceiptWhatsAppMessage({
            clientName: target.clientName,
            vehicleNumber: target.vehicleNumber,
            paidAmount: result.paidAmount,
            remainingAfter: result.remainingAfter,
            paymentDate: date,
            note,
            signature,
          });
          const outcome = await sendDesktopWhatsApp({
            phoneWithCode,
            message,
            settings,
            immediate: true,
          });
          if (outcome.transport === 'openwa') {
            showNotification(
              outcome.deliveryStatus === 'success' ? 'Receipt sent' : 'Receipt status',
              outcome.deliveryStatus === 'success'
                ? `${target.clientName} (${target.vehicleNumber})`
                : outcome.deliveryError || 'Send failed.',
            );
          }
          if (onSetSentReminders) {
            const timestamp = Date.now();
            onSetSentReminders((prev) => [
              {
                id: `payment-${target.recordId}-${timestamp}`,
                vehicleNumber: target.vehicleNumber,
                clientName: target.clientName,
                documentType: TAB_LABELS.pending,
                recordType: 'pending',
                status: 'today',
                sentAt: timestamp,
                channel: 'whatsapp',
                expiryDateISO: target.pending.expiryDate,
                amount: formatPendingAmountValue(result.remainingAfter),
                notes: note ? `Paid ₹${result.entry.amount} (${note})` : `Paid ₹${result.entry.amount}`,
                phoneNumber: target.phoneNumber,
                deliveryStatus: outcome.deliveryStatus,
                deliveryError: outcome.deliveryError,
                deliveryUncertain: outcome.deliveryUncertain,
              },
              ...prev,
            ]);
          }
        }
      }
    },
    [yearDataList, onCommitYearAndTrash, onYearDataChange, editingRecord, resetForm, showUndoToast, signature, settings, onSetSentReminders],
  );

  const handleUndoPendingPayment = useCallback(
    (paymentId: string) => {
      if (!editingRecord || !selectedYear || activeTab !== 'pending') return;
      const fullRecord = currentYearData?.records.find((r) => r.id === editingRecord.id);
      if (!fullRecord?.pending) return;

      const updatedPending = undoPendingPaymentEntry(fullRecord.pending, paymentId);
      const nextYears = yearDataList.map((yd) => {
        if (yd.year !== selectedYear) return yd;
        return {
          ...yd,
          records: yd.records.map((rec) =>
            rec.id === editingRecord.id
              ? { ...rec, pending: updatedPending, updatedAt: Date.now() }
              : rec,
          ),
        };
      });
      onYearDataChange(nextYears);
      setEditingRecord((prev) =>
        prev ? { ...prev, amount: updatedPending.amount, pendingSection: updatedPending } : prev,
      );
      setFormData((prev) => ({ ...prev, amount: updatedPending.amount }));
    },
    [editingRecord, selectedYear, activeTab, currentYearData, yearDataList, onYearDataChange],
  );

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredRecords = useMemo(() => {
    const trimmed = deferredSearchQuery.trim();
    if (!trimmed) {
      return activeRecords;
    }

    const query = trimmed.toLowerCase();
    return activeRecords.filter(
      (record) =>
        record.vehicleNumber?.toLowerCase().includes(query) ||
        record.clientName?.toLowerCase().includes(query) ||
        record.phoneNumber?.toLowerCase().includes(query) ||
        record.policyNumber?.toLowerCase().includes(query) ||
        (hasElectronPdf && linkedPdfMap[record.id]?.fileName?.toLowerCase().includes(query)),
    );
  }, [activeRecords, deferredSearchQuery, hasElectronPdf, linkedPdfMap]);

  const editingModalLocalPdf = editingRecord
    ? linkedPdfMap[editingRecord.id] ?? null
    : draftLocalPdf;
  const editingFullRecord = editingRecord
    ? currentYearData?.records.find((r) => r.id === editingRecord.id)
    : undefined;

  return (
    <div
      className="desktop-records flex h-full w-full flex-col overflow-hidden"
      style={{ fontFamily: IOS_FONT_STACK }}
      data-ignore-top-swipe="true"
    >
      {isDesktop ? <RecordsView
          type={activeTab}
          records={filteredRecords}
          search={searchQuery}
          onSearch={setSearchQuery}
          searchRef={searchInputRef}
          onAdd={handleAddNewRecord}
          onEdit={handleEditRecord}
          onDelete={handleDeleteRecord}
          onMessage={handleQuickMessage}
          hasElectronPdf={hasElectronPdf}
          linkedPdfMap={linkedPdfMap}
          onOpenRecordPdf={handleOpenRecordPdf}
          onLinkRecordPdf={handleLinkRecordPdf}
          onMatchFolderPdfs={handleMatchFolderPdfs}
          matchingFolderPdfs={matchingFolderPdfs}
          onReceivePayment={activeTab === 'pending' ? handleOpenPayment : undefined}
          trashCount={trashItems.length}
          onOpenTrash={onOpenTrash}
 /> : <MobileRecordsView
          type={activeTab}
          records={filteredRecords}
          search={searchQuery}
          onSearch={setSearchQuery}
          searchRef={searchInputRef}
          onAdd={handleAddNewRecord}
          onEdit={handleEditRecord}
          onDelete={handleDeleteRecord}
          onMessage={handleQuickMessage}
          onReceivePayment={activeTab === 'pending' ? handleOpenPayment : undefined}
 />}
      {/* New/Edit Record Dialog */}
      <RecordFormModal
        isOpen={showNewRecordDialog}
        onClose={() => {
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          setShowNewRecordDialog(false);
          setEditingRecord(null);
          setDraftLocalPdf(null);
          resetForm();
        }}
        onSave={handleSaveRecord}
        title={editingRecord ? 'Edit record' : 'New record'}
        activeTab={activeTab}
        insuranceCompanies={insuranceCompanies}
        initialData={showNewRecordDialog ? formData : undefined}
        isEditing={Boolean(editingRecord)}
        onQuickWhatsApp={editingRecord ? () => handleQuickMessage(editingRecord, 'whatsapp') : undefined}
        onQuickSms={editingRecord ? () => handleQuickMessage(editingRecord, 'sms') : undefined}
        onDeleteRequest={editingRecord ? handleDeleteFromModal : undefined}
        pendingSection={activeTab === 'pending' && editingRecord ? editingFullRecord?.pending ?? editingRecord.pendingSection : undefined}
        onReceivePayment={
          activeTab === 'pending' && editingRecord
            ? () => {
                const target = editingRecord;
                setShowNewRecordDialog(false);
                setEditingRecord(null);
                resetForm();
                handleOpenPayment(target);
              }
            : undefined
        }
        onUndoPendingPayment={activeTab === 'pending' && editingRecord ? handleUndoPendingPayment : undefined}
        localPdf={hasElectronPdf ? editingModalLocalPdf : undefined}
        onPickLocalPdf={hasElectronPdf ? () => void handlePickForModal() : undefined}
        onOpenLocalPdf={
          hasElectronPdf && editingRecord && editingModalLocalPdf
            ? () => void handleOpenRecordPdf(editingRecord)
            : hasElectronPdf && draftLocalPdf
              ? () => void window.electronAPI?.pdfIntake?.openFile?.(draftLocalPdf.filePath)
              : undefined
        }
        onShowLocalPdfInFolder={
          hasElectronPdf && editingModalLocalPdf
            ? () => void window.electronAPI?.pdfIntake?.showInFolder?.(editingModalLocalPdf.filePath)
            : undefined
        }
        onUnlinkLocalPdf={
          hasElectronPdf && editingModalLocalPdf
            ? () => {
                if (editingRecord && selectedYear) {
                  unlinkLocalPdfFromRecord({
                    branchId: activeBranch,
                    year: selectedYear,
                    recordId: editingRecord.id,
                    vehicleNumber: editingRecord.vehicleNumber,
                    recordType: activeTab,
                  });
                } else {
                  setDraftLocalPdf(null);
                }
              }
            : undefined
        }
      />

      {hasElectronPdf && (
        <DesktopPdfPreviewModal
          isOpen={pdfPreviewState.isOpen}
          fileName={pdfPreviewState.fileName}
          filePath={pdfPreviewState.filePath}
          clientName={pdfPreviewState.record?.clientName}
          vehicleNumber={pdfPreviewState.record?.vehicleNumber}
          pdfBuffer={pdfPreviewState.pdfBuffer}
          loading={pdfPreviewState.loading}
          error={pdfPreviewState.error}
          onClose={() =>
            setPdfPreviewState({
              isOpen: false,
              record: null,
              fileName: '',
              filePath: '',
              pdfBuffer: null,
              loading: false,
              error: null,
            })
          }
          onOpenExternal={() => {
            if (pdfPreviewState.filePath) {
              void window.electronAPI?.pdfIntake?.openFile?.(pdfPreviewState.filePath);
            }
          }}
          onShowInFolder={() => {
            if (pdfPreviewState.filePath) {
              void window.electronAPI?.pdfIntake?.showInFolder?.(pdfPreviewState.filePath);
            }
          }}
          onChangePdf={async () => {
            const target = pdfPreviewState.record;
            if (!target || !selectedYear) return;
            const defaultFolder = getIntakeFolderPath(activeBranch, selectedYear) || undefined;
            const picked = await pickLocalPdfViaElectron(defaultFolder);
            if (!picked) return;
            linkLocalPdfToRecord({
              branchId: activeBranch,
              year: selectedYear,
              recordId: target.id,
              recordType: activeTab,
              vehicleNumber: target.vehicleNumber,
              policyNumber: target.policyNumber,
              filePath: picked.fullPath,
              fileName: picked.name,
            });
            setPdfPreviewState((prev) => ({
              ...prev,
              fileName: picked.name,
              filePath: picked.fullPath,
              loading: true,
              error: null,
            }));
            const fileData = await window.electronAPI?.pdfIntake?.readFile?.(picked.fullPath);
            setPdfPreviewState((prev) => ({
              ...prev,
              loading: false,
              pdfBuffer: fileData?.buffer || null,
              error: fileData?.buffer ? null : 'Could not load selected PDF preview.',
            }));
          }}
          onUnlinkPdf={
            pdfPreviewState.record && selectedYear
              ? () => {
                  const target = pdfPreviewState.record!;
                  unlinkLocalPdfFromRecord({
                    branchId: activeBranch,
                    year: selectedYear,
                    recordId: target.id,
                    vehicleNumber: target.vehicleNumber,
                    recordType: activeTab,
                  });
                  setPdfPreviewState({
                    isOpen: false,
                    record: null,
                    fileName: '',
                    filePath: '',
                    pdfBuffer: null,
                    loading: false,
                    error: null,
                  });
                }
              : undefined
          }
        />
      )}

      {missingPdfDialog && (
        <IosDialog
          isOpen
          onClose={() => setMissingPdfDialog(null)}
          onConfirm={async () => {
            const target = missingPdfDialog.record;
            setMissingPdfDialog(null);
            const defaultFolder = selectedYear ? getIntakeFolderPath(activeBranch, selectedYear) : '';
            const picked = await pickLocalPdfViaElectron(defaultFolder || undefined);
            if (picked && selectedYear) {
              linkLocalPdfToRecord({
                branchId: activeBranch,
                year: selectedYear,
                recordId: target.id,
                recordType: activeTab,
                vehicleNumber: target.vehicleNumber,
                policyNumber: target.policyNumber,
                filePath: picked.fullPath,
                fileName: picked.name,
              });
              void handleOpenRecordPdf(target);
            }
          }}
          title="Policy PDF Not Found"
          message={`Could not find "${missingPdfDialog.fileName}" at ${missingPdfDialog.filePath}. Would you like to locate & relink the PDF on this computer?`}
          type="confirm"
          confirmText="Locate PDF"
          cancelText="Cancel"
        />
      )}

      {pdfAlertDialog && (
        <IosDialog
          isOpen
          onClose={() => setPdfAlertDialog(null)}
          onConfirm={() => setPdfAlertDialog(null)}
          title={pdfAlertDialog.title}
          message={pdfAlertDialog.message}
          type="alert"
          confirmText="OK"
        />
      )}

      {/* Missing Information Dialog */}
      <IosDialog
        isOpen={showMissingInfoDialog}
        onClose={() => setShowMissingInfoDialog(false)}
        onConfirm={() => setShowMissingInfoDialog(false)}
        title="Missing Information"
        message="Please fill in all required fields."
        type="alert"
        confirmText="OK"
      />

      {/* Partial / Full Payment Modal (Pending Due) */}
      <PendingPaymentModal
        target={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onConfirm={handleConfirmPayment}
      />

      {/* Quick 30-day Trash Undo Pill */}
      {undoBanner && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-[95] flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-[#1c1c1e]/95 dark:bg-[#2c2c2e]/95 text-white shadow-[0_10px_28px_rgba(0,0,0,0.28)] border border-white/10 max-w-[92vw] ${
            isDesktop ? 'bottom-5' : 'bottom-[calc(var(--mobile-bottom,72px)+64px)]'
          }`}
        >
          <Trash2 size={14} className="text-[#ff9500] shrink-0" />
          <span className="text-[12.5px] font-medium truncate">{undoBanner.label}</span>
          <button
            type="button"
            onClick={handleQuickUndoTrash}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#007aff] hover:bg-[#006ae0] text-white text-[12px] font-semibold shrink-0"
          >
            <RotateCcw size={12} />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={() => setUndoBanner(null)}
            aria-label="Dismiss undo notice"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-white/70 hover:text-white shrink-0"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <IosDialog
        isOpen={showDeleteDialog}
        onClose={() => {
          setShowDeleteDialog(false);
          setRecordToDelete(null);
        }}
        onConfirm={confirmDeleteRecord}
        title="Delete Record"
        message="Move this record to Recently Deleted? You can restore it anytime within 30 days."
        type="confirm"
        confirmText="Move to Trash"
        cancelText="Cancel"
        destructive
      />
    </div>
  );
});

ClientRecordPage.displayName = 'ClientRecordPage';

export default memo(ClientRecordPage);

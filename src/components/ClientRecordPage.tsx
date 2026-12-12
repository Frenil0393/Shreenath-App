import MobileRecordsView from './mobile/MobileRecordsView';
import RecordsView from './desktop/RecordsView';
import DesktopPdfPreviewModal from './desktop/DesktopPdfPreviewModal';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import { forwardRef, memo, useImperativeHandle, useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import { RecordType, YearData, MessageTemplate, ClientRecord, SentReminderEntry, type BranchId, DEFAULT_BRANCH_ID } from '../types';
import type { Settings as SettingsType } from '../types';
import { sendDesktopWhatsApp } from '../services/desktopWhatsApp';
import { showNotification } from '../utils/notifications';
import { getIntakeFolderPath, promptIntakeFolder } from '../services/pdfFolderWatcher';
import {
  getLocalPdfLink,
  isLocalPdfFeatureAvailable,
  linkLocalPdfToRecord,
  LOCAL_PDF_LINKS_CHANGED_EVENT,
  matchFolderPdfsToRecords,
  pickLocalPdfViaElectron,
  resolveExistingLocalPdfPath,
  unlinkLocalPdfFromRecord,
  type LocalPdfLink,
} from '../services/localPdfLinks';
import IosDialog from './IosDialog';
import RecordFormModal, { RecordFormData } from './RecordFormModal';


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

const buildPendingSection = (formData: RecordFormData): ClientRecord['pending'] => ({
  expiryDate: formData.expiryDate,
  amount: normalizeText(formData.amount),
});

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
      base.pending = buildPendingSection(formData);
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
      });
    }

    const updatedYearData = yearDataList
      .map((yd) => {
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
      })
      .filter((yd) => yd.records.length > 0 || yd.year !== selectedYear);

    onYearDataChange(updatedYearData);
    setShowDeleteDialog(false);
    setRecordToDelete(null);

    if (deletingCurrentRecord) {
      setShowNewRecordDialog(false);
      setEditingRecord(null);
      resetForm();
    }
  };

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

      {/* Delete Confirmation Dialog */}
      <IosDialog
        isOpen={showDeleteDialog}
        onClose={() => {
          setShowDeleteDialog(false);
          setRecordToDelete(null);
        }}
        onConfirm={confirmDeleteRecord}
        title="Delete Record"
        message="Are you sure you want to delete this record?"
        type="confirm"
        confirmText="Delete"
        cancelText="Cancel"
      />
    </div>
  );
});

ClientRecordPage.displayName = 'ClientRecordPage';

export default memo(ClientRecordPage);

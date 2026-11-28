import MobileRecordsView from './mobile/MobileRecordsView';
import { supportsOpenWA } from '../utils/platformCapabilities';
import { openWhatsAppLink } from '../utils/whatsapp';
import RecordsView from './desktop/RecordsView';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import { forwardRef, useImperativeHandle, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { RecordType, YearData, MessageTemplate, ClientRecord, SentReminderEntry } from '../types';
import type { Settings as SettingsType } from '../types';
import { sendAutomatedWhatsApp } from '../services/whatsappAutomate';
import { openWARequest } from '../services/openwaConnection';
import { dispatchReminder } from '../services/reminderQueue';
import { showNotification } from '../utils/notifications';
import { getElectronOpenWAConfig, DEFAULT_OPENWA_SERVER_URL } from '../utils/openwaConfig';
import IosDialog from './IosDialog';
import RecordFormModal, { RecordFormData } from './RecordFormModal';


export interface ClientRecordPageHandle {
  handleBackPress: () => boolean;
  openNewRecord: () => void;
  focusSearch: () => boolean;
  cycleTab: (direction: 1 | -1) => void;
}

interface ClientRecordPageProps {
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
    initialTab,
    yearDataList,
    onYearDataChange,
    selectedYear,
    insuranceCompanies,
    openNewRecordTrigger,
    onActiveTabChange,
    settings,
    onSetSentReminders,
    templates,
    signature,
  } = props;
  const isDesktop = useDesktopLayout();
  const [activeTab, setActiveTab] = useState<RecordType>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewRecordDialog, setShowNewRecordDialog] = useState(false);
  const [editingRecord, setEditingRecord] = useState<RecordView | null>(null);
  const [showMissingInfoDialog, setShowMissingInfoDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  const [recordToDelete, setRecordToDelete] = useState<string | null>(null);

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
  const lastOpenRecordTriggerRef = useRef<number | undefined>(openNewRecordTrigger);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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
        const rawUrl = (settings?.whatsappAutomateUrl || '').replace(/\/$/, '');
        const serverUrl = rawUrl && !rawUrl.includes('railway.app') ? rawUrl : DEFAULT_OPENWA_SERVER_URL;
        const apiKey = settings?.whatsappAutomateApiKey || getElectronOpenWAConfig().apiKey || '';
        const isDesktopApp = typeof window !== 'undefined' && !!(window as any).electronAPI;
        const openwaEnabled = supportsOpenWA() && (isDesktopApp || !!rawUrl);

        if (openwaEnabled) {
          try {
            const health = await openWARequest({ url: serverUrl, apiKey }, '/health', {}, 5000)
              .then(({ response }) => response)
              .catch(() => null);

            if (health?.ok) {
              const original = yearDataList.flatMap((year) => year.records).find((item) => item.id === record.id);
              if (settings && original && onSetSentReminders) {
                try {
                  const dispatched = await dispatchReminder({
                    candidate: {
                      record: original,
                      type: activeTab,
                      expiryDate: record.expiryDate,
                      daysUntilExpiry: Math.ceil((new Date(record.expiryDate).getTime() - Date.now()) / 86400000),
                      amount: record.amount,
                    },
                    settings: { ...settings, whatsappAutomateUrl: serverUrl, whatsappAutomateApiKey: apiKey },
                    message,
                    history: () => [],
                    save: (entry) => onSetSentReminders((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]),
                  });
                  showNotification(
                    'Reminder',
                    dispatched.skipped ||
                      (dispatched.entry?.deliveryStatus === 'success'
                        ? 'Message sent.'
                        : dispatched.entry?.deliveryError || 'Send failed.'),
                  );
                } catch (error) {
                  showNotification(
                    'Reminder paused',
                    error instanceof Error ? error.message : 'Shared connection unavailable.',
                  );
                }
                return;
              }
              const result = await sendAutomatedWhatsApp(phoneWithCode, message, {
                enabled: true,
                url: serverUrl,
                apiKey,
                sessionId: settings?.whatsappAutomateSessionId || 'default',
              });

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
                  deliveryStatus: result.status,
                  deliveryError: result.error,
                  deliveryUncertain: result.deliveryUncertain,
                };
                onSetSentReminders((prev) => [reminderEntry, ...prev]);
              }
              return;
            }
          } catch (e) {
            console.error('OpenWA send failed, falling back to link', e);
          }
        }

        if (supportsOpenWA()) {
          const url = `https://wa.me/${phoneWithCode}?text=${encodeURIComponent(message)}`;
          window.open(url, '_blank');
        } else {
          openWhatsAppLink(phoneWithCode, message);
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
            deliveryStatus: 'opened',
          };
          onSetSentReminders((prev) => [reminderEntry, ...prev]);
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
    [activeTab, settings, templates, signature, onSetSentReminders, yearDataList],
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
      const currentIndex = TAB_ORDER.indexOf(activeTab);
      if (currentIndex === -1) {
        return;
      }
      const nextIndex = (currentIndex + direction + TAB_ORDER.length) % TAB_ORDER.length;
      handleTabChange(TAB_ORDER[nextIndex]);
    },
    [activeTab, handleTabChange],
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
    if (openNewRecordTrigger === undefined) {
      lastOpenRecordTriggerRef.current = undefined;
      return;
    }

    const previousValue = lastOpenRecordTriggerRef.current;
    if (previousValue === undefined) {
      lastOpenRecordTriggerRef.current = openNewRecordTrigger;
      if (openNewRecordTrigger > 0) {
        handleAddNewRecord();
      }
      return;
    }

    if (openNewRecordTrigger > previousValue) {
      lastOpenRecordTriggerRef.current = openNewRecordTrigger;
      handleAddNewRecord();
    }
  }, [openNewRecordTrigger, handleAddNewRecord]);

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
        return [...yd.records, newRecord];
      })();

      updatedRecords.sort((a, b) => a.vehicleNumber.localeCompare(b.vehicleNumber));
      return { ...yd, records: updatedRecords };
    });

    onYearDataChange(nextYearData);
    setShowNewRecordDialog(false);
    setEditingRecord(null);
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

  const filteredRecords = useMemo(() => {
    if (!searchQuery.trim()) {
      return activeRecords;
    }

    const query = searchQuery.toLowerCase();
    return activeRecords.filter(
      (record) =>
        record.vehicleNumber?.toLowerCase().includes(query) ||
        record.clientName?.toLowerCase().includes(query) ||
        record.phoneNumber?.toLowerCase().includes(query),
    );
  }, [activeRecords, searchQuery]);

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
      />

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

export default ClientRecordPage;

import { forwardRef, useImperativeHandle, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSwipeable } from 'react-swipeable';
import { motion, AnimatePresence, PanInfo } from 'motion/react';
import { Search, Phone, Calendar, FileText, X } from 'lucide-react';
import { RecordType, YearData, MessageTemplate, ClientRecord, SentReminderEntry } from '../types';
import type { Settings as SettingsType } from '../types';
import { sendAutomatedWhatsApp } from '../services/whatsappAutomate';
import { getElectronOpenWAConfig, DEFAULT_OPENWA_SERVER_URL } from '../utils/openwaConfig';
import IosDialog from './IosDialog';
import RecordFormModal, { RecordFormData } from './RecordFormModal';

import { WhatsAppIcon, SmsIcon } from './icons/MessagingIcons';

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
  onSetSentReminders?: (
    value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[]),
  ) => void;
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

// iOS-style swipe animation variants
const pageVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? '100%' : '-100%',
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction < 0 ? '100%' : '-100%',
    opacity: 0,
  }),
};

const pageTransition = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 30,
  mass: 0.8,
};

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

const buildInsuranceSection = (
  formData: RecordFormData,
  existing?: ClientRecord,
): ClientRecord['insurance'] => ({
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

const createOrUpdateRecord = (
  formData: RecordFormData,
  type: RecordType,
  existing?: ClientRecord,
): ClientRecord => {
  const timestamp = Date.now();
  const base: ClientRecord = existing
    ? { ...existing }
    : {
        id: generateRecordId(),
        vehicleNumber: normalizeUpper(formData.vehicleNumber),
        clientName: normalizeText(formData.clientName),
        phoneNumber: normalizeText(formData.phoneNumber),
        createdAt: timestamp,
        updatedAt: timestamp,
      } as ClientRecord;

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
    const [activeTab, setActiveTab] = useState<RecordType>(initialTab);
    const [searchQuery, setSearchQuery] = useState('');
    const [showNewRecordDialog, setShowNewRecordDialog] = useState(false);
    const [editingRecord, setEditingRecord] = useState<RecordView | null>(null);
    const [direction, setDirection] = useState(0);
    const [dragOffset, setDragOffset] = useState(0);
    const isDragging = useRef(false);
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
      const previousIndex = TAB_ORDER.indexOf(prevInitialTabRef.current);
      const nextIndex = TAB_ORDER.indexOf(initialTab);
      setDirection(nextIndex > previousIndex ? 1 : -1);
      setActiveTab(initialTab);
      setDragOffset(0);
      isDragging.current = false;
      prevInitialTabRef.current = initialTab;
    }, [initialTab]);

    const handleQuickMessage = useCallback(async (record: RecordView, channel: 'whatsapp' | 'sms') => {
      const digits = (record.phoneNumber ?? '').replace(/\D/g, '');
      if (!digits) {
        return;
      }

      let message = "";
      if (templates && templates[activeTab]) {
        const vehicleNumberText = record.vehicleNumber || "";
        const formattedDate = record.expiryDate || "";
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

      const phoneWithCode = digits.startsWith('91') ? digits : `91${digits}`;

      if (channel === 'whatsapp') {
        const rawUrl = (settings?.whatsappAutomateUrl || '').replace(/\/$/, '');
        const serverUrl = (rawUrl && !rawUrl.includes('railway.app')) ? rawUrl : DEFAULT_OPENWA_SERVER_URL;
        const apiKey = settings?.whatsappAutomateApiKey || getElectronOpenWAConfig().apiKey || '';
        const isDesktopApp = typeof window !== 'undefined' && !!(window as any).electronAPI;
        const openwaEnabled = isDesktopApp || !!rawUrl;

        if (openwaEnabled) {
          try {
            const health = await fetch(`${serverUrl}/api/health`, {
              signal: AbortSignal.timeout(2000),
            }).catch(() => null);

            if (health?.ok) {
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
                };
                onSetSentReminders(prev => [reminderEntry, ...prev]);
              }
              return;
            }
          } catch (e) {
            console.error('OpenWA send failed, falling back to link', e);
          }
        }

        const url = `https://wa.me/${phoneWithCode}?text=${encodeURIComponent(message)}`;
        window.open(url, '_blank');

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
          };
          onSetSentReminders(prev => [reminderEntry, ...prev]);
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
          };
          onSetSentReminders(prev => [reminderEntry, ...prev]);
        }
      }
    }, [activeTab, settings, templates, signature, onSetSentReminders]);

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

    const handleTabChange = useCallback((newTab: RecordType) => {
      const currentIndex = TAB_ORDER.indexOf(activeTab);
      const newIndex = TAB_ORDER.indexOf(newTab);
      setDirection(newIndex > currentIndex ? 1 : -1);
      setActiveTab(newTab);
      onActiveTabChange?.(newTab);
    }, [activeTab, onActiveTabChange]);

    const handleAddNewRecord = useCallback(() => {
      resetForm();
      setEditingRecord(null);
      setShowNewRecordDialog(true);
    }, [resetForm]);

    const cycleTab = useCallback((direction: 1 | -1) => {
      const currentIndex = TAB_ORDER.indexOf(activeTab);
      if (currentIndex === -1) {
        return;
      }
      const nextIndex = (currentIndex + direction + TAB_ORDER.length) % TAB_ORDER.length;
      handleTabChange(TAB_ORDER[nextIndex]);
    }, [activeTab, handleTabChange]);

    const focusSearchInput = useCallback(() => {
      if (!searchInputRef.current) {
        return false;
      }
      searchInputRef.current.focus();
      searchInputRef.current.select();
      return true;
    }, []);



    useImperativeHandle(ref, () => ({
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
    }), [cycleTab, focusSearchInput, handleAddNewRecord, resetForm, showNewRecordDialog, editingRecord]);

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
      setEditingRecord(record);
      setShowNewRecordDialog(true);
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

      const ensureYearList = yearDataList.some(yd => yd.year === selectedYear)
        ? yearDataList
        : [...yearDataList, { year: selectedYear, records: [] }];

      const nextYearData = ensureYearList.map(yd => {
        if (yd.year !== selectedYear) {
          return yd;
        }

        const updatedRecords = (() => {
          if (editingRecord) {
            return yd.records.map(record =>
              record.id === editingRecord.id
                ? createOrUpdateRecord(savedFormData, activeTab, record)
                : record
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
        .map(yd => {
          if (yd.year !== selectedYear) {
            return yd;
          }

          const nextRecords = yd.records
            .map(record => {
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
        .filter(yd => yd.records.length > 0 || yd.year !== selectedYear);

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
      return yearDataList.find(yd => yd.year === selectedYear) ?? null;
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
      return activeRecords.filter(record =>
        record.vehicleNumber?.toLowerCase().includes(query) ||
        record.clientName?.toLowerCase().includes(query) ||
        record.phoneNumber?.toLowerCase().includes(query)
      );
    }, [activeRecords, searchQuery]);



    // Handle swipe gestures
    const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      isDragging.current = false;
      setDragOffset(0);

      const threshold = 100;
      const velocity = info.velocity.x;

      if (Math.abs(info.offset.x) > threshold || Math.abs(velocity) > 500) {
        const currentIndex = TAB_ORDER.indexOf(activeTab);
        
        if (info.offset.x > 0 && currentIndex > 0) {
          // Swipe right - go to previous tab
          handleTabChange(TAB_ORDER[currentIndex - 1]);
        } else if (info.offset.x < 0 && currentIndex < TAB_ORDER.length - 1) {
          // Swipe left - go to next tab
          handleTabChange(TAB_ORDER[currentIndex + 1]);
        }
      }
    };

    const localSwipeHandlers = useSwipeable({
      onSwipedLeft: () => {
        const currentIndex = TAB_ORDER.indexOf(activeTab);
        if (currentIndex < TAB_ORDER.length - 1) {
          handleTabChange(TAB_ORDER[currentIndex + 1]);
        }
      },
      onSwipedRight: () => {
        const currentIndex = TAB_ORDER.indexOf(activeTab);
        if (currentIndex > 0) {
          handleTabChange(TAB_ORDER[currentIndex - 1]);
        }
      },
      preventScrollOnSwipe: true,
      trackTouch: true,
      delta: 50,
    });

    return (
      <div
        {...(localSwipeHandlers as any)}
        className="flex h-full w-full flex-col overflow-hidden"
        style={{ fontFamily: IOS_FONT_STACK }}
        data-ignore-top-swipe="true"
      >
        {/* Header with Navigation and Search */}
        <div className="flex-shrink-0 space-y-3 px-4 pb-3 pt-2">
          {/* Search and Actions Bar */}
          <div className="flex items-center gap-2">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ios-gray-500 dark:text-ios-gray-400" />
              <input
                type="text"
                ref={searchInputRef}
                placeholder="Search records..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="h-9 w-full ios-radius-md shadow-ios-sm border border-ios-gray-300 bg-white/80 pl-9 pr-3 text-sm backdrop-blur-xl ios-focus-ring placeholder:text-ios-gray-500 dark:border-[#38383d] dark:bg-[#1c1c1e]/80 dark:text-white dark:placeholder:text-ios-gray-400"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 hover:bg-ios-gray-100 dark:hover:bg-[#2c2c2e]"
                >
                  <X className="h-3.5 w-3.5 text-ios-gray-500" />
                </button>
              )}
            </div>
          </div>

        </div>

        {/* Records List with Swipe Animation */}
        <div className="relative flex-1 overflow-hidden">
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            <motion.div
              key={activeTab}
              custom={direction}
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={pageTransition}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDrag={(_event, info) => {
                isDragging.current = true;
                setDragOffset(info.offset.x);
              }}
              onDragEnd={handleDragEnd}
              className="absolute inset-0"
              style={{
                cursor: isDragging.current ? 'grabbing' : 'grab',
              }}
            >
              <div
                className="h-full overflow-y-auto"
                style={{
                  transform: `perspective(1200px) translateX(${dragOffset * 0.04}px) rotateY(${Math.max(
                    -6,
                    Math.min(6, dragOffset / 18)
                  )}deg)`,
                  transition: isDragging.current
                    ? 'none'
                    : 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <div className="px-3 pb-20">
                  {filteredRecords.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-ios-gray-100 dark:bg-[#1c1c1e]">
                        <FileText className="h-8 w-8 text-ios-gray-400 dark:text-ios-gray-500" />
                      </div>
                      <h3 className="mb-1 text-ios-gray-900 dark:text-white">
                        {searchQuery ? 'No Results Found' : 'No Records Yet'}
                      </h3>
                      <p className="text-sm text-ios-gray-500 dark:text-ios-gray-400">
                        {searchQuery
                          ? 'Try adjusting your search terms'
                          : 'Tap the + button to add your first record'}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-[28px] bg-white/95 shadow-ios-md backdrop-blur-xl dark:bg-[#0f0f15]/50">
                      <div className="divide-y divide-ios-gray-200/70 dark:divide-white/10">
                        {filteredRecords.map((record: any) => (
                          <div
                            key={record.id}
                            className="group flex flex-col gap-3 px-4 py-4 transition-colors duration-200 hover:bg-ios-gray-50/80 dark:hover:bg-white/5"
                            role="button"
                            tabIndex={0}
                            onClick={() => handleEditRecord(record)}
                            onKeyDown={event => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                handleEditRecord(record);
                              }
                            }}
                            onContextMenu={event => {
                              event.preventDefault();
                              handleDeleteRecord(record.id);
                            }}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <p className="flex flex-wrap items-center gap-2 break-words text-[14px] font-semibold tracking-tight text-ios-gray-900 dark:text-white">
                                  <span>{record.vehicleNumber}</span>
                                  {record.insuranceCompany && (
                                    <span className="rounded-full border border-[#32C748]/20 bg-[#32C748]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1f7f33] dark:border-[#32C748]/30 dark:bg-[#32C748]/20 dark:text-[#8ef5a2]">
                                      {record.insuranceCompany}
                                    </span>
                                  )}
                                </p>
                                {record.policyNumber && (
                                  <p className="mt-0.5 text-[12px] text-ios-gray-500 dark:text-ios-gray-400">
                                    Policy {record.policyNumber}
                                  </p>
                                )}
                                <p className="mt-1 break-words text-[12.5px] leading-tight text-ios-gray-600 dark:text-ios-gray-400">
                                  {record.clientName}
                                </p>
                                <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] leading-snug text-ios-gray-600 dark:text-ios-gray-300">
                                  <span className="inline-flex items-center gap-1 font-medium text-ios-gray-700 dark:text-ios-gray-200">
                                    <Phone className="h-3 w-3" />
                                    {record.phoneNumber}
                                  </span>
                                  <span className="text-ios-gray-400">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Calendar className="h-3 w-3" />
                                    Expiry {record.expiryDate}
                                  </span>
                                  {record.amount && (
                                    <>
                                      <span className="text-ios-gray-400">·</span>
                                      <span className="font-semibold text-[#FF3B30] dark:text-[#FF453A]">
                                        ₹{record.amount}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => handleQuickMessage(record, 'whatsapp')}
                                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#32C748]/10 text-[#32C748] transition-all duration-150 ease-out hover:-translate-y-0.5 active:scale-90 active:bg-[#32C748]/25 dark:bg-[#32C748]/20 dark:text-[#32C748] dark:active:bg-[#32C748]/30"
                                  aria-label="Send WhatsApp message"
                                >
                                  <WhatsAppIcon className="h-[17px] w-[17px]" />
                                </button>
                                <button
                                  onClick={() => handleQuickMessage(record, 'sms')}
                                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#3684F6]/10 text-[#3684F6] transition-all duration-150 ease-out hover:-translate-y-0.5 active:scale-90 active:bg-[#3684F6]/25 dark:bg-[#3684F6]/20 dark:text-[#3684F6] dark:active:bg-[#3684F6]/30"
                                  aria-label="Send SMS"
                                >
                                  <SmsIcon className="h-[17px] w-[17px]" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* New/Edit Record Dialog */}
        <RecordFormModal
          isOpen={showNewRecordDialog}
          onClose={() => {
            setShowNewRecordDialog(false);
            setEditingRecord(null);
            resetForm();
          }}
          onSave={handleSaveRecord}
          title={editingRecord ? 'Edit Record' : 'New Record'}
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
  }
);

ClientRecordPage.displayName = 'ClientRecordPage';

export default ClientRecordPage;

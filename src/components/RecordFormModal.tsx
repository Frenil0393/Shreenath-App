import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { createPortal } from 'react-dom';
import { X, Trash2 } from 'lucide-react';
import DatePicker from './DatePicker';
import { RecordType } from '../types';
import { WhatsAppIcon, SmsIcon } from './icons/MessagingIcons';
import IosDialog from './IosDialog';
import IosSelect, { IosSelectOption } from './IosSelect';

interface RecordFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (formData: RecordFormData) => void;
  title: string;
  activeTab: RecordType;
  insuranceCompanies: string[];
  initialData?: RecordFormData;
  onQuickWhatsApp?: () => void;
  onQuickSms?: () => void;
  onDeleteRequest?: () => void;
  isEditing?: boolean;
}

export interface RecordFormData {
  vehicleNumber: string;
  clientName: string;
  phoneNumber: string;
  expiryDate: string;
  amount: string;
  insuranceCompany: string;
  vehicleDetails: string;
  notes: string;
}

type FormField = 'vehicleNumber' | 'clientName' | 'phoneNumber' | 'expiryDate' | 'amount';
type FormErrors = Partial<Record<FormField, string>>;

const createEmptyForm = (): RecordFormData => ({
  vehicleNumber: '',
  clientName: '',
  phoneNumber: '',
  expiryDate: '',
  amount: '',
  insuranceCompany: '',
  vehicleDetails: '',
  notes: '',
});

const RecordFormModal: React.FC<RecordFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  title,
  activeTab,
  insuranceCompanies,
  initialData,
  onQuickWhatsApp,
  onQuickSms,
  onDeleteRequest,
  isEditing = false,
}) => {
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  const [formData, setFormData] = useState<RecordFormData>(createEmptyForm());
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [insuranceInputMode, setInsuranceInputMode] = useState<'list' | 'custom'>(
    () => (insuranceCompanies?.length ? 'list' : 'custom')
  );
  const initialSnapshotRef = useRef<RecordFormData>(createEmptyForm());
  const normalizedCompanies = useMemo(
    () => insuranceCompanies.map(company => company.trim()).filter(Boolean),
    [insuranceCompanies]
  );
  const insuranceOptions = useMemo<IosSelectOption[]>(() => {
    if (!normalizedCompanies.length) {
      return [];
    }
    return [
      ...normalizedCompanies.map(company => ({ value: company, label: company })),
      { value: '__custom', label: 'Other (type manually)' },
    ];
  }, [normalizedCompanies]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    
    const node = document.createElement('div');
    node.className = 'record-form-modal-portal';
    document.body.appendChild(node);
    setPortalNode(node);

    return () => {
      document.body.removeChild(node);
      setPortalNode(null);
    };
  }, []);

  useEffect(() => {
    const nextData = initialData ? { ...createEmptyForm(), ...initialData } : createEmptyForm();
    initialSnapshotRef.current = nextData;
    setFormData(nextData);
    setFormErrors({});
  }, [initialData, isOpen]);

  useEffect(() => {
    const normalizedInitialCompany = initialData?.insuranceCompany?.trim() ?? '';
    const desiredMode = !normalizedCompanies.length
      ? 'custom'
      : normalizedInitialCompany && !normalizedCompanies.includes(normalizedInitialCompany)
        ? 'custom'
        : 'list';
    setInsuranceInputMode(previous => (previous === desiredMode ? previous : desiredMode));
  }, [normalizedCompanies, initialData]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const hasChanges = useMemo(() => {
    return JSON.stringify(formData) !== JSON.stringify(initialSnapshotRef.current);
  }, [formData]);

  const todayISO = useMemo(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);

  const validateForm = useCallback((): RecordFormData | null => {
    const errors: FormErrors = {};
    const trimmedVehicle = formData.vehicleNumber.trim().toUpperCase();
    const trimmedName = formData.clientName.trim();
    const numericPhone = formData.phoneNumber.replace(/\D/g, '').slice(0, 10);
    const trimmedDate = formData.expiryDate.trim();
    const trimmedAmount = formData.amount.trim();
    const trimmedNotes = formData.notes.trim();

    if (!trimmedVehicle) {
      errors.vehicleNumber = 'Required field';
    }

    if (!trimmedName) {
      errors.clientName = 'Required field';
    }

    if (numericPhone.length !== 10) {
      errors.phoneNumber = 'Enter 10-digit number';
    }

    if (!trimmedDate) {
      errors.expiryDate = activeTab === 'pending' ? 'Due date required' : 'Expiry date required';
    } else if (activeTab === 'pending' && trimmedDate > todayISO) {
      errors.expiryDate = 'Use today or earlier';
    }

    if (activeTab === 'pending' && !trimmedAmount) {
      errors.amount = 'Amount required';
    }

    setFormErrors(errors);
    if (Object.keys(errors).length) {
      return null;
    }

    return {
      vehicleNumber: trimmedVehicle,
      clientName: trimmedName,
      phoneNumber: numericPhone,
      expiryDate: trimmedDate,
      amount: activeTab === 'pending' ? trimmedAmount : '',
      insuranceCompany: formData.insuranceCompany.trim(),
      vehicleDetails: formData.vehicleDetails.trim(),
      notes: trimmedNotes,
    };
  }, [activeTab, formData, todayISO]);

  const handleSave = useCallback(() => {
    const validated = validateForm();
    if (!validated) {
      return;
    }
    onSave(validated);
  }, [onSave, validateForm]);

  const closeWithoutPrompt = useCallback(() => {
    setShowDiscardConfirm(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeydown = (event: KeyboardEvent) => {
      const isModifierPressed = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (isModifierPressed && key === 's' && !event.altKey) {
        event.preventDefault();
        handleSave();
        return;
      }

      if (!isModifierPressed && !event.altKey && key === 'escape') {
        event.preventDefault();
        if (hasChanges) {
          setShowDiscardConfirm(true);
        } else {
          closeWithoutPrompt();
        }
      }
    };

    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [closeWithoutPrompt, handleSave, hasChanges, isOpen]);

  const renderError = (field: FormField) =>
    formErrors[field] ? (
      <p className="mt-1 text-xs text-red-500">{formErrors[field]}</p>
    ) : null;

  const clearError = (field: FormField) => {
    setFormErrors(previous => {
      if (!previous[field]) {
        return previous;
      }
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const handleDiscardConfirmed = () => {
    setFormData(initialSnapshotRef.current);
    closeWithoutPrompt();
  };

  const handleRequestClose = () => {
    if (hasChanges) {
      setShowDiscardConfirm(true);
    } else {
      closeWithoutPrompt();
    }
  };

  const showQuickActions = Boolean(onQuickWhatsApp || onQuickSms || onDeleteRequest);
  const disableWhatsApp = !onQuickWhatsApp;
  const disableSms = !onQuickSms;
  const disableDelete = !onDeleteRequest;
  const inputClassName =
    'h-10 w-full rounded-[12px] border border-ios-gray-300 bg-white/80 px-3 py-2 text-[15px] font-medium text-ios-gray-900 shadow-ios-sm backdrop-blur-xl transition-all placeholder:text-ios-gray-500 dark:border-[#38383d] dark:bg-[#1c1c1e]/80 dark:text-white dark:placeholder:text-ios-gray-400 ios-focus-ring';
  const textareaClassName = `${inputClassName} h-auto min-h-[110px] resize-none py-3 leading-relaxed`;
  const dateLabel = activeTab === 'pending' ? 'Due Date' : 'Expiry Date';
  const hasInsuranceOptions = normalizedCompanies.length > 0;
  const primaryButtonText = `${isEditing ? 'Update' : 'Save'}`;

  if (!portalNode) {
    return null;
  }

  return createPortal(
    <>
      <AnimatePresence mode="wait">
        {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 backdrop-blur-[24px] px-4"
          onClick={handleRequestClose}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md lg:max-w-4xl overflow-hidden rounded-3xl border border-black/5 bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/10 dark:bg-[rgba(28,28,30,0.95)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-ios-gray-200 px-6 py-4 lg:px-10 lg:py-6 dark:border-[#38383d]">
              <h2 className="text-xl text-ios-gray-900 dark:text-white">{title}</h2>
              <button
                onClick={handleRequestClose}
                className="rounded-full p-2 transition-colors hover:bg-ios-gray-100 dark:hover:bg-[#2c2c2e]"
              >
                <X className="h-5 w-5 text-ios-gray-500 dark:text-ios-gray-400" />
              </button>
            </div>

            {/* Form */}
            <div className="max-h-[60vh] overflow-y-auto px-6 py-4 lg:px-10 lg:py-6">
              {showQuickActions && (
                <div className="mb-4 space-y-3">
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => onQuickWhatsApp?.()}
                      disabled={disableWhatsApp}
                      className="flex-1 ios-btn-whatsapp flex items-center justify-center gap-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <WhatsAppIcon className="h-[18px] w-[18px]" />
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickSms?.()}
                      disabled={disableSms}
                      className="flex-1 ios-btn-primary ios-btn-sms flex items-center justify-center gap-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <SmsIcon className="h-[18px] w-[18px]" />
                      SMS
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteRequest?.()}
                    disabled={disableDelete}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#FF3B30]/30 bg-[#FF3B30] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-[#FF3B30]/90 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Record
                  </button>
                </div>
              )}
              <div className="space-y-5">
                <div className="grid gap-4 lg:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-sm text-ios-gray-700 dark:text-ios-gray-300">
                      Vehicle Number
                      <span className="text-red-500" aria-hidden="true"> *</span>
                    </label>
                    <input
                      type="text"
                      value={formData.vehicleNumber}
                      onChange={e => {
                        setFormData({ ...formData, vehicleNumber: e.target.value.toUpperCase() });
                        clearError('vehicleNumber');
                      }}
                      placeholder="GJ01AB1234"
                      className={inputClassName}
                    />
                    {renderError('vehicleNumber')}
                  </div>

                  <div>
                    <label className="mb-1 block text-sm text-ios-gray-700 dark:text-ios-gray-300">
                      Client Name
                      <span className="text-red-500" aria-hidden="true"> *</span>
                    </label>
                    <input
                      type="text"
                      value={formData.clientName}
                      onChange={e => {
                        setFormData({ ...formData, clientName: e.target.value });
                        clearError('clientName');
                      }}
                      placeholder="Enter client name"
                      className={inputClassName}
                    />
                    {renderError('clientName')}
                  </div>

                  <div>
                    <label className="mb-1 block text-sm text-ios-gray-700 dark:text-ios-gray-300">
                      Phone Number
                      <span className="text-red-500" aria-hidden="true"> *</span>
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={formData.phoneNumber}
                      onChange={e => {
                        const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setFormData({ ...formData, phoneNumber: digitsOnly });
                        clearError('phoneNumber');
                      }}
                      placeholder="1234567890"
                      className={inputClassName}
                    />
                    {renderError('phoneNumber')}
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm text-ios-gray-700 dark:text-ios-gray-300">
                      Vehicle Details
                    </label>
                    <input
                      type="text"
                      value={formData.vehicleDetails}
                      onChange={e => setFormData({ ...formData, vehicleDetails: e.target.value })}
                      placeholder="e.g., Honda Activa 5G"
                      className={inputClassName}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm text-ios-gray-700 dark:text-ios-gray-300">
                      {dateLabel}
                      <span className="text-red-500" aria-hidden="true"> *</span>
                    </label>
                    <DatePicker
                      value={formData.expiryDate}
                      onChange={date => {
                        setFormData({ ...formData, expiryDate: date });
                        clearError('expiryDate');
                      }}
                      max={activeTab === 'pending' ? todayISO : undefined}
                      placeholder="Select date"
                      className={`${inputClassName} ${formErrors.expiryDate ? 'ios-field-error' : ''}`}
                    />
                    {renderError('expiryDate')}
                  </div>

                  {activeTab === 'pending' && (
                    <div>
                      <label className="mb-1 block text-sm text-ios-gray-700 dark:text-ios-gray-300">
                        Pending Amount (₹)
                        <span className="text-red-500" aria-hidden="true"> *</span>
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={formData.amount}
                        onChange={e => {
                          setFormData({ ...formData, amount: e.target.value });
                          clearError('amount');
                        }}
                        placeholder="Enter amount"
                        className={inputClassName}
                      />
                      {renderError('amount')}
                    </div>
                  )}

                  {activeTab === 'insurance' && (
                    <div className="space-y-1 lg:col-span-2">
                      <label className="mb-1 block text-sm text-ios-gray-700 dark:text-ios-gray-300">
                        Insurance Company
                      </label>
                      {insuranceInputMode === 'list' && hasInsuranceOptions ? (
                        <IosSelect
                          value={formData.insuranceCompany}
                          onChange={value => {
                            if (value === '__custom') {
                              setInsuranceInputMode('custom');
                              setFormData({ ...formData, insuranceCompany: '' });
                              return;
                            }
                            setFormData({ ...formData, insuranceCompany: value });
                          }}
                          options={insuranceOptions}
                          placeholder="Select company"
                          title="Insurance Company"
                          className=""
                        />
                      ) : (
                        <>
                          <input
                            type="text"
                            value={formData.insuranceCompany}
                            onChange={e => setFormData({ ...formData, insuranceCompany: e.target.value })}
                            placeholder="Enter company name"
                            className={inputClassName}
                          />
                          {hasInsuranceOptions && (
                            <button
                              type="button"
                              onClick={() => setInsuranceInputMode('list')}
                              className="text-[12px] font-semibold text-ios-blue transition hover:text-ios-blue/80"
                            >
                              ← Choose from saved list
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-sm text-ios-gray-700 dark:text-ios-gray-300">
                    Notes
                  </label>
                  <textarea
                    rows={3}
                    value={formData.notes}
                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Add reminders or extra info"
                    className={textareaClassName}
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex gap-3 border-t border-ios-gray-200 px-6 py-4 lg:px-10 lg:py-6 dark:border-[#38383d]">
              <button
                onClick={handleRequestClose}
                className="flex-1 ios-btn-secondary text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="flex-1 ios-btn-primary text-sm"
              >
                {primaryButtonText}
              </button>
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>

      <IosDialog
        isOpen={showDiscardConfirm}
        onClose={() => setShowDiscardConfirm(false)}
        onConfirm={handleDiscardConfirmed}
        title="Discard changes?"
        message="You have unsaved edits. Are you sure you want to close without saving?"
        type="confirm"
        confirmText="Discard"
        cancelText="Keep Editing"
      />
    </>,
    portalNode
  );
};

export default RecordFormModal;

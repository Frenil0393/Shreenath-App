import ModalBackdrop from './ModalBackdrop';
import RecordEditor from './desktop/RecordEditor';
import MobileRecordEditor from './mobile/MobileRecordEditor';
import MobileDialog from './mobile/MobileDialog';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import React, { useState, useEffect, useMemo, useRef, useCallback, useId } from 'react';
import { AnimatePresence } from 'motion/react';
import { createPortal } from 'react-dom';
import { ClientRecord, RecordType } from '../types';
import type { LocalPdfLink } from '../services/localPdfLinks';
import IosDialog from './IosDialog';
import { IosSelectOption } from './IosSelect';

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
  localPdf?: LocalPdfLink | null;
  onPickLocalPdf?: () => void;
  onOpenLocalPdf?: () => void;
  onShowLocalPdfInFolder?: () => void;
  onUnlinkLocalPdf?: () => void;
  pendingSection?: ClientRecord['pending'];
  onReceivePayment?: () => void;
  onUndoPendingPayment?: (paymentId: string) => void;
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

const RecordFormModal: React.FC<RecordFormModalProps> = (props) => {
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const openCountRef = useRef(0);
  const wasOpenRef = useRef(false);
  if (props.isOpen && !wasOpenRef.current) {
    openCountRef.current += 1;
  }
  wasOpenRef.current = props.isOpen;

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

  const closeDiscardAndParent = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setShowDiscardConfirm(false);
    props.onClose();
  }, [props]);

  if (!portalNode) return null;

  return createPortal(
    <>
      <AnimatePresence>
        {props.isOpen && (
          <RecordFormSession
            key={`form-session-${openCountRef.current}`}
            {...props}
            onRequestDiscard={() => setShowDiscardConfirm(true)}
            onCloseClean={closeDiscardAndParent}
          />
        )}
      </AnimatePresence>

      <IosDialog
        isOpen={showDiscardConfirm}
        onClose={() => setShowDiscardConfirm(false)}
        onConfirm={closeDiscardAndParent}
        title="Discard changes?"
        message="You have unsaved edits. Are you sure you want to close without saving?"
        type="confirm"
        confirmText="Discard"
        cancelText="Keep Editing"
      />
    </>,
    portalNode,
  );
};

interface RecordFormSessionProps extends RecordFormModalProps {
  onRequestDiscard: () => void;
  onCloseClean: () => void;
}

const RecordFormSession: React.FC<RecordFormSessionProps> = ({
  title,
  activeTab,
  insuranceCompanies,
  initialData,
  onSave,
  onQuickWhatsApp,
  onQuickSms,
  onDeleteRequest,
  isEditing = false,
  localPdf,
  onPickLocalPdf,
  onOpenLocalPdf,
  onShowLocalPdfInFolder,
  onUnlinkLocalPdf,
  pendingSection,
  onReceivePayment,
  onUndoPendingPayment,
  onRequestDiscard,
  onCloseClean,
}) => {
  const isDesktop = useDesktopLayout();
  const formId = useId();
  const [initialSnapshot, setInitialSnapshot] = useState<RecordFormData>(() =>
    initialData ? { ...createEmptyForm(), ...initialData } : createEmptyForm(),
  );
  const normalizedCompanies = useMemo(
    () => insuranceCompanies.map((company) => company.trim()).filter(Boolean),
    [insuranceCompanies],
  );
  const insuranceOptions = useMemo<IosSelectOption[]>(() => {
    if (!normalizedCompanies.length) return [];
    return [
      ...normalizedCompanies.map((company) => ({ value: company, label: company })),
      { value: '__custom', label: 'Other (type manually)' },
    ];
  }, [normalizedCompanies]);

  const [formData, setFormData] = useState<RecordFormData>(initialSnapshot);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [insuranceInputMode, setInsuranceInputMode] = useState<'list' | 'custom'>(() => {
    const initCo = initialSnapshot.insuranceCompany.trim();
    if (!normalizedCompanies.length) return 'custom';
    return initCo && !normalizedCompanies.includes(initCo) ? 'custom' : 'list';
  });

  // Sync updated balance if an external payment undo updated `initialData.amount` while session remained open
  const syncedAmount = initialData?.amount;
  useEffect(() => {
    if (typeof syncedAmount === 'string' && syncedAmount !== initialSnapshot.amount) {
      setInitialSnapshot((prev) => ({ ...prev, amount: syncedAmount }));
      setFormData((prev) => ({ ...prev, amount: syncedAmount }));
    }
  }, [syncedAmount, initialSnapshot.amount]);

  const hasChanges = useMemo(
    () => JSON.stringify(formData) !== JSON.stringify(initialSnapshot),
    [formData, initialSnapshot],
  );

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

    if (!trimmedVehicle) errors.vehicleNumber = 'Enter a vehicle number';
    if (!trimmedName) errors.clientName = 'Enter the client name';
    if (numericPhone.length !== 10) errors.phoneNumber = 'Enter 10-digit number';
    if (!trimmedDate) {
      errors.expiryDate = activeTab === 'pending' ? 'Due date required' : 'Expiry date required';
    } else if (activeTab === 'pending' && trimmedDate > todayISO) {
      errors.expiryDate = 'Use today or earlier';
    }
    if (activeTab === 'pending' && !trimmedAmount) errors.amount = 'Amount required';

    setFormErrors(errors);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('.record-form-modal-portal [aria-invalid="true"]')?.focus({ preventScroll: isDesktop }),
      );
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
  }, [activeTab, formData, todayISO, isDesktop]);

  const handleSave = useCallback(() => {
    const validated = validateForm();
    if (!validated) return;
    onSave(validated);
  }, [onSave, validateForm]);

  const handleRequestClose = useCallback(() => {
    if (hasChanges) {
      onRequestDiscard();
    } else {
      onCloseClean();
    }
  }, [hasChanges, onCloseClean, onRequestDiscard]);

  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      if (!isDesktop && document.querySelector('.anchored-popover,.m-calendar-dialog')) return;
      if (isDesktop && document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
      const isModifierPressed = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (isModifierPressed && (key === 's' || key === 'enter') && !event.altKey) {
        event.preventDefault();
        handleSave();
        return;
      }

      if (!isModifierPressed && !event.altKey && key === 'escape') {
        event.preventDefault();
        handleRequestClose();
      }
    };

    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [handleRequestClose, handleSave, isDesktop]);

  const clearError = (field: FormField) => {
    setFormErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const Editor = isDesktop ? RecordEditor : MobileRecordEditor;
  const desktopOnlyPdfProps = isDesktop
    ? {
        localPdf,
        onPickLocalPdf,
        onOpenLocalPdf,
        onShowLocalPdfInFolder,
        onUnlinkLocalPdf,
      }
    : {};
  const editorContent = (
    <Editor
      title={title}
      titleId={formId + '-title'}
      type={activeTab}
      value={formData}
      errors={formErrors}
      onField={(key, value) => {
        setFormData((previous) => ({ ...previous, [key]: value }));
        if (
          key === 'vehicleNumber' ||
          key === 'clientName' ||
          key === 'phoneNumber' ||
          key === 'expiryDate' ||
          key === 'amount'
        ) {
          clearError(key);
        }
      }}
      onClose={handleRequestClose}
      onSave={handleSave}
      editing={isEditing}
      today={todayISO}
      companyMode={insuranceInputMode}
      companies={insuranceOptions}
      onCompanyMode={setInsuranceInputMode}
      onWhatsApp={onQuickWhatsApp}
      onSms={onQuickSms}
      onDelete={onDeleteRequest}
      pendingSection={pendingSection}
      onReceivePayment={onReceivePayment}
      onUndoPendingPayment={onUndoPendingPayment}
      {...desktopOnlyPdfProps}
    />
  );

  return isDesktop ? (
    <ModalBackdrop
      className="desktop-form-backdrop fixed inset-0 z-[110] flex items-center justify-center px-4"
      onClick={handleRequestClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-title`}
        className="desktop-form-panel w-full max-w-md lg:max-w-4xl overflow-hidden rounded-3xl border border-black/5 bg-white/95 shadow-2xl dark:border-white/10 dark:bg-[rgba(28,28,30,0.95)]"
      >
        {editorContent}
      </div>
    </ModalBackdrop>
  ) : (
    <MobileDialog
      labelledBy={formId + '-title'}
      onClose={handleRequestClose}
      origin={isEditing ? 'center' : 'fab'}
    >
      {editorContent}
    </MobileDialog>
  );
};

export default RecordFormModal;

import ModalBackdrop from './ModalBackdrop';
import RecordEditor from './desktop/RecordEditor';
import MobileRecordEditor from './mobile/MobileRecordEditor';
import MobileDialog from './mobile/MobileDialog';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, useId } from 'react';
import { AnimatePresence } from 'motion/react';
import { createPortal } from 'react-dom';
import { RecordType } from '../types';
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
  const isDesktop = useDesktopLayout();
  const formId = useId();
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  const [formData, setFormData] = useState<RecordFormData>(createEmptyForm());
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [insuranceInputMode, setInsuranceInputMode] = useState<'list' | 'custom'>(() =>
    insuranceCompanies?.length ? 'list' : 'custom',
  );
  const initialSnapshotRef = useRef<RecordFormData>(createEmptyForm());
  const normalizedCompanies = useMemo(
    () => insuranceCompanies.map((company) => company.trim()).filter(Boolean),
    [insuranceCompanies],
  );
  const insuranceOptions = useMemo<IosSelectOption[]>(() => {
    if (!normalizedCompanies.length) {
      return [];
    }
    return [
      ...normalizedCompanies.map((company) => ({ value: company, label: company })),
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

  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (!isOpen) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;
    const nextData = initialData ? { ...createEmptyForm(), ...initialData } : createEmptyForm();
    initialSnapshotRef.current = nextData;
    setFormData(nextData);
    setFormErrors({});
    setShowDiscardConfirm(false);
    const normalizedInitialCompany = initialData?.insuranceCompany?.trim() ?? '';
    const desiredMode = !normalizedCompanies.length
      ? 'custom'
      : normalizedInitialCompany && !normalizedCompanies.includes(normalizedInitialCompany)
        ? 'custom'
        : 'list';
    setInsuranceInputMode((previous) => (previous === desiredMode ? previous : desiredMode));
  }, [isOpen, normalizedCompanies, initialData]);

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
      errors.vehicleNumber = 'Enter a vehicle number';
    }

    if (!trimmedName) {
      errors.clientName = 'Enter the client name';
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
      requestAnimationFrame(() =>
        portalNode?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus({ preventScroll: isDesktop }),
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
  }, [activeTab, formData, todayISO, portalNode, isDesktop]);

  const handleSave = useCallback(() => {
    const validated = validateForm();
    if (!validated) {
      return;
    }
    onSave(validated);
  }, [onSave, validateForm]);

  const closeWithoutPrompt = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setShowDiscardConfirm(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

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
        if (hasChanges) {
          setShowDiscardConfirm(true);
        } else {
          closeWithoutPrompt();
        }
      }
    };

    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [closeWithoutPrompt, handleSave, hasChanges, isOpen, isDesktop]);


  const clearError = (field: FormField) => {
    setFormErrors((previous) => {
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


  if (!portalNode) {
    return null;
  }

  const Editor = isDesktop ? RecordEditor : MobileRecordEditor;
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
                    )
                      clearError(key);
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
                />
  );

  return createPortal(
    <>
      <AnimatePresence mode="wait">
        {isOpen && (isDesktop ? (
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
        ))}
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
    portalNode,
  );
};

export default RecordFormModal;

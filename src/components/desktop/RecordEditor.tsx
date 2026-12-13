import Check from '../icons/Checkmark';
import FieldFeedback from './FieldFeedback';
import { useEffect, useRef } from 'react';
import { X, UserRound, CalendarDays, Trash2, FileText, Paperclip, FolderOpen, IndianRupee, RotateCcw } from 'lucide-react';
import { CarSymbol } from '../icons/WorkspaceSymbols';
import DatePicker from '../DatePicker';
import IosSelect from '../IosSelect';
import type { IosSelectOption } from '../IosSelect';
import type { RecordFormData } from '../RecordFormModal';
import type { ClientRecord, RecordType } from '../../types';
import type { LocalPdfLink } from '../../services/localPdfLinks';
import { WhatsAppIcon, SmsIcon } from '../icons/MessagingIcons';
import { formatRupeeDisplay, getPendingPaymentSummary, parsePendingAmount } from '../../utils/pendingPayments';

interface Props {
  title: string;
  titleId: string;
  type: RecordType;
  value: RecordFormData;
  errors: Partial<Record<keyof RecordFormData, string>>;
  onField: <K extends keyof RecordFormData>(key: K, value: RecordFormData[K]) => void;
  onClose: () => void;
  onSave: () => void;
  editing: boolean;
  today: string;
  companyMode: 'list' | 'custom';
  companies: IosSelectOption[];
  onCompanyMode: (value: 'list' | 'custom') => void;
  onWhatsApp?: () => void;
  onSms?: () => void;
  onDelete?: () => void;
  localPdf?: LocalPdfLink | null;
  onPickLocalPdf?: () => void;
  onOpenLocalPdf?: () => void;
  onShowLocalPdfInFolder?: () => void;
  onUnlinkLocalPdf?: () => void;
  pendingSection?: ClientRecord['pending'];
  onReceivePayment?: () => void;
  onUndoPendingPayment?: (paymentId: string) => void;
}
export default function RecordEditor(p: Props) {
  const first = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prior = document.activeElement as HTMLElement | null;
    let frame = 0;
    let innerFrame = 0;
    // Keep the software keyboard closed on mobile and defer desktop input focus past Frame-0 mount so first open stays jitter-free.
    if (window.matchMedia('(min-width: 1024px)').matches) {
      frame = requestAnimationFrame(() => {
        innerFrame = requestAnimationFrame(() => {
          first.current?.focus({ preventScroll: true });
        });
      });
    } else {
      editor.current?.focus({ preventScroll: true });
    }
    return () => {
      if (frame) cancelAnimationFrame(frame);
      if (innerFrame) cancelAnimationFrame(innerFrame);
      prior?.focus({ preventScroll: true });
    };
  }, []);
  const field = (key: keyof RecordFormData, label: string, placeholder: string, kind = 'text', required = false) => (
    <div className="glass-field">
      <label htmlFor={p.titleId + '-' + key}>
        {label}
        {required && <span>*</span>}
      </label>
      <input
        ref={key === 'vehicleNumber' ? first : undefined}
        id={p.titleId + '-' + key}
        type={kind}
        inputMode={kind === 'tel' ? 'numeric' : kind === 'number' ? 'decimal' : 'text'}
        maxLength={kind === 'tel' ? 10 : undefined}
        value={p.value[key]}
        placeholder={placeholder}
        aria-required={required}
        aria-invalid={Boolean(p.errors[key])}
        aria-describedby={p.errors[key] ? p.titleId + '-' + key + '-error' : undefined}
        onChange={(event) =>
          p.onField(
            key,
            key === 'vehicleNumber'
              ? event.target.value.toUpperCase()
              : key === 'phoneNumber'
                ? event.target.value.replace(/\D/g, '').slice(0, 10)
                : event.target.value,
          )
        }
      />
      <FieldFeedback id={p.titleId + '-' + key + '-error'} message={p.errors[key]} />
    </div>
  );
  return (
    <div
      ref={editor}
      tabIndex={-1}
      className="glass-record-editor"
      onKeyDown={(event) => {
        if (event.key !== 'Tab' || document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
        const controls = editor.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),textarea:not(:disabled)',
        );
        if (!controls?.length) return;
        const firstControl = controls[0],
          lastControl = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === firstControl) {
          event.preventDefault();
          lastControl.focus({ preventScroll: true });
        } else if (!event.shiftKey && document.activeElement === lastControl) {
          event.preventDefault();
          firstControl.focus({ preventScroll: true });
        }
      }}
    >
      <header className="glass-editor-header">
        <span className="glass-tile-icon">
          <CarSymbol size={23} />
        </span>
        <div>
          <span className="glass-eyebrow">
            {p.type === 'pending'
              ? 'Pending payment'
              : p.type === 'puc'
                ? 'PUC'
                : p.type.charAt(0).toUpperCase() + p.type.slice(1)}
          </span>
          <h2 id={p.titleId}>{p.title}</h2>
        </div>
        <button className="glass-icon-action" aria-label="Close record form" onClick={p.onClose}>
          <X size={20} />
        </button>
      </header>
      <div className="glass-editor-body overflow-y-auto">
        {p.editing && (
          <div className="glass-editor-quick-actions">
            <button className="glass-button green-soft" disabled={!p.onWhatsApp} onClick={p.onWhatsApp}>
              <WhatsAppIcon className="h-4 w-4" />
              WhatsApp
            </button>
            <button className="glass-button primary" disabled={!p.onSms} onClick={p.onSms}>
              <SmsIcon className="h-4 w-4" />
              SMS
            </button>
            <button className="glass-button danger-soft" disabled={!p.onDelete} onClick={p.onDelete}>
              <Trash2 size={15} />
              Delete record
            </button>
          </div>
        )}
        <section className="glass-editor-section">
          <h3>
            <UserRound size={17} />
            Client & vehicle
          </h3>
          <div className="glass-fields three">
            {field('vehicleNumber', 'Vehicle number', 'GJ01AB1234', 'text', true)}
            {field('clientName', 'Client name', 'Enter client name', 'text', true)}
            {field('phoneNumber', 'Phone number', '10-digit mobile number', 'tel', true)}
          </div>
          {field('vehicleDetails', 'Vehicle details', 'e.g., Honda Activa 5G')}
        </section>
        <section className="glass-editor-section">
          <h3>
            <CalendarDays size={17} />
            Document details
          </h3>
          <div className="glass-fields">
            <div className="glass-field">
              <label htmlFor={p.titleId + '-date'}>
                {p.type === 'pending' ? 'Due date' : 'Expiry date'}
                <span>*</span>
              </label>
              <DatePicker
                id={p.titleId + '-date'}
                value={p.value.expiryDate}
                onChange={(value) => p.onField('expiryDate', value)}
                max={p.type === 'pending' ? p.today : undefined}
                aria-invalid={Boolean(p.errors.expiryDate)}
                aria-describedby={p.errors.expiryDate ? p.titleId + '-date-error' : undefined}
                className="glass-date-button"
              />
              <FieldFeedback id={p.titleId + '-date-error'} message={p.errors.expiryDate} />
            </div>
            {p.type === 'pending' && field('amount', 'Pending amount (₹)', 'Enter amount', 'number', true)}
            {p.type === 'insurance' && (
              <div className="glass-field">
                <label htmlFor={p.titleId + '-company'}>Insurance company</label>
                {p.companyMode === 'list' && p.companies.length ? (
                  <IosSelect
                    id={p.titleId + '-company'}
                    value={p.value.insuranceCompany}
                    options={p.companies}
                    title="Insurance Company"
                    placeholder="Select company"
                    onChange={(value) => {
                      if (value === '__custom') {
                        p.onCompanyMode('custom');
                        p.onField('insuranceCompany', '');
                      } else p.onField('insuranceCompany', value);
                    }}
                    className="glass-date-button"
                  />
                ) : (
                  <>
                    <input
                      id={p.titleId + '-company'}
                      value={p.value.insuranceCompany}
                      onChange={(event) => p.onField('insuranceCompany', event.target.value)}
                      placeholder="Enter company name"
                    />
                    {p.companies.length > 0 && (
                      <button type="button" className="glass-text-button" onClick={() => p.onCompanyMode('list')}>
                        Choose from saved list
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          {p.type === 'pending' && p.editing && (p.onReceivePayment || p.pendingSection?.payments?.length) && (() => {
            const summary = getPendingPaymentSummary(p.pendingSection);
            return (
              <div className="glass-local-pdf-card mt-3">
                <div className="glass-local-pdf-meta flex-1 min-w-0">
                  <strong>
                    {summary.hasPartialHistory
                      ? `Paid ₹${formatRupeeDisplay(summary.paidTotal)} of ₹${formatRupeeDisplay(summary.originalTotal)}`
                      : 'Partial / Full Payment (જમા / બાકી)'}
                  </strong>
                  <small>
                    {summary.hasPartialHistory
                      ? `Remaining balance: ₹${formatRupeeDisplay(summary.remaining)} · ${summary.payments.length} payment${summary.payments.length === 1 ? '' : 's'} logged`
                      : 'Deduct partial payment received today and log payment history.'}
                  </small>
                  {summary.payments.length > 0 && (
                    <div className="glass-payment-log-list">
                      {summary.payments.map((entry) => (
                        <div key={entry.id} className="glass-payment-log-row">
                          <span className="truncate">
                            {entry.date.split('-').reverse().join('/')} · +₹{formatRupeeDisplay(parsePendingAmount(entry.amount))}
                            {entry.note ? ` (${entry.note})` : ''}
                          </span>
                          {p.onUndoPendingPayment && (
                            <button
                              type="button"
                              className="glass-button danger-soft !min-h-[26px] !py-0.5 !px-2.5 text-xs shrink-0"
                              onClick={() => p.onUndoPendingPayment?.(entry.id)}
                              title="Undo this payment entry"
                            >
                              <RotateCcw size={11} />
                              <span>Undo</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {p.onReceivePayment && (
                  <div className="glass-local-pdf-actions">
                    <button
                      type="button"
                      className="glass-button green-soft !py-1.5 !px-3 text-xs"
                      onClick={p.onReceivePayment}
                    >
                      <IndianRupee size={14} />
                      Receive Payment
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
          {p.type !== 'pending' && p.onPickLocalPdf && (
            <div className="glass-local-pdf-card">
              <div className="glass-local-pdf-meta">
                {p.localPdf ? (
                  <>
                    <strong title={p.localPdf.fileName}>
                      Linked PDF: {p.localPdf.fileName}
                    </strong>
                    <small title={p.localPdf.filePath}>
                      Local only · {p.localPdf.filePath}
                    </small>
                  </>
                ) : (
                  <>
                    <strong>Local Policy PDF (This PC Only)</strong>
                    <small>Attach a policy PDF from this computer — stored locally, never uploaded to cloud.</small>
                  </>
                )}
              </div>
              <div className="glass-local-pdf-actions">
                {p.localPdf ? (
                  <>
                    {p.onOpenLocalPdf && (
                      <button
                        type="button"
                        className="glass-button primary !py-1.5 !px-3 text-xs"
                        onClick={p.onOpenLocalPdf}
                      >
                        <FileText size={14} />
                        Open PDF
                      </button>
                    )}
                    {p.onShowLocalPdfInFolder && (
                      <button
                        type="button"
                        className="glass-icon-action"
                        onClick={p.onShowLocalPdfInFolder}
                        title="Show file in Explorer"
                        aria-label="Show linked PDF in folder"
                      >
                        <FolderOpen size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="glass-button secondary !py-1.5 !px-3 text-xs"
                      onClick={p.onPickLocalPdf}
                    >
                      Change
                    </button>
                    {p.onUnlinkLocalPdf && (
                      <button
                        type="button"
                        className="glass-icon-action rose"
                        onClick={p.onUnlinkLocalPdf}
                        title="Unlink local PDF"
                        aria-label="Unlink local PDF"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    className="glass-button secondary !py-1.5 !px-3 text-xs"
                    onClick={p.onPickLocalPdf}
                  >
                    <Paperclip size={14} />
                    Attach PDF
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
        <section className="glass-editor-section">
          <h3>
            <FileText size={17} />
            Additional notes
          </h3>
          <div className="glass-field">
            <label className="sr-only" htmlFor={p.titleId + '-notes'}>
              Notes
            </label>
            <textarea
              id={p.titleId + '-notes'}
              rows={3}
              value={p.value.notes}
              onChange={(event) => p.onField('notes', event.target.value)}
              placeholder="Add reminders or extra information…"
            />
          </div>
        </section>
      </div>
      <footer className="glass-editor-footer">
        <small>Fields marked * are required</small>
        <button className="glass-button secondary" onClick={p.onClose}>
          Cancel
        </button>
        <button className="glass-button primary" onClick={p.onSave}>
          <Check size={17} />
          {p.editing ? 'Update record' : 'Save record'}
        </button>
      </footer>
    </div>
  );
}

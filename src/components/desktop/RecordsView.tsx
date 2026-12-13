import { memo, useMemo, useRef, type RefObject } from 'react';
import { Plus, FileText, Pencil, Trash2, Paperclip, FolderSearch, IndianRupee } from 'lucide-react';
import { WhatsAppIcon, SmsIcon } from '../icons/MessagingIcons';
import { EmptyState } from './Glass';
import SearchField from './SearchField';
import CategoryTransition from './CategoryTransition';
import ScrollToTopButton from '../ScrollToTopButton';
import type { ClientRecord, RecordType } from '../../types';
import type { LocalPdfLink } from '../../services/localPdfLinks';
import { parseCalendarDateMs } from '../../utils/calendar';
import { formatRupeeDisplay, getPendingPaymentSummary } from '../../utils/pendingPayments';
import { useLocalDay } from '../../hooks/useLocalDay';
import { useVirtualWindow } from '../../hooks/useVirtualWindow';
import '../../styles/record-table.css';

type RecordRow = {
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
};
const labels: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'PUC',
  fitness: 'Fitness',
  registration: 'Registration',
  pending: 'Pending payments',
};

const SEARCH_LABELS: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'PUC',
  fitness: 'Fitness',
  registration: 'Registration',
  pending: 'Pending Due',
};

export function getRecordSearchPlaceholder(type: RecordType, compact = false): string {
  const category = SEARCH_LABELS[type] ?? 'records';
  if (compact) {
    return `Search ${category}`;
  }
  return type === 'insurance'
    ? `Search ${category} — name, vehicle, phone or policy`
    : `Search ${category} — name, vehicle or phone`;
}
export interface RecordsViewProps {
  type: RecordType;
  records: RecordRow[];
  search: string;
  onSearch: (value: string) => void;
  searchRef: RefObject<HTMLInputElement>;
  onAdd: () => void;
  onEdit: (record: RecordRow) => void;
  onDelete: (id: string) => void;
  onMessage: (record: RecordRow, channel: 'whatsapp' | 'sms') => void;
  hasElectronPdf?: boolean;
  linkedPdfMap?: Record<string, LocalPdfLink>;
  onOpenRecordPdf?: (record: RecordRow) => void;
  onLinkRecordPdf?: (record: RecordRow) => void;
  onMatchFolderPdfs?: () => void;
  matchingFolderPdfs?: boolean;
  onReceivePayment?: (record: RecordRow) => void;
  trashCount?: number;
  onOpenTrash?: () => void;
}
function expiryStatus(value: string, nowMs: number, pending: boolean) {
  const dateMs = parseCalendarDateMs(value);
  if (dateMs === null) return null;
  const days = Math.round((dateMs - nowMs) / 86400000);
  if (days < 0) return { tone: 'expired', label: pending ? 'Overdue' : 'Expired' };
  if (days === 0) return { tone: 'expiring', label: 'Today' };
  if (days <= 7) return { tone: 'expiring', label: pending ? 'Due soon' : 'Expiring' };
  return { tone: 'active', label: pending ? 'Upcoming' : 'Active' };
}
function RecordsView({
  type,
  records,
  search,
  onSearch,
  searchRef,
  onAdd,
  onEdit,
  onDelete,
  onMessage,
  hasElectronPdf = false,
  linkedPdfMap,
  onOpenRecordPdf,
  onLinkRecordPdf,
  onMatchFolderPdfs,
  matchingFolderPdfs = false,
  onReceivePayment,
  trashCount = 0,
  onOpenTrash,
}: RecordsViewProps) {
  const today = useLocalDay();
  const todayMs = useMemo(() => parseCalendarDateMs(today) ?? Date.now(), [today]);
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const win = useVirtualWindow({
    itemCount: records.length,
    estimatedRowHeight: 60,
    containerRef: tbodyRef,
    overscan: 16,
    threshold: 120,
    resetKey: type,
  });
  const visibleRecords = win.isVirtualized ? records.slice(win.startIndex, win.endIndex) : records;
  return (
    <div className="glass-record-workspace records-workspace">
      <div className="records-toolbar" data-tour-id="tour-record-toolbar">
        <h1 className="sr-only">{labels[type]}</h1>
        <SearchField
          inputRef={searchRef}
          value={search}
          onChange={onSearch}
          label={`Search ${SEARCH_LABELS[type] ?? 'client'} records`}
          placeholder={getRecordSearchPlaceholder(type)}
        />
        {hasElectronPdf && type === 'insurance' && onMatchFolderPdfs && (
          <button
            type="button"
            className="glass-button secondary"
            disabled={matchingFolderPdfs}
            onClick={onMatchFolderPdfs}
            title="Scan your linked year folder on this PC and match policy PDFs locally"
          >
            <FolderSearch size={15} />
            {matchingFolderPdfs ? 'Matching PDFs…' : 'Match PDFs'}
          </button>
        )}
        {onOpenTrash && trashCount > 0 && (
          <button
            type="button"
            className="glass-button secondary"
            onClick={onOpenTrash}
            title="View recently deleted records (30-day undo)"
          >
            <Trash2 size={15} />
            Trash ({trashCount})
          </button>
        )}
        <button type="button" className="glass-button primary" onClick={onAdd}>
          <Plus size={16} />
          New record
        </button>
      </div>
      <section className="glass-record-surface records-table-surface" aria-label={labels[type]}>
        <CategoryTransition value={type}>
          <div className="records-table-scroll" data-tour-id="tour-record-list">
            {!records.length ? (
              <EmptyState
                icon={<FileText size={30} strokeWidth={1.5} />}
                title={search ? 'No matching records' : 'No records yet'}
                description={
                  search
                    ? 'Try another name, vehicle number or phone number.'
                    : 'Add your first record using New record. Select a working year in Settings if needed.'
                }
              />
            ) : (
              <table className="records-table">
                <caption className="sr-only">{labels[type]} client records</caption>
                <thead>
                  <tr>
                    <th scope="col">Client</th>
                    <th scope="col">Vehicle</th>
                    <th scope="col">Phone</th>
                    <th scope="col">{type === 'pending' ? 'Due date' : 'Expiry'}</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody ref={tbodyRef} onScroll={win.onScroll}>
                  {win.topSpacerPx > 0 && (
                    <tr aria-hidden="true" className="records-virtual-spacer">
                      <td colSpan={5} style={{ height: win.topSpacerPx, padding: 0, border: 0 }} />
                    </tr>
                  )}
                  {visibleRecords.map((record) => {
                    const status = expiryStatus(record.expiryDate, todayMs, type === 'pending');
                    const linkedPdf = linkedPdfMap?.[record.id];
                    return (
                      <tr
                        key={record.id}
                        onClick={() => onEdit(record)}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          onDelete(record.id);
                        }}
                      >
                        <td>
                          <button
                            type="button"
                            className="record-client-open"
                            onClick={(event) => {
                              event.stopPropagation();
                              onEdit(record);
                            }}
                            aria-label={`Edit ${record.clientName}, ${record.vehicleNumber}`}
                          >
                            <strong>{record.clientName || '-'}</strong>
                            {type === 'insurance' && (
                              <div className="record-client-meta">
                                <small>{record.insuranceCompany?.trim() || '-'}</small>
                                {linkedPdf && (
                                  <span className="record-pdf-badge" title={`Linked local PDF: ${linkedPdf.fileName}`}>
                                    PDF
                                  </span>
                                )}
                              </div>
                            )}
                            {type !== 'insurance' && type !== 'pending' && linkedPdf && (
                              <div className="record-client-meta">
                                <span className="record-pdf-badge" title={`Linked local PDF: ${linkedPdf.fileName}`}>
                                  PDF
                                </span>
                              </div>
                            )}
                            {type === 'pending' && record.amount && (() => {
                              const summary = getPendingPaymentSummary(record.pendingSection);
                              return (
                                <small className="record-amount">
                                  ₹{record.amount}
                                  {summary.hasPartialHistory ? ` · ₹${formatRupeeDisplay(summary.paidTotal)} paid` : ''}
                                </small>
                              );
                            })()}
                          </button>
                        </td>
                        <td>
                          <span className="record-vehicle">{record.vehicleNumber}</span>
                        </td>
                        <td>
                          <span className="record-phone">{record.phoneNumber || '-'}</span>
                        </td>
                        <td>
                          <div className="record-expiry">
                            {status && <span className={'record-status ' + status.tone}>{status.label}</span>}
                            <time dateTime={record.expiryDate || undefined}>{record.expiryDate || '-'}</time>
                          </div>
                        </td>
                        <td>
                          <div className="record-table-actions" onClick={(event) => event.stopPropagation()}>
                            {type === 'pending' && onReceivePayment && (
                              <button
                                type="button"
                                className="glass-icon-action payment-receive"
                                title="Receive payment (જમા)"
                                aria-label={'Receive payment for ' + record.vehicleNumber}
                                onClick={() => onReceivePayment(record)}
                              >
                                <IndianRupee size={15} />
                              </button>
                            )}
                            {hasElectronPdf && type !== 'pending' && (
                              <button
                                type="button"
                                className={`glass-icon-action ${linkedPdf ? 'pdf-linked' : 'pdf-unlinked'}`}
                                title={linkedPdf ? `View policy PDF: ${linkedPdf.fileName}` : 'Link local PDF from this PC'}
                                aria-label={linkedPdf ? 'View PDF for ' + record.vehicleNumber : 'Link PDF for ' + record.vehicleNumber}
                                onClick={() => (linkedPdf ? onOpenRecordPdf?.(record) : onLinkRecordPdf?.(record))}
                              >
                                {linkedPdf ? <FileText size={15} /> : <Paperclip size={14} />}
                              </button>
                            )}
                            <button
                              type="button"
                              className="glass-icon-action blue"
                              title="Edit record"
                              aria-label={'Edit ' + record.vehicleNumber}
                              onClick={() => onEdit(record)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="glass-icon-action green whatsapp-round"
                              title="WhatsApp"
                              aria-label={'WhatsApp ' + record.clientName}
                              onClick={() => onMessage(record, 'whatsapp')}
                            >
                              <WhatsAppIcon className="h-[17px] w-[17px]" />
                            </button>
                            <button
                              type="button"
                              className="glass-icon-action blue"
                              title="SMS"
                              aria-label={'SMS ' + record.clientName}
                              onClick={() => onMessage(record, 'sms')}
                            >
                              <SmsIcon className="h-[17px] w-[17px]" />
                            </button>
                            <button
                              type="button"
                              className="glass-icon-action rose"
                              title="Delete record"
                              aria-label={'Delete ' + record.vehicleNumber}
                              onClick={() => onDelete(record.id)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {win.bottomSpacerPx > 0 && (
                    <tr aria-hidden="true" className="records-virtual-spacer">
                      <td colSpan={5} style={{ height: win.bottomSpacerPx, padding: 0, border: 0 }} />
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </CategoryTransition>
        <ScrollToTopButton
          containerRef={tbodyRef}
          targetSelector=".records-table tbody"
          bottomOffset={18}
          watchDep={type}
        />
      </section>
    </div>
  );
}

export default memo(RecordsView);

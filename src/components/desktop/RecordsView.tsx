import { useRef, type RefObject } from 'react';
import { Plus, FileText, Pencil, Trash2 } from 'lucide-react';
import { WhatsAppIcon, SmsIcon } from '../icons/MessagingIcons';
import { EmptyState } from './Glass';
import SearchField from './SearchField';
import CategoryTransition from './CategoryTransition';
import ScrollToTopButton from '../ScrollToTopButton';
import type { RecordType } from '../../types';
import { parseCalendarDate } from '../../utils/calendar';
import { useLocalDay } from '../../hooks/useLocalDay';
import '../../styles/record-table.css';

type RecordRow = {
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
};
const labels: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'PUC',
  fitness: 'Fitness',
  registration: 'Registration',
  pending: 'Pending payments',
};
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
}
function expiryStatus(value: string, today: string, pending: boolean) {
  const date = parseCalendarDate(value);
  const now = parseCalendarDate(today)!;
  if (!date) return null;
  const days = Math.round((date.getTime() - now.getTime()) / 86400000);
  if (days < 0) return { tone: 'expired', label: pending ? 'Overdue' : 'Expired' };
  if (days === 0) return { tone: 'expiring', label: 'Today' };
  if (days <= 7) return { tone: 'expiring', label: pending ? 'Due soon' : 'Expiring' };
  return { tone: 'active', label: pending ? 'Upcoming' : 'Active' };
}
export default function RecordsView({
  type,
  records,
  search,
  onSearch,
  searchRef,
  onAdd,
  onEdit,
  onDelete,
  onMessage,
}: RecordsViewProps) {
  const today = useLocalDay();
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  return (
    <div className="glass-record-workspace records-workspace">
      <div className="records-toolbar" data-tour-id="tour-record-toolbar">
        <h1 className="sr-only">{labels[type]}</h1>
        <SearchField
          inputRef={searchRef}
          value={search}
          onChange={onSearch}
          label="Search client records"
          placeholder="Search records…"
        />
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
                <tbody ref={tbodyRef}>
                  {records.map((record) => {
                    const status = expiryStatus(record.expiryDate, today, type === 'pending');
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
                            {type === 'insurance' && <small>{record.insuranceCompany?.trim() || '-'}</small>}
                            {type === 'pending' && record.amount && (
                              <small className="record-amount">₹{record.amount}</small>
                            )}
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

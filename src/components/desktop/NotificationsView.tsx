import SearchField from './SearchField';
import MobileNotificationTabs from '../mobile/MobileNotificationTabs';
import ScrollToTopButton from '../ScrollToTopButton';
import { memo, useDeferredValue, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Send, Trash2, AlertCircle, Bell, ExternalLink, Phone } from 'lucide-react';
import { CheckmarkCircle } from '../icons/Checkmark';
import { WhatsAppIcon, SmsIcon } from '../icons/MessagingIcons';
import type { NotificationListItem } from '../NotificationItem';
import type { SentReminderEntry } from '../../types';
import IosSelect from '../IosSelect';
import '../../styles/notifications.css';

type Bucket = { key: string; label: string; items: NotificationListItem[]; onClear: () => void };
type Group = { dateKey: string; label: string; items: SentReminderEntry[] };
interface Props {
  total: number;
  buckets: Bucket[];
  groups: Group[];
  hasHistory: boolean;
  viewMode: 'active' | 'sent';
  onViewMode: (value: 'active' | 'sent') => void;
  onOpen: (item: NotificationListItem) => void;
  onWhatsApp: (item: NotificationListItem) => void;
  onSms: (item: NotificationListItem) => void;
  onRemove: (item: NotificationListItem) => void;
  onClearAll: () => void;
  onClearSent: () => void;
  onClearDay: (day: string) => void;
  formatTime: (value: number) => string;
}
const categories = [
  ['all', 'All categories'],
  ['insurance', 'Insurance'],
  ['puc', 'PUC'],
  ['fitness', 'Fitness'],
  ['registration', 'Registration'],
  ['pending', 'Pending fees'],
];
const desktopNotifDateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dateLabel = (date: Date) => desktopNotifDateFormatter.format(date);
const matches = (query: string, fields: (string | undefined)[]) =>
  fields.join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

function Filter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[][];
}) {
  return (
    <div className="notification-filter">
      <IosSelect
        className="notification-filter-trigger"
        title={label}
        aria-label={label}
        value={value}
        onChange={onChange}
        options={options.map(([value, label]) => ({ value, label }))}
      />
    </div>
  );
}
function Section({
  label,
  count,
  onClear,
  children,
}: {
  label: string;
  count: number;
  onClear: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <section className="notification-section">
      <header>
        <button
          className="notification-section-toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronDown size={15} className={open ? '' : 'collapsed'} />
          <span>{label}</span>
          <small>{count}</small>
        </button>
        <button className="notification-clear" onClick={onClear} aria-label={'Clear entire section: ' + label}>
          Clear section
        </button>
      </header>
      <div
        id={id}
        className="notification-section-body"
        data-open={open}
        aria-hidden={!open}
        ref={(node) => {
          node?.toggleAttribute('inert', !open);
        }}
      >
        <div>{children}</div>
      </div>
    </section>
  );
}
function Empty({ history, filtered }: { history?: boolean; filtered: boolean }) {
  return (
    <div className="notification-empty">
      <CheckmarkCircle size={28} />
      <strong>{filtered ? 'No matching reminders' : history ? 'No sent reminders yet' : 'All caught up'}</strong>
      <p>
        {filtered
          ? 'Change the search or filters to see more.'
          : history
            ? 'Desktop and mobile activity appears here.'
            : 'Reminders appear as documents become due.'}
      </p>
    </div>
  );
}
function NotificationsView(p: Props) {
  const [dueQuery, setDueQuery] = useState('');
  const deferredDueQuery = useDeferredValue(dueQuery);
  const [dueType, setDueType] = useState('all');
  const [duePeriod, setDuePeriod] = useState('all');
  const [dueSort, setDueSort] = useState('earliest');
  const [sentQuery, setSentQuery] = useState('');
  const deferredSentQuery = useDeferredValue(sentQuery);
  const [sentType, setSentType] = useState('all');
  const [channel, setChannel] = useState('all');
  const [outcome, setOutcome] = useState('all');
  const [sentSort, setSentSort] = useState('newest');
  const dueListRef = useRef<HTMLDivElement>(null);
  const sentListRef = useRef<HTMLDivElement>(null);
  const buckets = useMemo(
    () =>
      p.buckets
        .filter((bucket) => duePeriod === 'all' || bucket.key === duePeriod)
        .map((bucket) => ({
          ...bucket,
          items: bucket.items
            .filter(
              (item) =>
                (dueType === 'all' || item.recordType === dueType) &&
                matches(deferredDueQuery, [
                  item.vehicleNumber,
                  item.clientName,
                  item.phoneNumber,
                  item.documentType,
                  item.notes,
                ]),
            )
            .sort((a, b) =>
              dueSort === 'name'
                ? a.clientName.localeCompare(b.clientName)
                : (a.daysUntilExpiry - b.daysUntilExpiry) * (dueSort === 'latest' ? -1 : 1),
            ),
        }))
        .filter((bucket) => bucket.items.length),
    [p.buckets, dueType, duePeriod, deferredDueQuery, dueSort],
  );
  const groups = useMemo(
    () =>
      p.groups
        .map((group) => ({
          ...group,
          items: group.items
            .filter(
              (item) =>
                (sentType === 'all' || item.recordType === sentType) &&
                (channel === 'all' || item.channel === channel) &&
                (outcome === 'all' ||
                  (outcome === 'failed'
                    ? item.deliveryStatus === 'failed_error'
                    : outcome === 'opened'
                      ? !item.deliveryStatus || item.deliveryStatus === 'opened'
                      : item.deliveryStatus === outcome)) &&
                matches(deferredSentQuery, [
                  item.vehicleNumber,
                  item.clientName,
                  item.phoneNumber,
                  item.documentType,
                  item.notes,
                ]),
            )
            .sort((a, b) =>
              sentSort === 'name'
                ? a.clientName.localeCompare(b.clientName)
                : (a.sentAt - b.sentAt) * (sentSort === 'oldest' ? 1 : -1),
            ),
        }))
        .filter((group) => group.items.length)
        .sort((a, b) => (Date.parse(a.dateKey) - Date.parse(b.dateKey)) * (sentSort === 'oldest' ? 1 : -1)),
    [p.groups, sentType, channel, outcome, deferredSentQuery, sentSort],
  );
  const dueCount = buckets.reduce((sum, group) => sum + group.items.length, 0);
  const sentCount = groups.reduce((sum, group) => sum + group.items.length, 0);
  return (
    <div className="notification-center">
      <header className="notification-heading" data-tour-id="tour-notifications-header">
        <h1>Notifications</h1>
        <span data-tour-id="tour-notifications-summary">{p.total} due</span>
      </header>
      <MobileNotificationTabs value={p.viewMode} onChange={p.onViewMode} />
      <div className="notification-panes" data-view={p.viewMode}>
        <section
          className="notification-pane notification-due"
          aria-label="Due notifications"
          data-tour-id="tour-notifications-list"
        >
          <header className="notification-pane-heading">
            <Bell size={18} />
            <h2>
              Due <small>{dueCount}</small>
            </h2>
            <button className="notification-clear" disabled={!p.total} onClick={p.onClearAll}>
              <Trash2 size={14} />
              Clear all
            </button>
          </header>
          <div className="notification-controls">
            <SearchField value={dueQuery} onChange={setDueQuery} label="Search due reminders" />
            <div className="notification-filters">
              <Filter label="Due category" value={dueType} onChange={setDueType} options={categories} />
              <Filter
                label="Due period"
                value={duePeriod}
                onChange={setDuePeriod}
                options={[['all', 'All due dates'], ...p.buckets.map((bucket) => [bucket.key, bucket.label])]}
              />
              <Filter
                label="Sort due reminders"
                value={dueSort}
                onChange={setDueSort}
                options={[
                  ['earliest', 'Earliest first'],
                  ['latest', 'Latest first'],
                  ['name', 'Client name'],
                ]}
              />
            </div>
          </div>
          <div ref={dueListRef} className="notification-list">
            {!buckets.length ? (
              <Empty filtered={p.total > 0} />
            ) : (
              buckets.map((bucket) => (
                <Section key={bucket.key} label={bucket.label} count={bucket.items.length} onClear={bucket.onClear}>
                  {bucket.items.map((item) => (
                    <article className="notification-row" key={item.id}>
                      <button className="notification-record" onClick={() => p.onOpen(item)}>
                        <span>
                          <strong>{item.vehicleNumber}</strong>
                          <small>{item.clientName}</small>
                        </span>
                        <span className="notification-record-meta">
                          <span>{item.documentType}</span>
                          <small>
                            {dateLabel(item.expiryDate)}
                            {item.amount ? ' · ₹' + item.amount : ''}
                          </small>
                        </span>
                        <ChevronRight size={14} />
                      </button>
                      <div className="notification-actions">
                        <button
                          className="green whatsapp-round"
                          disabled={!item.phoneNumber}
                          onClick={() => p.onWhatsApp(item)}
                          aria-label={'WhatsApp ' + item.clientName}
                        >
                          <WhatsAppIcon className="h-4 w-4" />
                        </button>
                        <button
                          className="blue"
                          disabled={!item.phoneNumber}
                          onClick={() => p.onSms(item)}
                          aria-label={'SMS ' + item.clientName}
                        >
                          <SmsIcon className="h-4 w-4" />
                        </button>
                        <button
                          className="rose"
                          onClick={() => p.onRemove(item)}
                          aria-label={'Dismiss ' + item.vehicleNumber}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </article>
                  ))}
                </Section>
              ))
            )}
          </div>
          <ScrollToTopButton containerRef={dueListRef} bottomOffset={18} watchDep={dueCount} />
        </section>
        <section
          className="notification-pane notification-sent"
          aria-label="Sent reminders"
          data-tour-id="tour-notifications-sent"
        >
          <header className="notification-pane-heading">
            <Send size={18} />
            <h2>
              Sent <small>{sentCount}</small>
            </h2>
            <button className="notification-clear" disabled={!p.hasHistory} onClick={p.onClearSent}>
              <Trash2 size={14} />
              Clear all
            </button>
          </header>
          <div className="notification-controls">
            <SearchField value={sentQuery} onChange={setSentQuery} label="Search sent reminders" />
            <div className="notification-filters">
              <Filter label="Sent category" value={sentType} onChange={setSentType} options={categories} />
              <Filter
                label="Message channel"
                value={channel}
                onChange={setChannel}
                options={[
                  ['all', 'All channels'],
                  ['whatsapp', 'WhatsApp'],
                  ['sms', 'SMS'],
                ]}
              />
              <Filter
                label="Delivery outcome"
                value={outcome}
                onChange={setOutcome}
                options={[
                  ['all', 'All outcomes'],
                  ['success', 'Sent'],
                  ['opened', 'Opened in app'],
                  ['failed', 'Failed'],
                  ['failed_no_whatsapp', 'Call needed'],
                ]}
              />
              <Filter
                label="Sort sent reminders"
                value={sentSort}
                onChange={setSentSort}
                options={[
                  ['newest', 'Newest first'],
                  ['oldest', 'Oldest first'],
                  ['name', 'Client name'],
                ]}
              />
            </div>
          </div>
          <div ref={sentListRef} className="notification-list">
            {!groups.length ? (
              <Empty history filtered={p.hasHistory} />
            ) : (
              groups.map((group) => (
                <Section
                  key={group.dateKey}
                  label={group.label}
                  count={group.items.length}
                  onClear={() => p.onClearDay(group.dateKey)}
                >
                  {group.items.map((item) => {
                    const failed = item.deliveryStatus === 'failed_error';
                    const callNeeded = item.deliveryStatus === 'failed_no_whatsapp';
                    const opened = !item.deliveryStatus || item.deliveryStatus === 'opened';
                    return (
                      <article className="notification-history" key={item.id}>
                        <span
                          className={
                            'notification-outcome ' + (failed ? 'rose' : callNeeded || opened ? 'blue' : 'green')
                          }
                        >
                          {callNeeded ? (
                            <Phone size={18} />
                          ) : failed ? (
                            <AlertCircle size={18} />
                          ) : opened ? (
                            <ExternalLink size={17} />
                          ) : (
                            <CheckmarkCircle size={19} />
                          )}
                        </span>
                        <div className="notification-history-identity">
                          <strong>{item.vehicleNumber}</strong>
                          <small>{item.clientName}</small>
                          <small>{item.channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}</small>
                          {item.notes && (
                            <small className="notification-history-note" title={item.notes}>
                              {item.notes}
                            </small>
                          )}
                        </div>
                        <div className="notification-record-meta">
                          <span>{item.documentType}</span>
                          <small>{dateLabel(new Date(item.expiryDateISO))}</small>
                          {item.amount && <small>₹{item.amount}</small>}
                        </div>
                        <div className="notification-history-status">
                          <time dateTime={new Date(item.sentAt).toISOString()}>{p.formatTime(item.sentAt)}</time>
                          <small className={failed ? 'failed' : ''}>
                            {callNeeded
                              ? 'Call needed · no WhatsApp'
                              : failed
                                ? item.deliveryUncertain
                                  ? 'Check delivery in WhatsApp'
                                  : 'Send failed'
                                : opened
                                  ? 'Opened in app · unconfirmed'
                                  : 'Sent successfully'}
                          </small>
                          {failed && item.deliveryError && (
                            <small title={item.deliveryError}>{item.deliveryError}</small>
                          )}
                          {callNeeded && item.phoneNumber && (
                            <a href={'tel:' + item.phoneNumber.replace(/\D/g, '')}>Call client</a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </Section>
              ))
            )}
          </div>
          <ScrollToTopButton containerRef={sentListRef} bottomOffset={18} watchDep={sentCount} />
        </section>
      </div>
    </div>
  );
}

export default memo(NotificationsView);

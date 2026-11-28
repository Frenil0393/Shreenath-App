import ModalBackdrop from '../ModalBackdrop';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Bell, X, Trash2 } from 'lucide-react';
import type { NotificationListItem } from '../NotificationItem';
import { WhatsAppIcon, SmsIcon } from '../icons/MessagingIcons';

interface Props {
  notification: NotificationListItem;
  onClose: () => void;
  onRemove: (item: NotificationListItem) => void;
  onWhatsApp: (item: NotificationListItem) => void;
  onMessage: (item: NotificationListItem) => void;
  closeSignal?: number;
}
export default function ReminderDetail({
  notification: n,
  onClose,
  onRemove,
  onWhatsApp,
  onMessage,
  closeSignal,
}: Props) {
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const lastSignal = useRef(closeSignal);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (lastSignal.current !== closeSignal) {
      lastSignal.current = closeSignal;
      closeRef.current();
    }
  }, [closeSignal]);
  useEffect(() => {
    const prior = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key === 'Tab') {
        const targets = panel.current?.querySelectorAll<HTMLElement>('button,a[href]');
        if (!targets?.length) return;
        const first = targets[0],
          last = targets[targets.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      prior?.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <ModalBackdrop className="glass-dialog-backdrop" onClick={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="glass-reminder-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <span className="glass-tile-icon">
            <Bell size={23} />
          </span>
          <div>
            <span className="glass-eyebrow">Client reminder</span>
            <h2 id={titleId}>{n.vehicleNumber}</h2>
          </div>
          <button className="glass-icon-action" aria-label="Close reminder" onClick={onClose}>
            <X size={19} />
          </button>
        </header>
        <div className="glass-reminder-body">
          <div className={'glass-reminder-banner ' + (n.daysUntilExpiry < 0 ? 'rose' : 'blue')}>
            {n.daysUntilExpiry < 0
              ? `Expired ${Math.abs(n.daysUntilExpiry)} days ago`
              : n.daysUntilExpiry === 0
                ? 'Expiring today'
                : `Expiring in ${n.daysUntilExpiry} days`}
          </div>
          <dl className="glass-detail-list">
            {[
              ['Client', n.clientName],
              ['Mobile', n.phoneNumber],
              ['Document', n.documentType],
              [
                'Expiry date',
                n.expiryDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
              ],
              ...(n.amount ? [['Pending amount', '₹' + n.amount]] : []),
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {n.notes && (
            <div className="glass-reminder-notes">
              <span className="glass-eyebrow">Client note</span>
              <p>{n.notes}</p>
            </div>
          )}
        </div>
        <footer>
          <div className="glass-form-actions">
            <button
              className="glass-button green"
              onClick={() => {
                onWhatsApp(n);
                onClose();
              }}
            >
              <WhatsAppIcon className="h-5 w-5" />
              Send WhatsApp
            </button>
            <button
              className="glass-button primary"
              onClick={() => {
                onMessage(n);
                onClose();
              }}
            >
              <SmsIcon className="h-5 w-5" />
              Send message
            </button>
          </div>
          <button className="glass-button danger-soft" onClick={() => onRemove(n)}>
            <Trash2 size={15} />
            Remove notification
          </button>
        </footer>
      </div>
    </ModalBackdrop>,
    document.body,
  );
}

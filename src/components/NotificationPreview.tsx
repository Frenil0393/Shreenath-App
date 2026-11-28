import { useEffect, useState } from 'react';
import NotificationPage from './NotificationPage';
import IosSelect from './IosSelect';
import { DEFAULT_TEMPLATES, type SentReminderEntry } from '../types';
import { createNotificationFixtures } from '../data/notificationFixtures';
import { dismissHandledReminders } from '../utils/reminderState';
import '../styles/notification-preview.css';

/** Mounted instead of App: no account, cloud sync, automation, or persistent storage hooks. */
export default function NotificationPreview() {
  const [initial] = useState(createNotificationFixtures);
  const [years, setYears] = useState(() => dismissHandledReminders(initial.years, initial.sent));
  const [sent, setSent] = useState(initial.sent);
  const [delivery, setDelivery] = useState<NonNullable<SentReminderEntry['deliveryStatus']>>('success');
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    setYears((previous) => dismissHandledReminders(previous, sent));
  }, [sent]);
  const exitUrl = new URL(window.location.href);
  exitUrl.searchParams.delete('notificationPreview');
  return (
    <div
      className="desktop-app notification-preview"
      onClickCapture={(event) => {
        const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
        if (link && /^(tel|sms|whatsapp):/i.test(link.href)) event.preventDefault();
      }}
    >
      <header className="notification-preview-toolbar">
        <div>
          <strong>Notification preview</strong>
          <small>120 sample records · 5 duplicate cases · Simulated sends only</small>
        </div>
        <IosSelect
          aria-label="Simulated WhatsApp result"
          title="Simulated WhatsApp result"
          value={delivery}
          onChange={(value) => setDelivery(value as typeof delivery)}
          options={[
            { value: 'success', label: 'Send succeeds' },
            { value: 'opened', label: 'Mobile handoff' },
            { value: 'failed_error', label: 'Connection failure' },
            { value: 'failed_no_whatsapp', label: 'No WhatsApp account' },
          ]}
        />
        <button
          className="glass-button"
          onClick={() => {
            const next = createNotificationFixtures();
            setYears(dismissHandledReminders(next.years, next.sent));
            setSent(next.sent);
            setGeneration((value) => value + 1);
          }}
        >
          Reset samples
        </button>
        <a className="glass-button" href={exitUrl.href}>
          Back to app
        </a>
      </header>
      <main>
        <NotificationPage
          key={generation}
          yearDataList={years}
          onUpdateYearData={setYears}
          templates={DEFAULT_TEMPLATES}
          signature={DEFAULT_TEMPLATES.signature}
          sentReminders={sent}
          onSetSentReminders={setSent}
          simulateDelivery={delivery}
        />
      </main>
    </div>
  );
}

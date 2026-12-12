import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import type { YearData, SentReminderEntry, RecordType } from '../../types';
import { notificationStatus } from '../../utils/notifications';
import { handledReminderKeys, reminderKey } from '../../utils/reminderState';
import { parseCalendarDate, localDateISO } from '../../utils/calendar';
import { useLocalDay } from '../../hooks/useLocalDay';

const native = () => Capacitor.isNativePlatform();
const changed = 'mobile-notification-permission';
const channelId = 'auto-expiry-reminders';
const preferenceKey = 'mobile-notification-choice';
const category = 'mobile-expiry-digest';
type Permission = 'checking' | 'granted' | 'denied' | 'prompt';
const labels: Record<RecordType, string> = { insurance: 'Insurance', puc: 'PUC', fitness: 'Fitness', registration: 'Registration', pending: 'Pending fees' };
let autoPromptedThisSession = false;

function openAndroidNotificationSettings(): boolean {
  const bridge = (window as unknown as { AndroidThemeBridge?: { openNotificationSettings?: () => void } }).AndroidThemeBridge;
  if (bridge?.openNotificationSettings) {
    bridge.openNotificationSettings();
    return true;
  }
  return false;
}

function usePermission() {
  const [permission, setPermission] = useState<Permission>('checking');
  useEffect(() => {
    if (!native()) return;
    let active = true;
    const refresh = () => { void LocalNotifications.checkPermissions().then(result => { if (active) setPermission(result.display === 'granted' ? 'granted' : result.display === 'denied' ? 'denied' : 'prompt'); }).catch(() => { if (active) setPermission('denied'); }); };
    refresh();
    window.addEventListener(changed, refresh);
    const listener = App.addListener('appStateChange', state => { if (state.isActive) refresh(); });
    return () => { active = false; window.removeEventListener(changed, refresh); void listener.then(handle => handle.remove()); };
  }, []);
  return permission;
}

export function MobileNotificationPermission({ inline = false }: { inline?: boolean }) {
  const permission = usePermission();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  // Launch the Android OS notification permission sheet directly in 1 step (no in-app pre-prompt dialog)
  useEffect(() => {
    if (inline || !native()) return;
    if (permission !== 'prompt' || autoPromptedThisSession) return;
    const saved = localStorage.getItem(preferenceKey);
    if (saved === 'enabled' || saved === 'prompted') return;

    autoPromptedThisSession = true;
    void LocalNotifications.requestPermissions()
      .then((result) => {
        localStorage.setItem(preferenceKey, result.display === 'granted' ? 'enabled' : 'prompted');
        window.dispatchEvent(new Event(changed));
      })
      .catch(() => {
        localStorage.setItem(preferenceKey, 'prompted');
      });
  }, [inline, permission]);

  const request = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if ((permission === 'denied' || permission === 'granted') && openAndroidNotificationSettings()) {
        return;
      }
      const result = await LocalNotifications.requestPermissions();
      if (result.display === 'granted') {
        localStorage.setItem(preferenceKey, 'enabled');
      } else {
        localStorage.setItem(preferenceKey, 'prompted');
        if (result.display === 'denied' && openAndroidNotificationSettings()) {
          return;
        }
        setMessage('Notifications are off. You can enable them in Android app settings.');
      }
      window.dispatchEvent(new Event(changed));
    } catch { setMessage('Unable to change permission. Open your device’s app notification settings.'); }
    finally { setBusy(false); }
  };
  if (!native()) return null;
  if (inline) return <div className="m-permission-row"><Bell size={20} /><div><strong>System notifications</strong><small>{permission === 'granted' ? 'Expiry summaries enabled' : permission === 'checking' ? 'Checking permission…' : 'Expiry summaries are off'}</small>{message && <small role="status">{message}</small>}</div><button className="glass-button" disabled={busy || permission === 'checking'} onClick={() => void request()}>{busy ? 'Opening…' : permission === 'granted' ? 'Manage' : 'Enable'}</button></div>;
  return null;
}

// OS-scheduled summaries run without leaving the web view or an interval alive.
// Updates are serialized so a stale cancellation cannot erase a newer schedule.
let scheduleQueue = Promise.resolve();
export default function MobileNotifications({ years, sent, leadDays = 7, onOpen }: { years: YearData[]; sent: SentReminderEntry[]; leadDays?: number; onOpen: () => void }) {
  const permission = usePermission();
  const day = useLocalDay();
  const open = useRef(onOpen);
  open.current = onOpen;
  const [resume, setResume] = useState(0);
  useEffect(() => {
    if (!native()) return;
    const action = LocalNotifications.addListener('localNotificationActionPerformed', event => {
      if (event.notification.extra?.autoCategory === category) open.current();
    });
    const state = App.addListener('appStateChange', event => { if (event.isActive) setResume(value => value + 1); });
    return () => { void action.then(handle => handle.remove()); void state.then(handle => handle.remove()); };
  }, []);
  useEffect(() => {
    if (!native() || permission !== 'granted') return;
    let stale = false;
    scheduleQueue = scheduleQueue.catch(() => {}).then(async () => {
      if (stale) return;
      const handled = handledReminderKeys(sent);
      const records = new Map<string, { type: RecordType; expiry: Date }>();
      for (const year of years) for (const record of year.records) for (const type of Object.keys(labels) as RecordType[]) {
        const detail = record[type];
        if (!detail || detail.notified) continue;
        const key = reminderKey(record.vehicleNumber, type, detail.expiryDate);
        const expiry = parseCalendarDate(detail.expiryDate);
        if (expiry && !handled.has(key)) records.set(key, { type, expiry });
      }
      const notifications: LocalNotificationSchema[] = [];
      const now = Date.now();
      for (let offset = 0; offset < 30; offset++) {
        const date = parseCalendarDate(day)!;
        date.setDate(date.getDate() + offset);
        date.setHours(9, 0, 0, 0);
        if (date.getTime() <= now) continue;
        const midnight = new Date(date); midnight.setHours(0, 0, 0, 0);
        const counts = new Map<RecordType, number>();
        for (const { type, expiry } of records.values()) {
          const days = Math.round((expiry.getTime() - midnight.getTime()) / 86400000);
          if (notificationStatus(type, days, leadDays)) counts.set(type, (counts.get(type) ?? 0) + 1);
        }
        const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
        if (!total) continue;
        notifications.push({ id: 720000 + offset, title: `${total} client reminder${total === 1 ? '' : 's'} to review`, body: [...counts].map(([type, count]) => `${labels[type]} ${count}`).join(' · '), schedule: { at: date }, channelId, extra: { autoCategory: category, day: localDateISO(date) } });
      }
      await LocalNotifications.createChannel({ id: channelId, name: 'Expiry reminders', description: 'Daily summaries of client renewals and pending fees', importance: 3, visibility: 0 });
      const pending = await LocalNotifications.getPending();
      if (stale) return;
      const previous = pending.notifications.filter(item => item.extra?.autoCategory === category || item.extra?.autoCategory === 'expiry-reminder');
      if (previous.length) await LocalNotifications.cancel({ notifications: previous.map(({ id }) => ({ id })) });
      if (!stale && notifications.length) await LocalNotifications.schedule({ notifications });
    }).catch(error => { console.warn('Unable to schedule mobile expiry summaries', error); });
    return () => { stale = true; };
  }, [years, sent, permission, day, resume, leadDays]);
  return <MobileNotificationPermission />;
}

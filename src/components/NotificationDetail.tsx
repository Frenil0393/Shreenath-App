import MobileReminderDetail from './mobile/MobileReminderDetail';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import ReminderDetail from './desktop/ReminderDetail';
import type { NotificationListItem } from './NotificationItem';
interface NotificationDetailProps {
  notification: NotificationListItem;
  onClose: () => void;
  onRemove: (notification: NotificationListItem) => void;
  onWhatsApp: (notification: NotificationListItem) => void;
  onMessage: (notification: NotificationListItem) => void;
  closeSignal?: number;
}

export function NotificationDetail(props: NotificationDetailProps) {
  const desktop = useDesktopLayout();
  return desktop ? <ReminderDetail {...props} /> : <MobileReminderDetail {...props} />;
}

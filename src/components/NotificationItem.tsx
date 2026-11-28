import { WhatsAppIcon } from './icons/MessagingIcons';
import { RecordType, NotificationStatus } from '../types';
import { ExpiryNotification } from '../utils/notifications';

export interface NotificationListItem {
  id: string;
  vehicleNumber: string;
  clientName: string;
  documentType: string;
  expiryDate: Date;
  status: NotificationStatus;
  daysUntilExpiry: number;
  phoneNumber: string;
  recordType: RecordType;
  amount?: string;
  notes?: string;
  source: ExpiryNotification;
}

interface NotificationItemProps {
  notification: NotificationListItem;
  onClick: () => void;
  onWhatsApp?: (notification: NotificationListItem) => void;
  onMessage?: (notification: NotificationListItem) => void;
  onRemove?: (notification: NotificationListItem) => void;
}

const STATUS_COLOR_MAP: Record<NotificationStatus, { light: string; dark: string }> = {
  expired: { light: '#FF3B30', dark: '#FF453A' },
  today: { light: '#FF9500', dark: '#FF9F0A' },
  tomorrow: { light: '#FFCC00', dark: '#FFD60A' },
  in2days: { light: '#007AFF', dark: '#0A84FF' },
  inweek: { light: '#34C759', dark: '#32D74B' },
};

const DEFAULT_STATUS_COLOR = { light: '#8E8E93', dark: '#98989D' };

const formatDate = (date: Date) =>
  date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });

const DocumentIcon = ({ color }: { color: string }) => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
    <path
      d="M11.5 1.5H5.5C4.67157 1.5 4 2.17157 4 3V17C4 17.8284 4.67157 18.5 5.5 18.5H14.5C15.3284 18.5 16 17.8284 16 17V6.5L11.5 1.5Z"
      fill={color}
      fillOpacity="0.15"
    />
    <path
      d="M11.5 1.5V5.5C11.5 6.05228 11.9477 6.5 12.5 6.5H16M11.5 1.5H5.5C4.67157 1.5 4 2.17157 4 3V17C4 17.8284 4.67157 18.5 5.5 18.5H14.5C15.3284 18.5 16 17.8284 16 17V6.5M11.5 1.5L16 6.5"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M7 11H13M7 14H13" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export function NotificationItem({ notification, onClick, onWhatsApp, onMessage, onRemove }: NotificationItemProps) {
  const isDark = typeof window !== 'undefined' ? document.documentElement.classList.contains('dark') : false;
  const palette = STATUS_COLOR_MAP[notification.status] ?? DEFAULT_STATUS_COLOR;
  const statusColor = isDark ? palette.dark : palette.light;
  const accentBackground = `${statusColor}15`;
  const amountColor = notification.status === 'expired' ? statusColor : '#FF3B30';

  return (
    <div className="relative">
      <div className="px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <div
            onClick={onClick}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 transition-opacity duration-150 active:opacity-60"
          >
            <div className="flex-shrink-0">
              <DocumentIcon color={statusColor} />
            </div>

            <div className="min-w-0 flex-1">
              <div className="mb-0.5 flex items-center gap-1.5">
                <span
                  className="inline-block flex-shrink-0 rounded-md px-2 py-0.5 text-[13px] uppercase dark:bg-opacity-20"
                  style={{
                    backgroundColor: accentBackground,
                    color: statusColor,
                    fontWeight: 600,
                    letterSpacing: '0.3px',
                  }}
                >
                  {notification.vehicleNumber}
                </span>
                <span
                  className="truncate text-[13px] text-gray-900 dark:text-white"
                  style={{ fontWeight: 500, letterSpacing: '-0.1px' }}
                >
                  {notification.clientName}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <p
                  className="truncate text-[13px] text-gray-600 dark:text-gray-400"
                  style={{ fontWeight: 400, letterSpacing: '-0.1px' }}
                >
                  {notification.documentType}
                </p>
                <span className="text-[11px] text-gray-400 dark:text-gray-600">•</span>
                <span
                  className="flex-shrink-0 text-[12px] text-gray-500 dark:text-gray-500"
                  style={{ fontWeight: 400 }}
                >
                  {formatDate(notification.expiryDate)}
                </span>
                {notification.amount && (
                  <>
                    <span className="text-[11px] text-gray-400 dark:text-gray-600">•</span>
                    <span className="flex-shrink-0 text-[12px]" style={{ fontWeight: 600, color: amountColor }}>
                      ₹{notification.amount}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-shrink-0 items-center gap-2">
            <button
              onClick={(event) => {
                event.stopPropagation();
                onWhatsApp?.(notification);
              }}
              className="whatsapp-round flex h-9 w-9 items-center justify-center rounded-full bg-[#32C748]/10 transition-all duration-150 ease-out active:scale-90 active:bg-[#32C748]/25 dark:bg-[#32C748]/20 dark:active:bg-[#32C748]/30"
            >
              <WhatsAppIcon className="h-[18px] w-[18px]" />
            </button>

            <button
              onClick={(event) => {
                event.stopPropagation();
                onMessage?.(notification);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#3684F6]/10 transition-all duration-150 ease-out active:scale-90 active:bg-[#3684F6]/25 dark:bg-[#3684F6]/20 dark:active:bg-[#3684F6]/30"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                className="pointer-events-none"
                stroke={isDark ? '#3684F6' : '#3684F6'}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
              </svg>
            </button>

            <button
              onClick={(event) => {
                event.stopPropagation();
                onRemove?.(notification);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FF3B30]/10 transition-all duration-150 ease-out active:scale-90 active:bg-[#FF3B30]/25 dark:bg-[#FF453A]/20 dark:active:bg-[#FF453A]/30"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                className="pointer-events-none"
                stroke={isDark ? '#FF453A' : '#FF3B30'}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

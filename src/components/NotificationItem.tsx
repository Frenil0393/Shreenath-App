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
    <path d="M11.5 1.5H5.5C4.67157 1.5 4 2.17157 4 3V17C4 17.8284 4.67157 18.5 5.5 18.5H14.5C15.3284 18.5 16 17.8284 16 17V6.5L11.5 1.5Z" fill={color} fillOpacity="0.15" />
    <path d="M11.5 1.5V5.5C11.5 6.05228 11.9477 6.5 12.5 6.5H16M11.5 1.5H5.5C4.67157 1.5 4 2.17157 4 3V17C4 17.8284 4.67157 18.5 5.5 18.5H14.5C15.3284 18.5 16 17.8284 16 17V6.5M11.5 1.5L16 6.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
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
                    <span
                      className="flex-shrink-0 text-[12px]"
                      style={{ fontWeight: 600, color: amountColor }}
                    >
                      ₹{notification.amount}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-shrink-0 items-center gap-2">
            <button
              onClick={event => {
                event.stopPropagation();
                onWhatsApp?.(notification);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#32C748]/10 transition-all duration-150 ease-out active:scale-90 active:bg-[#32C748]/25 dark:bg-[#32C748]/20 dark:active:bg-[#32C748]/30"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="pointer-events-none">
                <path
                  d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"
                  fill="#32C748"
                />
              </svg>
            </button>

            <button
              onClick={event => {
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
              onClick={event => {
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

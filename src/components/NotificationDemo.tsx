import React from 'react';
import { motion } from 'motion/react';
import { Bell, Calendar, CheckCircle } from 'lucide-react';
import { YearData } from '../types';
import { useNotifications } from '../hooks/useNotifications';
// TabSelector removed from demo (moved to NotificationPage)

interface NotificationDemoProps {
  yearDataList: YearData[];
}

/**
 * Demo component to showcase notification scheduling features
 * Can be added to Settings or as a separate page
 */
const NotificationDemo: React.FC<NotificationDemoProps> = ({ yearDataList }) => {
  const {
    scheduledNotifications,
    todaysNotifications,
    upcomingNotifications,
    showTodaysNotifications,
    requestPermission,
  } = useNotifications(yearDataList);

  const handleTestNotification = async () => {
    const hasPermission = await requestPermission();
    if (hasPermission) {
      await showTodaysNotifications();
    } else {
      alert('Please enable notifications in your browser settings');
    }
  };

  return (
    <div className="space-y-6">
      <section className="ios-card space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-ios-blue/10 dark:bg-ios-blue/20">
            <Bell className="h-5 w-5 text-ios-blue dark:text-[#0A84FF]" />
          </div>
          <div className="flex-1">
            <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
              Notification Settings
            </h2>
            <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
              Get reminded about expiring documents
            </p>
          </div>
        </div>

        {/* header actions */}

        <div className="grid gap-4">
          {/* Statistics */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-ios-gray-50 p-4 dark:bg-[#1c1c1e]">
              <div className="text-[28px] font-semibold text-ios-blue dark:text-[#0A84FF]">
                {scheduledNotifications.length}
              </div>
              <div className="mt-1 text-[13px] text-ios-gray-500 dark:text-ios-gray-400">
                Scheduled
              </div>
            </div>
            <div className="rounded-xl bg-ios-gray-50 p-4 dark:bg-[#1c1c1e]">
              <div className="text-[28px] font-semibold text-ios-orange dark:text-[#FF9F0A]">
                {todaysNotifications.length}
              </div>
              <div className="mt-1 text-[13px] text-ios-gray-500 dark:text-ios-gray-400">
                Today
              </div>
            </div>
            <div className="rounded-xl bg-ios-gray-50 p-4 dark:bg-[#1c1c1e]">
              <div className="text-[28px] font-semibold text-ios-green dark:text-[#32D74B]">
                {upcomingNotifications.length}
              </div>
              <div className="mt-1 text-[13px] text-ios-gray-500 dark:text-ios-gray-400">
                This Week
              </div>
            </div>
          </div>

          {/* Test Notification Button */}
          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={handleTestNotification}
            className="ios-btn-primary flex items-center justify-center gap-2"
          >
            <Bell className="h-4 w-4" />
            Test Notifications
          </motion.button>
        </div>
      </section>

      {/* Upcoming Notifications Preview */}
      {upcomingNotifications.length > 0 && (
        <section className="ios-card space-y-4">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-ios-blue dark:text-[#0A84FF]" />
            <h3 className="text-[17px] font-semibold text-ios-gray-900 dark:text-white">
              Upcoming Notifications
            </h3>
          </div>

          <div className="space-y-2">
            {upcomingNotifications.slice(0, 5).map((notification) => {
              const daysAway = Math.ceil(
                (notification.scheduledDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
              );
              
              return (
                <motion.div
                  key={notification.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-start gap-3 rounded-xl bg-ios-gray-50 p-3 dark:bg-[#1c1c1e]"
                >
                  <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-ios-green dark:text-[#32D74B]" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-medium text-ios-gray-900 dark:text-white">
                      {notification.vehicleNumber}
                    </div>
                    <div className="mt-0.5 text-[13px] text-ios-gray-500 dark:text-ios-gray-400">
                      {notification.title}
                    </div>
                    <div className="mt-1 text-[12px] text-ios-blue dark:text-[#0A84FF]">
                      {daysAway === 0 ? 'Today' : daysAway === 1 ? 'Tomorrow' : `In ${daysAway} days`}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      )}

      {/* How It Works */}
      <section className="ios-card space-y-3">
        <h3 className="text-[17px] font-semibold text-ios-gray-900 dark:text-white">
          How It Works
        </h3>
        <div className="space-y-2 text-[15px] text-ios-gray-600 dark:text-ios-gray-400">
          <p>📅 Notifications are scheduled automatically at:</p>
          <ul className="ml-4 space-y-1">
            <li>• 30 days before expiry</li>
            <li>• 15 days before expiry</li>
            <li>• 7 days before expiry</li>
            <li>• 3 days before expiry</li>
            <li>• 1 day before expiry</li>
            <li>• On expiry date</li>
          </ul>
          <p className="mt-3 text-[13px]">
            💡 <strong>Tip:</strong> Make sure to enable notifications in your browser settings to receive alerts.
          </p>
        </div>
      </section>
    </div>
  );
};

export default NotificationDemo;

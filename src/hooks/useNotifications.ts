import { useEffect, useMemo, useCallback } from 'react';
import { YearData } from '../types';
import { 
  scheduleNotifications, 
  getTodaysNotifications, 
  requestNotificationPermission,
  showNotification,
} from '../utils/notifications';

/**
 * Custom hook for managing notifications
 */
export const useNotifications = (yearDataList: YearData[]) => {
  // Compute scheduled notifications
  const scheduledNotifications = useMemo(() => {
    return scheduleNotifications(yearDataList);
  }, [yearDataList]);

  // Get today's notifications
  const todaysNotifications = useMemo(() => {
    return getTodaysNotifications(scheduledNotifications);
  }, [scheduledNotifications]);

  // Request notification permissions on mount
  useEffect(() => {
    const setupNotifications = async () => {
      try {
        await requestNotificationPermission();
      } catch (error) {
        console.error('Failed to request notification permission:', error);
      }
    };

    setupNotifications();
  }, []);

  // Show today's notifications (can be called manually or on specific events)
  const showTodaysNotifications = useCallback(async () => {
    for (const notification of todaysNotifications) {
      try {
        await showNotification(notification.title, notification.body);
      } catch (error) {
        console.error('Failed to show notification:', error);
      }
    }
  }, [todaysNotifications]);

  // Get upcoming notifications (next 7 days)
  const upcomingNotifications = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const nextWeek = new Date(today);
    nextWeek.setDate(nextWeek.getDate() + 7);

    return scheduledNotifications.filter(notification => {
      const schedDate = new Date(notification.scheduledDate);
      schedDate.setHours(0, 0, 0, 0);
      return schedDate >= today && schedDate <= nextWeek;
    });
  }, [scheduledNotifications]);

  return {
    scheduledNotifications,
    todaysNotifications,
    upcomingNotifications,
    showTodaysNotifications,
    requestPermission: requestNotificationPermission,
  };
};

import { useEffect, useState } from 'react';
import { localDateISO } from '../utils/calendar';

/** Keep expiry labels current across midnight and when returning to the app. */
export function useLocalDay() {
  const [today, setToday] = useState(() => localDateISO(new Date()));
  useEffect(() => {
    const refresh = () => setToday(localDateISO(new Date()));
    const timer = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}

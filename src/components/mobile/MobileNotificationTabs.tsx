import { useId } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { mobileSpring } from '../../utils/motion';

export default function MobileNotificationTabs({ value, onChange }: { value: 'active' | 'sent'; onChange: (value: 'active' | 'sent') => void }) {
  const id = useId();
  const reduced = useReducedMotion();
  return <LayoutGroup id={id}><div className="notification-mobile-tabs m-notification-tabs" role="group" aria-label="Notification view">
    {(['active', 'sent'] as const).map(mode => <button key={mode} type="button" data-motion-press aria-pressed={value === mode} onClick={() => onChange(mode)}>
      {value === mode && <motion.span className="m-notification-selection" layoutId="notification-selection" transition={reduced ? { duration: 0 } : mobileSpring} />}
      <span>{mode === 'active' ? 'Due Reminder' : 'Sent Message'}</span>
    </button>)}
  </div></LayoutGroup>;
}

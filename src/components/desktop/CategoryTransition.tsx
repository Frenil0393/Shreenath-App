import type { ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { useDesktopLayout } from '../../hooks/useDesktopLayout';
import { mobilePageMotion, pageMotion } from '../../utils/motion';

function Panel({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  const desktop = useDesktopLayout();
  const reduced = useReducedMotion();
  return (
    <motion.div
      {...pageMotion}
      {...(!desktop ? mobilePageMotion(reduced) : {})}
      className="category-panel"
      aria-hidden={!present}
      ref={(node) => {
        node?.toggleAttribute('inert', !present);
      }}
      style={{ pointerEvents: present ? 'auto' : 'none' }}
    >
      {children}
    </motion.div>
  );
}

export default function CategoryTransition({ value, children }: { value: string; children: ReactNode }) {
  const desktop = useDesktopLayout();
  return (
    <div className="category-transition">
      <AnimatePresence initial={false} mode={desktop ? 'wait' : 'sync'}>
        <Panel key={value}>{children}</Panel>
      </AnimatePresence>
    </div>
  );
}

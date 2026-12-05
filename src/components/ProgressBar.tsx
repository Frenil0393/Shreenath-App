import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface Props {
  label: string;
  value?: number;
  max?: number;
  className?: string;
}

export default function ProgressBar({ label, value, max = 100, className = '' }: Props) {
  const known = value !== undefined && Number.isFinite(value) && max > 0;
  const progress = known ? Math.min(max, Math.max(0, value!)) : undefined;
  return (
    <div
      className={`apple-progress ${className}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? max : undefined}
      aria-valuenow={progress}
      data-indeterminate={!known}
    >
      <span style={known ? { transform: `scaleX(${progress! / max})` } : undefined} />
    </div>
  );
}

export function CollapsibleProgress({
  show,
  label,
  className = '',
  barClassName = '',
  marginTop = 0,
  marginBottom = 0,
}: {
  show: boolean;
  label: string;
  className?: string;
  barClassName?: string;
  marginTop?: number;
  marginBottom?: number;
}) {
  const reducedMotion = useReducedMotion();
  const ease = [0.32, 0.72, 0, 1] as const;

  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key="apple-collapsible-progress"
          className={className}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, marginTop: 0, marginBottom: 0 }}
          animate={{ opacity: 1, height: 'auto', marginTop, marginBottom }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, marginTop: 0, marginBottom: 0 }}
          transition={
            reducedMotion
              ? { duration: 0.01 }
              : {
                  height: { duration: 0.24, ease },
                  marginTop: { duration: 0.24, ease },
                  marginBottom: { duration: 0.24, ease },
                  opacity: { duration: 0.18, ease },
                }
          }
          style={{ overflow: 'hidden' }}
        >
          <ProgressBar className={barClassName} label={label} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

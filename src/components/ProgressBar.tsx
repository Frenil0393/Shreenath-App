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

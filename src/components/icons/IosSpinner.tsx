interface IosSpinnerProps {
  size?: number | string;
  color?: string;
  className?: string;
  'aria-label'?: string;
}

/**
 * Iconic Apple iOS Activity Indicator (UIActivityIndicatorView)
 * Renders the authentic 8-spoke circular grey Apple loading wheel with discrete stepped rotation.
 */
export default function IosSpinner({
  size = 20,
  color = 'var(--ios-spinner-grey, #8e8e93)',
  className = '',
  'aria-label': ariaLabel = 'Loading',
}: IosSpinnerProps) {
  const pixelSize = typeof size === 'number' ? `${size}px` : size;

  return (
    <svg
      role="status"
      aria-label={ariaLabel}
      className={`ios-activity-indicator inline-block shrink-0 ${className}`}
      style={{
        width: pixelSize,
        height: pixelSize,
      }}
      viewBox="0 0 24 24"
      fill={color}
      aria-hidden={ariaLabel ? undefined : true}
    >
      {/* 8 authentic iOS pill spokes with graded opacity */}
      <rect x="10.75" y="1.5" width="2.5" height="5.5" rx="1.25" opacity="1.0" />
      <rect x="10.75" y="1.5" width="2.5" height="5.5" rx="1.25" transform="rotate(45 12 12)" opacity="0.875" />
      <rect x="10.75" y="1.5" width="2.5" height="5.5" rx="1.25" transform="rotate(90 12 12)" opacity="0.75" />
      <rect x="10.75" y="1.5" width="2.5" height="5.5" rx="1.25" transform="rotate(135 12 12)" opacity="0.625" />
      <rect x="10.75" y="1.5" width="2.5" height="5.5" rx="1.25" transform="rotate(180 12 12)" opacity="0.5" />
      <rect x="10.75" y="1.5" width="2.5" height="5.5" rx="1.25" transform="rotate(225 12 12)" opacity="0.375" />
      <rect x="10.75" y="1.5" width="2.5" height="5.5" rx="1.25" transform="rotate(270 12 12)" opacity="0.25" />
      <rect x="10.75" y="1.5" width="2.5" height="5.5" rx="1.25" transform="rotate(315 12 12)" opacity="0.125" />
    </svg>
  );
}

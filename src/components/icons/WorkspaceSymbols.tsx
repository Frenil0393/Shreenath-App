import { useId, type SVGProps } from 'react';
import { checkmarkPath } from '../../../shared/checkmark';

type Props = SVGProps<SVGSVGElement> & { size?: number | string };

export function CarSymbol({ size = 24, ...props }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="m5.1 9.5 1.35-4.1A2 2 0 0 1 8.35 4h7.3a2 2 0 0 1 1.9 1.4l1.35 4.1" />
      <path
        d="M6.1 9.4h11.8c1.6 0 2.6 1.1 2.6 2.7v3.8c0 .9-.6 1.6-1.5 1.6H5c-.9 0-1.5-.7-1.5-1.6v-3.8c0-1.6 1-2.7 2.6-2.7Z"
        fill="currentColor"
        fillOpacity={0.08}
      />
      <path d="M5.4 17.5V20m13.2-2.5V20M3 8.7l2 .8m16-.8-2 .8M9.6 14.8h4.8" />
      <rect x="5.8" y="12.3" width="2.9" height="1.6" rx=".8" fill="currentColor" stroke="none" />
      <rect x="15.3" y="12.3" width="2.9" height="1.6" rx=".8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function CheckedSquareSymbol({ size = 24, ...props }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <rect x="3" y="3" width="18" height="18" rx="5" fill="currentColor" fillOpacity={0.08} />
      <path d={checkmarkPath} />
    </svg>
  );
}

export function WarningTriangleSymbol({ size = 16, ...props }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.29 3.86a1.98 1.98 0 0 1 3.42 0l7.52 12.96a1.98 1.98 0 0 1-1.71 2.98H4.48a1.98 1.98 0 0 1-1.71-2.98L10.29 3.86ZM11.05 9.2a.95.95 0 0 1 1.9 0v3.5a.95.95 0 0 1-1.9 0V9.2ZM12 14.8a1.05 1.05 0 1 0 0 2.1 1.05 1.05 0 0 0 0-2.1Z"
      />
    </svg>
  );
}

export function PhoneCallSymbol({ size = 16, ...props }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M6.62 3.5h2.48a1.55 1.55 0 0 1 1.52 1.24l.52 2.58a1.55 1.55 0 0 1-.44 1.42l-1.48 1.48a12.8 12.8 0 0 0 4.56 4.56l1.48-1.48a1.55 1.55 0 0 1 1.42-.44l2.58.52a1.55 1.55 0 0 1 1.24 1.52v2.48a1.85 1.85 0 0 1-2.01 1.84A16.5 16.5 0 0 1 4.78 5.51 1.85 1.85 0 0 1 6.62 3.5Z" />
    </svg>
  );
}

export function CheckCircleSymbol({ size = 16, ...props }: Props) {
  const maskId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <defs>
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <path
            d="m8.6 12.25 2.25 2.3 4.6-4.9"
            stroke="black"
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      </defs>
      <circle cx="12" cy="12" r="9.5" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

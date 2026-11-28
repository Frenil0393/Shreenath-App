import type { SVGProps } from 'react';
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

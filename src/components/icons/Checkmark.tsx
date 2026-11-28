import type { SVGProps } from 'react';
import { checkmarkPath, checkmarkCirclePath, checkmarkCircleTickPath } from '../../../shared/checkmark';

export interface CheckmarkProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
  circled?: boolean;
}

export default function Checkmark({ size = 20, circled = false, strokeWidth = 1.65, ...props }: CheckmarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {circled && <path d={checkmarkCirclePath} />}
      <path d={circled ? checkmarkCircleTickPath : checkmarkPath} />
    </svg>
  );
}

export function CheckmarkCircle(props: CheckmarkProps) {
  return <Checkmark {...props} circled />;
}

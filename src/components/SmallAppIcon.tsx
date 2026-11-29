import SmallDarkOnLight from '../../App Icon/Small PC - Dark.png';
import SmallLightOnDark from '../../App Icon/Small PC - Light.png';

interface SmallAppIconProps {
  alt?: string;
  className?: string;
}

/**
 * Renders the compact monochrome brand silhouette matched to light/dark theme.
 */
export function SmallAppIcon({ alt = '', className = '' }: SmallAppIconProps) {
  return (
    <>
      <img
        src={SmallDarkOnLight}
        alt={alt}
        className={`small-app-icon-light ${className}`.trim()}
        draggable={false}
      />
      <img
        src={SmallLightOnDark}
        alt={alt}
        className={`small-app-icon-dark ${className}`.trim()}
        draggable={false}
      />
    </>
  );
}

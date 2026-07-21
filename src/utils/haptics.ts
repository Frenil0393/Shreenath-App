import { ImpactStyle } from '@capacitor/haptics';

// Web-compatible haptics stubs
export { ImpactStyle };

export const triggerSoftHaptic = async (style: ImpactStyle = ImpactStyle.Light) => {
  // Reference style so compilers know it's intentional even though we no-op on web.
  switch (style) {
    case ImpactStyle.Heavy:
    case ImpactStyle.Medium:
    case ImpactStyle.Light:
    default:
      break;
  }
  return Promise.resolve();
};

export const triggerSelectionHaptic = async () => {
  // No-op for web
  return Promise.resolve();
};

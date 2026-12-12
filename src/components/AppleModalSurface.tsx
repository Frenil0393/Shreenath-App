import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { motion, useDragControls } from 'motion/react';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import { useModalScrollLock } from '../hooks/useModalScrollLock';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useDraggableSheetPresence } from '../hooks/useSyncedOverlay';

interface AppleModalSurfaceProps {
  children: (helpers: { onHeaderPointerDown: (event: ReactPointerEvent<HTMLElement>) => void }) => ReactNode;
  onClose: () => void;
  dismissible?: boolean;
  zIndexClass?: string;
  containerClassName?: string;
  panelClassName?: string;
  panelStyle?: React.CSSProperties;
  ariaLabel?: string;
}

/**
 * Shared cross-platform modal surface with subtle scrim blur (2.5px),
 * interruptible spring curves, and mobile 1:1 vertical drag-to-dismiss.
 */
export default function AppleModalSurface({
  children,
  onClose,
  dismissible = true,
  zIndexClass = 'z-[140]',
  containerClassName = 'p-3 sm:p-4',
  panelClassName = '',
  panelStyle,
  ariaLabel,
}: AppleModalSurfaceProps) {
  const isDesktop = useDesktopLayout();
  const layerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dragControls = useDragControls();

  useEffect(() => {
    if (!dismissible) return;
    const isTopOverlay = () => {
      if (document.querySelector('.anchored-popover, .m-calendar-dialog[data-state="open"], [role="alertdialog"]')) {
        return false;
      }
      const layers = document.querySelectorAll('[data-mobile-overlay="true"], .modal-layer[data-state="open"]');
      return layers.length === 0 || layers[layers.length - 1] === layerRef.current;
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isTopOverlay()) {
        event.stopImmediatePropagation();
        closeRef.current();
      }
    };
    const handleDismissOverlay = (event: Event) => {
      if (!isTopOverlay()) return;
      event.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', handleKey, true);
    window.addEventListener('mobile-dismiss-overlay', handleDismissOverlay);
    return () => {
      document.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('mobile-dismiss-overlay', handleDismissOverlay);
    };
  }, [dismissible]);

  const {
    present,
    reduced,
    offset: y,
    scale,
    opacity,
    scrimStyle,
    handleDragStart,
    handleDragEnd,
  } = useDraggableSheetPresence({
    axis: 'y',
    onClose,
    dismissible,
    dismissRange: 240,
    distanceThreshold: 68,
    velocityThreshold: 260,
    projectionThreshold: 110,
    enterOffset: isDesktop ? 12 : 22,
    exitOffset: isDesktop ? 10 : 20,
    enterScale: 0.955,
    exitScale: 0.955,
  });

  const dragAllowedMobile = !isDesktop && dismissible && !reduced;
  const canDragMobile = dragAllowedMobile && present;

  useModalScrollLock(present);
  useDialogFocus(present, panelRef);

  const onHeaderPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!canDragMobile) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="button"]')) return;
    dragControls.start(event);
  };

  return (
    <div
      ref={layerRef}
      className={`modal-layer fixed inset-0 ${zIndexClass} flex items-center justify-center ${containerClassName}`}
      data-state={present ? 'open' : 'closing'}
      data-mobile-overlay={!isDesktop ? 'true' : undefined}
      style={{ pointerEvents: present ? 'auto' : 'none' }}
    >
      <motion.div
        className="modal-scrim"
        aria-hidden="true"
        style={{ ...scrimStyle, pointerEvents: present ? 'auto' : 'none' }}
        onClick={dismissible && present ? onClose : undefined}
      />

      <motion.div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className={`relative z-[1] ${panelClassName}`}
        style={{
          ...panelStyle,
          y,
          scale,
          opacity,
          transformOrigin: 'center center',
          pointerEvents: present ? 'auto' : 'none',
        }}
        drag={dragAllowedMobile ? 'y' : false}
        dragControls={dragControls}
        dragListener={false}
        dragDirectionLock
        dragMomentum={false}
        dragConstraints={{ top: 0, bottom: 900 }}
        dragElastic={{ top: 0.04, bottom: 0.18 }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onClick={(e) => e.stopPropagation()}
      >
        {canDragMobile && (
          <div
            className="m-sheet-drag-handle"
            aria-hidden="true"
            onPointerDown={(event) => dragControls.start(event)}
          >
            <span />
          </div>
        )}
        {children({ onHeaderPointerDown })}
      </motion.div>
    </div>
  );
}

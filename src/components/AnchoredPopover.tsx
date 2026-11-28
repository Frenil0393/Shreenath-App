import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { APPLE_IOS_EASE } from '../utils/motion';
import '../styles/popover.css';

interface Props {
  open: boolean;
  anchor: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  label: string;
  width?: number;
  className?: string;
  children: ReactNode;
}

function PopoverSurface({ anchor, onClose, label, width, className = '', children }: Omit<Props, 'open'>) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const [position, setPosition] = useState({ left: 0, top: 0, width: 240, maxHeight: 400, above: false, ready: false });
  const placementRef = useRef<{
    above: boolean;
    rectTop: number;
    rectBottom: number;
    topEdge: number;
    bottomEdge: number;
  } | null>(null);

  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    if (!present && element.contains(document.activeElement)) anchor.current?.focus({ preventScroll: true });
    element.toggleAttribute('inert', !present);
  }, [present, anchor]);

  useLayoutEffect(() => {
    const element = panel.current;
    const trigger = anchor.current;
    if (!element || !trigger) return;
    let frame = 0;
    let settleTimer = 0;
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:fixed;inset:0;visibility:hidden;pointer-events:none;z-index:-1;' +
      'padding-top:max(var(--m-safe-top,0px),var(--native-safe-top,0px),env(safe-area-inset-top,0px));' +
      'padding-right:env(safe-area-inset-right,0px);' +
      'padding-bottom:max(var(--m-safe-bottom,0px),var(--native-safe-bottom,0px),env(safe-area-inset-bottom,0px));' +
      'padding-left:env(safe-area-inset-left,0px);';
    document.body.appendChild(probe);

    const keepTriggerVisible = (topEdge: number, bottomEdge: number) => {
      const scrollContainer = trigger.closest<HTMLElement>('.m-editor-scroll');
      if (!scrollContainer) return;
      const scRect = scrollContainer.getBoundingClientRect();
      const tRect = trigger.getBoundingClientRect();
      const visTop = Math.max(scRect.top, topEdge);
      const visBottom = Math.min(scRect.bottom, bottomEdge);
      if (visBottom - visTop < tRect.height + 8) return;
      if (tRect.bottom > visBottom - 6) {
        scrollContainer.scrollTop += tRect.bottom - (visBottom - 6);
      } else if (tRect.top < visTop + 6) {
        scrollContainer.scrollTop -= visTop + 6 - tRect.top;
      }
    };

    const place = (realignTrigger = false) => {
      const safe = getComputedStyle(probe);
      const safeTop = parseFloat(safe.paddingTop) || 0;
      const safeRight = parseFloat(safe.paddingRight) || 0;
      const safeBottom = parseFloat(safe.paddingBottom) || 0;
      const safeLeft = parseFloat(safe.paddingLeft) || 0;

      const viewport = window.visualViewport;
      const vvLeft = viewport?.offsetLeft ?? 0;
      const vvTop = viewport?.offsetTop ?? 0;
      const vvWidth = viewport?.width ?? window.innerWidth;
      const nativeKb = !viewport
        ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--native-keyboard-height')) || 0
        : 0;
      const vvHeight = viewport ? viewport.height : Math.max(120, window.innerHeight - nativeKb);

      const isMobile = window.matchMedia('(max-width: 1023px)').matches;
      const isNative = Boolean(Capacitor?.isNativePlatform?.());
      const inMobileDialog = Boolean(trigger.closest('.m-dialog-layer'));

      // Keep popovers strictly below the mobile OS status bar / cutout and modal top rim.
      const topClearance = isMobile
        ? Math.max(safeTop > 0 ? safeTop + 14 : isNative ? 44 : 8, inMobileDialog ? Math.max(56, safeTop + 16) : 0)
        : 8;

      const leftEdge = vvLeft + (safeLeft > 0 ? safeLeft + 8 : 8);
      const topEdge = vvTop + topClearance;
      const rightEdge = vvLeft + vvWidth - (safeRight > 0 ? safeRight + 8 : 8);
      const bottomEdge = Math.max(topEdge, vvTop + vvHeight - (safeBottom > 0 ? safeBottom + 8 : 8));

      if (realignTrigger) keepTriggerVisible(topEdge, bottomEdge);

      const rect = trigger.getBoundingClientRect();
      if (!trigger.isConnected || !rect.width || !rect.height) {
        close.current();
        return;
      }
      if (rect.bottom < topEdge || rect.top > bottomEdge || rect.right < leftEdge || rect.left > rightEdge) {
        close.current();
        return;
      }
      const panelWidth = Math.min(width ?? Math.max(220, rect.width), rightEdge - leftEdge);
      element.style.width = `${panelWidth}px`;
      // Measure the unconstrained content, so filtering or a short viewport cannot flip the menu repeatedly.
      const capHeight = isMobile ? Math.min(360, Math.max(120, bottomEdge - topEdge)) : 440;
      const desiredHeight = Math.min((element.firstElementChild?.scrollHeight ?? element.scrollHeight) + 2, capHeight);
      const below = Math.max(0, bottomEdge - rect.bottom - 6);
      const aboveRoom = Math.max(0, rect.top - topEdge - 6);

      const prevPlace = placementRef.current;
      const geometryStable =
        prevPlace !== null &&
        Math.abs(prevPlace.rectTop - rect.top) <= 2 &&
        Math.abs(prevPlace.rectBottom - rect.bottom) <= 2 &&
        Math.abs(prevPlace.topEdge - topEdge) <= 2 &&
        Math.abs(prevPlace.bottomEdge - bottomEdge) <= 2;

      let above = below < desiredHeight && aboveRoom > below;
      if (geometryStable) {
        const currentRoom = prevPlace.above ? aboveRoom : below;
        const alternateRoom = prevPlace.above ? below : aboveRoom;
        if (currentRoom >= Math.min(desiredHeight, 80) || currentRoom >= alternateRoom) {
          above = prevPlace.above;
        }
      }
      placementRef.current = { above, rectTop: rect.top, rectBottom: rect.bottom, topEdge, bottomEdge };

      const maxHeight = Math.max(0, Math.min(capHeight, above ? aboveRoom : below));
      const height = Math.min(desiredHeight, maxHeight);
      const rawTop = above ? rect.top - 6 - height : rect.bottom + 6;
      const top = Math.max(topEdge, Math.min(bottomEdge - height, rawTop));
      const clampedMaxHeight = Math.max(
        0,
        Math.min(maxHeight, above ? Math.max(0, rect.top - 6 - top) : Math.max(0, bottomEdge - top)),
      );

      const next = {
        left: Math.max(leftEdge, Math.min(rect.left, rightEdge - panelWidth)),
        top,
        width: panelWidth,
        maxHeight: clampedMaxHeight,
        above,
        ready: true,
      };
      setPosition((previous) =>
        Object.keys(next).every((key) => previous[key as keyof typeof next] === next[key as keyof typeof next])
          ? previous
          : next,
      );
    };
    const schedule = (event?: Event, realignTrigger = false) => {
      if (event?.target instanceof Node && element.contains(event.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => place(realignTrigger));
    };
    const scheduleViewport = () => {
      schedule(undefined, true);
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => schedule(undefined, true), 220);
    };
    place(true);
    const dialogContainer = trigger.closest<HTMLElement>('.m-dialog-layer, .m-dialog-panel');
    const observer = new ResizeObserver((entries) => {
      const containerOrAnchor = entries.some(
        (entry) => entry.target === trigger || entry.target === dialogContainer,
      );
      schedule(undefined, containerOrAnchor);
    });
    observer.observe(trigger);
    if (dialogContainer) observer.observe(dialogContainer);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    window.addEventListener('resize', scheduleViewport);
    window.addEventListener('scroll', schedule, true);
    window.visualViewport?.addEventListener('resize', scheduleViewport);
    window.visualViewport?.addEventListener('scroll', schedule);
    const focusFrame = requestAnimationFrame(() => {
      const target = element.querySelector<HTMLElement>(
        '[data-initial-focus], [aria-selected="true"], [data-date][tabindex="0"]',
      );
      (target ?? element).focus({ preventScroll: true });
    });
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !element.contains(event.target) && !trigger.contains(event.target))
        close.current();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        trigger.focus({ preventScroll: true });
        close.current();
      }
    };
    const focusOutside = (event: FocusEvent) => {
      if (event.target instanceof Node && !element.contains(event.target) && !trigger.contains(event.target))
        close.current();
    };
    const handleBackButton = (event?: Event) => {
      event?.preventDefault?.();
      close.current();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keyboard);
    document.addEventListener('focusin', focusOutside);
    document.addEventListener('backbutton', handleBackButton as EventListener);
    let nativeListener: PluginListenerHandle | undefined;
    if (Capacitor?.isNativePlatform?.()) {
      CapacitorApp.addListener('backButton', () => handleBackButton())
        .then((listener) => {
          nativeListener = listener;
        })
        .catch(() => {
          nativeListener = undefined;
        });
    }
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(focusFrame);
      window.clearTimeout(settleTimer);
      probe.remove();
      observer.disconnect();
      window.removeEventListener('resize', scheduleViewport);
      window.removeEventListener('scroll', schedule, true);
      window.visualViewport?.removeEventListener('resize', scheduleViewport);
      window.visualViewport?.removeEventListener('scroll', schedule);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', keyboard);
      document.removeEventListener('focusin', focusOutside);
      document.removeEventListener('backbutton', handleBackButton as EventListener);
      nativeListener?.remove?.();
      if (element.contains(document.activeElement)) trigger.focus({ preventScroll: true });
    };
  }, [anchor, width]);

  return (
    <motion.div
      ref={panel}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      className={'anchored-popover ' + className}
      data-placement={position.above ? 'above' : 'below'}
      style={{
        left: position.left,
        top: position.top,
        width: position.width,
        maxHeight: position.maxHeight,
        pointerEvents: present ? 'auto' : 'none',
        visibility: position.ready ? 'visible' : 'hidden',
        transformOrigin: position.above ? 'bottom left' : 'top left',
        willChange: 'transform, opacity',
        transform: 'translateZ(0)',
      }}
      initial={{ opacity: 0, scale: reduced ? 1 : 0.96, y: reduced ? 0 : (position.above ? 4 : -4) }}
      animate={
        position.ready
          ? { opacity: 1, scale: 1, y: 0 }
          : { opacity: 0, scale: reduced ? 1 : 0.96, y: reduced ? 0 : (position.above ? 4 : -4) }
      }
      exit={{ opacity: 0, scale: reduced ? 1 : 0.97, y: reduced ? 0 : (position.above ? 3 : -3), transition: { duration: reduced ? 0 : 0.15, ease: APPLE_IOS_EASE } }}
      transition={{ duration: reduced ? 0 : 0.2, ease: APPLE_IOS_EASE }}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          anchor.current?.focus({ preventScroll: true });
          onClose();
        }
      }}
    >
      {children}
    </motion.div>
  );
}

export default function AnchoredPopover({ open, ...props }: Props) {
  if (typeof document === 'undefined') return null;
  return createPortal(<AnimatePresence>{open && <PopoverSurface {...props} />}</AnimatePresence>, document.body);
}

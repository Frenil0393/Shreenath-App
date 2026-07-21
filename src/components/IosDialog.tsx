import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { createPortal } from 'react-dom';
import { App as CapacitorApp } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';

export interface IosDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm?: () => void;
  title: string;
  message: string;
  type?: 'alert' | 'confirm';
  confirmText?: string;
  cancelText?: string;
}

interface DialogStackEntry {
  id: number;
  close: () => void;
}

let dialogIdCounter = 1;
const dialogStack: DialogStackEntry[] = [];

const registerDialog = (close: () => void) => {
  const entry: DialogStackEntry = {
    id: dialogIdCounter++,
    close,
  };
  dialogStack.push(entry);
  return () => {
    const index = dialogStack.findIndex((item) => item.id === entry.id);
    if (index >= 0) {
      dialogStack.splice(index, 1);
    }
  };
};

export const closeTopIosDialog = () => {
  const entry = dialogStack.pop();
  if (!entry) {
    return false;
  }
  try {
    entry.close();
  } catch (error) {
    console.error('Failed to close dialog', error);
  }
  return true;
};

const IosDialog: React.FC<IosDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  type = 'alert',
  confirmText,
  cancelText,
}) => {
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  const unregisterRef = useRef<(() => void) | null>(null);
  const titleId = useId();
  const messageId = `${titleId}-message`;

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    const node = document.createElement('div');
    node.className = 'ios-dialog-portal';
    document.body.appendChild(node);
    setPortalNode(node);

    return () => {
      document.body.removeChild(node);
      setPortalNode(null);
    };
  }, []);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') {
      if (!isOpen && unregisterRef.current) {
        unregisterRef.current();
        unregisterRef.current = null;
      }
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const unregister = registerDialog(onClose);
    unregisterRef.current = unregister;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    const handleBackButton = (event?: Event) => {
      event?.preventDefault?.();
      onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('backbutton', handleBackButton as EventListener);

    let nativeBackHandler: PluginListenerHandle | undefined;
    if (CapacitorApp && typeof CapacitorApp.addListener === 'function') {
      CapacitorApp.addListener('backButton', () => {
        handleBackButton();
      })
        .then((listener) => {
          nativeBackHandler = listener;
        })
        .catch(() => {
          nativeBackHandler = undefined;
        });
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('backbutton', handleBackButton as EventListener);
      nativeBackHandler?.remove?.();
      unregister();
      unregisterRef.current = null;
    };
  }, [isOpen, onClose]);

  if (!portalNode) {
    return null;
  }

  const handleConfirm = () => {
    onConfirm?.();
    onClose();
  };

  const resolvedConfirmText = confirmText ?? (type === 'confirm' ? 'Confirm' : 'OK');
  const resolvedCancelText = cancelText ?? 'Cancel';

  const handleBackdropClick = () => {
    onClose();
  };

  return createPortal(
    <AnimatePresence mode="wait">
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#05050b]/65 px-4 py-6 backdrop-blur-[20px]"
          onClick={handleBackdropClick}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={messageId}
            initial={{ y: 32, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', damping: 22, stiffness: 260, mass: 0.9 }}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[360px] rounded-[28px] border border-black/10 bg-white/95 p-5 text-center shadow-[0_30px_80px_rgba(15,15,25,0.35)] backdrop-blur-2xl dark:border-white/15 dark:bg-[#1b1b24]/95 dark:shadow-[0_40px_90px_rgba(0,0,0,0.55)]"
          >
            <div className="space-y-3">
              <h3 id={titleId} className="text-lg font-semibold text-[#05050b] dark:text-white">
                {title}
              </h3>
              <p
                id={messageId}
                className="whitespace-pre-line text-sm text-black/65 dark:text-white/70"
              >
                {message}
              </p>
            </div>
            <div className="mt-6 space-y-3">
              {type === 'confirm' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-[20px] border border-black/10 bg-white/85 px-4 py-2.5 text-sm font-semibold text-black/70 transition hover:bg-white dark:border-white/20 dark:bg-[#2d2d35] dark:text-white/80"
                  >
                    {resolvedCancelText}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirm}
                    className="rounded-[20px] bg-[#FF3B30] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_18px_38px_-18px_rgba(255,59,48,0.7)] transition hover:bg-[#ff5c4f]"
                  >
                    {resolvedConfirmText}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="w-full rounded-[20px] bg-[#0A84FF] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_18px_38px_-18px_rgba(10,132,255,0.7)] transition hover:bg-[#0d8fff]"
                >
                  {resolvedConfirmText}
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    portalNode
  );
};

export default IosDialog;

import ModalBackdrop from './ModalBackdrop';
import MobileDialog from './mobile/MobileDialog';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { createPortal } from 'react-dom';
import { App as CapacitorApp } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import ConfirmationPanel from './desktop/ConfirmationPanel';

export interface IosDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm?: () => void;
  title: string;
  message: string;
  type?: 'alert' | 'confirm';
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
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
  destructive,
}) => {
  const desktop = useDesktopLayout();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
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

    const close = () => closeRef.current();
    const unregister = registerDialog(close);
    let closing = false;
    const closeIfTop = () => {
      if (closing || dialogStack[dialogStack.length - 1]?.close !== close) return;
      closing = true;
      close();
    };
    unregisterRef.current = unregister;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeIfTop();
      }
    };

    const handleBackButton = (event?: Event) => {
      event?.preventDefault?.();
      closeIfTop();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('backbutton', handleBackButton as EventListener);

    let nativeBackHandler: PluginListenerHandle | undefined;
    let disposed = false;
    if (CapacitorApp && typeof CapacitorApp.addListener === 'function') {
      CapacitorApp.addListener('backButton', () => {
        handleBackButton();
      })
        .then((listener) => {
          if (disposed) listener.remove();
          else nativeBackHandler = listener;
        })
        .catch(() => {
          nativeBackHandler = undefined;
        });
    }

    return () => {
      disposed = true;
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('backbutton', handleBackButton as EventListener);
      nativeBackHandler?.remove?.();
      unregister();
      unregisterRef.current = null;
    };
  }, [isOpen]);

  if (!portalNode) {
    return null;
  }

  const handleConfirm = () => {
    onConfirm?.();
    onClose();
  };

  const resolvedConfirmText = confirmText ?? (type === 'confirm' ? 'Confirm' : 'OK');
  const resolvedCancelText = cancelText ?? 'Cancel';
  const isDestructive =
    destructive ??
    (type === 'confirm' &&
      /delete|remove|clear|discard|reset|sign out|logout/i.test(
        resolvedConfirmText + ' ' + title,
      ));

  const handleBackdropClick = () => {
    onClose();
  };

  return createPortal(
    <AnimatePresence mode="wait">
      {isOpen && (!desktop ? (
        <MobileDialog
          alert
          labelledBy={titleId}
          label={title}
          onClose={onClose}
          className="m-alert"
          origin="center"
        >
          <div className="m-alert-copy">
            <h2 id={titleId}>{title}</h2>
            <p id={messageId}>{message}</p>
          </div>
          <footer className={`m-dialog-footer ${type !== 'confirm' ? 'is-single' : ''}`}>
            {type === 'confirm' && (
              <button
                type="button"
                className="m-dialog-cancel-btn"
                onClick={onClose}
              >
                {resolvedCancelText}
              </button>
            )}
            <button
              type="button"
              className={`m-dialog-action-btn ${isDestructive ? 'is-destructive' : 'is-primary'}`}
              onClick={handleConfirm}
            >
              {resolvedConfirmText}
            </button>
          </footer>
        </MobileDialog>
      ) : (
        <ModalBackdrop
          className="ios-confirm-backdrop fixed inset-0 z-[150] flex items-center justify-center px-4 py-6"
          onClick={handleBackdropClick}
        >
          <ConfirmationPanel
            title={title}
            message={message}
            titleId={titleId}
            messageId={messageId}
            confirm={type === 'confirm'}
            confirmText={resolvedConfirmText}
            cancelText={resolvedCancelText}
            onClose={onClose}
            onConfirm={handleConfirm}
          />
        </ModalBackdrop>
      ))}
    </AnimatePresence>,
    portalNode,
  );
};

export default IosDialog;

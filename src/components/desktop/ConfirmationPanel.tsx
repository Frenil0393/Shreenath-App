import { useEffect, useRef } from 'react';
import { CheckmarkCircle } from '../icons/Checkmark';

interface Props {
  title: string;
  message: string;
  titleId: string;
  messageId: string;
  confirm: boolean;
  confirmText: string;
  cancelText: string;
  onClose: () => void;
  onConfirm: () => void;
}

export default function ConfirmationPanel(p: Props) {
  const destructive = p.confirm && /delete|remove|clear|discard|reset/i.test(p.confirmText);
  const tone =
    p.confirm || /error|failed|missing|required|invalid|warning|unable/i.test(p.title)
      ? 'warning'
      : /saved|success|copied|updated|cleared|sent|completed/i.test(p.title)
        ? 'success'
        : 'info';
  const panel = useRef<HTMLDivElement>(null);
  const stacked = p.confirm && (p.confirmText.length > 18 || p.cancelText.length > 18);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('[data-dialog-default]')?.focus({ preventScroll: true });
    return () => previous?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-labelledby={p.titleId}
      aria-describedby={p.messageId}
      className="alert-surface"
      data-tone={tone}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const controls = panel.current?.querySelectorAll<HTMLButtonElement>('button');
        if (!controls?.length) return;
        const first = controls[0],
          last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
      }}
    >
      {tone === 'success' && (
        <span className="alert-symbol success">
          <CheckmarkCircle size={30} />
        </span>
      )}
      <h3 id={p.titleId}>{p.title}</h3>
      <p id={p.messageId}>{p.message}</p>
      <div className={'alert-actions' + (p.confirm ? ' has-cancel' : '') + (stacked ? ' stacked' : '')}>
        {p.confirm && (
          <button type="button" data-dialog-default className="alert-action cancel" onClick={p.onClose}>
            {p.cancelText}
          </button>
        )}
        <button
          type="button"
          data-dialog-default={!p.confirm || undefined}
          className={`alert-action ${destructive ? 'destructive' : 'confirm'}`}
          onClick={p.onConfirm}
        >
          {p.confirmText}
        </button>
      </div>
    </div>
  );
}

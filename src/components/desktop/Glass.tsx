import Check from '../icons/Checkmark';
import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="glass-page-heading">
      <div>
        {eyebrow && <span className="glass-eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="glass-heading-action">{action}</div>}
    </header>
  );
}
export function GlassCard({
  tourId,
  title,
  description,
  icon,
  action,
  children,
  className = '',
}: {
  tourId?: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`glass-card ${className}`} data-tour-id={tourId}>
      <header className="glass-card-heading">
        {icon && <span className="glass-tile-icon">{icon}</span>}
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action && <div className="glass-card-action">{action}</div>}
      </header>
      <div className="glass-card-content">{children}</div>
    </section>
  );
}
export function EmptyState({ title, description, icon }: { title: string; description: string; icon?: ReactNode }) {
  return (
    <div className="glass-empty">
      <span>{icon || <Inbox size={28} strokeWidth={1.5} />}</span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
export function GlassSwitch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      className="glass-switch"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
    >
      <span>{checked && <Check size={12} />}</span>
    </button>
  );
}

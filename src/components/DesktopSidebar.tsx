import { useEffect, useRef } from 'react';
import { Shield, FileText, Activity, FileCheck, Clock, Plus, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { RecordType, AppMode } from '../types';

interface DesktopSidebarProps {
  activeTab: RecordType;
  onTabChange: (tab: RecordType) => void;
  appMode: AppMode;
  onAddRecord?: () => void;
  width: number;
  onWidthChange: (width: number) => void;
  onResizingChange: (resizing: boolean) => void;
}
const RAIL_WIDTH = 64;
const MIN_WIDTH = 208;
const MAX_WIDTH = 320;
const tabs = [
  { id: 'insurance', label: 'Insurance', Icon: Shield },
  { id: 'puc', label: 'PUC', Icon: FileText },
  { id: 'fitness', label: 'Fitness', Icon: Activity },
  { id: 'registration', label: 'Registration', Icon: FileCheck },
  { id: 'pending', label: 'Pending', Icon: Clock },
] as const;

export default function DesktopSidebar({
  activeTab,
  onTabChange,
  appMode,
  onAddRecord,
  width,
  onWidthChange,
  onResizingChange,
}: DesktopSidebarProps) {
  const frame = useRef<number>();
  const expandedWidth = useRef(width === RAIL_WIDTH ? MIN_WIDTH : width);
  const compact = width === RAIL_WIDTH;
  useEffect(() => {
    if (!compact) expandedWidth.current = width;
  }, [compact, width]);
  const resize = (value: number) => {
    const next = value < 144 ? RAIL_WIDTH : Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, value));
    if (next !== RAIL_WIDTH) expandedWidth.current = next;
    onWidthChange(next);
  };
  useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      onResizingChange(false);
    },
    [onResizingChange],
  );
  return (
    <aside className="desktop-sidebar" data-compact={compact} data-tour-id="tour-desktop-sidebar" style={{ width }}>
      <div className="desktop-sidebar-heading">
        <h2 className="desktop-sidebar-label" aria-hidden={compact}>
          {appMode === 'record' ? 'Client records' : 'Instant messages'}
        </h2>
        <button
          type="button"
          className="desktop-sidebar-toggle"
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!compact}
          aria-controls="desktop-record-categories"
          data-tooltip={compact ? 'Expand sidebar' : undefined}
          onClick={() => onWidthChange(compact ? expandedWidth.current : RAIL_WIDTH)}
        >
          {compact ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      {appMode === 'record' && onAddRecord && (
        <button
          type="button"
          className="desktop-add-record"
          onClick={onAddRecord}
          data-tour-id="tour-sidebar-add"
          aria-label="New record"
          data-tooltip={compact ? 'New record' : undefined}
        >
          <span className="desktop-category-icon">
            <Plus size={18} />
          </span>
          <span className="desktop-sidebar-label" aria-hidden={compact}>
            New record
          </span>
        </button>
      )}
      <nav id="desktop-record-categories" aria-label="Record categories">
        {tabs.map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            aria-current={activeTab === id ? 'page' : undefined}
            aria-label={label}
            data-tooltip={compact ? label : undefined}
            onClick={() => onTabChange(id)}
            className="desktop-category"
            data-category={id}
          >
            <span className="desktop-category-icon">
              <Icon size={19} strokeWidth={1.8} />
            </span>
            <span className="desktop-sidebar-label" aria-hidden={compact}>
              <strong>{label}</strong>
            </span>
          </button>
        ))}
      </nav>
      <div
        role="separator"
        aria-label="Resize sidebar"
        aria-orientation="vertical"
        aria-valuemin={RAIL_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={width}
        aria-valuetext={compact ? 'Collapsed' : `${width} pixels`}
        tabIndex={0}
        className="desktop-sidebar-resize"
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            if (event.key === 'ArrowLeft' && width <= MIN_WIDTH) onWidthChange(RAIL_WIDTH);
            else resize(width + (event.key === 'ArrowRight' ? 16 : -16));
            if (event.key === 'ArrowRight' && compact) onWidthChange(expandedWidth.current);
          } else if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            onWidthChange(event.key === 'Home' ? RAIL_WIDTH : expandedWidth.current);
          }
        }}
        onPointerDown={(event) => {
          onResizingChange(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          event.preventDefault();
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const value = event.clientX;
          if (frame.current) cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame(() => resize(value));
        }}
        onPointerUp={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          if (frame.current) cancelAnimationFrame(frame.current);
          resize(event.clientX);
          event.currentTarget.releasePointerCapture(event.pointerId);
          onResizingChange(false);
        }}
        onPointerCancel={() => {
          if (frame.current) cancelAnimationFrame(frame.current);
          onResizingChange(false);
        }}
        onLostPointerCapture={() => onResizingChange(false)}
      />
    </aside>
  );
}

import React, { useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { RotateCcw, Search, Trash2, X } from 'lucide-react';
import ModalBackdrop from './ModalBackdrop';
import MobileDialog from './mobile/MobileDialog';
import IosDialog from './IosDialog';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import type { RecordType, TrashReason, TrashRecordItem } from '../types';
import { formatTrashDaysLeft } from '../utils/trash';

interface RecentlyDeletedModalProps {
  isOpen: boolean;
  items: TrashRecordItem[];
  onClose: () => void;
  onRestore: (item: TrashRecordItem) => void;
  onRestoreAll: () => void;
  onDeletePermanent: (id: string) => void;
  onEmptyTrash: () => void;
}

const SECTION_LABELS: { key: RecordType; label: string }[] = [
  { key: 'insurance', label: 'Insurance' },
  { key: 'puc', label: 'PUC' },
  { key: 'fitness', label: 'Fitness' },
  { key: 'registration', label: 'Registration' },
  { key: 'pending', label: 'Pending Due' },
];

const REASON_LABELS: Record<TrashReason, string> = {
  deleted: 'Deleted',
  year_deleted: 'Deleted year',
  pending_settled: 'Settled pending',
};

function describeTrashSections(item: TrashRecordItem): string {
  const present = SECTION_LABELS.filter((s) => Boolean(item.record?.[s.key])).map((s) => s.label);
  if (present.length > 0) return present.join(' + ');
  if (item.deletedCategory && item.deletedCategory !== 'all') {
    return SECTION_LABELS.find((s) => s.key === item.deletedCategory)?.label || item.deletedCategory;
  }
  return 'Record';
}

function formatDeletedWhen(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

const RecentlyDeletedModal: React.FC<RecentlyDeletedModalProps> = ({
  isOpen,
  items,
  onClose,
  onRestore,
  onRestoreAll,
  onDeletePermanent,
  onEmptyTrash,
}) => {
  const titleId = useId();
  const isDesktop = useDesktopLayout();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [reasonFilter, setReasonFilter] = useState<'all' | TrashReason>('all');
  const [confirmState, setConfirmState] = useState<
    | { kind: 'single'; item: TrashRecordItem }
    | { kind: 'empty' }
    | { kind: 'restore_all' }
    | null
  >(null);

  useEffect(() => {
    if (!isOpen) {
      setSearch('');
      setReasonFilter('all');
      setConfirmState(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isDesktop) return;
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      if (document.querySelector('[role="alertdialog"]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [isOpen, isDesktop, onClose]);

  const reasonCounts = useMemo(() => {
    const counts: Record<'all' | TrashReason, number> = {
      all: items.length,
      deleted: 0,
      pending_settled: 0,
      year_deleted: 0,
    };
    for (const item of items) {
      const r: TrashReason = item.reason || 'deleted';
      counts[r] = (counts[r] || 0) + 1;
    }
    return counts;
  }, [items]);

  const activeReasonFilters = useMemo(() => {
    const types: TrashReason[] = ['deleted', 'pending_settled', 'year_deleted'];
    return types.filter((r) => reasonCounts[r] > 0);
  }, [reasonCounts]);

  const filteredItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return items.filter((item) => {
      const reason = item.reason || 'deleted';
      if (reasonFilter !== 'all' && reason !== reasonFilter) return false;
      if (!q) return true;
      return (
        item.record.vehicleNumber?.toLowerCase().includes(q) ||
        item.record.clientName?.toLowerCase().includes(q) ||
        item.record.phoneNumber?.toLowerCase().includes(q) ||
        item.year.toLowerCase().includes(q) ||
        describeTrashSections(item).toLowerCase().includes(q)
      );
    });
  }, [items, deferredSearch, reasonFilter]);

  if (typeof document === 'undefined') return null;

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {isOpen &&
            (isDesktop ? (
              <ModalBackdrop
                className="desktop-form-backdrop fixed inset-0 z-[140] flex items-center justify-center px-4"
                onClick={onClose}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby={titleId}
                  className="desktop-form-panel desktop-trash-panel w-full max-w-md lg:max-w-4xl overflow-hidden rounded-3xl border border-black/5 bg-white/95 shadow-2xl dark:border-white/10 dark:bg-[rgba(28,28,30,0.95)]"
                >
                  <div className="glass-record-editor">
                    <header className="glass-editor-header">
                      <span className="glass-tile-icon">
                        <Trash2 size={22} />
                      </span>
                      <div>
                        <span className="glass-eyebrow">30-day undo recovery</span>
                        <h2 id={titleId}>Recently Deleted</h2>
                      </div>
                      <button
                        type="button"
                        className="glass-icon-action"
                        aria-label="Close recently deleted"
                        onClick={onClose}
                      >
                        <X size={20} />
                      </button>
                    </header>

                    <div className="glass-editor-body overflow-y-auto">
                      {items.length > 0 && (
                        <div className="glass-trash-toolbar">
                          <div className="glass-search" data-filled={Boolean(search.trim())}>
                            <Search size={15} aria-hidden="true" />
                            <input
                              type="search"
                              value={search}
                              onChange={(e) => setSearch(e.target.value)}
                              placeholder="Search deleted vehicle, name, year or category"
                              aria-label="Search deleted records"
                            />
                            <button
                              type="button"
                              className="search-clear"
                              data-visible={Boolean(search)}
                              tabIndex={search ? 0 : -1}
                              aria-hidden={!search}
                              aria-label="Clear search"
                              onClick={() => setSearch('')}
                            >
                              <X size={14} />
                            </button>
                          </div>

                          {activeReasonFilters.length > 1 && (
                            <div className="glass-trash-filters">
                              <button
                                type="button"
                                onClick={() => setReasonFilter('all')}
                                className={`glass-button ${reasonFilter === 'all' ? 'primary' : 'secondary'}`}
                              >
                                All ({reasonCounts.all})
                              </button>
                              {activeReasonFilters.map((reason) => (
                                <button
                                  key={reason}
                                  type="button"
                                  onClick={() => setReasonFilter(reason)}
                                  className={`glass-button ${reasonFilter === reason ? 'primary' : 'secondary'}`}
                                >
                                  {REASON_LABELS[reason]} ({reasonCounts[reason]})
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {filteredItems.length === 0 ? (
                        <div className="py-12 px-4 text-center flex flex-col items-center gap-2">
                          <Trash2 size={30} strokeWidth={1.5} style={{ color: 'var(--desk-muted)', opacity: 0.7 }} />
                          <strong style={{ color: 'var(--desk-text)', fontSize: '14px' }}>
                            {items.length === 0 ? 'Recently Deleted is empty' : 'No matching deleted records'}
                          </strong>
                          <span style={{ color: 'var(--desk-muted)', fontSize: '12.5px', maxWidth: '340px' }}>
                            {items.length === 0
                              ? 'Deleted client records, deleted years, and settled pending dues appear here for 30 days.'
                              : 'Try searching another vehicle number, client name, or year.'}
                          </span>
                        </div>
                      ) : (
                        <div className="glass-trash-list">
                          {filteredItems.map((item) => {
                            const reason: TrashReason = item.reason || 'deleted';
                            const sectionsLabel = describeTrashSections(item);
                            const daysLeftLabel = formatTrashDaysLeft(item.expiresAt);
                            const urgent = Math.max(0, item.expiresAt - Date.now()) <= 3 * 86_400_000;
                            const pendingAmt = item.record.pending?.originalAmount || item.record.pending?.amount;

                            return (
                              <div key={item.id} className="glass-trash-row">
                                <div className="glass-trash-row-main">
                                  <div className="glass-trash-row-top">
                                    <strong>{item.record.vehicleNumber}</strong>
                                    <span className="glass-trash-tag">{item.year}</span>
                                    <span className="glass-trash-tag blue">{sectionsLabel}</span>
                                    {reason === 'pending_settled' && (
                                      <span className="glass-trash-tag green">
                                        Settled{pendingAmt ? ` ₹${pendingAmt}` : ''}
                                      </span>
                                    )}
                                    {reason === 'year_deleted' && (
                                      <span className="glass-trash-tag">Year Deleted</span>
                                    )}
                                  </div>
                                  <div className="glass-trash-row-sub">
                                    {item.record.clientName || 'Unnamed client'}
                                    {item.record.phoneNumber ? ` · ${item.record.phoneNumber}` : ''}
                                  </div>
                                  <div className="glass-trash-row-meta">
                                    <span>Deleted {formatDeletedWhen(item.deletedAt)}</span>
                                    <span>·</span>
                                    <span className={urgent ? 'is-urgent' : undefined}>{daysLeftLabel}</span>
                                  </div>
                                </div>

                                <div className="glass-trash-row-actions">
                                  <button
                                    type="button"
                                    className="glass-button secondary !min-h-[32px] !py-1 !px-3 text-xs"
                                    onClick={() => onRestore(item)}
                                    title="Restore to active records"
                                  >
                                    <RotateCcw size={13} />
                                    Restore
                                  </button>
                                  <button
                                    type="button"
                                    className="glass-icon-action rose"
                                    onClick={() => setConfirmState({ kind: 'single', item })}
                                    title="Delete permanently"
                                    aria-label={`Permanently delete ${item.record.vehicleNumber}`}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <footer className="glass-editor-footer">
                      <small>
                        {items.length} {items.length === 1 ? 'item' : 'items'} · Automatically removed after 30 days
                      </small>
                      {items.length > 0 ? (
                        <>
                          <button
                            type="button"
                            className="glass-button danger-soft"
                            onClick={() => setConfirmState({ kind: 'empty' })}
                          >
                            Empty Trash
                          </button>
                          <button
                            type="button"
                            className="glass-button primary"
                            onClick={() => setConfirmState({ kind: 'restore_all' })}
                          >
                            <RotateCcw size={15} />
                            Restore All
                          </button>
                        </>
                      ) : (
                        <button type="button" className="glass-button secondary col-span-2" onClick={onClose}>
                          Close
                        </button>
                      )}
                    </footer>
                  </div>
                </div>
              </ModalBackdrop>
            ) : (
              <MobileDialog labelledBy={titleId} label="Recently Deleted" onClose={onClose} origin="center">
                <div className="m-editor">
                  <div className="m-dialog-heading" data-drag-handle="true">
                    <div>
                      <small>30-day undo</small>
                      <h2 id={titleId}>Recently Deleted</h2>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close recently deleted">
                      <X size={18} />
                    </button>
                  </div>

                  {items.length > 0 && (
                    <div className="m-trash-search-wrap">
                      <div className="glass-search" data-filled={Boolean(search.trim())}>
                        <Search size={15} aria-hidden="true" />
                        <input
                          type="search"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Search deleted vehicle, name, year"
                          aria-label="Search deleted records"
                        />
                        <button
                          type="button"
                          className="search-clear"
                          data-visible={Boolean(search)}
                          tabIndex={search ? 0 : -1}
                          aria-hidden={!search}
                          aria-label="Clear search"
                          onClick={() => setSearch('')}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="m-editor-scroll">
                    {filteredItems.length === 0 ? (
                      <div className="py-10 px-4 text-center flex flex-col items-center gap-1.5">
                        <Trash2 size={26} strokeWidth={1.5} style={{ color: 'var(--apple-muted)', opacity: 0.7 }} />
                        <strong style={{ color: 'var(--apple-ink)', fontSize: '14px' }}>
                          {items.length === 0 ? 'Recently Deleted is empty' : 'No matching records'}
                        </strong>
                        <span style={{ color: 'var(--apple-muted)', fontSize: '12px' }}>
                          {items.length === 0
                            ? 'Deleted records and settled pending dues stay here for 30 days.'
                            : 'Try another vehicle number, name, or year.'}
                        </span>
                      </div>
                    ) : (
                      <div className="m-form-group">
                        {filteredItems.map((item) => {
                          const reason: TrashReason = item.reason || 'deleted';
                          const sectionsLabel = describeTrashSections(item);
                          const daysLeftLabel = formatTrashDaysLeft(item.expiresAt);
                          const urgent = Math.max(0, item.expiresAt - Date.now()) <= 3 * 86_400_000;
                          const pendingAmt = item.record.pending?.originalAmount || item.record.pending?.amount;

                          return (
                            <div key={item.id} className="m-trash-item-row">
                              <div className="m-trash-item-copy">
                                <div className="m-trash-item-top">
                                  <strong>{item.record.vehicleNumber}</strong>
                                  <span className="m-trash-badge">{item.year}</span>
                                  <span className="m-trash-badge blue">{sectionsLabel}</span>
                                  {reason === 'pending_settled' && (
                                    <span className="m-trash-badge green">
                                      Settled{pendingAmt ? ` ₹${pendingAmt}` : ''}
                                    </span>
                                  )}
                                </div>
                                <div className="m-trash-item-sub">
                                  {item.record.clientName || 'Unnamed client'}
                                  {item.record.phoneNumber ? ` · ${item.record.phoneNumber}` : ''}
                                </div>
                                <div className="m-trash-item-meta">
                                  Deleted {formatDeletedWhen(item.deletedAt)} ·{' '}
                                  <span className={urgent ? 'is-urgent' : undefined}>{daysLeftLabel}</span>
                                </div>
                              </div>
                              <div className="m-trash-item-actions">
                                <button
                                  type="button"
                                  className="m-trash-restore-btn"
                                  onClick={() => onRestore(item)}
                                >
                                  <RotateCcw size={12} />
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  className="m-trash-del-btn"
                                  onClick={() => setConfirmState({ kind: 'single', item })}
                                  aria-label={`Permanently delete ${item.record.vehicleNumber}`}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {items.length > 0 && (
                    <footer className="m-dialog-footer">
                      <button
                        type="button"
                        className="m-form-cancel-btn"
                        onClick={() => setConfirmState({ kind: 'empty' })}
                      >
                        Empty Trash
                      </button>
                      <button
                        type="button"
                        className="m-form-save-btn"
                        onClick={() => setConfirmState({ kind: 'restore_all' })}
                      >
                        Restore All
                      </button>
                    </footer>
                  )}
                </div>
              </MobileDialog>
            ))}
        </AnimatePresence>,
        document.body,
      )}

      <IosDialog
        isOpen={confirmState !== null}
        onClose={() => setConfirmState(null)}
        onConfirm={() => {
          if (!confirmState) return;
          if (confirmState.kind === 'single') {
            onDeletePermanent(confirmState.item.id);
          } else if (confirmState.kind === 'empty') {
            onEmptyTrash();
          } else if (confirmState.kind === 'restore_all') {
            onRestoreAll();
          }
          setConfirmState(null);
        }}
        title={
          confirmState?.kind === 'restore_all'
            ? 'Restore All Records'
            : confirmState?.kind === 'empty'
              ? 'Empty Recently Deleted'
              : 'Delete Permanently'
        }
        message={
          confirmState?.kind === 'restore_all'
            ? `Restore all ${items.length} item${items.length === 1 ? '' : 's'} back into your active client records?`
            : confirmState?.kind === 'empty'
              ? `Permanently delete all ${items.length} item${items.length === 1 ? '' : 's'}? This cannot be undone.`
              : confirmState?.kind === 'single'
                ? `Permanently delete ${confirmState.item.record.vehicleNumber} (${confirmState.item.year})? This cannot be undone.`
                : ''
        }
        type="confirm"
        confirmText={
          confirmState?.kind === 'restore_all'
            ? 'Restore All'
            : confirmState?.kind === 'empty'
              ? 'Empty Trash'
              : 'Delete Forever'
        }
        cancelText="Cancel"
        destructive={confirmState?.kind !== 'restore_all'}
      />
    </>
  );
};

export default RecentlyDeletedModal;

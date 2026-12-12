import { useState, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import IosSpinner from '../icons/IosSpinner';
import {
  Check,
  Trash2,
  Calendar,
  Shield,
  Phone,
} from 'lucide-react';
import { PendingInsuranceRecord, BranchId } from '../../types';
import ScrollToTopButton from '../ScrollToTopButton';
import SearchField from '../desktop/SearchField';
import IosDialog from '../IosDialog';
import { useScrollHideToolbar } from '../../hooks/useScrollHideToolbar';

interface Props {
  activeBranch: BranchId;
  pendingRecords: PendingInsuranceRecord[];
  onRemovePendingRecord: (id: string) => Promise<void>;
  onApproveRecord: (record: PendingInsuranceRecord, phoneNumber: string) => Promise<void>;
  onBatchApproveRecords?: (items: { record: PendingInsuranceRecord; phoneNumber: string }[]) => Promise<void>;
}

export default function MobilePendingView({
  activeBranch,
  pendingRecords,
  onRemovePendingRecord,
  onApproveRecord,
  onBatchApproveRecords,
}: Props) {
  const [search, setSearch] = useState('');
  const [isBatchApproving, setIsBatchApproving] = useState(false);
  const [editingPhones, setEditingPhones] = useState<Record<string, string>>({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<PendingInsuranceRecord | null>(null);
  const [swipingIds, setSwipingIds] = useState<Record<string, 'left' | 'right'>>({});

  const scrollRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { onScroll, forceShow } = useScrollHideToolbar(toolbarRef);

  // Filter records by branch and search query
  const filteredRecords = useMemo(() => {
    return pendingRecords.filter((rec) => {
      if (rec.branchId && rec.branchId !== activeBranch) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        rec.vehicleNumber.toLowerCase().includes(q) ||
        rec.clientName.toLowerCase().includes(q) ||
        rec.insuranceCompany.toLowerCase().includes(q) ||
        (rec.notes && rec.notes.toLowerCase().includes(q)) ||
        (rec.policyNumber && rec.policyNumber.toLowerCase().includes(q))
      );
    });
  }, [pendingRecords, activeBranch, search]);

  const handlePhoneChange = (id: string, value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, 10);
    setEditingPhones((prev) => ({ ...prev, [id]: cleaned }));
  };

  const validApprovedItems = useMemo(() => {
    return filteredRecords
      .map((r) => ({
        record: r,
        phoneNumber: (editingPhones[r.id] ?? r.phoneNumber ?? '').trim(),
      }))
      .filter((i) => i.phoneNumber.length === 10);
  }, [filteredRecords, editingPhones]);

  const handleBatchApprove = async () => {
    if (!onBatchApproveRecords || validApprovedItems.length === 0) return;
    setIsBatchApproving(true);
    setSwipingIds((prev) => {
      const next = { ...prev };
      validApprovedItems.forEach((i) => {
        next[i.record.id] = 'right';
      });
      return next;
    });

    // Step 1: Wait for cards to swipe out and clear (240ms)
    setTimeout(async () => {
      try {
        await onBatchApproveRecords(validApprovedItems);
      } catch (err) {
        console.error('Batch approve error:', err);
      } finally {
        setIsBatchApproving(false);
        setSwipingIds({});
      }
    }, 240);
  };

  const handleApprove = async (record: PendingInsuranceRecord) => {
    const phone = (editingPhones[record.id] ?? record.phoneNumber).trim();
    if (phone.length < 10) return;

    setSwipingIds((prev) => ({ ...prev, [record.id]: 'right' }));
    setApprovingId(record.id);

    // Step 1: Wait for card to swipe out and clear (240ms)
    setTimeout(async () => {
      try {
        await onApproveRecord(record, phone);
      } finally {
        setApprovingId(null);
        setSwipingIds((prev) => {
          const next = { ...prev };
          delete next[record.id];
          return next;
        });
      }
    }, 240);
  };

  return (
    <div
      className="m-notifications-container relative flex flex-col h-full overflow-hidden"
      style={{
        fontFamily: 'var(--apple-font, -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "SF Pro", "Helvetica Neue", sans-serif)',
      }}
    >
      {/* Header bar */}
      <div
        data-tour-id="tour-pending-mobile"
        className="m-notifications-header flex items-center justify-between px-4 py-3 flex-none border-b border-black/5 dark:border-white/10"
      >
        <div className="flex items-center gap-2">
          <h1 className="text-[20px] font-bold tracking-tight text-black dark:text-white">
            Pending Policies
          </h1>
          <span className="text-[12px] font-semibold text-[#007aff] px-2 py-0.5 rounded-full bg-[#007aff]/10">
            {filteredRecords.length}
          </span>
        </div>

        {validApprovedItems.length >= 2 && onBatchApproveRecords && (
          <button
            type="button"
            disabled={isBatchApproving}
            onClick={handleBatchApprove}
            className="text-[12px] font-semibold text-[#007aff] px-2.5 py-1 rounded-full bg-[#007aff]/10 active:scale-95 transition-all flex items-center gap-1 shadow-xs"
          >
            <Check size={12} strokeWidth={2.5} />
            <span>{isBatchApproving ? 'Approving...' : `Approve All (${validApprovedItems.length})`}</span>
          </button>
        )}
      </div>

      {/* Cards list — bottom padded so items scroll cleanly above the bottom toolbar */}
      <div
        ref={scrollRef}
        className="m-notification-scroll m-pending-scroll flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2.5 relative"
        style={{
          paddingBottom: 'calc(max(16px, calc(var(--m-safe-bottom) + 8px)) + 64px)',
        }}
        onScroll={onScroll}
      >
        <AnimatePresence initial={false}>
          {filteredRecords.length > 0 ? (
            filteredRecords.map((record) => {
              const currentPhone = editingPhones[record.id] ?? record.phoneNumber;
              const isPhoneValid = currentPhone.trim().length === 10;
              const isApproving = approvingId === record.id;
              const vehicleModel = record.vehicleDetails || (record.notes ? record.notes.replace(/\s*\(Policy:.*?\)/i, '').replace(/\s*•\s*Policy:.*$/i, '').trim() : '');
              const swipeDir = swipingIds[record.id];
              const isSwiping = Boolean(swipeDir);
              const targetX = isSwiping ? (swipeDir === 'right' ? '105%' : '-105%') : 0;
              const targetOpacity = isSwiping ? 0 : 1;

              return (
                <motion.div
                  key={record.id}
                  layout="position"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{
                    opacity: targetOpacity,
                    x: targetX,
                    scale: 1,
                  }}
                  transition={{
                    x: { duration: 0.24, ease: [0.32, 0.72, 0, 1] },
                    opacity: { duration: 0.2, ease: 'easeOut' },
                    layout: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
                  }}
                  style={{
                    pointerEvents: isSwiping ? 'none' : 'auto',
                    willChange: 'transform',
                    WebkitBackfaceVisibility: 'hidden',
                    backfaceVisibility: 'hidden',
                  }}
                  className="m-notif-card flex flex-col gap-2 p-3.5 rounded-2xl bg-white/80 dark:bg-[#1c1c1e]/80 border border-black/5 dark:border-white/10 shadow-xs"
                >
                  {/* Line 1: Vehicle pill + Vehicle Model + Company Tag */}
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="px-2.5 py-0.5 rounded-md text-[12px] font-bold font-sans bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 whitespace-nowrap flex-none">
                        {record.vehicleNumber}
                      </span>
                      {vehicleModel && (
                        <span className="text-[12.5px] font-medium font-sans text-[#8e8e93] truncate" title={vehicleModel}>
                          {vehicleModel}
                        </span>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold font-sans text-[#8e8e93] bg-black/5 dark:bg-white/10 px-2.5 py-0.5 rounded-full flex-none whitespace-nowrap">
                      <Shield size={11} className="text-[#007aff]" />
                      <span>{record.insuranceCompany}</span>
                    </span>
                  </div>

                  {/* Line 2: Client Name (Capitalized) & Expiry Date */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold font-sans text-[13.5px] text-black dark:text-white uppercase tracking-tight truncate">
                      {(record.clientName || 'UNKNOWN CLIENT').toUpperCase()}
                    </span>
                    <span className="flex items-center gap-1 text-[12px] font-sans text-[#8e8e93] whitespace-nowrap flex-none">
                      <Calendar size={12} />
                      <span>{record.expiryDate}</span>
                    </span>
                  </div>

                  {/* Auto-match & Owner Badges */}
                  {(record.autoMatchedFromYear || record.previousOwnerWarning) && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {record.autoMatchedFromYear && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold font-sans text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                          <span>🔄 From {record.autoMatchedFromYear}</span>
                        </span>
                      )}
                      {record.previousOwnerWarning && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold font-sans text-amber-600 dark:text-amber-400 bg-amber-500/15 px-2 py-0.5 rounded-full" title={record.previousOwnerWarning}>
                          <span>⚠️ {record.previousOwnerWarning}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Line 3: Compact Capsule Input (h-9) + Tightly Grouped Action Buttons */}
                  <div className="pt-2 border-t border-black/5 dark:border-white/5 flex items-center gap-2">
                    <div
                      className={`flex-1 h-9 min-w-0 flex items-center gap-2 px-3 rounded-full border transition-all duration-200 ${
                        isPhoneValid
                          ? 'border-emerald-500/60 bg-emerald-500/10'
                          : 'border-black/10 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.04] focus-within:border-[#007aff] focus-within:ring-2 focus-within:ring-[#007aff]/20 focus-within:bg-white dark:focus-within:bg-[#2c2c2e]'
                      }`}
                    >
                      <Phone size={13} className={isPhoneValid ? 'text-emerald-500 flex-none shrink-0' : 'text-[#8e8e93] flex-none shrink-0'} />
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="10-digit mobile"
                        value={currentPhone}
                        onChange={(e) => handlePhoneChange(record.id, e.target.value)}
                        className="flex-1 min-w-0 bg-transparent text-[14px] font-sans font-medium text-[#1c1c1e] dark:text-[#f2f2f7] placeholder:text-[#8e8e93] placeholder:font-normal placeholder:text-[14px] p-0 m-0 leading-normal !border-none !outline-none !ring-0 focus:!outline-none focus:!ring-0 shadow-none"
                        style={{
                          fontSize: '14px',
                          fontWeight: 500,
                          fontFamily: 'var(--apple-font, -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "SF Pro", sans-serif)',
                          border: 'none',
                          outline: 'none',
                          boxShadow: 'none',
                          WebkitTapHighlightColor: 'transparent',
                        }}
                      />
                      {isPhoneValid && (
                        <Check size={13} className="text-emerald-500 flex-none shrink-0" />
                      )}
                    </div>

                    {/* Action buttons with reduced space between Approve and Delete */}
                    <div className="flex items-center gap-1 flex-none">
                      {/* Approve button: Round Blue with Check SVG icon matching height (w-9 h-9) */}
                      <button
                        type="button"
                        disabled={!isPhoneValid || isApproving}
                        onClick={() => handleApprove(record)}
                        className="w-9 h-9 rounded-full text-white bg-[#007aff] hover:bg-[#0071e3] active:scale-95 disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center flex-none shadow-xs"
                        aria-label="Approve"
                        title={isPhoneValid ? 'Approve & add to client records' : 'Enter 10-digit mobile number to approve'}
                      >
                        {isApproving ? (
                          <IosSpinner size={13} color="#ffffff" />
                        ) : (
                          <Check size={15} strokeWidth={2.5} />
                        )}
                      </button>

                      {/* Dismiss button: Round Delete button matching height (w-9 h-9) */}
                      <button
                        type="button"
                        onClick={() => setRecordToDelete(record)}
                        className="w-9 h-9 rounded-full text-[#ff3b30] hover:bg-[#ff3b30]/10 active:scale-95 transition-all flex items-center justify-center flex-none"
                        aria-label="Dismiss"
                        title="Dismiss / Delete"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })
          ) : (
            <motion.div
              key="empty-state"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="m-notif-empty flex flex-col items-center justify-center p-8 text-center text-[#8e8e93]"
            >
              <div className="w-14 h-14 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-500 mb-2">
                <Check size={28} strokeWidth={2.5} />
              </div>
              <strong className="text-sm font-bold text-black dark:text-white">
                All caught up!
              </strong>
              <p className="text-xs max-w-xs mt-1">
                No pending insurance policies. New policies scanned on desktop will appear here for review.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Touch-passable Bottom Gradient Shader */}
      <div
        className="m-pending-bottom-shader"
        aria-hidden="true"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0].clientY;
        }}
        onTouchMove={(e) => {
          if (touchStartY.current !== null && scrollRef.current) {
            const deltaY = touchStartY.current - e.touches[0].clientY;
            scrollRef.current.scrollTop += deltaY;
            touchStartY.current = e.touches[0].clientY;
          }
        }}
        onTouchEnd={() => {
          touchStartY.current = null;
        }}
        onTouchCancel={() => {
          touchStartY.current = null;
        }}
      />

      {/* Bottom Floating Toolbar: Frosted Glass Search Capsule */}
      <div ref={toolbarRef} className="m-pending-toolbar">
        <SearchField
          inputRef={searchInputRef}
          value={search}
          onChange={setSearch}
          label="Search pending policies"
          placeholder="Search"
          onFocus={() => {
            forceShow();
            document.body.classList.add('search-focused');
            window.dispatchEvent(new CustomEvent('mobile-search-focus', { detail: true }));
          }}
          onBlur={() => {
            document.body.classList.remove('search-focused');
            window.dispatchEvent(new CustomEvent('mobile-search-focus', { detail: false }));
          }}
        />
      </div>

      {/* Floating Centered Scroll to Top Button */}
      <ScrollToTopButton
        containerRef={scrollRef}
        bottomOffset="calc(max(16px, calc(var(--m-safe-bottom) + 8px)) + 52px)"
        watchDep={search}
      />

      {/* Delete Confirmation Dialog */}
      <IosDialog
        isOpen={!!recordToDelete}
        type="confirm"
        title="Remove Pending Policy?"
        message={
          recordToDelete
            ? `Are you sure you want to dismiss the pending policy for vehicle ${recordToDelete.vehicleNumber}? This action cannot be undone.`
            : ''
        }
        confirmText="Delete"
        cancelText="Cancel"
        destructive={true}
        onClose={() => setRecordToDelete(null)}
        onConfirm={async () => {
          if (recordToDelete) {
            const id = recordToDelete.id;
            setRecordToDelete(null);
            setSwipingIds((prev) => ({ ...prev, [id]: 'left' }));

            // Step 1: Wait for card to swipe out and clear (240ms)
            setTimeout(async () => {
              try {
                await onRemovePendingRecord(id);
              } finally {
                setSwipingIds((prev) => {
                  const next = { ...prev };
                  delete next[id];
                  return next;
                });
              }
            }, 240);
          }
        }}
      />
    </div>
  );
}

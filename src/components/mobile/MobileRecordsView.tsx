import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Plus, FileText } from "lucide-react";
import { LiquidGlassFab } from "./LiquidGlass";
import SearchField from "../desktop/SearchField";
import CategoryTransition from "../desktop/CategoryTransition";
import MobileChannelActions from "./MobileChannelActions";
import ScrollToTopButton from "../ScrollToTopButton";
import { getRecordSearchPlaceholder, type RecordsViewProps } from "../desktop/RecordsView";
import MobileRecordPeek, { type RecordPeek } from "./MobileRecordPeek";
import { useScrollHideToolbar } from "../../hooks/useScrollHideToolbar";
import { useVirtualWindow } from "../../hooks/useVirtualWindow";
import { formatRupeeDisplay, getPendingPaymentSummary } from "../../utils/pendingPayments";

type RecordRow = RecordsViewProps["records"][number];
const RecordItem = memo(function RecordItem({
  record,
  onEditRecord,
  onMessageRecord,
  onPreviewRecord,
  onReceivePayment,
}: {
  record: RecordRow;
  onEditRecord: (record: RecordRow) => void;
  onMessageRecord: (record: RecordRow, channel: "whatsapp" | "sms") => void;
  onPreviewRecord: (record: RecordRow, anchor: DOMRect) => void;
  onReceivePayment?: (record: RecordRow) => void;
}) {
  const hit = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const start = useRef<{ x: number; y: number }>();
  const held = useRef(false);
  const cancel = () => {
    clearTimeout(timer.current);
    start.current = undefined;
  };
  useEffect(() => cancel, []);
  return (
    <li className="m-record-row">
      <motion.button
        ref={hit}
        className="m-record-hit"
        data-motion-press
        whileTap={{ scale: 0.985 }}
        transition={{ type: "spring", stiffness: 480, damping: 30 }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          held.current = false;
          start.current = { x: event.clientX, y: event.clientY };
          timer.current = setTimeout(() => {
            held.current = true;
            if (hit.current) onPreviewRecord(record, hit.current.getBoundingClientRect());
          }, 450);
        }}
        onPointerMove={(event) => {
          if (
            start.current &&
            Math.hypot(
              event.clientX - start.current.x,
              event.clientY - start.current.y
            ) > 10
          )
            cancel();
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onPointerLeave={cancel}
        onContextMenu={(event) => {
          event.preventDefault();
          cancel();
          if (!held.current && hit.current)
            onPreviewRecord(record, hit.current.getBoundingClientRect());
          held.current = true;
        }}
        onClick={() => {
          if (held.current) {
            held.current = false;
            return;
          }
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          onEditRecord(record);
        }}
        aria-label={`Edit ${record.clientName}, ${record.vehicleNumber}`}
      >
        <strong>{record.vehicleNumber}</strong>
        <span>
          {record.clientName || "Unnamed client"}
          {record.type === "pending" && record.amount ? (() => {
            const summary = getPendingPaymentSummary(record.pendingSection);
            return ` · ₹${record.amount}${summary.hasPartialHistory ? ` (paid ₹${formatRupeeDisplay(summary.paidTotal)})` : ""}`;
          })() : ""}
        </span>
      </motion.button>
      <MobileChannelActions
        compact
        clientName={record.clientName}
        vehicleNumber={record.vehicleNumber}
        onPayment={
          record.type === "pending" && onReceivePayment
            ? () => onReceivePayment(record)
            : undefined
        }
        onSms={() => onMessageRecord(record, "sms")}
        onWhatsApp={() => onMessageRecord(record, "whatsapp")}
      />
    </li>
  );
});
function MobileRecordsView(p: RecordsViewProps) {
  const [preview, setPreview] = useState<RecordPeek | null>(null);
  const pendingEdit = useRef<RecordRow | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const { onScroll, forceShow, reset } = useScrollHideToolbar(toolbarRef, { bodyClass: 'records-scroll-hiding' });
  const win = useVirtualWindow({
    itemCount: p.records.length,
    estimatedRowHeight: 54,
    containerRef: scrollRef,
    overscan: 16,
    threshold: 120,
    resetKey: p.type,
  });
  const visibleRecords = win.isVirtualized ? p.records.slice(win.startIndex, win.endIndex) : p.records;
  const handlePreviewRecord = useCallback((record: RecordRow, anchor: DOMRect) => {
    setPreview({ record, anchor });
  }, []);

  useEffect(() => {
    pendingEdit.current = null;
    setPreview(null);
    reset(); // reset scroll-hide state when tab changes
  }, [p.type, reset]);
  useEffect(() => {
    return () => {
      document.body.classList.remove('search-focused');
      document.body.classList.remove('records-scroll-hiding'); // clean up on unmount
      window.dispatchEvent(new CustomEvent('mobile-search-focus', { detail: false }));
    };
  }, []);
  return (
    <div className="m-records">
      <CategoryTransition value={p.type}>
        <div
          ref={scrollRef}
          className="m-record-scroll"
          onScroll={(e) => {
            onScroll(e);
            win.onScroll();
          }}
        >
          {p.records.length ? (
            <ul className="m-record-list">
              {win.topSpacerPx > 0 && (
                <li
                  aria-hidden="true"
                  className="m-record-spacer"
                  style={{ height: win.topSpacerPx, listStyle: 'none', pointerEvents: 'none' }}
                />
              )}
              {visibleRecords.map((record) => (
                <RecordItem
                  key={record.id}
                  record={record}
                  onEditRecord={p.onEdit}
                  onMessageRecord={p.onMessage}
                  onPreviewRecord={handlePreviewRecord}
                  onReceivePayment={p.onReceivePayment}
                />
              ))}
              {win.bottomSpacerPx > 0 && (
                <li
                  aria-hidden="true"
                  className="m-record-spacer"
                  style={{ height: win.bottomSpacerPx, listStyle: 'none', pointerEvents: 'none' }}
                />
              )}
            </ul>
          ) : (
            <div className="m-empty">
              <FileText size={30} />
              <h2>{p.search ? "No matching records" : "No records yet"}</h2>
              <p>
                {p.search
                  ? "Try a name, vehicle or phone number."
                  : "Add your first client to this category."}
              </p>
              <motion.button
                className="glass-button primary"
                onClick={p.search ? () => p.onSearch("") : p.onAdd}
                whileTap={{ scale: 0.95 }}
                transition={{ type: "spring", stiffness: 450, damping: 25 }}
              >
                {p.search ? "Clear search" : "Add record"}
              </motion.button>
            </div>
          )}
        </div>
      </CategoryTransition>
      {/* Bottom gradient shader: smooth fade preventing accidental clicks on scrolled records */}
      <div
        className="m-record-bottom-shader"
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
      <div ref={toolbarRef} className="m-record-toolbar" data-tour-id="tour-record-search">
        <SearchField
          inputRef={p.searchRef}
          value={p.search}
          onChange={p.onSearch}
          label="Search client records"
          placeholder={getRecordSearchPlaceholder(p.type, true)}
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
        <LiquidGlassFab
          className="m-add"
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            document.body.classList.remove('search-focused');
            p.onAdd();
          }}
          icon={Plus}
          aria-label="New record"
          data-tour-id="tour-add-record"
        />
      </div>
      <ScrollToTopButton
        containerRef={scrollRef}
        bottomOffset="calc(var(--mobile-bottom) + 54px)"
        watchDep={p.type}
      />
      {createPortal(
        <AnimatePresence
          onExitComplete={() => {
            const record = pendingEdit.current;
            pendingEdit.current = null;
            if (record) p.onEdit(record);
          }}
        >
          {preview && (
            <MobileRecordPeek
              key={preview.record.id}
              {...preview}
              onClose={() => setPreview(null)}
              onEdit={() => {
                pendingEdit.current = preview.record;
                setPreview(null);
              }}
            />
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}

export default memo(MobileRecordsView);

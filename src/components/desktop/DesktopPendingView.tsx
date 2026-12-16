import { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import IosSpinner from '../icons/IosSpinner';
import {
  RefreshCw,
  Check,
  Trash2,
  Calendar,
  Shield,
  Phone,
} from 'lucide-react';
import { PendingInsuranceRecord, BranchId } from '../../types';
import SearchField from './SearchField';
import ScrollToTopButton from '../ScrollToTopButton';
import IosDialog from '../IosDialog';
import {
  getIntakeFolderPath,
  setIntakeFolderPath,
  promptIntakeFolder,
  isElectronPDFIntakeAvailable,
  scanIntakeFolderDetailed,
  requestIntakeCatchup,
  FolderScanProgress,
} from '../../services/pdfFolderWatcher';

interface Props {
  activeBranch: BranchId;
  activeYear: string;
  availableYears?: string[];
  pendingRecords: PendingInsuranceRecord[];
  insuranceCompanies?: string[];
  onRemovePendingRecord: (id: string) => Promise<void>;
  onApproveRecord: (record: PendingInsuranceRecord, phoneNumber: string) => Promise<void>;
  onBatchApproveRecords?: (items: { record: PendingInsuranceRecord; phoneNumber: string }[]) => Promise<void>;
  onAddPendingRecords: (records: PendingInsuranceRecord[]) => Promise<{ autoApproved: number; addedToPending: number; total: number } | number>;
}

export default function DesktopPendingView({
  activeBranch,
  activeYear,
  pendingRecords,
  insuranceCompanies = [],
  onRemovePendingRecord,
  onApproveRecord,
  onBatchApproveRecords,
  onAddPendingRecords,
}: Props) {
  const [search, setSearch] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [isBatchApproving, setIsBatchApproving] = useState(false);
  const [scanProgress, setScanProgress] = useState<FolderScanProgress | null>(null);
  const [editingPhones, setEditingPhones] = useState<Record<string, string>>({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<PendingInsuranceRecord | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const [visibleCount, setVisibleCount] = useState(80);

  const showStatus = (msg: string, duration = 4500) => {
    if (!isMountedRef.current) return;
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
    }
    setStatusMessage(msg);
    statusTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) {
        setStatusMessage(null);
      }
      statusTimerRef.current = null;
    }, duration);
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (statusTimerRef.current) {
        clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setVisibleCount(80);
  }, [activeBranch, activeYear, search]);

  // Automatically pick up newly saved PDFs whenever opening Pending Policies (without needing manual click)
  useEffect(() => {
    if (!isElectronPDFIntakeAvailable() || !activeYear) return;
    if (!getIntakeFolderPath(activeBranch, activeYear)) return;
    requestIntakeCatchup(activeBranch, activeYear);
  }, [activeBranch, activeYear]);

  // Filter records by active branch and search query
  const filteredRecords = useMemo(() => {
    return pendingRecords.filter((rec) => {
      if (rec.branchId !== activeBranch) return false;
      if (activeYear && rec.year && rec.year !== activeYear) return false;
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
  }, [pendingRecords, activeBranch, activeYear, search]);

  const handleManualScan = async (forceRescan = false) => {
    let currentFolder = getIntakeFolderPath(activeBranch, activeYear);
    if (!currentFolder) {
      if (!isElectronPDFIntakeAvailable() && typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
        const picked = await promptIntakeFolder(activeBranch, activeYear);
        if (picked) {
          setIntakeFolderPath(activeBranch, activeYear, picked);
          currentFolder = picked;
        }
      }
    }

    if (!currentFolder) {
      showStatus(`Please link a folder for ${activeYear || 'current year'} in Settings first.`);
      return;
    }

    setIsScanning(true);
    setScanProgress(null);
    try {
      const scanResult = await scanIntakeFolderDetailed(
        currentFolder,
        activeYear,
        activeBranch,
        (prog) => {
          setScanProgress(prog);
        },
        insuranceCompanies,
        { forceRescan },
      );

      if (scanResult.totalFiles === 0) {
        showStatus('No policy PDFs found in selected folder.', 4500);
        return;
      }

      if (!forceRescan && scanResult.newFilesCount === 0) {
        showStatus(`All ${scanResult.totalFiles} PDFs already scanned — no new files.`, 4500);
        return;
      }

      const res = await onAddPendingRecords(scanResult.records);
      const autoApproved = typeof res === 'object' ? res.autoApproved : 0;
      const added = typeof res === 'object' ? res.addedToPending : res;
      const label = forceRescan ? `Re-scanned ${scanResult.newFilesCount}` : `Scanned ${scanResult.newFilesCount} new`;

      if (autoApproved > 0 && added > 0) {
        showStatus(
          `${label} PDFs — Auto-approved ${autoApproved} renewals to ${activeYear}, added ${added} new to Pending!`,
          5500,
        );
      } else if (autoApproved > 0) {
        showStatus(
          `${label} PDFs — All ${autoApproved} renewals auto-added to ${activeYear}!`,
          5000,
        );
      } else if (added > 0) {
        showStatus(
          `${label} PDFs — Added ${added} new pending records!`,
          5000,
        );
      } else if (scanResult.records.length > 0) {
        showStatus(
          `${label} PDFs — All already up to date in ${activeYear}.`,
          4500,
        );
      } else {
        showStatus(
          `${label} PDFs — No new matching insurance policies found.`,
          4500,
        );
      }
    } catch (err) {
      console.error('Scan error:', err);
      showStatus('Error reading folder.', 4000);
    } finally {
      if (isMountedRef.current) {
        setIsScanning(false);
        setScanProgress(null);
      }
    }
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
    try {
      await onBatchApproveRecords(validApprovedItems);
      showStatus(`Approved ${validApprovedItems.length} records!`, 4000);
    } catch (err) {
      console.error('Batch approve error:', err);
      showStatus('Error approving records.', 4000);
    } finally {
      setIsBatchApproving(false);
    }
  };

  const handlePhoneChange = (id: string, value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, 10);
    setEditingPhones((prev) => ({ ...prev, [id]: cleaned }));
  };

  const handleApprove = async (record: PendingInsuranceRecord) => {
    const phone = (editingPhones[record.id] ?? record.phoneNumber).trim();
    if (phone.length < 10) return;

    setApprovingId(record.id);
    try {
      await onApproveRecord(record, phone);
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <div
      data-tour-id="tour-pending-view"
      className="glass-scroll-page flex flex-col h-full overflow-hidden !p-[16px_18px_20px] gap-3.5"
      style={{
        fontFamily: 'var(--apple-font, -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "SF Pro", "Helvetica Neue", sans-serif)',
      }}
    >
      {/* Header Toolbar — One line, exact spacing matching Reference Image 1 */}
      <div className="glass-page-heading mb-0 flex items-center justify-between gap-4 flex-none">
        {/* Left: Title + Subtitle */}
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="text-[24px] font-semibold tracking-[-0.374px] text-black dark:text-white leading-[1.2] m-0 mb-1">
              Pending policy intake
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#007aff]/15 text-[#007aff]">
              {filteredRecords.length} pending
            </span>
          </div>
          <p className="text-[14px] text-[#8e8e93] m-0 leading-[1.47] tracking-[-0.374px]">
            Review newly scanned policy PDFs, add mobile numbers, and approve to client records.
          </p>
        </div>

        {/* Right side: Animated Status Feedback + Bigger Search Bar + Scan Now Button */}
        <div className="flex items-center gap-3 flex-none">
          <AnimatePresence mode="wait">
            {statusMessage && (
              <motion.div
                key={statusMessage}
                initial={{ opacity: 0, scale: 0.94, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: -4 }}
                transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#007aff]/10 dark:bg-[#007aff]/15 text-[#007aff] dark:text-[#0a84ff] border border-[#007aff]/20 shadow-xs whitespace-nowrap"
                title={statusMessage}
              >
                <Check size={13} className="text-[#007aff] dark:text-[#0a84ff] flex-none" />
                <span>{statusMessage}</span>
              </motion.div>
            )}

            {isScanning && (
              <motion.div
                key="scanning"
                initial={{ opacity: 0, scale: 0.94, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: -4 }}
                transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#007aff]/10 dark:bg-[#007aff]/15 text-[#007aff] dark:text-[#0a84ff] border border-[#007aff]/20 shadow-xs whitespace-nowrap"
              >
                <IosSpinner size={13} className="flex-none" />
                <span>
                  {scanProgress
                    ? `Scanning ${scanProgress.current}/${scanProgress.total}...`
                    : 'Scanning folder...'}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Search bar — Made bigger as requested */}
          <div className="w-80 max-w-sm">
            <SearchField
              value={search}
              onChange={setSearch}
              label="Search"
              placeholder="Search by vehicle, client, policy..."
            />
          </div>

          {validApprovedItems.length >= 2 && onBatchApproveRecords && (
            <button
              type="button"
              className="glass-button secondary flex items-center gap-1.5 text-xs py-2 px-3.5 rounded-full text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/10 transition-all font-semibold shadow-xs"
              onClick={handleBatchApprove}
              disabled={isBatchApproving}
            >
              {isBatchApproving ? <IosSpinner size={13} /> : <Check size={13} strokeWidth={2.5} />}
              <span>{isBatchApproving ? 'Approving...' : `Approve All (${validApprovedItems.length})`}</span>
            </button>
          )}

          <button
            type="button"
            data-tour-id="tour-pending-scan"
            className="glass-button primary flex items-center gap-1.5 text-xs py-2 px-3.5 rounded-full"
            onClick={() => void handleManualScan(false)}
            disabled={isScanning}
          >
            {isScanning ? (
              <IosSpinner size={13} color="#ffffff" />
            ) : (
              <RefreshCw size={13} />
            )}
            <span>{isScanning ? 'Scanning...' : 'Scan Now'}</span>
          </button>
        </div>
      </div>

      {/* Table / Cards Surface */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--desk-glass)] relative"
      >
        {filteredRecords.length > 0 ? (
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--apple-parchment)] border-b border-black/5 dark:border-white/10 text-[#8e8e93] uppercase tracking-wider font-semibold">
              <tr>
                <th className="py-3 px-4">Vehicle</th>
                <th className="py-3 px-4">Vehicle Name</th>
                <th className="py-3 px-4">Client Name</th>
                <th className="py-3 px-4">Insurance Company</th>
                <th className="py-3 px-4">Expiry Date</th>
                <th className="py-3 px-4">Mobile number</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/5">
              {(() => {
                const visibleRecords = filteredRecords.slice(0, visibleCount);
                const useRowMotion = visibleRecords.length <= 40;
                const renderCells = (record: PendingInsuranceRecord) => {
                  const currentPhone = editingPhones[record.id] ?? record.phoneNumber;
                  const isPhoneValid = currentPhone.trim().length === 10;
                  const isApproving = approvingId === record.id;
                  const vehicleModel = record.vehicleDetails || (record.notes ? record.notes.replace(/\s*\(Policy:.*?\)/i, '').replace(/\s*•\s*Policy:.*$/i, '').trim() : '');

                  return (
                    <>
                      {/* Vehicle Number Pill + Auto-match Badges */}
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span className="px-2.5 py-1 rounded-md text-xs font-bold font-sans bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 whitespace-nowrap">
                            {record.vehicleNumber}
                          </span>
                          {record.autoMatchedFromYear && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                              <span>🔄 From {record.autoMatchedFromYear}</span>
                            </span>
                          )}
                          {record.previousOwnerWarning && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25" title={record.previousOwnerWarning}>
                              <span>⚠️ {record.previousOwnerWarning}</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Vehicle Name */}
                      <td className="py-3 px-4 font-medium font-sans text-black dark:text-white truncate max-w-[200px]" title={vehicleModel || '-'}>
                        {vehicleModel || '-'}
                      </td>

                      {/* Client Name (Capitalized) */}
                      <td className="py-3 px-4 font-bold font-sans text-black dark:text-white uppercase tracking-tight">
                        {(record.clientName || 'UNKNOWN CLIENT').toUpperCase()}
                      </td>

                      {/* Company */}
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/5 dark:bg-white/10 text-[#6e6e73] dark:text-[#8e8e93] font-medium font-sans text-xs whitespace-nowrap">
                          <Shield size={12} className="text-[#007aff]" />
                          <span>{record.insuranceCompany}</span>
                        </span>
                      </td>

                      {/* Expiry Date */}
                      <td className="py-3 px-4 text-black dark:text-white font-medium font-sans whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Calendar size={13} className="text-[#8e8e93]" />
                          <span>{record.expiryDate}</span>
                        </div>
                      </td>

                      {/* Mobile Input — Compact Capsule Pill */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 max-w-[170px]">
                          <div
                            className={`flex items-center gap-1.5 w-full h-8 px-3 rounded-full border transition-all duration-200 ${
                              isPhoneValid
                                ? 'border-emerald-500/60 bg-emerald-500/10'
                                : 'border-black/10 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.04] focus-within:border-[#007aff] focus-within:ring-2 focus-within:ring-[#007aff]/20 focus-within:bg-white dark:focus-within:bg-[#2c2c2e]'
                            }`}
                          >
                            <Phone size={12} className={isPhoneValid ? 'text-emerald-500 flex-none shrink-0' : 'text-[#8e8e93] flex-none shrink-0'} />
                            <input
                              type="tel"
                              inputMode="numeric"
                              maxLength={10}
                              placeholder="10-digit mobile"
                              value={currentPhone}
                              onChange={(e) => handlePhoneChange(record.id, e.target.value)}
                              className="w-full bg-transparent text-[12px] font-sans font-medium !border-none !outline-none !ring-0 focus:!outline-none focus:!ring-0 shadow-none text-black dark:text-white placeholder:text-[#8e8e93]/60 placeholder:text-[11.5px] p-0 m-0 leading-normal"
                              style={{ border: 'none', outline: 'none', boxShadow: 'none' }}
                            />
                            {isPhoneValid && (
                              <Check size={12} className="text-emerald-500 flex-none" />
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Actions: Round Check SVG Button & Round Delete Button */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            className="w-8 h-8 rounded-full text-white bg-[#007aff] hover:bg-[#0071e3] active:scale-95 disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center shadow-xs"
                            onClick={() => handleApprove(record)}
                            disabled={!isPhoneValid || isApproving}
                            title={isPhoneValid ? 'Approve & add to client records' : 'Enter 10-digit mobile number to approve'}
                            aria-label="Approve"
                          >
                            {isApproving ? (
                              <IosSpinner size={13} color="#ffffff" />
                            ) : (
                              <Check size={14} strokeWidth={2.5} />
                            )}
                          </button>

                          <button
                            type="button"
                            className="w-8 h-8 rounded-full text-[#ff3b30] hover:bg-[#ff3b30]/10 active:scale-95 transition-all flex items-center justify-center"
                            onClick={() => setRecordToDelete(record)}
                            title="Dismiss / Delete"
                            aria-label="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </>
                  );
                };

                const rows = visibleRecords.map((record) =>
                  useRowMotion ? (
                    <motion.tr
                      key={record.id}
                      layout="position"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.2 } }}
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors group"
                    >
                      {renderCells(record)}
                    </motion.tr>
                  ) : (
                    <tr
                      key={record.id}
                      className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors group"
                    >
                      {renderCells(record)}
                    </tr>
                  ),
                );

                return useRowMotion ? <AnimatePresence initial={false}>{rows}</AnimatePresence> : rows;
              })()}
            </tbody>
          </table>
        ) : (
          <div className="flex flex-col items-center justify-center h-full p-8 text-center text-[#8e8e93]">
            <div className="w-16 h-16 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-500 mb-3">
              <Check size={32} strokeWidth={2.5} />
            </div>
            <strong className="text-base font-bold text-black dark:text-white">
              All caught up! No pending policies for {activeYear || 'current year'}.
            </strong>
            <p className="text-xs max-w-sm mt-1 leading-relaxed">
              New policy PDFs placed into your linked folder will be scanned and appear here automatically.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#007aff] bg-[#007aff]/10 hover:bg-[#007aff]/15 transition-all"
                onClick={() => void handleManualScan(false)}
                disabled={isScanning}
              >
                Scan for new PDFs
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-full text-xs font-medium text-[#8e8e93] hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-all"
                onClick={() => void handleManualScan(true)}
                disabled={isScanning}
              >
                Re-scan all
              </button>
            </div>
          </div>
        )}

        {filteredRecords.length > visibleCount && (
          <div className="flex justify-center py-3 border-t border-black/5 dark:border-white/5">
            <button
              type="button"
              className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#007aff] bg-[#007aff]/10 hover:bg-[#007aff]/15 transition-colors"
              onClick={() => setVisibleCount((c) => c + 80)}
            >
              Show 80 more ({filteredRecords.length - visibleCount} remaining)
            </button>
          </div>
        )}

        <ScrollToTopButton containerRef={containerRef} bottomOffset={20} />
      </div>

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
            await onRemovePendingRecord(id);
          }
        }}
      />
    </div>
  );
}

import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import AppleModalSurface from './AppleModalSurface';
import IosSpinner from './icons/IosSpinner';
import {
  Shield,
  FileText,
  Activity,
  FileCheck,
  Clock,
  Layers,
  Download,
  Check,
  X,
  Building2,
} from 'lucide-react';
import { ClientRecord, YearData, BranchId } from '../types';
import { exportClientRecords, ExportCategory } from '../utils/exportRecords';

export interface ExportPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  yearDataList: YearData[];
  activeYear?: string;
  activeBranch?: BranchId;
  onSuccessMessage?: (msg: string) => void;
}

interface CategoryOption {
  id: ExportCategory;
  name: string;
  gujName: string;
  icon: React.ElementType;
  color: string;
  bgLight: string;
}

const CATEGORIES: CategoryOption[] = [
  {
    id: 'insurance',
    name: 'Insurance',
    gujName: 'વીમો',
    icon: Shield,
    color: '#007aff',
    bgLight: 'rgba(0, 122, 255, 0.12)',
  },
  {
    id: 'puc',
    name: 'PUC',
    gujName: 'PUC',
    icon: FileText,
    color: '#34c759',
    bgLight: 'rgba(52, 199, 89, 0.12)',
  },
  {
    id: 'fitness',
    name: 'Fitness',
    gujName: 'ફિટનેસ',
    icon: Activity,
    color: '#ff9500',
    bgLight: 'rgba(255, 149, 0, 0.12)',
  },
  {
    id: 'registration',
    name: 'Registration',
    gujName: 'રજીસ્ટ્રેશન',
    icon: FileCheck,
    color: '#af52de',
    bgLight: 'rgba(175, 82, 222, 0.12)',
  },
  {
    id: 'pending',
    name: 'Pending Due',
    gujName: 'બાકી રકમ',
    icon: Clock,
    color: '#ff3b30',
    bgLight: 'rgba(255, 59, 48, 0.12)',
  },
  {
    id: 'all',
    name: 'All Records',
    gujName: 'બધા રેકોર્ડ',
    icon: Layers,
    color: '#5856d6',
    bgLight: 'rgba(88, 86, 214, 0.12)',
  },
];

const APPLE_FONT_STYLE: React.CSSProperties = {
  fontFamily:
    'var(--apple-font, "SF Pro Display", "SF Pro Text", -apple-system, BlinkMacSystemFont, "SF Pro", "Helvetica Neue", sans-serif)',
};

export default function ExportPdfModal({
  isOpen,
  onClose,
  yearDataList,
  activeYear,
  activeBranch = 'jamkandorna',
  onSuccessMessage,
}: ExportPdfModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<ExportCategory>('insurance');
  const [selectedYear, setSelectedYear] = useState<string>(activeYear || 'all');
  const [isExporting, setIsExporting] = useState(false);

  // Available years from yearDataList
  const availableYears = useMemo(() => {
    const list = yearDataList.map((y) => y.year).filter(Boolean);
    const unique = Array.from(new Set(list)).sort().reverse();
    return unique;
  }, [yearDataList]);

  // Filter records for the chosen year and category
  const targetRecords = useMemo(() => {
    let recs: ClientRecord[] = [];
    if (selectedYear === 'all') {
      recs = yearDataList.flatMap((y) => y.records);
    } else {
      const yData = yearDataList.find((y) => y.year === selectedYear);
      recs = yData ? yData.records : [];
    }

    if (selectedCategory === 'all') {
      return recs;
    }

    return recs.filter((r) => {
      const section = (r as any)[selectedCategory];
      if (!section) return false;
      if (selectedCategory === 'pending') {
        return Boolean(section.amount && String(section.amount).trim() !== '' && section.amount !== '0');
      }
      return Boolean(section.expiryDate);
    });
  }, [yearDataList, selectedYear, selectedCategory]);

  const handleExport = async () => {
    if (!targetRecords.length || isExporting) return;
    setIsExporting(true);

    try {
      const branchLabel = activeBranch === 'dhoraji' ? 'Dhoraji' : 'Jamkandorna';
      const yearLabel = selectedYear === 'all' ? 'All Years' : selectedYear;

      const result = await exportClientRecords({
        records: targetRecords,
        category: selectedCategory,
        yearLabel,
        branchName: branchLabel,
        includeJsonBackup: false,
      });

      if (result && !result.cancelled) {
        onSuccessMessage?.(`PDF report saved successfully (${result.pdfFileName})`);
        onClose();
      }
    } catch (err) {
      console.error('PDF export error:', err);
    } finally {
      setIsExporting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <AppleModalSurface
          onClose={onClose}
          zIndexClass="z-[200]"
          containerClassName="p-3 sm:p-4"
          panelClassName="w-full max-w-sm sm:max-w-md md:max-w-2xl max-h-[92vh] overflow-hidden rounded-[28px] bg-white dark:bg-[#1c1c1e] border border-black/10 dark:border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.18)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.65)] flex flex-col"
          panelStyle={APPLE_FONT_STYLE}
          ariaLabel="Export Client Records PDF"
        >
          {({ onHeaderPointerDown }) => (
            <>
              {/* Header */}
              <div
                onPointerDown={onHeaderPointerDown}
                className="flex items-center justify-between px-4 pt-3 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3 border-b border-black/5 dark:border-white/10 flex-none"
              >
                <div className="flex flex-col">
                  <h2 className="text-[16px] sm:text-[17px] font-bold text-black dark:text-white tracking-tight">
                    Export Client Records PDF
                  </h2>
                  <div className="flex items-center gap-1.5 text-[11.5px] sm:text-[12px] text-[#8e8e93] font-medium mt-0.5">
                    <Building2 size={12} className="text-[#007aff]" />
                    <span>Branch: {activeBranch === 'dhoraji' ? 'Dhoraji' : 'Jamkandorna'}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center bg-black/5 dark:bg-white/10 text-[#8e8e93] hover:text-black dark:hover:text-white active:scale-95 transition-all"
                  aria-label="Close"
                >
                  <X size={15} />
                </button>
              </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4 space-y-3 sm:space-y-4">
              {/* Category Selector Grid: 2 columns on mobile, 3 columns on desktop (3 * 2 grid) */}
              <div>
                <label className="text-[12px] sm:text-[13px] font-semibold text-[#8e8e93] dark:text-[#98989d] block mb-1.5 sm:mb-2">
                  Select Category
                </label>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-2.5">
                  {CATEGORIES.map((cat) => {
                    const isSelected = selectedCategory === cat.id;
                    const Icon = cat.icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`export-category-card relative flex items-center gap-1.5 sm:gap-2.5 p-2 sm:p-2.5 rounded-[14px] sm:rounded-2xl border transition-all duration-150 text-left active:scale-[0.98] ${
                          isSelected
                            ? 'border-[#007aff] bg-[#007aff]/10 dark:bg-[#007aff]/20 shadow-xs ring-1 ring-[#007aff]'
                            : 'border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <span
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center flex-none"
                          style={{
                            backgroundColor: cat.bgLight,
                            color: cat.color,
                          }}
                        >
                          <Icon size={15} strokeWidth={2} />
                        </span>
                        <div className="flex flex-col min-w-0 flex-1 pr-1.5 sm:pr-2">
                          <strong className="text-[12px] sm:text-[13px] font-semibold text-black dark:text-white whitespace-nowrap tracking-tight leading-tight">
                            {cat.name}
                          </strong>
                          <small className="text-[10px] sm:text-[11px] text-[#8e8e93] leading-tight mt-0.5 truncate">
                            {cat.gujName}
                          </small>
                        </div>
                        {isSelected && (
                          <span className="absolute top-2 right-2 w-3.5 h-3.5 rounded-full bg-[#007aff] text-white flex items-center justify-center shadow-xs">
                            <Check size={9} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Working Year Picker */}
              <div>
                <label className="text-[12px] sm:text-[13px] font-semibold text-[#8e8e93] dark:text-[#98989d] block mb-1.5 sm:mb-2">
                  Working Year
                </label>
                <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                  {availableYears.map((yr) => {
                    const isSelected = selectedYear === yr;
                    const isActive = yr === activeYear;
                    return (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setSelectedYear(yr)}
                        className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-all ${
                          isSelected
                            ? 'bg-[#007aff] text-white shadow-xs'
                            : 'bg-black/5 dark:bg-white/10 text-black dark:text-white hover:bg-black/10 dark:hover:bg-white/15'
                        }`}
                      >
                        <span>{yr}</span>
                        {isActive && <small className="ml-1 opacity-75">(Active)</small>}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedYear('all')}
                    className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-all ${
                      selectedYear === 'all'
                        ? 'bg-[#007aff] text-white shadow-xs'
                        : 'bg-black/5 dark:bg-white/10 text-black dark:text-white hover:bg-black/10 dark:hover:bg-white/15'
                    }`}
                  >
                    All Years
                  </button>
                </div>
              </div>

              {/* Record Summary Badge */}
              <div className="flex items-center justify-between py-2 px-3 sm:py-2.5 sm:px-3.5 rounded-xl sm:rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10">
                <span className="text-[11.5px] sm:text-xs text-[#8e8e93] font-medium">Matching records:</span>
                <span
                  className={`text-[11.5px] sm:text-xs font-bold px-2 py-0.5 rounded-full ${
                    targetRecords.length > 0
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-black/5 dark:bg-white/10 text-[#8e8e93]'
                  }`}
                >
                  {targetRecords.length > 0
                    ? `✓ ${targetRecords.length} records ready`
                    : 'No records found'}
                </span>
              </div>
            </div>

            {/* Footer Buttons: Capsule shaped line-filling buttons */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 px-4 py-3 sm:px-5 sm:py-3.5 bg-black/[0.02] dark:bg-white/[0.02] border-t border-black/5 dark:border-white/10 flex-none w-full">
              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 sm:h-11 px-3 sm:px-4 rounded-full text-[14px] sm:text-[15px] font-semibold text-black dark:text-white bg-[#e5e5ea] dark:bg-[#3a3a3c] hover:bg-[#d1d1d6] dark:hover:bg-[#48484a] active:scale-[0.98] transition-all flex items-center justify-center"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleExport}
                disabled={targetRecords.length === 0 || isExporting}
                className="w-full h-10 sm:h-11 px-3 sm:px-4 rounded-full text-[14px] sm:text-[15px] font-semibold text-white bg-[#007aff] hover:bg-[#0071e3] active:bg-[#005bb5] active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm"
              >
                {isExporting ? (
                  <IosSpinner size={15} color="#ffffff" />
                ) : (
                  <Download size={15} strokeWidth={2.2} />
                )}
                <span>{isExporting ? 'Preparing...' : 'Export PDF'}</span>
              </button>
            </div>
            </>
          )}
        </AppleModalSurface>
      )}
    </AnimatePresence>,
    document.body
  );
}

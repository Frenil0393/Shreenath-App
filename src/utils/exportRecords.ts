import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem, WriteFileOptions } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { BranchLedgerEntry, ClientRecord, RecordType } from '../types';
import appBrandLogoUrl from '../../App Icon/PC Icon.png';
import brandWordmarkUrl from '../assets/brand-wordmark.png';
import interRegularFontUrl from '../assets/fonts/Inter-Regular.ttf';
import interBoldFontUrl from '../assets/fonts/Inter-Bold.ttf';
import {
  computeBranchLedgerSummary,
  formatLedgerDateShort,
  getLedgerNetStatusCopy,
  type BranchLedgerTimelineRow,
} from './branchLedger';
import { requestStoragePermission } from './permissions';

export type ExportCategory = RecordType | 'all';
export type PdfReportThemeKey = ExportCategory | 'ledger';

const CATEGORY_SECTION_TITLES: Record<RecordType, string> = {
  insurance: 'Insurance Policies',
  puc: 'PUC Certificates',
  fitness: 'Fitness Certificates',
  registration: 'Vehicle Registrations',
  pending: 'Pending Due Payments',
};

const isNative = () => Capacitor.isNativePlatform();
const isElectronDesktop = () =>
  typeof window !== 'undefined' && Boolean((window as any)?.electronAPI?.saveShreenathFiles);

import {
  SHARED_EXPORT_FOLDER,
  SHARED_DOWNLOAD_FOLDER,
  SHARED_PDF_SUBFOLDER,
  SHARED_BACKUP_SUBFOLDER,
  SHARED_DOWNLOAD_FOLDER_LABEL,
} from './exportPaths';

export {
  SHARED_EXPORT_FOLDER,
  SHARED_DOWNLOAD_FOLDER,
  SHARED_PDF_SUBFOLDER,
  SHARED_BACKUP_SUBFOLDER,
  SHARED_DOWNLOAD_FOLDER_LABEL,
};

const INTERNAL_EXPORT_FOLDER = 'ShreenathAutoAppData';

type NativeWriteOptions = Omit<WriteFileOptions, 'data'> & { data: string | Uint8Array };

const sanitizeFileName = (value: string) =>
  value
    .trim()
    .replace(/[^a-z0-9\-_. ]/gi, '')
    .replace(/\s+/g, '-');

const sanitizeFolderName = (value: string) => {
  const normalized = value
    .trim()
    .replace(/[^a-z0-9\-_/ ]/gi, '')
    .replace(/\s+/g, ' ');

  return normalized
    .split('/')
    .map(segment => segment.replace(/\.+/g, '.'))
    .filter(segment => segment && segment !== '.' && segment !== '..')
    .join('/');
};

const formatDate = (value?: string) => {
  if (!value) {
    return 'Not set';
  }

  const trimmed = String(value).trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthName = months[Number(mm) - 1];
    if (monthName) {
      return `${dd} ${monthName} ${yyyy}`;
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }

  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const ensureDirectory = async (directory: Directory, path: string) => {
  try {
    await Filesystem.mkdir({
      directory,
      path,
      recursive: true,
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      const message = error.message?.toLowerCase?.() ?? '';
      if (message.includes('exist')) {
        return;
      }
    }
    console.error('Failed to create directory', error);
    throw error;
  }
};

const formatVehicleNumber = (value?: string) => (value ? value.trim().toUpperCase() : '');

const toBase64 = (buffer: Uint8Array): string => {
  if (typeof btoa !== 'function') {
    throw new Error('Base64 encoding is not supported in this environment.');
  }

  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < buffer.length; offset += chunkSize) {
    const chunk = buffer.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
};

const writeNativeFile = async (options: NativeWriteOptions) => {
  const { data, ...rest } = options;
  const normalizedData: string = typeof data === 'string' ? data : toBase64(data);
  const payload: WriteFileOptions = {
    ...rest,
    data: normalizedData,
  };

  if (typeof data !== 'string') {
    payload.encoding = undefined;
  }

  await Filesystem.writeFile(payload);
  try {
    return await Filesystem.getUri({
      directory: payload.directory,
      path: payload.path,
    });
  } catch (error) {
    console.warn('Failed to resolve native URI', error);
    const fallbackDirectory = payload.directory ?? Directory.Data;
    return {
      uri: `${fallbackDirectory}:${payload.path}`,
    };
  }
};

const describeTargetFolder = (directory: Directory, folderPath: string) => {
  const normalized = folderPath.replace(/^\/+/, '');
  switch (directory) {
    case Directory.Documents:
      return `Documents/${normalized}`;
    case Directory.ExternalStorage: {
      const lower = normalized.toLowerCase();
      if (lower.startsWith('download')) {
        const suffix = normalized.slice('download'.length).replace(/^\/+/, '');
        return suffix ? `Downloads/${suffix}` : 'Downloads';
      }
      return `External storage/${normalized}`;
    }
    default:
      return normalized;
  }
};

const scanSharedFile = async (directory: Directory, path: string, mimeType: string) => {
  const plugin = Filesystem as typeof Filesystem & {
    scanFile?: (options: { path?: string; directory?: Directory; uri?: string; mimeType?: string }) => Promise<void>;
  };
  if (typeof plugin.scanFile !== 'function') {
    return;
  }

  try {
    await plugin.scanFile({ directory, path, mimeType });
  } catch (error) {
    console.warn('Failed to trigger media scan', error);
  }
};

type RgbColor = readonly [number, number, number];

interface ReportThemePalette {
  headerFill: RgbColor;
  accent: RgbColor;
  tintFill: RgbColor;
  badgeText: string;
}

const REPORT_THEMES: Record<PdfReportThemeKey, ReportThemePalette> = {
  insurance: {
    headerFill: [20, 58, 102],
    accent: [0, 102, 204],
    tintFill: [238, 245, 255],
    badgeText: 'INSURANCE POLICIES',
  },
  puc: {
    headerFill: [20, 83, 45],
    accent: [21, 128, 61],
    tintFill: [236, 253, 245],
    badgeText: 'PUC CERTIFICATES',
  },
  fitness: {
    headerFill: [124, 45, 18],
    accent: [194, 65, 12],
    tintFill: [255, 247, 237],
    badgeText: 'FITNESS CERTIFICATES',
  },
  registration: {
    headerFill: [76, 29, 149],
    accent: [109, 40, 217],
    tintFill: [245, 243, 255],
    badgeText: 'VEHICLE REGISTRATIONS',
  },
  pending: {
    headerFill: [136, 19, 55],
    accent: [190, 18, 60],
    tintFill: [255, 241, 242],
    badgeText: 'PENDING PAYMENTS',
  },
  all: {
    headerFill: [30, 41, 59],
    accent: [15, 76, 129],
    tintFill: [241, 245, 249],
    badgeText: 'ALL CLIENT RECORDS',
  },
  ledger: {
    headerFill: [15, 76, 92],
    accent: [14, 116, 144],
    tintFill: [236, 254, 255],
    badgeText: 'BRANCH HISAB LEDGER',
  },
};

const INK_PRIMARY: RgbColor = [15, 23, 42];
const INK_BODY: RgbColor = [30, 41, 59];
const INK_MUTED: RgbColor = [100, 116, 139];
const BORDER_SUBTLE: RgbColor = [203, 213, 225];
const BORDER_INNER: RgbColor = [226, 232, 240];
const ZEBRA_ALT_FILL: RgbColor = [248, 250, 252];
const META_BAND_FILL: RgbColor = [241, 245, 249];

type PdfImageAssetMeta = {
  dataUrl: string;
  aspectRatio: number;
};

type PdfBrandImages = {
  icon: PdfImageAssetMeta | null;
  wordmark: PdfImageAssetMeta | null;
};

const imageMetaCache = new Map<string, Promise<PdfImageAssetMeta | null>>();

const readBlobAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

const measureImage = (dataUrl: string) =>
  new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.width || 1, height: image.height || 1 });
    image.onerror = reject;
    image.src = dataUrl;
  });

const loadPdfImageMeta = (assetUrl: string, label: string): Promise<PdfImageAssetMeta | null> => {
  const existing = imageMetaCache.get(assetUrl);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    try {
      if (typeof fetch !== 'function' || typeof Image === 'undefined') {
        return null;
      }
      const response = await fetch(assetUrl);
      if (!response.ok) {
        throw new Error(`Failed to load PDF ${label} asset (${response.status})`);
      }
      const blob = await response.blob();
      const dataUrl = await readBlobAsDataUrl(blob);
      const { width, height } = await measureImage(dataUrl);
      const aspectRatio = width / Math.max(height, 1);
      return { dataUrl, aspectRatio };
    } catch (error) {
      console.warn(`Unable to prepare PDF ${label}`, error);
      return null;
    }
  })();

  imageMetaCache.set(assetUrl, promise);
  return promise;
};

const getPdfBrandImages = async (): Promise<PdfBrandImages> => {
  const [icon, wordmark] = await Promise.all([
    loadPdfImageMeta(appBrandLogoUrl, 'brand icon'),
    loadPdfImageMeta(brandWordmarkUrl, 'Gujarati wordmark'),
  ]);
  return { icon, wordmark };
};

type PdfFontBundle = {
  regular: string;
  bold: string;
};

let pdfFontBundlePromise: Promise<PdfFontBundle | null> | null = null;

const fetchFontAsBase64 = async (url: string): Promise<string> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load PDF font asset (${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  return toBase64(new Uint8Array(buffer));
};

const getPdfFontBundle = async (): Promise<PdfFontBundle | null> => {
  if (!pdfFontBundlePromise) {
    pdfFontBundlePromise = (async () => {
      try {
        if (typeof fetch !== 'function') {
          return null;
        }
        const [regular, bold] = await Promise.all([
          fetchFontAsBase64(interRegularFontUrl),
          fetchFontAsBase64(interBoldFontUrl),
        ]);
        return { regular, bold };
      } catch (error) {
        console.warn('Unable to prepare Inter PDF font, falling back to Helvetica', error);
        return null;
      }
    })();
  }
  return pdfFontBundlePromise;
};

const registerPdfFont = async (
  doc: any,
): Promise<{ fontFamily: string; supportsUnicodeSymbols: boolean }> => {
  const bundle = await getPdfFontBundle();
  if (!bundle) {
    return { fontFamily: 'helvetica', supportsUnicodeSymbols: false };
  }

  try {
    doc.addFileToVFS('Inter-Regular.ttf', bundle.regular);
    doc.addFont('Inter-Regular.ttf', 'Inter', 'normal');
    doc.addFileToVFS('Inter-Bold.ttf', bundle.bold);
    doc.addFont('Inter-Bold.ttf', 'Inter', 'bold');
    return { fontFamily: 'Inter', supportsUnicodeSymbols: true };
  } catch (error) {
    console.warn('Unable to register Inter PDF font, falling back to Helvetica', error);
    return { fontFamily: 'helvetica', supportsUnicodeSymbols: false };
  }
};

/**
 * Normalizes text for the active PDF font (`Inter` preserves ₹, •, ↔, smart
 * quotes; Helvetica fallback maps symbols cleanly to WinAnsi ASCII).
 */
const toPdfSafeText = (value: unknown, unicodeSymbols = true): string => {
  if (value === null || value === undefined) return '';
  const raw = String(value);

  if (unicodeSymbols) {
    return raw
      .replace(/\u00A0/g, ' ')
      .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u20B9\u2190\u2192\u2194\u2713\n]/g, ' ')
      .replace(/[ \t\r\f\v]+/g, ' ')
      .trim();
  }

  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '|')
    .replace(/\u2194/g, '<->')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u20B9/g, 'Rs.')
    .replace(/\u2713/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')
    .replace(/[ \t\r\f\v]+/g, ' ')
    .trim();
};

/**
 * Wraps text strictly inside `maxWidth` with `charSpace(0)` and safe fallback
 * character-level splitting for long unbroken tokens.
 */
const splitTextClean = (
  doc: any,
  rawText: string,
  maxWidth: number,
  unicodeSymbols = true,
): string[] => {
  const text = toPdfSafeText(rawText, unicodeSymbols) || '-';
  const safeWidth = Math.max(maxWidth, 6);
  doc.setCharSpace(0);

  const paragraphs = text.split('\n');
  const finalLines: string[] = [];

  for (const para of paragraphs) {
    const cleanPara = para.trim();
    if (!cleanPara) {
      if (finalLines.length > 0) finalLines.push('');
      continue;
    }

    const wrapped = (doc.splitTextToSize(cleanPara, safeWidth) as string[]) || [cleanPara];
    for (const seg of wrapped) {
      const trimmedSeg = seg.trim();
      if (!trimmedSeg) continue;
      if (doc.getTextWidth(trimmedSeg) <= safeWidth + 0.25) {
        finalLines.push(trimmedSeg);
      } else {
        // Hard-break ultra-long unbroken tokens cleanly by character so cells never overflow
        let current = '';
        for (const ch of trimmedSeg) {
          const candidate = current + ch;
          if (current && doc.getTextWidth(candidate) > safeWidth) {
            finalLines.push(current);
            current = ch;
          } else {
            current = candidate;
          }
        }
        if (current) finalLines.push(current);
      }
    }
  }

  return finalLines.length ? finalLines : ['-'];
};

interface HeaderMeta {
  branchName?: string;
  yearLabel?: string;
  totalCount?: number;
  countLabel?: string;
  extraParts?: string[];
}

const addHeader = (
  doc: any,
  reportTitle: string,
  palette: ReportThemePalette,
  fontFamily: string,
  unicodeSymbols: boolean,
  brandImages: PdfBrandImages,
  meta?: HeaderMeta,
  isContinuationPage = false,
) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  const usableWidth = pageWidth - marginX * 2;
  doc.setCharSpace(0);

  // Full-width top print accent stripe
  doc.setFillColor(...palette.accent);
  doc.rect(0, 0, pageWidth, 1.8, 'F');

  const topY = isContinuationPage ? 6.5 : 8;

  // Left: Brand Emblem + Gujarati Wordmark (no tagline subtitle)
  const logoSize = isContinuationPage ? 8 : 10.5;
  let brandTextX = marginX;
  if (brandImages.icon) {
    const logoWidth = logoSize;
    const logoHeight = logoSize / Math.max(brandImages.icon.aspectRatio, 0.5);
    doc.addImage(brandImages.icon.dataUrl, 'PNG', marginX, topY, logoWidth, logoHeight, undefined, 'FAST');
    brandTextX = marginX + logoWidth + 3.2;
  } else {
    doc.setFillColor(...palette.accent);
    doc.roundedRect(marginX, topY, logoSize, logoSize, 2.2, 2.2, 'F');
    brandTextX = marginX + logoSize + 3.2;
  }

  if (brandImages.wordmark) {
    const wordmarkHeight = isContinuationPage ? 4.5 : 5.6;
    const wordmarkWidth = wordmarkHeight * Math.max(brandImages.wordmark.aspectRatio, 1);
    const wordmarkY = topY + (logoSize - wordmarkHeight) / 2;
    doc.addImage(
      brandImages.wordmark.dataUrl,
      'PNG',
      brandTextX,
      wordmarkY,
      wordmarkWidth,
      wordmarkHeight,
      undefined,
      'FAST',
    );
  }

  // Right: Category Report Title + Printed Date
  const safeTitle = toPdfSafeText(reportTitle, unicodeSymbols);
  const rightEdge = pageWidth - marginX;
  const maxTitleWidth = usableWidth * 0.56;

  doc.setFont(fontFamily, 'bold');
  let titlePt = isContinuationPage ? 12 : 14.5;
  doc.setFontSize(titlePt);
  while (doc.getTextWidth(safeTitle) > maxTitleWidth && titlePt > 9.5) {
    titlePt -= 0.5;
    doc.setFontSize(titlePt);
  }
  doc.setTextColor(...palette.headerFill);
  doc.text(safeTitle, rightEdge, topY + (isContinuationPage ? 4.6 : 5.2), { align: 'right' });

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...INK_MUTED);
  const generatedStr = `Printed: ${formatDate(new Date().toISOString().slice(0, 10))}`;
  doc.text(generatedStr, rightEdge, topY + (isContinuationPage ? 8.0 : 9.5), { align: 'right' });

  let cursorY = topY + (isContinuationPage ? 10.5 : 13.5);

  if (meta && !isContinuationPage) {
    const metaParts: string[] = [];
    if (meta.branchName) metaParts.push(`Branch: ${toPdfSafeText(meta.branchName, unicodeSymbols)}`);
    if (meta.yearLabel) metaParts.push(`Period / Year: ${toPdfSafeText(meta.yearLabel, unicodeSymbols)}`);
    if (typeof meta.totalCount === 'number') {
      metaParts.push(`${meta.countLabel || 'Total Records'}: ${meta.totalCount}`);
    }
    if (meta.extraParts?.length) {
      meta.extraParts.forEach(part => {
        const cleanPart = toPdfSafeText(part, unicodeSymbols);
        if (cleanPart) metaParts.push(cleanPart);
      });
    }

    const bandHeight = 7.2;
    doc.setFillColor(...META_BAND_FILL);
    doc.setDrawColor(...BORDER_SUBTLE);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, cursorY, usableWidth, bandHeight, 1.5, 1.5, 'FD');

    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...palette.accent);
    const badgeLabel = palette.badgeText;
    doc.text(badgeLabel, marginX + 3, cursorY + 4.7);
    const badgeEndX = marginX + 3 + doc.getTextWidth(badgeLabel) + 4;

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...INK_BODY);
    const metaLine = metaParts.join('   |   ');
    doc.text(metaLine, Math.max(badgeEndX, marginX + 3), cursorY + 4.7);

    cursorY += bandHeight + 2.5;
  } else {
    doc.setDrawColor(...BORDER_SUBTLE);
    doc.setLineWidth(0.3);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    cursorY += 2.5;
  }

  return cursorY;
};

const drawPageFooters = (
  doc: any,
  palette: ReportThemePalette,
  fontFamily: string,
  unicodeSymbols: boolean,
  brandImages: PdfBrandImages,
  branchName?: string,
) => {
  const totalPages = typeof doc.getNumberOfPages === 'function' ? doc.getNumberOfPages() : 1;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const lineY = pageHeight - 10;
  const textY = pageHeight - 5.2;

  const branchSuffix = branchName
    ? branchName.includes('\u2194') || branchName.includes('<->') || /branch/i.test(branchName)
      ? branchName
      : `${branchName} Branch`
    : '';
  const safeBranchSuffix = toPdfSafeText(branchSuffix, unicodeSymbols);

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setCharSpace(0);
    doc.setDrawColor(...BORDER_SUBTLE);
    doc.setLineWidth(0.25);
    doc.line(marginX, lineY, pageWidth - marginX, lineY);

    let footerTextX = marginX;
    if (brandImages.wordmark) {
      const wmHeight = 2.9;
      const wmWidth = wmHeight * Math.max(brandImages.wordmark.aspectRatio, 1);
      doc.addImage(
        brandImages.wordmark.dataUrl,
        'PNG',
        marginX,
        textY - 2.35,
        wmWidth,
        wmHeight,
        undefined,
        'FAST',
      );
      footerTextX = marginX + wmWidth + 2.5;
    }

    if (safeBranchSuffix) {
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...INK_MUTED);
      const separator = brandImages.wordmark ? (unicodeSymbols ? '\u2022  ' : '|  ') : '';
      doc.text(`${separator}${safeBranchSuffix}`, footerTextX, textY);
    }

    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...palette.headerFill);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, textY, { align: 'right' });
  }
};

type PdfTextAlign = 'left' | 'center' | 'right';

interface PdfColumnSpec {
  align?: PdfTextAlign;
  bold?: boolean;
  textColor?: RgbColor | ((cellValue: string, row: string[]) => RgbColor | undefined);
}

interface PdfTableSection {
  themeKey: PdfReportThemeKey;
  sectionTitle?: string;
  sectionCountLabel?: string;
  headers: string[];
  columnWidthRatios: number[];
  columnSpecs?: PdfColumnSpec[];
  rows: string[][];
  bodyFontSize?: number;
  footerRightText?: string | null;
}

interface PdfTableRenderOptions {
  reportTitle: string;
  themeKey?: PdfReportThemeKey;
  headerMeta: HeaderMeta;
  sections: PdfTableSection[];
  emptyMessage?: string;
}

const PDF_COLOR_SUCCESS: RgbColor = [21, 128, 61];
const PDF_COLOR_DANGER: RgbColor = [190, 18, 60];
const PDF_COLOR_AMBER: RgbColor = [180, 83, 9];

const formatPdfCurrency = (
  value: number,
  useRupeeSymbol = true,
  minimumFractionDigits = 0,
  maximumFractionDigits = 0,
): string => {
  const prefix = useRupeeSymbol ? '\u20B9' : 'Rs. ';
  return `${prefix}${value.toLocaleString('en-IN', {
    minimumFractionDigits,
    maximumFractionDigits,
  })}`;
};

const drawSectionBanner = (
  doc: any,
  params: {
    title: string;
    countLabel?: string;
    palette: ReportThemePalette;
    fontFamily: string;
    unicodeSymbols: boolean;
    marginX: number;
    usableWidth: number;
    y: number;
    compact?: boolean;
  },
) => {
  const { title, countLabel, palette, fontFamily, unicodeSymbols, marginX, usableWidth, y, compact } = params;
  const pageWidth = doc.internal.pageSize.getWidth();
  const height = compact ? 6.4 : 8.4;

  doc.setFillColor(...palette.tintFill);
  doc.setDrawColor(...BORDER_INNER);
  doc.setLineWidth(0.2);
  doc.roundedRect(marginX, y, usableWidth, height, 1.4, 1.4, 'FD');

  // Left vertical category color accent bar
  doc.setFillColor(...palette.accent);
  doc.rect(marginX, y, compact ? 1.6 : 2.0, height, 'F');

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(compact ? 8.5 : 10);
  doc.setTextColor(...palette.headerFill);
  doc.setCharSpace(0);
  const safeBannerTitle = toPdfSafeText(
    compact ? `${title} (continued)` : title,
    unicodeSymbols,
  );
  doc.text(safeBannerTitle, marginX + 4.5, y + (compact ? 4.4 : 5.5));

  if (countLabel) {
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(compact ? 7.8 : 8.5);
    doc.setTextColor(...palette.accent);
    doc.text(
      toPdfSafeText(countLabel, unicodeSymbols),
      pageWidth - marginX - 3.2,
      y + (compact ? 4.3 : 5.4),
      { align: 'right' },
    );
  }

  return y + height + (compact ? 1.0 : 1.4);
};

const renderPdfTableDocument = async ({
  reportTitle,
  themeKey = 'all',
  headerMeta,
  sections,
  emptyMessage = 'No records available to display.',
}: PdfTableRenderOptions) => {
  const jsPdfModule = (await import('jspdf')) as { jsPDF?: new () => any; default: new () => any };
  const JsPdfConstructor = jsPdfModule.jsPDF ?? jsPdfModule.default;
  const doc = new (JsPdfConstructor as unknown as new (options?: unknown) => any)({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const { fontFamily, supportsUnicodeSymbols } = await registerPdfFont(doc);
  const documentPalette = REPORT_THEMES[themeKey] ?? REPORT_THEMES.all;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const marginBottom = 16;
  const usableWidth = pageWidth - marginX * 2;

  const brandImages = await getPdfBrandImages();
  let cursorY = addHeader(
    doc,
    reportTitle,
    documentPalette,
    fontFamily,
    supportsUnicodeSymbols,
    brandImages,
    headerMeta,
    false,
  );

  if (!sections.length) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...INK_MUTED);
    doc.text(toPdfSafeText(emptyMessage, supportsUnicodeSymbols), marginX, cursorY + 8);
    drawPageFooters(doc, documentPalette, fontFamily, supportsUnicodeSymbols, brandImages, headerMeta.branchName);
    return doc;
  }

  const isMultiSection = sections.length > 1;
  const cellPaddingX = 2.2;
  const headerFontSize = 9;
  const headerMinHeight = 10;
  const rowMinHeight = 7.2;
  const headerLineHeight = 4.2;
  const headerCapHeight = headerFontSize * 0.352778 * 0.72;
  const headerVerticalPadding = 2.4;
  const rowVerticalPadding = 1.85;
  const summaryGap = 2.5;
  const summaryBoxHeight = 8.8;

  sections.forEach((section, sectionIndex) => {
    const sectionPalette = REPORT_THEMES[section.themeKey] ?? documentPalette;
    const bodyFontSize = section.bodyFontSize ?? 9;
    const bodyLineHeight = bodyFontSize <= 8.5 ? 3.75 : 3.95;
    const bodyCapHeight = bodyFontSize * 0.352778 * 0.72;

    const columnWidths: number[] = [];
    let allocatedWidth = 0;
    section.columnWidthRatios.forEach((ratio, index) => {
      if (index === section.columnWidthRatios.length - 1) {
        columnWidths.push(Number((usableWidth - allocatedWidth).toFixed(2)));
        return;
      }
      const width = Number((usableWidth * ratio).toFixed(2));
      columnWidths.push(width);
      allocatedWidth += width;
    });

    const columnXPositions: number[] = columnWidths.map((_, index) => {
      if (index === 0) {
        return marginX;
      }
      const previous = columnWidths.slice(0, index).reduce((sum, value) => sum + value, 0);
      return marginX + previous;
    });

    const prepareRowLayout = (values: string[], isHeader = false) => {
      let maxLines = 1;
      const numCols = Math.min(values.length, columnWidths.length);
      const activeLineHeight = isHeader ? headerLineHeight : bodyLineHeight;
      const activeCapHeight = isHeader ? headerCapHeight : bodyCapHeight;
      const verticalPadding = isHeader ? headerVerticalPadding : rowVerticalPadding;
      const minHeight = isHeader ? headerMinHeight : rowMinHeight;

      const cells = values.slice(0, numCols).map((value, index) => {
        const colSpec = section.columnSpecs?.[index];
        const useBold = isHeader || Boolean(colSpec?.bold);
        doc.setFont(fontFamily, useBold ? 'bold' : 'normal');
        doc.setFontSize(isHeader ? headerFontSize : bodyFontSize);
        doc.setCharSpace(0);

        const safeValue = toPdfSafeText(value, supportsUnicodeSymbols);
        const colW = columnWidths[index] ?? 20;
        const maxWidth = Math.max(colW - cellPaddingX * 2, 6);
        const lines = splitTextClean(doc, safeValue, maxWidth, supportsUnicodeSymbols);
        maxLines = Math.max(maxLines, lines.length || 1);

        let resolvedColor: RgbColor = isHeader ? [255, 255, 255] : INK_BODY;
        if (!isHeader && colSpec?.textColor) {
          if (typeof colSpec.textColor === 'function') {
            resolvedColor = colSpec.textColor(safeValue, values) ?? INK_BODY;
          } else {
            resolvedColor = colSpec.textColor;
          }
        }

        return {
          lines: lines.length ? lines : ['-'],
          x: columnXPositions[index] ?? marginX,
          width: colW,
          align: colSpec?.align ?? 'left',
          bold: useBold,
          textColor: resolvedColor,
        };
      });

      const calculatedHeight =
        (maxLines - 1) * activeLineHeight + activeCapHeight + verticalPadding * 2;
      return {
        cells,
        height: Math.max(minHeight, Number(calculatedHeight.toFixed(2))),
        verticalPadding,
        lineHeight: activeLineHeight,
        capHeight: activeCapHeight,
        maxLines,
      };
    };

    const drawRowLayout = (
      layout: ReturnType<typeof prepareRowLayout>,
      topY: number,
      isHeader = false,
      rowIndex = 0,
    ) => {
      const { cells, height, verticalPadding, lineHeight, capHeight, maxLines } = layout;

      if (isHeader) {
        doc.setFillColor(...sectionPalette.headerFill);
        doc.rect(marginX, topY, usableWidth, height, 'F');
        doc.setDrawColor(...sectionPalette.accent);
        doc.setLineWidth(0.55);
        doc.line(marginX, topY + height, marginX + usableWidth, topY + height);
      } else {
        const fillColor: readonly [number, number, number] =
          rowIndex % 2 === 1 ? ZEBRA_ALT_FILL : [255, 255, 255];
        doc.setFillColor(fillColor[0], fillColor[1], fillColor[2]);
        doc.rect(marginX, topY, usableWidth, height, 'F');

        doc.setDrawColor(...BORDER_INNER);
        doc.setLineWidth(0.18);
        for (let i = 1; i < cells.length; i++) {
          const dividerX = cells[i].x;
          doc.line(dividerX, topY, dividerX, topY + height);
        }

        doc.setDrawColor(...BORDER_SUBTLE);
        doc.setLineWidth(0.22);
        doc.line(marginX, topY, marginX, topY + height);
        doc.line(marginX + usableWidth, topY, marginX + usableWidth, topY + height);
        doc.line(marginX, topY + height, marginX + usableWidth, topY + height);
      }

      doc.setFontSize(isHeader ? headerFontSize : bodyFontSize);

      cells.forEach(cell => {
        doc.setFont(fontFamily, cell.bold ? 'bold' : 'normal');
        doc.setTextColor(...cell.textColor);
        doc.setCharSpace(0);

        const lineCount = cell.lines.length || 1;
        const baseY =
          maxLines === 1 && lineCount === 1
            ? topY + (height - capHeight) / 2 + capHeight
            : topY + verticalPadding + capHeight;

        const textX =
          cell.align === 'center'
            ? cell.x + cell.width / 2
            : cell.align === 'right'
            ? cell.x + cell.width - cellPaddingX
            : cell.x + cellPaddingX;

        const textOptions = cell.align === 'left' ? undefined : { align: cell.align };

        cell.lines.forEach((line, lineIndex) => {
          const y = baseY + lineIndex * lineHeight;
          if (textOptions) {
            doc.text(line, textX, y, textOptions);
          } else {
            doc.text(line, textX, y);
          }
        });
      });

      doc.setTextColor(...INK_BODY);
      return layout.height;
    };

    const headerLayout = prepareRowLayout(section.headers, true);
    const firstRowLayout = section.rows.length ? prepareRowLayout(section.rows[0], false) : null;

    if (sectionIndex > 0) {
      cursorY += 5.5;
    }

    if (isMultiSection && section.sectionTitle) {
      const minStartHeight = 9.8 + headerLayout.height + (firstRowLayout?.height ?? rowMinHeight);
      if (cursorY + minStartHeight > pageHeight - marginBottom) {
        doc.addPage();
        cursorY = addHeader(
          doc,
          reportTitle,
          documentPalette,
          fontFamily,
          supportsUnicodeSymbols,
          brandImages,
          headerMeta,
          true,
        );
      }
      cursorY = drawSectionBanner(doc, {
        title: section.sectionTitle,
        countLabel: section.sectionCountLabel,
        palette: sectionPalette,
        fontFamily,
        unicodeSymbols: supportsUnicodeSymbols,
        marginX,
        usableWidth,
        y: cursorY,
        compact: false,
      });
    } else if (cursorY + headerLayout.height > pageHeight - marginBottom) {
      doc.addPage();
      cursorY = addHeader(
        doc,
        reportTitle,
        documentPalette,
        fontFamily,
        supportsUnicodeSymbols,
        brandImages,
        headerMeta,
        true,
      );
    }

    drawRowLayout(headerLayout, cursorY, true, 0);
    cursorY += headerLayout.height;

    const hasSummaryBox = Boolean(section.footerRightText && section.rows.length);

    section.rows.forEach((row, rowIndex) => {
      const rowLayout = prepareRowLayout(row, false);
      const isLastRow = rowIndex === section.rows.length - 1;
      const neededHeight = rowLayout.height;
      const wouldOrphanSummary =
        isLastRow &&
        hasSummaryBox &&
        section.rows.length > 1 &&
        cursorY + neededHeight <= pageHeight - marginBottom &&
        cursorY + neededHeight + summaryGap + summaryBoxHeight > pageHeight - 11.5;

      if (cursorY + neededHeight > pageHeight - marginBottom || wouldOrphanSummary) {
        doc.addPage();
        cursorY = addHeader(
          doc,
          reportTitle,
          documentPalette,
          fontFamily,
          supportsUnicodeSymbols,
          brandImages,
          headerMeta,
          true,
        );
        if (isMultiSection && section.sectionTitle) {
          cursorY = drawSectionBanner(doc, {
            title: section.sectionTitle,
            countLabel: section.sectionCountLabel,
            palette: sectionPalette,
            fontFamily,
            unicodeSymbols: supportsUnicodeSymbols,
            marginX,
            usableWidth,
            y: cursorY,
            compact: true,
          });
        }
        drawRowLayout(headerLayout, cursorY, true, 0);
        cursorY += headerLayout.height;
      }

      drawRowLayout(rowLayout, cursorY, false, rowIndex);
      cursorY += rowLayout.height;
    });

    if (section.footerRightText && section.rows.length) {
      const safeSummary = toPdfSafeText(section.footerRightText, supportsUnicodeSymbols);
      const boxHeight = summaryBoxHeight;
      if (cursorY + summaryGap + boxHeight > pageHeight - 11.5) {
        doc.addPage();
        cursorY = addHeader(
          doc,
          reportTitle,
          documentPalette,
          fontFamily,
          supportsUnicodeSymbols,
          brandImages,
          headerMeta,
          true,
        );
      }

      const boxY = cursorY + summaryGap;
      doc.setFont(fontFamily, 'bold');
      let summaryPt = 10;
      doc.setFontSize(summaryPt);
      doc.setCharSpace(0);
      while (doc.getTextWidth(safeSummary) > usableWidth - 12 && summaryPt > 7.5) {
        summaryPt -= 0.5;
        doc.setFontSize(summaryPt);
      }
      const textWidth = doc.getTextWidth(safeSummary);
      const boxWidth = Math.min(usableWidth, textWidth + 10);
      const boxX = pageWidth - marginX - boxWidth;

      doc.setFillColor(...sectionPalette.tintFill);
      doc.setDrawColor(...sectionPalette.accent);
      doc.setLineWidth(0.35);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1.5, 1.5, 'FD');

      doc.setTextColor(...sectionPalette.headerFill);
      doc.text(safeSummary, boxX + boxWidth / 2, boxY + 5.7, { align: 'center' });
      doc.setTextColor(...INK_BODY);
      cursorY = boxY + boxHeight;
    }
  });

  drawPageFooters(
    doc,
    documentPalette,
    fontFamily,
    supportsUnicodeSymbols,
    brandImages,
    headerMeta.branchName,
  );
  return doc;
};

const buildCategorySectionConfig = (
  records: ClientRecord[],
  categoryType: RecordType,
  useRupeeSymbol: boolean,
): PdfTableSection => {
  switch (categoryType) {
    case 'insurance':
      return {
        themeKey: 'insurance',
        sectionTitle: CATEGORY_SECTION_TITLES.insurance,
        headers: [
          '#',
          'Vehicle No.',
          'Client Name',
          'Mobile No.',
          'Insurance Company',
          'Expiry Date',
          'Vehicle Model / Notes',
        ],
        columnWidthRatios: [0.040, 0.112, 0.215, 0.115, 0.165, 0.105, 0.248],
        columnSpecs: [
          { align: 'center', textColor: INK_MUTED },
          { align: 'left', bold: true, textColor: INK_PRIMARY },
          { align: 'left', textColor: INK_PRIMARY },
          { align: 'left' },
          { align: 'left' },
          { align: 'center' },
          { align: 'left' },
        ],
        rows: records.map((r, i) => [
          String(i + 1),
          formatVehicleNumber(r.vehicleNumber),
          r.clientName || 'Unknown',
          r.phoneNumber || '-',
          r.insurance?.insuranceCompany || '-',
          formatDate(r.insurance?.expiryDate),
          [r.insurance?.vehicleDetails, r.insurance?.notes].filter(Boolean).join(' | ') || '-',
        ]),
      };

    case 'puc':
      return {
        themeKey: 'puc',
        sectionTitle: CATEGORY_SECTION_TITLES.puc,
        headers: ['#', 'Vehicle No.', 'Client Name', 'Mobile No.', 'PUC Expiry Date', 'Vehicle Model / Notes'],
        columnWidthRatios: [0.042, 0.118, 0.280, 0.115, 0.110, 0.335],
        columnSpecs: [
          { align: 'center', textColor: INK_MUTED },
          { align: 'left', bold: true, textColor: INK_PRIMARY },
          { align: 'left', textColor: INK_PRIMARY },
          { align: 'left' },
          { align: 'center' },
          { align: 'left' },
        ],
        rows: records.map((r, i) => [
          String(i + 1),
          formatVehicleNumber(r.vehicleNumber),
          r.clientName || 'Unknown',
          r.phoneNumber || '-',
          formatDate(r.puc?.expiryDate),
          [r.puc?.vehicleDetails, r.puc?.notes].filter(Boolean).join(' | ') || '-',
        ]),
      };

    case 'fitness':
      return {
        themeKey: 'fitness',
        sectionTitle: CATEGORY_SECTION_TITLES.fitness,
        headers: ['#', 'Vehicle No.', 'Client Name', 'Mobile No.', 'Fitness Expiry', 'Vehicle Model / Notes'],
        columnWidthRatios: [0.042, 0.118, 0.280, 0.115, 0.110, 0.335],
        columnSpecs: [
          { align: 'center', textColor: INK_MUTED },
          { align: 'left', bold: true, textColor: INK_PRIMARY },
          { align: 'left', textColor: INK_PRIMARY },
          { align: 'left' },
          { align: 'center' },
          { align: 'left' },
        ],
        rows: records.map((r, i) => [
          String(i + 1),
          formatVehicleNumber(r.vehicleNumber),
          r.clientName || 'Unknown',
          r.phoneNumber || '-',
          formatDate(r.fitness?.expiryDate),
          [r.fitness?.vehicleDetails, r.fitness?.notes].filter(Boolean).join(' | ') || '-',
        ]),
      };

    case 'registration':
      return {
        themeKey: 'registration',
        sectionTitle: CATEGORY_SECTION_TITLES.registration,
        headers: ['#', 'Vehicle No.', 'Client Name', 'Mobile No.', 'Reg. Expiry Date', 'Vehicle Model / Notes'],
        columnWidthRatios: [0.042, 0.118, 0.280, 0.115, 0.110, 0.335],
        columnSpecs: [
          { align: 'center', textColor: INK_MUTED },
          { align: 'left', bold: true, textColor: INK_PRIMARY },
          { align: 'left', textColor: INK_PRIMARY },
          { align: 'left' },
          { align: 'center' },
          { align: 'left' },
        ],
        rows: records.map((r, i) => [
          String(i + 1),
          formatVehicleNumber(r.vehicleNumber),
          r.clientName || 'Unknown',
          r.phoneNumber || '-',
          formatDate(r.registration?.expiryDate),
          [r.registration?.vehicleDetails, r.registration?.notes].filter(Boolean).join(' | ') || '-',
        ]),
      };

    case 'pending': {
      let sum = 0;
      const rows = records.map((r, i) => {
        const amt = Number(r.pending?.amount ?? 0);
        if (Number.isFinite(amt) && amt > 0) sum += amt;
        const baseAmtStr = amt > 0 ? formatPdfCurrency(amt, useRupeeSymbol, 0, 2) : (r.pending?.amount || '-');
        const paidTotal = Array.isArray(r.pending?.payments)
          ? r.pending!.payments.reduce((acc, item) => acc + (Number(item?.amount) || 0), 0)
          : 0;
        const amtStr =
          paidTotal > 0
            ? `${baseAmtStr} (Paid ${formatPdfCurrency(paidTotal, useRupeeSymbol, 0, 2)})`
            : baseAmtStr;
        return [
          String(i + 1),
          formatVehicleNumber(r.vehicleNumber),
          r.clientName || 'Unknown',
          r.phoneNumber || '-',
          amtStr,
          formatDate(r.pending?.expiryDate),
        ];
      });
      return {
        themeKey: 'pending',
        sectionTitle: CATEGORY_SECTION_TITLES.pending,
        headers: [
          '#',
          'Vehicle No.',
          'Client Name',
          'Mobile No.',
          `Pending Amount (${useRupeeSymbol ? '\u20B9' : 'Rs.'})`,
          'Due Date',
        ],
        columnWidthRatios: [0.045, 0.130, 0.415, 0.125, 0.160, 0.125],
        columnSpecs: [
          { align: 'center', textColor: INK_MUTED },
          { align: 'left', bold: true, textColor: INK_PRIMARY },
          { align: 'left', textColor: INK_PRIMARY },
          { align: 'left' },
          {
            align: 'right',
            bold: true,
            textColor: val => (val && val !== '-' ? PDF_COLOR_DANGER : INK_MUTED),
          },
          { align: 'center' },
        ],
        rows,
        footerRightText: `Total Pending Amount: ${formatPdfCurrency(sum, useRupeeSymbol, 2, 2)}`,
      };
    }
  }
};

const generatePdf = async (options: {
  records: ClientRecord[];
  category?: ExportCategory;
  tabs?: RecordType[];
  yearLabel?: string;
  branchName?: string;
}) => {
  const { records, category = 'all', tabs, yearLabel, branchName } = options;
  const useRupeeSymbol = Boolean(await getPdfFontBundle());
  const yearPrefix = yearLabel && yearLabel !== 'All Years' ? `${yearLabel} ` : '';

  const reportTitles: Record<ExportCategory, string> = {
    insurance: `${yearPrefix}Insurance Client Records`,
    puc: `${yearPrefix}PUC Client Records`,
    fitness: `${yearPrefix}Fitness Certificate Records`,
    registration: `${yearPrefix}Registration Records`,
    pending: `${yearPrefix}Pending Due Payment Records`,
    all: `${yearPrefix}Client Records Overview`,
  };

  if (category !== 'all') {
    const section = buildCategorySectionConfig(records, category, useRupeeSymbol);
    return renderPdfTableDocument({
      reportTitle: reportTitles[category],
      themeKey: category,
      headerMeta: {
        branchName,
        yearLabel,
        totalCount: section.rows.length,
        countLabel: 'Total Records',
      },
      sections: [section],
    });
  }

  const activeTabs: RecordType[] =
    tabs && tabs.length > 0 ? tabs : ['insurance', 'puc', 'fitness', 'registration', 'pending'];

  const nonEmptySections: PdfTableSection[] = [];
  activeTabs.forEach(tab => {
    const tabRecords = records.filter(record => Boolean(record[tab]));
    if (!tabRecords.length) {
      return;
    }
    const baseSection = buildCategorySectionConfig(tabRecords, tab, useRupeeSymbol);
    const sectionNumber = nonEmptySections.length + 1;
    const countWord = tabRecords.length === 1 ? 'Record' : 'Records';
    nonEmptySections.push({
      ...baseSection,
      sectionTitle: `${sectionNumber}. ${baseSection.sectionTitle}`,
      sectionCountLabel: `${tabRecords.length} ${countWord}`,
    });
  });

  const totalEntries = nonEmptySections.reduce((sum, sec) => sum + sec.rows.length, 0);

  return renderPdfTableDocument({
    reportTitle: reportTitles.all,
    themeKey: 'all',
    headerMeta: {
      branchName,
      yearLabel,
      totalCount: records.length,
      countLabel: 'Clients / Vehicles',
      extraParts: [`Category Entries: ${totalEntries}`, `Sections: ${nonEmptySections.length}`],
    },
    sections: nonEmptySections,
  });
};

export interface ExportClientRecordsOptions {
  records: ClientRecord[];
  category?: ExportCategory;
  tabs?: RecordType[];
  yearLabel?: string;
  branchName?: string;
  includeJsonBackup?: boolean;
}

export interface ExportClientRecordsResult {
  pdfFileName: string;
  pdfNativePath?: string;
  backupFileName?: string;
  backupNativePath?: string;
  pdfBlobUrl?: string;
  backupBlobUrl?: string;
  targetFolder?: string;
  webSavedToDirectory?: boolean;
  appInternalPdfPath?: string;
  appInternalBackupPath?: string;
  savedToAppPrivateStorage?: boolean;
  storagePermissionGranted?: boolean;
  cancelled?: boolean;
}

interface DeliverPdfOptions {
  pdfBytes: Uint8Array;
  pdfFileName: string;
  shareText: string;
  yearLabel?: string;
  backupBytes?: Uint8Array;
  backupFileName?: string;
  backupRecordsJson?: string;
}

const deliverExportPdf = async ({
  pdfBytes,
  pdfFileName,
  shareText,
  yearLabel,
  backupBytes,
  backupFileName,
  backupRecordsJson,
}: DeliverPdfOptions): Promise<ExportClientRecordsResult> => {
  let pdfNativePath: string | undefined;
  let backupNativePath: string | undefined;
  let pdfBlobUrl: string | undefined;
  let backupBlobUrl: string | undefined;
  let targetFolder: string | undefined;
  let webSavedToDirectory = false;
  let appInternalPdfPath: string | undefined;
  let appInternalBackupPath: string | undefined;
  let savedToAppPrivateStorage = false;
  let storagePermissionGranted: boolean | undefined;

  if (isNative()) {
    storagePermissionGranted = await requestStoragePermission();

    let shareUri: string | undefined;
    try {
      await ensureDirectory(Directory.Cache, 'exports');
      const cacheRelativePath = `exports/${pdfFileName}`;
      const cacheRes = await writeNativeFile({
        data: pdfBytes,
        path: cacheRelativePath,
        directory: Directory.Cache,
        recursive: true,
      });
      shareUri = cacheRes.uri;
    } catch (cacheErr) {
      console.warn('Cache write for share failed:', cacheErr);
    }

    try {
      await ensureDirectory(Directory.ExternalStorage, SHARED_DOWNLOAD_FOLDER);
      await ensureDirectory(Directory.ExternalStorage, SHARED_PDF_SUBFOLDER);

      const pdfRelativePath = `${SHARED_PDF_SUBFOLDER}/${pdfFileName}`;
      const sharedPdfPath = (
        await writeNativeFile({
          data: pdfBytes,
          path: pdfRelativePath,
          directory: Directory.ExternalStorage,
          recursive: true,
        })
      ).uri;

      await scanSharedFile(Directory.ExternalStorage, pdfRelativePath, 'application/pdf');
      pdfNativePath = sharedPdfPath;
      targetFolder = describeTargetFolder(Directory.ExternalStorage, SHARED_DOWNLOAD_FOLDER);
    } catch (error) {
      console.error('Failed to write PDF export to shared storage', error);
      pdfNativePath = undefined;
    }

    if (backupRecordsJson && backupFileName) {
      try {
        await ensureDirectory(Directory.ExternalStorage, SHARED_BACKUP_SUBFOLDER);
        const backupRelativePath = `${SHARED_BACKUP_SUBFOLDER}/${backupFileName}`;
        backupNativePath = (
          await writeNativeFile({
            data: backupRecordsJson,
            path: backupRelativePath,
            directory: Directory.ExternalStorage,
            encoding: Encoding.UTF8,
            recursive: true,
          })
        ).uri;
        await scanSharedFile(Directory.ExternalStorage, backupRelativePath, 'application/json');
      } catch (error) {
        console.error('Failed to write backup export to shared storage', error);
        backupNativePath = undefined;
      }
    }

    try {
      await Share.share({
        title: pdfFileName,
        text: shareText,
        url: shareUri || pdfNativePath,
        dialogTitle: 'Save PDF Report To...',
      });
    } catch (shareErr) {
      console.log('Share prompt dismissed or completed', shareErr);
    }

    try {
      const internalFolderSegments = [INTERNAL_EXPORT_FOLDER];
      if (yearLabel) {
        internalFolderSegments.push(sanitizeFolderName(yearLabel));
      }
      const internalFolderPath = internalFolderSegments.join('/');
      await ensureDirectory(Directory.Data, internalFolderPath);

      appInternalPdfPath = (
        await writeNativeFile({
          data: pdfBytes,
          path: `${internalFolderPath}/${pdfFileName}`,
          directory: Directory.Data,
          recursive: true,
        })
      ).uri;

      savedToAppPrivateStorage = true;
    } catch (error) {
      console.error('Failed to persist export in app storage', error);
    }
  } else if (isElectronDesktop()) {
    try {
      const electronAPI = (window as any).electronAPI;
      if (typeof electronAPI?.promptSavePdf === 'function') {
        const saveResult = await electronAPI.promptSavePdf(pdfFileName, Array.from(pdfBytes));
        if (saveResult?.canceled) {
          return { pdfFileName, cancelled: true };
        }
        pdfNativePath = saveResult?.filePath;
        targetFolder = saveResult?.targetFolder;
      } else {
        const saveResult = await (electronAPI.saveShreenathFiles as any)({
          pdf: {
            fileName: pdfFileName,
            data: Array.from(pdfBytes),
          },
          backup:
            backupBytes && backupFileName
              ? {
                  fileName: backupFileName,
                  data: Array.from(backupBytes),
                }
              : undefined,
        });
        pdfNativePath = saveResult?.pdfPath;
        targetFolder = saveResult?.targetFolder;
      }
    } catch (error) {
      console.error('Failed to save desktop export to Shreenath Files', error);
    }
  } else {
    const pdfBlob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });

    if ('showSaveFilePicker' in window) {
      try {
        // @ts-ignore - showSaveFilePicker is not yet part of TypeScript DOM lib
        const pdfHandle = await window.showSaveFilePicker({
          suggestedName: pdfFileName,
          types: [
            {
              description: 'PDF Document (*.pdf)',
              accept: { 'application/pdf': ['.pdf'] },
            },
          ],
        });
        const pdfWritable = await pdfHandle.createWritable();
        await pdfWritable.write(pdfBlob);
        await pdfWritable.close();
        webSavedToDirectory = true;
      } catch (error: any) {
        if (error?.name === 'AbortError') {
          return { pdfFileName, cancelled: true };
        }
        console.warn('Save file picker failed, falling back', error);
      }
    }

    if (!webSavedToDirectory) {
      pdfBlobUrl = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = pdfBlobUrl;
      link.download = pdfFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }

  return {
    pdfFileName,
    pdfNativePath,
    backupFileName,
    backupNativePath,
    pdfBlobUrl,
    backupBlobUrl,
    targetFolder,
    webSavedToDirectory,
    appInternalPdfPath,
    appInternalBackupPath,
    savedToAppPrivateStorage,
    storagePermissionGranted,
  };
};

export const exportClientRecords = async (
  options: ExportClientRecordsOptions
): Promise<ExportClientRecordsResult | null> => {
  const { records, category, tabs, yearLabel, branchName, includeJsonBackup = false } = options;

  if (!records.length) {
    window.alert('There are no records to export.');
    return null;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const catPrefix = category && category !== 'all' ? `${category}-` : '';
  const yrPrefix = yearLabel && yearLabel !== 'All Years' ? `${sanitizeFileName(yearLabel)}-` : '';
  const brPrefix = branchName ? `${sanitizeFileName(branchName)}-` : '';
  const baseName = sanitizeFileName(
    `shreenath-${brPrefix}${catPrefix}${yrPrefix}records-${timestamp}`.toLowerCase()
  );
  const pdfFileName = `${baseName}.pdf`;
  const backupFileName = includeJsonBackup ? `${baseName}.json` : undefined;

  const pdfDocument = await generatePdf({
    records,
    category,
    tabs,
    yearLabel,
    branchName,
  });
  const pdfBytes = new Uint8Array(pdfDocument.output('arraybuffer'));
  const backupJson = includeJsonBackup ? JSON.stringify(records, null, 2) : undefined;
  const backupBytes = backupJson ? new TextEncoder().encode(backupJson) : undefined;

  return deliverExportPdf({
    pdfBytes,
    pdfFileName,
    shareText: `Shreenath Auto Client Records - ${pdfFileName}`,
    yearLabel,
    backupBytes,
    backupFileName,
    backupRecordsJson: backupJson,
  });
};

const formatPdfRupeeSigned = (value: number, useRupeeSymbol = true): string => {
  const clean = Math.round(value * 100) / 100;
  const prefix = useRupeeSymbol ? '\u20B9' : 'Rs. ';
  if (clean === 0) return `${prefix}0`;
  const formatted = Math.abs(clean).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return clean > 0 ? `+ ${prefix}${formatted}` : `- ${prefix}${formatted}`;
};

export const exportBranchLedgerPdf = async (
  entries: BranchLedgerEntry[],
  scopeLabel = 'Open Hisab',
  displayRows?: BranchLedgerTimelineRow[],
): Promise<ExportClientRecordsResult | null> => {
  const summary = computeBranchLedgerSummary(entries);
  const targetRows = displayRows && displayRows.length > 0 ? displayRows : summary.newestFirstRows;
  if (!targetRows.length) {
    return null;
  }

  const useRupeeSymbol = Boolean(await getPdfFontBundle());

  const rows = targetRows.map((row, idx) => {
    const dirLabel =
      row.direction === 'jamkandorna_receives'
        ? 'Jamkandorna takes (+)'
        : 'Dhoraji takes (-)';
    const signedAmt = formatPdfRupeeSigned(row.signedAmount, useRupeeSymbol);
    const settledCol = row.settledDate
      ? formatLedgerDateShort(row.settledDate)
      : 'Pending (Open)';

    return [
      String(idx + 1),
      formatLedgerDateShort(row.date),
      dirLabel,
      row.note || '-',
      signedAmt,
      settledCol,
    ];
  });

  const statusCopy = getLedgerNetStatusCopy(summary.netBalance, summary.openEntriesCount);
  const zeroRupee = useRupeeSymbol ? '\u20B90' : 'Rs. 0';
  const netDesc =
    statusCopy.state === 'settled' && summary.openEntriesCount === 0
      ? `${zeroRupee} (Hisab Settled)`
      : statusCopy.state === 'settled'
      ? `${zeroRupee} Balanced (${summary.openEntriesCount} Open)`
      : statusCopy.state === 'jamkandorna_takes'
      ? `${formatPdfRupeeSigned(summary.netBalance, useRupeeSymbol)} (Jamkandorna to take from Dhoraji)`
      : `${formatPdfRupeeSigned(summary.netBalance, useRupeeSymbol)} (Dhoraji to take from Jamkandorna)`;

  const pairLabel = useRupeeSymbol ? 'Jamkandorna \u2194 Dhoraji' : 'Jamkandorna <-> Dhoraji';

  const pdfDocument = await renderPdfTableDocument({
    reportTitle: `Inter-Branch Hisab Ledger (${scopeLabel})`,
    themeKey: 'ledger',
    headerMeta: {
      branchName: pairLabel,
      totalCount: rows.length,
      countLabel: 'Total Entries',
    },
    sections: [
      {
        themeKey: 'ledger',
        headers: [
          '#',
          'Entry Date',
          'Direction',
          'Reason / Note',
          'Amount (+ / -)',
          'Settled Date',
        ],
        columnWidthRatios: [0.042, 0.120, 0.180, 0.358, 0.155, 0.145],
        columnSpecs: [
          { align: 'center', textColor: INK_MUTED },
          { align: 'center' },
          {
            align: 'left',
            bold: true,
            textColor: val => (val.includes('Jamkandorna') ? PDF_COLOR_SUCCESS : PDF_COLOR_AMBER),
          },
          { align: 'left', textColor: INK_PRIMARY },
          {
            align: 'right',
            bold: true,
            textColor: val =>
              val.startsWith('+') ? PDF_COLOR_SUCCESS : val.startsWith('-') ? PDF_COLOR_DANGER : INK_PRIMARY,
          },
          {
            align: 'center',
            bold: true,
            textColor: val => (val.startsWith('Pending') ? PDF_COLOR_AMBER : PDF_COLOR_SUCCESS),
          },
        ],
        rows,
        bodyFontSize: 9,
        footerRightText: `Open Net Balance: ${netDesc}`,
      },
    ],
  });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const pdfFileName = sanitizeFileName(`shreenath-branch-ledger-${timestamp}.pdf`.toLowerCase());
  const pdfBytes = new Uint8Array(pdfDocument.output('arraybuffer'));

  return deliverExportPdf({
    pdfBytes,
    pdfFileName,
    shareText: `Shreenath Auto Branch Ledger - ${netDesc}`,
    yearLabel: 'BranchLedger',
  });
};

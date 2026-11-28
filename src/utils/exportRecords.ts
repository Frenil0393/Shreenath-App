import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem, WriteFileOptions } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { ClientRecord, RecordType } from '../types';
import { requestStoragePermission } from './permissions';

export type ExportCategory = RecordType | 'all';

const RECORD_SECTION_LABELS: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'PUC',
  fitness: 'Fitness',
  registration: 'Registration',
  pending: 'Pending Payment',
};

const isNative = () => Capacitor.isNativePlatform();
const isElectronDesktop = () =>
  typeof window !== 'undefined' && Boolean((window as any)?.electronAPI?.saveShreenathFiles);

export const SHARED_EXPORT_FOLDER = 'Shreenath Files';
export const SHARED_DOWNLOAD_FOLDER = `Download/${SHARED_EXPORT_FOLDER}`;
export const SHARED_PDF_SUBFOLDER = `${SHARED_DOWNLOAD_FOLDER}/Pdf`;
export const SHARED_BACKUP_SUBFOLDER = `${SHARED_DOWNLOAD_FOLDER}/Backup`;
export const SHARED_DOWNLOAD_FOLDER_LABEL = `Downloads/${SHARED_EXPORT_FOLDER}`;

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

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleDateString('en-GB');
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

const HEADER_FILL = { r: 21, g: 73, b: 120 } as const;
const pdfHeaderAssetUrl = new URL('../../pdf-header.png', import.meta.url).href;

type PdfHeaderImageMeta = {
  dataUrl: string;
  aspectRatio: number;
};

let headerImageMetaPromise: Promise<PdfHeaderImageMeta | null> | null = null;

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

const getPdfHeaderImageMeta = async (): Promise<PdfHeaderImageMeta | null> => {
  if (!headerImageMetaPromise) {
    headerImageMetaPromise = (async () => {
      try {
        const response = await fetch(pdfHeaderAssetUrl);
        if (!response.ok) {
          throw new Error(`Failed to load PDF header asset (${response.status})`);
        }
        const blob = await response.blob();
        const dataUrl = await readBlobAsDataUrl(blob);
        const { width, height } = await measureImage(dataUrl);
        const aspectRatio = width / Math.max(height, 1);
        return { dataUrl, aspectRatio };
      } catch (error) {
        console.warn('Unable to prepare PDF header image', error);
        return null;
      }
    })();
  }
  return headerImageMetaPromise;
};

interface HeaderMeta {
  branchName?: string;
  yearLabel?: string;
  totalCount?: number;
}

const addHeader = (
  doc: any,
  reportTitle: string,
  headerImage?: PdfHeaderImageMeta | null,
  meta?: HeaderMeta
) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 10;
  const headerTop = 6;
  const gapBetweenImageAndText = 2.0;
  const hasImage = Boolean(headerImage);

  doc.setFont('helvetica', 'bold');
  let fontSizePt = 22;
  const minFontSizePt = 12;
  const maxTotalWidth = pageWidth - marginX * 2;
  const mmPerPt = 0.352777778;
  const mmPerPx = 25.4 / 96;
  const verticalShiftPx = 3;
  const verticalShiftMm = verticalShiftPx * mmPerPx;

  const titlePlain = reportTitle;

  let targetWidth = 0;
  let targetHeight = 0;
  if (headerImage) {
    targetWidth = pageWidth * 0.16;
    targetHeight = targetWidth / headerImage.aspectRatio;
  }

  if (hasImage && targetHeight > 0) {
    let desiredPt = Math.max(minFontSizePt, Math.min(48, (targetHeight - 2) / mmPerPt));
    desiredPt = Math.min(48, desiredPt + 2);
    fontSizePt = desiredPt;
  }

  doc.setFontSize(fontSizePt);
  let displayText = hasImage ? `- ${titlePlain}` : titlePlain;
  let textWidth = doc.getTextWidth(displayText);
  let totalWidth = hasImage ? targetWidth + gapBetweenImageAndText + textWidth : textWidth;

  while (totalWidth > maxTotalWidth && fontSizePt > minFontSizePt) {
    fontSizePt = Math.max(minFontSizePt, fontSizePt - 0.5);
    doc.setFontSize(fontSizePt);
    textWidth = doc.getTextWidth(displayText);
    totalWidth = hasImage ? targetWidth + gapBetweenImageAndText + textWidth : textWidth;
  }

  const fontSizeMm = fontSizePt * mmPerPt;
  const contentHeight = Math.max(targetHeight, fontSizeMm + 2);
  const baselineY = headerTop + contentHeight - 2 + verticalShiftMm;

  if (hasImage && headerImage) {
    const combinedWidth = targetWidth + gapBetweenImageAndText + textWidth;
    const startX = (pageWidth - combinedWidth) / 2;
    const imageY = headerTop + (contentHeight - targetHeight) / 2;
    doc.addImage(headerImage.dataUrl, 'PNG', startX, imageY, targetWidth, targetHeight, undefined, 'FAST');
    const textX = startX + targetWidth + gapBetweenImageAndText;
    doc.text(displayText, textX, baselineY, { align: 'left' });
  } else {
    doc.text(displayText, pageWidth / 2, baselineY, { align: 'center' });
  }

  let lineY = headerTop + contentHeight + 2 + verticalShiftMm;

  if (meta) {
    const metaParts: string[] = [];
    if (meta.branchName) metaParts.push(`Branch: ${meta.branchName}`);
    if (meta.yearLabel) metaParts.push(`Working Year: ${meta.yearLabel}`);
    if (typeof meta.totalCount === 'number') metaParts.push(`Records: ${meta.totalCount}`);
    metaParts.push(`Generated: ${new Date().toLocaleDateString('en-GB')}`);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 115);
    doc.text(metaParts.join('   •   '), marginX, lineY + 1.5);
    lineY += 3.5;
  }

  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.35);
  doc.line(marginX, lineY, pageWidth - marginX, lineY);

  return lineY;
};

const formatPendingAmountSum = (records: ClientRecord[], tabs?: RecordType[]) => {
  if (!tabs?.includes('pending')) {
    return null;
  }

  const total = records.reduce((acc, record) => {
    const value = Number(record.pending?.amount ?? 0);
    if (Number.isFinite(value)) {
      return acc + value;
    }
    return acc;
  }, 0);

  return total;
};

const buildTableRows = (records: ClientRecord[], tabs?: RecordType[]) => {
  const rows: string[][] = [];
  const activeTabs: RecordType[] = tabs && tabs.length > 0 ? tabs : ['insurance', 'puc', 'fitness', 'registration', 'pending'];

  records.forEach(record => {
    activeTabs.forEach(tab => {
      const section = (record as any)[tab];
      if (!section) {
        return;
      }

      const expiry = formatDate(section.expiryDate ?? '');
      const amount = tab === 'pending' ? (section.amount ? `Rs. ${Number(section.amount).toLocaleString('en-IN')}` : '') : '';
      const companyOrDetail = [
        tab === 'insurance' ? section.insuranceCompany : '',
        section.vehicleDetails,
      ].filter(Boolean).join(' | ');
      const notes = section.notes ?? '';

      rows.push([
        String(rows.length + 1),
        record.clientName || 'Unknown',
        record.phoneNumber || '-',
        formatVehicleNumber(record.vehicleNumber),
        RECORD_SECTION_LABELS[tab],
        expiry,
        companyOrDetail || '-',
        amount || '-',
        notes || '-',
      ]);
    });
  });

  return rows;
};

const generatePdf = async (options: {
  records: ClientRecord[];
  category?: ExportCategory;
  tabs?: RecordType[];
  yearLabel?: string;
  branchName?: string;
}) => {
  const { records, category = 'all', tabs, yearLabel, branchName } = options;

  const jsPdfModule = (await import('jspdf')) as { jsPDF?: new () => any; default: new () => any };
  const JsPdfConstructor = jsPdfModule.jsPDF ?? jsPdfModule.default;
  const doc = new (JsPdfConstructor as unknown as new (options?: unknown) => any)({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const marginBottom = 12;
  const usableWidth = pageWidth - marginX * 2;

  let reportTitle = '';
  let headers: string[] = [];
  let columnWidthRatios: number[] = [];
  let rows: string[][] = [];
  let pendingTotal: number | null = null;

  const yearPrefix = yearLabel && yearLabel !== 'All Years' ? `${yearLabel} ` : '';

  switch (category) {
    case 'insurance': {
      reportTitle = `${yearPrefix}Insurance Client Records`;
      headers = [
        '#',
        'Vehicle No.',
        'Client Name',
        'Mobile Number',
        'Insurance Company',
        'Policy No.',
        'Expiry Date',
        'Vehicle Model / Notes',
      ];
      // Peak-to-peak: Mobile (0.076 = ~21mm), Expiry Date (0.076 = ~21mm), # (0.036 = ~10mm)
      // Generous width for Client Name (0.224 = ~62mm) & Vehicle Notes (0.214 = ~59mm)
      columnWidthRatios = [0.036, 0.094, 0.224, 0.076, 0.155, 0.125, 0.076, 0.214];
      rows = records.map((r, i) => [
        String(i + 1),
        formatVehicleNumber(r.vehicleNumber),
        r.clientName || 'Unknown',
        r.phoneNumber || '-',
        r.insurance?.insuranceCompany || '-',
        r.insurance?.policyNumber || '-',
        formatDate(r.insurance?.expiryDate),
        [r.insurance?.vehicleDetails, r.insurance?.notes].filter(Boolean).join(' | ') || '-',
      ]);
      break;
    }
    case 'puc': {
      reportTitle = `${yearPrefix}PUC Client Records`;
      headers = [
        '#',
        'Vehicle No.',
        'Client Name',
        'Mobile Number',
        'PUC Expiry Date',
        'Vehicle Model / Notes',
      ];
      // Peak-to-peak: Mobile (0.076), Expiry Date (0.076). Massive room for Client Name & Notes!
      columnWidthRatios = [0.036, 0.094, 0.350, 0.076, 0.076, 0.368];
      rows = records.map((r, i) => [
        String(i + 1),
        formatVehicleNumber(r.vehicleNumber),
        r.clientName || 'Unknown',
        r.phoneNumber || '-',
        formatDate(r.puc?.expiryDate),
        [r.puc?.vehicleDetails, r.puc?.notes].filter(Boolean).join(' | ') || '-',
      ]);
      break;
    }
    case 'fitness': {
      reportTitle = `${yearPrefix}Fitness Certificate Records`;
      headers = [
        '#',
        'Vehicle No.',
        'Client Name',
        'Mobile Number',
        'Fitness Expiry Date',
        'Vehicle Model / Notes',
      ];
      columnWidthRatios = [0.036, 0.094, 0.350, 0.076, 0.076, 0.368];
      rows = records.map((r, i) => [
        String(i + 1),
        formatVehicleNumber(r.vehicleNumber),
        r.clientName || 'Unknown',
        r.phoneNumber || '-',
        formatDate(r.fitness?.expiryDate),
        [r.fitness?.vehicleDetails, r.fitness?.notes].filter(Boolean).join(' | ') || '-',
      ]);
      break;
    }
    case 'registration': {
      reportTitle = `${yearPrefix}Registration Records`;
      headers = [
        '#',
        'Vehicle No.',
        'Client Name',
        'Mobile Number',
        'Registration Expiry Date',
        'Vehicle Model / Notes',
      ];
      columnWidthRatios = [0.036, 0.094, 0.350, 0.076, 0.076, 0.368];
      rows = records.map((r, i) => [
        String(i + 1),
        formatVehicleNumber(r.vehicleNumber),
        r.clientName || 'Unknown',
        r.phoneNumber || '-',
        formatDate(r.registration?.expiryDate),
        [r.registration?.vehicleDetails, r.registration?.notes].filter(Boolean).join(' | ') || '-',
      ]);
      break;
    }
    case 'pending': {
      reportTitle = `${yearPrefix}Pending Due Payment Records`;
      headers = [
        '#',
        'Vehicle No.',
        'Client Name',
        'Mobile Number',
        'Pending Amount (Rs.)',
        'Due Date',
      ];
      // Peak-to-peak: Mobile (0.076), Due Date (0.076), Amount (0.094). Huge 0.624 width for Client Name!
      columnWidthRatios = [0.036, 0.094, 0.624, 0.076, 0.094, 0.076];
      let sum = 0;
      rows = records.map((r, i) => {
        const amt = Number(r.pending?.amount ?? 0);
        if (Number.isFinite(amt) && amt > 0) sum += amt;
        const amtStr = amt > 0 ? `Rs. ${amt.toLocaleString('en-IN')}` : (r.pending?.amount || '-');
        return [
          String(i + 1),
          formatVehicleNumber(r.vehicleNumber),
          r.clientName || 'Unknown',
          r.phoneNumber || '-',
          amtStr,
          formatDate(r.pending?.expiryDate),
        ];
      });
      pendingTotal = sum;
      break;
    }
    case 'all':
    default: {
      reportTitle = `${yearPrefix}Client Records Overview`;
      headers = [
        '#',
        'Client Name',
        'Mobile Number',
        'Vehicle No.',
        'Category',
        'Expiry / Due',
        'Company / Detail',
        'Amount (Rs.)',
        'Notes',
      ];
      columnWidthRatios = [0.036, 0.198, 0.076, 0.084, 0.076, 0.076, 0.170, 0.084, 0.200];
      rows = buildTableRows(records, tabs);
      pendingTotal = formatPendingAmountSum(records, tabs);
      break;
    }
  }

  const headerMeta: HeaderMeta = {
    branchName,
    yearLabel,
    totalCount: rows.length,
  };

  const headerImage = await getPdfHeaderImageMeta();
  const headerRuleY = addHeader(doc, reportTitle, headerImage, headerMeta);

  const columnWidths: number[] = [];
  let allocatedWidth = 0;
  columnWidthRatios.forEach((ratio, index) => {
    if (index === columnWidthRatios.length - 1) {
      columnWidths.push(usableWidth - allocatedWidth);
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

  const cellPaddingX = 1.6;
  const headerMinHeight = 9.5;
  const rowMinHeight = 6;
  const lineHeight = 3;
  const headerVerticalPadding = 1.8;
  const rowVerticalPadding = 1.4;

  const prepareRowLayout = (values: string[], isHeader = false) => {
    let maxLines = 1;
    const numCols = Math.min(values.length, columnWidths.length);
    const cells = values.slice(0, numCols).map((value, index) => {
      const rawText = value ? String(value).trim() : '';
      const text = rawText.length ? rawText : '-';
      const colW = columnWidths[index] ?? 20;
      const maxWidth = Math.max(colW - cellPaddingX * 2, 6);
      const lines = doc.splitTextToSize(text, maxWidth) as string[];
      maxLines = Math.max(maxLines, lines.length || 1);
      return {
        lines: lines.length ? lines : ['-'],
        x: columnXPositions[index] ?? marginX,
        width: colW,
      };
    });

    const verticalPadding = isHeader ? headerVerticalPadding : rowVerticalPadding;
    const minHeight = isHeader ? headerMinHeight : rowMinHeight;
    const calculatedHeight = maxLines * lineHeight + verticalPadding * 2;

    return {
      cells,
      height: Math.max(minHeight, calculatedHeight),
      verticalPadding,
    };
  };

  const drawRowLayout = (
    layout: ReturnType<typeof prepareRowLayout>,
    topY: number,
    isHeader = false
  ) => {
    const { cells, height, verticalPadding } = layout;

    const headerBrightness = HEADER_FILL.r * 0.299 + HEADER_FILL.g * 0.587 + HEADER_FILL.b * 0.114;
    const headerTextColor = headerBrightness < 160 ? [255, 255, 255] : [43, 43, 43];

    cells.forEach(cell => {
      if (isHeader) {
        doc.setFillColor(HEADER_FILL.r, HEADER_FILL.g, HEADER_FILL.b);
        doc.setDrawColor(HEADER_FILL.r, HEADER_FILL.g, HEADER_FILL.b);
        doc.rect(cell.x, topY, cell.width, height, 'F');
        doc.setTextColor(headerTextColor[0], headerTextColor[1], headerTextColor[2]);
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setDrawColor(220, 220, 220);
        doc.rect(cell.x, topY, cell.width, height, 'S');
        doc.setTextColor(33, 37, 41);
        doc.setFont('helvetica', 'normal');
      }

      const contentWidth = cell.width - cellPaddingX * 2;
      const baseY = topY + verticalPadding + lineHeight - 0.3;
      cell.lines.forEach((line, lineIndex) => {
        const y = baseY + lineIndex * lineHeight;
        doc.text(line, cell.x + cellPaddingX, y, {
          maxWidth: contentWidth > 0 ? contentWidth : cell.width,
          align: 'left',
        });
      });
    });

    doc.setTextColor(33, 37, 41);
    return layout.height;
  };

  const startYFromHeader = (lineY: number) => Math.max(lineY + 2, 20) + 2;
  let cursorY = startYFromHeader(headerRuleY);
  const rowGap = 0.6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const headerLayout = prepareRowLayout(headers, true);
  drawRowLayout(headerLayout, cursorY, true);
  cursorY += headerLayout.height + rowGap;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);

  rows.forEach(row => {
    const rowLayout = prepareRowLayout(row, false);
    if (cursorY + rowLayout.height > pageHeight - marginBottom) {
      doc.addPage();
      const nextHeaderLineY = addHeader(doc, reportTitle, headerImage, headerMeta);
      cursorY = startYFromHeader(nextHeaderLineY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      drawRowLayout(headerLayout, cursorY, true);
      cursorY += headerLayout.height + rowGap;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
    }

    drawRowLayout(rowLayout, cursorY, false);
    cursorY += rowLayout.height + rowGap;
  });

  if (pendingTotal !== null && rows.length) {
    const footerY = cursorY + 6;
    if (footerY > pageHeight - marginBottom) {
      doc.addPage();
      const footerHeaderLineY = addHeader(doc, reportTitle, headerImage, headerMeta);
      cursorY = startYFromHeader(footerHeaderLineY);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(HEADER_FILL.r, HEADER_FILL.g, HEADER_FILL.b);
    doc.text(
      `Total Pending Amount: Rs. ${pendingTotal.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
      pageWidth - marginX,
      cursorY + 6,
      {
        align: 'right',
      }
    );
    doc.setTextColor(33, 37, 41);
  }

  return doc;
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
  const pdfOutput = pdfDocument.output('arraybuffer');
  const pdfBytes = new Uint8Array(pdfOutput);
  const backupJson = includeJsonBackup ? JSON.stringify(records, null, 2) : undefined;
  const backupBytes = backupJson ? new TextEncoder().encode(backupJson) : undefined;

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

    // 1. Write file to Cache directory for seamless native sharing / saving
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

    // 2. Also save to shared external storage Download/Shreenath Files/Pdf/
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

    if (includeJsonBackup && backupFileName) {
      try {
        await ensureDirectory(Directory.ExternalStorage, SHARED_BACKUP_SUBFOLDER);
        const jsonContent = JSON.stringify(records, null, 2);
        const backupRelativePath = `${SHARED_BACKUP_SUBFOLDER}/${backupFileName}`;
        backupNativePath = (
          await writeNativeFile({
            data: jsonContent,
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

    // 3. Trigger Android native system Share sheet (Allows Save to device, Google Drive, Files, WhatsApp)
    try {
      await Share.share({
        title: pdfFileName,
        text: `Shreenath Auto Client Records - ${pdfFileName}`,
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
    const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });

    // Desktop browser: prompt with native Windows Explorer "Save As" file picker!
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
          // User clicked Cancel in Windows Explorer Save As dialog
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

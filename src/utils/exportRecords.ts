import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem, WriteFileOptions } from '@capacitor/filesystem';
import type { ClientRecord, RecordType } from '../types';
import { requestStoragePermission } from './permissions';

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

const WEB_EXPORT_FOLDER = SHARED_EXPORT_FOLDER;
const INTERNAL_EXPORT_FOLDER = 'ShreenathPlusAppData';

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

const addHeader = (doc: any, reportTitle: string, headerImage?: PdfHeaderImageMeta | null) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  const headerTop = 8;
  // Reduce gap to a single-space visual (~1mm)
  const gapBetweenImageAndText = 2.0;
  const hasImage = Boolean(headerImage);

    doc.setFont('helvetica', 'bold');
    let fontSizePt = 26; // points — increased default title size
  const minFontSizePt = 12;
  const maxTotalWidth = pageWidth - marginX * 2;
  const mmPerPt = 0.352777778;
  // Approximate mm per CSS px at 96 DPI: 25.4mm / 96px
  const mmPerPx = 25.4 / 96;
  // vertical shift in pixels (between 4 and 5 px as requested)
  const verticalShiftPx = 3;
  const verticalShiftMm = verticalShiftPx * mmPerPx;

  const titlePlain = reportTitle;

  let targetWidth = 0;
  let targetHeight = 0;
  if (headerImage) {
    targetWidth = pageWidth * 0.18;
    targetHeight = targetWidth / headerImage.aspectRatio;
  }

  // Prefer a font-size that visually matches the image height.
  if (hasImage && targetHeight > 0) {
      let desiredPt = Math.max(minFontSizePt, Math.min(56, (targetHeight - 2) / mmPerPt));
      // bump title a bit to make it more prominent relative to the logo
      desiredPt = Math.min(56, desiredPt + 4);
    fontSizePt = desiredPt;
  }

  doc.setFontSize(fontSizePt);
  let displayText = hasImage ? `- ${titlePlain}` : titlePlain;
  let textWidth = doc.getTextWidth(displayText);
  let totalWidth = hasImage ? targetWidth + gapBetweenImageAndText + textWidth : textWidth;

  // Reduce font size if it doesn't fit horizontally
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
    // Center the combined block (image + gap + title) as a single unit
    const combinedWidth = targetWidth + gapBetweenImageAndText + textWidth;
    const startX = (pageWidth - combinedWidth) / 2;
    const imageY = headerTop + (contentHeight - targetHeight) / 2;
    doc.addImage(headerImage.dataUrl, 'PNG', startX, imageY, targetWidth, targetHeight, undefined, 'FAST');
    const textX = startX + targetWidth + gapBetweenImageAndText;
    doc.text(displayText, textX, baselineY, { align: 'left' });
  } else {
    doc.text(displayText, pageWidth / 2, baselineY, { align: 'center' });
  }

  const lineY = headerTop + contentHeight + 4 + verticalShiftMm;
  doc.setDrawColor(170, 170, 170);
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
      const amount = tab === 'pending' ? section.amount ?? '' : '';
      const company = tab === 'insurance' ? section.insuranceCompany ?? '' : '';
      const vehicleDetails = section.vehicleDetails ?? '';
      const notes = section.notes ?? '';

      rows.push([
        record.clientName,
        record.phoneNumber,
        formatVehicleNumber(record.vehicleNumber),
        RECORD_SECTION_LABELS[tab],
        expiry,
        company,
        vehicleDetails,
        amount,
        notes,
      ]);
    });
  });

  return rows;
};

const generatePdf = async (records: ClientRecord[], tabs?: RecordType[], yearLabel?: string) => {
  const jsPdfModule = (await import('jspdf')) as { jsPDF?: new () => any; default: new () => any };
  const JsPdfConstructor = jsPdfModule.jsPDF ?? jsPdfModule.default;
  const doc = new (JsPdfConstructor as unknown as new (options?: unknown) => any)({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const headers = [
    'Client',
    'Phone',
    'Vehicle',
    'Type',
    'Expiry/Due',
    'Ins Co.',
    'Vehicle Details',
    'Amount',
    'Notes',
  ];

  const rows = buildTableRows(records, tabs);
  const reportTitle = yearLabel ? `${yearLabel} Client Records` : 'Client Records Overview';
  const headerImage = await getPdfHeaderImageMeta();
  const headerRuleY = addHeader(doc, reportTitle, headerImage);

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const marginBottom = 12;
  const usableWidth = pageWidth - marginX * 2;
  const columnWidthRatios = [0.21, 0.07, 0.08, 0.06, 0.07, 0.1, 0.15, 0.07, 0.19];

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
    const cells = values.map((value, index) => {
      const rawText = value ? String(value).trim() : '';
      const text = rawText.length ? rawText : '-';
      const maxWidth = Math.max(columnWidths[index] - cellPaddingX * 2, 8);
      const lines = doc.splitTextToSize(text, maxWidth) as string[];
      maxLines = Math.max(maxLines, lines.length || 1);
      return {
        lines: lines.length ? lines : ['-'],
        x: columnXPositions[index],
        width: columnWidths[index],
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

  // Reduced gap: start table closer to header (smaller vertical spacing)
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
      const nextHeaderLineY = addHeader(doc, reportTitle, headerImage);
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

  const pendingTotal = formatPendingAmountSum(records, tabs);
  if (pendingTotal !== null && rows.length) {
    const footerY = cursorY + 6;
    if (footerY > pageHeight - marginBottom) {
      doc.addPage();
      const footerHeaderLineY = addHeader(doc, reportTitle, headerImage);
      cursorY = startYFromHeader(footerHeaderLineY);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(HEADER_FILL.r, HEADER_FILL.g, HEADER_FILL.b);
    doc.text(
      `Total Pending Amount: ₹${pendingTotal.toLocaleString('en-IN', {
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
  tabs?: RecordType[];
  yearLabel?: string;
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
}

export const exportClientRecords = async (
  options: ExportClientRecordsOptions
): Promise<ExportClientRecordsResult | null> => {
  const { records, tabs, yearLabel, includeJsonBackup = true } = options;

  if (!records.length) {
    window.alert('There are no records to export.');
    return null;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const baseName = sanitizeFileName(
    `${yearLabel ? `${yearLabel}-` : ''}client-records-${timestamp}`.toLowerCase()
  );
  const pdfFileName = `${baseName}.pdf`;
  const backupFileName = includeJsonBackup ? `${baseName}.json` : undefined;

  const pdfDocument = await generatePdf(records, tabs);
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

      if (includeJsonBackup && backupFileName) {
        const jsonContent = JSON.stringify(records, null, 2);
        appInternalBackupPath = (
          await writeNativeFile({
            data: jsonContent,
            path: `${internalFolderPath}/${backupFileName}`,
            directory: Directory.Data,
            encoding: Encoding.UTF8,
            recursive: true,
          })
        ).uri;
      }

      savedToAppPrivateStorage = true;
    } catch (error) {
      console.error('Failed to persist export in app storage', error);
    }
  } else if (isElectronDesktop()) {
    try {
      const electronAPI = (window as any).electronAPI;
      const saveResult = await electronAPI.saveShreenathFiles({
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
      backupNativePath = saveResult?.backupPath;
      targetFolder = saveResult?.targetFolder;
    } catch (error) {
      console.error('Failed to save desktop export to Shreenath Files', error);
    }
  } else {
    const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
    const backupBlob = backupJson && backupFileName
      ? new Blob([backupJson], { type: 'application/json' })
      : undefined;

    if ('showDirectoryPicker' in window) {
      try {
        // @ts-ignore - showDirectoryPicker is not yet part of TypeScript DOM lib
        const dirHandle = await window.showDirectoryPicker();
  const folderHandle = await dirHandle.getDirectoryHandle(WEB_EXPORT_FOLDER, {
          create: true,
        });

        const pdfFileHandle = await folderHandle.getFileHandle(pdfFileName, { create: true });
        const pdfWritable = await pdfFileHandle.createWritable();
        await pdfWritable.write(pdfBlob);
        await pdfWritable.close();

        if (backupBlob && backupFileName) {
          const backupFileHandle = await folderHandle.getFileHandle(backupFileName, { create: true });
          const backupWritable = await backupFileHandle.createWritable();
          await backupWritable.write(backupBlob);
          await backupWritable.close();
        }

        webSavedToDirectory = true;
      } catch (error) {
        console.warn('Directory picker save failed, falling back', error);
      }
    }

    if (!webSavedToDirectory && 'showSaveFilePicker' in window) {
      try {
        // @ts-ignore - showSaveFilePicker is not yet part of TypeScript DOM lib
        const pdfHandle = await window.showSaveFilePicker({
          suggestedName: pdfFileName,
          types: [
            {
              accept: { 'application/pdf': ['.pdf'] },
            },
          ],
        });
        const pdfWritable = await pdfHandle.createWritable();
        await pdfWritable.write(pdfBlob);
        await pdfWritable.close();

        if (backupBlob && backupFileName) {
          // Prompt separately for backup file
          // @ts-ignore - showSaveFilePicker is not yet part of TypeScript DOM lib
          const backupHandle = await window.showSaveFilePicker({
            suggestedName: backupFileName,
            types: [
              {
                accept: { 'application/json': ['.json'] },
              },
            ],
          });
          const backupWritable = await backupHandle.createWritable();
          await backupWritable.write(backupBlob);
          await backupWritable.close();
        }

        webSavedToDirectory = true;
      } catch (error) {
        console.warn('Save file picker failed, falling back', error);
      }
    }

    if (!webSavedToDirectory) {
      pdfBlobUrl = URL.createObjectURL(pdfBlob);
      if (backupBlob) {
        backupBlobUrl = URL.createObjectURL(backupBlob);
      }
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

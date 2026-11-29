import { BranchId, PendingInsuranceRecord } from '../types';
import { parseInsurancePDF } from '../utils/pdfInsuranceParser';

export const INTAKE_FOLDER_CHANGED_EVENT = 'shreenath-intake-folder-changed';

// ============================================================================
// IndexedDB Directory Handle Persistence (for Web Browser / localhost mode)
// ============================================================================
const HANDLE_DB_NAME = 'shreenath_pdf_handles_db';
const HANDLE_STORE = 'handles';

function openHandleDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB not available'));
    }
    const req = indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(HANDLE_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDirectoryHandle(
  branchId: BranchId,
  year: string,
  handle: FileSystemDirectoryHandle,
): Promise<void> {
  try {
    const db = await openHandleDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      tx.objectStore(HANDLE_STORE).put(handle, `${branchId}_${year}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[PDFIntake] Could not store directory handle in IndexedDB:', err);
  }
}

export async function getDirectoryHandle(
  branchId: BranchId,
  year: string,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openHandleDB();
    return new Promise((resolve) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get(`${branchId}_${year}`);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

// ============================================================================
// Incremental Scanned File Fingerprint History
// ============================================================================
const getScannedHistoryKey = (branchId: BranchId, year: string) =>
  `pdf_scanned_files_${branchId}_${year}`;

const buildFileSignature = (size?: number, mtimeMs?: number): string => {
  if (typeof size === 'number' && typeof mtimeMs === 'number' && Number.isFinite(size) && Number.isFinite(mtimeMs)) {
    return `${size}:${Math.round(mtimeMs)}`;
  }
  return '*';
};

export const getScannedFileMap = (branchId: BranchId, year: string): Record<string, string> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(getScannedHistoryKey(branchId, year));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      // Migrate legacy filename-only list without re-scanning old PDFs
      const map: Record<string, string> = {};
      for (const name of parsed) {
        if (typeof name === 'string' && name.trim()) {
          map[name.toLowerCase()] = '*';
        }
      }
      return map;
    }
    if (parsed && typeof parsed === 'object') {
      const map: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') {
          map[k.toLowerCase()] = v;
        }
      }
      return map;
    }
    return {};
  } catch {
    return {};
  }
};

export const getScannedFiles = (branchId: BranchId, year: string): Set<string> => {
  return new Set(Object.keys(getScannedFileMap(branchId, year)));
};

export const isFileAlreadyScanned = (
  scannedMap: Record<string, string>,
  fileName: string,
  size?: number,
  mtimeMs?: number,
): boolean => {
  const existingSig = scannedMap[fileName.toLowerCase()];
  if (!existingSig) return false;
  if (existingSig === '*') return true;
  if (size === undefined || mtimeMs === undefined) return true;
  return existingSig === buildFileSignature(size, mtimeMs);
};

export interface ScannedFileMarker {
  name: string;
  size?: number;
  mtimeMs?: number;
}

export const markFilesScanned = (
  branchId: BranchId,
  year: string,
  files: Array<string | ScannedFileMarker>,
) => {
  if (typeof window === 'undefined' || files.length === 0) return;
  try {
    const map = getScannedFileMap(branchId, year);
    for (const item of files) {
      if (typeof item === 'string') {
        map[item.toLowerCase()] = map[item.toLowerCase()] || '*';
      } else if (item?.name) {
        map[item.name.toLowerCase()] = buildFileSignature(item.size, item.mtimeMs);
      }
    }
    window.localStorage.setItem(getScannedHistoryKey(branchId, year), JSON.stringify(map));
  } catch (err) {
    console.error('Failed to save scanned file history:', err);
  }
};

export const isElectronPDFIntakeAvailable = (): boolean => {
  return typeof window !== 'undefined' && !!window.electronAPI?.pdfIntake;
};

export const selectIntakeFolder = async (): Promise<string | null> => {
  if (isElectronPDFIntakeAvailable()) {
    try {
      const folderPath = await window.electronAPI!.pdfIntake!.selectFolder();
      if (folderPath) return folderPath;
    } catch (err) {
      console.warn('[PDFIntake] Native folder selection error:', err);
    }
  }
  return null;
};

/**
 * Opens Windows Explorer folder picker without any secondary prompt popups.
 */
export const promptIntakeFolder = async (
  branchId?: BranchId,
  year?: string,
  currentPath = '',
): Promise<string | null> => {
  if (isElectronPDFIntakeAvailable()) {
    try {
      const nativeSelected = await window.electronAPI!.pdfIntake!.selectFolder();
      return nativeSelected || null;
    } catch (err) {
      console.warn('[PDFIntake] Native Electron dialog error:', err);
    }
  }

  if (typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
    try {
      const dirHandle = await (window as any).showDirectoryPicker();
      if (dirHandle && dirHandle.name) {
        if (branchId && year) {
          await saveDirectoryHandle(branchId, year, dirHandle);
          setIntakeFolderPath(branchId, year, dirHandle.name);
        }
        return dirHandle.name;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return null;
      console.warn('[PDFIntake] showDirectoryPicker error:', err);
    }
  }

  if (typeof window !== 'undefined') {
    const entered = window.prompt(
      'Enter or paste the folder path for policy PDFs on this computer (e.g. D:\\Insurance\\2027):',
      currentPath || '',
    );
    if (entered && entered.trim()) {
      return entered.trim();
    }
  }

  return null;
};

export interface FolderScanProgress {
  total: number;
  current: number;
  fileName: string;
}

export interface FolderScanDetailedResult {
  records: PendingInsuranceRecord[];
  totalFiles: number;
  newFilesCount: number;
  skippedCount: number;
}

interface PendingPdfCandidate {
  name: string;
  fullPath?: string;
  size?: number;
  mtimeMs?: number;
  readBuffer: () => Promise<ArrayBuffer | null>;
}

/**
 * Incrementally scans an insurance folder and parses ONLY new or modified PDFs.
 * Already-scanned PDFs are skipped at metadata check time before reading file bytes.
 */
export const scanIntakeFolderDetailed = async (
  folderPath: string,
  year: string,
  branchId: BranchId,
  onProgress?: (progress: FolderScanProgress) => void,
  userCompanies?: string[],
  options?: { forceRescan?: boolean },
): Promise<FolderScanDetailedResult> => {
  const forceRescan = Boolean(options?.forceRescan);
  const candidates: PendingPdfCandidate[] = [];

  // Path A: Running inside Electron — use lightweight listFolder + on-demand readFile
  const electronPdf = isElectronPDFIntakeAvailable() ? window.electronAPI?.pdfIntake : undefined;
  if (electronPdf && folderPath.trim()) {
    const trimmed = folderPath.trim();
    try {
      if (typeof electronPdf.listFolder === 'function' && typeof electronPdf.readFile === 'function') {
        const metaList = await electronPdf.listFolder(trimmed);
        for (const meta of metaList) {
          candidates.push({
            name: meta.name,
            fullPath: meta.fullPath,
            size: meta.size,
            mtimeMs: meta.mtimeMs,
            readBuffer: async () => {
              const fileData = await electronPdf.readFile!(meta.fullPath);
              return fileData?.buffer ?? null;
            },
          });
        }
      } else {
        const rawFiles = await electronPdf.scanFolder(trimmed);
        for (const f of rawFiles) {
          candidates.push({
            name: f.name,
            fullPath: f.fullPath,
            size: f.size,
            mtimeMs: f.mtimeMs,
            readBuffer: async () => f.buffer,
          });
        }
      }
    } catch (err) {
      console.error('[PDFIntake] Electron scan error:', err);
    }
  }

  // Path B: Web Browser (File System Access API) — check file size & lastModified before arrayBuffer()
  if (candidates.length === 0 && typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
    let handle = await getDirectoryHandle(branchId, year);
    if (!handle) {
      try {
        handle = await (window as any).showDirectoryPicker();
        if (handle) {
          await saveDirectoryHandle(branchId, year, handle);
          setIntakeFolderPath(branchId, year, handle.name);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { records: [], totalFiles: 0, newFilesCount: 0, skippedCount: 0 };
        }
        console.warn('[PDFIntake] Folder selection cancelled:', err);
        return { records: [], totalFiles: 0, newFilesCount: 0, skippedCount: 0 };
      }
    }

    if (handle) {
      try {
        let perm = await (handle as any).queryPermission({ mode: 'read' });
        if (perm !== 'granted') {
          perm = await (handle as any).requestPermission({ mode: 'read' });
        }
        if (perm === 'granted') {
          for await (const entry of (handle as any).values()) {
            if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.pdf')) {
              try {
                const file: File = await entry.getFile();
                candidates.push({
                  name: entry.name,
                  fullPath: `${handle.name}/${entry.name}`,
                  size: file.size,
                  mtimeMs: file.lastModified,
                  readBuffer: () => file.arrayBuffer(),
                });
              } catch (fileErr) {
                console.warn('[PDFIntake] Error inspecting file entry:', entry.name, fileErr);
              }
            }
          }
        }
      } catch (handleErr) {
        console.error('[PDFIntake] Error iterating directory handle:', handleErr);
      }
    }
  }

  if (candidates.length === 0) {
    return { records: [], totalFiles: 0, newFilesCount: 0, skippedCount: 0 };
  }

  const scannedMap = forceRescan ? {} : getScannedFileMap(branchId, year);
  const filesToProcess = forceRescan
    ? candidates
    : candidates.filter((item) => !isFileAlreadyScanned(scannedMap, item.name, item.size, item.mtimeMs));

  const skippedCount = candidates.length - filesToProcess.length;
  if (filesToProcess.length === 0) {
    return {
      records: [],
      totalFiles: candidates.length,
      newFilesCount: 0,
      skippedCount,
    };
  }

  const parsedRecords: PendingInsuranceRecord[] = [];
  const checkedMarkers: ScannedFileMarker[] = [];

  for (let i = 0; i < filesToProcess.length; i++) {
    const file = filesToProcess[i];
    onProgress?.({
      total: filesToProcess.length,
      current: i + 1,
      fileName: file.name,
    });

    try {
      const buffer = await file.readBuffer();
      if (!buffer) continue;
      const record = await parseInsurancePDF(buffer, year, branchId, file.name, userCompanies);
      if (record) {
        parsedRecords.push(record);
      }
      checkedMarkers.push({
        name: file.name,
        size: file.size,
        mtimeMs: file.mtimeMs,
      });
    } catch (err) {
      console.error('[PDF Intake] Error parsing file:', file.name, err);
    }
  }

  if (checkedMarkers.length > 0) {
    markFilesScanned(branchId, year, checkedMarkers);
  }

  return {
    records: parsedRecords,
    totalFiles: candidates.length,
    newFilesCount: filesToProcess.length,
    skippedCount,
  };
};

export const scanIntakeFolder = async (
  folderPath: string,
  year: string,
  branchId: BranchId,
  onProgress?: (progress: FolderScanProgress) => void,
  userCompanies?: string[],
): Promise<PendingInsuranceRecord[]> => {
  const result = await scanIntakeFolderDetailed(folderPath, year, branchId, onProgress, userCompanies);
  return result.records;
};

export const getIntakeFolderPath = (branchId: BranchId, year: string): string => {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(`shreenath_pdf_folder_${branchId}_${year}`) || '';
};

export const setIntakeFolderPath = (branchId: BranchId, year: string, folderPath: string) => {
  if (typeof window === 'undefined') return;
  const key = `shreenath_pdf_folder_${branchId}_${year}`;
  if (!folderPath.trim()) {
    window.localStorage.removeItem(key);
  } else {
    window.localStorage.setItem(key, folderPath.trim());
  }
  window.dispatchEvent(
    new CustomEvent(INTAKE_FOLDER_CHANGED_EVENT, {
      detail: { branchId, year, folderPath: folderPath.trim() },
    }),
  );
};

export const startFolderAutoWatch = (
  folderPath: string,
  year: string,
  branchId: BranchId,
  onNewRecords: (records: PendingInsuranceRecord[]) => void,
  getUserCompanies?: () => string[],
): (() => void) => {
  if (!isElectronPDFIntakeAvailable() || !folderPath.trim()) {
    return () => {};
  }

  let disposed = false;
  const inFlightKeys = new Set<string>();
  const trimmedFolder = folderPath.trim();

  // Start native watcher that emits ONLY newly added/modified PDFs
  void window.electronAPI!.pdfIntake!.startWatcher(trimmedFolder);

  // One lightweight metadata catch-up for PDFs added while app was closed (skips all previously scanned PDFs)
  void scanIntakeFolderDetailed(
    trimmedFolder,
    year,
    branchId,
    undefined,
    getUserCompanies?.() ?? [],
  ).then((res) => {
    if (!disposed && res.records.length > 0) {
      onNewRecords(res.records);
    }
  });

  // Listen directly to single new/modified PDFs pushed by main process watcher
  const unsubscribe = window.electronAPI!.pdfIntake!.onNewFile(async (file) => {
    if (disposed || !file?.name) return;
    const key = file.name.toLowerCase();
    if (inFlightKeys.has(key)) return;

    const scannedMap = getScannedFileMap(branchId, year);
    if (isFileAlreadyScanned(scannedMap, file.name, file.size, file.mtimeMs)) {
      return;
    }

    inFlightKeys.add(key);
    try {
      const record = await parseInsurancePDF(
        file.buffer,
        year,
        branchId,
        file.name,
        getUserCompanies?.() ?? [],
      );
      if (!disposed) {
        markFilesScanned(branchId, year, [{
          name: file.name,
          size: file.size,
          mtimeMs: file.mtimeMs,
        }]);
        if (record) {
          onNewRecords([record]);
        }
      }
    } catch (err) {
      console.error('[PDF Intake Watcher] Error parsing new file:', file.name, err);
    } finally {
      inFlightKeys.delete(key);
    }
  });

  return () => {
    disposed = true;
    unsubscribe();
    void window.electronAPI?.pdfIntake?.stopWatcher();
  };
};

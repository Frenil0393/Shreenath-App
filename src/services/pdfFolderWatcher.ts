import { BranchId, PendingInsuranceRecord } from '../types';
import { parseInsurancePDF } from '../utils/pdfInsuranceParser';
import { indexScannedPdf, indexScannedPdfBatch, type ScannedPdfIndexInput } from './localPdfLinks';

const AUTO_WATCH_CATCHUP_LIMIT = 20;
const SCAN_FLUSH_BATCH_SIZE = 15;
const skippedInitialCatchupKeys = new Set<string>();

export const INTAKE_FOLDER_CHANGED_EVENT = 'shreenath-intake-folder-changed';
export const PENDING_CATCHUP_REQUESTED_EVENT = 'shreenath-intake-catchup-requested';
const activeCatchupPromises = new Map<string, Promise<number>>();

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
export const listUnscannedFolderPdfs = async (
  folderPath: string,
  branchId: BranchId,
  year: string,
): Promise<{ totalFiles: number; unscanned: ScannedFileMarker[] }> => {
  const trimmed = folderPath.trim();
  const electronPdf = isElectronPDFIntakeAvailable() ? window.electronAPI?.pdfIntake : undefined;
  if (!trimmed || !electronPdf?.listFolder) {
    return { totalFiles: 0, unscanned: [] };
  }
  const metas = await electronPdf.listFolder(trimmed).catch(() => []);
  const scannedMap = getScannedFileMap(branchId, year);
  const unscanned: ScannedFileMarker[] = [];
  for (const m of metas) {
    if (!m?.name || !m.name.toLowerCase().endsWith('.pdf')) continue;
    if (!isFileAlreadyScanned(scannedMap, m.name, m.size, m.mtimeMs)) {
      unscanned.push({ name: m.name, size: m.size, mtimeMs: m.mtimeMs });
    }
  }
  return { totalFiles: metas.length, unscanned };
};

export const scanIntakeFolderDetailed = async (
  folderPath: string,
  year: string,
  branchId: BranchId,
  onProgress?: (progress: FolderScanProgress) => void,
  userCompanies?: string[],
  options?: { forceRescan?: boolean; maxFiles?: number },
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

  const maxFiles = typeof options?.maxFiles === 'number' && options.maxFiles > 0 ? options.maxFiles : filesToProcess.length;
  const limitedFiles = filesToProcess.slice(0, maxFiles);

  const parsedRecords: PendingInsuranceRecord[] = [];
  let batchMarkers: ScannedFileMarker[] = [];
  let batchIndexEntries: ScannedPdfIndexInput[] = [];

  const flushBatches = () => {
    if (batchMarkers.length > 0) {
      markFilesScanned(branchId, year, batchMarkers);
      batchMarkers = [];
    }
    if (batchIndexEntries.length > 0) {
      indexScannedPdfBatch(batchIndexEntries);
      batchIndexEntries = [];
    }
  };

  try {
    for (let i = 0; i < limitedFiles.length; i++) {
      const file = limitedFiles[i];
      onProgress?.({
        total: limitedFiles.length,
        current: i + 1,
        fileName: file.name,
      });

      try {
        const buffer = await file.readBuffer();
        if (buffer) {
          const record = await parseInsurancePDF(buffer, year, branchId, file.name, userCompanies);
          if (record) {
            batchIndexEntries.push({
              branchId,
              year,
              fileName: file.name,
              fullPath: file.fullPath,
              vehicleNumber: record.vehicleNumber,
              policyNumber: record.policyNumber,
              mtimeMs: file.mtimeMs,
            });
            parsedRecords.push(record);
          } else {
            batchIndexEntries.push({
              branchId,
              year,
              fileName: file.name,
              fullPath: file.fullPath,
              vehicleNumber: '',
              mtimeMs: file.mtimeMs,
            });
          }
          batchMarkers.push({
            name: file.name,
            size: file.size,
            mtimeMs: file.mtimeMs,
          });
        }
      } catch (err) {
        console.error('[PDF Intake] Error parsing file:', file.name, err);
      }

      if ((i + 1) % SCAN_FLUSH_BATCH_SIZE === 0) {
        flushBatches();
        await new Promise<void>((resolve) => setTimeout(resolve, 16));
      } else if ((i + 1) % 5 === 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 4));
      }
    }
  } finally {
    flushBatches();
  }

  return {
    records: parsedRecords,
    totalFiles: candidates.length,
    newFilesCount: limitedFiles.length,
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

export const setIntakeFolderPath = (
  branchId: BranchId,
  year: string,
  folderPath: string,
  options?: { skipInitialCatchup?: boolean },
) => {
  if (typeof window === 'undefined') return;
  const key = `shreenath_pdf_folder_${branchId}_${year}`;
  if (!folderPath.trim()) {
    window.localStorage.removeItem(key);
  } else {
    if (options?.skipInitialCatchup) {
      skippedInitialCatchupKeys.add(`${branchId}:${year}:${folderPath.trim()}`);
    } else {
      skippedInitialCatchupKeys.delete(`${branchId}:${year}:${folderPath.trim()}`);
    }
    window.localStorage.setItem(key, folderPath.trim());
  }
  window.dispatchEvent(
    new CustomEvent(INTAKE_FOLDER_CHANGED_EVENT, {
      detail: { branchId, year, folderPath: folderPath.trim() },
    }),
  );
};

export const requestIntakeCatchup = (branchId: BranchId, year: string) => {
  if (typeof window === 'undefined') return;
  const folder = getIntakeFolderPath(branchId, year).trim();
  if (folder) {
    skippedInitialCatchupKeys.delete(`${branchId}:${year}:${folder}`);
  }
  window.dispatchEvent(
    new CustomEvent(PENDING_CATCHUP_REQUESTED_EVENT, {
      detail: { branchId, year },
    }),
  );
};

async function runIncrementalCatchup(
  folderPath: string,
  year: string,
  branchId: BranchId,
  onNewRecords: (records: PendingInsuranceRecord[]) => void,
  getUserCompanies?: () => string[],
  isDisposed?: () => boolean,
): Promise<number> {
  const lockKey = `${branchId}::${year}`;
  const existing = activeCatchupPromises.get(lockKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const { unscanned } = await listUnscannedFolderPdfs(folderPath, branchId, year);
      if (isDisposed?.() || unscanned.length === 0) return 0;
      if (unscanned.length > AUTO_WATCH_CATCHUP_LIMIT) {
        console.info(
          `[PDFIntake] Skipping automatic catch-up for large backlog (${unscanned.length} PDFs). Use Scan Now in Pending Intake when ready.`,
        );
        return 0;
      }
      const res = await scanIntakeFolderDetailed(
        folderPath,
        year,
        branchId,
        undefined,
        getUserCompanies?.() ?? [],
      );
      if (!isDisposed?.() && res.records.length > 0) {
        onNewRecords(res.records);
      }
      return res.records.length;
    } catch (err) {
      console.warn('[PDFIntake] Auto-watch catch-up check failed:', err);
      return 0;
    } finally {
      activeCatchupPromises.delete(lockKey);
    }
  })();

  activeCatchupPromises.set(lockKey, task);
  return task;
}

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
  const skipKey = `${branchId}:${year}:${trimmedFolder}`;
  let skipCatchup = skippedInitialCatchupKeys.delete(skipKey);
  let lastCatchupCheckAt = 0;

  // Start native watcher that emits ONLY newly added/modified PDFs
  void window.electronAPI!.pdfIntake!.startWatcher(trimmedFolder);

  const triggerCatchup = (forceIgnoreInitialSkip = false) => {
    if (disposed) return;
    if (skipCatchup && !forceIgnoreInitialSkip) {
      skipCatchup = false;
      return;
    }
    const now = Date.now();
    if (!forceIgnoreInitialSkip && now - lastCatchupCheckAt < 2500) return;
    lastCatchupCheckAt = now;
    void runIncrementalCatchup(
      trimmedFolder,
      year,
      branchId,
      onNewRecords,
      getUserCompanies,
      () => disposed,
    );
  };

  if (!skipCatchup) {
    triggerCatchup(false);
  }

  const onWindowFocus = () => triggerCatchup(false);
  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      triggerCatchup(false);
    }
  };
  const onCatchupRequested = (event: Event) => {
    const detail = (event as CustomEvent<{ branchId?: BranchId; year?: string }>).detail;
    if (detail?.branchId && detail.branchId !== branchId) return;
    if (detail?.year && detail.year !== year) return;
    skipCatchup = false;
    triggerCatchup(true);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener(PENDING_CATCHUP_REQUESTED_EVENT, onCatchupRequested);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  // Listen directly to single new/modified PDFs pushed by main process watcher
  const unsubscribe = window.electronAPI!.pdfIntake!.onNewFile(async (file) => {
    if (disposed || !file?.name) return;
    const flightKey = (file.fullPath || file.name).toLowerCase();
    if (inFlightKeys.has(flightKey)) return;

    const scannedMap = getScannedFileMap(branchId, year);
    if (isFileAlreadyScanned(scannedMap, file.name, file.size, file.mtimeMs)) {
      return;
    }

    inFlightKeys.add(flightKey);
    try {
      let buffer: ArrayBuffer | undefined = file.buffer;
      if ((!buffer || buffer.byteLength === 0) && file.fullPath && window.electronAPI?.pdfIntake?.readFile) {
        const loaded = await window.electronAPI.pdfIntake.readFile(file.fullPath).catch(() => null);
        buffer = loaded?.buffer;
      }
      if (!buffer || buffer.byteLength === 0) return;

      const record = await parseInsurancePDF(
        buffer,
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
          indexScannedPdf({
            branchId,
            year,
            fileName: file.name,
            fullPath: file.fullPath,
            vehicleNumber: record.vehicleNumber,
            policyNumber: record.policyNumber,
            mtimeMs: file.mtimeMs,
          });
          onNewRecords([record]);
        }
      }
    } catch (err) {
      console.error('[PDF Intake Watcher] Error parsing new file:', file.name, err);
    } finally {
      inFlightKeys.delete(flightKey);
    }
  });

  return () => {
    disposed = true;
    unsubscribe();
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener(PENDING_CATCHUP_REQUESTED_EVENT, onCatchupRequested);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    void window.electronAPI?.pdfIntake?.stopWatcher();
  };
};

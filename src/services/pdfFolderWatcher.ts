import { BranchId, PendingInsuranceRecord } from '../types';
import { parseInsurancePDF } from '../utils/pdfInsuranceParser';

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
// Scanned Files History
// ============================================================================
const getScannedHistoryKey = (branchId: BranchId, year: string) =>
  `pdf_scanned_files_${branchId}_${year}`;

export const getScannedFiles = (branchId: BranchId, year: string): Set<string> => {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(getScannedHistoryKey(branchId, year));
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
};

export const markFilesScanned = (branchId: BranchId, year: string, fileNames: string[]) => {
  if (typeof window === 'undefined') return;
  try {
    const existing = getScannedFiles(branchId, year);
    fileNames.forEach((f) => existing.add(f));
    window.localStorage.setItem(getScannedHistoryKey(branchId, year), JSON.stringify([...existing]));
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
      const path = await window.electronAPI!.pdfIntake!.selectFolder();
      if (path) return path;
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
  // 1. Try native folder selector first if running in Electron
  if (isElectronPDFIntakeAvailable()) {
    try {
      const nativeSelected = await window.electronAPI!.pdfIntake!.selectFolder();
      return nativeSelected || null;
    } catch (err) {
      console.warn('[PDFIntake] Native Electron dialog error:', err);
    }
  }

  // 2. Browser mode with File System Access API (Chromium / Windows)
  if (typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
    try {
      const dirHandle = await (window as any).showDirectoryPicker();
      if (dirHandle && dirHandle.name) {
        // Save handle to IndexedDB for this branch & year so we can read all PDFs directly
        if (branchId && year) {
          await saveDirectoryHandle(branchId, year, dirHandle);
          setIntakeFolderPath(branchId, year, dirHandle.name);
        }
        // Return folder name immediately - NO SECOND POPUP OR PROMPT!
        return dirHandle.name;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return null; // user clicked Cancel
      console.warn('[PDFIntake] showDirectoryPicker error:', err);
    }
  }

  // 3. Fallback prompt only for browsers without File System Access API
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

/**
 * Scans insurance folder and parses all policy PDFs.
 * Works seamlessly in BOTH Electron desktop and Web Browser (localhost / Chrome / Windows).
 */
export const scanIntakeFolder = async (
  folderPath: string,
  year: string,
  branchId: BranchId,
  onProgress?: (progress: FolderScanProgress) => void,
  userCompanies?: string[],
): Promise<PendingInsuranceRecord[]> => {
  let pdfFiles: { name: string; fullPath?: string; buffer: ArrayBuffer }[] = [];

  // Path A: Running inside Electron
  if (isElectronPDFIntakeAvailable() && folderPath.trim()) {
    try {
      pdfFiles = await window.electronAPI!.pdfIntake!.scanFolder(folderPath.trim());
    } catch (err) {
      console.error('[PDFIntake] Electron scan error:', err);
    }
  }

  // Path B: Running in Web Browser (localhost:3000 / Chrome on Windows)
  if (pdfFiles.length === 0 && typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
    let handle = await getDirectoryHandle(branchId, year);
    if (!handle) {
      // If handle is not saved yet, prompt Windows Explorer to choose folder
      try {
        handle = await (window as any).showDirectoryPicker();
        if (handle) {
          await saveDirectoryHandle(branchId, year, handle);
          setIntakeFolderPath(branchId, year, handle.name);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return [];
        console.warn('[PDFIntake] Folder selection cancelled:', err);
        return [];
      }
    }

    if (handle) {
      try {
        // Query / Request read permission
        let perm = await (handle as any).queryPermission({ mode: 'read' });
        if (perm !== 'granted') {
          perm = await (handle as any).requestPermission({ mode: 'read' });
        }

        if (perm === 'granted') {
          for await (const entry of (handle as any).values()) {
            if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.pdf')) {
              try {
                const file = await entry.getFile();
                const buffer = await file.arrayBuffer();
                pdfFiles.push({
                  name: entry.name,
                  fullPath: `${handle.name}/${entry.name}`,
                  buffer,
                });
              } catch (fileErr) {
                console.warn('[PDFIntake] Error reading file entry:', entry.name, fileErr);
              }
            }
          }
        } else {
          console.warn('[PDFIntake] Folder permission was not granted by user.');
        }
      } catch (handleErr) {
        console.error('[PDFIntake] Error iterating directory handle:', handleErr);
      }
    }
  }

  if (!pdfFiles || pdfFiles.length === 0) {
    return [];
  }

  const parsedRecords: PendingInsuranceRecord[] = [];
  const newlyScannedNames: string[] = [];

  for (let i = 0; i < pdfFiles.length; i++) {
    const file = pdfFiles[i];
    onProgress?.({
      total: pdfFiles.length,
      current: i + 1,
      fileName: file.name,
    });

    try {
      const record = await parseInsurancePDF(file.buffer, year, branchId, file.name, userCompanies);
      if (record) {
        parsedRecords.push(record);
        newlyScannedNames.push(file.name);
      }
    } catch (err) {
      console.error('[PDF Intake] Error parsing file:', file.name, err);
    }
  }

  if (newlyScannedNames.length > 0) {
    markFilesScanned(branchId, year, newlyScannedNames);
  }

  return parsedRecords;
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
};

export const startFolderAutoWatch = (
  folderPath: string,
  year: string,
  branchId: BranchId,
  onNewRecord: (record: PendingInsuranceRecord) => void,
  userCompanies?: string[],
): (() => void) => {
  if (!isElectronPDFIntakeAvailable() || !folderPath.trim()) {
    return () => {};
  }

  // Start native watcher
  void window.electronAPI!.pdfIntake!.startWatcher(folderPath.trim());

  // Listen to new file events
  const unsubscribe = window.electronAPI!.pdfIntake!.onNewFile(async (file) => {
    const alreadyScanned = getScannedFiles(branchId, year);
    if (alreadyScanned.has(file.name)) return;

    try {
      const record = await parseInsurancePDF(file.buffer, year, branchId, file.name, userCompanies);
      if (record) {
        markFilesScanned(branchId, year, [file.name]);
        onNewRecord(record);
      }
    } catch (err) {
      console.error('[PDF Intake Watcher] Error parsing new file:', file.name, err);
    }
  });

  return () => {
    unsubscribe();
    void window.electronAPI?.pdfIntake?.stopWatcher();
  };
};

import { type BranchId, type ClientRecord, type RecordType } from '../types';
import { parseInsurancePDF } from '../utils/pdfInsuranceParser';
import { getIntakeFolderPath } from './pdfFolderWatcher';

export const LOCAL_PDF_LINKS_CHANGED_EVENT = 'shreenath-local-pdf-links-changed';

const LOCAL_PDF_LINKS_KEY = 'shreenath_local_pdf_links_v1';
const SCANNED_PDF_INDEX_KEY = 'shreenath_scanned_pdf_index_v1';

export interface LocalPdfLink {
  filePath: string;
  fileName: string;
  linkedAt: number;
  vehicleNumber?: string;
  policyNumber?: string;
}

interface StoredLinksStore {
  byRecord: Record<string, LocalPdfLink>;
  byVehicle: Record<string, LocalPdfLink>;
  unlinked?: Record<string, boolean>;
}

interface ScannedPdfIndexEntry {
  branchId: BranchId;
  year: string;
  fileName: string;
  fullPath: string;
  vehicleNumber: string;
  policyNumber?: string;
  mtimeMs?: number;
  indexedAt: number;
}

export function normalizeVehicleKey(vehicleNumber?: string | null): string {
  return (vehicleNumber || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function normalizeToken(value?: string | null): string {
  return (value || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

export function joinLocalPath(folderPath: string, fileName: string): string {
  const folder = (folderPath || '').trim().replace(/[\\/]+$/, '');
  const cleanName = (fileName || '').trim().replace(/^[\\/]+/, '');
  if (!folder) return cleanName;
  if (!cleanName) return folder;
  const sep = folder.includes('\\') && !folder.includes('/') ? '\\' : '/';
  return `${folder}${sep}${cleanName}`;
}

export function isLocalPdfFeatureAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.electronAPI?.pdfIntake) &&
    typeof window.electronAPI?.pdfIntake?.readFile === 'function'
  );
}

let cachedLinksStore: StoredLinksStore | null = null;
let cachedScannedIndex: Record<string, ScannedPdfIndexEntry> | null = null;
let cachedScannedLookups: {
  byVehicle: Map<string, LocalPdfLink>;
  byPolicy: Map<string, LocalPdfLink>;
} | null = null;
let pdfCacheListenerAttached = false;

function ensurePdfStorageInvalidationListener() {
  if (typeof window === 'undefined' || pdfCacheListenerAttached) return;
  pdfCacheListenerAttached = true;
  window.addEventListener('storage', (event) => {
    if (!event.key || event.key === LOCAL_PDF_LINKS_KEY) {
      cachedLinksStore = null;
    }
    if (!event.key || event.key === SCANNED_PDF_INDEX_KEY) {
      cachedScannedIndex = null;
      cachedScannedLookups = null;
    }
  });
}

function readLinksStore(): StoredLinksStore {
  if (typeof window === 'undefined') {
    return { byRecord: {}, byVehicle: {}, unlinked: {} };
  }
  ensurePdfStorageInvalidationListener();
  if (cachedLinksStore) {
    return cachedLinksStore;
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_PDF_LINKS_KEY);
    if (!raw) {
      cachedLinksStore = { byRecord: {}, byVehicle: {}, unlinked: {} };
      return cachedLinksStore;
    }
    const parsed = JSON.parse(raw) as Partial<StoredLinksStore>;
    cachedLinksStore = {
      byRecord: parsed?.byRecord && typeof parsed.byRecord === 'object' ? parsed.byRecord : {},
      byVehicle: parsed?.byVehicle && typeof parsed.byVehicle === 'object' ? parsed.byVehicle : {},
      unlinked: parsed?.unlinked && typeof parsed.unlinked === 'object' ? parsed.unlinked : {},
    };
    return cachedLinksStore;
  } catch {
    cachedLinksStore = { byRecord: {}, byVehicle: {}, unlinked: {} };
    return cachedLinksStore;
  }
}

function writeLinksStore(store: StoredLinksStore): void {
  if (typeof window === 'undefined') return;
  cachedLinksStore = store;
  try {
    window.localStorage.setItem(LOCAL_PDF_LINKS_KEY, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent(LOCAL_PDF_LINKS_CHANGED_EVENT));
  } catch (err) {
    console.warn('[LocalPdfLinks] Failed to save links:', err);
  }
}

function readScannedIndex(): Record<string, ScannedPdfIndexEntry> {
  if (typeof window === 'undefined') return {};
  ensurePdfStorageInvalidationListener();
  if (cachedScannedIndex) {
    return cachedScannedIndex;
  }
  try {
    const raw = window.localStorage.getItem(SCANNED_PDF_INDEX_KEY);
    if (!raw) {
      cachedScannedIndex = {};
      return cachedScannedIndex;
    }
    const parsed = JSON.parse(raw);
    cachedScannedIndex =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, ScannedPdfIndexEntry>) : {};
    return cachedScannedIndex;
  } catch {
    cachedScannedIndex = {};
    return cachedScannedIndex;
  }
}

function getScannedLookups() {
  if (cachedScannedLookups) {
    return cachedScannedLookups;
  }
  const index = readScannedIndex();
  const byVehicle = new Map<string, LocalPdfLink>();
  const byPolicy = new Map<string, LocalPdfLink>();
  for (const entry of Object.values(index)) {
    if (!entry || !entry.branchId || !entry.year) continue;
    const linkObj: LocalPdfLink = {
      filePath: entry.fullPath,
      fileName: entry.fileName,
      linkedAt: entry.indexedAt || Date.now(),
      vehicleNumber: entry.vehicleNumber || undefined,
      policyNumber: entry.policyNumber,
    };
    if (entry.vehicleNumber) {
      const key = `${entry.branchId}::${entry.year}::${entry.vehicleNumber}`;
      if (!byVehicle.has(key)) byVehicle.set(key, linkObj);
    }
    if (entry.policyNumber) {
      const normPolicy = normalizeToken(entry.policyNumber);
      if (normPolicy.length >= 6) {
        const key = `${entry.branchId}::${entry.year}::${normPolicy}`;
        if (!byPolicy.has(key)) byPolicy.set(key, linkObj);
      }
    }
  }
  cachedScannedLookups = { byVehicle, byPolicy };
  return cachedScannedLookups;
}

const MAX_SCANNED_INDEX_ENTRIES = 4500;

function writeScannedIndex(index: Record<string, ScannedPdfIndexEntry>): void {
  if (typeof window === 'undefined') return;
  let target = index;
  try {
    const entries = Object.entries(index);
    if (entries.length > MAX_SCANNED_INDEX_ENTRIES) {
      entries.sort((a, b) => (b[1]?.indexedAt || 0) - (a[1]?.indexedAt || 0));
      target = Object.fromEntries(entries.slice(0, MAX_SCANNED_INDEX_ENTRIES));
    }
    cachedScannedIndex = target;
    cachedScannedLookups = null;
    window.localStorage.setItem(SCANNED_PDF_INDEX_KEY, JSON.stringify(target));
  } catch {
    // Quota recovery: keep newest 1500 entries if storage is tight
    try {
      const trimmed = Object.fromEntries(
        Object.entries(index)
          .sort((a, b) => (b[1]?.indexedAt || 0) - (a[1]?.indexedAt || 0))
          .slice(0, 1500),
      );
      cachedScannedIndex = trimmed;
      cachedScannedLookups = null;
      window.localStorage.setItem(SCANNED_PDF_INDEX_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
}

const makeRecordKey = (branchId: BranchId, year: string, recordId: string, recordType: RecordType) =>
  `${branchId}::${year}::rec::${recordId}::${recordType}`;

const makeVehicleKey = (branchId: BranchId, year: string, vehicleNumber: string, recordType: RecordType) =>
  `${branchId}::${year}::veh::${normalizeVehicleKey(vehicleNumber)}::${recordType}`;

const makeScannedKey = (branchId: BranchId, year: string, fileName: string) =>
  `${branchId}::${year}::${fileName.trim().toLowerCase()}`;

export interface ScannedPdfIndexInput {
  branchId: BranchId;
  year: string;
  fileName: string;
  fullPath?: string;
  vehicleNumber?: string;
  policyNumber?: string;
  mtimeMs?: number;
}

function applyScannedPdfToIndex(
  index: Record<string, ScannedPdfIndexEntry>,
  params: ScannedPdfIndexInput,
): boolean {
  if (!params.fileName || !params.year) return false;
  const normVeh = normalizeVehicleKey(params.vehicleNumber);
  const policy = (params.policyNumber || '').trim();
  const folderPath = getIntakeFolderPath(params.branchId, params.year);
  const resolvedPath = (params.fullPath || '').trim() || (folderPath ? joinLocalPath(folderPath, params.fileName) : '');
  if (!resolvedPath) return false;

  const key = makeScannedKey(params.branchId, params.year, params.fileName);
  index[key] = {
    branchId: params.branchId,
    year: params.year,
    fileName: params.fileName.trim(),
    fullPath: resolvedPath,
    vehicleNumber: normVeh,
    policyNumber: policy || undefined,
    mtimeMs: params.mtimeMs,
    indexedAt: Date.now(),
  };
  return true;
}

export function indexScannedPdfBatch(entries: ScannedPdfIndexInput[]): void {
  if (!entries.length) return;
  const index = readScannedIndex();
  let changed = false;
  for (const params of entries) {
    if (applyScannedPdfToIndex(index, params)) {
      changed = true;
    }
  }
  if (changed) {
    writeScannedIndex(index);
  }
}

export function indexScannedPdf(params: ScannedPdfIndexInput): void {
  indexScannedPdfBatch([params]);
}

export function resolvePathFromScannedIndex(
  branchId: BranchId,
  year: string,
  fileName?: string,
): string {
  if (!fileName) return '';
  const index = readScannedIndex();
  const exact = index[makeScannedKey(branchId, year, fileName)];
  if (exact?.fullPath) return exact.fullPath;
  const folder = getIntakeFolderPath(branchId, year);
  return folder ? joinLocalPath(folder, fileName) : '';
}

export interface LinkLocalPdfInput {
  branchId: BranchId;
  year: string;
  recordId: string;
  recordType: RecordType;
  vehicleNumber?: string;
  policyNumber?: string;
  filePath?: string;
  fileName?: string;
}

function applyRecordLinkToStore(
  store: StoredLinksStore,
  params: LinkLocalPdfInput,
  indexSnapshot?: Record<string, ScannedPdfIndexEntry>,
): LocalPdfLink | null {
  const fileName =
    (params.fileName || '').trim() ||
    (params.filePath ? params.filePath.split(/[\\/]/).filter(Boolean).pop() || '' : '');
  if (!fileName || !params.year || !params.recordId) return null;

  let resolvedPath = (params.filePath || '').trim();
  if (!resolvedPath && indexSnapshot) {
    const idxEntry = indexSnapshot[makeScannedKey(params.branchId, params.year, fileName)];
    resolvedPath = idxEntry?.fullPath || '';
  }
  if (!resolvedPath) {
    resolvedPath = resolvePathFromScannedIndex(params.branchId, params.year, fileName);
  }
  const effectivePath = resolvedPath || fileName;

  const entry: LocalPdfLink = {
    filePath: effectivePath,
    fileName,
    linkedAt: Date.now(),
    vehicleNumber: normalizeVehicleKey(params.vehicleNumber) || undefined,
    policyNumber: params.policyNumber?.trim() || undefined,
  };

  const rKey = makeRecordKey(params.branchId, params.year, params.recordId, params.recordType);
  store.byRecord[rKey] = entry;
  if (store.unlinked?.[rKey]) {
    delete store.unlinked[rKey];
  }

  const normVeh = normalizeVehicleKey(params.vehicleNumber);
  if (normVeh) {
    const vKey = makeVehicleKey(params.branchId, params.year, normVeh, params.recordType);
    store.byVehicle[vKey] = entry;
    if (store.unlinked?.[vKey]) {
      delete store.unlinked[vKey];
    }
  }

  return entry;
}

export function linkLocalPdfToRecordBatch(entries: LinkLocalPdfInput[]): number {
  if (!entries.length) return 0;
  const store = readLinksStore();
  const indexSnapshot = readScannedIndex();
  let count = 0;
  for (const params of entries) {
    if (applyRecordLinkToStore(store, params, indexSnapshot)) {
      count += 1;
    }
  }
  if (count > 0) {
    writeLinksStore(store);
  }
  return count;
}

export function linkLocalPdfToRecord(params: LinkLocalPdfInput): LocalPdfLink | null {
  const store = readLinksStore();
  const entry = applyRecordLinkToStore(store, params);
  if (!entry) return null;
  writeLinksStore(store);
  return entry;
}

export function getLocalPdfLink(params: {
  branchId: BranchId;
  year: string;
  recordId?: string;
  vehicleNumber?: string;
  policyNumber?: string;
  recordType: RecordType;
}): LocalPdfLink | null {
  if (!params.year) return null;
  const store = readLinksStore();
  const rKey = params.recordId
    ? makeRecordKey(params.branchId, params.year, params.recordId, params.recordType)
    : '';
  const normVeh = normalizeVehicleKey(params.vehicleNumber);
  const vKey = normVeh ? makeVehicleKey(params.branchId, params.year, normVeh, params.recordType) : '';

  if (rKey && store.byRecord[rKey]) {
    return store.byRecord[rKey];
  }
  if (rKey && store.unlinked?.[rKey]) {
    return null;
  }
  if (vKey && store.byVehicle[vKey]) {
    return store.byVehicle[vKey];
  }
  if (vKey && store.unlinked?.[vKey]) {
    return null;
  }

  // Fallback for Insurance records: O(1) lookup against local scanned PDF index on this PC
  if (params.recordType === 'insurance' && (normVeh || params.policyNumber)) {
    const lookups = getScannedLookups();
    if (normVeh) {
      const byVehHit = lookups.byVehicle.get(`${params.branchId}::${params.year}::${normVeh}`);
      if (byVehHit) return byVehHit;
    }
    const normPolicy = normalizeToken(params.policyNumber);
    if (normPolicy.length >= 6) {
      const byPolHit = lookups.byPolicy.get(`${params.branchId}::${params.year}::${normPolicy}`);
      if (byPolHit) return byPolHit;
    }
  }

  return null;
}

export function unlinkLocalPdfFromRecord(params: {
  branchId: BranchId;
  year: string;
  recordId?: string;
  vehicleNumber?: string;
  recordType: RecordType;
}): void {
  if (!params.year) return;
  const store = readLinksStore();
  const unlinked = store.unlinked ?? {};
  if (params.recordId) {
    const rKey = makeRecordKey(params.branchId, params.year, params.recordId, params.recordType);
    delete store.byRecord[rKey];
    unlinked[rKey] = true;
  }
  const normVeh = normalizeVehicleKey(params.vehicleNumber);
  if (normVeh) {
    const vKey = makeVehicleKey(params.branchId, params.year, normVeh, params.recordType);
    delete store.byVehicle[vKey];
    unlinked[vKey] = true;
  }
  store.unlinked = unlinked;
  writeLinksStore(store);
}

export async function resolveExistingLocalPdfPath(params: {
  branchId: BranchId;
  year: string;
  recordId?: string;
  recordType: RecordType;
  link: LocalPdfLink;
}): Promise<{ exists: boolean; resolvedPath: string; fileName: string }> {
  const checkFn = window.electronAPI?.pdfIntake?.checkFile;
  if (!checkFn) {
    return {
      exists: Boolean(params.link.filePath),
      resolvedPath: params.link.filePath,
      fileName: params.link.fileName,
    };
  }

  const candidates = new Set<string>();
  if (params.link.filePath && /[\\/]/.test(params.link.filePath)) {
    candidates.add(params.link.filePath);
  }
  const intakeFolder = getIntakeFolderPath(params.branchId, params.year);
  if (intakeFolder && params.link.fileName) {
    candidates.add(joinLocalPath(intakeFolder, params.link.fileName));
  }

  for (const candidate of candidates) {
    const check = await checkFn(candidate).catch(() => null);
    if (check?.exists) {
      const resolvedPath = (check.fullPath || candidate).trim();
      const fileName = (check.name || params.link.fileName).trim();
      if (params.recordId && resolvedPath !== params.link.filePath) {
        linkLocalPdfToRecord({
          branchId: params.branchId,
          year: params.year,
          recordId: params.recordId,
          recordType: params.recordType,
          vehicleNumber: params.link.vehicleNumber,
          policyNumber: params.link.policyNumber,
          filePath: resolvedPath,
          fileName,
        });
      }
      return { exists: true, resolvedPath, fileName };
    }
  }

  return {
    exists: false,
    resolvedPath: params.link.filePath,
    fileName: params.link.fileName,
  };
}

export async function pickLocalPdfViaElectron(defaultFolder?: string): Promise<{
  name: string;
  fullPath: string;
} | null> {
  const selectFile = window.electronAPI?.pdfIntake?.selectFile;
  if (!selectFile) return null;
  const picked = await selectFile(defaultFolder);
  if (!picked?.fullPath) return null;
  return { name: picked.name, fullPath: picked.fullPath };
}

export async function matchFolderPdfsToRecords(params: {
  branchId: BranchId;
  year: string;
  records: ClientRecord[];
  userCompanies?: string[];
  onProgress?: (current: number, total: number, fileName: string) => void;
}): Promise<{
  folderPath: string;
  totalFiles: number;
  newlyMatched: number;
  alreadyLinked: number;
  parsedFiles: number;
}> {
  const folderPath = getIntakeFolderPath(params.branchId, params.year);
  const electronPdf = window.electronAPI?.pdfIntake;
  if (!folderPath || !electronPdf?.listFolder || !electronPdf?.readFile) {
    return { folderPath, totalFiles: 0, newlyMatched: 0, alreadyLinked: 0, parsedFiles: 0 };
  }

  const files = await electronPdf.listFolder(folderPath);
  if (!files.length) {
    return { folderPath, totalFiles: 0, newlyMatched: 0, alreadyLinked: 0, parsedFiles: 0 };
  }

  const insuranceRecords = params.records.filter((r) => Boolean(r.insurance?.expiryDate));
  const store = readLinksStore();
  const scannedIndex = readScannedIndex();

  let alreadyLinked = 0;
  let newlyMatched = 0;
  let parsedFiles = 0;
  let linksDirty = false;
  let indexDirty = false;
  const matchedFileKeys = new Set<string>();
  const unmatchedRecords: ClientRecord[] = [];

  // Build O(1) lookup maps across existing scanned index & filename tokens to avoid O(R * F) scans
  const indexedByVeh = new Map<string, (typeof files)[number]>();
  const indexedByPolicy = new Map<string, (typeof files)[number]>();
  const indexedFilesNormalized: Array<{ file: (typeof files)[number]; normName: string }> = [];

  for (const f of files) {
    const idx = scannedIndex[makeScannedKey(params.branchId, params.year, f.name)];
    if (idx) {
      if (idx.vehicleNumber && !indexedByVeh.has(idx.vehicleNumber)) {
        indexedByVeh.set(idx.vehicleNumber, f);
      }
      const normIdxPol = normalizeToken(idx.policyNumber);
      if (normIdxPol.length >= 6 && !indexedByPolicy.has(normIdxPol)) {
        indexedByPolicy.set(normIdxPol, f);
      }
    }
    indexedFilesNormalized.push({
      file: f,
      normName: normalizeToken(f.name.replace(/\.pdf$/i, '')),
    });
  }

  for (const rec of insuranceRecords) {
    const rKey = makeRecordKey(params.branchId, params.year, rec.id, 'insurance');
    if (store.byRecord[rKey]) {
      const check = await resolveExistingLocalPdfPath({
        branchId: params.branchId,
        year: params.year,
        recordId: rec.id,
        recordType: 'insurance',
        link: store.byRecord[rKey],
      });
      if (check.exists) {
        alreadyLinked += 1;
        matchedFileKeys.add(check.fileName.toLowerCase());
        continue;
      }
    }

    const normVeh = normalizeVehicleKey(rec.vehicleNumber);
    const normPolicy = normalizeToken(rec.insurance?.policyNumber);

    // 1. Check cached scanned index first
    const indexedMatch =
      (normVeh ? indexedByVeh.get(normVeh) : undefined) ||
      (normPolicy.length >= 6 ? indexedByPolicy.get(normPolicy) : undefined);

    if (indexedMatch) {
      if (
        applyRecordLinkToStore(
          store,
          {
            branchId: params.branchId,
            year: params.year,
            recordId: rec.id,
            recordType: 'insurance',
            vehicleNumber: rec.vehicleNumber,
            policyNumber: rec.insurance?.policyNumber,
            filePath: indexedMatch.fullPath,
            fileName: indexedMatch.name,
          },
          scannedIndex,
        )
      ) {
        linksDirty = true;
      }
      newlyMatched += 1;
      matchedFileKeys.add(indexedMatch.name.toLowerCase());
      continue;
    }

    // 2. Match directly by filename token (e.g. GJ03AB1234_Bajaj.pdf)
    const filenameMatch = indexedFilesNormalized.find(({ normName }) => {
      if (normVeh.length >= 6 && normName.includes(normVeh)) return true;
      if (normPolicy.length >= 7 && normName.includes(normPolicy)) return true;
      return false;
    })?.file;

    if (filenameMatch) {
      if (
        applyScannedPdfToIndex(scannedIndex, {
          branchId: params.branchId,
          year: params.year,
          fileName: filenameMatch.name,
          fullPath: filenameMatch.fullPath,
          vehicleNumber: rec.vehicleNumber,
          policyNumber: rec.insurance?.policyNumber,
          mtimeMs: filenameMatch.mtimeMs,
        })
      ) {
        indexDirty = true;
      }
      if (
        applyRecordLinkToStore(
          store,
          {
            branchId: params.branchId,
            year: params.year,
            recordId: rec.id,
            recordType: 'insurance',
            vehicleNumber: rec.vehicleNumber,
            policyNumber: rec.insurance?.policyNumber,
            filePath: filenameMatch.fullPath,
            fileName: filenameMatch.name,
          },
          scannedIndex,
        )
      ) {
        linksDirty = true;
      }
      newlyMatched += 1;
      matchedFileKeys.add(filenameMatch.name.toLowerCase());
      continue;
    }

    unmatchedRecords.push(rec);
  }

  // Flush quick index/filename matches once before checking any unparsed files
  if (indexDirty) {
    writeScannedIndex(scannedIndex);
    indexDirty = false;
  }
  if (linksDirty) {
    writeLinksStore(store);
    linksDirty = false;
  }

  // 3. Parse only truly unindexed (or modified) PDFs if unmatched records still remain
  if (unmatchedRecords.length > 0) {
    const unindexedFiles = files.filter((f) => {
      if (matchedFileKeys.has(f.name.toLowerCase())) return false;
      const idx = scannedIndex[makeScannedKey(params.branchId, params.year, f.name)];
      if (!idx) return true;
      if (idx.mtimeMs !== undefined && f.mtimeMs && idx.mtimeMs !== f.mtimeMs) return true;
      return false;
    });

    const recordByVeh = new Map<string, ClientRecord>();
    const recordByPolicy = new Map<string, ClientRecord>();
    for (const rec of unmatchedRecords) {
      const nv = normalizeVehicleKey(rec.vehicleNumber);
      if (nv) recordByVeh.set(nv, rec);
      const np = normalizeToken(rec.insurance?.policyNumber);
      if (np.length >= 6) recordByPolicy.set(np, rec);
    }

    const FLUSH_BATCH = 15;
    try {
      for (let i = 0; i < unindexedFiles.length; i++) {
        if (recordByVeh.size === 0 && recordByPolicy.size === 0) break;

        const file = unindexedFiles[i];
        params.onProgress?.(i + 1, unindexedFiles.length, file.name);
        try {
          const data = await electronPdf.readFile(file.fullPath);
          if (data?.buffer) {
            parsedFiles += 1;
            const parsed = await parseInsurancePDF(
              data.buffer,
              params.year,
              params.branchId,
              file.name,
              params.userCompanies,
            );
            if (
              applyScannedPdfToIndex(scannedIndex, {
                branchId: params.branchId,
                year: params.year,
                fileName: file.name,
                fullPath: file.fullPath,
                vehicleNumber: parsed?.vehicleNumber || '',
                policyNumber: parsed?.policyNumber,
                mtimeMs: file.mtimeMs,
              })
            ) {
              indexDirty = true;
            }
            if (parsed) {
              const pVeh = normalizeVehicleKey(parsed.vehicleNumber);
              const pPol = normalizeToken(parsed.policyNumber);
              const targetRec =
                (pVeh ? recordByVeh.get(pVeh) : undefined) ||
                (pPol.length >= 6 ? recordByPolicy.get(pPol) : undefined);
              if (targetRec) {
                if (
                  applyRecordLinkToStore(
                    store,
                    {
                      branchId: params.branchId,
                      year: params.year,
                      recordId: targetRec.id,
                      recordType: 'insurance',
                      vehicleNumber: targetRec.vehicleNumber,
                      policyNumber: parsed.policyNumber || targetRec.insurance?.policyNumber,
                      filePath: file.fullPath,
                      fileName: file.name,
                    },
                    scannedIndex,
                  )
                ) {
                  linksDirty = true;
                }
                newlyMatched += 1;
                if (pVeh) recordByVeh.delete(pVeh);
                if (pPol) recordByPolicy.delete(pPol);
              }
            }
          }
        } catch {
          // Skip unreadable PDF without stopping batch matching
        }

        if ((i + 1) % FLUSH_BATCH === 0) {
          if (indexDirty) {
            writeScannedIndex(scannedIndex);
            indexDirty = false;
          }
          if (linksDirty) {
            writeLinksStore(store);
            linksDirty = false;
          }
          await new Promise<void>((resolve) => setTimeout(resolve, 16));
        } else if ((i + 1) % 5 === 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, 4));
        }
      }
    } finally {
      if (indexDirty) {
        writeScannedIndex(scannedIndex);
      }
      if (linksDirty) {
        writeLinksStore(store);
      }
    }
  }

  return {
    folderPath,
    totalFiles: files.length,
    newlyMatched,
    alreadyLinked,
    parsedFiles,
  };
}

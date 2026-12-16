import { type BranchId, type ClientRecord, type RecordType } from '../types';
import {
  extractVehicleNumber,
  parseInsurancePDFWithText,
} from '../utils/pdfInsuranceParser';
import { getIntakeFolderPath } from './pdfFolderWatcher';

export const LOCAL_PDF_LINKS_CHANGED_EVENT = 'shreenath-local-pdf-links-changed';

const LOCAL_PDF_LINKS_KEY = 'shreenath_local_pdf_links_v1';
const SCANNED_PDF_INDEX_KEY = 'shreenath_scanned_pdf_index_v1';
const PDF_FOLDER_PREFIX = 'shreenath_pdf_folder_';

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
  filenameOnly?: boolean;
}

export function normalizeVehicleKey(vehicleNumber?: string | null): string {
  let cleaned = (vehicleNumber || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (/^[A-Z]{2}[0-9][A-Z]/.test(cleaned)) {
    cleaned = cleaned.slice(0, 2) + '0' + cleaned.slice(2);
  }
  return cleaned;
}

function rawAlnumUpper(value?: string | null): string {
  return (value || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

export function getVehicleKeyVariants(vehicleNumber?: string | null): string[] {
  const canonical = normalizeVehicleKey(vehicleNumber);
  const raw = rawAlnumUpper(vehicleNumber);
  if (!canonical) return [];
  return raw && raw !== canonical ? [canonical, raw] : [canonical];
}

function normalizeToken(value?: string | null): string {
  return (value || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

export function extractPolicyFromNotes(notes?: string | null): string | undefined {
  if (!notes) return undefined;
  const match = notes.match(/Policy\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\/-]{5,35})/i);
  return match?.[1]?.trim() || undefined;
}

export function getRecordPolicyNumber(record: Pick<ClientRecord, 'insurance'>): string | undefined {
  return record.insurance?.policyNumber?.trim() || extractPolicyFromNotes(record.insurance?.notes);
}

export function getAllBranchIntakeFolders(branchId: BranchId, preferredYear?: string): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  const addFolder = (folder?: string | null) => {
    const trimmed = (folder || '').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(trimmed);
  };

  if (preferredYear) {
    addFolder(getIntakeFolderPath(branchId, preferredYear));
  }

  if (typeof window !== 'undefined') {
    try {
      const branchPrefix = `${PDF_FOLDER_PREFIX}${branchId}_`;
      const keys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(branchPrefix)) keys.push(k);
      }
      keys.sort().reverse();
      for (const k of keys) {
        addFolder(window.localStorage.getItem(k));
      }
    } catch {
      // Ignore storage read errors
    }
  }

  return ordered;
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
  byBranchVehicle: Map<string, LocalPdfLink>;
  byPolicy: Map<string, LocalPdfLink>;
  byBranchPolicy: Map<string, LocalPdfLink>;
  byFileName: Map<string, LocalPdfLink>;
  byBranchFileName: Map<string, LocalPdfLink>;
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
  const byBranchVehicle = new Map<string, LocalPdfLink>();
  const byPolicy = new Map<string, LocalPdfLink>();
  const byBranchPolicy = new Map<string, LocalPdfLink>();
  const byFileName = new Map<string, LocalPdfLink>();
  const byBranchFileName = new Map<string, LocalPdfLink>();

  const entries = Object.values(index).sort((a, b) => (b?.indexedAt || 0) - (a?.indexedAt || 0));
  for (const entry of entries) {
    if (!entry || !entry.branchId || !entry.year || !entry.fullPath) continue;
    const normVeh = normalizeVehicleKey(entry.vehicleNumber);
    const linkObj: LocalPdfLink = {
      filePath: entry.fullPath,
      fileName: entry.fileName,
      linkedAt: entry.indexedAt || Date.now(),
      vehicleNumber: normVeh || undefined,
      policyNumber: entry.policyNumber,
    };

    if (entry.fileName) {
      const fKey = `${entry.branchId}::${entry.year}::${entry.fileName.trim().toLowerCase()}`;
      if (!byFileName.has(fKey)) byFileName.set(fKey, linkObj);
      const bfKey = `${entry.branchId}::${entry.fileName.trim().toLowerCase()}`;
      if (!byBranchFileName.has(bfKey)) byBranchFileName.set(bfKey, linkObj);
    }

    if (normVeh) {
      const key = `${entry.branchId}::${entry.year}::${normVeh}`;
      if (!byVehicle.has(key)) byVehicle.set(key, linkObj);
      const bKey = `${entry.branchId}::${normVeh}`;
      if (!byBranchVehicle.has(bKey)) byBranchVehicle.set(bKey, linkObj);
    }
    if (entry.policyNumber) {
      const normPolicy = normalizeToken(entry.policyNumber);
      if (normPolicy.length >= 6) {
        const key = `${entry.branchId}::${entry.year}::${normPolicy}`;
        if (!byPolicy.has(key)) byPolicy.set(key, linkObj);
        const bpKey = `${entry.branchId}::${normPolicy}`;
        if (!byBranchPolicy.has(bpKey)) byBranchPolicy.set(bpKey, linkObj);
      }
    }
  }
  cachedScannedLookups = { byVehicle, byBranchVehicle, byPolicy, byBranchPolicy, byFileName, byBranchFileName };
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
    window.dispatchEvent(new CustomEvent(LOCAL_PDF_LINKS_CHANGED_EVENT));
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
      window.dispatchEvent(new CustomEvent(LOCAL_PDF_LINKS_CHANGED_EVENT));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
}

const makeRecordKey = (branchId: BranchId, year: string, recordId: string, recordType: RecordType) =>
  `${branchId}::${year}::rec::${recordId}::${recordType}`;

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
  filenameOnly?: boolean;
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
  const prev = index[key];
  if (params.filenameOnly && prev && !prev.filenameOnly && (prev.vehicleNumber || prev.policyNumber)) {
    // Keep richer PDF-content index intact; only update fullPath if moved
    if (prev.fullPath !== resolvedPath) {
      index[key] = { ...prev, fullPath: resolvedPath, mtimeMs: params.mtimeMs ?? prev.mtimeMs };
      return true;
    }
    return false;
  }

  index[key] = {
    branchId: params.branchId,
    year: params.year,
    fileName: params.fileName.trim(),
    fullPath: resolvedPath,
    vehicleNumber: normVeh,
    policyNumber: policy || undefined,
    mtimeMs: params.mtimeMs,
    indexedAt: Date.now(),
    ...(params.filenameOnly ? { filenameOnly: true } : {}),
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

  const lookups = getScannedLookups();
  const lower = fileName.trim().toLowerCase();
  const hit =
    lookups.byFileName.get(`${branchId}::${year}::${lower}`) ||
    lookups.byBranchFileName.get(`${branchId}::${lower}`);
  if (hit?.filePath) return hit.filePath;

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
  if (!resolvedPath || !/[\\/]/.test(resolvedPath)) {
    const fallbackResolved = resolvePathFromScannedIndex(params.branchId, params.year, fileName);
    if (fallbackResolved && /[\\/]/.test(fallbackResolved)) {
      resolvedPath = fallbackResolved;
    }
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

  for (const vehVariant of getVehicleKeyVariants(params.vehicleNumber)) {
    const vKey = `${params.branchId}::${params.year}::veh::${vehVariant}::${params.recordType}`;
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

function hydrateLinkPathIfBare(branchId: BranchId, year: string, link: LocalPdfLink): LocalPdfLink {
  if (link.filePath && /[\\/]/.test(link.filePath)) {
    return link;
  }
  const resolved = resolvePathFromScannedIndex(branchId, year, link.fileName);
  return resolved && /[\\/]/.test(resolved) ? { ...link, filePath: resolved } : link;
}

export function getLocalPdfLink(params: {
  branchId: BranchId;
  year: string;
  recordId?: string;
  vehicleNumber?: string;
  policyNumber?: string;
  notes?: string;
  recordType: RecordType;
}): LocalPdfLink | null {
  if (!params.year) return null;
  const store = readLinksStore();
  const rKey = params.recordId
    ? makeRecordKey(params.branchId, params.year, params.recordId, params.recordType)
    : '';
  const vehVariants = getVehicleKeyVariants(params.vehicleNumber);

  if (rKey && store.byRecord[rKey]) {
    return hydrateLinkPathIfBare(params.branchId, params.year, store.byRecord[rKey]);
  }
  if (rKey && store.unlinked?.[rKey]) {
    return null;
  }

  for (const vVar of vehVariants) {
    const vKey = `${params.branchId}::${params.year}::veh::${vVar}::${params.recordType}`;
    if (store.byVehicle[vKey]) {
      return hydrateLinkPathIfBare(params.branchId, params.year, store.byVehicle[vKey]);
    }
    if (store.unlinked?.[vKey]) {
      return null;
    }
  }

  // Fallback for Insurance records: O(1) lookup against local scanned PDF index on this PC
  const effectivePolicy = params.policyNumber?.trim() || extractPolicyFromNotes(params.notes);
  if (params.recordType === 'insurance' && (vehVariants.length > 0 || effectivePolicy)) {
    const lookups = getScannedLookups();
    for (const vVar of vehVariants) {
      const byVehHit = lookups.byVehicle.get(`${params.branchId}::${params.year}::${vVar}`);
      if (byVehHit) return byVehHit;
    }
    const normPolicy = normalizeToken(effectivePolicy);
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
  recordOnly?: boolean;
}): void {
  if (!params.year) return;
  const store = readLinksStore();
  const unlinked = store.unlinked ?? {};
  if (params.recordId) {
    const rKey = makeRecordKey(params.branchId, params.year, params.recordId, params.recordType);
    delete store.byRecord[rKey];
    unlinked[rKey] = true;
  }
  if (!params.recordOnly) {
    for (const vVar of getVehicleKeyVariants(params.vehicleNumber)) {
      const vKey = `${params.branchId}::${params.year}::veh::${vVar}::${params.recordType}`;
      delete store.byVehicle[vKey];
      unlinked[vKey] = true;
    }
  }
  store.unlinked = unlinked;
  writeLinksStore(store);
}

function filenameMatchesRecordTokens(
  fileName: string,
  vehVariants: string[],
  normPolicy?: string,
): boolean {
  const baseName = fileName.replace(/\.pdf$/i, '');
  const normBase = normalizeToken(baseName);
  const extractedVeh = normalizeVehicleKey(extractVehicleNumber('', fileName));

  for (const nv of vehVariants) {
    if (nv.length >= 6 && normBase.includes(nv)) return true;
    if (extractedVeh && extractedVeh === nv) return true;
  }
  if (normPolicy && normPolicy.length >= 6 && normBase.includes(normPolicy)) return true;
  return false;
}

export async function resolveExistingLocalPdfPath(params: {
  branchId: BranchId;
  year: string;
  recordId?: string;
  recordType: RecordType;
  vehicleNumber?: string;
  policyNumber?: string;
  notes?: string;
  link: LocalPdfLink;
}): Promise<{ exists: boolean; resolvedPath: string; fileName: string }> {
  const electronPdf = window.electronAPI?.pdfIntake;
  const checkFn = electronPdf?.checkFile;
  if (!checkFn) {
    return {
      exists: Boolean(params.link.filePath),
      resolvedPath: params.link.filePath,
      fileName: params.link.fileName,
    };
  }

  const effectiveVeh = params.vehicleNumber || params.link.vehicleNumber;
  const effectivePolicy = params.policyNumber || params.link.policyNumber || extractPolicyFromNotes(params.notes);
  const vehVariants = getVehicleKeyVariants(effectiveVeh);
  const normPolicy = normalizeToken(effectivePolicy);

  const candidates = new Set<string>();
  if (params.link.filePath && /[\\/]/.test(params.link.filePath)) {
    candidates.add(params.link.filePath);
  }

  const branchFolders = getAllBranchIntakeFolders(params.branchId, params.year);
  if (params.link.fileName) {
    for (const folder of branchFolders) {
      candidates.add(joinLocalPath(folder, params.link.fileName));
    }
  }

  // Also check cached scannedIndex paths (including by filename, vehicle, or policy across branch folders)
  const lookups = getScannedLookups();
  if (params.link.fileName) {
    const lowerName = params.link.fileName.trim().toLowerCase();
    const byYearName = lookups.byFileName.get(`${params.branchId}::${params.year}::${lowerName}`);
    const byAnyName = lookups.byBranchFileName.get(`${params.branchId}::${lowerName}`);
    if (byYearName?.filePath) candidates.add(byYearName.filePath);
    if (byAnyName?.filePath) candidates.add(byAnyName.filePath);
  }
  for (const nv of vehVariants) {
    const byYearVeh = lookups.byVehicle.get(`${params.branchId}::${params.year}::${nv}`);
    const byBranchVeh = lookups.byBranchVehicle.get(`${params.branchId}::${nv}`);
    if (byYearVeh?.filePath) candidates.add(byYearVeh.filePath);
    if (byBranchVeh?.filePath) candidates.add(byBranchVeh.filePath);
  }
  if (normPolicy.length >= 6) {
    const byYearPol = lookups.byPolicy.get(`${params.branchId}::${params.year}::${normPolicy}`);
    const byBranchPol = lookups.byBranchPolicy.get(`${params.branchId}::${normPolicy}`);
    if (byYearPol?.filePath) candidates.add(byYearPol.filePath);
    if (byBranchPol?.filePath) candidates.add(byBranchPol.filePath);
  }

  const acceptExistingPath = async (candidatePath: string): Promise<{ exists: true; resolvedPath: string; fileName: string } | null> => {
    const check = await checkFn(candidatePath).catch(() => null);
    if (!check?.exists) return null;
    const resolvedPath = (check.fullPath || candidatePath).trim();
    const fileName = (check.name || params.link.fileName).trim();
    if (params.recordId && (resolvedPath !== params.link.filePath || fileName !== params.link.fileName)) {
      linkLocalPdfToRecord({
        branchId: params.branchId,
        year: params.year,
        recordId: params.recordId,
        recordType: params.recordType,
        vehicleNumber: effectiveVeh,
        policyNumber: effectivePolicy,
        filePath: resolvedPath,
        fileName,
      });
    }
    return { exists: true, resolvedPath, fileName };
  };

  for (const candidate of candidates) {
    const hit = await acceptExistingPath(candidate);
    if (hit) return hit;
  }

  // Deep folder / subfolder discovery fallback before asking user to "Locate PDF"
  if (electronPdf?.listFolder && branchFolders.length > 0) {
    const lowerTargetName = (params.link.fileName || '').trim().toLowerCase();
    for (const folder of branchFolders) {
      const files = await electronPdf.listFolder(folder).catch(() => []);
      if (!files.length) continue;

      if (lowerTargetName) {
        const nameHit = files.find((f) => f.name.trim().toLowerCase() === lowerTargetName);
        if (nameHit) {
          const hit = await acceptExistingPath(nameHit.fullPath);
          if (hit) return hit;
        }
      }

      if (vehVariants.length > 0 || normPolicy.length >= 6) {
        const tokenHit = files.find((f) => filenameMatchesRecordTokens(f.name, vehVariants, normPolicy));
        if (tokenHit) {
          indexScannedPdf({
            branchId: params.branchId,
            year: params.year,
            fileName: tokenHit.name,
            fullPath: tokenHit.fullPath,
            vehicleNumber: vehVariants[0],
            policyNumber: effectivePolicy,
            mtimeMs: tokenHit.mtimeMs,
          });
          const hit = await acceptExistingPath(tokenHit.fullPath);
          if (hit) return hit;
        }
      }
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

/**
 * Lightweight, metadata-only index pass that discovers PDFs whose filenames already
 * carry a recognizable vehicle number without reading PDF file bytes.
 */
export async function syncFolderFilenamesToIndex(branchId: BranchId, year: string): Promise<number> {
  if (!year) return 0;
  const folderPath = getIntakeFolderPath(branchId, year);
  const electronPdf = window.electronAPI?.pdfIntake;
  if (!folderPath || !electronPdf?.listFolder) return 0;

  const files = await electronPdf.listFolder(folderPath).catch(() => []);
  if (!files.length) return 0;

  const index = readScannedIndex();
  let added = 0;
  let changed = false;

  for (const f of files) {
    const key = makeScannedKey(branchId, year, f.name);
    const existing = index[key];
    if (existing) {
      if (existing.fullPath !== f.fullPath) {
        index[key] = { ...existing, fullPath: f.fullPath, mtimeMs: f.mtimeMs };
        changed = true;
      }
      continue;
    }

    const extracted = normalizeVehicleKey(extractVehicleNumber('', f.name));
    if (!extracted) continue;

    if (
      applyScannedPdfToIndex(index, {
        branchId,
        year,
        fileName: f.name,
        fullPath: f.fullPath,
        vehicleNumber: extracted,
        mtimeMs: f.mtimeMs,
        filenameOnly: true,
      })
    ) {
      changed = true;
      added += 1;
    }
  }

  if (changed) {
    writeScannedIndex(index);
  }
  return added;
}

/**
 * Ensures a newly approved / auto-approved Pending Insurance record gets linked
 * to its real on-disk PDF across scanned indexes, subfolders, or linked year folders.
 */
export async function ensurePendingRecordPdfLinked(params: {
  branchId: BranchId;
  year: string;
  activeYear?: string;
  recordId: string;
  vehicleNumber: string;
  policyNumber?: string;
  notes?: string;
  preferredFileName?: string;
  userCompanies?: string[];
}): Promise<LocalPdfLink | null> {
  if (!isLocalPdfFeatureAvailable() || !params.year || !params.recordId) return null;
  const electronPdf = window.electronAPI?.pdfIntake;
  const effectivePolicy = params.policyNumber?.trim() || extractPolicyFromNotes(params.notes);
  const vehVariants = getVehicleKeyVariants(params.vehicleNumber);
  const normPolicy = normalizeToken(effectivePolicy);

  // 1. Try existing link or scanned index across preferred year + active year first
  const searchYears = Array.from(new Set([params.year, params.activeYear].filter((y): y is string => Boolean(y))));
  const candidateYears = searchYears.length > 0 ? searchYears : [params.year];

  const immediateFileName = params.preferredFileName?.trim();
  const immediatePath =
    (immediateFileName &&
      candidateYears.map((y) => resolvePathFromScannedIndex(params.branchId, y, immediateFileName)).find((p) => /[\\/]/.test(p))) ||
    undefined;

  const provisional = immediateFileName
    ? linkLocalPdfToRecord({
        branchId: params.branchId,
        year: params.year,
        recordId: params.recordId,
        recordType: 'insurance',
        vehicleNumber: params.vehicleNumber,
        policyNumber: effectivePolicy,
        filePath: immediatePath || immediateFileName,
        fileName: immediateFileName,
      })
    : getLocalPdfLink({
        branchId: params.branchId,
        year: params.year,
        recordId: params.recordId,
        vehicleNumber: params.vehicleNumber,
        policyNumber: effectivePolicy,
        notes: params.notes,
        recordType: 'insurance',
      });

  if (provisional) {
    const resolved = await resolveExistingLocalPdfPath({
      branchId: params.branchId,
      year: params.year,
      recordId: params.recordId,
      recordType: 'insurance',
      vehicleNumber: params.vehicleNumber,
      policyNumber: effectivePolicy,
      notes: params.notes,
      link: provisional,
    });
    if (resolved.exists) {
      return linkLocalPdfToRecord({
        branchId: params.branchId,
        year: params.year,
        recordId: params.recordId,
        recordType: 'insurance',
        vehicleNumber: params.vehicleNumber,
        policyNumber: effectivePolicy,
        filePath: resolved.resolvedPath,
        fileName: resolved.fileName,
      });
    }
  }

  if (!electronPdf?.listFolder) return provisional;

  // 2. Discover in branch intake folders even if sourceFileName was blank or moved
  const folders = getAllBranchIntakeFolders(params.branchId, params.year);
  if (params.activeYear && params.activeYear !== params.year) {
    for (const f of getAllBranchIntakeFolders(params.branchId, params.activeYear)) {
      if (!folders.includes(f)) folders.push(f);
    }
  }

  for (const folder of folders) {
    const files = await electronPdf.listFolder(folder).catch(() => []);
    if (!files.length) continue;

    if (immediateFileName) {
      const exactNameHit = files.find((f) => f.name.trim().toLowerCase() === immediateFileName.toLowerCase());
      if (exactNameHit) {
        indexScannedPdf({
          branchId: params.branchId,
          year: params.year,
          fileName: exactNameHit.name,
          fullPath: exactNameHit.fullPath,
          vehicleNumber: params.vehicleNumber,
          policyNumber: effectivePolicy,
          mtimeMs: exactNameHit.mtimeMs,
        });
        return linkLocalPdfToRecord({
          branchId: params.branchId,
          year: params.year,
          recordId: params.recordId,
          recordType: 'insurance',
          vehicleNumber: params.vehicleNumber,
          policyNumber: effectivePolicy,
          filePath: exactNameHit.fullPath,
          fileName: exactNameHit.name,
        });
      }
    }

    const tokenHit = files.find((f) => filenameMatchesRecordTokens(f.name, vehVariants, normPolicy));
    if (tokenHit) {
      indexScannedPdf({
        branchId: params.branchId,
        year: params.year,
        fileName: tokenHit.name,
        fullPath: tokenHit.fullPath,
        vehicleNumber: params.vehicleNumber,
        policyNumber: effectivePolicy,
        mtimeMs: tokenHit.mtimeMs,
      });
      return linkLocalPdfToRecord({
        branchId: params.branchId,
        year: params.year,
        recordId: params.recordId,
        recordType: 'insurance',
        vehicleNumber: params.vehicleNumber,
        policyNumber: effectivePolicy,
        filePath: tokenHit.fullPath,
        fileName: tokenHit.name,
      });
    }

    // 3. Parse unindexed / newest PDFs in folder if still missing (e.g. pending came from cloud/other PC)
    if (electronPdf.readFile) {
      const scannedIndex = readScannedIndex();
      const sortedUnindexed = files
        .filter((f) => {
          const idx = scannedIndex[makeScannedKey(params.branchId, params.year, f.name)];
          return !idx || !idx.vehicleNumber || idx.filenameOnly;
        })
        .sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));

      for (const file of sortedUnindexed) {
        try {
          const data = await electronPdf.readFile(file.fullPath);
          if (!data?.buffer) continue;
          const { record: parsed, fullText } = await parseInsurancePDFWithText(
            data.buffer,
            params.year,
            params.branchId,
            file.name,
            params.userCompanies,
          );
          indexScannedPdf({
            branchId: params.branchId,
            year: params.year,
            fileName: file.name,
            fullPath: file.fullPath,
            vehicleNumber: parsed?.vehicleNumber || '',
            policyNumber: parsed?.policyNumber,
            mtimeMs: file.mtimeMs,
          });
          const pVeh = normalizeVehicleKey(parsed?.vehicleNumber);
          const pPol = normalizeToken(parsed?.policyNumber);
          const normFullText = normalizeToken(fullText);
          const textHasVeh = vehVariants.some((v) => v.length >= 7 && normFullText.includes(v));
          const textHasPol = normPolicy.length >= 6 && normFullText.includes(normPolicy);

          if ((pVeh && vehVariants.includes(pVeh)) || (normPolicy.length >= 6 && pPol === normPolicy) || textHasVeh || textHasPol) {
            return linkLocalPdfToRecord({
              branchId: params.branchId,
              year: params.year,
              recordId: params.recordId,
              recordType: 'insurance',
              vehicleNumber: params.vehicleNumber,
              policyNumber: parsed?.policyNumber || effectivePolicy,
              filePath: file.fullPath,
              fileName: file.name,
            });
          }
        } catch {
          // Ignore individual unreadable files
        }
      }
    }
  }

  return provisional;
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
  const matchedFilePaths = new Set<string>();
  const unmatchedRecords: ClientRecord[] = [];

  // Build O(1) lookup maps across existing scanned index & files in folder
  const indexedByVeh = new Map<string, (typeof files)[number]>();
  const indexedByPolicy = new Map<string, (typeof files)[number]>();
  const filesByNormalizedToken: Array<(typeof files)[number]> = [];

  for (const f of files) {
    const key = makeScannedKey(params.branchId, params.year, f.name);
    const idx = scannedIndex[key];
    if (idx) {
      if (idx.fullPath !== f.fullPath) {
        scannedIndex[key] = { ...idx, fullPath: f.fullPath, mtimeMs: f.mtimeMs };
        indexDirty = true;
      }
      for (const nv of getVehicleKeyVariants(idx.vehicleNumber)) {
        if (!indexedByVeh.has(nv)) indexedByVeh.set(nv, f);
      }
      const normIdxPol = normalizeToken(idx.policyNumber);
      if (normIdxPol.length >= 6 && !indexedByPolicy.has(normIdxPol)) {
        indexedByPolicy.set(normIdxPol, f);
      }
    }
    // Also index recognizable vehicle registration in filenames immediately
    const extractedFromName = normalizeVehicleKey(extractVehicleNumber('', f.name));
    if (extractedFromName && !indexedByVeh.has(extractedFromName)) {
      indexedByVeh.set(extractedFromName, f);
    }
    filesByNormalizedToken.push(f);
  }

  for (const rec of insuranceRecords) {
    const rKey = makeRecordKey(params.branchId, params.year, rec.id, 'insurance');
    const existingLink = store.byRecord[rKey];
    const recPolicy = getRecordPolicyNumber(rec);
    const vehVariants = getVehicleKeyVariants(rec.vehicleNumber);
    const normPolicy = normalizeToken(recPolicy);

    if (existingLink) {
      const check = await resolveExistingLocalPdfPath({
        branchId: params.branchId,
        year: params.year,
        recordId: rec.id,
        recordType: 'insurance',
        vehicleNumber: rec.vehicleNumber,
        policyNumber: recPolicy,
        notes: rec.insurance?.notes,
        link: existingLink,
      });
      if (check.exists) {
        alreadyLinked += 1;
        matchedFilePaths.add(check.resolvedPath.toLowerCase());
        continue;
      }
    }

    // 1. Check cached scanned index first (using canonical & legacy vehicle keys + notes policy)
    const indexedMatch =
      vehVariants.map((nv) => indexedByVeh.get(nv)).find(Boolean) ||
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
            policyNumber: recPolicy,
            filePath: indexedMatch.fullPath,
            fileName: indexedMatch.name,
          },
          scannedIndex,
        )
      ) {
        linksDirty = true;
      }
      newlyMatched += 1;
      matchedFilePaths.add(indexedMatch.fullPath.toLowerCase());
      continue;
    }

    // 2. Match directly by filename token (e.g. GJ03AB1234_Bajaj.pdf, GJ-3-AB-1234.pdf)
    const filenameMatch = filesByNormalizedToken.find((f) =>
      filenameMatchesRecordTokens(f.name, vehVariants, normPolicy),
    );

    if (filenameMatch) {
      if (
        applyScannedPdfToIndex(scannedIndex, {
          branchId: params.branchId,
          year: params.year,
          fileName: filenameMatch.name,
          fullPath: filenameMatch.fullPath,
          vehicleNumber: rec.vehicleNumber,
          policyNumber: recPolicy,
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
            policyNumber: recPolicy,
            filePath: filenameMatch.fullPath,
            fileName: filenameMatch.name,
          },
          scannedIndex,
        )
      ) {
        linksDirty = true;
      }
      newlyMatched += 1;
      matchedFilePaths.add(filenameMatch.fullPath.toLowerCase());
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

  // 3. Parse unindexed, incomplete, relocated, or modified PDFs if unmatched records still remain
  if (unmatchedRecords.length > 0) {
    const candidateFiles = files.filter((f) => {
      if (matchedFilePaths.has(f.fullPath.toLowerCase())) return false;
      const idx = scannedIndex[makeScannedKey(params.branchId, params.year, f.name)];
      if (!idx) return true;
      if (!idx.fullPath || idx.fullPath.toLowerCase() !== f.fullPath.toLowerCase()) return true;
      if (!idx.vehicleNumber || idx.filenameOnly) return true;
      if (idx.mtimeMs !== undefined && f.mtimeMs && idx.mtimeMs !== f.mtimeMs) return true;
      return false;
    });

    // If unmatched records still exist after skipping complete cache entries, parse remaining unmatched folder files too
    const seenPaths = new Set(candidateFiles.map((f) => f.fullPath.toLowerCase()));
    const fallbackFiles = files.filter(
      (f) => !matchedFilePaths.has(f.fullPath.toLowerCase()) && !seenPaths.has(f.fullPath.toLowerCase()),
    );
    const filesToParse = [...candidateFiles, ...fallbackFiles];

    const remainingMap = new Map<string, ClientRecord>();
    const recordByVeh = new Map<string, ClientRecord>();
    const recordByPolicy = new Map<string, ClientRecord>();

    for (const rec of unmatchedRecords) {
      remainingMap.set(rec.id, rec);
      for (const nv of getVehicleKeyVariants(rec.vehicleNumber)) {
        if (!recordByVeh.has(nv)) recordByVeh.set(nv, rec);
      }
      const np = normalizeToken(getRecordPolicyNumber(rec));
      if (np.length >= 6 && !recordByPolicy.has(np)) recordByPolicy.set(np, rec);
    }

    const removeMatchedRecord = (rec: ClientRecord) => {
      remainingMap.delete(rec.id);
      for (const nv of getVehicleKeyVariants(rec.vehicleNumber)) {
        if (recordByVeh.get(nv)?.id === rec.id) recordByVeh.delete(nv);
      }
      const np = normalizeToken(getRecordPolicyNumber(rec));
      if (np.length >= 6 && recordByPolicy.get(np)?.id === rec.id) recordByPolicy.delete(np);
    };

    const FLUSH_BATCH = 15;
    try {
      for (let i = 0; i < filesToParse.length; i++) {
        if (remainingMap.size === 0) break;

        const file = filesToParse[i];
        params.onProgress?.(i + 1, filesToParse.length, file.name);
        try {
          const data = await electronPdf.readFile(file.fullPath);
          if (data?.buffer) {
            parsedFiles += 1;
            const { record: parsed, fullText } = await parseInsurancePDFWithText(
              data.buffer,
              params.year,
              params.branchId,
              file.name,
              params.userCompanies,
            );

            let matchedRec: ClientRecord | undefined;
            if (parsed) {
              for (const pv of getVehicleKeyVariants(parsed.vehicleNumber)) {
                matchedRec = recordByVeh.get(pv);
                if (matchedRec) break;
              }
              if (!matchedRec) {
                const pPol = normalizeToken(parsed.policyNumber);
                if (pPol.length >= 6) matchedRec = recordByPolicy.get(pPol);
              }
            }

            // Full-text fallback: catches unusual insurer layouts or secondary registration numbers inside PDF body
            if (!matchedRec && fullText) {
              const normFullText = normalizeToken(fullText);
              if (normFullText.length >= 10) {
                for (const candidateRec of remainingMap.values()) {
                  const vehHits = getVehicleKeyVariants(candidateRec.vehicleNumber).some(
                    (nv) => nv.length >= 7 && normFullText.includes(nv),
                  );
                  const np = normalizeToken(getRecordPolicyNumber(candidateRec));
                  const polHit = np.length >= 6 && normFullText.includes(np);
                  if (vehHits || polHit) {
                    matchedRec = candidateRec;
                    break;
                  }
                }
              }
            }

            if (
              applyScannedPdfToIndex(scannedIndex, {
                branchId: params.branchId,
                year: params.year,
                fileName: file.name,
                fullPath: file.fullPath,
                vehicleNumber: matchedRec?.vehicleNumber || parsed?.vehicleNumber || '',
                policyNumber: parsed?.policyNumber || (matchedRec ? getRecordPolicyNumber(matchedRec) : undefined),
                mtimeMs: file.mtimeMs,
              })
            ) {
              indexDirty = true;
            }

            if (matchedRec) {
              const matchedPolicy = parsed?.policyNumber || getRecordPolicyNumber(matchedRec);
              if (
                applyRecordLinkToStore(
                  store,
                  {
                    branchId: params.branchId,
                    year: params.year,
                    recordId: matchedRec.id,
                    recordType: 'insurance',
                    vehicleNumber: matchedRec.vehicleNumber,
                    policyNumber: matchedPolicy,
                    filePath: file.fullPath,
                    fileName: file.name,
                  },
                  scannedIndex,
                )
              ) {
                linksDirty = true;
              }
              newlyMatched += 1;
              matchedFilePaths.add(file.fullPath.toLowerCase());
              removeMatchedRecord(matchedRec);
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

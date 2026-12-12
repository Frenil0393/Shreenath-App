/**
 * App Update Service â€” Automatic & Manual GitHub Release Checker
 *
 * Capabilities:
 * - Checks GitHub Releases API (Frenil0393/Shreenath-App) for new releases
 * - Compares Semver version against current __APP_VERSION__ (5.8.0)
 * - 7-day grace period logic: allows 'Later' for 7 days, then enforces 'Mandatory Update / Exit'
 * - Real-time progress download engine via ReadableStream
 * - Seamless in-place upgrade invocation for Desktop (Electron) and Mobile (Android)
 */

declare const __APP_VERSION__: string | undefined;

import { getElectronSystemInfo, type ElectronSystemInfo } from '../utils/openwaConfig';

export const CURRENT_APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '5.8.0';
export const GITHUB_REPO_OWNER = 'Frenil0393';
export const GITHUB_REPO_NAME = 'Shreenath-App';

export interface ReleaseAssetLike {
  name?: string;
  browser_download_url?: string;
}

export function selectDesktopUpdateAsset(
  assets: ReleaseAssetLike[],
  runtime: Pick<ElectronSystemInfo, 'arch' | 'isWin7'> = getElectronSystemInfo(),
): string | null {
  const exeAssets = (assets || []).filter(
    (a): a is { name: string; browser_download_url: string } =>
      typeof a?.name === 'string' &&
      typeof a?.browser_download_url === 'string' &&
      a.name.toLowerCase().endsWith('.exe'),
  );
  if (exeAssets.length === 0) return null;

  const isWin7Asset = (n: string) => /win7/i.test(n);
  const isIa32Asset = (n: string) => /(?:ia32|win32|x86|-32\b)/i.test(n);
  const isX64Asset = (n: string) => /(?:x64|amd64|win64|-64\b)/i.test(n);

  if (runtime.isWin7) {
    const win7Exact = exeAssets.find((a) => isWin7Asset(a.name) && isIa32Asset(a.name))
      || exeAssets.find((a) => isWin7Asset(a.name))
      || exeAssets.find((a) => isIa32Asset(a.name) && !isX64Asset(a.name));
    if (win7Exact) return win7Exact.browser_download_url;
  } else if (runtime.arch === 'ia32') {
    const ia32Exact = exeAssets.find((a) => isIa32Asset(a.name) && !isWin7Asset(a.name))
      || exeAssets.find((a) => isIa32Asset(a.name))
      || exeAssets.find((a) => isWin7Asset(a.name));
    if (ia32Exact) return ia32Exact.browser_download_url;
  } else {
    const x64Exact = exeAssets.find((a) => isX64Asset(a.name) && !isWin7Asset(a.name))
      || exeAssets.find((a) => !isWin7Asset(a.name) && !isIa32Asset(a.name));
    if (x64Exact) return x64Exact.browser_download_url;
  }

  return exeAssets[0].browser_download_url;
}

export interface AppUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  isMandatory: boolean;
  daysRemaining: number;
  downloadUrl: string | null;
  apkUrl: string | null;
  exeUrl: string | null;
  source: 'github' | 'cached';
  error?: string;
}

export interface DownloadProgress {
  percent: number;
  receivedMB: number;
  totalMB: number;
}

/**
 * Compare two semver strings (e.g. "5.0.0" vs "4.5.0", handles "v5.0.0")
 * Returns > 0 if v1 > v2, < 0 if v1 < v2, 0 if equal
 */
export function compareSemver(v1: string, v2: string): number {
  const clean1 = (v1 || '').replace(/^[^\d]*/, '').split('-')[0].split('+')[0];
  const clean2 = (v2 || '').replace(/^[^\d]*/, '').split('-')[0].split('+')[0];

  const parts1 = clean1.split('.').map((p) => parseInt(p, 10) || 0);
  const parts2 = clean2.split('.').map((p) => parseInt(p, 10) || 0);

  const len = Math.max(parts1.length, parts2.length, 3);
  for (let i = 0; i < len; i++) {
    const num1 = parts1[i] ?? 0;
    const num2 = parts2[i] ?? 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}

/** In-memory cache for recent checks to prevent GitHub API rate limiting */
let cachedUpdateInfo: { data: AppUpdateInfo; timestamp: number } | null = null;
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

async function fetchLatestReleaseViaBrowserFetch(force: boolean): Promise<any | null> {
  const fetchOptions: RequestInit = {
    headers: {
      Accept: 'application/vnd.github.v3+json',
    },
    cache: force ? 'no-store' : 'default',
  };

  const latestEndpoint = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
  const latestRes = await fetch(latestEndpoint, fetchOptions);

  if (latestRes.ok) {
    const parsed = await latestRes.json();
    if (parsed && (parsed.tag_name || parsed.name)) {
      return parsed;
    }
  } else if (latestRes.status !== 404) {
    throw new Error(`GitHub API error: ${latestRes.status} ${latestRes.statusText}`);
  }

  // Fallback to /releases list when /releases/latest returns 404 or lacks a tag
  const listEndpoint = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases?per_page=10`;
  const listRes = await fetch(listEndpoint, fetchOptions);
  if (listRes.status === 404) {
    return null;
  }
  if (!listRes.ok) {
    throw new Error(`GitHub API error: ${listRes.status} ${listRes.statusText}`);
  }

  const listJson = await listRes.json();
  if (!Array.isArray(listJson)) return null;
  const published = listJson.filter((r: any) => r && !r.draft && (r.tag_name || r.name));
  const stable = published.filter((r: any) => !r.prerelease);
  const candidates = stable.length ? stable : published;
  candidates.sort((a: any, b: any) =>
    compareSemver(b.tag_name || b.name, a.tag_name || a.name),
  );
  return candidates[0] ?? null;
}

/**
 * Check GitHub repository for the latest release
 */
export async function checkForAppUpdate(options?: { force?: boolean }): Promise<AppUpdateInfo> {
  const now = Date.now();
  const force = Boolean(options?.force);
  if (force) {
    cachedUpdateInfo = null;
  } else if (cachedUpdateInfo && now - cachedUpdateInfo.timestamp < CACHE_TTL_MS) {
    return cachedUpdateInfo.data;
  }

  try {
    let release: any = null;
    const electron = getElectronBridge();

    // Desktop Electron (Windows 7 & 10/11): query via main-process Node/Electron net first
    // so stale OS root CAs or Chromium cache never silently break GitHub API checks.
    if (electron?.checkGithubRelease) {
      const ipcRes: {
        success: boolean;
        status?: number;
        release?: any;
        error?: string;
      } = await electron
        .checkGithubRelease({ owner: GITHUB_REPO_OWNER, repo: GITHUB_REPO_NAME })
        .catch((err: unknown) => ({
          success: false,
          error: err instanceof Error ? err.message : String(err),
        }));
      if (ipcRes?.success && ipcRes.release) {
        release = ipcRes.release;
      } else {
        try {
          release = await fetchLatestReleaseViaBrowserFetch(true);
        } catch (browserErr) {
          throw new Error(ipcRes?.error || (browserErr instanceof Error ? browserErr.message : String(browserErr)));
        }
      }
    } else {
      release = await fetchLatestReleaseViaBrowserFetch(force);
    }

    if (!release) {
      return {
        hasUpdate: false,
        currentVersion: CURRENT_APP_VERSION,
        latestVersion: CURRENT_APP_VERSION,
        releaseName: '',
        releaseNotes: '',
        publishedAt: '',
        isMandatory: false,
        daysRemaining: 7,
        downloadUrl: null,
        apkUrl: null,
        exeUrl: null,
        source: 'github',
      };
    }

    const tagName: string = release.tag_name || release.name || '';
    const cleanTag = tagName.replace(/^[^\d]*/, '');

    const hasUpdate = compareSemver(cleanTag, CURRENT_APP_VERSION) > 0;

    let apkUrl: string | null = null;

    if (Array.isArray(release.assets)) {
      for (const asset of release.assets) {
        const name = (asset.name || '').toLowerCase();
        if (name.endsWith('.apk')) {
          apkUrl = asset.browser_download_url;
        }
      }
    }

    const exeUrl = Array.isArray(release.assets) ? selectDesktopUpdateAsset(release.assets) : null;

    // Determine platform-specific download target.
    // Electron desktop is authoritative: if electronAPI exists, always pick EXE.
    // Capacitor native is authoritative for Android: always pick APK.
    // Web browser fallback: use user-agent + viewport.
    const isElectronDesktop =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { electronAPI?: unknown }).electronAPI);
    const isCapacitorNative =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    const isMobileWeb =
      !isElectronDesktop &&
      !isCapacitorNative &&
      typeof window !== 'undefined' &&
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const isMobile = isCapacitorNative || isMobileWeb;

    const downloadUrl = isElectronDesktop
      ? exeUrl || release.html_url   // Desktop: always EXE (never APK)
      : isMobile
        ? apkUrl || release.html_url // Mobile: always APK
        : exeUrl || apkUrl || release.html_url; // Web browser: prefer EXE, fallback APK

    // Grace period calculations (7 days)
    const firstSeenKey = `shreenath_update_seen_${cleanTag}`;
    let firstSeenTime = now;
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(firstSeenKey);
      if (stored) {
        firstSeenTime = Number(stored) || now;
      } else if (hasUpdate) {
        localStorage.setItem(firstSeenKey, now.toString());
      }
    }

    // Days elapsed since first notification
    const elapsedDays = (now - firstSeenTime) / (1000 * 60 * 60 * 24);
    const releaseNotes = release.body || 'Performance enhancements, security updates, and bug fixes.';
    const isForcedTag = /\[(MANDATORY|FORCE|BREAKING)\]/i.test(releaseNotes);

    // After 7 days, mandatory update triggers automatically
    const isMandatory = elapsedDays >= 7 || isForcedTag;
    const daysRemaining = Math.max(0, Math.ceil(7 - elapsedDays));

    const result: AppUpdateInfo = {
      hasUpdate,
      currentVersion: CURRENT_APP_VERSION,
      latestVersion: cleanTag || CURRENT_APP_VERSION,
      releaseName: release.name || `Version ${cleanTag}`,
      releaseNotes,
      publishedAt: release.published_at || new Date().toISOString(),
      isMandatory,
      daysRemaining,
      downloadUrl,
      apkUrl,
      exeUrl,
      source: 'github',
    };

    cachedUpdateInfo = { data: result, timestamp: now };
    return result;
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      hasUpdate: false,
      currentVersion: CURRENT_APP_VERSION,
      latestVersion: CURRENT_APP_VERSION,
      releaseName: '',
      releaseNotes: '',
      publishedAt: '',
      isMandatory: false,
      daysRemaining: 7,
      downloadUrl: null,
      apkUrl: null,
      exeUrl: null,
      source: 'github',
      error: errorMsg,
    };
  }
}

/**
 * Downloads the update asset while tracking real-time byte progress
 */
export async function downloadUpdateWithProgress(
  url: string,
  onProgress: (progress: DownloadProgress) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Failed to download update: ${response.status} ${response.statusText}`);
  }

  const contentLength = response.headers.get('content-length');
  const totalBytes = contentLength ? parseInt(contentLength, 10) : 0;
  const totalMB = totalBytes ? parseFloat((totalBytes / (1024 * 1024)).toFixed(1)) : 0;

  if (!response.body) {
    const blob = await response.blob();
    onProgress({ percent: 100, receivedMB: totalMB || 12, totalMB: totalMB || 12 });
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let receivedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      receivedBytes += value.length;
      const receivedMB = parseFloat((receivedBytes / (1024 * 1024)).toFixed(1));
      const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 50;
      onProgress({ percent, receivedMB, totalMB });
    }
  }

  return new Blob(chunks as BlobPart[]);
}

interface ElectronUpdateBridge {
  checkGithubRelease?: (payload: { owner: string; repo: string }) => Promise<{
    success: boolean;
    status?: number;
    release?: any;
    error?: string;
  }>;
  saveAndLaunchInstaller?: (payload: { fileName: string; buffer: ArrayBuffer }) => Promise<{ success: boolean; error?: string }>;
  downloadAndInstallUpdate?: (payload: { url: string; fileName: string }) => Promise<{ success: boolean; aborted?: boolean; error?: string }>;
  cancelUpdateDownload?: () => Promise<{ success: boolean }>;
  onUpdateProgress?: (callback: (progress: DownloadProgress) => void) => () => void;
  openExternal?: (url: string) => Promise<{ success: boolean; error?: string }>;
  quitApp?: () => Promise<void>;
}

interface AndroidNativeUpdateBridge {
  downloadAndInstallApk?: (url: string, fileName: string) => void;
  installDownloadedApk?: (fileName: string) => boolean;
  canInstallPackages?: () => boolean;
  openInstallPermissionSettings?: () => void;
  cancelUpdateDownload?: () => void;
  openExternalUrl?: (url: string) => void;
  installApk: (pathOrUrl: string) => void;
}

export interface NativeUpdateResult {
  success: boolean;
  aborted?: boolean;
  needsAndroidPermission?: boolean;
  pendingFileName?: string;
  message?: string;
}

function getElectronBridge(): ElectronUpdateBridge | undefined {
  return (window as unknown as { electronAPI?: ElectronUpdateBridge }).electronAPI;
}

function getAndroidBridge(): AndroidNativeUpdateBridge | undefined {
  return (window as unknown as { AndroidUpdateBridge?: AndroidNativeUpdateBridge }).AndroidUpdateBridge;
}

/**
 * Opens an update URL in the system browser as an explicit fallback when direct install cannot run.
 */
export async function openExternalUpdateUrl(url: string): Promise<boolean> {
  if (!url) return false;
  const electron = getElectronBridge();
  if (electron?.openExternal) {
    const res = await electron.openExternal(url).catch(() => ({ success: false }));
    return Boolean(res?.success);
  }
  const android = getAndroidBridge();
  if (android?.openExternalUrl) {
    android.openExternalUrl(url);
    return true;
  }
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }
  return true;
}

export function canAndroidInstallPackages(): boolean {
  const android = getAndroidBridge();
  if (!android?.canInstallPackages) return true;
  try {
    return Boolean(android.canInstallPackages());
  } catch {
    return true;
  }
}

export function openAndroidInstallPermissionSettings(): void {
  getAndroidBridge()?.openInstallPermissionSettings?.();
}

export function installDownloadedAndroidApk(fileName: string): boolean {
  const android = getAndroidBridge();
  if (!android?.installDownloadedApk) return false;
  return Boolean(android.installDownloadedApk(fileName));
}

/**
 * Downloads and launches the native installer directly on Desktop (Electron main process)
 * and Android (MainActivity HttpURLConnection + FileProvider), bypassing WebView/CORS blocks.
 */
export async function downloadAndInstallAppUpdate({
  url,
  fileName,
  onProgress,
  signal,
}: {
  url: string;
  fileName: string;
  onProgress: (progress: DownloadProgress) => void;
  signal?: AbortSignal;
}): Promise<NativeUpdateResult> {
  const electron = getElectronBridge();
  if (electron?.downloadAndInstallUpdate) {
    const unsubscribe = electron.onUpdateProgress?.((prog) => onProgress(prog));
    const onAbort = () => {
      void electron.cancelUpdateDownload?.();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const res = await electron.downloadAndInstallUpdate({ url, fileName });
      if (res?.aborted || signal?.aborted) {
        return { success: false, aborted: true, message: 'Download cancelled.' };
      }
      if (!res?.success) {
        return { success: false, message: res?.error || 'Could not download and launch installer.' };
      }
      return { success: true };
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Failed to start desktop installer.',
      };
    } finally {
      signal?.removeEventListener('abort', onAbort);
      unsubscribe?.();
    }
  }

  const android = getAndroidBridge();
  if (android?.downloadAndInstallApk) {
    return await new Promise<NativeUpdateResult>((resolve) => {
      let settled = false;
      const cleanup = () => {
        window.removeEventListener('android-update-progress', handleProgress as EventListener);
        window.removeEventListener('android-update-complete', handleComplete as EventListener);
        window.removeEventListener('android-update-needs-permission', handleNeedsPerm as EventListener);
        window.removeEventListener('android-update-error', handleError as EventListener);
        signal?.removeEventListener('abort', handleAbort);
      };
      const finish = (result: NativeUpdateResult) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };
      const handleProgress = (evt: Event) => {
        const detail = (evt as CustomEvent<DownloadProgress>).detail;
        if (detail) onProgress(detail);
      };
      const handleComplete = () => {
        finish({ success: true });
      };
      const handleNeedsPerm = (evt: Event) => {
        const detail = (evt as CustomEvent<{ fileName?: string }>).detail;
        finish({
          success: false,
          needsAndroidPermission: true,
          pendingFileName: detail?.fileName || fileName,
          message: 'Allow installing apps from Shreenath Auto in Android Settings, then tap Install Update.',
        });
      };
      const handleError = (evt: Event) => {
        const detail = (evt as CustomEvent<{ aborted?: boolean; message?: string }>).detail;
        finish({
          success: false,
          aborted: Boolean(detail?.aborted),
          message: detail?.message || 'Could not download APK update.',
        });
      };
      const handleAbort = () => {
        android.cancelUpdateDownload?.();
        finish({ success: false, aborted: true, message: 'Download cancelled.' });
      };

      window.addEventListener('android-update-progress', handleProgress as EventListener);
      window.addEventListener('android-update-complete', handleComplete as EventListener);
      window.addEventListener('android-update-needs-permission', handleNeedsPerm as EventListener);
      window.addEventListener('android-update-error', handleError as EventListener);
      signal?.addEventListener('abort', handleAbort, { once: true });

      try {
        android.downloadAndInstallApk!(url, fileName);
      } catch (err: unknown) {
        finish({
          success: false,
          message: err instanceof Error ? err.message : 'Failed to invoke Android updater.',
        });
      }
    });
  }

  // Web browser fallback (outside Electron and Android APK)
  try {
    const blob = await downloadUpdateWithProgress(url, onProgress, signal);
    return await launchAppUpdate(blob, fileName, url);
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { success: false, aborted: true, message: 'Download cancelled.' };
    }
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Browser could not stream update directly.',
    };
  }
}

/**
 * Installs downloaded update package across Desktop and Android
 */
export async function launchAppUpdate(
  blob: Blob | null,
  fileName: string,
  directUrl: string | null
): Promise<{ success: boolean; message?: string }> {
  // 1. Electron Desktop Handler (legacy blob handoff)
  const electron = getElectronBridge();
  if (electron?.saveAndLaunchInstaller && blob) {
    try {
      const buffer = await blob.arrayBuffer();
      const res = await electron.saveAndLaunchInstaller({ fileName, buffer });
      return { success: res.success, message: res.error };
    } catch (e: unknown) {
      return { success: false, message: e instanceof Error ? e.message : String(e) };
    }
  }

  // 2. Native browser / external link handler
  if (directUrl) {
    const opened = await openExternalUpdateUrl(directUrl);
    return { success: opened, message: opened ? undefined : 'Could not open download link.' };
  }

  // 3. Web Blob download fallback
  if (blob) {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      document.body.removeChild(anchor);
      URL.revokeObjectURL(objectUrl);
    }, 1500);
    return { success: true };
  }

  return { success: false, message: 'No download payload available.' };
}

/**
 * Force exit app when grace period has expired and user refuses to update
 */
export function exitApplication(): void {
  const win = window as unknown as {
    electronAPI?: { quitApp?: () => void };
    Capacitor?: { Plugins?: { App?: { exitApp: () => void } } };
  };

  // Electron
  if (win.electronAPI?.quitApp) {
    win.electronAPI.quitApp();
    return;
  }

  // Capacitor Android
  if (win.Capacitor?.Plugins?.App?.exitApp) {
    win.Capacitor.Plugins.App.exitApp();
    return;
  }

  // Browser fallback
  window.close();
}

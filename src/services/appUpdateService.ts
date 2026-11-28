/**
 * App Update Service — Automatic & Manual GitHub Release Checker
 *
 * Capabilities:
 * - Checks GitHub Releases API (Frenil0393/Shreenath-App) for new releases
 * - Compares Semver version against current __APP_VERSION__ (5.0.0)
 * - 7-day grace period logic: allows 'Later' for 7 days, then enforces 'Mandatory Update / Exit'
 * - Real-time progress download engine via ReadableStream
 * - Seamless in-place upgrade invocation for Desktop (Electron) and Mobile (Android)
 */

declare const __APP_VERSION__: string | undefined;

import { getElectronSystemInfo, type ElectronSystemInfo } from '../utils/openwaConfig';

export const CURRENT_APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '5.0.0';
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

/**
 * Check GitHub repository for the latest release
 */
export async function checkForAppUpdate(options?: { force?: boolean }): Promise<AppUpdateInfo> {
  const now = Date.now();
  if (!options?.force && cachedUpdateInfo && now - cachedUpdateInfo.timestamp < CACHE_TTL_MS) {
    return cachedUpdateInfo.data;
  }

  const endpoint = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;

  try {
    const response = await fetch(endpoint, {
      headers: {
        Accept: 'application/vnd.github.v3+json',
      },
      cache: options?.force ? 'no-cache' : 'default',
    });

    if (response.status === 404) {
      // No release published yet or repository is private without token
      const noUpdate: AppUpdateInfo = {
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
      cachedUpdateInfo = { data: noUpdate, timestamp: now };
      return noUpdate;
    }

    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.status} ${response.statusText}`);
    }

    const release = await response.json();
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

    // Determine platform-specific download target
    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth < 1024 ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        Boolean((window as unknown as { Capacitor?: unknown }).Capacitor));

    const downloadUrl = isMobile
      ? apkUrl || release.html_url
      : exeUrl || apkUrl || release.html_url;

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

/**
 * Installs downloaded update package across Desktop and Android
 */
export async function launchAppUpdate(
  blob: Blob | null,
  fileName: string,
  directUrl: string | null
): Promise<{ success: boolean; message?: string }> {
  // 1. Electron Desktop Handler
  const win = window as unknown as {
    electronAPI?: {
      saveAndLaunchInstaller?: (payload: { fileName: string; buffer: ArrayBuffer }) => Promise<{ success: boolean; error?: string }>;
      openExternal?: (url: string) => Promise<void>;
      quitApp?: () => Promise<void>;
    };
  };

  if (win.electronAPI?.saveAndLaunchInstaller && blob) {
    try {
      const buffer = await blob.arrayBuffer();
      const res = await win.electronAPI.saveAndLaunchInstaller({ fileName, buffer });
      return { success: res.success, message: res.error };
    } catch (e: unknown) {
      return { success: false, message: e instanceof Error ? e.message : String(e) };
    }
  }

  // 2. Android Bridge Handler (if present in MainActivity.java)
  const androidBridge = (window as unknown as {
    AndroidUpdateBridge?: { installApk: (pathOrUrl: string) => void };
  }).AndroidUpdateBridge;

  if (androidBridge && directUrl) {
    androidBridge.installApk(directUrl);
    return { success: true };
  }

  // 3. Fallback: Native Browser / Download Trigger
  if (directUrl) {
    window.open(directUrl, '_system');
    return { success: true };
  }

  // 4. Web Blob download fallback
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

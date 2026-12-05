import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import AppleModalSurface from './AppleModalSurface';
import {
  Download,
  Clock,
  AlertTriangle,
  X,
  Power,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import {
  AppUpdateInfo,
  DownloadProgress,
  canAndroidInstallPackages,
  downloadAndInstallAppUpdate,
  exitApplication,
  installDownloadedAndroidApk,
  openAndroidInstallPermissionSettings,
  openExternalUpdateUrl,
} from '../services/appUpdateService';
import IosSpinner from './icons/IosSpinner';
import { CheckmarkCircle } from './icons/Checkmark';
import ReleaseNotesMarkdown from './ReleaseNotesMarkdown';

interface UpdateModalProps {
  isOpen: boolean;
  updateInfo: AppUpdateInfo | null;
  onClose: () => void;
}

/** Software Update Circular Badge Icon */
function SoftwareUpdateIcon() {
  return (
    <div className="shrink-0 flex items-center justify-center">
      <svg
        className="w-10 h-10 text-[#007aff] dark:text-[#0a84ff]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
        <path d="M21 3v5h-5" />
        <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
        <path d="M3 21v-5h5" />
      </svg>
    </div>
  );
}

export default function UpdateModal({ isOpen, updateInfo, onClose }: UpdateModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress>({ percent: 0, receivedMB: 0, totalMB: 0 });
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [pendingAndroidApk, setPendingAndroidApk] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const isMandatory = Boolean(updateInfo?.isMandatory);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setDownloading(false);
      setProgress({ percent: 0, receivedMB: 0, totalMB: 0 });
      setDownloadError(null);
      setDownloadSuccess(false);
      setPendingAndroidApk(null);
    }
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [isOpen]);

  // Auto-launch the downloaded APK when user returns from Android "Install unknown apps" settings
  useEffect(() => {
    if (!isOpen || !pendingAndroidApk) return;
    const tryInstallOnResume = () => {
      if (document.visibilityState === 'hidden') return;
      if (canAndroidInstallPackages() && installDownloadedAndroidApk(pendingAndroidApk)) {
        setPendingAndroidApk(null);
        setDownloadError(null);
        setDownloadSuccess(true);
      }
    };
    window.addEventListener('focus', tryInstallOnResume);
    document.addEventListener('visibilitychange', tryInstallOnResume);
    return () => {
      window.removeEventListener('focus', tryInstallOnResume);
      document.removeEventListener('visibilitychange', tryInstallOnResume);
    };
  }, [isOpen, pendingAndroidApk]);

  const handleStartUpdate = async () => {
    if (!updateInfo?.downloadUrl) {
      setDownloadError('No download link available for this release.');
      return;
    }

    if (pendingAndroidApk && canAndroidInstallPackages()) {
      const launched = installDownloadedAndroidApk(pendingAndroidApk);
      if (launched) {
        setPendingAndroidApk(null);
        setDownloadError(null);
        setDownloadSuccess(true);
        return;
      }
    }

    setDownloading(true);
    setDownloadError(null);
    setDownloadSuccess(false);
    setPendingAndroidApk(null);

    // Simulated download mode for development testing
    if (updateInfo.downloadUrl === 'simulated') {
      abortControllerRef.current = new AbortController();
      const totalMB = 28.4;
      for (let p = 10; p <= 100; p += 15) {
        if (abortControllerRef.current.signal.aborted) return;
        await new Promise((r) => setTimeout(r, 260));
        setProgress({
          percent: Math.min(p, 100),
          receivedMB: parseFloat(((p / 100) * totalMB).toFixed(1)),
          totalMB,
        });
      }
      setDownloadSuccess(true);
      setDownloading(false);
      return;
    }

    // Use electronAPI as authoritative desktop flag; Capacitor as authoritative mobile flag.
    const isElectronDesktop =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { electronAPI?: unknown }).electronAPI);
    const isCapacitorNative =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    const isMobile =
      isCapacitorNative ||
      (!isElectronDesktop && /Android|iPhone|iPad/i.test(navigator.userAgent));

    let resolvedAssetName = isMobile
      ? `Shreenath-Auto-v${updateInfo.latestVersion}.apk`
      : `Shreenath-Auto-Setup-v${updateInfo.latestVersion}.exe`;
    try {
      const urlPath = new URL(updateInfo.downloadUrl).pathname;
      const base = urlPath.split('/').pop();
      if (base && (base.toLowerCase().endsWith('.exe') || base.toLowerCase().endsWith('.apk'))) {
        resolvedAssetName = decodeURIComponent(base);
      }
    } catch {
      /* fallback to generated filename */
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const result = await downloadAndInstallAppUpdate({
      url: updateInfo.downloadUrl,
      fileName: resolvedAssetName,
      onProgress: (p) => setProgress(p),
      signal: controller.signal,
    });

    setDownloading(false);
    if (result.aborted) return;

    if (result.success) {
      setDownloadSuccess(true);
      return;
    }

    if (result.needsAndroidPermission && result.pendingFileName) {
      setPendingAndroidApk(result.pendingFileName);
      setDownloadError(result.message || 'Allow app installation in Android Settings to install the update.');
      return;
    }

    setDownloadError(result.message || 'Download failed. Please check your internet connection.');
  };

  const handleDismiss = () => {
    if (isMandatory) return; // Cannot dismiss mandatory update
    if (downloading && abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    if (typeof window !== 'undefined' && updateInfo?.latestVersion) {
      try {
        sessionStorage.setItem(`shreenath_dismissed_${updateInfo.latestVersion}`, 'true');
      } catch {
        // ignore
      }
    }
    onClose();
  };

  const formattedNotes = updateInfo?.releaseNotes
    ? updateInfo.releaseNotes
        .replace(/\[(MANDATORY|FORCE|BREAKING)\]/gi, '')
        .trim()
    : 'New features, performance enhancements, and bug fixes.';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && updateInfo && (
        <AppleModalSurface
          onClose={handleDismiss}
          dismissible={!isMandatory}
          zIndexClass="z-[120]"
          containerClassName="p-4"
          panelClassName="w-full max-w-[360px] sm:max-w-[420px] rounded-[28px] sm:rounded-[32px] overflow-hidden border border-black/10 dark:border-white/10 bg-white dark:bg-[#1c1c1e] shadow-[0_24px_60px_rgba(0,0,0,0.2)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 sm:p-6 select-none"
          ariaLabel="Software Update"
        >
          {({ onHeaderPointerDown }) => (
            <>
              {/* Header with Update SVG Icon & Clean Title */}
              <div onPointerDown={onHeaderPointerDown} className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3.5">
                <SoftwareUpdateIcon />
                <div>
                  <h3 className="text-[18px] font-bold text-black dark:text-white leading-tight">
                    New Version Available
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[12px] font-semibold text-[#007aff] dark:text-[#0a84ff] bg-[#007aff]/10 dark:bg-[#007aff]/15 px-2.5 py-0.5 rounded-full">
                      v{updateInfo.latestVersion}
                    </span>
                    <span className="text-[12px] text-[#8e8e93]">
                      Current: v{updateInfo.currentVersion}
                    </span>
                  </div>
                </div>
              </div>

              {/* Close button (only available if NOT mandatory) */}
              {!isMandatory && !downloading && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8e8e93] hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Grace Period / Status Badge */}
            <div className="mb-3.5">
              {isMandatory ? (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#ff3b30]/10 border border-[#ff3b30]/20 text-[#ff3b30] text-[12px] font-medium leading-snug">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>
                    Mandatory Update: Grace period has expired. Please update to continue using the app.
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[12px] font-medium leading-snug">
                  <Clock size={15} className="shrink-0" />
                  <span>
                    {updateInfo.daysRemaining > 0
                      ? `Optional update: ${updateInfo.daysRemaining} days remaining in grace period.`
                      : 'Update will become mandatory soon.'}
                  </span>
                </div>
              )}
            </div>

            {/* What's New Section */}
            <div className="mb-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8e8e93] mb-1.5 px-0.5">
                What's New in v{updateInfo.latestVersion}
              </div>
              <div className="max-h-[175px] overflow-y-auto rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] p-3">
                <ReleaseNotesMarkdown
                  markdown={formattedNotes}
                  onOpenLink={(url) => void openExternalUpdateUrl(url)}
                />
              </div>
            </div>

            {/* Sleek Blue Download Progress View */}
            <AnimatePresence>
              {downloading && (
                <motion.div
                  key="download-progress"
                  initial={{ opacity: 0, height: 0, marginTop: 0 }}
                  animate={{ opacity: 1, height: 'auto', marginTop: 12 }}
                  exit={{ opacity: 0, height: 0, marginTop: 0 }}
                  transition={{ type: 'spring', stiffness: 350, damping: 28 }}
                  className="overflow-hidden mb-3"
                >
                  <div className="pt-1 pb-1">
                    <div className="flex items-center justify-between text-[12.5px] font-medium text-gray-700 dark:text-gray-200 mb-1.5">
                      <span className="flex items-center gap-2">
                        <IosSpinner size={14} />
                        <span>Downloading update...</span>
                      </span>
                      <span className="font-semibold text-[#007aff] tabular-nums">{progress.percent}%</span>
                    </div>

                    {/* Sleek Blue Progress Bar (4px height) */}
                    <div className="w-full h-1.5 rounded-full bg-black/[0.08] dark:bg-white/[0.12] overflow-hidden">
                      <motion.div
                        className="h-full bg-[#007aff] rounded-full"
                        initial={{ width: 0 }}
                        animate={{ width: `${progress.percent}%` }}
                        transition={{ ease: 'easeOut', duration: 0.2 }}
                      />
                    </div>

                    <div className="mt-1 text-[11px] text-[#8e8e93] text-right font-medium tabular-nums">
                      {progress.totalMB > 0
                        ? `${progress.receivedMB} MB of ${progress.totalMB} MB`
                        : `${progress.receivedMB} MB downloaded`}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Error / Permission Notice */}
            {downloadError && (
              <div className="mb-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-[#ff3b30] text-[12.5px] font-medium p-3 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <span>{downloadError}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {pendingAndroidApk && (
                    <button
                      type="button"
                      onClick={openAndroidInstallPermissionSettings}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#007aff] text-white text-[12px] font-semibold cursor-pointer"
                    >
                      <ShieldCheck size={14} />
                      <span>Allow App Install</span>
                    </button>
                  )}
                  {updateInfo.downloadUrl && updateInfo.downloadUrl !== 'simulated' && (
                    <button
                      type="button"
                      onClick={() => void openExternalUpdateUrl(updateInfo.downloadUrl!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/10 dark:bg-white/10 text-[#1d1d1f] dark:text-white text-[12px] font-semibold cursor-pointer"
                    >
                      <ExternalLink size={13} />
                      <span>Open in Browser</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Action Buttons: Vertically stacked ("one by one"), identical size, high-contrast buttons */}
            <div className="mt-4 flex flex-col gap-2.5">
              {/* Top Button: Update Now / Downloading / Opening Installer */}
              <button
                type="button"
                onClick={handleStartUpdate}
                disabled={downloading || downloadSuccess}
                className={`w-full h-11 sm:h-12 rounded-2xl font-semibold text-[15px] text-white transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer ${
                  downloadSuccess
                    ? 'bg-[#34c759] hover:bg-[#30b753] shadow-[0_4px_16px_rgba(52,199,89,0.38)]'
                    : 'bg-[#007aff] hover:bg-[#0071eb] active:bg-[#0062cc] active:scale-[0.985] shadow-[0_4px_14px_rgba(0,122,255,0.28)] disabled:opacity-60'
                }`}
              >
                {downloadSuccess ? (
                  <>
                    <CheckmarkCircle size={20} strokeWidth={2.4} className="text-white shrink-0" />
                    <span>Opening installer...</span>
                  </>
                ) : downloading ? (
                  <>
                    <IosSpinner size={16} color="#ffffff" />
                    <span>Downloading...</span>
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    <span>Update Now</span>
                  </>
                )}
              </button>

              {/* Bottom Button: Later (if optional) OR Exit App (if mandatory) */}
              {isMandatory ? (
                <button
                  type="button"
                  onClick={exitApplication}
                  disabled={downloading}
                  className="w-full h-11 sm:h-12 rounded-2xl font-semibold text-[15px] text-[#ff3b30] bg-[#ff3b30]/10 hover:bg-[#ff3b30]/15 active:bg-[#ff3b30]/20 active:scale-[0.985] transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer border border-[#ff3b30]/20"
                >
                  <Power size={16} />
                  <span>Exit App</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDismiss}
                  disabled={downloading}
                  className="w-full h-11 sm:h-12 rounded-2xl font-semibold text-[15px] text-[#1d1d1f] dark:text-white bg-[#e5e5ea] dark:bg-[#3a3a3c] hover:bg-[#d1d1d6] dark:hover:bg-[#48484a] active:scale-[0.985] transition-all flex items-center justify-center disabled:opacity-40 cursor-pointer border border-black/[0.05] dark:border-white/[0.08]"
                >
                  <span>Later</span>
                </button>
              )}
            </div>
            </>
          )}
        </AppleModalSurface>
      )}
    </AnimatePresence>,
    document.body,
  );
}

import { Capacitor } from "@capacitor/core";

const isNativePlatform = () => Capacitor?.isNativePlatform?.() ?? false;

const isMobileUA = () =>
  typeof navigator !== "undefined" &&
  /android|iphone|ipad|ipod/i.test(navigator.userAgent);

const buildWhatsAppUrls = (phoneWithCode: string, message: string) => {
  const encoded = encodeURIComponent(message);
  return {
    native: `whatsapp://send?phone=${phoneWithCode}&text=${encoded}`,
    web: `https://wa.me/${phoneWithCode}?text=${encoded}`,
  };
};

const openNativeWithFallback = (nativeUrl: string, webUrl: string) => {
  if (typeof window === "undefined") {
    return;
  }

  let fallbackTimer: number | null = null;

  const cleanup = () => {
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("blur", handleWindowBlur);
  };

  const openWebFallback = () => {
    cleanup();
    window.open(webUrl, "_blank", "noopener,noreferrer");
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      cleanup();
    }
  };

  const handleWindowBlur = () => {
    cleanup();
  };

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("blur", handleWindowBlur);

  try {
    window.open(nativeUrl, "_blank");
  } catch (error) {
    openWebFallback();
    return;
  }

  fallbackTimer = window.setTimeout(openWebFallback, 1800);
};

export const buildWhatsAppWebUrl = (phoneWithCode: string, message: string) =>
  `https://wa.me/${phoneWithCode}?text=${encodeURIComponent(message)}`;

export const openWhatsAppWeb = (phoneWithCode: string, message: string) => {
  if (typeof window === "undefined") {
    return;
  }
  window.open(buildWhatsAppWebUrl(phoneWithCode, message), "_blank", "noopener,noreferrer");
};

export const openWhatsAppLink = (phoneWithCode: string, message: string) => {
  const { native, web } = buildWhatsAppUrls(phoneWithCode, message);

  if (isNativePlatform() || isMobileUA()) {
    window.open(native, "_blank");
    return;
  }

  openNativeWithFallback(native, web);
};

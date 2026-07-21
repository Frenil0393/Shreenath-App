package com.shreenath.auto;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Environment;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.webkit.ValueCallback;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;


public class MainActivity extends BridgeActivity {
	private static final String THEME_BRIDGE_NAME = "AndroidThemeBridge";
	private boolean themeBridgeRegistered = false;
	private WebView registeredWebView = null;
	private final ThemeBridge themeBridge = new ThemeBridge();
	private static final String STORAGE_BRIDGE_NAME = "AndroidStorageBridge";
	private final StorageBridge storageBridge = new StorageBridge();
	private Boolean lastKnownDarkMode = null;

	@Override
	protected void onCreate(Bundle savedInstanceState) {
		super.onCreate(savedInstanceState);
		registerThemeBridge();
		applyNavigationBarStyle();
		ensureTransparentWebView();
	}

	@Override
	public void onResume() {
		super.onResume();
		registerThemeBridge();
		applyNavigationBarStyle();
		ensureTransparentWebView();
	}

	@Override
	public void onConfigurationChanged(@NonNull Configuration newConfig) {
		super.onConfigurationChanged(newConfig);
		applyNavigationBarStyle();
	}

	private void applyNavigationBarStyle() {
		if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
			return;
		}

		final Window window = getWindow();
		setupEdgeToEdge(window);
		final boolean systemNightMode =
			(getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) ==
			Configuration.UI_MODE_NIGHT_YES;

		applyNavigationBarColors(window, systemNightMode, true);
		attemptWebThemeSync(window);
		ensureTransparentWebView();
	}

	private void ensureTransparentWebView() {
		if (getBridge() == null) {
			return;
		}

		final WebView webView = getBridge().getWebView();
		if (webView == null) {
			return;
		}

		webView.setBackgroundColor(Color.TRANSPARENT);
		if (webView.getBackground() != null) {
			webView.getBackground().setAlpha(0);
		}
	}

	private void attemptWebThemeSync(final Window window) {
		if (getBridge() == null) {
			return;
		}

		final WebView webView = getBridge().getWebView();
		if (webView == null) {
			return;
		}

		webView.post(() -> webView.evaluateJavascript(
			"(function(){var root=document.documentElement;if(!root){return null;}var mode=root.dataset&&root.dataset.colorsMode?root.dataset.colorsMode:(root.classList.contains('dark')?'dark':'light');return mode;})()",
			new ValueCallback<String>() {
				@Override
				public void onReceiveValue(String value) {
					final String mode = parseJavascriptResult(value);
					if (mode == null) {
						return;
					}
					final boolean isDarkMode = isDarkModeValue(mode);
					runOnUiThread(() -> applyNavigationBarColors(window, isDarkMode, true));
				}
			}
		));
	}

	private void registerThemeBridge() {
		if (getBridge() == null) {
			return;
		}

		final WebView webView = getBridge().getWebView();
		if (webView == null) {
			return;
		}

		if (themeBridgeRegistered && webView == registeredWebView) {
			return;
		}

		webView.addJavascriptInterface(themeBridge, THEME_BRIDGE_NAME);
		// Also expose a small storage helper to open app storage/settings when needed
		try {
			webView.addJavascriptInterface(storageBridge, STORAGE_BRIDGE_NAME);
		} catch (Exception ignored) {
		}

		themeBridgeRegistered = true;
		registeredWebView = webView;
		lastKnownDarkMode = null;
	}

	private class StorageBridge {
		@JavascriptInterface
		public void openManageAllFilesAccess() {
			runOnUiThread(new Runnable() {
				@Override
				public void run() {
					try {
						Intent intent;
						if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
							intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
							intent.setData(Uri.parse("package:" + getPackageName()));
						} else {
							intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
							intent.setData(Uri.fromParts("package", getPackageName(), null));
						}
						startActivity(intent);
					} catch (Exception e) {
						try {
							Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
							intent.setData(Uri.fromParts("package", getPackageName(), null));
							startActivity(intent);
						} catch (Exception ignored) {
						}
					}
				}
			});
		}

		@JavascriptInterface
		public boolean hasAllFilesAccess() {
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
				try {
					return Environment.isExternalStorageManager();
				} catch (Throwable ignored) {
					return false;
				}
			}
			return true;
		}
	}

	private String parseJavascriptResult(String rawValue) {
		if (rawValue == null) {
			return null;
		}
		String cleaned = rawValue.trim();
		if ("null".equals(cleaned) || "undefined".equals(cleaned) || cleaned.isEmpty()) {
			return null;
		}
		if ((cleaned.startsWith("\"") && cleaned.endsWith("\"")) ||
			(cleaned.startsWith("\'") && cleaned.endsWith("\'"))) {
			cleaned = cleaned.substring(1, cleaned.length() - 1);
		}
		return cleaned;
	}

	private void applyNavigationBarColors(Window window, boolean darkMode) {
		applyNavigationBarColors(window, darkMode, false);
	}

	private void applyNavigationBarColors(Window window, boolean darkMode, boolean force) {
		if (window == null) {
			return;
		}

		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
			window.setNavigationBarContrastEnforced(false);
		}

		if (!force && lastKnownDarkMode != null && lastKnownDarkMode == darkMode) {
			return;
		}

		lastKnownDarkMode = darkMode;

		final int statusBarColor = ContextCompat.getColor(this,
			darkMode ? R.color.status_bar_color_dark : R.color.status_bar_color_light);
		window.setStatusBarColor(statusBarColor);

		window.setNavigationBarColor(Color.TRANSPARENT);

		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
			window.setNavigationBarDividerColor(Color.TRANSPARENT);
		}

		final boolean lightStatusIcons = !darkMode;
		final boolean lightNavIcons = !darkMode;

		WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(window, window.getDecorView());
		controller.setAppearanceLightStatusBars(lightStatusIcons);
		controller.setAppearanceLightNavigationBars(lightNavIcons);

		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
			WindowInsetsController platformController = window.getInsetsController();
			if (platformController != null) {
				int appearance = 0;
				if (lightStatusIcons) {
					appearance |= WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
				}
				if (lightNavIcons) {
					appearance |= WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
				}
				final int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
					WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
				platformController.setSystemBarsAppearance(appearance, mask);
			}
		} else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
			View decorView = window.getDecorView();
			int flags = decorView.getSystemUiVisibility();
			if (lightStatusIcons) {
				flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
			} else {
				flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
			}
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
				if (lightNavIcons) {
					flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
				} else {
					flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
				}
			}
			decorView.setSystemUiVisibility(flags);
		}
	}

	private void setupEdgeToEdge(Window window) {
		WindowCompat.setDecorFitsSystemWindows(window, false);
		final View decorView = window.getDecorView();
		ViewCompat.setOnApplyWindowInsetsListener(decorView, (view, insets) -> {
			view.setPadding(0, 0, 0, 0);
			return insets;
		});
		decorView.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
		ViewCompat.requestApplyInsets(decorView);
	}

	private boolean isDarkModeValue(String value) {
		if (value == null) {
			return false;
		}
		final String normalized = value.trim().toLowerCase();
		if (normalized.isEmpty()) {
			return false;
		}
		return normalized.contains("dark") || normalized.contains("night") || normalized.contains("black");
	}

	private class ThemeBridge {
		@JavascriptInterface
		public void setTheme(String mode) {
			if (mode == null) {
				return;
			}
			final String cleaned = mode.trim();
			if (cleaned.isEmpty()) {
				return;
			}
			final boolean isDarkMode = isDarkModeValue(cleaned);
			runOnUiThread(() -> applyNavigationBarColors(getWindow(), isDarkMode, true));
		}
	}
}

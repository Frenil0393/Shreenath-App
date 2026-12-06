package com.shreenath.auto;

import android.content.Context;
import android.content.pm.ActivityInfo;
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
import androidx.core.content.FileProvider;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsAnimationCompat;
import androidx.core.graphics.Insets;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import com.getcapacitor.BridgeActivity;
import com.shreenath.auto.widgets.WidgetBridgePlugin;
import com.shreenath.auto.widgets.WidgetDataStore;
import com.shreenath.auto.widgets.WidgetUpdater;


public class MainActivity extends BridgeActivity {
	private static final String THEME_BRIDGE_NAME = "AndroidThemeBridge";
	private boolean themeBridgeRegistered = false;
	private WebView registeredWebView = null;
	private final ThemeBridge themeBridge = new ThemeBridge();
	private static final String STORAGE_BRIDGE_NAME = "AndroidStorageBridge";
	private final StorageBridge storageBridge = new StorageBridge();
	private final WidgetBridge widgetBridge = new WidgetBridge();
	private boolean isInitializingBridge = false;
	private final ExecutorService updateExecutor = Executors.newSingleThreadExecutor();
	private volatile boolean updateDownloadCancelled = false;
	private Boolean lastKnownDarkMode = null;
	private Boolean lastKnownWidgetNightMode = null;

	@Override
	protected void onCreate(Bundle savedInstanceState) {
		setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
		registerPlugin(WidgetBridgePlugin.class);
		captureWidgetRoute(getIntent(), false);
		isInitializingBridge = true;
		super.onCreate(savedInstanceState);
		isInitializingBridge = false;
		registerThemeBridge();
		applyNavigationBarStyle();
		ensureTransparentWebView();
	}

	@Override
	protected void onNewIntent(Intent intent) {
		super.onNewIntent(intent);
		setIntent(intent);
		if (!isInitializingBridge) {
			captureWidgetRoute(intent, true);
		}
	}

	@Override
	public void onResume() {
		super.onResume();
		registerThemeBridge();
		applyNavigationBarStyle();
		ensureTransparentWebView();
		syncWidgetsIfSystemNightChanged();
	}

	@Override
	public void onConfigurationChanged(@NonNull Configuration newConfig) {
		super.onConfigurationChanged(newConfig);
		applyNavigationBarStyle();
		syncWidgetsIfSystemNightChanged();
	}

	private void syncWidgetsIfSystemNightChanged() {
		boolean currentNight =
			(getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) ==
			Configuration.UI_MODE_NIGHT_YES;
		if (lastKnownWidgetNightMode == null || lastKnownWidgetNightMode != currentNight) {
			lastKnownWidgetNightMode = currentNight;
			WidgetUpdater.updateAllWidgets(getApplicationContext());
		}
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
			webView.addJavascriptInterface(new UpdateBridge(), "AndroidUpdateBridge");
			webView.addJavascriptInterface(widgetBridge, "AndroidWidgetBridge");
		} catch (Exception ignored) {
		}

		themeBridgeRegistered = true;
		registeredWebView = webView;
		lastKnownDarkMode = null;
	}

	private void captureWidgetRoute(Intent intent, boolean dispatchEvent) {
		String route = extractWidgetRoute(intent);
		if (route == null || route.isEmpty()) {
			return;
		}
		WidgetBridgePlugin.captureRoute(route, dispatchEvent);
		if (dispatchEvent) {
			try {
				JSONObject detail = new JSONObject();
				detail.put("route", route);
				emitJsUpdateEvent("shreenath-widget-route", detail);
			} catch (Exception ignored) {
			}
		}
	}

	private String extractWidgetRoute(Intent intent) {
		if (intent == null) {
			return null;
		}
		String extraRoute = intent.getStringExtra("widget_route");
		if (extraRoute != null && !extraRoute.trim().isEmpty()) {
			return extraRoute.trim();
		}
		Uri data = intent.getData();
		if (data != null && "shreenathauto".equalsIgnoreCase(data.getScheme())) {
			String target = data.getQueryParameter("target");
			if (target != null && !target.trim().isEmpty()) {
				return target.trim();
			}
		}
		return null;
	}

	private class WidgetBridge {
		@JavascriptInterface
		public void syncWidgetState(String json) {
			if (json == null || json.trim().isEmpty()) {
				return;
			}
			final Context appContext = getApplicationContext();
			WidgetDataStore.saveSnapshot(appContext, json);
			runOnUiThread(() -> WidgetUpdater.updateAllWidgets(appContext));
		}

		@JavascriptInterface
		public String consumePendingRoute() {
			return WidgetBridgePlugin.consumePendingRouteValue();
		}

		@JavascriptInterface
		public String consumePendingWidgetActions() {
			return WidgetDataStore.consumePendingActionsJson(getApplicationContext());
		}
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

		window.setStatusBarColor(Color.TRANSPARENT);

		window.setNavigationBarColor(Color.TRANSPARENT);

		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
			window.setNavigationBarDividerColor(Color.TRANSPARENT);
		}

		final View decorView = window.getDecorView();
		final boolean lightStatusIcons = !darkMode;
		final boolean lightNavIcons = !darkMode;

		WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
		if (controller != null) {
			controller.setAppearanceLightStatusBars(lightStatusIcons);
			controller.setAppearanceLightNavigationBars(lightNavIcons);
		}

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
		}

		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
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
			applyMobileInsets(view, insets);
			return insets;
		});
		decorView.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
		ViewCompat.requestApplyInsets(decorView);
	}

	private void applyMobileInsets(View view, WindowInsetsCompat insets) {
		final Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
		final int keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
		view.setPadding(0, 0, 0, 0);
		if (getBridge() == null || getBridge().getWebView() == null) return;
		final float density = getResources().getDisplayMetrics().density;
		final int top = Math.round(bars.top / density);
		final int bottom = keyboard > 0 ? 0 : Math.round(bars.bottom / density);
		final int kbHeight = Math.round(keyboard / density);
		final WebView webView = getBridge().getWebView();
		webView.post(() -> webView.evaluateJavascript(
			"(function(){var s=document.documentElement.style;s.setProperty('--native-safe-top','" + top +
			"px');s.setProperty('--native-safe-bottom','" + bottom + "px');s.setProperty('--native-keyboard-height','" + kbHeight + "px');})()", null));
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
		public void openNotificationSettings() {
			runOnUiThread(() -> {
				try {
					Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
					intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
					startActivity(intent);
				} catch (Exception ignored) { }
			});
		}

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
			runOnUiThread(() -> {
				applyNavigationBarColors(getWindow(), isDarkMode, true);
				ViewCompat.requestApplyInsets(getWindow().getDecorView());
			});
		}
	}

	private void emitJsUpdateEvent(String eventName, JSONObject detail) {
		if (getBridge() == null || getBridge().getWebView() == null) {
			return;
		}
		final WebView webView = getBridge().getWebView();
		final String script = "window.dispatchEvent(new CustomEvent(" +
			JSONObject.quote(eventName) +
			", { detail: " + detail.toString() + " }));";
		webView.post(() -> webView.evaluateJavascript(script, null));
	}

	private boolean launchApkInstaller(File apkFile) {
		if (apkFile == null || !apkFile.exists()) {
			return false;
		}
		Uri apkUri = FileProvider.getUriForFile(
			MainActivity.this,
			getPackageName() + ".fileprovider",
			apkFile
		);
		Intent installIntent = new Intent(Intent.ACTION_VIEW);
		installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
		installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
		startActivity(installIntent);
		return true;
	}

	private String sanitizeApkName(String fileName) {
		String clean = (fileName == null || fileName.trim().isEmpty())
			? "Shreenath-Auto-update.apk"
			: fileName.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
		if (!clean.toLowerCase(Locale.US).endsWith(".apk")) {
			clean = clean + ".apk";
		}
		return clean;
	}

	@Override
	public void onDestroy() {
		super.onDestroy();
		updateExecutor.shutdownNow();
	}

	private class UpdateBridge {
		@JavascriptInterface
		public boolean canInstallPackages() {
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
				try {
					return getPackageManager().canRequestPackageInstalls();
				} catch (Exception ignored) {
					return false;
				}
			}
			return true;
		}

		@JavascriptInterface
		public void openInstallPermissionSettings() {
			runOnUiThread(() -> {
				try {
					if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
						Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
						intent.setData(Uri.parse("package:" + getPackageName()));
						intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
						startActivity(intent);
						return;
					}
					Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
					fallback.setData(Uri.fromParts("package", getPackageName(), null));
					fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
					startActivity(fallback);
				} catch (Exception ignored) { }
			});
		}

		@JavascriptInterface
		public void cancelUpdateDownload() {
			updateDownloadCancelled = true;
		}

		@JavascriptInterface
		public void openExternalUrl(String url) {
			if (url == null || (!url.startsWith("https://") && !url.startsWith("http://"))) {
				return;
			}
			runOnUiThread(() -> {
				try {
					Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
					browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
					startActivity(browserIntent);
				} catch (Exception ignored) { }
			});
		}

		@JavascriptInterface
		public boolean installDownloadedApk(String fileName) {
			try {
				File updatesDir = new File(getCacheDir(), "updates");
				File apkFile = new File(updatesDir, sanitizeApkName(fileName));
				if (!apkFile.exists() || apkFile.length() < 100 * 1024) {
					return false;
				}
				if (!canInstallPackages()) {
					JSONObject detail = new JSONObject();
					detail.put("fileName", apkFile.getName());
					emitJsUpdateEvent("android-update-needs-permission", detail);
					return false;
				}
				runOnUiThread(() -> {
					try {
						launchApkInstaller(apkFile);
					} catch (Exception e) {
						try {
							JSONObject err = new JSONObject();
							err.put("aborted", false);
							err.put("message", e.getMessage() != null ? e.getMessage() : "Could not launch APK installer.");
							emitJsUpdateEvent("android-update-error", err);
						} catch (Exception ignored) { }
					}
				});
				return true;
			} catch (Exception ignored) {
				return false;
			}
		}

		@JavascriptInterface
		public void downloadAndInstallApk(final String url, final String fileName) {
			if (url == null || (!url.startsWith("https://") && !url.startsWith("http://"))) {
				try {
					JSONObject err = new JSONObject();
					err.put("aborted", false);
					err.put("message", "Invalid APK download URL.");
					emitJsUpdateEvent("android-update-error", err);
				} catch (Exception ignored) { }
				return;
			}

			updateDownloadCancelled = false;
			final String safeName = sanitizeApkName(fileName);

			updateExecutor.execute(() -> {
				HttpURLConnection conn = null;
				File partFile = null;
				try {
					String currentUrl = url;
					for (int hop = 0; hop < 10; hop++) {
						URL parsed = new URL(currentUrl);
						String protocol = parsed.getProtocol();
						if (!"https".equalsIgnoreCase(protocol) && !"http".equalsIgnoreCase(protocol)) {
							throw new IllegalStateException("Unsupported redirect protocol: " + protocol);
						}
						conn = (HttpURLConnection) parsed.openConnection();
						conn.setInstanceFollowRedirects(false);
						conn.setConnectTimeout(20000);
						conn.setReadTimeout(30000);
						conn.setRequestProperty("User-Agent", "Shreenath-Auto-Updater/5.0");
						conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*");

						int status = conn.getResponseCode();
						if (status == HttpURLConnection.HTTP_MOVED_TEMP
							|| status == HttpURLConnection.HTTP_MOVED_PERM
							|| status == HttpURLConnection.HTTP_SEE_OTHER
							|| status == 307
							|| status == 308) {
							String next = conn.getHeaderField("Location");
							conn.disconnect();
							conn = null;
							if (next == null || next.isEmpty()) {
								throw new IllegalStateException("Redirect missing Location header.");
							}
							currentUrl = new URL(parsed, next).toString();
							continue;
						}
						break;
					}

					if (conn == null) {
						throw new IllegalStateException("Too many redirects while downloading APK.");
					}
					int status = conn.getResponseCode();
					if (status < 200 || status >= 300) {
						throw new IllegalStateException("HTTP " + status + " while downloading update.");
					}

					long totalBytes = conn.getContentLengthLong();
					File updatesDir = new File(getCacheDir(), "updates");
					if (!updatesDir.exists() && !updatesDir.mkdirs()) {
						throw new IllegalStateException("Unable to create update cache directory.");
					}
					partFile = new File(updatesDir, safeName + ".part");
					File finalFile = new File(updatesDir, safeName);
					if (partFile.exists()) partFile.delete();
					if (finalFile.exists()) finalFile.delete();

					long receivedBytes = 0;
					long lastEmitMs = 0;
					byte[] buffer = new byte[16384];

					try (InputStream in = new BufferedInputStream(conn.getInputStream());
						 FileOutputStream out = new FileOutputStream(partFile)) {
						int read;
						while ((read = in.read(buffer)) != -1) {
							if (updateDownloadCancelled || Thread.currentThread().isInterrupted()) {
								throw new InterruptedException("Update download cancelled.");
							}
							out.write(buffer, 0, read);
							receivedBytes += read;

							long now = System.currentTimeMillis();
							if (now - lastEmitMs >= 120 || (totalBytes > 0 && receivedBytes >= totalBytes)) {
								lastEmitMs = now;
								double receivedMB = Math.round((receivedBytes / (1024.0 * 1024.0)) * 10.0) / 10.0;
								double totalMB = totalBytes > 0
									? Math.round((totalBytes / (1024.0 * 1024.0)) * 10.0) / 10.0
									: 0.0;
								int percent = totalBytes > 0
									? (int) Math.min(100, Math.round((receivedBytes * 100.0) / totalBytes))
									: 0;

								JSONObject prog = new JSONObject();
								prog.put("percent", percent);
								prog.put("receivedMB", receivedMB);
								prog.put("totalMB", totalMB);
								emitJsUpdateEvent("android-update-progress", prog);
							}
						}
						out.getFD().sync();
					}

					if (receivedBytes < 100 * 1024) {
						throw new IllegalStateException("Downloaded APK file is incomplete or invalid.");
					}
					if (!partFile.renameTo(finalFile)) {
						throw new IllegalStateException("Could not finalize downloaded APK file.");
					}

					double finalMB = Math.round((receivedBytes / (1024.0 * 1024.0)) * 10.0) / 10.0;
					JSONObject doneProg = new JSONObject();
					doneProg.put("percent", 100);
					doneProg.put("receivedMB", finalMB);
					doneProg.put("totalMB", finalMB);
					emitJsUpdateEvent("android-update-progress", doneProg);

					if (!canInstallPackages()) {
						JSONObject needPerm = new JSONObject();
						needPerm.put("fileName", safeName);
						emitJsUpdateEvent("android-update-needs-permission", needPerm);
						return;
					}

					runOnUiThread(() -> {
						try {
							launchApkInstaller(finalFile);
							JSONObject ok = new JSONObject();
							ok.put("fileName", safeName);
							emitJsUpdateEvent("android-update-complete", ok);
						} catch (Exception launchErr) {
							try {
								JSONObject err = new JSONObject();
								err.put("aborted", false);
								err.put("message", launchErr.getMessage() != null ? launchErr.getMessage() : "Could not open Android APK installer.");
								emitJsUpdateEvent("android-update-error", err);
							} catch (Exception ignored) { }
						}
					});
				} catch (InterruptedException cancelErr) {
					if (partFile != null && partFile.exists()) partFile.delete();
					try {
						JSONObject err = new JSONObject();
						err.put("aborted", true);
						err.put("message", "Download cancelled.");
						emitJsUpdateEvent("android-update-error", err);
					} catch (Exception ignored) { }
				} catch (Exception e) {
					if (partFile != null && partFile.exists()) partFile.delete();
					try {
						JSONObject err = new JSONObject();
						err.put("aborted", false);
						err.put("message", e.getMessage() != null ? e.getMessage() : "APK download failed.");
						emitJsUpdateEvent("android-update-error", err);
					} catch (Exception ignored) { }
				} finally {
					if (conn != null) conn.disconnect();
				}
			});
		}

		@JavascriptInterface
		public void installApk(String url) {
			downloadAndInstallApk(url, "Shreenath-Auto-update.apk");
		}
	}
}

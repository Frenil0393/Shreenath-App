!macro customHeader
  !define MUI_ABORTWARNING
!macroend

!macro customCheckAppRunning
  ${If} ${isUpdated}
    # Allow the in-app updater process a brief moment to exit cleanly on its own.
    Sleep 900
  ${EndIf}

  nsExec::Exec `"$SYSDIR\cmd.exe" /c tasklist /NH /FO CSV /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" 2>nul | "$SYSDIR\find.exe" /I "${APP_EXECUTABLE_FILENAME}" >nul`
  Pop $R0
  ${If} $R0 == 0
    DetailPrint `Asking OpenWA to flush WhatsApp session cleanly...`
    nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -WindowStyle Hidden -Command "try { $$keyFile = Join-Path $$env:APPDATA 'Shreenath Auto\OpenWA_Data\data\.api-key'; $$key = if (Test-Path $$keyFile) { (Get-Content -Raw $$keyFile).Trim() } else { '' }; $$wc = New-Object System.Net.WebClient; $$wc.Headers.Add('Content-Type', 'application/json'); if ($$key) { $$wc.Headers.Add('x-api-key', $$key) }; $$null = $$wc.UploadString('http://127.0.0.1:2785/api/infra/restart', 'POST', '{}'); for ($$i = 0; $$i -lt 16; $$i++) { Start-Sleep -Milliseconds 300; try { $$c = New-Object System.Net.Sockets.TcpClient; $$iar = $$c.BeginConnect('127.0.0.1', 2785, $$null, $$null); if (-not $$iar.AsyncWaitHandle.WaitOne(150, $$false)) { $$c.Close(); break }; $$c.EndConnect($$iar); $$c.Close() } catch { break } } } catch {}"`
    Pop $0
    DetailPrint `Closing running "${PRODUCT_NAME}" processes...`
    StrCpy $R1 0

    ${Do}
      IntOp $R1 $R1 + 1
      nsExec::Exec `"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
      Pop $0
      Sleep 600

      nsExec::Exec `"$SYSDIR\cmd.exe" /c tasklist /NH /FO CSV /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" 2>nul | "$SYSDIR\find.exe" /I "${APP_EXECUTABLE_FILENAME}" >nul`
      Pop $R0
      ${If} $R0 != 0
        ${ExitDo}
      ${EndIf}

      ${If} $R1 >= 5
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY +2
        Quit
        StrCpy $R1 0
      ${EndIf}

      Sleep 800
    ${Loop}
  ${EndIf}

  !ifndef BUILD_UNINSTALLER
    # Legacy builds unpacked 9,000+ @capacitor Android Gradle files up to 260 chars inside app.asar.unpacked.
    # During upgrades (--updated), the old uninstaller's atomicRMDir renames them into $PLUGINSDIR\old-install,
    # exceeding Win32 MAX_PATH (260) and triggering a false "Shreenath Auto cannot be closed" prompt.
    # Purge any legacy unpacked node_modules via Win32 long-path prefix (\\?\) before uninstallOldVersion runs.
    DetailPrint `Checking for legacy unpacked modules before upgrade...`
    nsExec::Exec `"$SYSDIR\cmd.exe" /c rd /s /q "\\?\$INSTDIR\resources\app.asar.unpacked\node_modules" 2>nul`
    Pop $0
    nsExec::Exec `"$SYSDIR\cmd.exe" /c rd /s /q "\\?\%LOCALAPPDATA%\Programs\Shreenath Auto\resources\app.asar.unpacked\node_modules" 2>nul`
    Pop $0
    nsExec::Exec `"$SYSDIR\cmd.exe" /c rd /s /q "\\?\$INSTDIR\resources\OpenWA" 2>nul`
    Pop $0
    nsExec::Exec `"$SYSDIR\cmd.exe" /c rd /s /q "\\?\%LOCALAPPDATA%\Programs\Shreenath Auto\resources\OpenWA" 2>nul`
    Pop $0
  !endif
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Shreenath Auto Setup"
  !define MUI_WELCOMEPAGE_TEXT "This wizard will guide you through installing Shreenath Auto ${VERSION} on your computer.$\r$\n$\r$\nIncluded in this release:$\r$\n  - Windows Startup & Background Tray Automation$\r$\n  - Smart Incremental Policy PDF Folder Scanner$\r$\n  - Automated OpenWA Renewal Reminders$\r$\n  - Daily 5:00 PM Backups (7-Day Auto-Retention)$\r$\n$\r$\nClick Next to review the License Agreement and continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend

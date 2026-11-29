!macro customHeader
  !define MUI_ABORTWARNING
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Shreenath Auto Setup"
  !define MUI_WELCOMEPAGE_TEXT "This wizard will guide you through installing Shreenath Auto ${VERSION} on your computer.$\r$\n$\r$\nIncluded in this release:$\r$\n  - Windows Startup & Background Tray Automation$\r$\n  - Smart Incremental Policy PDF Folder Scanner$\r$\n  - Automated OpenWA Renewal Reminders$\r$\n  - Daily 5:00 PM Backups (7-Day Auto-Retention)$\r$\n$\r$\nClick Next to review the License Agreement and continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend

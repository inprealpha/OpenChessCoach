; OpenChessCoach-Setup.exe: the Windows line in INSTALL.md as a file to double-click. It runs its own copy of
; install.ps1, which downloads and checks the app.
; Windows trusts an unsigned program more the more people ran that same file, so it must stay the same from
; one release to the next: no version, no date and nothing of the app in here.
;   makensis -DICON=<icon.ico> -DOUT=<OpenChessCoach-Setup.exe> scripts/setup.nsi
Unicode true
SetDateSave off
Name "OpenChessCoach"
BrandingText " "
Icon "${ICON}"
OutFile "${OUT}"
RequestExecutionLevel user
ManifestDPIAware true
Caption "Installing OpenChessCoach"
SubCaption 3 " "
SubCaption 4 " "
ShowInstDetails show
XPStyle on
InstallColors /windows
AutoCloseWindow true
Page instfiles

Section
  InitPluginsDir
  File "/oname=$PLUGINSDIR\install.ps1" "install.ps1"
  DetailPrint "This takes a few minutes. The app then opens in your browser."
  SetDetailsPrint listonly
  ; Passed on by name: a user's folder can have an apostrophe in it. Only the message is shown, not where in the script.
  System::Call 'kernel32::SetEnvironmentVariable(t "OCC_SETUP", t "$PLUGINSDIR\install.ps1")'
  ; This program is a 32-bit one, and Sysnative is how those find the 64-bit PowerShell.
  nsExec::ExecToLog `"$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -Command "try { & $$env:OCC_SETUP } catch { Write-Host $$_.Exception.Message; exit 1 }"`
  Pop $0
  StrCmp $0 0 done
    SetErrorLevel 1
    Abort "OpenChessCoach was not installed. The reason is above."
  done:
SectionEnd

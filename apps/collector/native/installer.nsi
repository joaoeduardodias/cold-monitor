Unicode true
RequestExecutionLevel user
AutoCloseWindow true
Name "Cold Monitor - Coletor"
OutFile "dist/coldmonitor-collector-setup.exe"
InstallDir "$LOCALAPPDATA\Programs\ColdMonitor"
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ColdMonitorNative"
!define RUN "Software\Microsoft\Windows\CurrentVersion\Run"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

Section
  SetOutPath "$INSTDIR"
  ClearErrors
  File "obj\publish\ColdMonitor.exe"
  IfErrors 0 +2
  Abort "Não foi possível instalar o coletor. Feche o aplicativo e tente novamente."
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Cold Monitor - Coletor"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${RUN}" "ColdMonitorNative" '"$INSTDIR\ColdMonitor.exe"'
  CreateShortcut "$SMPROGRAMS\Cold Monitor - Coletor.lnk" "$INSTDIR\ColdMonitor.exe"
SectionEnd

Function .onInstSuccess
  IfSilent done
  Exec '"$INSTDIR\ColdMonitor.exe"'
  IfErrors 0 done
  MessageBox MB_ICONEXCLAMATION|MB_OK "O coletor foi instalado, mas não abriu. Use o atalho Cold Monitor - Coletor no menu Iniciar."
  done:
FunctionEnd

Section "Uninstall"
  DeleteRegValue HKCU "${RUN}" "ColdMonitorNative"
  DeleteRegKey HKCU "${KEY}"
  Delete "$SMPROGRAMS\Cold Monitor - Coletor.lnk"
  Delete "$INSTDIR\ColdMonitor.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd

; Inno Setup script for SlowBooks Pro 2026 (Windows installer).
; Built in CI: iscc /DAppVersion=<x.y.z> SlowBooksPro.iss
; Paths are relative to this .iss file (packaging/windows).
;
; All user data (.env, company databases, uploads, backups, logs) lives in
; %LOCALAPPDATA%\OpenAccountingCanada — this installer never writes there, upgrades
; replace only {app}, and the uninstaller leaves the data intact.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{a0829f2f-e4b8-4db6-b804-75526ee3a527}
AppName=Open Accounting Canada
AppVersion={#AppVersion}
AppPublisher=bsq Landscape Architects (based on SlowBooks Pro 2026 by Trent Von Holten)
SetupIconFile=slowbookspro.ico
AppPublisherURL=https://github.com/BeachedinTO/Open-Accounting-Canada
DefaultDirName={autopf}\Open Accounting Canada
DefaultGroupName=Open Accounting Canada
UninstallDisplayIcon={app}\SlowBooksPro.exe
OutputDir=.
OutputBaseFilename=OpenAccountingCanada-Setup-x64
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
WizardStyle=modern
; LICENSE section 13: the installer shows the license and requires acceptance.
LicenseFile=..\..\LICENSE
DisableProgramGroupPage=yes
; Ask running instances to close before upgrading. The uvicorn server child
; (--_serve) has no window, so [Code] below also stops it by name.
CloseApplications=yes

; An upgrade must not layer today's bundle over last month's. Inno Setup
; only overwrites files it ships; everything else under {app} survives, so
; every upgrade left the previous build's *.dist-info trees (and any module
; the new build dropped) in _internal\. importlib.metadata then reported
; whichever version it found first — cryptography 48.0.1 while the 50.0.1
; extension was the code running (2.9.0 gate, skytech). User data is never
; under {app} (see the header), so clearing it is safe.
[InstallDelete]
Type: filesandordirs; Name: "{app}\_internal"

[Files]
; bsq: every Canadian build keeps the upstream version number (2.23.5), and
; without ignoreversion Inno Setup keeps an installed SlowBooksPro.exe of the
; same version, so an update replaced the screens but not the program:
; a new screen talking to the old server ("customer_id is not a field").
; Always replace the bundle.
Source: "dist\SlowBooksPro\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
; The license the wizard showed, kept beside the program.
Source: "..\..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"
; Microsoft's Evergreen WebView2 bootstrapper (~2 MB), downloaded by CI.
; Only executed when the runtime is missing (see [Run] Check) — Windows 11
; and most Windows 10 machines already have it.
Source: "MicrosoftEdgeWebView2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Icons]
Name: "{group}\Open Accounting Canada"; Filename: "{app}\SlowBooksPro.exe"
Name: "{group}\Uninstall Open Accounting Canada"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Open Accounting Canada"; Filename: "{app}\SlowBooksPro.exe"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional icons:"; Flags: unchecked

[Run]
Filename: "{tmp}\MicrosoftEdgeWebView2Setup.exe"; Parameters: "/silent /install"; \
  StatusMsg: "Installing the Microsoft WebView2 runtime (app window component)..."; \
  Check: not IsWebView2Installed; Flags: waituntilterminated
Filename: "{app}\SlowBooksPro.exe"; Description: "Launch Open Accounting Canada"; Flags: nowait postinstall skipifsilent

[Code]
// WebView2 Evergreen runtime detection — same registry keys Microsoft
// documents (and desktop_launcher.py checks at runtime as the fallback).
function IsWebView2Installed(): Boolean;
var
  Version: String;
begin
  Result :=
    (RegQueryStringValue(HKLM,
      'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
      'pv', Version) and (Version <> '') and (Version <> '0.0.0.0')) or
    (RegQueryStringValue(HKLM,
      'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
      'pv', Version) and (Version <> '') and (Version <> '0.0.0.0')) or
    (RegQueryStringValue(HKCU,
      'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
      'pv', Version) and (Version <> '') and (Version <> '0.0.0.0'));
end;

// The server runs as a second, windowless SlowBooksPro.exe process
// (--_serve). CloseApplications can't reach it (no window, no message
// loop), so stop every SlowBooksPro.exe by name before install/uninstall
// — otherwise file-in-use errors block the upgrade.
procedure KillAppProcesses();
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM SlowBooksPro.exe /T',
       '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  KillAppProcesses();
  Result := '';
end;

function InitializeUninstall(): Boolean;
begin
  KillAppProcesses();
  Result := True;
end;

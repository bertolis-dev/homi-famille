; Installateur Windows de HOMI Relais (Inno Setup). Pour la personne seulement : aucun droit d'administrateur.
#include "..\_relais\version.iss"
[Setup]
AppId={{7C1E2A54-3B7D-4E0A-9A41-5D2F6B8C9E10}
AppName=HOMI Relais
AppVersion={#Version}
AppPublisher=HOMI
AppPublisherURL=https://bertolis-dev.github.io/homi-famille/
DefaultDirName={localappdata}\Programs\HOMI Relais
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
DisableWelcomePage=yes
CloseApplications=no
OutputDir=..\_relais
OutputBaseFilename=HOMI-Relais
SetupIconFile=..\_relais\homi.ico
UninstallDisplayIcon={app}\homi.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
[Languages]
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
[Tasks]
Name: "demarrage"; Description: "Démarrer avec Windows, pour que les notes restent à jour"
[Files]
Source: "..\_relais\HOMI Relais.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\_relais\homi.ico"; DestDir: "{app}"; Flags: ignoreversion
[Icons]
Name: "{autoprograms}\HOMI Relais"; Filename: "{app}\HOMI Relais.exe"; IconFilename: "{app}\homi.ico"
Name: "{autodesktop}\HOMI Relais"; Filename: "{app}\HOMI Relais.exe"; IconFilename: "{app}\homi.ico"
[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "HOMI Relais"; ValueData: """{app}\HOMI Relais.exe"" --discret"; Tasks: demarrage
[Run]
Filename: "{app}\HOMI Relais.exe"; Flags: nowait; Check: not WizardSilent
Filename: "{app}\HOMI Relais.exe"; Parameters: "--discret"; Flags: nowait; Check: WizardSilent
[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\HOMI Relais"
[Code]
procedure Fermer; var R: Integer; begin Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM "HOMI Relais.exe"', '', SW_HIDE, ewWaitUntilTerminated, R); Sleep(500); end;
function PrepareToInstall(var NeedsRestart: Boolean): String; begin Fermer; Result := ''; end;
procedure CurUninstallStepChanged(S: TUninstallStep); begin if S = usUninstall then begin Fermer; RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'HOMI Relais'); end; end;

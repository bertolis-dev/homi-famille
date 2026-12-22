# Installe, utilise, réinstalle puis désinstalle HOMI Relais. Réservé à la machine jetable de GitHub.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Réservé à GitHub.' }
$env:PATH = "$env:SystemRoot\System32;$env:SystemRoot;$env:SystemRoot\System32\WindowsPowerShell\v1.0"
$app = "$env:LOCALAPPDATA\Programs\HOMI Relais"
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
function Ask($name, $body = '{}') { Invoke-RestMethod "http://localhost:4322/$name" -Method Post -Headers @{ 'X-Homi' = '1' } -Body $body }
function Wait-Relay { foreach ($i in 1..40) { try { return Ask 'etat' } catch { Start-Sleep -Milliseconds 500 } }; throw 'Le programme ne répond pas.' }
function Check($what, $ok) { if (-not $ok) { throw "Échec : $what" }; "OK : $what" }
foreach ($turn in 'installation', 'mise à jour') {
  $p = Start-Process _relais\HOMI-Relais.exe '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -PassThru; $p.WaitForExit(120000) | Out-Null
  Check "$turn terminée" ($p.ExitCode -eq 0)
  $s = Wait-Relay; Check "$turn : le programme répond, version $($s.version)" ($s.paired -eq $false -and $s.version)
}
Check 'la page s''ouvre' ((Invoke-WebRequest http://localhost:4322/ -UseBasicParsing).Content -match 'HOMI Relais')
Check 'démarre avec Windows' ($s.autostart -and (Get-ItemProperty $run).'HOMI Relais' -match '--discret')
Ask 'demarrage' '{"on":false}' | Out-Null; Check 'démarrage retiré' (-not (Ask 'etat').autostart)
Ask 'demarrage' '{"on":true}' | Out-Null; Check 'démarrage remis' ((Get-ItemProperty $run).'HOMI Relais' -eq "`"$app\HOMI Relais.exe`" --discret")
# Le vrai serveur refuse un code inventé : la connexion à HOMI fonctionne.
try { Ask 'lier' '{"code":"AAAAA"}' | Out-Null; $msg = '' } catch { $msg = "$($_.ErrorDetails.Message)" }
Check 'HOMI est joignable et refuse un faux code' ($msg -match 'valable')
Check 'un seul programme' (@(Get-Process 'HOMI Relais').Count -eq 1)
$u = Start-Process "$app\unins000.exe" '/VERYSILENT /SUPPRESSMSGBOXES' -PassThru; $u.WaitForExit(60000) | Out-Null; Start-Sleep 4
Check 'désinstallation complète' (-not (Test-Path "$app\HOMI Relais.exe") -and -not (Get-Process 'HOMI Relais' -ErrorAction SilentlyContinue) -and -not (Get-ItemProperty $run).'HOMI Relais')

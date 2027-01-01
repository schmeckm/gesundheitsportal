# Prüft update.cmd und update.ps1 unter Windows PowerShell 5.1, mit einer Attrappe statt Docker.
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -ne 5) { throw 'Dieser Test gehört in Windows PowerShell 5.1.' }
$quelle = (Resolve-Path "$PSScriptRoot\..\..").Path
$tmp = Join-Path $env:RUNNER_TEMP 'Jörg Test'
$ordner = Join-Path $tmp 'gesundheitsportal'
$bin = Join-Path $tmp 'bin'
New-Item -ItemType Directory -Force -Path $bin | Out-Null
Set-Content -Encoding Ascii -Path "$bin\docker.cmd" -Value '@node "%ATTRAPPE%" %*'
$env:ATTRAPPE = "$PSScriptRoot\docker-attrappe.mjs"
$env:ATTRAPPE_LOG = "$tmp\aufrufe.txt"
$env:PATH = "$bin;$env:PATH"

# git schreibt auch Erfolgsmeldungen auf die Fehlerausgabe
$ErrorActionPreference = 'Continue'
git -C $quelle branch -f main HEAD
git clone -q -b main $quelle $ordner
Set-Location $ordner
function Pruefe($ok, $text) { if (-not $ok) { Write-Host "FEHLER: $text" -ForegroundColor Red; exit 1 }; Write-Host "ok: $text" }
function Starte($eingabe) {
  Set-Content -Encoding Ascii -Path "$tmp\eingabe.txt" -Value $eingabe
  Remove-Item "$tmp\aufrufe.txt" -ErrorAction SilentlyContinue
  cmd /c "update.cmd < ""$tmp\eingabe.txt"" > ""$tmp\ausgabe.txt"" 2>&1"
  $script:ausgabe = [IO.File]::ReadAllText("$tmp\ausgabe.txt", [Text.Encoding]::UTF8)
  $script:aufrufe = [IO.File]::ReadAllText("$tmp\aufrufe.txt")
  Write-Host $script:ausgabe
}

[IO.File]::WriteAllText("$ordner\.env", "APP_USER=jörg`r`nPORT=3000`r`nRESTIC_PASSWORD=`r`n", (New-Object Text.UTF8Encoding $false))
$env:PORT = '9999'
$ziel = Join-Path $env:RUNNER_TEMP 'Mein Backup'

$env:ATTRAPPE_BACKUP = 'kaputt'
Starte @($ziel, '', '')
Pruefe ($ausgabe -match 'Es wurde nichts umgestellt') 'Ohne Backup keine Umstellung'
Pruefe ($aufrufe -notmatch 'compose up') 'Portal nicht angefasst'
Pruefe ($aufrufe -match 'tag sha256:alt gesundheitsportal-portal\s') 'Bisheriger Stand wieder eingetragen'
$text = [IO.File]::ReadAllText("$ordner\.env", [Text.Encoding]::UTF8)
Pruefe ($text -match '(?m)^APP_USER=jörg\r$') 'Vorhandene Einträge mit Umlaut unverändert'
Pruefe ($text -match '(?m)^PORT=3001\r$') 'Bisheriger Port übernommen'
Pruefe ($text -match '(?m)^RESTIC_PASSWORD=[0-9a-f]{48}\r$') 'Passwort eingetragen'
Pruefe ($text -match "(?m)^BACKUP_DIR='.*/Mein Backup'\r$") 'Ordner eingetragen'

$env:ATTRAPPE_BACKUP = ''
Starte @('')
Pruefe ($ausgabe -match 'Fertig\. Das Portal ist aktuell') 'Zweiter Lauf fertig, ohne Rückfragen'
Pruefe ($ausgabe -match 'Öffne http://localhost:3001') 'Umlaute und Port stimmen'
Pruefe ($aufrufe.IndexOf('backup jetzt') -lt $aufrufe.IndexOf('compose up -d')) 'Zuerst Backup, dann Umstellung'
Pruefe ([IO.File]::ReadAllText("$ordner\.env", [Text.Encoding]::UTF8) -eq $text) '.env beim zweiten Mal unverändert'
exit 0

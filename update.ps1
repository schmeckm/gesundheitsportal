# Aktualisiert das Portal mit einem Befehl (Windows, PowerShell, Docker Desktop):  .\update.cmd
#
# Reihenfolge: neuen Stand holen, bauen (das laufende Portal bleibt an), Backup erstellen und prüfen, erst dann umstellen.
# Scheitert vorher etwas, läuft das bisherige Portal unverändert weiter. Startet der neue Stand nicht, kommen
# der alte Stand und die Daten aus dem Backup von selbst zurück.
# Muss unter Windows PowerShell 5.1 laufen und als UTF-8 mit BOM gespeichert sein, sonst sind die Umlaute kaputt.
param([string]$VonStand = '')

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2
$utf8 = New-Object System.Text.UTF8Encoding $false
try { [Console]::OutputEncoding = $utf8 } catch { }
Set-Location -LiteralPath $PSScriptRoot
# Ein Port aus einem früheren $env:PORT = "3001" würde die .env überstimmen. Es zählt, was in der .env steht.
Remove-Item Env:PORT -ErrorAction SilentlyContinue

function Schritt([string]$text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
function Hinweis([string]$text) { Write-Host $text -ForegroundColor Yellow }
function Pruefe([string]$fehler) { if ($LASTEXITCODE -ne 0) { throw [OperationCanceledException]::new($fehler) } }
# Ohne Fehlerausgabe. Windows PowerShell 5.1 macht aus umgeleiteten Meldungen sonst einen Abbruch.
function Still([scriptblock]$befehl) { $ErrorActionPreference = 'Continue'; & $befehl 2>$null }

# ---- .env ----
# Latin-1 liest und schreibt jedes Byte unverändert, egal wie der Editor die Datei gespeichert hat.
$latin = [Text.Encoding]::GetEncoding(28591)
$envDatei = Join-Path $PSScriptRoot '.env'

function Hat-Eintrag([string]$name) {
  return [regex]::IsMatch([IO.File]::ReadAllText($envDatei, $latin), "(?m)^[ \t]*$name[ \t]*=[ \t]*[^\s#]")
}

function Setze-Eintrag([string]$name, [string]$wert) {
  $text = [IO.File]::ReadAllText($envDatei, $latin)
  $zeile = "$name=" + $latin.GetString($utf8.GetBytes($wert))
  $muster = New-Object regex "(?m)^[ \t]*$name[ \t]*=[^\r\n]*"
  if ($muster.IsMatch($text)) {
    $text = $muster.Replace($text, $zeile.Replace('$', '$$'))
  } else {
    if ($text -and -not $text.EndsWith("`n")) { $text += "`r`n" }
    $text += "$zeile`r`n"
  }
  [IO.File]::WriteAllText($envDatei, $text, $latin)
}

function Ordner-Bereit([string]$pfad) {
  try {
    New-Item -ItemType Directory -Force -Path $pfad | Out-Null
    $probe = Join-Path $pfad '.schreibtest'
    [IO.File]::WriteAllText($probe, 'ok')
    [IO.File]::Delete($probe)
    return $true
  } catch { return $false }
}

function Frage-Ordner {
  $vorschlag = Join-Path $HOME 'Gesundheitsportal-Backup'
  Write-Host ''
  Write-Host 'Wohin soll das Backup? Es ist verschlüsselt. Am sichersten ist ein anderes Laufwerk,'
  Write-Host 'zum Beispiel D:\Gesundheitsportal-Backup. Auf derselben Festplatte hilft es nicht, wenn sie kaputtgeht.'
  for (;;) {
    $pfad = Read-Host "Ordner (nur Enter = $vorschlag)"
    if ($null -eq $pfad) { throw [OperationCanceledException]::new('Keine Eingabe möglich.') }
    $pfad = $pfad.Trim().Trim('"')
    if (-not $pfad) { $pfad = $vorschlag }
    if (-not [IO.Path]::IsPathRooted($pfad) -or $pfad.Contains("'")) { Hinweis 'Bitte den ganzen Pfad angeben, zum Beispiel D:\Gesundheitsportal-Backup, ohne Anführungszeichen.'; continue }
    if (Ordner-Bereit $pfad) { return $pfad.Replace('\', '/') }
    Hinweis "In $pfad lässt sich nichts speichern. Ist das Laufwerk verbunden?"
  }
}

function Neues-Passwort {
  $bytes = New-Object byte[] 24
  $zufall = [Security.Cryptography.RandomNumberGenerator]::Create()
  $zufall.GetBytes($bytes)
  $zufall.Dispose()
  return ([BitConverter]::ToString($bytes) -replace '-', '').ToLower()
}

# So, wie Docker die Einstellungen liest, samt .env
function Lies-Einstellungen {
  $json = docker compose --profile '*' config --format json
  Pruefe 'Docker kann docker-compose.yml oder .env nicht lesen. Die Meldung steht oben.'
  return ($json -join "`n") | ConvertFrom-Json
}

function Richte-Backup-Ein {
  $cloud = Hat-Eintrag 'RESTIC_REPOSITORY'
  $passwortFehlt = -not (Hat-Eintrag 'RESTIC_PASSWORD')
  if (-not $cloud -and ($passwortFehlt -or -not (Hat-Eintrag 'BACKUP_DIR'))) {
    Hinweis 'Das Backup ist noch nicht fertig eingerichtet. Das holen wir jetzt nach, es dauert eine Minute.'
    $ordner = Frage-Ordner
    Setze-Eintrag 'BACKUP_DIR' "'$ordner'"
    if ($passwortFehlt -and (Test-Path -LiteralPath (Join-Path $ordner 'config'))) {
      throw [OperationCanceledException]::new("In $ordner liegt schon ein Backup. Trage dessen Passwort in der .env bei RESTIC_PASSWORD ein (notepad .env) und starte das Update noch einmal. Oder wähle einen leeren Ordner: dafür die Zeile BACKUP_DIR in der .env leeren.")
    }
  }
  if ($passwortFehlt) {
    $passwort = Neues-Passwort
    Setze-Eintrag 'RESTIC_PASSWORD' $passwort
    Write-Host ''
    Write-Host 'Passwort für das Backup, schon in der .env eingetragen:'
    Write-Host "  $passwort" -ForegroundColor Green
    Hinweis 'Speichere es jetzt ausserhalb dieses Rechners, zum Beispiel im Passwort-Manager,'
    Hinweis 'dazu den Wert von APP_ENCRYPTION_KEY aus der .env. Ohne beide ist das Backup nicht vollständig lesbar.'
    Read-Host 'Gespeichert? Dann Enter' | Out-Null
  }
  if (-not $cloud) {
    $ziel = ((Lies-Einstellungen).services.backup.volumes | Where-Object { $_.target -eq '/backup' }).source
    if (-not (Ordner-Bereit $ziel)) { throw [OperationCanceledException]::new("Im Backup-Ordner $ziel lässt sich nichts speichern. Ist das Laufwerk verbunden?") }
    Write-Host "Backup-Ordner: $ziel"
  }
}

# ---- Portal ----
# Der Port, unter dem das Portal bisher lief, auch wenn er nur mit $env:PORT gesetzt war
function Uebernimm-Port($container, $einstellungen) {
  if (-not $container) { return }
  $bindungen = $container.HostConfig.PortBindings
  if (-not $bindungen) { return }
  $bisher = @($bindungen.PSObject.Properties | ForEach-Object { $_.Value } | ForEach-Object { $_.HostPort })[0]
  $neu = [string]@($einstellungen.services.portal.ports)[0].published
  if ($bisher -and $bisher -ne $neu) {
    Setze-Eintrag 'PORT' $bisher
    Hinweis "Das Portal lief bisher auf Port $bisher, in der .env stand $neu. Ich habe PORT=$bisher eingetragen."
  }
}

function Portal-Laeuft {
  for ($i = 0; $i -lt 60; $i++) {
    $antwort = Still { docker compose exec -T portal wget -q -T 3 -O - http://127.0.0.1:3000/healthz }
    if ($LASTEXITCODE -eq 0 -and "$antwort" -match 'ok') { return $true }
    # Bricht der Start immer wieder ab, lohnt das Warten nicht
    $id = @(docker compose ps -a -q portal)[0]
    if ($id -and [int](docker inspect --format '{{.RestartCount}}' $id) -ge 4) { return $false }
    Start-Sleep -Seconds 2
  }
  return $false
}

# Setzt Programm und Code auf den bisherigen Stand, damit auch ein späteres "docker compose up" nichts ungesichert umstellt
function Nimm-Alten-Stand {
  if ($script:altesImage) { Still { docker tag $script:altesImage $script:imageName } | Out-Null }
  if ($script:stand -and $script:stand -ne (git rev-parse HEAD)) { Still { git reset -q --keep $script:stand } | Out-Null }
}

$altesImage = ''
$imageName = ''
$stand = $VonStand
$umgestellt = $false

try {
  Schritt 'Prüfen, ob alles bereit ist'
  foreach ($programm in 'docker', 'git') {
    if (-not (Get-Command $programm -ErrorAction SilentlyContinue)) { throw [OperationCanceledException]::new("Das Programm $programm fehlt.") }
  }
  Still { docker info } | Out-Null
  Pruefe 'Docker läuft nicht. Bitte Docker Desktop starten, kurz warten und das Update noch einmal starten.'
  if (-not (Test-Path -LiteralPath $envDatei)) { throw [OperationCanceledException]::new('Hier fehlt die Datei .env. Ist das der richtige Ordner? Die erste Installation steht in der README.') }
  Write-Host 'Docker läuft, die .env ist da.'

  if (-not $VonStand) {
    Schritt 'Neuen Stand holen'
    if ((git branch --show-current) -ne 'main') {
      git switch main
      Pruefe 'Git kann nicht auf main wechseln. Die Meldung steht oben.'
    }
    $stand = git rev-parse HEAD
    Pruefe 'Git kann diesen Ordner nicht lesen. Die Meldung steht oben.'
    git pull --ff-only
    Pruefe 'Der neue Stand liess sich nicht holen. Die Meldung steht oben.'
    # Ab hier mit dem neuen Skript weiter, falls es sich geändert hat
    & $PSCommandPath -VonStand $stand
    exit $LASTEXITCODE
  }

  $einstellungen = Lies-Einstellungen
  $volume = $einstellungen.volumes.'portal-data'.name
  $imageName = "$($einstellungen.name)-portal"
  $container = $null
  $id = @(docker compose ps -a -q portal)[0]
  if ($id) { $container = @((docker inspect $id) -join "`n" | ConvertFrom-Json)[0] }
  if (-not (Still { docker volume ls -q --filter "name=^$volume$" })) {
    throw [OperationCanceledException]::new("Zu diesem Ordner gibt es noch keine Daten (Volume $volume fehlt). Starte das Update im Ordner, aus dem dein Portal läuft. Der Ordner muss noch so heissen wie bei der Installation. Die erste Installation steht in der README.")
  }
  if ($container) { $altesImage = $container.Image } else { $altesImage = [string](Still { docker image inspect --format '{{.Id}}' $imageName }) }

  Schritt 'Backup vorbereiten'
  Uebernimm-Port $container $einstellungen
  Richte-Backup-Ein

  Schritt 'Neues Portal bauen (einige Minuten, das bisherige läuft weiter)'
  $env:PORTAL_STAND = git log -1 --date=format:%d.%m.%Y '--format=%cd, %h'
  # Den bisherigen Stand für den Rückweg festhalten und den vorletzten wegräumen
  if ($altesImage) {
    Still { docker image rm "${imageName}:vorher" } | Out-Null
    docker tag $altesImage "${imageName}:vorher"
  }
  docker compose build
  Pruefe 'Das neue Portal liess sich nicht bauen. Die Meldung steht oben.'

  Schritt 'Backup erstellen und prüfen'
  docker compose run --rm --no-deps -T backup jetzt
  Pruefe 'Das Backup hat nicht geklappt, der Grund steht oben. Ohne Backup wird nicht aktualisiert.'

  Schritt 'Umstellen'
  $umgestellt = $true
  docker compose up -d
  Pruefe 'Das neue Portal liess sich nicht starten. Die Meldung steht oben.'
  Write-Host 'Warte, bis das Portal antwortet.'
  if (-not (Portal-Laeuft)) { throw [OperationCanceledException]::new('Das neue Portal antwortet nicht.') }
  Still { docker image prune -f --filter "label=com.docker.compose.project=$($einstellungen.name)" } | Out-Null

  $port = @((Lies-Einstellungen).services.portal.ports)[0].published
  Write-Host ''
  Write-Host "Fertig. Das Portal ist aktuell (Stand $env:PORTAL_STAND)." -ForegroundColor Green
  Write-Host "Öffne http://localhost:$port und lade die Seite einmal mit Strg+F5 neu."
  exit 0
} catch {
  $text = $_.Exception.Message
  if (-not ($_.Exception -is [OperationCanceledException])) { $text = "Unerwarteter Fehler: $text (Zeile $($_.InvocationInfo.ScriptLineNumber))" }
  Write-Host ''
  Write-Host $text -ForegroundColor Red

  if (-not $umgestellt) {
    Nimm-Alten-Stand
    Hinweis 'Es wurde nichts umgestellt. Dein Portal und deine Daten sind unverändert.'
    exit 1
  }

  Schritt 'Letzte Meldungen des neuen Portals'
  docker compose logs --no-color --tail 20 portal
  Schritt 'Zurück zum bisherigen Stand'
  docker compose stop
  docker compose run --rm --no-deps -T backup wiederherstellen
  if ($LASTEXITCODE -ne 0 -or -not $altesImage) {
    Write-Host 'Das Portal ist angehalten. Bitte nichts löschen: Das Backup ist vorhanden und geprüft. Schick Claude die ganze Ausgabe.' -ForegroundColor Red
    exit 2
  }
  Nimm-Alten-Stand
  docker compose up -d --no-build
  if ($LASTEXITCODE -eq 0 -and (Portal-Laeuft)) {
    Hinweis 'Das bisherige Portal läuft wieder, mit den Daten aus dem Backup von eben. Schick Claude die Ausgabe von oben.'
    exit 1
  }
  Write-Host 'Auch das bisherige Portal startet nicht. Bitte nichts löschen, das Backup ist vorhanden. Schick Claude die ganze Ausgabe.' -ForegroundColor Red
  exit 2
}

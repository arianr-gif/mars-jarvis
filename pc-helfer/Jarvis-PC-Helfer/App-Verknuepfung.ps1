# Legt eine Jarvis-Verknuepfung auf den Desktop und ins Startmenue: eigenes Fenster, keine Browser-Leiste.
$url = 'https://arianr-gif.github.io/mars-jarvis/'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$cands = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$exe = $cands | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $exe) { Write-Host 'Weder Chrome noch Edge gefunden.'; exit 1 }
# eigenes Profil-Ordner, damit Jarvis als eigenes Fenster/Symbol laeuft und Mikrofon-Freigabe gemerkt wird
$prof = Join-Path $env:LOCALAPPDATA 'JarvisApp'
$ico = Join-Path $dir 'jarvis.ico'
$targets = @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Jarvis.lnk'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'Jarvis.lnk'))
foreach ($lnk in $targets) {
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
  $s.TargetPath = $exe
  $s.Arguments = "--app=$url --user-data-dir=`"$prof`" --window-size=1280,860"
  $s.WorkingDirectory = Split-Path $exe
  if (Test-Path $ico) { $s.IconLocation = $ico }
  $s.Description = 'Mars Jarvis'
  $s.Save()
}
Write-Host "Fertig. 'Jarvis' liegt auf dem Desktop und im Startmenue (Programm: $(Split-Path $exe -Leaf))."
Write-Host 'Beim ersten Start einmal mit Google anmelden und das Mikrofon erlauben, dann bleibt es gemerkt.'
Write-Host 'Tipp: Rechtsklick auf Jarvis in der Taskleiste -> An Taskleiste anheften.'

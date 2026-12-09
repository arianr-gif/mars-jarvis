param([switch]$Off)
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Jarvis PC-Helfer.lnk'
if ($Off) {
  if (Test-Path $lnk) { Remove-Item $lnk }
  Write-Host 'Autostart ist AUS. Der Helfer startet nicht mehr automatisch.'
  exit
}
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$s.TargetPath = 'powershell.exe'
$s.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $dir 'JarvisHelfer.ps1') + '"'
$s.WorkingDirectory = $dir
$s.WindowStyle = 7
$s.Save()
Write-Host 'Autostart ist AN. Der Helfer startet ab jetzt unsichtbar mit Windows.'
Write-Host 'Wichtig: Diesen Ordner nicht verschieben oder loeschen.'

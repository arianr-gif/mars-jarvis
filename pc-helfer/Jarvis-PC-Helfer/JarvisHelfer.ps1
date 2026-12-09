# Jarvis PC-Helfer
# Oeffnet NUR Programme und Webseiten, die in apps.json stehen - und nur fuer Jarvis
# (richtige Webseite + geheimer Schluessel). Er hoert ausschliesslich auf deinem eigenen PC (127.0.0.1).
param([int]$Port = 47800)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppsFile = Join-Path $Dir 'apps.json'
$TokenFile = Join-Path $Dir 'token.txt'
$AllowedOrigins = @('https://arianr-gif.github.io')

# Geheimen Schluessel einmalig erzeugen
if (-not (Test-Path $TokenFile)) {
  $chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'.ToCharArray()
  $bytes = New-Object byte[] 24
  $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
  $rng.GetBytes($bytes)
  $tok = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
  Set-Content -Path $TokenFile -Value $tok -Encoding ASCII
}
$Token = (Get-Content $TokenFile -Raw).Trim()

# Bildschirm in voller Aufloesung (auch bei Windows-Skalierung)
try {
  Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class JvDpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
  [JvDpi]::SetProcessDPIAware() | Out-Null
} catch {}

$Shell = New-Object -ComObject WScript.Shell

# Feste Liste erlaubter Aktionen - mehr kann Jarvis nicht ausloesen
function Do-Action([string]$name, $body) {
  switch ($name) {
    'screenshot' {
      Add-Type -AssemblyName System.Windows.Forms, System.Drawing
      $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
      $dir = Join-Path ([Environment]::GetFolderPath('MyPictures')) 'Jarvis-Screenshots'
      if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
      $file = Join-Path $dir ('Screenshot-' + (Get-Date -Format 'yyyy-MM-dd_HH-mm-ss') + '.png')
      $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
      $g.Dispose(); $bmp.Dispose()
      return @{ ok = $true; path = $file }
    }
    'volume_up'   { 1..5 | ForEach-Object { $Shell.SendKeys([char]175) }; return @{ ok = $true } }
    'volume_down' { 1..5 | ForEach-Object { $Shell.SendKeys([char]174) }; return @{ ok = $true } }
    'mute'        { $Shell.SendKeys([char]173); return @{ ok = $true } }
    'play_pause'  { $Shell.SendKeys([char]179); return @{ ok = $true } }
    'next'        { $Shell.SendKeys([char]176); return @{ ok = $true } }
    'prev'        { $Shell.SendKeys([char]177); return @{ ok = $true } }
    'lock'        { Start-Process -FilePath 'rundll32.exe' -ArgumentList 'user32.dll,LockWorkStation'; return @{ ok = $true } }
    'desktop'     { (New-Object -ComObject Shell.Application).ToggleDesktop(); return @{ ok = $true } }
    'music' {
      $q = ([string]$body.query).Trim()
      if ($q.Length -gt 120) { $q = $q.Substring(0, 120) }
      if (-not $q) { return @{ ok = $false; error = 'query' } }
      $enc = [uri]::EscapeDataString($q)
      if ($body.service -eq 'youtube') {
        $url = 'https://www.youtube.com/results?search_query=' + $enc
        $played = $false
        try {
          $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 8 -Headers @{ 'Accept-Language' = 'de-DE,de;q=0.9' }
          $m = [regex]::Match($r.Content, '"videoId":"([A-Za-z0-9_-]{11})"')
          if ($m.Success) { $url = 'https://www.youtube.com/watch?v=' + $m.Groups[1].Value; $played = $true }
        } catch {}
        Start-Process $url
        return @{ ok = $true; played = $played }
      }
      else {
        try { Start-Process ('spotify:search:' + $enc) } catch { Start-Process ('https://open.spotify.com/search/' + $enc) }
      }
      return @{ ok = $true }
    }
    'updates' {
      $session = New-Object -ComObject Microsoft.Update.Session
      $found = $session.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0 and Type='Software'")
      $titles = @()
      foreach ($u in $found.Updates) { $titles += [string]$u.Title }
      return @{ ok = $true; count = [int]$found.Updates.Count; titles = @($titles | Select-Object -First 5) }
    }
    'headset' {
      $eps = @(Get-PnpDevice -Class AudioEndpoint -Status OK -ErrorAction SilentlyContinue | ForEach-Object { [string]$_.FriendlyName })
      $hs = @($eps | Where-Object { $_ -match 'headset|kopfh|headphone|hands-free|handsfree|buds|airpods|earbud' })
      return @{ ok = $true; headsets = $hs; devices = @($eps | Select-Object -First 6) }
    }
    default       { return @{ ok = $false; unknown = $true } }
  }
}

function Norm([string]$s) { return ($s.ToLower() -replace '[^\p{L}\p{N}]', '') }

function Get-Apps {
  $j = Get-Content $AppsFile -Raw -Encoding UTF8 | ConvertFrom-Json
  return @($j.apps)
}

function Find-App([string]$raw) {
  $want = Norm $raw
  foreach ($a in (Get-Apps)) {
    $names = @($a.key, $a.label) + @($a.aliases)
    foreach ($n in $names) { if ($n -and (Norm ([string]$n)) -eq $want) { return $a } }
  }
  return $null
}

# ---- Alle installierten Programme, Steam- und Epic-Spiele finden (nur per Namen, wie die Windows-Suche) ----
function Find-StartApp([string]$raw) {
  $want = Norm $raw
  if ($want.Length -lt 2) { return $null }
  $apps = @(Get-StartApps -ErrorAction SilentlyContinue)
  $hit = $apps | Where-Object { (Norm $_.Name) -eq $want } | Select-Object -First 1
  if (-not $hit) { $hit = $apps | Where-Object { (Norm $_.Name).StartsWith($want) } | Select-Object -First 1 }
  if (-not $hit -and $want.Length -ge 3) { $hit = $apps | Where-Object { (Norm $_.Name).Contains($want) } | Select-Object -First 1 }
  return $hit
}

function Get-SteamGames {
  $games = @()
  try {
    $sp = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction Stop).SteamPath
    if (-not $sp) { return @() }
    $libs = @($sp)
    $vdf = Join-Path $sp 'steamapps\libraryfolders.vdf'
    if (Test-Path $vdf) {
      foreach ($m in [regex]::Matches((Get-Content $vdf -Raw), '"path"\s+"([^"]+)"')) { $libs += ($m.Groups[1].Value -replace '\\\\', '\') }
    }
    foreach ($l in ($libs | Select-Object -Unique)) {
      $dir = Join-Path $l 'steamapps'
      if (-not (Test-Path $dir)) { continue }
      foreach ($f in Get-ChildItem $dir -Filter 'appmanifest_*.acf' -ErrorAction SilentlyContinue) {
        $t = Get-Content $f.FullName -Raw
        $id = [regex]::Match($t, '"appid"\s+"(\d+)"').Groups[1].Value
        $nm = [regex]::Match($t, '"name"\s+"([^"]+)"').Groups[1].Value
        if ($id -and $nm -and $nm -notmatch 'Steamworks|Redistributable') { $games += [pscustomobject]@{ Name = $nm; Uri = "steam://rungameid/$id" } }
      }
    }
  } catch {}
  return $games
}

function Get-EpicGames {
  $games = @()
  $dir = Join-Path $env:ProgramData 'Epic\EpicGamesLauncher\Data\Manifests'
  if (Test-Path $dir) {
    foreach ($f in Get-ChildItem $dir -Filter '*.item' -ErrorAction SilentlyContinue) {
      try {
        $j = Get-Content $f.FullName -Raw | ConvertFrom-Json
        if ($j.DisplayName -and $j.AppName) { $games += [pscustomobject]@{ Name = [string]$j.DisplayName; Uri = ('com.epicgames.launcher://apps/{0}?action=launch&silent=true' -f $j.AppName) } }
      } catch {}
    }
  }
  return $games
}

function Find-Game([string]$raw) {
  $want = Norm $raw
  if ($want.Length -lt 3) { return $null }
  $all = @(Get-SteamGames) + @(Get-EpicGames)
  $hit = $all | Where-Object { (Norm $_.Name) -eq $want } | Select-Object -First 1
  if (-not $hit) { $hit = $all | Where-Object { (Norm $_.Name).Contains($want) } | Select-Object -First 1 }
  return $hit
}

$DenyProcs = @('explorer', 'dwm', 'winlogon', 'csrss', 'services', 'lsass', 'svchost', 'system', 'idle', 'smss', 'wininit', 'powershell', 'pwsh', 'conhost', 'taskmgr', 'searchhost', 'startmenuexperiencehost', 'shellexperiencehost')
function Find-Procs([string]$raw) {
  $want = Norm $raw
  if ($want.Length -lt 3) { return @() }
  return @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
    $_.MainWindowHandle -ne 0 -and ($DenyProcs -notcontains $_.ProcessName.ToLower()) -and
    ((Norm $_.ProcessName).Contains($want) -or (Norm $_.MainWindowTitle).Contains($want))
  })
}

function Send($ctx, [int]$code, $obj) {
  $json = ConvertTo-Json -InputObject $obj -Compress -Depth 6
  $buf = [System.Text.Encoding]::UTF8.GetBytes($json)
  $ctx.Response.StatusCode = $code
  $ctx.Response.ContentType = 'application/json; charset=utf-8'
  $ctx.Response.ContentLength64 = $buf.Length
  $ctx.Response.OutputStream.Write($buf, 0, $buf.Length)
  $ctx.Response.OutputStream.Close()
}

$listener = New-Object System.Net.HttpListener
foreach ($p in @("http://127.0.0.1:$Port/", "http://localhost:$Port/")) {
  try { $listener.Prefixes.Add($p) } catch {}
}
try { $listener.Start() } catch {
  Write-Host "FEHLER: Port $Port ist nicht frei oder gesperrt. Laeuft der Helfer schon in einem anderen Fenster?" -ForegroundColor Red
  Read-Host 'Enter zum Beenden'
  exit 1
}

Write-Host ''
Write-Host '  JARVIS PC-HELFER laeuft.' -ForegroundColor Cyan
Write-Host "  Adresse : http://127.0.0.1:$Port"
Write-Host ''
Write-Host '  Dein Schluessel (in Jarvis unter Einstellungen > PC-Helfer einfuegen):' -ForegroundColor Yellow
Write-Host "  $Token" -ForegroundColor White
Write-Host ''
Write-Host '  Dieses Fenster offen lassen. Zum Beenden schliessen.'
Write-Host ''

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  try {
    $req = $ctx.Request
    $origin = $req.Headers['Origin']
    $okOrigin = $origin -and ($AllowedOrigins -contains $origin)
    if ($okOrigin) {
      $ctx.Response.Headers.Add('Access-Control-Allow-Origin', $origin)
      $ctx.Response.Headers.Add('Vary', 'Origin')
      $ctx.Response.Headers.Add('Access-Control-Allow-Headers', 'Content-Type, X-Jarvis-Token')
      $ctx.Response.Headers.Add('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      $ctx.Response.Headers.Add('Access-Control-Allow-Private-Network', 'true')
      $ctx.Response.Headers.Add('Access-Control-Max-Age', '600')
    }
    if ($req.HttpMethod -eq 'OPTIONS') {
      $ctx.Response.StatusCode = if ($okOrigin) { 204 } else { 403 }
      $ctx.Response.Close()
      continue
    }
    if (-not $okOrigin) { Send $ctx 403 @{ ok = $false; error = 'origin' }; continue }
    if ($req.Headers['X-Jarvis-Token'] -ne $Token) { Send $ctx 401 @{ ok = $false; error = 'token' }; continue }

    $path = $req.Url.AbsolutePath.TrimEnd('/')
    if ($path -eq '/ping') {
      Send $ctx 200 @{ ok = $true; name = 'Jarvis PC-Helfer'; version = 6 }
    }
    elseif ($path -eq '/apps') {
      $list = @(Get-Apps | ForEach-Object { @{ key = $_.key; label = $_.label } })
      Send $ctx 200 @{ ok = $true; apps = $list }
    }
    elseif ($path -eq '/open' -and $req.HttpMethod -eq 'POST') {
      $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
      $body = $reader.ReadToEnd() | ConvertFrom-Json
      $hit = Find-App ([string]$body.name)
      if ($hit) {
        if ($hit.args) { Start-Process -FilePath $hit.open -ArgumentList $hit.args } else { Start-Process -FilePath $hit.open }
        Write-Host ("  {0}  geoeffnet: {1}" -f (Get-Date -Format 'HH:mm:ss'), $hit.label)
        Send $ctx 200 @{ ok = $true; label = $hit.label }
        continue
      }
      $g = Find-Game ([string]$body.name)
      if ($g) {
        Start-Process -FilePath $g.Uri
        Write-Host ("  {0}  Spiel gestartet: {1}" -f (Get-Date -Format 'HH:mm:ss'), $g.Name)
        Send $ctx 200 @{ ok = $true; label = $g.Name }
        continue
      }
      $sa = Find-StartApp ([string]$body.name)
      if ($sa) {
        Start-Process -FilePath ('shell:AppsFolder\' + $sa.AppID)
        Write-Host ("  {0}  App gestartet: {1}" -f (Get-Date -Format 'HH:mm:ss'), $sa.Name)
        Send $ctx 200 @{ ok = $true; label = $sa.Name }
        continue
      }
      Send $ctx 200 @{ ok = $false; unknown = $true }
    }
    elseif ($path -eq '/close' -and $req.HttpMethod -eq 'POST') {
      $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
      $body = $reader.ReadToEnd() | ConvertFrom-Json
      $hit = Find-App ([string]$body.name)
      $procs = @()
      $label = [string]$body.name
      if ($hit) {
        $label = [string]$hit.label
        foreach ($n in @($hit.process | Where-Object { $_ })) { $procs += @(Get-Process -Name ([string]$n) -ErrorAction SilentlyContinue) }
      }
      if ($procs.Count -eq 0) {
        $procs = @(Find-Procs ([string]$body.name))
        if ($procs.Count -eq 0 -and $hit) { $procs = @(Find-Procs ([string]$hit.label)) }
      }
      if ($procs.Count -eq 0) { Send $ctx 200 @{ ok = $false; notrunning = $true; label = $label }; continue }
      foreach ($p in $procs) { try { [void]$p.CloseMainWindow() } catch {} }
      Start-Sleep -Seconds 3
      foreach ($p in $procs) { try { $p.Refresh(); if (-not $p.HasExited) { $p.Kill() } } catch {} }
      Write-Host ("  {0}  geschlossen: {1}" -f (Get-Date -Format 'HH:mm:ss'), $label)
      Send $ctx 200 @{ ok = $true; label = $label }
    }
    elseif ($path -eq '/ics' -and $req.HttpMethod -eq 'POST') {
      # Kalender (iCloud/ICS) für Jarvis laden – nur bekannte Kalender-Anbieter erlaubt
      $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
      $body = $reader.ReadToEnd() | ConvertFrom-Json
      $u = ([string]$body.url).Trim() -replace '^webcal://', 'https://'
      $okHost = $false
      try { $h = ([Uri]$u).Host.ToLower(); $okHost = ($u.StartsWith('https://')) -and ($h.EndsWith('.icloud.com') -or $h -eq 'calendar.google.com' -or $h.EndsWith('.outlook.com') -or $h -eq 'outlook.live.com' -or $h.EndsWith('.office365.com')) } catch {}
      if (-not $okHost) { Send $ctx 200 @{ ok = $false; error = 'host' }; continue }
      try {
        $r = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 15
        $txt = if ($r.Content -is [byte[]]) { [System.Text.Encoding]::UTF8.GetString($r.Content) } else { [string]$r.Content }
        Write-Host ("  {0}  Kalender geladen ({1} KB)" -f (Get-Date -Format 'HH:mm:ss'), [math]::Round($txt.Length / 1024))
        Send $ctx 200 @{ ok = $true; text = $txt }
      } catch { Send $ctx 200 @{ ok = $false; error = 'fetch' } }
    }
    elseif ($path -eq '/do' -and $req.HttpMethod -eq 'POST') {
      $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
      $body = $reader.ReadToEnd() | ConvertFrom-Json
      $res = Do-Action ([string]$body.action) $body
      Write-Host ("  {0}  Aktion: {1}" -f (Get-Date -Format 'HH:mm:ss'), $body.action)
      Send $ctx 200 $res
    }
    else { Send $ctx 404 @{ ok = $false; error = 'not found' } }
  }
  catch {
    try { Send $ctx 500 @{ ok = $false; error = "$($_.Exception.Message)" } } catch {}
    Write-Host ("  Fehler: " + $_.Exception.Message) -ForegroundColor Red
  }
}

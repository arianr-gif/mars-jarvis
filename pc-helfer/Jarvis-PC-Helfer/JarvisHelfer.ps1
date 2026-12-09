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
function Do-Action([string]$name) {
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
    default       { return @{ ok = $false; unknown = $true } }
  }
}

function Norm([string]$s) { return ($s.ToLower() -replace '[^\p{L}\p{N}]', '') }

function Get-Apps {
  $j = Get-Content $AppsFile -Raw -Encoding UTF8 | ConvertFrom-Json
  return @($j.apps)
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
      Send $ctx 200 @{ ok = $true; name = 'Jarvis PC-Helfer'; version = 2 }
    }
    elseif ($path -eq '/apps') {
      $list = @(Get-Apps | ForEach-Object { @{ key = $_.key; label = $_.label } })
      Send $ctx 200 @{ ok = $true; apps = $list }
    }
    elseif ($path -eq '/open' -and $req.HttpMethod -eq 'POST') {
      $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
      $body = $reader.ReadToEnd() | ConvertFrom-Json
      $want = Norm ([string]$body.name)
      $hit = $null
      foreach ($a in (Get-Apps)) {
        $names = @($a.key, $a.label) + @($a.aliases)
        foreach ($n in $names) { if ($n -and (Norm ([string]$n)) -eq $want) { $hit = $a; break } }
        if ($hit) { break }
      }
      if (-not $hit) { Send $ctx 200 @{ ok = $false; unknown = $true }; continue }
      if ($hit.args) { Start-Process -FilePath $hit.open -ArgumentList $hit.args } else { Start-Process -FilePath $hit.open }
      Write-Host ("  {0}  geoeffnet: {1}" -f (Get-Date -Format 'HH:mm:ss'), $hit.label)
      Send $ctx 200 @{ ok = $true; label = $hit.label }
    }
    elseif ($path -eq '/do' -and $req.HttpMethod -eq 'POST') {
      $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
      $body = $reader.ReadToEnd() | ConvertFrom-Json
      $res = Do-Action ([string]$body.action)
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

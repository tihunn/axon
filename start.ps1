# Запускает карту: поднимает сервер, если он ещё не работает, и открывает окно.
#   -Data папка      где лежат карты и картинки (иначе AXON_DATA, иначе «Документы\Axon»)
#   -NoWindow        только сервер, адрес пишется в ответ
#   -Shortcut папка  положить туда ярлык со значком и выйти
param([string]$Data = '', [switch]$NoWindow, [string]$Shortcut = '')
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$app = [IO.File]::ReadAllText((Join-Path $here 'app.json')) | ConvertFrom-Json
if (-not $Data) { $Data = $env:AXON_DATA }
if (-not $Data) { $Data = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Axon' }
$Data = [IO.Path]::GetFullPath($Data).TrimEnd('\')
$info = Join-Path $Data 'server.json'

function Show-Message($text) {
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($text, $app.name)
}
function Find-Server {
  try {
    $i = [IO.File]::ReadAllText($info) | ConvertFrom-Json
    $r = Invoke-RestMethod "http://127.0.0.1:$($i.port)/api/ping" -TimeoutSec 2
    if ($r.app -eq $app.id) { return [int]$i.port }
  } catch { }
  return 0
}

if ($Shortcut) {
  $link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $Shortcut "$($app.name).lnk"))
  $link.TargetPath = Join-Path $PSHOME 'powershell.exe'
  $link.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$(Join-Path $here 'start.ps1')`" -Data `"$Data`""
  $link.WorkingDirectory = $here
  $link.IconLocation = "$(Join-Path $here 'web\icon.ico'),0"
  $link.WindowStyle = 7
  $link.Description = 'Карта дел'
  $link.Save()
  $link.FullName
  exit 0
}

# два быстрых двойных щелчка не должны поднять два сервера
$gate = New-Object System.Threading.Mutex($false, 'Local\AxonStart')
try { [void]$gate.WaitOne(20000) } catch [System.Threading.AbandonedMutexException] { }
try {
  $port = Find-Server
  if (-not $port) {
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (-not $node) { Show-Message "Не нашёлся Node.js. Поставь его с nodejs.org и открой «$($app.name)» ещё раз."; exit 1 }
    if ([int]((& $node -p 'process.versions.node') -split '\.')[0] -lt 22) { Show-Message "Нужен Node.js 22 или новее. Свежий лежит на nodejs.org."; exit 1 }
    [void](New-Item -ItemType Directory -Force $Data)
    $env:AXON_DATA = $Data
    $log = Join-Path $Data 'server.log'
    Start-Process $node -ArgumentList "`"$(Join-Path $here 'server.mjs')`"" -WorkingDirectory $here -WindowStyle Hidden -RedirectStandardError $log -RedirectStandardOutput (Join-Path $Data 'server.out.log')
    for ($k = 0; $k -lt 75 -and -not $port; $k++) { Start-Sleep -Milliseconds 200; $port = Find-Server }
    if (-not $port) {
      $why = ''; try { $why = [IO.File]::ReadAllText($log) } catch { }
      if ($why.Length -gt 600) { $why = $why.Substring(0, 600) }
      Show-Message "Сервер не запустился. Карты целы.`n`n$why"; exit 1
    }
  }
} finally { try { $gate.ReleaseMutex() } catch { } }

$url = "http://127.0.0.1:$port/"
if ($NoWindow) { $url; exit 0 }
$browsers = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")
$exe = $browsers | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($exe) { Start-Process $exe -ArgumentList "--app=$url" } else { Start-Process $url }

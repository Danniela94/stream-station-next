#requires -version 5.1
<#
  Lightweight Windows tray launcher. The browser window is a client; the Node
  server and native SS-550 reader remain alive when that window is closed.
#>
param(
  [ValidateRange(1024, 65535)]
  [int]$Port = 4174
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$projectRoot = Split-Path -Parent $PSScriptRoot
$serverScript = Join-Path $projectRoot 'server.mjs'
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) {
  [System.Windows.Forms.MessageBox]::Show('Instala Node.js 18 o posterior para iniciar Stream Station Next.', 'Stream Station Next') | Out-Null
  exit 1
}

$shutdownToken = [Guid]::NewGuid().ToString('N')
$serverUrl = "http://127.0.0.1:$Port"
$startInfo = New-Object System.Diagnostics.ProcessStartInfo
$startInfo.FileName = $node.Source
$startInfo.Arguments = '"' + $serverScript + '"'
$startInfo.WorkingDirectory = $projectRoot
$startInfo.UseShellExecute = $false
$startInfo.CreateNoWindow = $true
$startInfo.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
$startInfo.EnvironmentVariables['STREAM_STATION_PORT'] = [string]$Port
$startInfo.EnvironmentVariables['STREAM_STATION_SHUTDOWN_TOKEN'] = $shutdownToken

$serverProcess = [System.Diagnostics.Process]::Start($startInfo)
$ready = $false
$deadline = [DateTime]::UtcNow.AddSeconds(12)
while (-not $ready -and [DateTime]::UtcNow -lt $deadline) {
  if ($serverProcess.HasExited) { break }
  try {
    $null = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -TimeoutSec 1
    $ready = $true
  } catch {
    Start-Sleep -Milliseconds 250
  }
}
if (-not $ready) {
  if (-not $serverProcess.HasExited) { $serverProcess.Kill() }
  [System.Windows.Forms.MessageBox]::Show('No se pudo iniciar el servidor local. Comprueba que el puerto no esté ocupado.', 'Stream Station Next') | Out-Null
  exit 1
}

$browserCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
)
$appBrowser = $browserCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
$openAppWindow = {
  if ($appBrowser) {
    Start-Process -FilePath $appBrowser -ArgumentList @("--app=$serverUrl")
  } else {
    Start-Process -FilePath $serverUrl
  }
}.GetNewClosure()

$tray = New-Object System.Windows.Forms.NotifyIcon
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$statusItem = New-Object System.Windows.Forms.ToolStripMenuItem('SS-550: comprobando…')
$statusItem.Enabled = $false
$openItem = New-Object System.Windows.Forms.ToolStripMenuItem('Abrir Stream Station Next')
$exitItem = New-Object System.Windows.Forms.ToolStripMenuItem('Salir')
$null = $menu.Items.Add($statusItem)
$null = $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$null = $menu.Items.Add($openItem)
$null = $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$null = $menu.Items.Add($exitItem)
$tray.Icon = [System.Drawing.SystemIcons]::Application
$tray.Text = 'Stream Station Next · host activo'
$tray.ContextMenuStrip = $menu
$tray.Visible = $true

$statusTimer = New-Object System.Windows.Forms.Timer
$statusTimer.Interval = 2000
$statusTimer.add_Tick(({
  if ($serverProcess.HasExited) {
    $statusItem.Text = 'Host local: detenido'
    $tray.Text = 'Stream Station Next · host detenido'
    $tray.Icon = [System.Drawing.SystemIcons]::Error
    $statusTimer.Stop()
    return
  }
  try {
    $status = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -TimeoutSec 1
    switch ([string]$status.state) {
      'connected' {
        $statusItem.Text = 'SS-550: conectado'
        $tray.Text = 'Stream Station Next · SS-550 conectado'
        $tray.Icon = [System.Drawing.SystemIcons]::Application
      }
      'starting' {
        $statusItem.Text = 'SS-550: conectando…'
        $tray.Text = 'Stream Station Next · conectando SS-550'
      }
      'reconnecting' {
        $statusItem.Text = 'SS-550: reconectando…'
        $tray.Text = 'Stream Station Next · reconectando SS-550'
      }
      'error' {
        $statusItem.Text = 'SS-550: error de conexión'
        $tray.Text = 'Stream Station Next · error de conexión'
        $tray.Icon = [System.Drawing.SystemIcons]::Warning
      }
      default {
        $statusItem.Text = 'SS-550: desconectado'
        $tray.Text = 'Stream Station Next · host activo'
        $tray.Icon = [System.Drawing.SystemIcons]::Application
      }
    }
  } catch {
    $statusItem.Text = 'Host local: sin respuesta'
    $tray.Text = 'Stream Station Next · host sin respuesta'
    $tray.Icon = [System.Drawing.SystemIcons]::Warning
  }
}).GetNewClosure())
$statusTimer.Start()

$openItem.add_Click($openAppWindow)
$tray.add_DoubleClick($openAppWindow)
$exitItem.add_Click({ [System.Windows.Forms.Application]::Exit() })
$tray.BalloonTipTitle = 'Stream Station Next'
$tray.BalloonTipText = 'El host local está activo. Cerrar la ventana del navegador no desconecta el SS-550.'
$tray.ShowBalloonTip(1800)
& $openAppWindow

try {
  [System.Windows.Forms.Application]::Run()
} finally {
  try {
    $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
    $null = Invoke-RestMethod -Uri "$serverUrl/api/shutdown" -Method Post -Headers $headers -TimeoutSec 4
  } catch { }
  if (-not $serverProcess.HasExited) {
    $serverProcess.WaitForExit(4000) | Out-Null
    if (-not $serverProcess.HasExited) { $serverProcess.Kill() }
  }
  $tray.Visible = $false
  $statusTimer.Stop()
  $statusTimer.Dispose()
  $tray.Dispose()
  $menu.Dispose()
}

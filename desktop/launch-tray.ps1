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

$tray = New-Object System.Windows.Forms.NotifyIcon
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$openItem = New-Object System.Windows.Forms.ToolStripMenuItem('Abrir Stream Station Next')
$exitItem = New-Object System.Windows.Forms.ToolStripMenuItem('Salir')
$null = $menu.Items.Add($openItem)
$null = $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$null = $menu.Items.Add($exitItem)
$tray.Icon = [System.Drawing.SystemIcons]::Application
$tray.Text = 'Stream Station Next · host activo'
$tray.ContextMenuStrip = $menu
$tray.Visible = $true

$openItem.add_Click(({ Start-Process -FilePath $serverUrl }).GetNewClosure())
$tray.add_DoubleClick(({ Start-Process -FilePath $serverUrl }).GetNewClosure())
$exitItem.add_Click({ [System.Windows.Forms.Application]::Exit() })
$tray.BalloonTipTitle = 'Stream Station Next'
$tray.BalloonTipText = 'El host local está activo. Cerrar la ventana del navegador no desconecta el SS-550.'
$tray.ShowBalloonTip(1800)
Start-Process -FilePath $serverUrl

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
  $tray.Dispose()
  $menu.Dispose()
}

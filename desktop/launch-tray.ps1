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
function Write-LauncherLog([string]$Message) {
  try {
    $logDirectory = Join-Path $env:LOCALAPPDATA 'Stream Station Next\logs'
    $null = New-Item -ItemType Directory -Path $logDirectory -Force
    Add-Content -LiteralPath (Join-Path $logDirectory 'launcher.log') -Value "[$([DateTime]::Now.ToString('s'))] $Message" -Encoding UTF8
  } catch { }
}
trap {
  $details = ($_ | Out-String).Trim()
  Write-LauncherLog "Fallo no controlado: $details"
  try { [System.Windows.Forms.MessageBox]::Show("Stream Station Next no pudo completar el inicio.`r`n`r`n$details`r`n`r`nRegistro: $env:LOCALAPPDATA\Stream Station Next\logs\launcher.log", 'Stream Station Next') | Out-Null } catch { }
  break
}
Write-LauncherLog "Inicio solicitado. Script=$PSCommandPath; PID=$PID; Puerto=$Port"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$windowControllerSource = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

namespace StreamStationNext {
  public static class WindowController {
    private const int WmClose = 0x0010;
    private const int SwRestore = 9;
    private delegate bool EnumWindowsProc(IntPtr window, IntPtr parameter);

    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr parameter);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, System.Text.StringBuilder text, int maxCount);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);

    private static List<IntPtr> FindNextWindows() {
      var found = new List<IntPtr>();
      EnumWindows(delegate(IntPtr window, IntPtr parameter) {
        if (!IsWindowVisible(window)) return true;
        var title = new System.Text.StringBuilder(256);
        if (GetWindowText(window, title, title.Capacity) == 0) return true;
        var windowTitle = title.ToString();
        // Browser app windows can append a profile or browser label to the
        // document title. Match the stable app name anywhere in the title so
        // restarting the tray activates the existing window instead of
        // launching another browser app instance.
        if (windowTitle.IndexOf("Stream Station Next", StringComparison.OrdinalIgnoreCase) >= 0) found.Add(window);
        return true;
      }, IntPtr.Zero);
      return found;
    }

    public static bool ActivateExistingNextWindow() {
      var windows = FindNextWindows();
      if (windows.Count == 0) return false;
      ShowWindow(windows[0], SwRestore);
      SetForegroundWindow(windows[0]);
      return true;
    }

    public static IntPtr FindExistingNextWindowHandle() {
      var windows = FindNextWindows();
      return windows.Count == 0 ? IntPtr.Zero : windows[0];
    }

    public static bool CloseNextWindows(int timeoutMilliseconds) {
      foreach (var window in FindNextWindows()) PostMessage(window, WmClose, IntPtr.Zero, IntPtr.Zero);
      var deadline = DateTime.UtcNow.AddMilliseconds(Math.Max(0, timeoutMilliseconds));
      while (DateTime.UtcNow < deadline) {
        if (FindNextWindows().Count == 0) return true;
        Thread.Sleep(100);
      }
      return FindNextWindows().Count == 0;
    }
  }
}
'@
Add-Type -TypeDefinition $windowControllerSource -Language CSharp

$trayMutex = New-Object System.Threading.Mutex($false, 'Local\StreamStationNextTray')
$openRequestEvent = New-Object System.Threading.EventWaitHandle($false, [System.Threading.EventResetMode]::AutoReset, 'Local\StreamStationNextOpen')
$ownsTrayMutex = $false
try {
  $ownsTrayMutex = $trayMutex.WaitOne(0)
} catch [System.Threading.AbandonedMutexException] {
  $ownsTrayMutex = $true
}
if (-not $ownsTrayMutex) {
  try {
    if (-not [StreamStationNext.WindowController]::ActivateExistingNextWindow()) {
      $null = $openRequestEvent.Set()
      Write-LauncherLog 'Se pidió a la bandeja activa que vuelva a abrir la ventana.'
    }
  } catch { try { $null = $openRequestEvent.Set() } catch { } }
  $openRequestEvent.Dispose()
  $trayMutex.Dispose()
  exit 0
}

$projectRoot = Split-Path -Parent $PSScriptRoot
$startupDirectory = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup'
$startupShortcutPath = Join-Path $startupDirectory 'Stream Station Next.lnk'

function Set-NextStartupShortcut([bool]$Enabled) {
  if (-not $Enabled) {
    if (Test-Path -LiteralPath $startupShortcutPath) {
      Remove-Item -LiteralPath $startupShortcutPath -Force
    }
    return
  }

  $startupScriptPath = Join-Path $PSScriptRoot 'launch-tray.vbs'
  if (-not (Test-Path -LiteralPath $startupScriptPath -PathType Leaf)) {
    throw "No se encontró el lanzador de inicio: $startupScriptPath"
  }

  $shortcutShell = New-Object -ComObject WScript.Shell
  $shortcut = $null
  try {
    $shortcut = $shortcutShell.CreateShortcut($startupShortcutPath)
    $shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
    $shortcut.Arguments = '"' + $startupScriptPath + '"'
    $shortcut.WorkingDirectory = $PSScriptRoot
    $shortcut.Description = 'Inicia Stream Station Next al iniciar sesión en Windows.'
    if ($appIconPath -and (Test-Path -LiteralPath $appIconPath -PathType Leaf)) {
      $shortcut.IconLocation = "$appIconPath,0"
    }
    $shortcut.Save()
  } finally {
    if ($shortcut) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shortcut) }
    if ($shortcutShell) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shortcutShell) }
  }
}

$serverScript = Join-Path $projectRoot 'server.mjs'
$nodePath = $null
$systemNode = Get-Command node.exe -ErrorAction SilentlyContinue
if ($systemNode) {
  try {
    $systemVersion = (& $systemNode.Source --version 2>$null | Out-String).Trim()
    if ($systemVersion -match '^v(?<Major>\d+)\.' -and [int]$Matches.Major -ge 18) {
      $nodePath = $systemNode.Source
    }
  } catch { }
}

if (-not $nodePath) {
  $nodeVersion = 'v24.22.3'
  $nodeArchiveName = "node-$nodeVersion-win-x64.zip"
  $runtimeRoot = Join-Path $env:LOCALAPPDATA 'Stream Station Next\runtime'
  $runtimeDirectory = Join-Path $runtimeRoot "node-$nodeVersion-win-x64"
  $portableNode = Join-Path $runtimeDirectory 'node.exe'
  if (-not (Test-Path -LiteralPath $portableNode -PathType Leaf)) {
    try {
      $null = New-Item -ItemType Directory -Path $runtimeRoot -Force
      $temporaryDirectory = Join-Path $runtimeRoot ('.download-' + [Guid]::NewGuid().ToString('N'))
      $null = New-Item -ItemType Directory -Path $temporaryDirectory -Force
      $archivePath = Join-Path $temporaryDirectory $nodeArchiveName
      $archiveUrl = "https://nodejs.org/dist/$nodeVersion/$nodeArchiveName"
      $checksumsUrl = "https://nodejs.org/dist/$nodeVersion/SHASUMS256.txt"

      [System.Windows.Forms.MessageBox]::Show('Preparando Stream Station Next: se descargará una copia portátil de Node.js 24 LTS (aprox. 38 MB). No se instalará en Windows.', 'Stream Station Next') | Out-Null
      Invoke-WebRequest -Uri $checksumsUrl -OutFile (Join-Path $temporaryDirectory 'SHASUMS256.txt') -UseBasicParsing
      Invoke-WebRequest -Uri $archiveUrl -OutFile $archivePath -UseBasicParsing

      $checksumLine = Get-Content -LiteralPath (Join-Path $temporaryDirectory 'SHASUMS256.txt') |
        Where-Object { $_ -match "^(?<Hash>[A-Fa-f0-9]{64})\s+\*?$([regex]::Escape($nodeArchiveName))$" } |
        Select-Object -First 1
      if (-not $checksumLine) { throw 'Node.js no publicó el checksum esperado para este paquete.' }
      $expectedHash = [regex]::Match($checksumLine, '^(?<Hash>[A-Fa-f0-9]{64})').Groups['Hash'].Value.ToLowerInvariant()
      $actualHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($actualHash -ne $expectedHash) { throw 'La verificación SHA-256 del paquete Node.js no coincide.' }

      Expand-Archive -LiteralPath $archivePath -DestinationPath $temporaryDirectory -Force
      $extractedDirectory = Join-Path $temporaryDirectory "node-$nodeVersion-win-x64"
      if (-not (Test-Path -LiteralPath (Join-Path $extractedDirectory 'node.exe') -PathType Leaf)) {
        throw 'El paquete descargado no contiene node.exe.'
      }
      if (Test-Path -LiteralPath $runtimeDirectory) { Remove-Item -LiteralPath $runtimeDirectory -Recurse -Force }
      Move-Item -LiteralPath $extractedDirectory -Destination $runtimeDirectory
      Remove-Item -LiteralPath $temporaryDirectory -Recurse -Force
    } catch {
      if ($temporaryDirectory -and (Test-Path -LiteralPath $temporaryDirectory)) {
        Remove-Item -LiteralPath $temporaryDirectory -Recurse -Force -ErrorAction SilentlyContinue
      }
      [System.Windows.Forms.MessageBox]::Show("No se pudo preparar el runtime portátil de Node.js. Comprueba la conexión a Internet e inténtalo de nuevo.`r`n`r`n$($_.Exception.Message)", 'Stream Station Next') | Out-Null
      exit 1
    }
  }
  $nodePath = $portableNode
}

$shutdownToken = [Guid]::NewGuid().ToString('N')
$serverUrl = "http://127.0.0.1:$Port"
$validDeviceStates = @('connected', 'starting', 'reconnecting', 'error', 'disconnected')
$serverProcess = $null
$ownsServer = $false
$ready = $false
$existingStatus = $null
function Test-NextServerStatus($Status) {
  return (($null -ne $Status) -and
    ($validDeviceStates -contains [string]$Status.state) -and
    ($null -ne $Status.PSObject.Properties['device']))
}
function Test-LocalPortAvailable([int]$CandidatePort) {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $CandidatePort)
  try {
    $listener.Start()
    return $true
  } catch {
    return $false
  } finally {
    $listener.Stop()
  }
}

try {
  $existingStatus = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -TimeoutSec 1
  $ready = Test-NextServerStatus $existingStatus
} catch { }

if (-not $ready) {
  $firstPort = $Port
  $lastStartupError = ''
  $startedServer = $false

  # Recheck for a Next host before each launch attempt. If another process wins
  # the bind between the free-port check and Node's listen(), try the next port.
  for ($candidatePort = $firstPort; $candidatePort -le 4190; $candidatePort++) {
    $candidateUrl = "http://127.0.0.1:$candidatePort"
    try {
      $candidateStatus = Invoke-RestMethod -Uri "$candidateUrl/api/device/status" -TimeoutSec 1
      if (Test-NextServerStatus $candidateStatus) {
        $existingStatus = $candidateStatus
        $serverUrl = $candidateUrl
        $Port = $candidatePort
        $ready = $true
        break
      }
    } catch { }
    if (-not (Test-LocalPortAvailable $candidatePort)) { continue }

    $Port = $candidatePort
    $serverUrl = $candidateUrl
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $nodePath
    $startInfo.Arguments = '"' + $serverScript + '"'
    $startInfo.WorkingDirectory = $projectRoot
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $startInfo.EnvironmentVariables['STREAM_STATION_PORT'] = [string]$Port
    $startInfo.EnvironmentVariables['STREAM_STATION_SHUTDOWN_TOKEN'] = $shutdownToken

    $serverProcess = [System.Diagnostics.Process]::Start($startInfo)
    $serverStdout = $serverProcess.StandardOutput.ReadToEndAsync()
    $serverStderr = $serverProcess.StandardError.ReadToEndAsync()
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    while (-not $ready -and [DateTime]::UtcNow -lt $deadline) {
      if ($serverProcess.HasExited) { break }
      try {
        $startupStatus = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -TimeoutSec 1
        $ready = Test-NextServerStatus $startupStatus
        if (-not $ready) { Start-Sleep -Milliseconds 250 }
      } catch {
        Start-Sleep -Milliseconds 250
      }
    }
    if (-not $ready) {
      try {
        $existingStatus = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -TimeoutSec 1
        $ready = Test-NextServerStatus $existingStatus
        if ($ready) { $ownsServer = $false }
      } catch { }
    }
    if ($ready) {
      if ($serverProcess -and -not $serverProcess.HasExited) { $ownsServer = $true }
      $startedServer = $true
      break
    }

    $serverExited = $serverProcess.HasExited
    if (-not $serverExited) {
      $serverProcess.Kill()
      $null = $serverProcess.WaitForExit(4000)
    }
    $exitCode = if ($serverExited) { [string]$serverProcess.ExitCode } else { 'sin respuesta tras detenerlo' }
    $output = @($serverStdout.GetAwaiter().GetResult(), $serverStderr.GetAwaiter().GetResult()) -join "`r`n"
    if ($output -match 'EADDRINUSE|address already in use') {
      $lastStartupError = "Puerto $Port ocupado durante el inicio.`r`n$output"
      $serverProcess = $null
      continue
    }

    $lastStartupError = "Código de salida: $exitCode`r`nNode: $nodePath`r`nServidor: $serverScript`r`nPuerto: $Port`r`n`r`n$output"
    break
  }

  if (-not $ready) {
    $logDirectory = Join-Path $env:LOCALAPPDATA 'Stream Station Next\logs'
    $null = New-Item -ItemType Directory -Path $logDirectory -Force
    $logPath = Join-Path $logDirectory 'server-startup.log'
    if (-not $lastStartupError) { $lastStartupError = 'No hay un puerto local disponible entre 4174 y 4190.' }
    $logContents = "Fecha: $([DateTime]::Now.ToString('s'))`r`n$lastStartupError"
    [System.IO.File]::WriteAllText($logPath, $logContents, [System.Text.Encoding]::UTF8)
    $message = "No se pudo iniciar el servidor local.`r`nRegistro: $logPath`r`n`r`n$lastStartupError"
    [System.Windows.Forms.MessageBox]::Show($message, 'Stream Station Next') | Out-Null
    exit 1
  }
  if ($ready -and -not $startedServer) { $ownsServer = $false }
}
Write-LauncherLog "Servidor preparado en $serverUrl; propio=$ownsServer; Node=$nodePath"
try {
  $connectHeaders = @{ Origin = $serverUrl }
  $connectResult = Invoke-RestMethod -Uri "$serverUrl/api/device/connect" -Method Post -Headers $connectHeaders -TimeoutSec 4
  Write-LauncherLog "Lector HID solicitado al iniciar la bandeja; estado=$($connectResult.state)."
} catch {
  Write-LauncherLog "No se pudo iniciar el lector HID al abrir la bandeja: $($_.Exception.Message)"
}

$browserCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
)
$appBrowser = $browserCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
$openAppWindow = {
  if ([StreamStationNext.WindowController]::ActivateExistingNextWindow()) { return }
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
$startupItem = New-Object System.Windows.Forms.ToolStripMenuItem('Iniciar con Windows')
$startupItem.CheckOnClick = $true
$startupItem.Checked = Test-Path -LiteralPath $startupShortcutPath -PathType Leaf
$exitItem = New-Object System.Windows.Forms.ToolStripMenuItem($(if ($ownsServer) { 'Salir y detener el host' } else { 'Cerrar bandeja' }))
$null = $menu.Items.Add($statusItem)
$null = $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$null = $menu.Items.Add($openItem)
$null = $menu.Items.Add($startupItem)
$null = $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$null = $menu.Items.Add($exitItem)
$appIconPath = Join-Path $projectRoot 'icons\app\app-icon.ico'
$appTrayIcon = $null
if (Test-Path -LiteralPath $appIconPath -PathType Leaf) {
  try { $appTrayIcon = New-Object System.Drawing.Icon -ArgumentList $appIconPath } catch { }
}
$defaultTrayIcon = if ($appTrayIcon) { $appTrayIcon } else { [System.Drawing.SystemIcons]::Application }
$tray.Icon = $defaultTrayIcon
$tray.Text = 'Stream Station Next · host activo'
$tray.ContextMenuStrip = $menu
$tray.Visible = $true
Write-LauncherLog "Icono de bandeja creado. URL=$serverUrl"

$lastStatsUpdate = [DateTime]::MinValue
$statusTimer = New-Object System.Windows.Forms.Timer
$statusTimer.Interval = 2000
$statusTimer.add_Tick(({
  if ($openRequestEvent.WaitOne(0)) {
    Write-LauncherLog 'La bandeja recibió una solicitud para abrir la ventana.'
    try { & $openAppWindow } catch { Write-LauncherLog "No se pudo reabrir la ventana: $($_.Exception.Message)" }
  }
  if ($ownsServer -and $serverProcess.HasExited) {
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
        $tray.Icon = $defaultTrayIcon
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
        $tray.Icon = $defaultTrayIcon
      }
    }
  } catch {
    $statusItem.Text = 'Host local: sin respuesta'
    $tray.Text = 'Stream Station Next · host sin respuesta'
    $tray.Icon = [System.Drawing.SystemIcons]::Warning
  }
  $pickerStage = 'sondeo'
  $pickerId = ''
  try {
    $picker = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-picker" -TimeoutSec 1
    if ($picker.pending) {
      $pickerStage = 'abrir diálogo'
      $pickerId = [string]$picker.id
      $dialog = New-Object System.Windows.Forms.OpenFileDialog
      $dialog.Title = 'Seleccionar aplicación, archivo o acceso directo'
      $dialog.Filter = 'Aplicaciones, scripts y archivos|*.exe;*.lnk;*.cmd;*.bat;*.ps1;*.*|Todos los archivos|*.*'
      $dialog.CheckFileExists = $true
      $dialog.Multiselect = $false
      $dialog.RestoreDirectory = $true
      $selectedTarget = ''
      $nextWindowHandle = [StreamStationNext.WindowController]::FindExistingNextWindowHandle()
      $dialogOwner = $null
      try {
        if ($nextWindowHandle -ne [IntPtr]::Zero) {
          $dialogOwner = New-Object System.Windows.Forms.NativeWindow
          $dialogOwner.AssignHandle($nextWindowHandle)
          if ($dialog.ShowDialog($dialogOwner) -eq [System.Windows.Forms.DialogResult]::OK) { $selectedTarget = $dialog.FileName }
        } elseif ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
          $selectedTarget = $dialog.FileName
        }
      } finally {
        if ($dialogOwner) { $dialogOwner.ReleaseHandle() }
      }
      $dialog.Dispose()
      $pickerStage = 'entregar resultado'
      $pickerBody = [ordered]@{ id = [string]$picker.id; target = $selectedTarget } | ConvertTo-Json -Compress
      $null = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-picker/result" -Method Post -ContentType 'application/json' -Body $pickerBody -TimeoutSec 4
    }
  } catch {
    if ($pickerId -and $pickerStage -ne 'sondeo') {
      try {
        $releaseBody = [ordered]@{ id = $pickerId } | ConvertTo-Json -Compress
        $null = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-picker/release" -Method Post -ContentType 'application/json' -Body $releaseBody -TimeoutSec 4
      } catch { }
    }
    Write-LauncherLog "Selector de archivos; etapa=$pickerStage; id=$pickerId; error=$($_.Exception.Message)"
  }
  if ($ownsServer -and ([DateTime]::Now - $lastStatsUpdate).TotalSeconds -ge 2) {
    $lastStatsUpdate = [DateTime]::Now
    $gpu = $null
    $down = $null
    $up = $null
    try {
      $engines = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop)
      if ($engines.Count -gt 0) {
        $gpuSum = ($engines | Measure-Object -Property UtilizationPercentage -Sum).Sum
        if ($null -ne $gpuSum) { $gpu = [math]::Min(100, [math]::Max(0, [double]$gpuSum)) }
      }
    } catch { }
    try {
      $adapters = @(Get-CimInstance -ClassName Win32_PerfFormattedData_Tcpip_NetworkInterface -ErrorAction Stop | Where-Object { $_.Name -ne '_Total' })
      if ($adapters.Count -gt 0) {
        $down = [double](($adapters | Measure-Object -Property BytesReceivedPersec -Sum).Sum)
        $up = [double](($adapters | Measure-Object -Property BytesSentPersec -Sum).Sum)
      }
    } catch { }
    try {
      $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
      $body = [ordered]@{ gpu = $gpu; down = $down; up = $up } | ConvertTo-Json -Compress
      $null = Invoke-RestMethod -Uri "$serverUrl/api/system/stats/provider" -Method Post -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 2
    } catch { Write-LauncherLog "No se pudieron publicar las métricas del host: $($_.Exception.Message)" }
  }
}).GetNewClosure())
$statusTimer.Start()

$openItem.add_Click($openAppWindow)
$startupItem.add_Click(({
  try {
    Set-NextStartupShortcut -Enabled $startupItem.Checked
    $startupItem.Checked = Test-Path -LiteralPath $startupShortcutPath -PathType Leaf
    Write-LauncherLog "Inicio con Windows cambiado a $($startupItem.Checked)."
  } catch {
    $startupItem.Checked = Test-Path -LiteralPath $startupShortcutPath -PathType Leaf
    Write-LauncherLog "No se pudo actualizar el inicio de Windows: $($_.Exception.Message)"
    try { [System.Windows.Forms.MessageBox]::Show("No se pudo cambiar el inicio automático de Stream Station Next.`r`n`r`n$($_.Exception.Message)", 'Stream Station Next') | Out-Null } catch { }
  }
}).GetNewClosure())
$tray.add_DoubleClick($openAppWindow)
$exitItem.add_Click({ [System.Windows.Forms.Application]::Exit() })
$tray.BalloonTipTitle = 'Stream Station Next'
$tray.BalloonTipText = if ($ownsServer) { 'El host local está activo. Cerrar la ventana del navegador no desconecta el SS-550.' } else { 'Se reutilizó un host local activo. Cerrar esta bandeja no detiene ese host.' }
$tray.ShowBalloonTip(1800)
$null = [StreamStationNext.WindowController]::CloseNextWindows(2500)
& $openAppWindow

try {
  [System.Windows.Forms.Application]::Run()
} finally {
  Write-LauncherLog 'Bucle de bandeja cerrado; limpiando host y ventanas.'
  $null = [StreamStationNext.WindowController]::CloseNextWindows(3000)
  try {
    $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
    if ($ownsServer) { $null = Invoke-RestMethod -Uri "$serverUrl/api/shutdown" -Method Post -Headers $headers -TimeoutSec 4 }
  } catch { }
  if ($ownsServer -and -not $serverProcess.HasExited) {
    $serverProcess.WaitForExit(4000) | Out-Null
    if (-not $serverProcess.HasExited) { $serverProcess.Kill() }
  }
  $tray.Visible = $false
  $statusTimer.Stop()
  $statusTimer.Dispose()
  $openRequestEvent.Dispose()
  $tray.Dispose()
  if ($appTrayIcon) { $appTrayIcon.Dispose() }
  $menu.Dispose()
  if ($ownsTrayMutex) { $trayMutex.ReleaseMutex() }
  $trayMutex.Dispose()
}

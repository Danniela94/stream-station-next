#requires -version 5.1
<#
  Windows tray host. The desktop window is a client; the Node server and
  native SS-550 reader remain alive when that window is closed.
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
  try { if ($launcherSplash -and -not $launcherSplash.IsDisposed) { $launcherSplash.Close(); $launcherSplash.Dispose() } } catch { }
  try { [System.Windows.Forms.MessageBox]::Show("Stream Station Next no pudo completar el inicio.`r`n`r`n$details`r`n`r`nRegistro: $env:LOCALAPPDATA\Stream Station Next\logs\launcher.log", 'Stream Station Next') | Out-Null } catch { }
  break
}
$launcherStartedAt = [DateTime]::UtcNow
Write-LauncherLog "Inicio solicitado. Script=$PSCommandPath; PID=$PID; Puerto=$Port"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$windowControllerSource = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace StreamStationNext {
  public static class WindowController {
    private const int SwRestore = 9;
    private const uint WmClose = 0x0010;
    private delegate bool EnumWindowsProc(IntPtr window, IntPtr parameter);

    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr parameter);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, System.Text.StringBuilder text, int maxCount);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr window);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr insertAfter, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern void SwitchToThisWindow(IntPtr window, bool altTab);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint attach, uint attachTo, bool attachInput);
    [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int processId);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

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

    public static string[] GetForegroundApplicationInfo() {
      var window = GetForegroundWindow();
      var title = new System.Text.StringBuilder(512);
      if (window != IntPtr.Zero) GetWindowText(window, title, title.Capacity);
      var isNextWindow = title.ToString().IndexOf("Stream Station Next", StringComparison.OrdinalIgnoreCase) >= 0;
      uint processId;
      GetWindowThreadProcessId(window, out processId);
      var target = "";
      if (processId > 0) {
        try {
          using (var process = Process.GetProcessById((int)processId)) {
            target = process.MainModule == null ? "" : process.MainModule.FileName;
          }
        } catch { }
      }
      return new[] { target, isNextWindow ? "true" : "false" };
    }

    public static bool HasExited(string target) {
      // A background window still owns its profile. Wait for the last instance
      // of this exact executable, not just a foreground change or a PID change.
      var name = System.IO.Path.GetFileNameWithoutExtension(target);
      if (String.IsNullOrWhiteSpace(name)) return false;
      var candidates = Process.GetProcessesByName(name);
      try {
        foreach (var process in candidates) {
          try {
            if (process.HasExited) continue;
            var module = process.MainModule;
            if (module == null || String.Equals(module.FileName, target, StringComparison.OrdinalIgnoreCase)) return false;
          } catch (System.ComponentModel.Win32Exception) {
            return false; // Access denied is not evidence of an exit.
          } catch (InvalidOperationException) {
            if (!process.HasExited) return false;
          }
        }
        return true;
      } finally {
        foreach (var process in candidates) process.Dispose();
      }
    }

    public static bool ActivateProcessWindow(int processId) {
      if (processId <= 0) return false;
      var target = IntPtr.Zero;
      EnumWindows(delegate(IntPtr window, IntPtr parameter) {
        if (!IsWindowVisible(window)) return true;
        uint ownerProcessId;
        GetWindowThreadProcessId(window, out ownerProcessId);
        if (ownerProcessId != (uint)processId) return true;
        target = window;
        return false;
      }, IntPtr.Zero);
      if (target == IntPtr.Zero) return false;

      var foreground = GetForegroundWindow();
      uint ignored;
      var foregroundThread = foreground == IntPtr.Zero ? 0 : GetWindowThreadProcessId(foreground, out ignored);
      var targetThread = GetWindowThreadProcessId(target, out ignored);
      var currentThread = GetCurrentThreadId();
      var attachedForeground = false;
      var attachedTarget = false;
      try {
        if (foregroundThread != 0 && foregroundThread != currentThread) attachedForeground = AttachThreadInput(currentThread, foregroundThread, true);
        if (targetThread != 0 && targetThread != currentThread) attachedTarget = AttachThreadInput(currentThread, targetThread, true);
        AllowSetForegroundWindow(processId);
        ShowWindow(target, SwRestore);
        BringWindowToTop(target);
        SetWindowPos(target, new IntPtr(-1), 0, 0, 0, 0, 0x43);
        SetWindowPos(target, new IntPtr(-2), 0, 0, 0, 0, 0x43);
        SwitchToThisWindow(target, true);
        SetForegroundWindow(target);
        return GetForegroundWindow() == target;
      } finally {
        if (attachedTarget) AttachThreadInput(currentThread, targetThread, false);
        if (attachedForeground) AttachThreadInput(currentThread, foregroundThread, false);
      }
    }

    public static bool ActivateProcessWindowByName(string processName) {
      if (String.IsNullOrWhiteSpace(processName)) return false;
      try {
        foreach (var process in Process.GetProcessesByName(processName)) {
          using (process) {
            if (ActivateProcessWindow(process.Id)) return true;
          }
        }
      } catch { }
      return false;
    }

    public static void CloseNextWindows() {
      foreach (var window in FindNextWindows()) PostMessage(window, WmClose, IntPtr.Zero, IntPtr.Zero);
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

$launcherSplash = New-Object System.Windows.Forms.Form
$launcherSplash.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$launcherSplash.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$launcherSplash.ClientSize = New-Object System.Drawing.Size(430, 170)
$launcherSplash.BackColor = [System.Drawing.Color]::FromArgb(12, 17, 26)
$launcherSplash.TopMost = $true
$launcherSplash.ShowInTaskbar = $false
$launcherSplash.ControlBox = $false
$splashAccent = New-Object System.Windows.Forms.Panel
$splashAccent.Location = New-Object System.Drawing.Point(0, 0)
$splashAccent.Size = New-Object System.Drawing.Size(430, 3)
$splashAccent.BackColor = [System.Drawing.Color]::FromArgb(65, 205, 195)
$launcherSplash.Controls.Add($splashAccent)
$splashBrand = New-Object System.Windows.Forms.Label
$splashBrand.Location = New-Object System.Drawing.Point(30, 25)
$splashBrand.Size = New-Object System.Drawing.Size(370, 27)
$splashBrand.Text = 'Stream Station Next'
$splashBrand.ForeColor = [System.Drawing.Color]::FromArgb(235, 242, 250)
$splashBrand.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 15)
$launcherSplash.Controls.Add($splashBrand)
$splashStatus = New-Object System.Windows.Forms.Label
$splashStatus.Location = New-Object System.Drawing.Point(31, 67)
$splashStatus.Size = New-Object System.Drawing.Size(370, 22)
$splashStatus.Text = 'Preparando el inicio…'
$splashStatus.ForeColor = [System.Drawing.Color]::FromArgb(170, 184, 202)
$splashStatus.Font = New-Object System.Drawing.Font('Segoe UI', 9)
$launcherSplash.Controls.Add($splashStatus)
$splashTrack = New-Object System.Windows.Forms.Panel
$splashTrack.Location = New-Object System.Drawing.Point(31, 105)
$splashTrack.Size = New-Object System.Drawing.Size(368, 7)
$splashTrack.BackColor = [System.Drawing.Color]::FromArgb(38, 51, 67)
$launcherSplash.Controls.Add($splashTrack)
$splashFill = New-Object System.Windows.Forms.Panel
$splashFill.Location = New-Object System.Drawing.Point(0, 0)
$splashFill.Size = New-Object System.Drawing.Size(18, 7)
$splashFill.BackColor = [System.Drawing.Color]::FromArgb(65, 205, 195)
$splashTrack.Controls.Add($splashFill)
$splashHint = New-Object System.Windows.Forms.Label
$splashHint.Location = New-Object System.Drawing.Point(31, 123)
$splashHint.Size = New-Object System.Drawing.Size(368, 19)
$splashHint.Text = 'La ventana se abrirá automáticamente.'
$splashHint.ForeColor = [System.Drawing.Color]::FromArgb(109, 128, 151)
$splashHint.Font = New-Object System.Drawing.Font('Segoe UI', 8)
$launcherSplash.Controls.Add($splashHint)
$launcherSplash.Show()
$launcherSplash.Refresh()
[System.Windows.Forms.Application]::DoEvents()

function Update-LauncherSplash([int]$Percent, [string]$Message) {
  if (-not $launcherSplash -or $launcherSplash.IsDisposed) { return }
  $value = [Math]::Max(5, [Math]::Min(100, $Percent))
  $splashStatus.Text = $Message
  $splashFill.Width = [Math]::Max(18, [int](368 * $value / 100))
  [System.Windows.Forms.Application]::DoEvents()
}

function Close-LauncherSplash {
  if (-not $launcherSplash -or $launcherSplash.IsDisposed) { return }
  $launcherSplash.Close()
  $launcherSplash.Dispose()
}

$projectRoot = Split-Path -Parent $PSScriptRoot
$electronApp = Join-Path (Split-Path (Split-Path $projectRoot -Parent) -Parent) 'Stream Station Next.exe'
if (-not (Test-Path -LiteralPath $electronApp -PathType Leaf)) { $electronApp = $null }
$appIconPath = Join-Path $projectRoot 'icons\app\app-icon.ico'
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
    if ($electronApp) {
      $shortcut.TargetPath = $electronApp
      $shortcut.Arguments = ''
      $shortcut.WorkingDirectory = Split-Path $electronApp -Parent
    } else {
      $shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
      $shortcut.Arguments = '"' + $startupScriptPath + '"'
      $shortcut.WorkingDirectory = $PSScriptRoot
    }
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

# Upgrade an existing legacy startup shortcut from the VBS launcher to the
# packaged app executable so Windows logon no longer starts the old browser flow.
if ($electronApp -and (Test-Path -LiteralPath $startupShortcutPath -PathType Leaf)) {
  try { Set-NextStartupShortcut $true } catch { Write-LauncherLog "No se pudo migrar el acceso de inicio de Windows: $($_.Exception.Message)" }
}

$serverScript = Join-Path $projectRoot 'server.mjs'
$nodePath = $null
Update-LauncherSplash 12 'Buscando Node.js para el host local…'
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
      Update-LauncherSplash 14 'Preparando el runtime de Node.js…'
      $null = New-Item -ItemType Directory -Path $runtimeRoot -Force
      $temporaryDirectory = Join-Path $runtimeRoot ('.download-' + [Guid]::NewGuid().ToString('N'))
      $null = New-Item -ItemType Directory -Path $temporaryDirectory -Force
      $archivePath = Join-Path $temporaryDirectory $nodeArchiveName
      $archiveUrl = "https://nodejs.org/dist/$nodeVersion/$nodeArchiveName"
      $checksumsUrl = "https://nodejs.org/dist/$nodeVersion/SHASUMS256.txt"

      Close-LauncherSplash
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
Write-LauncherLog "Runtime Node resuelto en $([int]([DateTime]::UtcNow - $launcherStartedAt).TotalMilliseconds) ms; ruta=$nodePath"

$shutdownToken = [Guid]::NewGuid().ToString('N')
Update-LauncherSplash 25 'Comprobando la conexión con el SS-550…'
$stopHostOnExit = $false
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
function Get-ListeningPortsInRange([int]$FirstPort, [int]$LastPort) {
  $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
  return @($listeners | Where-Object { $_.Port -ge $FirstPort -and $_.Port -le $LastPort } | ForEach-Object { [int]$_.Port } | Select-Object -Unique)
}
function Stop-VerifiedNextHost([string]$Url, [int]$CandidatePort) {
  Update-LauncherSplash 30 'Reiniciando el host local…'
  Write-LauncherLog "Se encontró un host Next sin propietario de bandeja; reiniciando para cargar esta versión. URL=$Url"
  try {
    $headers = @{ Origin = $Url }
    $null = Invoke-RestMethod -Uri "$Url/api/device/disconnect" -Method Post -Headers $headers -TimeoutSec 5
  } catch { Write-LauncherLog "No se pudo soltar el lector HID antes del reinicio: $($_.Exception.Message)" }
  try {
    $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
    $null = Invoke-RestMethod -Uri "$Url/api/shutdown" -Method Post -Headers $headers -TimeoutSec 5
  } catch { }

  $deadline = [DateTime]::UtcNow.AddSeconds(5)
  while (-not (Test-LocalPortAvailable $CandidatePort) -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 200 }
  if (-not (Test-LocalPortAvailable $CandidatePort)) {
    # An earlier launcher may have an unknown shutdown token. The API status
    # verified this listener as Next, so stop only its port-owning process.
    try {
      $listener = Get-NetTCPConnection -State Listen -LocalPort $CandidatePort -ErrorAction Stop | Select-Object -First 1
      if ($listener -and $listener.OwningProcess -ne $PID) {
        Stop-Process -Id $listener.OwningProcess -Force -ErrorAction Stop
        Write-LauncherLog "Se detuvo el host Next obsoleto; PID=$($listener.OwningProcess)."
      }
    } catch { Write-LauncherLog "No se pudo detener el host Next anterior: $($_.Exception.Message)" }
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    while (-not (Test-LocalPortAvailable $CandidatePort) -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 200 }
  }
  if (-not (Test-LocalPortAvailable $CandidatePort)) {
    $stillRunning = $false
    try {
      $remainingStatus = Invoke-RestMethod -Uri "$Url/api/device/status" -TimeoutSec 1
      $stillRunning = Test-NextServerStatus $remainingStatus
    } catch { }
    if ($stillRunning) { throw "El host anterior sigue ocupando el puerto $CandidatePort; no se inició una segunda instancia." }
    Write-LauncherLog "El puerto $CandidatePort aún no se puede enlazar, pero el host anterior ya no responde; se buscará el siguiente puerto libre."
  }
}

try {
  $existingStatus = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -TimeoutSec 1
  $ready = Test-NextServerStatus $existingStatus
} catch { }

if ($ready) {
  Stop-VerifiedNextHost -Url $serverUrl -CandidatePort $Port
  $ready = $false
  $existingStatus = $null
}

if (-not $ready) {
  Update-LauncherSplash 38 'Iniciando el servidor local…'
  $firstPort = $Port
  $lastStartupError = ''
  $startedServer = $false

  # Search the whole application port range before binding the first free one;
  # stale hosts can have moved to a higher port during an earlier restart.
  $listeningPorts = $null
  $portEnumerationStartedAt = [DateTime]::UtcNow
  try {
    $listeningPorts = Get-ListeningPortsInRange $firstPort 4190
    Write-LauncherLog "Puertos ocupados del rango local enumerados en $([int]([DateTime]::UtcNow - $portEnumerationStartedAt).TotalMilliseconds) ms."
  } catch {
    Write-LauncherLog "No se pudo enumerar puertos locales; se comprobarán individualmente: $($_.Exception.Message)"
  }
  for ($candidatePort = $firstPort; $candidatePort -le 4190; $candidatePort++) {
    # A listener snapshot avoids binding every unused port during a normal start.
    if ($null -ne $listeningPorts) {
      if ($listeningPorts -notcontains $candidatePort) { continue }
    } elseif (Test-LocalPortAvailable $candidatePort) { continue }
    $candidateUrl = "http://127.0.0.1:$candidatePort"
    $candidateIsNext = $false
    try {
      $candidateStatus = Invoke-RestMethod -Uri "$candidateUrl/api/device/status" -TimeoutSec 1
      $candidateIsNext = Test-NextServerStatus $candidateStatus
    } catch { }
    if ($candidateIsNext) {
      $serverUrl = $candidateUrl
      $Port = $candidatePort
      Stop-VerifiedNextHost -Url $serverUrl -CandidatePort $Port
    }
  }

  # Recheck for a Next host before each launch attempt. If another process wins
  # the bind between the free-port check and Node's listen(), try the next port.
  for ($candidatePort = $firstPort; $candidatePort -le 4190; $candidatePort++) {
    $candidateUrl = "http://127.0.0.1:$candidatePort"
    $portAvailable = Test-LocalPortAvailable $candidatePort
    $candidateIsNext = $false
    if (-not $portAvailable) {
      try {
        $candidateStatus = Invoke-RestMethod -Uri "$candidateUrl/api/device/status" -TimeoutSec 1
        $candidateIsNext = Test-NextServerStatus $candidateStatus
      } catch { }
    }
    if ($candidateIsNext) {
      $serverUrl = $candidateUrl
      $Port = $candidatePort
      Stop-VerifiedNextHost -Url $serverUrl -CandidatePort $Port
      $portAvailable = Test-LocalPortAvailable $candidatePort
    }
    if (-not $portAvailable) { continue }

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
    $startInfo.StandardOutputEncoding = [Text.Encoding]::UTF8
    $startInfo.StandardErrorEncoding = [Text.Encoding]::UTF8
    $startInfo.EnvironmentVariables['STREAM_STATION_PORT'] = [string]$Port
    $startInfo.EnvironmentVariables['STREAM_STATION_SHUTDOWN_TOKEN'] = $shutdownToken

    $serverProcess = [System.Diagnostics.Process]::Start($startInfo)
    $serverStdout = $serverProcess.StandardOutput.ReadToEndAsync()
    $serverStderr = $serverProcess.StandardError.ReadToEndAsync()
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    while (-not $ready -and [DateTime]::UtcNow -lt $deadline) {
      [System.Windows.Forms.Application]::DoEvents()
      if ($serverProcess.HasExited) { break }
      try {
        $startupStatus = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -TimeoutSec 1
        $ready = Test-NextServerStatus $startupStatus
        if ($ready) { Update-LauncherSplash 70 'Servidor local listo.' }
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
    Close-LauncherSplash
    [System.Windows.Forms.MessageBox]::Show($message, 'Stream Station Next') | Out-Null
    exit 1
  }
  if ($ready -and -not $startedServer) { $ownsServer = $false }
}
Write-LauncherLog "Servidor preparado en $serverUrl; propio=$ownsServer; Node=$nodePath"
Write-LauncherLog "Servidor disponible en $([int]([DateTime]::UtcNow - $launcherStartedAt).TotalMilliseconds) ms desde el inicio del launcher."
Update-LauncherSplash 76 'Conectando con el SS-550…'
$browserCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
)
$appBrowser = $browserCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
$backgroundRendererProfile = Join-Path $env:LOCALAPPDATA 'Stream Station Next\background-renderer'
$backgroundRendererGraceUntil = [DateTime]::UtcNow.AddSeconds(15)
$backgroundRendererNextAttemptAt = [DateTime]::MinValue
$backgroundRendererProcess = $null
function Get-BackgroundRendererProcesses {
  if (-not $appBrowser -or -not (Test-Path -LiteralPath $backgroundRendererProfile)) { return @() }
  try {
    $allBrowserProcesses = @(Get-CimInstance -ClassName Win32_Process -Filter "Name = 'msedge.exe'" -ErrorAction Stop)
    $roots = @($allBrowserProcesses | Where-Object {
      [string]$_.CommandLine -and $_.CommandLine.IndexOf($backgroundRendererProfile, [StringComparison]::OrdinalIgnoreCase) -ge 0
    })
    if (-not $roots.Count) { return @() }
    $processIds = New-Object 'System.Collections.Generic.HashSet[int]'
    foreach ($rootProcess in $roots) { [void]$processIds.Add([int]$rootProcess.ProcessId) }
    $changed = $true
    while ($changed) {
      $changed = $false
      foreach ($candidate in $allBrowserProcesses) {
        if ($processIds.Contains([int]$candidate.ParentProcessId) -and $processIds.Add([int]$candidate.ProcessId)) { $changed = $true }
      }
    }
    return @($allBrowserProcesses | Where-Object { $processIds.Contains([int]$_.ProcessId) })
  } catch {
    Write-LauncherLog "No se pudo enumerar el renderizador en segundo plano: $($_.Exception.Message)"
    return @()
  }
}
function Stop-BackgroundRenderer {
  if (-not $script:backgroundRendererProcess) { return }
  $processes = @(Get-BackgroundRendererProcesses)
  if ($processes.Count) {
    $processIds = @($processes | ForEach-Object { [int]$_.ProcessId } | Select-Object -Unique)
    foreach ($processId in $processIds) {
      try { Stop-Process -Id $processId -Force -ErrorAction Stop } catch { }
    }
    Write-LauncherLog "Renderizador oculto detenido; procesos=$($processIds.Count)."
  } elseif ($script:backgroundRendererProcess) {
    try {
      $script:backgroundRendererProcess.Refresh()
      if (-not $script:backgroundRendererProcess.HasExited) { $script:backgroundRendererProcess.Kill() }
    } catch { }
  }
  $script:backgroundRendererProcess = $null
}
function Start-BackgroundRenderer {
  if ($electronApp -or -not $ownsServer -or -not $appBrowser -or [DateTime]::UtcNow -lt $script:backgroundRendererNextAttemptAt) { return }
  if ($script:backgroundRendererProcess) {
    try {
      $script:backgroundRendererProcess.Refresh()
      if (-not $script:backgroundRendererProcess.HasExited) { return }
    } catch { }
  }
  $existingProcesses = @(Get-BackgroundRendererProcesses)
  if ($existingProcesses.Count) { return }
  $script:backgroundRendererNextAttemptAt = [DateTime]::UtcNow.AddSeconds(15)
  try {
    $backgroundArguments = @(
      '--headless=new',
      '--disable-gpu',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--no-first-run',
      '--no-default-browser-check',
      "--user-data-dir=`"$backgroundRendererProfile`"",
      "--app=$serverUrl"
    )
    $script:backgroundRendererProcess = Start-Process -FilePath $appBrowser -ArgumentList $backgroundArguments -WindowStyle Hidden -PassThru -ErrorAction Stop
    Write-LauncherLog "Renderizador oculto iniciado para mantener el SS-550 actualizado. PID=$($script:backgroundRendererProcess.Id)."
  } catch {
    Write-LauncherLog "No se pudo iniciar el renderizador oculto: $($_.Exception.Message)"
  }
}
$openAppWindow = {
  Stop-BackgroundRenderer
  $script:backgroundRendererGraceUntil = [DateTime]::UtcNow.AddSeconds(15)
  if ([StreamStationNext.WindowController]::ActivateExistingNextWindow()) { return }
  if ($electronApp) {
    Start-Process -FilePath $electronApp -ArgumentList @("--stream-station-url=$serverUrl") -WorkingDirectory (Split-Path $electronApp -Parent)
  } elseif ($appBrowser) {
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
$exitItem = New-Object System.Windows.Forms.ToolStripMenuItem('Salir y detener el host')
$null = $menu.Items.Add($statusItem)
$null = $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$null = $menu.Items.Add($openItem)
$null = $menu.Items.Add($startupItem)
$null = $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$null = $menu.Items.Add($exitItem)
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
$lastStatsDiagnosticAt = [DateTime]::MinValue
$lastStatsDemandDiagnosticAt = [DateTime]::MinValue
$lastPublishedForegroundKey = $null
$lastForegroundDiagnosticAt = [DateTime]::MinValue
$lastNetworkTotals = $null
$lastNetworkSampleAt = [DateTime]::UtcNow
$trayStartupState = @{
  ApplicationsPublished = $false
  LastApplicationPublishAttempt = [DateTime]::MinValue
}
$pendingDesktopForeground = New-Object System.Collections.ArrayList
$lastDesktopLaunchDiagnosticAt = [DateTime]::MinValue

function Start-DesktopActionTarget([string]$Target) {
  if ($Target -match '^ssnext-appx:(?<AppId>[A-Za-z0-9._!+-]{1,240})$') {
    $explorerPath = Join-Path $env:SystemRoot 'explorer.exe'
    $process = Start-Process -FilePath $explorerPath -ArgumentList ('shell:AppsFolder\' + $Matches.AppId) -PassThru -ErrorAction Stop
    return [pscustomobject]@{ Process = $process; ProcessName = ''; Target = $Target }
  }
  if ($Target -match '^https?://') {
    $process = Start-Process -FilePath $Target -PassThru -ErrorAction Stop
    return [pscustomobject]@{ Process = $process; ProcessName = ''; Target = $Target }
  }

  $launchPath = $Target.Trim().Trim([char]34, [char]39)
  $launchArguments = ''
  $workingDirectory = Split-Path -Parent $launchPath
  if ([IO.Path]::GetExtension($launchPath) -ieq '.lnk') {
    $shortcutShell = New-Object -ComObject WScript.Shell
    $shortcut = $null
    try {
      $shortcut = $shortcutShell.CreateShortcut($launchPath)
      if (-not $shortcut.TargetPath) { throw 'shortcut_target_missing' }
      $launchPath = [string]$shortcut.TargetPath
      $launchArguments = [string]$shortcut.Arguments
      if ($shortcut.WorkingDirectory) { $workingDirectory = [string]$shortcut.WorkingDirectory }
    } finally {
      if ($shortcut) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shortcut) }
      if ($shortcutShell) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shortcutShell) }
    }
  }
  if ([IO.Path]::GetExtension($launchPath) -ieq '.ps1') {
    $powerShellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $arguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "' + $launchPath + '"'
    if ($launchArguments) { $arguments += ' ' + $launchArguments }
    $process = Start-Process -FilePath $powerShellPath -ArgumentList $arguments -WorkingDirectory $workingDirectory -PassThru -ErrorAction Stop
    return [pscustomobject]@{ Process = $process; ProcessName = ''; Target = $launchPath }
  }
  if ($launchArguments) {
    $process = Start-Process -FilePath $launchPath -ArgumentList $launchArguments -WorkingDirectory $workingDirectory -PassThru -ErrorAction Stop
  } else {
    $process = Start-Process -FilePath $launchPath -WorkingDirectory $workingDirectory -PassThru -ErrorAction Stop
  }
  $processName = if ([IO.Path]::GetExtension($launchPath) -ieq '.exe') { [IO.Path]::GetFileNameWithoutExtension($launchPath) } else { '' }
  return [pscustomobject]@{ Process = $process; ProcessName = $processName; Target = $launchPath }
}

$desktopActionTimer = New-Object System.Windows.Forms.Timer
$desktopActionTimer.Interval = 250
$desktopActionTimer.add_Tick(({
  if (-not $ownsServer -or $serverProcess.HasExited) { return }
  $now = [DateTime]::UtcNow
  for ($index = $pendingDesktopForeground.Count - 1; $index -ge 0; $index--) {
    $pending = $pendingDesktopForeground[$index]
    if ($now -ge $pending.ExpiresAt -or [StreamStationNext.WindowController]::ActivateProcessWindowByName([string]$pending.ProcessName)) {
      $pendingDesktopForeground.RemoveAt($index)
    }
  }
  $launchId = ''
  $launchStarted = $false
  try {
    $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
    $request = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-launch/next" -Headers $headers -TimeoutSec 1
    if (-not $request.pending) { return }
    $launchId = [string]$request.id
    $started = Start-DesktopActionTarget ([string]$request.target)
    $launchStarted = $true
    if ($started.ProcessName) {
      $null = $pendingDesktopForeground.Add([pscustomobject]@{
        ProcessName = [string]$started.ProcessName
        ExpiresAt = [DateTime]::UtcNow.AddSeconds(12)
      })
    }
    $resultBody = [ordered]@{ id = $launchId; ok = $true } | ConvertTo-Json -Compress
    $null = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-launch/result" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $resultBody -TimeoutSec 2
  } catch {
    if ($launchId) {
      try {
        $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
        if ($launchStarted) {
          $successBody = [ordered]@{ id = $launchId; ok = $true } | ConvertTo-Json -Compress
          $null = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-launch/result" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $successBody -TimeoutSec 2
        } else {
          $failureBody = [ordered]@{ id = $launchId; ok = $false; code = 'windows_start_failed'; detail = [string]$_.Exception.Message } | ConvertTo-Json -Compress
          $null = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-launch/result" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $failureBody -TimeoutSec 2
        }
      } catch { }
    } elseif (([DateTime]::UtcNow - $lastDesktopLaunchDiagnosticAt).TotalSeconds -ge 30) {
      $lastDesktopLaunchDiagnosticAt = [DateTime]::UtcNow
      Write-LauncherLog "No se pudo consultar la cola de aperturas: $($_.Exception.Message)"
    }
  }
}).GetNewClosure())
$desktopActionTimer.Start()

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
  if ([StreamStationNext.WindowController]::FindExistingNextWindowHandle() -ne [IntPtr]::Zero) {
    Stop-BackgroundRenderer
  } elseif ($ownsServer -and [DateTime]::UtcNow -ge $backgroundRendererGraceUntil) {
    Start-BackgroundRenderer
  }
  $watchedApplications = @()
  try {
    $statusHeaders = @{}
    if ($ownsServer) { $statusHeaders['x-stream-station-shutdown'] = $shutdownToken }
    $status = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -Headers $statusHeaders -TimeoutSec 1
    $watchedApplications = @($status.watchedApplications)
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
  if ($ownsServer) {
    try {
      $foregroundInfo = [StreamStationNext.WindowController]::GetForegroundApplicationInfo()
      $foregroundTarget = [string]$foregroundInfo[0]
      $foregroundIsNext = [string]$foregroundInfo[1] -eq 'true'
      $closedApplications = @(foreach ($target in $watchedApplications) {
        if ($target -and $target -ine $foregroundTarget -and [StreamStationNext.WindowController]::HasExited($target)) {
          [string]$target
        }
      })
      $foregroundKey = $foregroundTarget.ToLowerInvariant() + '|' + [string]$foregroundIsNext + '|' + ($closedApplications -join '|')
      if ($foregroundKey -ne $lastPublishedForegroundKey) {
        $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
        $body = [ordered]@{ target = $foregroundTarget; isNextWindow = $foregroundIsNext; closedApplications = $closedApplications } | ConvertTo-Json -Compress
        $null = Invoke-RestMethod -Uri "$serverUrl/api/system/foreground-app/provider" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $body -TimeoutSec 2
        $lastPublishedForegroundKey = $foregroundKey
      }
    } catch {
      if (([DateTime]::UtcNow - $lastForegroundDiagnosticAt).TotalSeconds -ge 30) {
        $lastForegroundDiagnosticAt = [DateTime]::UtcNow
        Write-LauncherLog "No se pudo publicar la aplicación activa: $($_.Exception.Message)"
      }
    }
  }
  $pickerStage = 'sondeo'
  $pickerId = ''
  try {
    $picker = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-picker" -TimeoutSec 1
    if ($picker.pending) {
      $pickerStage = 'abrir diálogo'
      $pickerId = [string]$picker.id
      if ($picker.kind -eq 'folder') {
        $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
        $dialog.Description = 'Seleccionar carpeta local'
        $dialog.ShowNewFolderButton = $false
      } else {
        $dialog = New-Object System.Windows.Forms.OpenFileDialog
        $dialog.Title = 'Seleccionar aplicación, archivo o acceso directo'
        $dialog.Filter = 'Aplicaciones, scripts y archivos|*.exe;*.lnk;*.cmd;*.bat;*.ps1;*.*|Todos los archivos|*.*'
        $dialog.CheckFileExists = $true
        $dialog.Multiselect = $false
        $dialog.RestoreDirectory = $true
      }
      $selectedTarget = ''
      $nextWindowHandle = [StreamStationNext.WindowController]::FindExistingNextWindowHandle()
      $dialogOwner = $null
      try {
        $dialogResult = [System.Windows.Forms.DialogResult]::Cancel
        if ($nextWindowHandle -ne [IntPtr]::Zero) {
          $dialogOwner = New-Object System.Windows.Forms.NativeWindow
          $dialogOwner.AssignHandle($nextWindowHandle)
          $dialogResult = $dialog.ShowDialog($dialogOwner)
        } elseif ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
          $dialogResult = [System.Windows.Forms.DialogResult]::OK
        }
        if ($dialogResult -eq [System.Windows.Forms.DialogResult]::OK) {
          $selectedTarget = if ($picker.kind -eq 'folder') { $dialog.SelectedPath } else { $dialog.FileName }
        }
      } finally {
        if ($dialogOwner) { $dialogOwner.ReleaseHandle() }
      }
      $dialog.Dispose()
      $pickerStage = 'entregar resultado'
      $pickerBody = [ordered]@{ id = [string]$picker.id; target = $selectedTarget } | ConvertTo-Json -Compress
      $null = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-picker/result" -Method Post -ContentType 'application/json; charset=utf-8' -Body $pickerBody -TimeoutSec 4
    }
  } catch {
    if ($pickerId -and $pickerStage -ne 'sondeo') {
      try {
        $releaseBody = [ordered]@{ id = $pickerId } | ConvertTo-Json -Compress
        $null = Invoke-RestMethod -Uri "$serverUrl/api/internal/desktop-picker/release" -Method Post -ContentType 'application/json; charset=utf-8' -Body $releaseBody -TimeoutSec 4
      } catch { }
    }
    Write-LauncherLog "Selector de archivos; etapa=$pickerStage; id=$pickerId; error=$($_.Exception.Message)"
  }
  $requestedProviderMetrics = @()
  $statsRefreshIntervalMs = 2000
  if ($ownsServer) {
    try {
      $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
      $demand = Invoke-RestMethod -Uri "$serverUrl/api/system/stats/demand" -Headers $headers -TimeoutSec 1
      $requestedProviderMetrics = @($demand.metrics)
      $requestedInterval = [int]$demand.intervalMs
      if ($requestedInterval -in @(1000, 2000, 5000)) { $statsRefreshIntervalMs = [math]::Max(2000, $requestedInterval) }
    } catch {
      if (([DateTime]::Now - $lastStatsDemandDiagnosticAt).TotalSeconds -ge 30) {
        $lastStatsDemandDiagnosticAt = [DateTime]::Now
        Write-LauncherLog "No se pudo consultar qué métricas necesita la página: $($_.Exception.Message)"
      }
    }
  }
  $needsGpu = $requestedProviderMetrics -contains 'gpu'
  $needsNetwork = $requestedProviderMetrics -contains 'net'
  if ($ownsServer -and ($needsGpu -or $needsNetwork) -and ([DateTime]::Now - $lastStatsUpdate).TotalMilliseconds -ge $statsRefreshIntervalMs) {
    $lastStatsUpdate = [DateTime]::Now
    $gpu = $null
    $down = $null
    $up = $null
    if ($needsGpu) {
      try {
        $engines = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop)
        if ($engines.Count -gt 0) {
          $gpuSum = ($engines | Measure-Object -Property UtilizationPercentage -Sum).Sum
          if ($null -ne $gpuSum) { $gpu = [math]::Min(100, [math]::Max(0, [double]$gpuSum)) }
        }
      } catch { }
      if ($null -eq $gpu) {
        try {
          $gpuCounters = @(Get-Counter -Counter '\GPU Engine(*)\Utilization Percentage' -ErrorAction Stop | ForEach-Object { $_.CounterSamples } | Where-Object { $_.CookedValue -ge 0 })
          if ($gpuCounters.Count -gt 0) { $gpu = [math]::Min(100, [math]::Max(0, [double](($gpuCounters | Measure-Object -Property CookedValue -Sum).Sum))) }
        } catch { }
      }
    }
    if ($needsNetwork) {
      try {
        $adapters = @(Get-CimInstance -ClassName Win32_PerfFormattedData_Tcpip_NetworkInterface -ErrorAction Stop | Where-Object { $_.Name -ne '_Total' })
        if ($adapters.Count -gt 0) {
          $down = [double](($adapters | Measure-Object -Property BytesReceivedPersec -Sum).Sum)
          $up = [double](($adapters | Measure-Object -Property BytesSentPersec -Sum).Sum)
        }
      } catch { }
      if ($null -eq $down -or $null -eq $up) {
        try {
          $adapterStats = @(Get-NetAdapterStatistics -ErrorAction Stop)
          if ($adapterStats.Count -gt 0) {
            $totals = [ordered]@{
              down = [double](($adapterStats | Measure-Object -Property ReceivedBytes -Sum).Sum)
              up = [double](($adapterStats | Measure-Object -Property SentBytes -Sum).Sum)
            }
            $sampleAt = [DateTime]::UtcNow
            if ($lastNetworkTotals) {
              $elapsed = [math]::Max(0.1, ($sampleAt - $lastNetworkSampleAt).TotalSeconds)
              if ($null -eq $down) { $down = [math]::Max(0, ($totals.down - $lastNetworkTotals.down) / $elapsed) }
              if ($null -eq $up) { $up = [math]::Max(0, ($totals.up - $lastNetworkTotals.up) / $elapsed) }
            }
            $lastNetworkTotals = $totals
            $lastNetworkSampleAt = $sampleAt
          }
        } catch { }
      }
    }
    try {
      $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
      $statsPayload = [ordered]@{}
      if ($needsGpu) { $statsPayload.gpu = $gpu }
      if ($needsNetwork) { $statsPayload.down = $down; $statsPayload.up = $up }
      $body = $statsPayload | ConvertTo-Json -Compress
      $null = Invoke-RestMethod -Uri "$serverUrl/api/system/stats/provider" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $body -TimeoutSec 2
    } catch { Write-LauncherLog "No se pudieron publicar las métricas del host: $($_.Exception.Message)" }
    if ((($needsGpu -and $null -eq $gpu) -or ($needsNetwork -and ($null -eq $down -or $null -eq $up))) -and ([DateTime]::Now - $lastStatsDiagnosticAt).TotalSeconds -ge 30) {
      $lastStatsDiagnosticAt = [DateTime]::Now
      Write-LauncherLog "Métrica no disponible: GPU=$($null -ne $gpu); descarga=$($null -ne $down); subida=$($null -ne $up)."
    }
  }
  if ($ownsServer -and -not $trayStartupState.ApplicationsPublished -and ([DateTime]::UtcNow - $trayStartupState.LastApplicationPublishAttempt).TotalSeconds -ge 30) {
    $trayStartupState.LastApplicationPublishAttempt = [DateTime]::UtcNow
    try {
      $applicationEntries = @(Get-StartApps -ErrorAction Stop | Where-Object { $_.Name -and $_.AppID } | Select-Object -First 500 | ForEach-Object {
        [ordered]@{ name = [string]$_.Name; appId = [string]$_.AppID }
      })
      $headers = @{ 'x-stream-station-shutdown' = $shutdownToken }
      $body = [ordered]@{ applications = $applicationEntries } | ConvertTo-Json -Depth 4 -Compress
      $null = Invoke-RestMethod -Uri "$serverUrl/api/system/applications/provider" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $body -TimeoutSec 5
      $trayStartupState.ApplicationsPublished = $true
      Write-LauncherLog "Catálogo de aplicaciones de Windows publicado: $($applicationEntries.Count)."
    } catch { Write-LauncherLog "No se pudo publicar el catálogo de aplicaciones: $($_.Exception.Message)" }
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
$exitItem.add_Click({ $script:stopHostOnExit = $true; [System.Windows.Forms.Application]::Exit() })
$tray.BalloonTipTitle = 'Stream Station Next'
$tray.BalloonTipText = if ($ownsServer) { 'El host local está activo. Cerrar la ventana de Next no desconecta el SS-550.' } else { 'Se reutilizó un host local activo. Cerrar esta bandeja no detiene ese host.' }
$tray.ShowBalloonTip(1800)
Update-LauncherSplash 88 'Abriendo Stream Station Next…'
Write-LauncherLog "Solicitando ventana de escritorio en $([int]([DateTime]::UtcNow - $launcherStartedAt).TotalMilliseconds) ms."
& $openAppWindow
try {
  $connectHeaders = @{ Origin = $serverUrl }
  $connectResult = Invoke-RestMethod -Uri "$serverUrl/api/device/connect" -Method Post -Headers $connectHeaders -TimeoutSec 4
  Write-LauncherLog "Lector HID solicitado al iniciar la bandeja; estado=$($connectResult.state)."
} catch {
  Write-LauncherLog "No se pudo iniciar el lector HID al abrir la bandeja: $($_.Exception.Message)"
}
$windowWaitStartedAt = [DateTime]::UtcNow
$windowDeadline = $windowWaitStartedAt.AddSeconds(18)
$nextWindow = [IntPtr]::Zero
while ([DateTime]::UtcNow -lt $windowDeadline) {
  [System.Windows.Forms.Application]::DoEvents()
  $nextWindow = [StreamStationNext.WindowController]::FindExistingNextWindowHandle()
  if ($nextWindow -ne [IntPtr]::Zero) { break }
  $elapsed = ([DateTime]::UtcNow - $windowWaitStartedAt).TotalSeconds
  Update-LauncherSplash ([Math]::Min(98, 88 + [int]($elapsed / 18 * 10))) 'Cargando la interfaz…'
  Start-Sleep -Milliseconds 100
}
if ($nextWindow -ne [IntPtr]::Zero) {
  Update-LauncherSplash 100 'Listo'
} else {
  Update-LauncherSplash 100 'Next sigue iniciando en segundo plano…'
  Write-LauncherLog 'No apareció una ventana Next en 18 s; el host sigue activo en la bandeja.'
}
Close-LauncherSplash
[void][StreamStationNext.WindowController]::ActivateExistingNextWindow()
if ($nextWindow -ne [IntPtr]::Zero) {
  Write-LauncherLog "Ventana abierta; tiempo hasta inicio visible=$([int]([DateTime]::UtcNow - $launcherStartedAt).TotalMilliseconds) ms."
}

try {
  [System.Windows.Forms.Application]::Run()
} finally {
  Close-LauncherSplash
  Write-LauncherLog 'Bucle de bandeja cerrado; limpiando host y ventanas.'
  if ($stopHostOnExit) {
    Stop-BackgroundRenderer
    try {
      [StreamStationNext.WindowController]::CloseNextWindows()
      $closeWindowDeadline = [DateTime]::UtcNow.AddSeconds(4)
      while ([DateTime]::UtcNow -lt $closeWindowDeadline -and [StreamStationNext.WindowController]::FindExistingNextWindowHandle() -ne [IntPtr]::Zero) {
        Start-Sleep -Milliseconds 100
      }
      if ([StreamStationNext.WindowController]::FindExistingNextWindowHandle() -ne [IntPtr]::Zero) {
        Write-LauncherLog 'La ventana no confirmó WM_CLOSE en 4 s; se detendrá el host sin finalizar el proceso del navegador.'
      } else {
        Write-LauncherLog 'Ventana de Next cerrada antes de detener el host.'
      }
    } catch { Write-LauncherLog "No se pudo cerrar la ventana de Next antes de apagar el host: $($_.Exception.Message)" }
    try {
      $currentStatus = Invoke-RestMethod -Uri "$serverUrl/api/device/status" -TimeoutSec 2
      if (Test-NextServerStatus $currentStatus) { Stop-VerifiedNextHost -Url $serverUrl -CandidatePort $Port }
    } catch { Write-LauncherLog "No se pudo detener el host Next desde la opción de bandeja: $($_.Exception.Message)" }
  }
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
  $desktopActionTimer.Stop()
  $desktopActionTimer.Dispose()
  $openRequestEvent.Dispose()
  $tray.Dispose()
  if ($appTrayIcon) { $appTrayIcon.Dispose() }
  $menu.Dispose()
  if ($ownsTrayMutex) { $trayMutex.ReleaseMutex() }
  $trayMutex.Dispose()
}


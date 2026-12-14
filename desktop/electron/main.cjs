const { app, BrowserWindow, Menu, shell } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

const APP_NAME = 'Stream Station Next';
const APP_ID = 'com.streamstation.next';
const HEALTH_CHECK_INTERVAL_MS = 5000;
const HOST_SHUTDOWN_GRACE_MS = 15000;

app.setAppUserModelId(APP_ID);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let mainWindow;
  let serverUrl = null;
  let quitting = false;
  let hostUnavailableSince = null;
  let hostHealthTimer = null;
  let hostDiscoveryTimer = null;
  let hostDiscoveryInFlight = false;
  let launcherProcess = null;

  function getArgumentUrl(argv) {
    const argument = argv.find((value) => value.startsWith('--stream-station-url='));
    if (!argument) return null;
    try {
      const parsed = new URL(argument.slice('--stream-station-url='.length));
      if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1') return null;
      return parsed.origin;
    } catch {
      return null;
    }
  }

  function focusWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }

  function updateServerUrl(nextUrl) {
    if (!nextUrl || nextUrl === serverUrl) return;
    serverUrl = nextUrl;
    hostUnavailableSince = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(serverUrl).catch((error) => {
        console.error(`${APP_NAME}: no se pudo abrir el host local:`, error);
      });
    }
  }

  function startHostLauncher() {
    if (launcherProcess && launcherProcess.exitCode === null) return;
    const appRoot = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath();
    const launcherPath = path.join(appRoot, 'desktop', 'launch-tray.vbs');
    const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe');
    launcherProcess = spawn(wscript, [launcherPath], {
      cwd: appRoot,
      windowsHide: true,
      stdio: 'ignore',
      detached: true,
    });
    launcherProcess.on('error', (error) => {
      console.error(`${APP_NAME}: no se pudo iniciar el host local:`, error);
    });
    launcherProcess.unref();
  }

  function startHostHealthMonitor() {
    if (hostHealthTimer) clearInterval(hostHealthTimer);
    hostHealthTimer = setInterval(async () => {
      if (!serverUrl || quitting) return;
      try {
        const response = await fetch(`${serverUrl}/api/device/status`, { signal: AbortSignal.timeout(2000) });
        if (response.ok) {
          hostUnavailableSince = null;
          return;
        }
      } catch { }

      if (hostUnavailableSince === null) hostUnavailableSince = Date.now();
      if (Date.now() - hostUnavailableSince >= HOST_SHUTDOWN_GRACE_MS) app.quit();
    }, HEALTH_CHECK_INTERVAL_MS);
  }

  async function findLocalHost() {
    const validStates = new Set(['connected', 'starting', 'reconnecting', 'error', 'disconnected']);
    const candidates = await Promise.all(Array.from({ length: 17 }, (_, index) => 4174 + index).map(async (port) => {
      const candidate = `http://127.0.0.1:${port}`;
      try {
        const response = await fetch(`${candidate}/api/device/status`, { signal: AbortSignal.timeout(800) });
        if (!response.ok) return null;
        const status = await response.json();
        if (!validStates.has(String(status?.state)) || !Object.hasOwn(status || {}, 'device')) return null;
        return candidate;
      } catch {
        return null;
      }
    }));
    return candidates.find(Boolean) || null;
  }

  function startHostDiscovery() {
    if (hostDiscoveryTimer) clearInterval(hostDiscoveryTimer);
    hostDiscoveryTimer = setInterval(async () => {
      if (serverUrl || hostDiscoveryInFlight || quitting) return;
      hostDiscoveryInFlight = true;
      try {
        const discoveredUrl = await findLocalHost();
        if (discoveredUrl) {
          updateServerUrl(discoveredUrl);
          clearInterval(hostDiscoveryTimer);
          hostDiscoveryTimer = null;
        }
      } finally {
        hostDiscoveryInFlight = false;
      }
    }, 900);
  }

  function createWindow() {
    if (mainWindow && !mainWindow.isDestroyed()) {
      focusWindow();
      return;
    }

    const appRoot = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath();
    mainWindow = new BrowserWindow({
      width: 1440,
      height: 960,
      minWidth: 980,
      minHeight: 680,
      show: false,
      title: APP_NAME,
      backgroundColor: '#0b0d11',
      icon: path.join(appRoot, 'icons', 'app', 'app-icon.ico'),
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    mainWindow.on('ready-to-show', focusWindow);
    mainWindow.on('close', (event) => {
      if (!quitting) {
        event.preventDefault();
        mainWindow.hide();
      }
    });
    mainWindow.on('closed', () => { mainWindow = null; });
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://127.0.0.1:')) void shell.openExternal(url);
      else void shell.openExternal(url);
      return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
      try {
        if (!serverUrl || new URL(targetUrl).origin !== serverUrl) event.preventDefault();
      } catch {
        event.preventDefault();
      }
    });

    if (serverUrl) mainWindow.loadURL(serverUrl).catch(console.error);
    else {
      mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
        '<!doctype html><meta charset="utf-8"><title>Stream Station Next</title><body style="margin:0;background:#0b0d11;color:#e8edf5;font:16px Segoe UI, sans-serif;display:grid;place-items:center;height:100vh"><div>Conectando con Stream Station Next…</div></body>',
      ));
    }
  }

  function handleLaunchArguments(argv) {
    const nextUrl = getArgumentUrl(argv);
    if (nextUrl) updateServerUrl(nextUrl);
    if (mainWindow) focusWindow();
    else if (serverUrl) createWindow();
  }

  app.on('second-instance', (_event, argv) => handleLaunchArguments(argv));
  app.on('before-quit', () => {
    quitting = true;
    if (hostHealthTimer) clearInterval(hostHealthTimer);
    if (hostDiscoveryTimer) clearInterval(hostDiscoveryTimer);
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    updateServerUrl(getArgumentUrl(process.argv));
    startHostHealthMonitor();
    createWindow();
    if (!serverUrl) {
      startHostDiscovery();
      startHostLauncher();
    }
  }).catch((error) => {
    console.error(`${APP_NAME}: error durante el inicio:`, error);
    app.quit();
  });
}

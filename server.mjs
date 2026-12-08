import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { copyFile, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSs550WindowsHidBrightnessSequenceCandidate,
  createSs550WindowsHidClearAllSequenceCandidate,
  createSs550WindowsHidImageSequenceCandidate,
  createSs550WindowsHidWakeDisplayCandidate,
} from './device/ss550-protocol.js';
import { ss550ReferenceImageSlot } from './device/ss550-layout.js';
import { containsOpenTarget, createOpenActionDeduplicator } from './server/action-dedup.js';
import { createSerialQueue } from './server/serial-queue.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const legacyActionLabels = JSON.parse(await readFile(path.join(root, 'plugins', 'legacy-labels.json'), 'utf8'));
const host = '127.0.0.1';
const port = Number(process.env.STREAM_STATION_PORT || 4174);
const userDataRoot = process.env.LOCALAPPDATA
  || (process.platform === 'win32'
    ? path.join(os.homedir(), 'AppData', 'Local')
    : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')));
const appStateFile = path.join(userDataRoot, 'Stream Station Next', 'app-state.json');
const appStateBackupFile = `${appStateFile}.bak`;
const maxAppStateBytes = 128 * 1024 * 1024;
const allowedOrigins = new Set([`http://${host}:${port}`, `http://localhost:${port}`]);
let previousCpuSample = null;
let hostProvidedStats = { gpu: null, down: null, up: null, sampledAt: 0 };
let appStateWriteQueue = Promise.resolve();

function cpuUsagePercent() {
  const sample = os.cpus().map(({ times }) => ({ idle: times.idle, total: Object.values(times).reduce((sum, value) => sum + value, 0) }));
  let usage = 0;
  if (previousCpuSample?.length === sample.length) {
    const deltas = sample.map((cpu, index) => ({ idle: cpu.idle - previousCpuSample[index].idle, total: cpu.total - previousCpuSample[index].total }));
    const idle = deltas.reduce((sum, cpu) => sum + Math.max(0, cpu.idle), 0);
    const total = deltas.reduce((sum, cpu) => sum + Math.max(0, cpu.total), 0);
    if (total > 0) usage = 100 * (1 - idle / total);
  }
  previousCpuSample = sample;
  return Math.max(0, Math.min(100, usage));
}

async function getSystemStats() {
  const total = os.totalmem();
  const used = Math.max(0, total - os.freemem());
  const statsAreFresh = Date.now() - hostProvidedStats.sampledAt < 15_000;
  return {
    cpu: cpuUsagePercent(),
    gpu: statsAreFresh ? hostProvidedStats.gpu : null,
    ram: { used, total, percent: total ? 100 * used / total : 0 },
    down: statsAreFresh ? hostProvidedStats.down : null,
    up: statsAreFresh ? hostProvidedStats.up : null,
    sampledAt: new Date().toISOString(),
  };
}
const mediaVirtualKeys = Object.freeze({
  'media.mute': 0xAD,
  'media.volumeDown': 0xAE,
  'media.volumeUp': 0xAF,
  'media.previous': 0xB1,
  'media.stop': 0xB2,
  'media.playPause': 0xB3,
  'media.next': 0xB0,
});
const deviceEventClients = new Set();
const physicalKeysDown = new Set();
const physicalActionsInFlight = new Set();
const lastPhysicalActionAt = new Map();
const physicalActionRepeatGuardMs = 300;
const switchActionState = new Map();
const openActionRepeatGuardMs = 1000;
const runOpenActionOnce = createOpenActionDeduplicator(openActionRepeatGuardMs);
const pendingDeviceWrites = new Map();
const pendingDeviceActions = new Map();
let deviceHostProcess = null;
let deviceHostState = 'disconnected';
let deviceHostLastError = '';
let deviceHostErrorCode = '';
let deviceReconnectRequested = false;
let deviceReconnectTimer = null;
let deviceReconnectDelayMs = 1000;
let nextDeviceWriteId = 0;
let nextDeviceActionId = 0;
const deviceOutputQueue = createSerialQueue();
let deviceProfileSnapshot = { physicalActionsEnabled: false, buttons: [] };
let desktopPickerRequest = null;
const types = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
]);

function extractZipFile(buffer, wantedName) {
  const min = Math.max(0, buffer.length - 65_557);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('No se encontró la tabla del paquete ZIP.');

  const entries = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < entries; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Índice ZIP no válido.');
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    if (name === wantedName) {
      if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('Entrada ZIP no válida.');
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = buffer.subarray(start, start + compressedSize);
      if (method === 0) return compressed;
      if (method === 8) return inflateRawSync(compressed, { maxOutputLength: 32 * 1024 * 1024 });
      throw new Error(`Método de compresión ZIP no compatible: ${method}`);
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

function readZipManifest(buffer) {
  const bytes = extractZipFile(buffer, 'manifest.json');
  if (!bytes) throw new Error('El paquete no contiene manifest.json.');
  return JSON.parse(bytes.toString('utf8'));
}

const zipCrcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  return crc >>> 0;
});

function zipCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = zipCrcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(files) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const file of files) {
    const name = Buffer.from(file.path, 'utf8');
    const data = file.bytes;
    const crc = zipCrc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

function readLegacyPageManifests(buffer, manifest) {
  const pageFiles = Array.isArray(manifest.Pages?.Pages) ? manifest.Pages.Pages : [];
  if (!pageFiles.length) return { pageFiles: [], pageManifests: [manifest], missing: [] };
  const currentIndex = pageFiles.indexOf(manifest.Pages?.Current);
  const rootPageIndex = currentIndex >= 0 ? currentIndex : 0;
  const missing = [];
  const pageManifests = pageFiles.map((file, index) => {
    if (index === rootPageIndex) return manifest;
    if (typeof file !== 'string' || file !== path.posix.basename(file) || !file.toLowerCase().endsWith('.sdprofile')) {
      missing.push(String(file));
      return null;
    }
    try {
      const bytes = extractZipFile(buffer, `profiles/${file}/manifest.json`);
      if (!bytes) { missing.push(file); return null; }
      const pageManifest = JSON.parse(bytes.toString('utf8'));
      if (!pageManifest || typeof pageManifest !== 'object' || Array.isArray(pageManifest)) { missing.push(file); return null; }
      return pageManifest;
    } catch {
      missing.push(file);
      return null;
    }
  });
  return { pageFiles, pageManifests, missing };
}

function collectImageReferences(value, references = new Set()) {
  if (typeof value === 'string') {
    const match = value.match(/([^/\\]+\.(?:png|jpe?g|gif|mbg))$/i);
    if (match) references.add(match[1].toLowerCase());
  } else if (Array.isArray(value)) {
    for (const item of value) collectImageReferences(item, references);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectImageReferences(item, references);
  }
  return references;
}

function extractReferencedImages(buffer, manifests) {
  const references = collectImageReferences(manifests);
  if (!references.size) return { assets: {}, missing: [] };
  const min = Math.max(0, buffer.length - 65_557);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('No se encontró la tabla del paquete ZIP.');

  const images = {};
  let totalBytes = 0;
  const entries = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < entries; i += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Índice ZIP no válido.');
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    const leaf = path.posix.basename(name).toLowerCase();
    if (references.has(leaf) && /(?:^|\/)Images\//i.test(name) && uncompressedSize <= 8 * 1024 * 1024 && totalBytes + uncompressedSize <= 24 * 1024 * 1024) {
      if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('Entrada ZIP no válida.');
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = buffer.subarray(start, start + compressedSize);
      const bytes = method === 0
        ? compressed
        : method === 8
          ? inflateRawSync(compressed, { maxOutputLength: 8 * 1024 * 1024 })
          : null;
      if (bytes && bytes.length === uncompressedSize) {
        const ext = path.extname(leaf).toLowerCase();
        const mimeType = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.gif' ? 'image/gif' : 'application/x-streamdock-mbg';
        images[leaf] = { mimeType, data: bytes.toString('base64'), size: bytes.length };
        totalBytes += bytes.length;
      }
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return { assets: images, missing: [...references].filter((reference) => !images[reference]) };
}

function mapLegacyAction(uuid = '') {
  const id = uuid.toLowerCase();
  if (id.includes('system.hotkey')) return 'system.hotkey';
  if (id.includes('system.open')) return 'system.open';
  if (id.includes('system.text') || id.includes('plain.text')) return 'system.text';
  if (id.includes('system.website') || id.includes('browser')) return 'system.website';
  if (id.includes('multiactions.routine') || id.includes('multi.action')) return 'multi.action';
  return 'legacy.action';
}

function legacyActionConfig(uuid = '', settings = {}) {
  const id = uuid.toLowerCase();
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) settings = {};
  if (id.includes('system.open')) return { target: String(settings.path || '') };
  if (id.includes('system.website') || id.includes('browser')) return { url: String(settings.path || '') };
  if (id.includes('system.text') || id.includes('plain.text')) return { text: String(settings.text || settings.Text || '') };
  if (id.includes('system.hotkey')) {
    if (settings.KeyCmd) return {};
    const code = Number(settings.VKeyCode);
    const key = code >= 0x41 && code <= 0x5a
      ? String.fromCharCode(code)
      : code >= 0x30 && code <= 0x39
        ? String.fromCharCode(code)
        : code >= 0x70 && code <= 0x87
          ? `F${code - 0x6f}`
          : ({ 8: 'Backspace', 9: 'Tab', 13: 'Enter', 27: 'Esc', 32: 'Space', 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 46: 'Delete', 188: 'Comma', 189: 'Minus', 190: 'Period' })[code];
    if (!key) return {};
    const modifiers = [];
    if (settings.KeyCtrl) modifiers.push('Ctrl');
    if (settings.KeyOption) modifiers.push('Alt');
    if (settings.KeyShift) modifiers.push('Shift');
    return { shortcut: [...modifiers, key].join('+') };
  }
  return settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
}

function legacyDefaultTitle(uuid = '', title = '', label = legacyActionLabels[uuid.toLowerCase()]) {
  const id = uuid.toLowerCase();
  const value = title.trim().toLocaleLowerCase();
  const labels = [label?.name?.es, label?.name?.en, ...(label?.sourceNames || [])].filter(Boolean).map((name) => name.trim().toLocaleLowerCase());
  labels.push(...(id.includes('system.open')
    ? ['open', 'abrir', '打开']
    : id.includes('system.website') || id.includes('browser')
      ? ['website', 'sitio web', '网址']
      : id.includes('system.hotkey')
        ? ['hotkey', 'atajo de teclado', '热键']
        : id.includes('system.text') || id.includes('plain.text')
          ? ['text', 'escribir texto', '文本']
          : []));
  return labels.includes(value) ? '' : title.slice(0, 40);
}

function convertLegacyProfile(manifest, assets = {}, pageManifests = [manifest], missingPageManifests = []) {
  const names = Array.isArray(manifest.Pages?.Pages) ? manifest.Pages.Pages : [];
  const pageCount = Math.max(1, names.length);
  const currentPageIndex = names.indexOf(manifest.Pages?.Current);
  const rootPageIndex = currentPageIndex >= 0 ? currentPageIndex : 0;
  const pages = Array.from({ length: pageCount }, (_, i) => ({
    name: String(i === rootPageIndex ? i + 1 : pageManifests[i]?.Name || i + 1),
    buttons: Array(15).fill(null),
  }));
  const sources = pageManifests.length ? pageManifests : [manifest];
  for (const [sourcePageIndex, pageManifest] of sources.entries()) {
    if (!pageManifest || !pageManifest.Actions || typeof pageManifest.Actions !== 'object') continue;
    for (const [coordinate, action] of Object.entries(pageManifest.Actions)) {
      const values = coordinate.split(',').map(Number);
      let pageIndex = sourcePageIndex;
      let x;
      let y;
      if (values.length === 2) [x, y] = values;
      else if (values.length === 3) [pageIndex, x, y] = values;
      else continue;
      if (![pageIndex, x, y].every(Number.isInteger) || x < 0 || x > 4 || y < 0 || y > 2 || pageIndex < 0 || pageIndex >= pageCount) continue;
      const uuid = String(action?.UUID || '');
      const label = legacyActionLabels[uuid.toLowerCase()];
      pages[pageIndex].buttons[y * 5 + x] = {
        actionId: mapLegacyAction(uuid),
        title: legacyDefaultTitle(uuid, String(action?.Name || ''), label),
        ...(label ? { actionLabel: label } : {}),
        config: legacyActionConfig(uuid, action?.Settings),
        imageRef: String(action?.States?.[Number(action?.State) || 0]?.Image || action?.States?.[0]?.Image || '').split(/[\\/]/).pop().toLowerCase(),
        legacy: action,
      };
    }
  }

  const activePage = Math.max(0, names.indexOf(manifest.Pages?.Current));

  return {
    format: 'org.streamstation.next.profile',
    version: 1,
    device: { model: String(manifest.DeviceUUID || manifest.DeviceModel || 'SS-550'), keyCount: 15, columns: 5, rows: 3 },
    name: String(manifest.Name || 'Perfil importado').slice(0, 48),
    activePage,
    pages,
    legacy: { appIdentifier: manifest.AppIdentifier || '', deviceModel: manifest.DeviceModel || '', deviceUUID: manifest.DeviceUUID || '', pageFiles: names, missingPageManifests, sourceManifest: manifest, assets },
  };
}

function sendJson(response, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  response.end(body);
}

function isLoopbackRequest(request) {
  const address = request.socket?.remoteAddress;
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

function broadcastDeviceEvent(event) {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of deviceEventClients) {
    if (!client.destroyed) client.write(payload);
  }
}

function getDeviceStatus() {
  return {
    state: deviceHostState,
    device: deviceHostState === 'connected' ? { model: 'SS-550', vendorId: 0x0200, productId: 0x1000, usagePage: 0xFFA0, usage: 0x0001, inputReportBytes: 513, outputReportBytes: 513 } : null,
    ...(deviceHostLastError ? { error: deviceHostLastError, errorCode: deviceHostErrorCode } : {}),
    pressedKeys: [...physicalKeysDown].sort((left, right) => left - right),
  };
}

function summarizeDeviceHostError(value) {
  const detail = String(value || '').replace(/\x1b\[[0-9;]*m|\x1b\][^\x07]*\x07/g, '').replace(/\s+/g, ' ').trim();
  if (/CreateFile:\s*5\b/i.test(detail)) return { code: 'hid_access_denied', message: 'CreateFile: 5' };
  const collectionError = detail.match(/No se encontró la colección SS-550.*?(?=\s+En\s+[A-Z]:\\|$)/i);
  if (collectionError) return { code: 'device_collection_not_found', message: collectionError[0].slice(0, 500) };
  return { code: 'device_host_error', message: detail.slice(-500) || 'El host HID se cerró sin indicar el motivo.' };
}

function publishHostLine(line) {
  let event;
  try { event = JSON.parse(line); } catch { return; }
  if (event.event === 'writeResult') {
    const pending = pendingDeviceWrites.get(String(event.id));
    if (pending) {
      clearTimeout(pending.timeout);
      pendingDeviceWrites.delete(String(event.id));
      if (event.ok) pending.resolve();
      else {
        const message = event.message || 'hid_write_failed';
        pending.reject(new Error(message));
        recycleDeviceHost('hid_write_failed', `Falló una escritura HID (${message}); reiniciando el lector.`);
      }
    }
    return;
  }
  if (event.event === 'actionResult') {
    const pending = pendingDeviceActions.get(String(event.id));
    if (pending) {
      clearTimeout(pending.timeout);
      pendingDeviceActions.delete(String(event.id));
      if (event.ok) pending.resolve();
      else pending.reject(new Error(event.message || 'action_failed'));
    }
    return;
  }
  if (event.event === 'connected') {
    deviceHostState = 'connected';
    deviceHostLastError = '';
    deviceHostErrorCode = '';
    deviceReconnectDelayMs = 1000;
  }
  if (event.event === 'error') {
    deviceHostState = 'error';
    const detail = summarizeDeviceHostError(event.message);
    deviceHostLastError = detail.message;
    deviceHostErrorCode = event.errorCode || detail.code;
    broadcastDeviceEvent({ ...event, errorCode: deviceHostErrorCode, message: deviceHostLastError });
    try { deviceHostProcess?.stdin.end('exit\r\n'); } catch { deviceHostProcess?.kill(); }
    return;
  }
  if (event.event === 'key' && Number.isInteger(event.physicalKey) && event.physicalKey >= 1 && event.physicalKey <= 15) {
    if (event.pressed) {
      if (physicalKeysDown.has(event.physicalKey)) return;
      physicalKeysDown.add(event.physicalKey);
      void executePhysicalAction(event.physicalKey);
    } else physicalKeysDown.delete(event.physicalKey);
  }
  broadcastDeviceEvent(event);
}

function startDeviceHost() {
  if (deviceHostProcess && deviceHostState !== 'disconnected') return deviceHostProcess;
  if (process.platform !== 'win32') throw new Error('unsupported_platform');
  deviceReconnectRequested = true;
  if (deviceReconnectTimer) {
    clearTimeout(deviceReconnectTimer);
    deviceReconnectTimer = null;
  }
  const windowsRoot = process.env.SystemRoot || 'C:\\Windows';
  const executable = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = path.join(root, 'device', 'ss550-read-host.ps1');
  const child = spawn(executable, ['-NoLogo', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script], {
    detached: false,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  });
  deviceHostProcess = child;
  deviceHostState = 'starting';
  physicalKeysDown.clear();
  broadcastDeviceEvent({ event: 'status', state: deviceHostState });
  let pending = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() || '';
    for (const line of lines) if (line.trim()) publishHostLine(line.trim());
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  child.once('error', (error) => {
    if (deviceHostProcess !== child) return;
    deviceHostState = 'error';
    const detail = summarizeDeviceHostError(error.message || 'device_host_spawn_failed');
    deviceHostLastError = detail.message;
    deviceHostErrorCode = detail.code;
    broadcastDeviceEvent({ event: 'error', errorCode: deviceHostErrorCode, message: deviceHostLastError });
  });
  child.once('close', (code) => {
    if (deviceHostProcess !== child) return;
    if (pending.trim()) publishHostLine(pending.trim());
    deviceHostProcess = null;
    deviceHostState = 'disconnected';
    physicalKeysDown.clear();
    for (const [id, pendingWrite] of pendingDeviceWrites) {
      clearTimeout(pendingWrite.timeout);
      pendingWrite.reject(new Error('device_host_closed'));
      pendingDeviceWrites.delete(id);
    }
    for (const [id, pendingAction] of pendingDeviceActions) {
      clearTimeout(pendingAction.timeout);
      pendingAction.reject(new Error('device_host_closed'));
      pendingDeviceActions.delete(id);
    }
    if (deviceReconnectRequested) {
      if (code !== 0 && !deviceHostLastError) {
        const detail = summarizeDeviceHostError(stderr || 'Native host exited with code ' + code + '.');
        deviceHostLastError = detail.message;
        deviceHostErrorCode = detail.code;
        broadcastDeviceEvent({ event: 'error', errorCode: deviceHostErrorCode, message: deviceHostLastError });
      }
      scheduleDeviceReconnect();
    } else {
      deviceHostLastError = '';
      deviceHostErrorCode = '';
      broadcastDeviceEvent({ event: 'status', state: deviceHostState });
    }
  });
  return child;
}

function scheduleDeviceReconnect() {
  if (!deviceReconnectRequested || deviceReconnectTimer) return;
  const delay = deviceReconnectDelayMs;
  deviceReconnectDelayMs = Math.min(deviceReconnectDelayMs * 2, 30000);
  deviceHostState = 'reconnecting';
  broadcastDeviceEvent({ event: 'status', state: deviceHostState, retryInMs: delay, ...(deviceHostLastError ? { message: deviceHostLastError, errorCode: deviceHostErrorCode } : {}) });
  deviceReconnectTimer = setTimeout(() => {
    deviceReconnectTimer = null;
    if (!deviceReconnectRequested || deviceHostProcess) return;
    try { startDeviceHost(); } catch {
      deviceHostProcess = null;
      deviceHostState = 'disconnected';
      scheduleDeviceReconnect();
    }
  }, delay);
  deviceReconnectTimer.unref?.();
}

function recycleDeviceHost(errorCode, message) {
  if (!deviceReconnectRequested || !deviceHostProcess) return;
  const child = deviceHostProcess;
  deviceHostLastError = message;
  deviceHostErrorCode = errorCode;
  deviceHostState = 'error';
  broadcastDeviceEvent({ event: 'status', state: 'error', errorCode, message });
  try { child.kill(); } catch { /* The close handler still owns reconnect state. */ }
}

function writeDeviceReports(reports) {
  if (!deviceHostProcess || deviceHostState !== 'connected') return Promise.reject(new Error('device_not_connected'));
  if (!Array.isArray(reports) || reports.length === 0) return Promise.reject(new Error('empty_device_write'));
  const packedReports = Buffer.concat(reports.map((report) => Buffer.from(report)));
  if (packedReports.length % 513 !== 0) return Promise.reject(new Error('invalid_device_write_batch'));
  const id = String(++nextDeviceWriteId);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingDeviceWrites.delete(id);
      reject(new Error('hid_write_timeout'));
      recycleDeviceHost('hid_write_timeout', 'La escritura HID excedió el tiempo límite; reiniciando el lector.');
    }, Math.max(15000, Math.min(120000, reports.length * 10)));
    pendingDeviceWrites.set(id, { resolve, reject, timeout });
    deviceHostProcess.stdin.write(`writeBatch:${id}:${packedReports.toString('base64')}\r\n`, (error) => {
      if (!error) return;
      clearTimeout(timeout);
      pendingDeviceWrites.delete(id);
      reject(error);
    });
  });
}

function writeDeviceReport(report) {
  return writeDeviceReports([report]);
}

function runDeviceHostAction(kind, payload) {
  if (!deviceHostProcess || deviceHostState !== 'connected') return Promise.reject(new Error('device_not_connected'));
  const id = String(++nextDeviceActionId);
  const encoded = Buffer.from(String(payload), 'utf8').toString('base64');
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingDeviceActions.delete(id);
      reject(new Error('action_timeout'));
      recycleDeviceHost('action_timeout', 'La acción HID excedió el tiempo límite; reiniciando el lector.');
    }, 5000);
    pendingDeviceActions.set(id, { resolve, reject, timeout });
    deviceHostProcess.stdin.write(`action:${id}:${kind}:${encoded}\r\n`, (error) => {
      if (!error) return;
      clearTimeout(timeout);
      pendingDeviceActions.delete(id);
      reject(error);
    });
  });
}

function stopDeviceHost() {
  deviceReconnectRequested = false;
  deviceHostLastError = '';
  deviceHostErrorCode = '';
  deviceReconnectDelayMs = 1000;
  if (deviceReconnectTimer) {
    clearTimeout(deviceReconnectTimer);
    deviceReconnectTimer = null;
  }
  const child = deviceHostProcess;
  if (!child) {
    deviceHostState = 'disconnected';
    return Promise.resolve();
  }
  deviceHostState = 'stopping';
  broadcastDeviceEvent({ event: 'status', state: deviceHostState });
  return new Promise((resolve) => {
    const finish = () => resolve();
    child.once('close', finish);
    try { child.stdin.end('exit\r\n'); } catch { child.kill(); }
    const timeout = setTimeout(() => { if (deviceHostProcess === child) child.kill(); }, 1500);
    child.once('close', () => clearTimeout(timeout));
  });
}

async function executePhysicalAction(physicalKey) {
  const button = deviceProfileSnapshot.buttons[physicalKey - 1];
  const actionId = button?.actionId;
  if (!actionId) return;
  const now = Date.now();
  if (physicalActionsInFlight.has(physicalKey)
    || now - (lastPhysicalActionAt.get(physicalKey) || 0) < physicalActionRepeatGuardMs) return;
  lastPhysicalActionAt.set(physicalKey, now);
  physicalActionsInFlight.add(physicalKey);
  try {
    if (actionId === 'profile.gotoPage') {
      const targetPage = Number(button?.config?.pageIndex);
      if (Number.isInteger(targetPage) && targetPage >= 0 && targetPage < 10) {
        broadcastDeviceEvent({ event: 'page-navigation', physicalKey, targetPage });
      }
      return;
    }
    if (actionId === 'profile.nextPage' || actionId === 'profile.previousPage') {
      broadcastDeviceEvent({ event: 'page-navigation', physicalKey, direction: actionId === 'profile.previousPage' ? 'previous' : 'next' });
      return;
    }
    if (!deviceProfileSnapshot.physicalActionsEnabled) return;
    const config = button?.config && typeof button.config === 'object' ? button.config : {};
    if (!['system.open', 'system.website', 'system.hotkey', 'system.text', 'multi.action', 'system.switch', 'system.screenOff', ...Object.keys(mediaVirtualKeys)].includes(actionId)) return;
    try {
      const executionKey = `key-${physicalKey}`;
      if (actionId !== 'system.switch' && containsOpenTarget(actionId, config)) await runOpenActionOnce(actionId, config, (id, value) => runConfiguredAction(id, value, 0, executionKey));
      else await runConfiguredAction(actionId, config, 0, executionKey);
      broadcastDeviceEvent({ event: 'action', physicalKey, actionId, ok: true });
    } catch (error) {
      broadcastDeviceEvent({ event: 'action', physicalKey, actionId, ok: false, message: error.message || 'action_failed' });
    }
  } finally {
    physicalActionsInFlight.delete(physicalKey);
  }
}

async function runConfiguredAction(actionId, config = {}, depth = 0, executionKey = 'preview') {
  if (actionId === 'system.screenOff') {
    if (process.platform !== 'win32') throw new Error('unsupported_platform');
    await deviceOutputQueue.enqueue(() => writeDeviceReports(createSs550WindowsHidBrightnessSequenceCandidate(0)));
    return;
  }
  if (actionId === 'system.switch') {
    const tasks = config?.tasks;
    if (depth > 0 || !Array.isArray(tasks) || tasks.length !== 2 || tasks.some((task) => !task?.actionId || task.actionId === 'system.switch' || task.actionId === 'multi.action')) throw new Error('invalid_switch_action');
    const nextIndex = switchActionState.get(executionKey) === 0 ? 1 : 0;
    switchActionState.set(executionKey, nextIndex);
    await runConfiguredAction(tasks[nextIndex].actionId, tasks[nextIndex].config || {}, depth + 1, executionKey);
    return;
  }
  if (actionId === 'multi.action') {
    const steps = config?.steps;
    if (depth > 4 || !Array.isArray(steps) || steps.length < 1 || steps.length > 12) throw new Error('invalid_multi_action');
    for (const step of steps) {
      if (step?.type === 'wait') {
        const durationMs = step.durationMs;
        if (!Number.isInteger(durationMs) || durationMs < 0 || durationMs > 60000) throw new Error('invalid_multi_action');
        if (durationMs) await new Promise((resolve) => setTimeout(resolve, durationMs));
        continue;
      }
      if (step?.type === 'condition') {
        const target = step?.condition?.path;
        if (step?.condition?.kind !== 'fileExists' || typeof target !== 'string' || !target.trim() || target.length > 2048 || /[\0\r\n]/.test(target)) throw new Error('invalid_multi_action');
        let exists = false;
        try { await stat(target); exists = true; } catch { /* A missing path selects the false branch. */ }
        const branch = exists ? step.thenSteps : step.elseSteps;
        if (Array.isArray(branch) && branch.length) await runConfiguredAction('multi.action', { steps: branch }, depth + 1, executionKey);
        continue;
      }
      const delayAfterMs = step?.delayAfterMs ?? 0;
      if (!Number.isInteger(delayAfterMs) || delayAfterMs < 0 || delayAfterMs > 10000) throw new Error('invalid_multi_action');
      await runConfiguredAction(step?.actionId, step?.config, depth + 1, executionKey);
      if (delayAfterMs) await new Promise((resolve) => setTimeout(resolve, delayAfterMs));
    }
    return;
  }

  if (Object.hasOwn(mediaVirtualKeys, actionId)) {
    if (process.platform !== 'win32') throw new Error('unsupported_platform');
    if (deviceHostProcess && deviceHostState === 'connected') await runDeviceHostAction('media', mediaVirtualKeys[actionId]);
    else await runPowerShellMediaKey(mediaVirtualKeys[actionId]);
    return;
  }

  if (actionId === 'system.hotkey') {
    const shortcut = parseShortcut(config?.shortcut);
    if (!shortcut) throw new Error('invalid_shortcut');
    if (deviceHostProcess && deviceHostState === 'connected') await runDeviceHostAction('keys', shortcut);
    else await runPowerShellSendKeys(shortcut);
    return;
  }
  if (actionId === 'system.text') {
    const text = config?.text;
    if (typeof text !== 'string' || !text.length || text.length > 4000 || text.includes('\0')) throw new Error('invalid_text');
    const payload = escapeSendKeysText(text);
    if (deviceHostProcess && deviceHostState === 'connected') await runDeviceHostAction('keys', payload);
    else await runPowerShellSendKeys(payload);
    return;
  }

  let target;
  if (actionId === 'system.website') target = config?.url;
  else if (actionId === 'system.open') target = config?.target;
  else throw new Error('action_not_supported');
  if (typeof target !== 'string' || !target.trim() || target.length > 2048 || /[\0\r\n]/.test(target)) throw new Error('target_required');
  target = target.trim();
  if (actionId === 'system.website' || /^https?:\/\//i.test(target)) {
    let url;
    try { url = new URL(target); } catch { throw new Error('invalid_url'); }
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('invalid_url');
    const windowsRoot = process.env.SystemRoot || 'C:\\Windows';
    await launchDetached(path.join(windowsRoot, 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url.href]);
  } else await launchWindowsOpenTarget(target);
}

function launchWindowsOpenTarget(target) {
  if (process.platform !== 'win32') return launchDetached(target);
  const extension = path.extname(target).toLowerCase();
  if (['.cmd', '.bat'].includes(extension)) return launchWindowsScript(target);
  if (extension === '.ps1') return launchWindowsPowerShellScript(target);
  // Start-Process attaches GUI applications to the interactive desktop. A
  // detached child_process spawn can leave GUI apps alive but invisible.

  // Start-Process uses Windows file associations for documents, shortcuts,
  // and folders. Pass the configured path through the environment instead of
  // interpolating it into a PowerShell command line.
  const windowsRoot = process.env.SystemRoot || 'C:\\Windows';
  const executable = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = '$ErrorActionPreference=\'Stop\'; try { Start-Process -FilePath $env:SSNEXT_TARGET -WorkingDirectory $env:SSNEXT_WORKING_DIRECTORY -ErrorAction Stop | Out-Null; exit 0 } catch { exit 1 }';
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], {
      cwd: process.cwd(),
      env: { ...process.env, SSNEXT_TARGET: target, SSNEXT_WORKING_DIRECTORY: path.dirname(path.resolve(target)) },
      stdio: 'ignore',
      windowsHide: true,
      shell: false
    });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error('open_target_failed')));
  });
}

async function listInstalledApplications() {
  const roots = [
    path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ].filter(Boolean);
  const results = [];
  const visited = new Set();
  async function walk(directory, depth = 0) {
    if (depth > 6 || results.length >= 500) return;
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(fullPath, depth + 1);
      else if (entry.isFile() && ['.lnk', '.url', '.exe'].includes(path.extname(entry.name).toLowerCase())) {
        const key = fullPath.toLowerCase();
        if (visited.has(key)) continue;
        visited.add(key);
        results.push({ name: path.basename(entry.name, path.extname(entry.name)).replace(/\s*\([^)]*\)$/, ''), target: fullPath });
      }
      if (results.length >= 500) break;
    }
  }
  for (const rootPath of roots) await walk(rootPath);
  return results.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

function launchDetached(file, args = []) {
  if (process.platform === 'win32' && args.length === 0 && ['.bat', '.cmd'].includes(path.extname(file).toLowerCase())) {
    return launchWindowsScript(file);
  }
  return new Promise((resolve, reject) => {
    // Executable actions should open visibly so users can interact with them.
    // Hiding the spawned process also hides GUI apps such as Notepad.
    const child = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: false, shell: false });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

function launchWindowsScript(file) {
  const windowsRoot = process.env.SystemRoot || 'C:\\Windows';
  const executable = path.join(windowsRoot, 'System32', 'cmd.exe');
  const target = path.resolve(file);
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['/d', '/s', '/v:off', '/c', '""%SSNEXT_TARGET%""'], {
      cwd: path.dirname(target),
      detached: true,
      env: {
        ...process.env,
        SSNEXT_TARGET: target
      },
      stdio: 'ignore',
      windowsHide: false,
      shell: false,
      windowsVerbatimArguments: true
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

function launchWindowsPowerShellScript(file) {
  const windowsRoot = process.env.SystemRoot || 'C:\\Windows';
  const executable = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const target = path.resolve(file);
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', target], {
      cwd: path.dirname(target),
      detached: false,
      stdio: 'ignore',
      windowsHide: false,
      shell: false
    });
    child.once('error', reject);
    child.once('spawn', () => {
      resolve();
    });
  });
}

function runPowerShellSendKeys(payload) {
  if (process.platform !== 'win32') return Promise.reject(new Error('unsupported_platform'));
  const windowsRoot = process.env.SystemRoot || 'C:\\Windows';
  const executable = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = "$ErrorActionPreference='Stop'; try { Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait($env:SSNEXT_SENDKEYS); exit 0 } catch { exit 1 }";
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-Command', script], {
      detached: false,
      env: { ...process.env, SSNEXT_SENDKEYS: payload },
      stdio: 'ignore',
      windowsHide: true,
      shell: false
    });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error('sendkeys_failed')));
  });
}

function runPowerShellMediaKey(virtualKey) {
  if (process.platform !== 'win32') return Promise.reject(new Error('unsupported_platform'));
  const windowsRoot = process.env.SystemRoot || 'C:\\Windows';
  const executable = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = '$ErrorActionPreference=\'Stop\'; try { Add-Type -TypeDefinition \'using System;using System.Runtime.InteropServices;public static class SSNextMediaKey{[DllImport("user32.dll")]public static extern void keybd_event(byte key,byte scan,uint flags,UIntPtr extraInfo);}\'; $key=[byte][int]$env:SSNEXT_MEDIA_VK; [SSNextMediaKey]::keybd_event($key,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 35; [SSNextMediaKey]::keybd_event($key,0,2,[UIntPtr]::Zero); exit 0 } catch { exit 1 }';
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-Command', script], {
      detached: false,
      env: { ...process.env, SSNEXT_MEDIA_VK: String(virtualKey) },
      stdio: 'ignore',
      windowsHide: true,
      shell: false
    });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error('media_key_failed')));
  });
}

function parseShortcut(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 80 || /[\0\r\n]/.test(value)) return null;
  const parts = value.split('+').map((part) => part.trim().toUpperCase());
  if (parts.some((part) => !part) || parts.length > 5) return null;
  const modifiers = new Map([['CTRL', '^'], ['CONTROL', '^'], ['SHIFT', '+'], ['ALT', '%']]);
  let prefix = '';
  const seen = new Set();
  for (const modifier of parts.slice(0, -1)) {
    const token = modifiers.get(modifier);
    if (!token || seen.has(token)) return null;
    seen.add(token);
    prefix += token;
  }
  const key = parts.at(-1);
  const named = {
    ENTER: '{ENTER}', RETURN: '{ENTER}', TAB: '{TAB}', SPACE: ' ', ESC: '{ESC}', ESCAPE: '{ESC}',
    BACKSPACE: '{BACKSPACE}', DELETE: '{DELETE}', INSERT: '{INSERT}', HOME: '{HOME}', END: '{END}',
    PAGEUP: '{PGUP}', PAGEDOWN: '{PGDN}', LEFT: '{LEFT}', RIGHT: '{RIGHT}', UP: '{UP}', DOWN: '{DOWN}',
    PLUS: '{+}', MINUS: '{-}', COMMA: '{,}', PERIOD: '{.}'
  };
  const keySequence = named[key] || (/^[A-Z0-9]$/.test(key) ? key : /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key) ? `{${key}}` : null);
  return keySequence ? prefix + keySequence : null;
}

function escapeSendKeysText(value) {
  let result = '';
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === '\r' && value[i + 1] === '\n') { result += '{ENTER}'; i += 1; }
    else if (char === '\r' || char === '\n') result += '{ENTER}';
    else if (char === '\t') result += '{TAB}';
    else if ('+^%~(){}'.includes(char)) result += `{${char}}`;
    else result += char;
  }
  return result;
}

async function executeAction(request, response) {
  if (!allowedOrigins.has(request.headers.origin)) {
    sendJson(response, 403, { error: 'origin_rejected' });
    return;
  }
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    sendJson(response, 415, { error: 'json_required' });
    return;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 64 * 1024) {
      sendJson(response, 413, { error: 'request_too_large' });
      request.resume();
      return;
    }
    chunks.push(chunk);
  }

  try {
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const actionId = payload?.actionId;
    const config = payload?.config && typeof payload.config === 'object' ? payload.config : {};
    if (!['system.open', 'system.website', 'system.hotkey', 'system.text', 'multi.action', 'system.switch', 'system.screenOff', ...Object.keys(mediaVirtualKeys)].includes(actionId)) {
      sendJson(response, 422, { error: 'action_not_supported' });
      return;
    }
    const executionKey = Number.isInteger(payload?.physicalKey) && payload.physicalKey >= 1 && payload.physicalKey <= 15 ? `key-${payload.physicalKey}` : 'preview';
    if (actionId !== 'system.switch' && containsOpenTarget(actionId, config)) await runOpenActionOnce(actionId, config, (id, value) => runConfiguredAction(id, value, 0, executionKey));
    else await runConfiguredAction(actionId, config, 0, executionKey);
    sendJson(response, 200, { ok: true });
  } catch (error) {
    const validationErrors = new Set(['invalid_shortcut', 'invalid_text', 'target_required', 'invalid_url', 'invalid_multi_action', 'invalid_switch_action', 'action_not_supported']);
    const status = validationErrors.has(error?.message) ? 422 : 500;
    sendJson(response, status, { error: error?.message === 'unsupported_platform' ? 'unsupported_platform' : status === 422 ? error.message : 'launch_failed', detail: error?.code || '' });
  }
}

async function requestDesktopTarget(request, response) {
  if (!allowedOrigins.has(request.headers.origin)) {
    sendJson(response, 403, { error: 'origin_rejected' });
    return;
  }
  if (desktopPickerRequest) {
    sendJson(response, 409, { error: 'picker_busy' });
    return;
  }
  const id = randomUUID();
  const result = await new Promise((resolve) => {
    const entry = { id, offered: false, resolve, timeout: null };
    entry.timeout = setTimeout(() => {
      if (desktopPickerRequest !== entry) return;
      desktopPickerRequest = null;
      resolve({ error: 'picker_timeout' });
    }, 600_000);
    desktopPickerRequest = entry;
  });
  sendJson(response, result.error ? 503 : 200, result.error ? { error: result.error } : result);
}

async function pollDesktopTargetPicker(request, response) {
  if (!isLoopbackRequest(request)) {
    sendJson(response, 403, { error: 'picker_not_authorized' });
    return;
  }
  if (!desktopPickerRequest || desktopPickerRequest.offered) {
    sendJson(response, 200, { pending: false });
    return;
  }
  desktopPickerRequest.offered = true;
  sendJson(response, 200, { pending: true, id: desktopPickerRequest.id });
}

async function completeDesktopTargetPicker(request, response) {
  if (!isLoopbackRequest(request)) {
    sendJson(response, 403, { error: 'picker_not_authorized' });
    return;
  }
  try {
    const payload = await readJsonRequest(request, 4096);
    const target = typeof payload?.target === 'string' ? payload.target.trim() : '';
    const entry = desktopPickerRequest;
    if (!entry || payload?.id !== entry.id) {
      sendJson(response, 404, { error: 'picker_request_missing' });
      return;
    }
    if (target.length > 2048 || /[\0\r\n]/.test(target)) {
      sendJson(response, 400, { error: 'invalid_picker_target' });
      return;
    }
    clearTimeout(entry.timeout);
    desktopPickerRequest = null;
    entry.resolve(target ? { target, cancelled: false } : { target: '', cancelled: true });
    sendJson(response, 200, { ok: true });
  } catch (error) {
    sendJson(response, 400, { error: error.message || 'invalid_picker_result' });
  }
}

async function releaseDesktopTargetPicker(request, response) {
  if (!isLoopbackRequest(request)) {
    sendJson(response, 403, { error: 'picker_not_authorized' });
    return;
  }
  try {
    const payload = await readJsonRequest(request, 4096);
    const entry = desktopPickerRequest;
    if (!entry || payload?.id !== entry.id) {
      sendJson(response, 404, { error: 'picker_request_missing' });
      return;
    }
    entry.offered = false;
    sendJson(response, 200, { ok: true });
  } catch (error) {
    sendJson(response, 400, { error: error.message || 'invalid_picker_release' });
  }
}

async function readJsonRequest(request, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error('request_too_large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function isValidAppState(value) {
  return value?.version === 1
    && Array.isArray(value.profiles)
    && value.profiles.length > 0
    && value.profiles.every((profile) => profile?.format === 'org.streamstation.next.profile' && Array.isArray(profile.pages) && profile.pages.length >= 1 && profile.pages.length <= 10)
    && Number.isInteger(value.activeProfileIndex)
    && value.activeProfileIndex >= 0
    && value.activeProfileIndex < value.profiles.length
    && (value.preferences === undefined || (
      value.preferences && typeof value.preferences === 'object' && !Array.isArray(value.preferences)
      && ['es', 'en'].includes(value.preferences.language)
      && typeof value.preferences.physicalActionsEnabled === 'boolean'
      && typeof value.preferences.autoApplyPageImages === 'boolean'
    ));
}

async function readAppStateFile(file) {
  const info = await stat(file, { bigint: true });
  if (!info.isFile() || info.size > BigInt(maxAppStateBytes)) throw new Error('stored_state_too_large');
  const revision = `${info.size.toString(16)}-${info.mtimeNs.toString(16)}`;
  const serialized = await readFile(file, 'utf8');
  const current = await stat(file, { bigint: true });
  if (`${current.size.toString(16)}-${current.mtimeNs.toString(16)}` !== revision) throw new Error('stored_state_changed');
  const state = JSON.parse(serialized);
  if (!isValidAppState(state)) throw new Error('stored_state_invalid');
  return { state, revision };
}

async function getAppStateRevision(file = appStateFile) {
  const info = await stat(file, { bigint: true });
  if (!info.isFile() || info.size > BigInt(maxAppStateBytes)) throw new Error('stored_state_too_large');
  return `${info.size.toString(16)}-${info.mtimeNs.toString(16)}`;
}

async function readCurrentAppStateRevision() {
  try { return await getAppStateRevision(appStateFile); }
  catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    try { return await getAppStateRevision(appStateBackupFile); }
    catch (backupError) {
      if (backupError?.code === 'ENOENT') return null;
      throw backupError;
    }
  }
}

async function readAppState() {
  try {
    return { ...(await readAppStateFile(appStateFile)), recovered: false };
  } catch (primaryError) {
    try {
      return { ...(await readAppStateFile(appStateBackupFile)), recovered: true };
    } catch (backupError) {
      if (primaryError?.code === 'ENOENT' && backupError?.code === 'ENOENT') return { state: null, recovered: false };
      throw primaryError?.code === 'ENOENT' ? backupError : primaryError;
    }
  }
}

async function writeAppState(state) {
  if (!isValidAppState(state)) throw new Error('invalid_app_state');
  const serialized = JSON.stringify(state);
  if (Buffer.byteLength(serialized, 'utf8') > maxAppStateBytes) throw new Error('app_state_too_large');
  const directory = path.dirname(appStateFile);
  const temporaryFile = `${appStateFile}.${process.pid}.${randomUUID()}.tmp`;
  const backupTemporaryFile = `${appStateBackupFile}.${process.pid}.${randomUUID()}.tmp`;
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(temporaryFile, serialized, { encoding: 'utf8', flag: 'wx' });
    try {
      await copyFile(appStateFile, backupTemporaryFile);
      await rename(backupTemporaryFile, appStateBackupFile);
    } catch {
      await unlink(backupTemporaryFile).catch(() => {});
    }
    await rename(temporaryFile, appStateFile);
    return await getAppStateRevision(appStateFile);
  } catch (error) {
    await unlink(temporaryFile).catch(() => {});
    await unlink(backupTemporaryFile).catch(() => {});
    throw error;
  }
}

function queueAppStateWrite(state) {
  const write = appStateWriteQueue.then(() => writeAppState(state));
  appStateWriteQueue = write.catch(() => {});
  return write;
}

async function updateAppState(request, response) {
  if (!allowedOrigins.has(request.headers.origin)) {
    sendJson(response, 403, { error: 'origin_rejected' });
    return;
  }
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    sendJson(response, 415, { error: 'json_required' });
    return;
  }
  try {
    const state = await readJsonRequest(request, maxAppStateBytes);
    const revision = await queueAppStateWrite(state);
    sendJson(response, 200, { ok: true, revision });
  } catch (error) {
    const status = error.message === 'request_too_large' || error.message === 'app_state_too_large' ? 413
      : error.message === 'invalid_app_state' || error instanceof SyntaxError ? 400 : 500;
    sendJson(response, status, { error: error.message || 'app_state_write_failed' });
  }
}

async function updateDeviceProfile(request, response) {
  if (!allowedOrigins.has(request.headers.origin)) {
    sendJson(response, 403, { error: 'origin_rejected' });
    return;
  }
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    sendJson(response, 415, { error: 'json_required' });
    return;
  }
  try {
    const payload = await readJsonRequest(request);
    const allowedActions = new Set(['system.open', 'system.website', 'system.hotkey', 'system.text', 'multi.action', 'system.switch', 'system.screenOff', 'profile.gotoPage', 'profile.nextPage', 'profile.previousPage', ...Object.keys(mediaVirtualKeys)]);
    const buttons = Array.from({ length: 15 }, (_, index) => {
      const button = payload?.buttons?.[index];
      const actionId = allowedActions.has(button?.actionId) ? button.actionId : null;
      const config = button?.config && typeof button.config === 'object' && !Array.isArray(button.config) ? button.config : {};
      if (!actionId) return null;
      if (actionId === 'system.switch') {
        const tasks = config.tasks;
        const supportedTasks = new Set(['system.open', 'system.website', 'system.hotkey', 'system.text', ...Object.keys(mediaVirtualKeys)]);
        if (!Array.isArray(tasks) || tasks.length !== 2 || tasks.some((task) => !supportedTasks.has(task?.actionId))) return null;
        return { actionId, config: { tasks: tasks.map((task) => ({ actionId: task.actionId, config: task.config && typeof task.config === 'object' && !Array.isArray(task.config) ? task.config : {} })) } };
      }
      if (actionId === 'multi.action') {
        const steps = config.steps;
        if (!Array.isArray(steps) || steps.length > 12) return null;
        const supportedStepActions = new Set(['system.open', 'system.website', 'system.hotkey', 'system.text', ...Object.keys(mediaVirtualKeys)]);
        const safeSteps = steps.map((step) => {
          if (step?.type === 'wait') return Number.isInteger(step.durationMs) && step.durationMs >= 0 && step.durationMs <= 60000 ? { type: 'wait', durationMs: step.durationMs } : { invalid: true };
          if (step?.type === 'condition') {
            const conditionPath = step?.condition?.path;
            if (step?.condition?.kind !== 'fileExists' || typeof conditionPath !== 'string' || !conditionPath.trim() || conditionPath.length > 2048 || /[\0\r\n]/.test(conditionPath)) return { invalid: true };
            const sanitizeBranch = (branch) => Array.isArray(branch) && branch.length <= 12 ? branch.map((item) => ({ actionId: supportedStepActions.has(item?.actionId) ? item.actionId : null, config: item?.config && typeof item.config === 'object' && !Array.isArray(item.config) ? item.config : {}, delayAfterMs: Number.isInteger(item?.delayAfterMs) ? Math.max(0, Math.min(10000, item.delayAfterMs)) : 0 })) : [];
            const thenSteps = sanitizeBranch(step.thenSteps);
            const elseSteps = sanitizeBranch(step.elseSteps);
            if (thenSteps.some((item) => !item.actionId) || elseSteps.some((item) => !item.actionId)) return { invalid: true };
            return { type: 'condition', condition: { kind: 'fileExists', path: conditionPath }, thenSteps, elseSteps };
          }
          return {
            actionId: supportedStepActions.has(step?.actionId) ? step.actionId : null,
            config: step?.config && typeof step.config === 'object' && !Array.isArray(step.config) ? step.config : {},
            delayAfterMs: Number.isInteger(step?.delayAfterMs) ? Math.max(0, Math.min(10000, step.delayAfterMs)) : 0,
          };
        });
        if (safeSteps.some((step) => step.invalid || (!step.type && !step.actionId))) return null;
        return { actionId, config: { steps: safeSteps } };
      }
      return { actionId, config };
    });
    deviceProfileSnapshot = { physicalActionsEnabled: payload?.physicalActionsEnabled === true, buttons };
    switchActionState.clear();
    sendJson(response, 200, { ok: true });
  } catch (error) {
    sendJson(response, error.message === 'request_too_large' ? 413 : 400, { error: error.message || 'invalid_json' });
  }
}

function decodeSs550Jpeg(payload) {
  if (typeof payload !== 'string' || payload.length > 350_000
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload)) {
    throw new Error('invalid_jpeg');
  }
  const jpeg = Buffer.from(payload, 'base64');
  if (jpeg.length < 4 || jpeg.length > 256 * 1024 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8
    || jpeg[jpeg.length - 2] !== 0xff || jpeg[jpeg.length - 1] !== 0xd9) throw new Error('invalid_jpeg');
  return jpeg;
}

async function sendDeviceImage(request, response) {
  if (!allowedOrigins.has(request.headers.origin)) {
    sendJson(response, 403, { error: 'origin_rejected' });
    return;
  }
  if (deviceHostState !== 'connected') {
    sendJson(response, 409, { error: 'device_not_connected' });
    return;
  }
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    sendJson(response, 415, { error: 'json_required' });
    return;
  }
  try {
    const payload = await readJsonRequest(request, 384 * 1024);
    const physicalKey = Number(payload?.physicalKey);
    if (!Number.isInteger(physicalKey) || physicalKey < 1 || physicalKey > 15) throw new Error('invalid_physical_key');
    const slot = ss550ReferenceImageSlot(physicalKey);
    if (!slot) throw new Error('invalid_image_slot');
    const jpeg = decodeSs550Jpeg(payload?.jpegBase64);
    const reports = createSs550WindowsHidImageSequenceCandidate(slot, jpeg);
    const queuedSequence = deviceOutputQueue.enqueue(() => writeDeviceReports(reports));
    await queuedSequence;
    sendJson(response, 200, { ok: true, physicalKey, imageSlot: slot, reports: reports.length });
  } catch (error) {
    const clientErrors = new Set(['invalid_physical_key', 'invalid_image_slot', 'invalid_jpeg']);
    const status = error.message === 'request_too_large' ? 413
      : error.message === 'device_not_connected' ? 409
        : error instanceof SyntaxError || clientErrors.has(error.message) ? 400
          : 502;
    sendJson(response, status, { error: error.message || 'image_send_failed' });
  }
}

async function sendDeviceImages(request, response) {
  if (!allowedOrigins.has(request.headers.origin)) {
    sendJson(response, 403, { error: 'origin_rejected' });
    return;
  }
  if (deviceHostState !== 'connected') {
    sendJson(response, 409, { error: 'device_not_connected' });
    return;
  }
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    sendJson(response, 415, { error: 'json_required' });
    return;
  }
  let sent = 0;
  let failedKey = 0;
  try {
    const payload = await readJsonRequest(request, 6 * 1024 * 1024);
    if (!Array.isArray(payload?.images) || payload.images.length < 1 || payload.images.length > 15
      || (payload.clearBeforeSync !== undefined && typeof payload.clearBeforeSync !== 'boolean')) {
      throw new Error('invalid_image_batch');
    }
    const seenKeys = new Set();
    const sequences = payload.images.map((image) => {
      const physicalKey = Number(image?.physicalKey);
      if (!Number.isInteger(physicalKey) || physicalKey < 1 || physicalKey > 15 || seenKeys.has(physicalKey)) {
        throw new Error('invalid_physical_key');
      }
      seenKeys.add(physicalKey);
      const slot = ss550ReferenceImageSlot(physicalKey);
      if (!slot) throw new Error('invalid_image_slot');
      return { physicalKey, slot, reports: createSs550WindowsHidImageSequenceCandidate(slot, decodeSs550Jpeg(image?.jpegBase64)) };
    });

    const queuedSequence = deviceOutputQueue.enqueue(async () => {
      if (payload.clearBeforeSync) {
        const reports = createSs550WindowsHidClearAllSequenceCandidate();
        await writeDeviceReports(reports);
      }
      for (const sequence of sequences) {
        failedKey = sequence.physicalKey;
        await writeDeviceReports(sequence.reports);
        sent += 1;
      }
    });
    await queuedSequence;
    sendJson(response, 200, { ok: true, sent, total: sequences.length, physicalKeys: sequences.map(({ physicalKey }) => physicalKey) });
  } catch (error) {
    const clientErrors = new Set(['invalid_image_batch', 'invalid_physical_key', 'invalid_image_slot', 'invalid_jpeg']);
    const status = error.message === 'request_too_large' ? 413
      : error.message === 'device_not_connected' ? 409
        : error instanceof SyntaxError || clientErrors.has(error.message) ? 400
          : 502;
    sendJson(response, status, { error: error.message || 'image_send_failed', sent, failedKey });
  }
}

async function sendDeviceCommand(request, response, createReports, successPayload = {}) {
  if (!allowedOrigins.has(request.headers.origin)) {
    sendJson(response, 403, { error: 'origin_rejected' });
    return;
  }
  if (deviceHostState !== 'connected') {
    sendJson(response, 409, { error: 'device_not_connected' });
    return;
  }
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    sendJson(response, 415, { error: 'json_required' });
    return;
  }
  try {
    const payload = await readJsonRequest(request, 4096);
    const reports = createReports(payload);
    if (!Array.isArray(reports) || reports.length === 0) throw new Error('empty_device_command');
    const queuedSequence = deviceOutputQueue.enqueue(() => writeDeviceReports(reports));
    await queuedSequence;
    sendJson(response, 200, { ok: true, reports: reports.length, ...successPayload(payload) });
  } catch (error) {
    const clientError = error instanceof RangeError || error.message === 'clear_confirmation_required';
    const status = error.message === 'request_too_large' ? 413
      : error.message === 'device_not_connected' ? 409
        : error instanceof SyntaxError || clientError ? 400
          : 502;
    sendJson(response, status, { error: error.message || 'device_command_failed' });
  }
}

async function setDeviceBrightness(request, response) {
  await sendDeviceCommand(request, response, (payload) => {
    const brightness = payload?.brightness;
    if (!Number.isInteger(brightness) || brightness < 0 || brightness > 100) {
      throw new RangeError('invalid_brightness');
    }
    return createSs550WindowsHidBrightnessSequenceCandidate(brightness);
  }, (payload) => ({ brightness: payload.brightness }));
}

async function wakeDeviceDisplay(request, response) {
  await sendDeviceCommand(request, response, () => createSs550WindowsHidWakeDisplayCandidate(), () => ({ awake: true }));
}

async function clearDeviceKeys(request, response) {
  await sendDeviceCommand(request, response, (payload) => {
    if (payload?.confirmed !== true) throw new Error('clear_confirmation_required');
    return createSs550WindowsHidClearAllSequenceCandidate();
  }, () => ({ cleared: true }));
}

async function importLegacyProfile(request, response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32 * 1024 * 1024) {
      sendJson(response, 413, { error: 'El perfil supera el límite de 32 MB.' });
      request.resume();
      return;
    }
    chunks.push(chunk);
  }
  try {
    const archive = Buffer.concat(chunks);
    sendJson(response, 200, importLegacyArchive(archive));
  } catch (error) {
    sendJson(response, 400, { error: error.message || 'No se pudo leer el perfil.' });
  }
}

function importLegacyArchive(archive) {
  const manifest = readZipManifest(archive);
  const legacyPages = readLegacyPageManifests(archive, manifest);
  const extracted = extractReferencedImages(archive, legacyPages.pageManifests.filter(Boolean));
  const profile = convertLegacyProfile(manifest, extracted.assets, legacyPages.pageManifests, legacyPages.missing);
  profile.legacy.missingAssets = extracted.missing;
  profile.legacy.originalPackage = {
    mediaType: 'application/vnd.streamstation.profile+zip',
    size: archive.length,
    data: archive.toString('base64'),
  };
  return profile;
}

async function importStreamDockDirectoryProfile(request, response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 48 * 1024 * 1024) {
      sendJson(response, 413, { error: 'La carpeta de perfil supera el límite de 48 MB.' });
      request.resume();
      return;
    }
    chunks.push(chunk);
  }
  try {
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!Array.isArray(payload?.files) || payload.files.length < 1 || payload.files.length > 2048) {
      throw new Error('La carpeta no contiene una lista válida de archivos.');
    }
    let totalBytes = 0;
    const seen = new Set();
    const files = payload.files.map((file) => {
      if (typeof file?.path !== 'string' || typeof file?.data !== 'string') throw new Error('Archivo de perfil no válido.');
      const normalized = file.path.replaceAll('\\', '/');
      const segments = normalized.split('/');
      if (!normalized || normalized.startsWith('/') || segments.some((part) => !part || part === '.' || part === '..') || normalized.includes('\0')) {
        throw new Error('La carpeta contiene una ruta no válida.');
      }
      if (seen.has(normalized)) throw new Error('La carpeta contiene rutas repetidas.');
      seen.add(normalized);
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.data)) throw new Error('Un archivo tiene datos codificados no válidos.');
      const bytes = Buffer.from(file.data, 'base64');
      totalBytes += bytes.length;
      if (totalBytes > 32 * 1024 * 1024) throw new Error('El perfil supera el límite de 32 MB.');
      return { path: normalized, bytes };
    });
    if (!seen.has('manifest.json')) throw new Error('La carpeta no contiene manifest.json en la raíz.');
    const archive = createStoredZip(files);
    if (archive.length > 32 * 1024 * 1024) throw new Error('El perfil supera el límite de 32 MB.');
    sendJson(response, 200, importLegacyArchive(archive));
  } catch (error) {
    sendJson(response, 400, { error: error.message || 'No se pudo leer la carpeta del perfil.' });
  }
}

async function listBuiltinKeyIcons() {
  const iconRoot = path.join(root, 'icons', 'keys');
  const colorDirectories = await readdir(iconRoot, { withFileTypes: true });
  const icons = [];
  for (const colorDirectory of colorDirectories) {
    const color = colorDirectory.name;
    if (!colorDirectory.isDirectory() || !/^[a-z0-9-]{1,32}$/i.test(color)) continue;
    for (const format of ['svg', 'png']) {
      const formatDirectory = path.join(iconRoot, color, format);
      let files;
      try { files = await readdir(formatDirectory, { withFileTypes: true }); }
      catch (error) { if (error?.code === 'ENOENT') continue; throw error; }
      for (const file of files) {
        if (!file.isFile() || path.extname(file.name).toLowerCase() !== `.${format}`) continue;
        const name = path.basename(file.name, path.extname(file.name)).toLowerCase();
        if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) continue;
        icons.push({
          name,
          color: color.toLowerCase(),
          format,
          mimeType: format === 'svg' ? 'image/svg+xml' : 'image/png',
          src: `/icons/keys/${encodeURIComponent(color)}/${format}/${encodeURIComponent(file.name)}`,
        });
      }
    }
  }
  return icons.sort((left, right) => left.color.localeCompare(right.color) || left.name.localeCompare(right.name) || left.format.localeCompare(right.format));
}

const server = http.createServer(async (request, response) => {
  const pathname = new URL(request.url || '/', `http://${host}:${port}`).pathname;
  if (request.method === 'GET' && pathname === '/api/icons/catalog') {
    if (request.headers.origin && !allowedOrigins.has(request.headers.origin)) {
      sendJson(response, 403, { error: 'origin_rejected' });
      return;
    }
    try { sendJson(response, 200, { icons: await listBuiltinKeyIcons() }); }
    catch (error) { sendJson(response, 500, { error: error.message || 'icon_catalog_unavailable' }); }
    return;
  }
  if (request.method === 'GET' && pathname === '/api/system/applications') {
    if (request.headers.origin && !allowedOrigins.has(request.headers.origin)) {
      sendJson(response, 403, { error: 'origin_rejected' });
      return;
    }
    try { sendJson(response, 200, { applications: await listInstalledApplications() }); }
    catch (error) { sendJson(response, 500, { error: error.message || 'application_catalog_unavailable' }); }
    return;
  }
  if (request.method === 'GET' && pathname === '/api/internal/desktop-picker') {
    await pollDesktopTargetPicker(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/internal/desktop-picker/result') {
    await completeDesktopTargetPicker(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/internal/desktop-picker/release') {
    await releaseDesktopTargetPicker(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/desktop/pick-target') {
    await requestDesktopTarget(request, response);
    return;
  }
  if (request.method === 'GET' && pathname === '/api/app-state') {
    try {
      sendJson(response, 200, await readAppState());
    } catch (error) {
      sendJson(response, 500, { error: error.message || 'app_state_read_failed' });
    }
    return;
  }
  if (request.method === 'GET' && pathname === '/api/app-state/revision') {
    if (request.headers.origin && !allowedOrigins.has(request.headers.origin)) {
      sendJson(response, 403, { error: 'origin_rejected' });
      return;
    }
    try {
      sendJson(response, 200, { revision: await readCurrentAppStateRevision() });
    } catch (error) {
      sendJson(response, 500, { error: error.message || 'app_state_revision_unavailable' });
    }
    return;
  }
  if (request.method === 'POST' && pathname === '/api/system/stats/provider') {
    const providerToken = process.env.STREAM_STATION_SHUTDOWN_TOKEN;
    if (!providerToken || request.headers['x-stream-station-shutdown'] !== providerToken) {
      sendJson(response, 403, { error: 'stats_provider_not_authorized' });
      return;
    }
    try {
      const payload = await readJsonRequest(request, 4096);
      const finiteOrNull = (value, maximum) => value === null || value === undefined || value === ''
        ? null
        : Number.isFinite(Number(value)) ? Math.max(0, Math.min(maximum, Number(value))) : null;
      hostProvidedStats = {
        gpu: finiteOrNull(payload.gpu, 100),
        down: finiteOrNull(payload.down, 1_000_000_000_000),
        up: finiteOrNull(payload.up, 1_000_000_000_000),
        sampledAt: Date.now(),
      };
      sendJson(response, 200, { ok: true });
    } catch (error) {
      sendJson(response, 400, { error: error.message || 'invalid_stats_payload' });
    }
    return;
  }
  if (request.method === 'GET' && pathname === '/api/system/stats') {
    if (request.headers.origin && !allowedOrigins.has(request.headers.origin)) {
      sendJson(response, 403, { error: 'origin_rejected' });
      return;
    }
    try { sendJson(response, 200, await getSystemStats()); }
    catch (error) {
      const detail = String(error?.message || error || 'unknown_error').slice(0, 240);
      console.error(`[system-stats] ${detail}`);
      sendJson(response, 500, { error: 'system_stats_unavailable', detail });
    }
    return;
  }
  if (request.method === 'POST' && pathname === '/api/app-state') {
    await updateAppState(request, response);
    return;
  }
  if (request.method === 'GET' && pathname === '/api/device/status') {
    sendJson(response, 200, getDeviceStatus());
    return;
  }
  if (request.method === 'GET' && pathname === '/api/device/events') {
    if (request.headers.origin && !allowedOrigins.has(request.headers.origin)) {
      sendJson(response, 403, { error: 'origin_rejected' });
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    response.write(`data: ${JSON.stringify({ event: 'status', ...getDeviceStatus() })}\n\n`);
    deviceEventClients.add(response);
    const heartbeat = setInterval(() => {
      if (response.destroyed || !response.write(': keep-alive\n\n')) {
        clearInterval(heartbeat);
        deviceEventClients.delete(response);
        if (!response.destroyed) response.destroy();
      }
    }, 15_000);
    heartbeat.unref?.();
    response.on('close', () => {
      clearInterval(heartbeat);
      deviceEventClients.delete(response);
    });
    return;
  }
  if (request.method === 'POST' && pathname === '/api/device/connect') {
    if (!allowedOrigins.has(request.headers.origin)) {
      sendJson(response, 403, { error: 'origin_rejected' });
      return;
    }
    try {
      startDeviceHost();
      sendJson(response, 202, { ok: true, ...getDeviceStatus() });
    } catch (error) {
      sendJson(response, 500, { error: error.message || 'device_host_failed' });
    }
    return;
  }
  if (request.method === 'POST' && pathname === '/api/device/disconnect') {
    if (!allowedOrigins.has(request.headers.origin)) {
      sendJson(response, 403, { error: 'origin_rejected' });
      return;
    }
    await stopDeviceHost();
    sendJson(response, 200, { ok: true, ...getDeviceStatus() });
    return;
  }
  if (request.method === 'POST' && pathname === '/api/shutdown') {
    const shutdownToken = process.env.STREAM_STATION_SHUTDOWN_TOKEN;
    if (!shutdownToken || request.headers['x-stream-station-shutdown'] !== shutdownToken) {
      sendJson(response, 403, { error: 'shutdown_not_authorized' });
      return;
    }
    await stopDeviceHost();
    sendJson(response, 200, { ok: true });
    for (const client of deviceEventClients) client.end();
    deviceEventClients.clear();
    setImmediate(() => server.close(() => process.exit(0)));
    return;
  }
  if (request.method === 'POST' && pathname === '/api/device/profile') {
    await updateDeviceProfile(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/device/image') {
    await sendDeviceImage(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/device/images') {
    await sendDeviceImages(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/device/brightness') {
    await setDeviceBrightness(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/device/wake') {
    await wakeDeviceDisplay(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/device/clear') {
    await clearDeviceKeys(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/import-streamdock-profile') {
    await importLegacyProfile(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/import-streamdock-directory-profile') {
    await importStreamDockDirectoryProfile(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/execute-action') {
    await executeAction(request, response);
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
    return;
  }

  const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const target = path.resolve(root, `.${relative}`);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  const relativeFile = path.relative(root, target);
  const extension = path.extname(target);
  const isPublicDirectoryAsset = (
    (relativeFile.startsWith(`ui${path.sep}`) && ['.js', '.css'].includes(extension)) ||
    (relativeFile.startsWith(`plugins${path.sep}`) && extension === '.json') ||
    (relativeFile.startsWith(`device${path.sep}`) && extension === '.js') ||
    (relativeFile.startsWith(`icons${path.sep}`) && ['.png', '.svg'].includes(extension))
  );
  if (!['index.html', 'manifest.webmanifest'].includes(relativeFile) && !isPublicDirectoryAsset) {
    response.writeHead(404).end('Not found');
    return;
  }

  try {
    const info = await stat(target);
    if (!info.isFile()) throw new Error('Not a file');
    const body = await readFile(target);
    response.writeHead(200, {
      'Content-Type': types.get(path.extname(target)) || 'application/octet-stream',
      'Content-Length': body.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    if (request.method === 'HEAD') response.end();
    else response.end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
});

server.listen(port, host, () => {
  console.log(`Stream Station Next: http://${host}:${port}`);
  console.log('Loopback only. The native HID host stays connected after the browser closes; Ctrl+C stops both.');
});
server.on('error', (error) => {
  console.error(`Stream Station Next could not listen on ${host}:${port}: ${error.code || 'server_error'}: ${error.message}`);
  process.exitCode = 1;
  void stopDeviceHost();
});

process.once('SIGINT', () => {
  void stopDeviceHost().finally(() => server.close(() => process.exit(0)));
});
process.once('SIGTERM', () => {
  void stopDeviceHost().finally(() => server.close(() => process.exit(0)));
});

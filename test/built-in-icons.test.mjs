import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function reservePort() {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer(url, child) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Server exited during startup (${child.exitCode}).`);
    try {
      const response = await fetch(`${url}/api/icons/catalog`);
      if (response.ok) return;
    } catch { /* The listener may still be starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Server did not become ready.');
}

test('built-in icon catalog and app icons are served as image assets', async (t) => {
  const dataRoot = await mkdtemp(path.join(os.tmpdir(), 'stream-station-next-icons-'));
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(projectRoot, 'server.mjs')], {
    cwd: projectRoot,
    env: { ...process.env, LOCALAPPDATA: dataRoot, STREAM_STATION_PORT: String(port) },
    stdio: 'ignore',
    windowsHide: true
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    assert.ok(path.resolve(dataRoot).startsWith(path.resolve(os.tmpdir())), 'temporary data must stay under the system temp directory');
    await rm(dataRoot, { recursive: true, force: true });
  });

  await waitForServer(baseUrl, child);
  const catalogResponse = await fetch(`${baseUrl}/api/icons/catalog`, { headers: { Origin: baseUrl } });
  assert.equal(catalogResponse.status, 200);
  const catalog = await catalogResponse.json();
  assert.ok(Array.isArray(catalog.icons) && catalog.icons.length >= 100);

  const vector = catalog.icons.find((icon) => icon.color === 'cyan' && icon.name === 'mic' && icon.format === 'svg');
  assert.ok(vector);
  const vectorResponse = await fetch(`${baseUrl}${vector.src}`);
  assert.equal(vectorResponse.status, 200);
  assert.equal(vectorResponse.headers.get('content-type'), 'image/svg+xml');
  assert.match(await vectorResponse.text(), /^<svg\b/);

  const appIconResponse = await fetch(`${baseUrl}/icons/app/app-icon-512.png`);
  assert.equal(appIconResponse.status, 200);
  assert.equal(appIconResponse.headers.get('content-type'), 'image/png');
  const appIconBytes = new Uint8Array(await appIconResponse.arrayBuffer());
  assert.deepEqual([...appIconBytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
});

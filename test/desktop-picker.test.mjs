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

async function waitForServer(baseUrl, child) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Server exited during startup (${child.exitCode}).`);
    try {
      const response = await fetch(`${baseUrl}/api/app-state/revision`);
      if (response.ok) return;
    } catch { /* The listener may still be starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Server did not become ready.');
}

test('desktop picker is offered once until its request completes', async (t) => {
  const dataRoot = await mkdtemp(path.join(os.tmpdir(), 'stream-station-next-picker-'));
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(projectRoot, 'server.mjs')], {
    cwd: projectRoot,
    env: { ...process.env, LOCALAPPDATA: dataRoot, STREAM_STATION_PORT: String(port) },
    stdio: 'ignore',
    windowsHide: true,
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    assert.ok(path.resolve(dataRoot).startsWith(path.resolve(os.tmpdir())), 'temporary picker state must stay under the system temp directory');
    await rm(dataRoot, { recursive: true, force: true });
  });

  await waitForServer(baseUrl, child);
  const pendingSelection = fetch(`${baseUrl}/api/desktop/pick-target`, {
    method: 'POST',
    headers: { Origin: baseUrl },
  });
  const firstOffer = await fetch(`${baseUrl}/api/internal/desktop-picker`);
  const firstOfferBody = await firstOffer.json();
  assert.equal(firstOfferBody.pending, true);
  assert.equal(typeof firstOfferBody.id, 'string');

  for (let poll = 0; poll < 20; poll += 1) {
    const response = await fetch(`${baseUrl}/api/internal/desktop-picker`);
    assert.deepEqual(await response.json(), { pending: false });
  }

  const completed = await fetch(`${baseUrl}/api/internal/desktop-picker/result`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: firstOfferBody.id, target: '' }),
  });
  assert.equal(completed.status, 200);
  assert.deepEqual(await completed.json(), { ok: true });
  const pickerResult = await pendingSelection;
  assert.equal(pickerResult.status, 200);
  assert.deepEqual(await pickerResult.json(), { target: '', cancelled: true });
});

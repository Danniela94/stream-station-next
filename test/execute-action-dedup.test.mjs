import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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

async function sendRepeatedRequests(baseUrl, actionId, config, count = 20) {
  const body = JSON.stringify({ actionId, config });
  const responses = await Promise.all(Array.from({ length: count }, () => fetch(`${baseUrl}/api/execute-action`, {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body,
  })));
  for (const response of responses) {
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    assert.deepEqual(result, { ok: true });
  }
}

async function runFakeTray(baseUrl, token, shouldStop) {
  const headers = { 'x-stream-station-shutdown': token };
  while (!shouldStop()) {
    try {
      const response = await fetch(`${baseUrl}/api/internal/desktop-launch/next`, { headers });
      const request = response.ok ? await response.json() : null;
      if (request?.pending) {
        let result;
        try {
          await new Promise((resolve, reject) => {
            const child = spawn('cmd.exe', ['/d', '/c', request.target], { stdio: 'ignore', windowsHide: true });
            child.once('error', reject);
            child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`cmd_exit_${code}`)));
          });
          result = { id: request.id, ok: true };
        } catch (error) {
          result = { id: request.id, ok: false, code: 'test_launcher_failed', detail: error.message };
        }
        await fetch(`${baseUrl}/api/internal/desktop-launch/result`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(result),
        });
        continue;
      }
    } catch { /* The local test server may still be shutting down. */ }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

test('execute-action launches the same target once for duplicate direct and macro requests', { skip: process.platform !== 'win32' }, async (t) => {
  const dataRoot = await mkdtemp(path.join(os.tmpdir(), 'stream-station-next-action-dedup-'));
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const launcher = path.join(dataRoot, 'count-launch.cmd');
  const marker = path.join(dataRoot, 'launch-count.txt');
  const shutdownToken = `test-${Date.now()}-${Math.random()}`;
  await writeFile(launcher, '@echo off\r\necho launch>>"%~dp0launch-count.txt"\r\n', 'ascii');

  const child = spawn(process.execPath, [path.join(projectRoot, 'server.mjs')], {
    cwd: projectRoot,
    env: { ...process.env, LOCALAPPDATA: dataRoot, STREAM_STATION_PORT: String(port), STREAM_STATION_SHUTDOWN_TOKEN: shutdownToken },
    stdio: 'ignore',
    windowsHide: true,
  });
  let stopTray = false;
  let trayFailure = null;
  const fakeTray = runFakeTray(baseUrl, shutdownToken, () => stopTray).catch((error) => { trayFailure = error; });
  t.after(async () => {
    stopTray = true;
    await fakeTray;
    if (child.exitCode === null) {
      child.kill();
      await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    assert.ok(path.resolve(dataRoot).startsWith(path.resolve(os.tmpdir())), 'temporary action files must stay under the system temp directory');
    await rm(dataRoot, { recursive: true, force: true });
    assert.equal(trayFailure, null);
  });

  await waitForServer(baseUrl, child);
  const direct = { target: launcher };
  await sendRepeatedRequests(baseUrl, 'system.open', direct);
  await new Promise((resolve) => setTimeout(resolve, 200));
  let launchCount = (await readFile(marker, 'utf8')).trim().split(/\r?\n/).filter(Boolean).length;
  assert.equal(launchCount, 1);

  const multiAction = { steps: [{ actionId: 'system.open', config: direct, delayAfterMs: 0 }] };
  await sendRepeatedRequests(baseUrl, 'multi.action', multiAction);
  await new Promise((resolve) => setTimeout(resolve, 200));
  launchCount = (await readFile(marker, 'utf8')).trim().split(/\r?\n/).filter(Boolean).length;
  assert.equal(launchCount, 2);
});

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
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
      const response = await fetch(`${url}/api/app-state/revision`);
      if (response.ok) return;
    } catch { /* The listener may still be starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Server did not become ready.');
}

function appState(profileName) {
  return {
    version: 1,
    profiles: [{
      format: 'org.streamstation.next.profile',
      version: 1,
      name: profileName,
      activePage: 0,
      pages: [{ name: '1', buttons: Array(15).fill(null) }]
    }],
    activeProfileIndex: 0,
    preferences: { language: 'es', physicalActionsEnabled: false, autoApplyPageImages: true }
  };
}

test('app-state writes stay atomic and valid under concurrent requests', async (t) => {
  const dataRoot = await mkdtemp(path.join(os.tmpdir(), 'stream-station-next-revision-'));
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
  const headers = { Origin: baseUrl, 'Content-Type': 'application/json' };
  const firstWrite = await fetch(`${baseUrl}/api/app-state`, {
    method: 'POST', headers, body: JSON.stringify(appState('Perfil A'))
  });
  assert.equal(firstWrite.status, 200);
  const firstRevision = (await firstWrite.json()).revision;
  assert.equal(typeof firstRevision, 'string');

  const revisionResponse = await fetch(`${baseUrl}/api/app-state/revision`);
  assert.equal(revisionResponse.status, 200);
  assert.equal((await revisionResponse.json()).revision, firstRevision);

  const secondWrite = await fetch(`${baseUrl}/api/app-state`, {
    method: 'POST', headers, body: JSON.stringify(appState('Perfil B'))
  });
  assert.equal(secondWrite.status, 200);
  const secondRevision = (await secondWrite.json()).revision;
  assert.notEqual(secondRevision, firstRevision);

  const fullState = await fetch(`${baseUrl}/api/app-state`);
  assert.equal(fullState.status, 200);
  const saved = await fullState.json();
  assert.equal(saved.revision, secondRevision);
  assert.equal(saved.state.profiles[0].name, 'Perfil B');

  const concurrentNames = Array.from({ length: 8 }, (_, index) => `Perfil concurrente ${index + 1}`);
  const concurrentResponses = await Promise.all(concurrentNames.map((name) => fetch(`${baseUrl}/api/app-state`, {
    method: 'POST', headers, body: JSON.stringify(appState(name))
  })));
  assert.deepEqual(concurrentResponses.map((response) => response.status), Array(8).fill(200));
  const concurrentResults = await Promise.all(concurrentResponses.map((response) => response.json()));
  assert.ok(concurrentResults.every((result) => typeof result.revision === 'string'));

  const finalStateResponse = await fetch(`${baseUrl}/api/app-state`);
  assert.equal(finalStateResponse.status, 200);
  const finalState = await finalStateResponse.json();
  assert.ok(concurrentNames.includes(finalState.state.profiles[0].name));

  const storedFile = path.join(dataRoot, 'Stream Station Next', 'app-state.json');
  const backup = JSON.parse(await readFile(`${storedFile}.bak`, 'utf8'));
  assert.ok(concurrentNames.concat('Perfil B').includes(backup.profiles[0].name));
});

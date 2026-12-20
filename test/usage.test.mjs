import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import path from 'node:path';
import os from 'node:os';
import { claudeBridge, claudeLimits, codexLimits, readCodex, usageMonitor } from '../server/usage.mjs';
import { usageModel, createUsageClient } from '../ui/usage.js';

test('Codex selects the correct bucket by duration and preserves genuine zeroes', () => {
  const sample = codexLimits({rateLimitsByLimitId:{codex:{
    primary:{windowDurationMins:10080,usedPercent:81,resetsAt:555},
    secondary:{windowDurationMins:300,usedPercent:0,resetsAt:123}
  }},rateLimits:{primary:{usedPercent:8}}});
  assert.deepEqual(sample.short, {used:0,reset:123,minutes:300});
  assert.deepEqual(sample.week, {used:81,reset:555,minutes:10080});
  assert.equal(codexLimits({rateLimits:{primary:{usedPercent:7,windowDurationMins:60}}}).short,null);
  assert.equal(claudeLimits({five_hour:{used_percentage:null}}).short,null);
});

test('Codex stdio handshake reads only limits and closes the app server', async () => {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stdin = new PassThrough();
  let killed = false;
  child.kill = () => { killed = true; };
  const calls = [];
  child.stdin.on('data', line => {
    const msg = JSON.parse(line);
    calls.push(msg.method);
    if (msg.id) queueMicrotask(() => {
      child.stdout.write('not-json\n');
      child.stdout.write(JSON.stringify({id:msg.id,result:{extra:'private',rateLimits:{primary:{usedPercent:14}}}})+'\n');
    });
  });
  const result = await readCodex(async () => 'fake',() => child);
  assert.deepEqual(calls,['initialize','initialized','account/rateLimits/read']);
  assert.equal(result.short.used,14);
  assert.equal(result.extra,undefined);
  assert.ok(killed);
});

test('one request per provider, cooldown on key presses and stale fallback on failure', async () => {
  let calls = 0;
  let now = 0;
  const monitor = usageMonitor({codex:async () => {
    if (++calls > 1) throw new Error('sensitive detail');
    return {short:{used:1},sampledAt:123};
  }},() => now);
  const [a,b] = await Promise.all([monitor.read('codex'),monitor.read('codex',true)]);
  assert.equal(a,b);
  now += 9999;
  await monitor.read('codex',true);
  assert.equal(calls,1);
  now += 1;
  const stale = await monitor.read('codex',true);
  assert.equal(stale.error,'offline');
  assert.equal(stale.short.used,1);
  assert.equal(stale.sampledAt,123);
  assert.throws(()=>monitor.read('constructor'),/invalid_provider/);
});

test('meter selects largest consumed window, counts down and drops expired data', () => {
  const data = {sampledAt:1000,short:{used:0,reset:3701},week:{used:96,reset:86401}};
  const dual = usageModel({},data,'es',1000);
  assert.deepEqual(dual.rows.map(r=>r.time),['1h 2m','1d 0h']);
  const highest = usageModel({mode:'remaining',view:'highest'},data,'es',1000);
  assert.equal(highest.rows[0].text,'4%');
  assert.equal(highest.rows[0].key,'week');
  assert.equal(usageModel({view:'short'},data,'es',3701000).message,'Sin datos');
  assert.equal(usageModel({},data,'es',3701000).stale,true);
  assert.equal(usageModel({view:'week'},null,'es',0).message,'Cargando');
  assert.equal(usageModel({}, {link:'available'},'es',0).message,'Vincular');
});

test('only polls visible providers, shares in-flight reads and suppresses updates during sleep', async () => {
  let active = true, updates = 0, reads = 0, done;
  const client = createUsageClient({
    active:()=>active, changed:()=>updates++,
    getButtons:()=>[{actionId:'usage.codex'},{actionId:'usage.codex'},null],
    request:()=>{reads++;return new Promise(resolve=>{done=resolve;});}
  });
  client.restart();
  const request = client.refresh('codex',true);
  active = false;
  client.restart();
  done({sampledAt:42});
  await request;
  assert.equal(updates,0);
  assert.equal(reads,1);
  assert.equal(client.get('codex').sampledAt,42);
});

test('Claude opt-in preserves other settings, backs up, exports numeric limits only and can be removed', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(),'next-claude-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const settings = path.join(dir,'settings.json');
  const original = '{"theme":"dark"}';
  await writeFile(settings,original);
  const bridge = claudeBridge(path.join(dir,'Stream Station Next'),dir);
  assert.equal((await bridge.read()).link,'available');
  await bridge.configure(true);
  const config = JSON.parse(await readFile(settings));
  assert.equal(config.theme,'dark');
  assert.equal(config.statusLine.type,'command');
  const backup = (await readdir(dir)).find(f=>f.includes('backup'));
  assert.equal(await readFile(path.join(dir,backup),'utf8'),original);
  const run = spawnSync(process.execPath,[path.join(dir,'Stream Station Next','claude-statusline.cjs')],{
    input:JSON.stringify({secret:'private',rate_limits:{five_hour:{used_percentage:0,resets_at:1234},seven_day:{used_percentage:82}}}),
    windowsHide:true,encoding:'utf8'
  });
  assert.equal(run.status,0,run.stderr);
  assert.equal(run.stdout,'5h 0% | 7d 82%');
  const data = await bridge.read();
  assert.equal(data.link,'connected');
  assert.equal(data.short.used,0);
  assert.equal(data.week.used,82);
  assert.doesNotMatch(await readFile(path.join(dir,'Stream Station Next','claude-usage.json'),'utf8'),/private|secret/);
  await bridge.configure(false);
  assert.deepEqual(JSON.parse(await readFile(settings)),{theme:'dark'});
  assert.equal((await bridge.read()).week,null);
  await writeFile(settings,'{"statusLine":{"type":"command","command":"my own"}}');
  await assert.rejects(bridge.configure(true),/custom/);
  await assert.rejects(bridge.configure(false),/custom/);
  assert.equal(JSON.parse(await readFile(settings)).statusLine.command,'my own');
});

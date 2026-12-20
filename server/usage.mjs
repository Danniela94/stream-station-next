import { execFile, spawn } from 'node:child_process';
import { access, copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';

function quota(percent, reset, minutes) {
  if (!Number.isFinite(percent) || percent < 0) return null;
  return { used: Math.min(percent, 100), reset: Number.isSafeInteger(reset) && reset > 0 ? reset : null, minutes };
}

export function codexLimits(result) {
  const limits = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits;
  const windows = [limits?.primary, limits?.secondary].filter(Boolean);
  const pick = (minutes, fallback) => {
    const w = windows.find(item => item.windowDurationMins === minutes) ||
      (fallback?.windowDurationMins == null ? fallback : null);
    return quota(w?.usedPercent, w?.resetsAt, minutes);
  };
  return { short:pick(300, limits?.primary), week:pick(10080, limits?.secondary) };
}

export function claudeLimits(limits) {
  const pick = (w, minutes) => quota(w?.used_percentage, w?.resets_at, minutes);
  return { short:pick(limits?.five_hour,300), week:pick(limits?.seven_day,10080) };
}

async function codexPath() {
  if (process.platform !== 'win32') return 'codex';
  const base = path.join(process.env.APPDATA || homedir(), 'npm', 'node_modules', '@openai', 'codex');
  const triple = process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const binary = path.join('vendor', triple, 'codex', 'codex.exe');
  const candidates = [
    path.join(homedir(),'.codex','bin','codex.exe'),
    path.join(base,binary),
    path.join(base,'node_modules','@openai','codex-win32-' + process.arch,binary),
    ...(process.env.PATH || '').split(path.delimiter).filter(dir => path.isAbsolute(dir)).map(dir => path.join(dir,'codex.exe'))
  ];
  for (const candidate of candidates) {
    try { await access(candidate); return candidate; } catch {}
  }
  // The desktop app's bundled CLI is often absent from Explorer's PATH.
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const {stdout} = await promisify(execFile)(ps, ['-NoProfile','-NonInteractive','-Command',
    '(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation'],
    { windowsHide:true, timeout:5000 });
  if (!path.isAbsolute(stdout.trim())) throw new Error('missing');
  const bundled = path.join(stdout.trim(),'app','resources','codex.exe');
  await access(bundled);
  return bundled;
}

export async function readCodex(executable = codexPath, launch = spawn) {
  const file = await executable();
  return new Promise((resolve,reject) => {
    const child = launch(file,['app-server'],{ windowsHide:true, stdio:['pipe','pipe','ignore'], cwd:homedir() });
    const lines = createInterface({input:child.stdout});
    const timeout = setTimeout(() => finish(null,'timeout'),15000);
    let closed = false;
    function finish(result,error) {
      if (closed) return;
      closed = true;
      clearTimeout(timeout);
      lines.close();
      child.stdin.end();
      child.kill();
      if (error) reject(new Error(error));
      else resolve({ ...codexLimits(result), sampledAt:Date.now() });
    }
    const send = message => child.stdin.write(JSON.stringify(message) + '\n');
    child.on('error', () => finish(null,'missing'));
    child.stdin.on('error', () => finish(null,'offline'));
    child.once('exit', () => finish(null,'offline'));
    lines.on('line', line => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (closed || msg.method || ![1,2].includes(msg.id)) return;
      if (msg.error) return finish(null,/sign in|log in|unauthoriz|401|authentication|not logged/i.test(msg.error.message) ? 'login' : 'offline');
      if (msg.id === 1) {
        send({method:'initialized'});
        send({id:2,method:'account/rateLimits/read'});
      } else finish(msg.result);
    });
    send({id:1,method:'initialize',params:{clientInfo:{name:'stream_station_next',version:'1.3.1'}}});
  });
}

export function claudeBridge(dataDir, configDir = process.env.CLAUDE_CONFIG_DIR || path.join(homedir(),'.claude')) {
  const settings = path.join(configDir,'settings.json');
  const script = path.join(dataDir,'claude-statusline.cjs');
  const command = [process.execPath,script].map(p => '"' + p.replaceAll('\\','/') + '"').join(' ');
  const snapshot = path.join(dataDir,'claude-usage.json');
  async function inspect() {
    const raw = await readFile(settings,'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    const config = raw === null ? {} : JSON.parse(raw.replace(/^\uFEFF/,''));
    if (!config || Array.isArray(config) || typeof config !== 'object') throw new Error('settings');
    const link = !Object.hasOwn(config,'statusLine') ? 'available' :
      config.statusLine?.command === command ? 'connected' : 'custom';
    return {config,raw,link};
  }
  let busy = false;
  async function configure(enable) {
    if (busy) throw new Error('busy');
    busy = true;
    try {
      const {config,raw,link} = await inspect();
      if (link === 'custom') throw new Error('custom');
      if (enable) {
        // Only install the packaged script. Never accept paths or commands from a profile.
        if (/[^\w ./():\\#!{}\-\u0080-\uffff]/u.test(script + process.execPath)) throw new Error('path');
        await mkdir(dataDir,{recursive:true});
        await copyFile(new URL('./claude-statusline.cjs',import.meta.url),script);
        config.statusLine = { type:'command', command };
      } else if (link === 'connected') delete config.statusLine;
      else return;
      await mkdir(configDir,{recursive:true});
      if (raw !== null) await writeFile(settings + '.next-backup-' + Date.now(),raw,{flag:'wx', mode:0o600});
      const tmp = settings + '.next-' + process.pid + '-' + Date.now();
      await writeFile(tmp,JSON.stringify(config,null,2) + '\n',{flag:'wx',mode:0o600});
      if ((await inspect()).raw !== raw) throw new Error('changed');
      await rename(tmp,settings);
    } finally { busy = false; }
  }
  async function read() {
    const {link} = await inspect();
    const data = await readFile(snapshot,'utf8').then(JSON.parse).catch(() => null);
    const sampledAt = Number.isSafeInteger(data?.sampledAt) ? data.sampledAt : null;
    return { link, ...claudeLimits(link === 'available' ? null : data), sampledAt:link === 'available' ? null : sampledAt };
  }
  return { read,configure };
}

export function usageMonitor(readers, now = Date.now) {
  const cache = new Map();
  const pending = new Map();
  function read(provider, force = false) {
    if (!Object.hasOwn(readers,provider)) throw new Error('invalid_provider');
    if (pending.has(provider)) return pending.get(provider);
    const last = cache.get(provider);
    const ttl = provider === 'claude' ? 0 : force ? 10000 : 60000;
    if (last && now() - last.time < ttl) return Promise.resolve(last.value);
    const next = Promise.resolve().then(readers[provider]).catch(error => ({
      short:last?.value.short ?? null, week:last?.value.week ?? null, sampledAt:last?.value.sampledAt ?? null,
      error:['timeout','missing','login'].includes(error.message) ? error.message : 'offline'
    })).then(value => {
      cache.set(provider,{time:now(),value});
      return value;
    }).finally(() => pending.delete(provider));
    pending.set(provider,next);
    return next;
  }
  return { read };
}

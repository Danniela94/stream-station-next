import http2 from 'node:http2';
import { decodeCatalog, decodeTelemetry, triggerBody, triggerStatus } from './star-wire.mjs';

function rpc(client, token, method, payload = Buffer.alloc(0), onFrame) {
  return new Promise((resolve,reject) => {
    const headers = {
      ':method':'POST', ':path':'/sc.game.telemetry.v1.GameTelemetryService/' + method,
      'content-type':'application/grpc', te:'trailers', authorization:'Bearer ' + token,
      [http2.sensitiveHeaders]:['authorization']
    };
    const req = client.request(headers);
    let status, pending = Buffer.alloc(0), result;
    const fail = () => { reject(Error(status === '16' ? 'auth' : 'offline')); req.close(); };
    req.setTimeout(onFrame ? 12000 : 3000, fail);
    req.on('response', h => {
      status = h['grpc-status'];
      if (h[':status'] !== 200 || !h['content-type']?.startsWith('application/grpc')) fail();
    });
    req.on('trailers', h => { status = h['grpc-status']; });
    req.on('error', fail);
    req.on('data', part => {
      try {
        pending = pending.length ? Buffer.concat([pending,part]) : part;
        while (pending.length >= 5) {
          const length = pending.readUInt32BE(1);
          if (pending[0] || length > 1024*1024) return fail();
          if (pending.length < 5 + length) break;
          result = pending.subarray(5,5 + length);
          pending = pending.subarray(5 + length);
          if (onFrame) onFrame(result);
        }
      } catch { fail(); }
    });
    req.on('end', () => {
      if (!onFrame && status === '0' && result && !pending.length) resolve(result);
      else fail();
    });
    req.on('close', () => reject(Error('offline')));
    const header = Buffer.alloc(5);
    header.writeUInt32BE(payload.length,1);
    req.end(Buffer.concat([header,payload]));
  });
}

// Credentials live only in this host process, never in a profile, URL or log.
export function createStarLink() {
  let token = '', session, frame, last = 0, timer, status = 'idle', actions = [], generation = 0;
  function stop(reason) {
    clearTimeout(timer);
    const current = session;
    session = null;
    current?.destroy();
    status = reason;
    frame = null;
    actions = [];
    generation++;
    if (reason !== 'offline') token = '';
    else timer = setTimeout(connect, 5000).unref();
  }
  async function connect() {
    const client = session = http2.connect('http://127.0.0.1:2942');
    client.on('error', () => { if (client === session) stop('offline'); });
    try {
      const catalog = await rpc(client,token,'ListTriggerableActions').then(decodeCatalog);
      if (client !== session) return;
      actions = catalog;
      generation++;
      await rpc(client, token, 'TelemetryStream', undefined, bytes => {
        if (client !== session) return;
        frame = decodeTelemetry(bytes,frame ?? {});
        status = 'live';
        last = Date.now();
      });
    } catch (e) {
      if (client === session) stop(e.message === 'auth' ? 'auth' : 'offline');
    }
  }
  const state = () => status === 'live' && Date.now()-last > 5000 ? 'stale' : status;
  return {
    update(input) {
      if (input.op === 'disconnect') stop('idle');
      else if (input.op === 'connect') {
        const key = typeof input.key === 'string' ? input.key.trim() : '';
        if (!/^[\x20-\x7e]{1,128}$/.test(key)) throw Error('invalid_key');
        stop('connecting');
        token = key;
        void connect();
      }
      return { status:state(), data:frame?.data ?? {}, dead:frame?.dead ?? false, generation,
        ...(input.generation !== generation ? {actions} : {}) };
    },
    async trigger(config) {
      if (!config?.command) return;
      if (state() !== 'live') throw Error('sc_offline');
      const action = actions.find(item => item.id === config.command);
      if (!action) throw Error('sc_unsupported');
      const hold = Number(config.holdMs ?? 0);
      if (!Number.isInteger(hold) || hold < 0 || hold > 10000 || (hold && !action.hold)) throw Error('sc_hold');
      // One explicit press, one call. Never queue or replay a rejected command.
      const result = await rpc(session,token,'TriggerGameAction',triggerBody(action.id,hold))
        .then(triggerStatus).catch(() => 0);
      if (result !== 1) throw Error(({2:'sc_unsupported',3:'sc_mode',4:'sc_rate',6:'sc_hold',7:'sc_blocked'})[result] || 'sc_failed');
    }
  };
}

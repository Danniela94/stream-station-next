// GameTelemetryService v1. Numeric paths below are protobuf wire tags, not memory offsets.
// Only decode fields used by the SS-550. Unrecognized fields are skipped.
const gauge = { 1:'current', 2:'max' };
const availability = { 1:'enabled', 2:'active' };
const location = { 2:'name' };
const fields = {
  3: { 2: {
    1:'ship', 5:'lights', 6:{1:'doors',2:'locks'},
    7:['pwr','wpn','thr','shld','cool','qdrv','radr','prox','hit','misl'],
    8:{
      1:{1:'landed',2:'gear',3:'vtol',4:'wings'},
      2:{1:availability,2:availability,3:availability,4:availability,5:availability,
        7:availability,8:availability,10:availability,11:availability,16:availability,19:'night'},
      3:{1:'speed',2:'h2',3:'qtFuel',4:gauge,5:{1:'boosting',2:'output',3:'reserve',4:'boostCritical'},
        6:'altitude',7:'radar',8:'vertical',9:'density',10:'heading'}
    },
    9:['power','engines','weapons','coolers','life','gravityGen','sensors','generators','emitters'],
    10:{1:'shield'},11:'hull',12:{1:'master',2:'spooled'},
    13:{1:'quantum',2:'spool',3:'calibration',4:location,5:'eta',6:'distance'}
  }},
  4:{1:['convergence','zoom','lines','stagger','lag','single','fade','gimbals'],3:'preset',5:{1:'kind',2:'amount'}},
  5:{1:{1:'event'}},
  6:{
    1:{1:gauge,2:gauge,3:gauge,4:gauge,5:gauge,7:'pulse',8:'gravity',9:'pressure',10:'intoxication'},
    2:{1:'locomotion',2:'role',3:'seat',4:'uec',5:'operator',6:{1:location,2:location,3:'safe'},
      7:{1:'revision',2:{2:'mission',3:'giver',4:{1:'objective'},5:'done',6:'total',7:'deadline'}},8:'crime',9:'player'},
    3:{1:'temperature',2:'radiation',3:'breathable'}
  },
  8:{1:'turretNight'},
  9:{1:'game',2:'menu',3:'mode',5:{1:'fps',2:'frameTime',5:'gpuTime',6:{1:'vram',2:'budget'},
    7:{1:'ping',2:'loss'},8:{1:'serverFps'},11:'shard'}}
};

function decode(bytes, schema) {
  let index = 0;
  const out = {};
  const int = () => {
    let value = 0;
    for (let shift = 0; shift < 70 && index < bytes.length; shift += 7) {
      const b = bytes[index++];
      value += (b & 127) * 2 ** shift;
      if (b < 128) return value;
    }
    throw Error('bad_varint');
  };
  while (index < bytes.length) {
    const tag = int(), field = tag >>> 3;
    const key = schema === true ? field : Array.isArray(schema) ? schema[field-1] : schema[field];
    let value;
    switch (tag & 7) {
      case 0: value = int(); break;
      case 1: value = bytes.readDoubleLE(index); index += 8; break;
      case 2: {
        const length = int(), end = index + length;
        if (end > bytes.length) throw Error('bad_length');
        if (schema === true) value = bytes.subarray(index,end);
        else if (key) value = typeof key === 'object' ? decode(bytes.subarray(index,end), key)
          : bytes.toString('utf8',index,Math.min(index+512,end));
        index = end;
        break;
      }
      case 5: value = bytes.readFloatLE(index); index += 4; break;
      default: throw Error('bad_wire_type');
    }
    if (!key || (typeof value === 'number' && !Number.isFinite(value))) continue;
    const name = typeof key === 'object' ? field : key;
    if (schema === true && field === 1) (out.list ??= []).push(value);
    else if (key === location && field === 1) (out.locations ??= []).push(value.name);
    else if (key?.[1] === 'kind') out[value.kind === 1 ? 'decoy' : 'noise'] = value.amount ?? 0;
    else if (key?.[1] === 'event') (out.events ??= []).push(value.event);
    else out[name] = value;
  }
  return out;
}

export function decodeTelemetry(bytes, previous = {}) {
  const msg = decode(bytes, fields);
  const ship = msg[3]?.[2], flight = ship?.[8], instruments = flight?.[3];
  const actor = msg[6]?.[2], vitals = msg[6]?.[1], game = msg[9], debug = game?.[5];
  const where = actor?.[6], contract = actor?.[7];
  const details = contract?.[2] ?? (contract && previous.revision === contract.revision ? previous.details : null);
  const data = {};
  function take(obj, defaults = []) {
    if (!obj) return;
    for (const name of defaults) data[name] = obj[name] ?? 0;
    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === 'number' || typeof value === 'string') data[key] = value;
    }
  }
  take(game, ['game','menu']);
  take(ship,['lights']); take(ship?.[6]); take(ship?.[7]); take(ship?.[9],fields[3][2][9]);
  take(ship?.[10],['shield']); take(ship?.[12],['spooled']); take(ship?.[13],['spool','calibration']);
  data.destination = ship?.[13]?.[4]?.name;
  take(flight?.[1],['landed']); take(flight?.[2],['night']);
  for (const [id,key] of Object.entries({1:'coupled',2:'esp',3:'gravityAssist',4:'gsafe',5:'cruise',7:'limiter',8:'proximity',10:'stability',11:'core',16:'wind'})) {
    const flag = flight?.[2]?.[id];
    if (flag) data[key] = flag.active || 0;
  }
  take(instruments,['speed','h2','radar','vertical','density','heading']);
  take(instruments?.[5],['boosting','output','reserve','boostCritical']);
  if (instruments?.[5]) data.boost = data.boosting ? data.output : data.reserve;
  if (instruments?.[4]) data.gforce = instruments[4].current ?? 0;
  take(msg[4]); take(msg[4]?.[1],fields[4][1]); take(msg[8],['turretNight']);
  take(actor,['crime','uec']); take(vitals,['pulse','gravity','pressure']); take(msg[6]?.[3],['breathable','temperature','radiation']);
  for (const [i,key] of ['health','oxygen','food','water','bodyTemp'].entries()) {
    const g = vitals?.[i+1];
    if (g) data[key] = (g.current ?? 0) / (key === 'bodyTemp' ? 1 : g.max || 1);
  }
  data.place = where?.locations?.at(-1);
  data.region = where?.locations?.[0];
  data.jurisdiction = where?.[2]?.name;
  if (where) data.safe = where.safe || 0;
  take(details,['done','total']); take(details?.[4]);
  if (details?.deadline) data.minutes = Math.max(0, Math.ceil((details.deadline-Date.now())/60000));
  take(debug); take(debug?.[6]); take(debug?.[7]); take(debug?.[8]);
  let dead = Boolean(previous.dead && game?.game === 3);
  for (const event of msg[5]?.events ?? []) {
    if (event === 2) dead = true;
    if (event === 1 || event === 5) dead = false;
  }
  return { data, dead, revision:contract?.revision, details };
}

export function decodeCatalog(bytes) {
  const list = decode(bytes, true).list ?? [];
  return list.map(item => decode(item,{1:'id',2:'group',3:'hold'}))
    .filter(item => typeof item.id === 'string' && /^[a-zA-Z0-9_.-]{1,120}$/.test(item.id));
}

export function triggerBody(id, ms) {
  const hold = ms ? [16,...(ms < 128 ? [ms] : [(ms & 127)|128, ms >> 7])] : [];
  return Buffer.concat([Buffer.from([10,id.length]),Buffer.from(id),Buffer.from(hold)]);
}

export function triggerStatus(bytes) {
  return decode(bytes,{1:'status'}).status;
}

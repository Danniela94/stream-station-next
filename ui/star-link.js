import { requestJsonWithTimeout } from './local-api.js';
import { roleFor, bindings } from './star-profile.js';
import { catalog } from './star-catalog.js';
import { commandLabel, instruments, local } from './star-panel.js';

export const link = {status:'idle',data:{},actions:[],history:{}};
let activeProfile, watchTimer, requestId = 0, lastSample = 0, candidate = '', accepted = '', since = 0, callbacks;

export function watchStarProfile(profile, handlers) {
  const active = profile.pages.some(p => p.buttons.some(b => b?.actionId === 'star.panel'));
  callbacks = handlers;
  if (activeProfile === profile && active) return;
  clearTimeout(watchTimer);
  requestId++;
  activeProfile = active ? profile : null;
  accepted = candidate = '';
  if (active) void poll();
}

async function poll(input = {}) {
  const id = ++requestId;
  clearTimeout(watchTimer);
  const before = link.status;
  try {
    const {data,response} = await requestJsonWithTimeout('/api/star-citizen', {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,generation:link.generation})
    });
    if (id !== requestId) return;
    if (!response.ok) throw Error('host');
    if (data.generation !== link.generation) link.history = {};
    Object.assign(link,data);
  } catch {
    if (id !== requestId) return;
    Object.assign(link,{status:'unavailable',data:{},actions:[],history:{},generation:undefined,dead:false});
  }
  if (!activeProfile) return;
  const now = Date.now();
  if (link.status === 'live' && now-lastSample >= 950) {
    lastSample = now;
    for (const [key,n] of Object.entries(link.data)) {
      if (typeof n !== 'number') continue;
      link.history[key] = [...(link.history[key] || []).slice(-61),n];
    }
  }
  const role = link.status === 'live' && activeProfile.starAuto ? roleFor(link.data) : '';
  if (candidate !== role) { candidate = role; since = now; }
  if (!role) accepted = '';
  if (role && role !== accepted && now-since >= (activeProfile.starDelay ?? 800) && callbacks.canSwitch()) {
    accepted = role;
    const target = activeProfile.pages.findIndex(p => p.starRole === role);
    if (target >= 0 && activeProfile.activePage !== target) callbacks.navigate(target);
  }
  if (before !== link.status || input.op) callbacks.status();
  callbacks.refresh();
  watchTimer = setTimeout(poll,link.status === 'live' ? 350 : 1500);
}

const errors = {
  sc_offline:'Sin telemetría reciente/No fresh telemetry',sc_unsupported:'Acción no disponible en este juego/Action unavailable in this build',
  sc_mode:'No disponible en el modo actual/Unavailable in this mode',sc_hold:'Duración no admitida/Unsupported hold',
  sc_rate:'Espera antes de repetir la acción/Wait before repeating the action', sc_blocked:'El juego bloqueó esta orden/The game blocked this command',
  sc_failed:'El juego no confirmó la orden/Game did not confirm the command'
};
export function starError(code,lang) {
  return local(errors[code] || errors.sc_failed,lang);
}
const statuses = {
  idle:'Sin conectar/Disconnected',connecting:'Conectando…/Connecting…',auth:'Clave incorrecta/Invalid passphrase',
  offline:'Esperando al juego…/Waiting for game…',live:'En línea/Connected',stale:'Datos sin actualizar/Stale data',
  unavailable:'Host no disponible/Host unavailable'
};
function element(tag, cls, text) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text) el.textContent = text;
  return el;
}

export function appendStarEditor(editor,button,profile,lang,save) {
  const tr = s => local(s,lang);
  const cfg = button.config ||= {};
  const box = element('section','config-section star-editor');
  const header = element('div','star-connection');
  header.dataset.status = link.status;
  header.append(element('strong','',tr(statuses[link.status])));
  const live = ['live','stale','connecting','offline'].includes(link.status);
  const key = element('input','text-input');
  key.type='password';
  key.placeholder=tr('Clave de telemetría/Telemetry passphrase');
  key.setAttribute('aria-label',key.placeholder);
  key.maxLength=128;
  key.autocomplete='off';
  const connect = element('button','mini-button',tr(live ? 'Desconectar/Disconnect':'Conectar/Connect'));
  connect.type='button';
  connect.onclick = () => {
    if (!live && !key.value.trim()) return key.focus();
    void poll(live ? {op:'disconnect'} : {op:'connect',key:key.value});
    key.value='';
  };
  key.onkeydown = e => { if (e.key === 'Enter') {e.preventDefault(); connect.click();} };
  header.append(connect);
  box.append(header);
  if (!live) {
    box.append(element('small','field-hint',tr('Activa Game Telemetry y Game Telemetry Actions en Opciones → Comms. Pega solo la clave de telemetría. Se olvida al detener el host./Enable Game Telemetry and Game Telemetry Actions in Options → Comms. Paste only the telemetry passphrase. It is forgotten at host exit.')),key);
  }
  function field(title,control) {
    const label = element('label','field-label',tr(title));
    label.append(control);
    box.append(label);
  }
  function select(title,choices,value,change) {
    const input = element('select','text-input');
    let parent = input, previous = '';
    for (const [id,label,group] of choices) {
      if (group && group !== previous) {
        parent = element('optgroup','');
        parent.label=group;
        previous=group;
        input.append(parent);
      }
      parent.append(new Option(label,id));
    }
    input.value=value || '';
    input.onchange=()=>{ change(input.value); save(); };
    field(title,input);
  }
  function number(title,obj,key,initial,max,min=0) {
    const input = element('input','text-input');
    input.type='number'; input.min=min; input.max=max; input.value=obj[key] ?? initial;
    input.onchange=()=>{
      obj[key]=Math.max(min,Math.min(max,Math.round(Number(input.value)||0)));
      if (key === 'low') obj.critical = Math.min(obj.critical ?? 10,obj.low);
      save();
    };
    field(title,input);
  }

  const available = new Map();
  for (const [id,item] of catalog) available.set(id,{id,group:tr(item.group)});
  for (const action of link.actions) available.set(action.id,{...action,group:available.get(action.id)?.group || action.group});
  if (cfg.command && !available.has(cfg.command)) available.set(cfg.command,{id:cfg.command});
  const choices = Array.from(available.values(),a=>[a.id,commandLabel(a.id,lang),a.group || 'Star Citizen'])
    .sort((a,b)=>a[2].localeCompare(b[2]) || a[1].localeCompare(b[1]));
  select('Acción al pulsar/On press',[['',tr('Solo lectura/Read only')],...choices],cfg.command,id=>{
    const previous = bindings[cfg.field]?.[0];
    if (!cfg.field || cfg.field === 'game' || (previous && previous === cfg.command && id)) {
      const pair = Object.entries(bindings).find(([,b])=>b[0]===id);
      cfg.field = id ? (instruments.has(pair?.[0]) ? pair[0] : '') : 'game';
    }
    cfg.command=id; cfg.holdMs=0;
  });
  if (link.status === 'live') {
    box.append(element('small','field-hint',link.actions.length + tr(' acciones anunciadas por el juego/ game actions reported')));
    if (cfg.command && !link.actions.some(a=>a.id===cfg.command)) box.append(element('small','field-hint',starError('sc_unsupported',lang)));
  }
  if (available.get(cfg.command)?.hold || cfg.holdMs) number('Mantener pulsado (ms)/Hold (ms)',cfg,'holdMs',0,10000);
  const groups = [...instruments].map(([k,v])=>[k,tr(v.label),tr(v.category)]).sort((a,b)=>a[2].localeCompare(b[2]));
  select('Instrumento/Instrument', [['',tr('Solo acción/Action only')],...groups],cfg.field,id=>{
    cfg.field=id;
    delete cfg.max;
  });
  if (cfg.field) {
    const spec = instruments.get(cfg.field);
    select('Presentación/Display',[['number',tr('Valor/Value')],['ring',tr('Anillo/Ring')],['bar',tr('Barra/Bar')],
      ['graph',tr('Historial/History')],['tape',tr('Escala/Tape')]], cfg.style || 'number', style=>cfg.style=style);
    if (cfg.style !== 'number' && spec?.type === 'value') number('Máximo de escala/Scale maximum',cfg,'max',spec.max,10000000,1);
    if (spec?.type === 'ratio' && !['spool','calibration','output'].includes(cfg.field)) {
      number('Aviso bajo (%)/Low warning (%)',cfg,'low',25,100);
      number('Crítico (%)/Critical (%)',cfg,'critical',10,cfg.low ?? 25);
    }
  }
  const accent = element('input','');
  accent.type='color'; accent.value=cfg.accent || '#61defa';
  accent.onchange=()=>{cfg.accent=accent.value;save();};
  field('Color del panel/Panel colour',accent);
  if (profile.pages.some(p=>p.starRole)) {
    const auto = element('input','');
    auto.type='checkbox'; auto.checked=profile.starAuto === true;
    auto.onchange=()=>{profile.starAuto=auto.checked; save();};
    field('Cambiar página según el rol del jugador/Follow player role',auto);
    if (profile.starAuto) number('Retardo del cambio (ms)/Switch delay (ms)',profile,'starDelay',800,10000);
  }
  editor.append(box);
}

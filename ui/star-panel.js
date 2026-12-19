import { bindings } from './star-profile.js';
import { catalog } from './star-catalog.js';

export const instruments = new Map();
function group(category, labels, type = 'value', max = 100, unit = '') {
  for (const [id,label] of Object.entries(labels)) instruments.set(id,{category,label,type,max,unit});
}
group('Vuelo/Flight',{speed:'Velocidad/Speed',vertical:'Variómetro/Vertical speed'},'value',1500,'m/s');
group('Vuelo/Flight',{altitude:'Altitud/Altitude',radar:'Alt. radar/Radar alt.'},'value',10000,'m');
group('Vuelo/Flight',{heading:'Rumbo/Heading'},'value',360,'°');
group('Vuelo/Flight',{density:'Densidad/Density',gforce:'Fuerza G/G-force',ship:'Nave/Ship',master:'Modo maestro/Master mode',operator:'Operador/Operator',gear:'Tren/Gear',vtol:'VTOL',wings:'Configuración/Wings'});
group('Vuelo/Flight',{landed:'En tierra/Landed',spooled:'Cargado/Spooled',night:'Visión nocturna/Night vision'},'bool');
group('IFCS',{coupled:'Acoplado/Coupled',cruise:'Crucero/Cruise',limiter:'Limitador/Limiter',esp:'ESP',gravityAssist:'Comp. gravedad/Gravity assist',gsafe:'Seguridad G/G-safe',stability:'Estabilidad/Stability',wind:'Viento/Wind',core:'IFCS',proximity:'Proximidad/Proximity'},'bool');
group('Nave/Ship',{shield:'Escudos/Shields',hull:'Casco/Hull',h2:'Hidrógeno/Hydrogen',qtFuel:'Combustible QT/QT fuel',boost:'Impulso/Boost',output:'Potencia boost/Boost output',reserve:'Reserva boost/Boost reserve'},'ratio',1);
group('Nave/Ship',{lights:'Luces/Lights',power:'Energía/Power',engines:'Motores/Engines',weapons:'Armas/Weapons',generators:'Generador ESC/Shield gen.',emitters:'Emisores/Emitters',sensors:'Sensores/Sensors',life:'Soporte vital/Life support',gravityGen:'Gravedad/Gravity gen.',coolers:'Refrigeración/Cooling',boosting:'Impulsando/Boosting',boostCritical:'Impulso crítico/Boost critical'},'bool');
group('Nave/Ship',{doors:'Puertas/Doors',locks:'Cierres/Locks'});
group('Alertas/Warnings',{pwr:'PWR',wpn:'WPN',thr:'THR',shld:'SHLD',cool:'COOL',qdrv:'QDRV',radr:'RADR',prox:'PROX',hit:'HIT',misl:'MISL'},'alert');
group('Armas/Weapons',{preset:'Grupo/Preset',decoy:'Señuelos/Decoys',noise:'Ruido/Noise'});
group('Armas/Weapons',{stagger:'Alternado/Stagger',gimbals:'Gimbal fijo/Gimbal lock',lag:'PIP lag',single:'PIP único/Single PIP',lines:'Precisión/Precision',fade:'PIP fade',zoom:'Zoom',turretNight:'Visión torreta/Turret NV'},'bool');
group('Quantum',{quantum:'Motor QT/Q-drive',destination:'Destino/Destination'});
group('Quantum',{spool:'Carga/Spool',calibration:'Calibración/Calibration'},'ratio',1);
group('Quantum',{eta:'ETA'},'value',300,'s');
group('Quantum',{distance:'Distancia/Distance'},'value',1000000,'km');
group('Piloto/Pilot',{player:'Piloto/Pilot',crime:'CrimeStat',uec:'UEC',seat:'Asiento/Seat',role:'Rol/Role',locomotion:'Movimiento/Motion',pulse:'Pulso/Pulse',gravity:'Gravedad G/Gravity G',pressure:'Presión atm/Pressure atm',temperature:'Exterior °C/Outside °C',bodyTemp:'Corporal °C/Body °C',radiation:'Radiación/Radiation'});
group('Piloto/Pilot',{health:'Salud/Health',oxygen:'Oxígeno/Oxygen',food:'Nutrición/Food',water:'Hidratación/Water'},'ratio',1);
group('Navegación/Nav',{place:'Ubicación/Location',region:'Región/Region',jurisdiction:'Jurisdicción/Jurisdiction'});
group('Navegación/Nav',{safe:'Armisticio/Armistice',breathable:'Respirable/Breathable'},'bool');
group('Misión/Mission',{mission:'Contrato/Contract',objective:'Objetivo/Objective',giver:'Solicitante/Giver',progress:'Objetivos/Progress',minutes:'Min restantes/Min left'});
group('Juego/Game',{game:'Star Citizen',menu:'Menú/Menu',mode:'Partida/Game mode',fps:'FPS',serverFps:'FPS servidor/Server FPS',frameTime:'Fotograma ms/Frame ms',gpuTime:'GPU ms',ping:'Ping ms',loss:'Pérdida %/Loss %',shard:'Shard',vram:'VRAM MB'});

const deployed = ['—','Recogido/Up','Desplegando/Deploying','Desplegado/Down','Recogiendo/Retracting'];
const states = {
  game:['—','Menú/Menu','Cargando/Loading','En partida/In game'],role:['—','Piloto/Pilot','Artillero/Gunner','Tripulación/Crew'],
  locomotion:['—','A pie/On foot','EVA','Sentado/Seated'], gear:deployed,vtol:deployed,wings:deployed,
  master:['—','NAV','SCM','STL'],doors:['—','Abiertas/Open','Cerradas/Closed'],locks:['—','Abiertos/Unlocked','Bloqueados/Locked'],
  quantum:['—','OFF','Listo/Idle','Alineando/Align','En salto/Transit','Enfriando/Cooldown'],
  operator:['—','Inactivo/Idle','Vuelo/Flight','Combate/Combat','Torreta/Turret','Misiles/Missiles','Escáner/Scan','Minería/Mining','QT','Repostaje/Refuel','—','Reciclaje/Salvage']
};
export const local = (text, lang) => text?.split('/')[lang === 'en' ? 1 : 0] || text?.split('/')[0] || '';
export function commandLabel(id, lang) {
  if (lang === 'es' && catalog.get(id)?.label) return catalog.get(id).label;
  const entry = Object.entries(bindings).find(([,b]) => b[0] === id);
  if (entry) return entry[1][lang === 'es' ? 1 : 2] || local(instruments.get(entry[0])?.label,lang);
  return String(id || '').replace(/^v_/,'').replaceAll('_',' ');
}
export function panelName(config, lang) {
  return local(instruments.get(config.field)?.label,lang) || commandLabel(config.command,lang) || local('Sin asignar/Unassigned',lang);
}

export function panelData(config, link, lang) {
  const key = config.field, spec = instruments.get(key);
  const raw = link.data[key];
  const n = key === 'distance' ? raw / 1000 : raw;
  const max = Number(config.max) > 0 ? Number(config.max) : spec?.max;
  let amount = Number.isFinite(n) ? Math.max(0,Math.min(1,n/max)) : null;
  let value = '—', tone = '', unit = spec?.unit || '';
  if (!key) {
    const cmd = config.command || '';
    const glyph = {v_atc_request:'◉',v_flightready:'✈',v_invoke_ping:'◎',v_starmap:'✧',mobiglas:'▣',
      v_inc_scan_focus_level:'＋',v_dec_scan_focus_level:'−',v_salvage_focus_left:'◀',v_salvage_focus_right:'▶',
      v_salvage_focus_all_heads:'◀▶',v_scanning_trigger_scan:'⌖',v_set_scan_mode:'◌',v_set_guns_mode:'⊕'};
    value = glyph[cmd] || (cmd.startsWith('emote_') ? '✦' : cmd ? '◇' : '＋');
  }
  else if (key === 'progress' && link.data.total != null) {
    value = link.data.done + ' / ' + link.data.total;
    amount = link.data.done/Math.max(1,link.data.total);
  } else if (raw != null) {
    if (spec?.type === 'bool' || key === 'menu') {
      value = n ? 'ON' : 'OFF';
      amount = n ? 1 : 0;
    } else if (spec?.type === 'alert') {
      value = ['—','OK','OFF','AVISO/WARN','AVISO/WARN','ALERTA/ALERT','ALERTA/ALERT'][n] || '—';
      value = local(value,lang);
      tone = n >= 5 ? '#ff5965' : n >= 3 ? '#ffbb52' : '';
    } else if (states[key]) value = local(states[key][n],lang) || '—';
    else if (spec?.type === 'ratio') {
      value = Math.round(100*n)+'%';
      const low = config.low ?? 25, critical = config.critical ?? 10;
      if (!['spool','calibration','output'].includes(key)) tone = n*100 <= critical ? '#ff5965' : n*100 <= low ? '#ffbb52' : '';
    } else if (typeof n === 'number') value = String(Math.abs(n) < 10 ? Math.round(n*10)/10 : Math.round(n));
    else value = String(n);
  }
  if (link.dead) tone = '#ff5965';
  const active = link.status === 'live';
  const missing = active && config.command && !link.actions.some(item => item.id === config.command);
  const flag = link.dead ? 'K.O.' : missing ? 'N/D' : active ? (config.command ? 'ACT' : 'LIVE') : link.status === 'stale' ? 'STALE' : 'OFF';
  const accent = /^#[a-f0-9]{6}$/i.test(config.accent) ? config.accent : '#61defa';
  return {value,unit:raw == null ? '' : unit,amount:amount == null ? null : Math.round(amount*100)/100,
    flag, color:active && !missing ? tone || accent : '#879aab',
    history:config.style === 'graph' ? link.history[key]?.map(v => Math.max(0,Math.min(1,(key === 'distance' ? v/1000 : v)/(max || 100)))) : null};
}

// One surface for the physical JPEG and the preview, including gauges and warning colours.
export function drawPanel(ctx, face, label, style, textColor, scale, titleScale, hasBackground) {
  const {value,unit,amount,flag,color,history} = face;
  ctx.save();
  const gradient = ctx.createLinearGradient(0,0,120,300);
  gradient.addColorStop(0,color+'38');
  gradient.addColorStop(1,'#060e18');
  if (!hasBackground) { ctx.fillStyle=gradient; ctx.fillRect(0,0,300,300); }
  ctx.fillStyle=color;
  ctx.fillRect(18,18,38,5);
  ctx.fillRect(18,18,5,19);
  ctx.fillRect(244,277,38,5);
  ctx.fillRect(277,263,5,19);
  function print(str,y,size,width,ink) {
    ctx.fillStyle=ink;
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    const font = n => 'bold '+n+'px "Segoe UI", sans-serif';
    ctx.font=font(size);
    ctx.font=font(Math.min(size, size*width/Math.max(1,ctx.measureText(str).width)));
    ctx.fillText(str,150,y,width);
  }
  print(flag,34,25,176,color);
  const ratio = amount ?? 0, ring = style === 'ring';
  const chart = ['bar','tape','graph'].includes(style);
  if (ring) {
    ctx.lineWidth=12;
    for (const [length,ink] of [[1,color+'36'],[ratio,color]]) {
      ctx.beginPath(); ctx.arc(150,145,84,-Math.PI/2,-Math.PI/2 + Math.PI*2*length); ctx.strokeStyle=ink; ctx.stroke();
    }
  } else if (chart) {
    ctx.fillStyle=color+'38';
    ctx.fillRect(26,214,248,6);
    ctx.fillStyle=color;
    if (style === 'bar') ctx.fillRect(26,202,248*ratio,18);
    if (style === 'tape') {
      for (let i=0;i<=20;i++) ctx.fillRect(26+i*12.3,214,3,i%5 ? -10 : -24);
      ctx.fillRect(24+ratio*246,183,7,40);
    }
    if (style === 'graph' && history?.length) {
      ctx.strokeStyle=color;
      ctx.lineWidth=5;
      ctx.beginPath();
      history.forEach((v,i) => ctx.lineTo(274-4*(history.length-1-i),213-47*v));
      ctx.stroke();
    }
  }
  const middle = chart ? 108 : 145;
  const str = String(value);
  if (str.length > 12) {
    const labelText = str.length > 30 ? str.slice(0,29)+'…' : str;
    const split = labelText.lastIndexOf(' ',16);
    const i = split > 5 ? split : 14;
    print(labelText.slice(0,i),middle-19,35,ring?144:256,textColor || '#ecf7ff');
    print(labelText.slice(i).trim(),middle+19,35,ring?144:256,textColor || '#ecf7ff');
  } else print(str,middle-(unit ? 10 : 0),Math.min(chart?89:102,92*scale),ring?140:256,textColor || '#ecf7ff');
  if (unit) print(unit,middle+42,26,104,color);
  if (label) print(label,259,Math.min(38,32*titleScale),234,textColor || color);
  ctx.restore();
}

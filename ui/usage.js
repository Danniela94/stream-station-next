export const providerOf = button => button?.actionId === 'usage.codex' ? 'codex' :
  button?.actionId === 'usage.claude' ? 'claude' : null;

export function usageModel(config = {}, data, lang = 'es', now = Date.now()) {
  const es = lang === 'es';
  const remaining = config.mode === 'remaining';
  const age = now - (data?.sampledAt || 0);
  const stale = Boolean(data?.error || age > 15 * 60000);
  const rows = ['short','week'].map((key,i) => {
    const quota = data?.[key];
    const label = i ? '7d' : '5h';
    const reset = quota?.reset * 1000;
    if (!Number.isFinite(quota?.used) || (reset && reset <= now)) return { key,label,text:'—' };
    const used = quota.used;
    const value = remaining ? 100-used : used;
    let time = '';
    if (reset) {
      const date = new Date(reset);
      const minutes = Math.ceil((reset-now)/60000);
      const pad = n => String(n).padStart(2,'0');
      time = config.reset === 'local'
        ? pad(date.getDate()) + '/' + pad(date.getMonth()+1) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
        : minutes >= 1440 ? Math.floor(minutes/1440) + 'd ' + Math.floor(minutes/60)%24 + 'h'
        : minutes >= 60 ? Math.floor(minutes/60) + 'h ' + minutes%60 + 'm' : minutes + 'm';
    }
    return {key,label,used,value,text:Math.round(value)+'%',time,color:used >= 90 ? '#ff657e' : used >= 70 ? '#ffbf54' : '#4ce4ae'};
  });
  const selected = config.view === 'highest' ? [rows.reduce((a,b) => (b.used ?? -1) > (a.used ?? -1) ? b : a)]
    : ['short','week'].includes(config.view) ? rows.filter(row => row.key === config.view) : rows;
  const message = !data ? (es ? 'Cargando' : 'Loading') :
    data.link === 'available' || data.link === 'custom' ? (es ? 'Vincular' : 'Connect') :
    data.error === 'login' ? (es ? 'Inicia sesión' : 'Sign in') :
    data.error === 'missing' ? (es ? 'Sin CLI' : 'No CLI') :
    data.error ? (es ? 'Sin conexión' : 'Offline') :
    (es ? 'Sin datos' : 'No data');
  const status = stale ? (es ? 'Anterior' : 'Stale') : remaining ? (es ? 'Libre' : 'Free') : (es ? 'Uso' : 'Used');
  return { rows:selected, status, stale, message:selected.some(r => r.used !== undefined) ? '' : message };
}

export function drawUsage(ctx,model,{title,provider,textColor,background,titleScale,valueScale}) {
  const accent = provider === 'codex' ? '#82e7ff' : '#ffa780';
  const ink = textColor || '#f5f8ff';
  if (!background) {
    const glow = ctx.createLinearGradient(0,0,0,300);
    glow.addColorStop(0,accent+'29');
    glow.addColorStop(1,'#030508');
    ctx.fillStyle = glow;
    ctx.fillRect(0,0,300,300);
  }
  function label(text,x,y,size,color,max,align = 'center') {
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + size + 'px "Segoe UI", sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(text,x,y,max);
  }
  const {rows,message,status,stale} = model;
  if (title) label(title,18,35,Math.min(44,36*titleScale),accent,150,'left');
  if (message) {
    label('—',150,129,78,accent,250);
    label(message,150,214,37,ink,272);
    return;
  }
  label(status, title ? 258 : 150,35,28,stale ? '#ffbf54' : ink,84,title ? 'right' : 'center');
  if (rows.length === 2) {
    rows.forEach((r,i) => {
      const y = 101 + i * 111;
      label(r.label,18,y,32,accent,44,'left');
      label(r.text,72,y,Math.min(60,44*valueScale),ink,104,'left');
      if (r.time) label(r.time,282,y,27,'#cbd8e9',99,'right');
      ctx.fillStyle = '#ffffff28';
      ctx.beginPath();ctx.roundRect(18,y+35,264,18,9);ctx.fill();
      if (r.value > 0) {
        ctx.fillStyle = r.color;
        ctx.beginPath();ctx.roundRect(18,y+35,264*r.value/100,18,9);ctx.fill();
      }
    });
  } else {
    const r = rows[0];
    const center = 158;
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    function arc(value,color) {
      ctx.strokeStyle = color;
      ctx.beginPath();ctx.arc(150,center,84,-Math.PI/2,Math.PI*(value/50-0.5));ctx.stroke();
    }
    arc(100,'#ffffff28');
    if (r.value > 0) arc(r.value,r.color);
    label(r.label,150,center-32,30,accent,106);
    label(r.text,150,center+15,Math.min(67,55*valueScale),ink,141);
    if (r.time) label('↻ ' + r.time,150,273,30,ink,268);
  }
}

export function createUsageClient({ getButtons, active, changed, request }) {
  const snapshots = new Map();
  const pending = new Map();
  let timer;
  function refresh(provider,force=false,configure) {
    if (pending.has(provider)) {
      if (configure !== undefined) return pending.get(provider).then(() => refresh(provider,true,configure));
      return pending.get(provider);
    }
    const task = (async () => {
      let data;
      try {
        data = await request({provider,force,...(configure !== undefined ? {configure,confirmed:true} : {})});
      } catch {
        data = {...snapshots.get(provider)?.data,error:'offline'};
      }
      snapshots.set(provider,{data,checked:Date.now()});
      if (active()) changed(provider);
      return data;
    })().finally(() => pending.delete(provider));
    pending.set(provider,task);
    return task;
  }
  function tick() {
    if (!active()) return;
    const demands = new Map();
    for (const button of getButtons()) {
      const provider = providerOf(button);
      if (!provider) continue;
      const seconds = Math.min(900,Math.max(60,Number(button.config?.interval) || 120));
      demands.set(provider,Math.min(seconds,demands.get(provider) ?? Infinity));
    }
    for (const [provider,seconds] of demands) {
      const cached = snapshots.get(provider);
      if (!cached || Date.now() - cached.checked >= seconds*1000) void refresh(provider);
      if (cached) changed(provider);
    }
    return demands.size;
  }
  function restart() {
    clearInterval(timer);
    if (tick()) timer = setInterval(tick,10000);
  }
  return { restart,refresh,get:provider => snapshots.get(provider)?.data };
}

export function appendUsageEditor(editor,button,client,lang,notify) {
  const es = lang === 'es';
  const provider = providerOf(button);
  const section = document.createElement('div');
  section.className = 'config-section';
  const hint = document.createElement('small');
  hint.className = 'field-hint';
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.className = 'mini-button';
  refresh.textContent = es ? 'Actualizar ahora' : 'Refresh now';
  refresh.onclick = async () => {
    refresh.disabled = true;
    try { await client.refresh(provider,true); } finally { refresh.disabled = false; }
  };
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'mini-button';
  section.append(hint,refresh,link);
  editor.append(section);
  const instructions = {
    available: es ? 'Conecta la línea de estado de Claude Code para recibir los límites después de cada respuesta.' : 'Connect the Claude Code status line to receive limits after each response.',
    custom: es ? 'Ya tienes una línea de estado personalizada. Next la conserva. Consulta la integración manual en el README.' : 'Custom status line found. See the README for manual integration.',
    connected: es ? 'Reinicia Claude Code tras vincularlo. La cuota se actualiza con las respuestas de una cuenta compatible.' : 'Restart Claude Code after linking. Quotas update with responses on supported accounts.'
  };
  section.updateUsage = () => {
    const data = client.get(provider);
    const checked = data?.sampledAt ? new Date(data.sampledAt).toLocaleString(lang) : '';
    const info = provider === 'claude' ? instructions[data?.link] || (es ? 'Comprobando Claude Code…' : 'Checking Claude Code…')
      : es ? 'Usa la sesión local de Codex con ChatGPT. Si faltan datos, comprueba el inicio de sesión y la CLI.' : 'Uses your local Codex ChatGPT session. Check the CLI and sign-in if data is missing.';
    hint.textContent = [info,checked && (es ? 'Última muestra · ' : 'Last sample · ') + checked,
      data?.error && (es ? 'No se pudo actualizar.' : 'Refresh failed.')].filter(Boolean).join(' ');
    link.hidden = provider !== 'claude' || !['connected','available'].includes(data?.link);
    link.textContent = data?.link === 'connected' ? (es ? 'Desvincular Claude Code' : 'Unlink Claude Code') : (es ? 'Vincular Claude Code' : 'Link Claude Code');
  };
  section.dataset.usageProvider = provider;
  section.updateUsage();
  link.onclick = async () => {
    const enable = client.get(provider)?.link === 'available';
    const confirmText = enable
      ? (es ? '¿Configurar statusLine en settings.json de Claude Code? Se guardará una copia del archivo existente. Solo se almacenan porcentajes y tiempos de reinicio.' : 'Configure statusLine in Claude Code settings.json? Existing settings are backed up. Only usage percentages and reset times are saved.')
      : (es ? '¿Quitar la línea de estado de Next de Claude Code?' : 'Remove the Next status line from Claude Code?');
    if (!window.confirm(confirmText)) return;
    link.disabled = true;
    try {
      const data = await client.refresh(provider,true,enable);
      if (data.error) notify(es ? 'Revisa settings.json de Claude Code.' : 'Check Claude Code settings.json.');
    } finally { link.disabled = false; }
  };
}

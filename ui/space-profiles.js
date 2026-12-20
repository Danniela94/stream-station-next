const presets = {
  helldivers: {
    name: 'Helldivers 2', page:['Despliegue','Deployment'],
    palette:['#ffe24e','#51452a','#101319','#e59722'],
    keys:[
      ['1','Principal','Primary','rifle'], ['2','Secundaria','Secondary','pistol'],
      ['3','Apoyo','Support','support'], ['4','Granada','Grenade','grenade'], ['5','Mochila','Backpack','inventory'],
      ['V','Estimulante','Stim','medic'], ['R','Recargar','Reload','reload'],
      ['F','Golpe','Melee','blade'], ['C','Agacharse','Crouch','down'], ['G','Lanzar gran.','Quick throw','throw'],
      ['Q','Marcar','Mark','pin'], ['E','Interactuar','Interact','hand'],
      ['Tab','Mapa','Map','world'], ['B','Gesto','Emote','social'], ['Enter','Chat','Chat','chat']
    ]
  },
  nms: {
    name:"No Man's Sky", page:['Exploración','Exploration'],
    palette:['#61f5e8','#124c58','#071327','#38aef9'],
    keys:[
      ['Tab','Inventario','Inventory','inventory'], ['X','Menú rápido','Quick menu','options'],
      ['C','Escanear','Scan','overlay'], ['T','Linterna','Torch','torch'], ['Z','Construir','Build','city'],
      ['G','Modo de arma','Weapon mode','rifle'], ['R','Recargar','Reload','reload'],
      ['K','Autoandar','Auto-walk','forward'], ['E','Interactuar','Interact','hand'], ['M','Mapa gal.','Galaxy map','orbit'],
      ['X','Sig. sistema','Next system','forward'], ['B','Base','Base system','home'],
      ['R','Información','System info','info'], ['F','Destino','Waypoint','pin'], ['T','Interfaz','Map UI','eye']
    ]
  }
};

export function spaceProfile(game,lang='es') {
  const preset = presets[game];
  const en = lang === 'en';
  return {name:preset.name,pages:[{name:preset.page[Number(en)],
    buttons:preset.keys.map(([shortcut,es,english],panel)=>({
      actionId:'system.hotkey',title:en ? english : es,config:{game,panel,shortcut}
    }))
  }]};
}

export function spacePanel(button) {
  const {game,panel} = button?.config || {};
  if (button?.actionId !== 'system.hotkey' || !Object.hasOwn(presets,game) || !Number.isInteger(panel)) return null;
  const preset = presets[game];
  if (!preset.keys[panel]) return null;
  const galaxy = game === 'nms' && panel >= 10;
  return {name:preset.name, symbol:preset.keys[panel][3], galaxy,
    palette:galaxy ? ['#ffb179','#583032','#170f26','#f87856'] : preset.palette};
}

export const spaceOutlines = {
  rifle:'M4 15H36V26H27L32 38H24L18 26H13L4 32ZM36 19H45M15 15V9H26V15',
  pistol:'M4 11H44V22H24L17 38H6L12 22H4ZM23 29H30V22M10 15V17',
  support:'M4 16H39V29H4ZM39 18L45 13V32L39 27M14 29V38M29 29V36M11 16V10H24V16',
  grenade:'M10 29a14 15 0 1 0 28 0a14 15 0 1 0 -28 0M17 15V6H31V15M31 6L42 18M11 28H37M24 16V43',
  medic:'M17 4H31V17H44V31H31V44H17V31H4V17H17Z',
  reload:'M41 17A18 18 0 1 0 42 29M41 6V18H29',
  blade:'M12 30L33 6L43 5L42 15L18 36ZM7 25L23 41M15 33L5 43',
  down:'M6 10L24 24L42 10M6 24L24 38L42 24',
  throw:'M4 28Q17 -8 44 19M32 19H44V7M7 36a7 7 0 1 0 14 0a7 7 0 1 0 -14 0',
  pin:'M24 44Q9 27 9 18A15 15 0 1 1 39 18Q39 27 24 44ZM19 18a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
  torch:'M15 15H33V22L29 27V44H19V27L15 22ZM24 4V8M9 6L13 10M39 6L35 10',
  forward:'M10 7L26 24L10 41M25 7L41 24L25 41',
  orbit:'M9 24a15 15 0 1 0 30 0a15 15 0 1 0 -30 0M9 23C-14 52 62 7 39 15',
  home:'M3 23L24 4L45 23M9 18V42H19V30H29V42H39V18',
  info:'M5 24a19 19 0 1 0 38 0a19 19 0 1 0 -38 0M20 22H24V34M19 34H29M24 13V14'
};

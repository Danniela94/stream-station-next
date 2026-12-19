// Original SS-550 layout. The last three keys always go back, home and forward.
export const sections = [
  ['index','Cabina','Cockpit'], ['pilot','Piloto','Pilot'], ['ship','Sistemas','Systems'],
  ['gunner','Armamento','Weapons'], ['ifcs','Control IFCS','Flight IFCS'], ['foot','A pie','On foot'],
  ['social','Social','Social'], ['mining','Minería','Mining'], ['salvage','Reciclaje','Salvage'], ['scan','Escáner','Scanning']
];

export function roleFor(data) {
  if (data.game !== 3) return '';
  if ([1,2].includes(data.locomotion)) return 'foot';
  return ({6:'scan',7:'mining',11:'salvage'})[data.operator] || ({1:'pilot',2:'gunner',3:'ship'})[data.role] || '';
}

const colors = ['#65dcff','#54e6ef','#88e7c0','#ff987e','#8aabff','#8ad6ff','#dfa0ff','#ffcf73','#95e594','#6acefb'];
const layouts = [
  [],
  ['speed','altitude','heading','vertical','boost','gear','vtol','master','quantum','lights','atc','ready'],
  ['shield','hull','h2','qtFuel','power','engines','weapons','generators','doors','locks','lights','life'],
  ['weapons','preset','decoy','noise','misl','gunMode','stagger','gimbals','lag','lines','turret1','night'],
  ['coupled','cruise','limiter','esp','gravityAssist','gsafe','stability','wind','core','proximity','wings','gforce'],
  ['player','crime','place','mission','health','oxygen','food','water','helmet','flash','glass','map'],
  ['wave','salute','greet','point','clap','dance','laugh','agree','disagree','sit','wait','cheer'],
  ['operator','mine','laser','min1','min2','min3','modifier','ping','scanMode','flight','speed','shield'],
  ['operator','salvage','gimbalMode','reset','wider','narrow','axis','left','right','both','fracture','split'],
  ['operator','scanMode','ping','scan','focusUp','focusDown','hail','place','destination','spool','calibration','eta']
];

// [game action ID, Spanish label, English label]. Other actions are discovered live.
export const bindings = {
  gear:['v_toggle_landing_system'], vtol:['v_vtol_toggle'], master:['v_master_mode_cycle'],
  quantum:['v_toggle_qdrive_engagement'], lights:['v_lights'], atc:['v_atc_request','Solicitar ATC','Call ATC'],
  ready:['v_flightready','Preparar vuelo','Flight ready'], power:['v_power_toggle'], engines:['v_power_toggle_thrusters'],
  weapons:['v_power_toggle_weapons'], generators:['v_power_toggle_shields'], doors:['v_toggle_all_doors'],
  locks:['v_toggle_all_doorlocks'], gunMode:['v_set_guns_mode','Modo armas','Guns mode'],
  stagger:['v_weapon_staggered_fire_toggle'], gimbals:['v_weapon_gimbals_state_toggle'],
  lag:['v_weapon_pip_toggle_lead_lag'], lines:['v_weapon_pip_prec_line_toggle'],
  turret1:['v_enter_remote_turret_1','Torreta 1','Turret 1'], night:['v_light_amplification_toggle'],
  coupled:['v_ifcs_vector_decoupling_toggle'], limiter:['v_ifcs_speed_limiter_toggle'],
  esp:['v_ifcs_toggle_esp'], gravityAssist:['v_ifcs_gravity_compensation_toggle'],
  gsafe:['v_ifcs_toggle_gforce_safety'], stability:['v_ifcs_stability_toggle'], wind:['v_ifcs_wind_compensation_toggle'],
  core:['v_ifcs_core_toggle'], proximity:['v_ifcs_proximity_assist_toggle'], wings:['v_transform_cycle'],
  helmet:['toggleEquipHelmet','Casco','Helmet'], flash:['toggle_flashlight','Linterna','Flashlight'],
  glass:['mobiglas','mobiGlas','mobiGlas'], map:['v_starmap','Mapa estelar','Star map'],
  mine:['v_set_mining_mode','Modo minería','Mining mode'], laser:['v_toggle_mining_laser_type','Láser','Laser'],
  modifier:['v_mining_use_permanent_modifier','Modificador','Modifier'], ping:['v_invoke_ping','Pulso','Ping'],
  scanMode:['v_set_scan_mode','Modo escáner','Scan mode'], flight:['v_set_flight_mode','Modo vuelo','Flight mode'],
  salvage:['v_set_salvage_mode','Reciclaje','Salvage mode'], gimbalMode:['v_salvage_toggle_gimbal_mode','Giro','Gimbal'],
  reset:['v_salvage_reset_gimbal','Recentrar','Recenter'], wider:['v_salvage_increase_beam_spacing','Separar','Spread'],
  narrow:['v_salvage_decrease_beam_spacing','Acercar','Narrow'], axis:['v_salvage_toggle_beam_spacing_axis','Eje','Axis'],
  left:['v_salvage_focus_left','Izquierda','Left'], right:['v_salvage_focus_right','Derecha','Right'],
  both:['v_salvage_focus_all_heads','Ambos','Both'], fracture:['v_salvage_focus_fracture','Fracturar','Fracture'],
  split:['v_salvage_focus_disintegrate','Desintegrar','Disintegrate'], scan:['v_scanning_trigger_scan','Escanear','Scan'],
  focusUp:['v_inc_scan_focus_level','Foco +','Focus +'], focusDown:['v_dec_scan_focus_level','Foco −','Focus −'],
  hail:['v_target_hail','Llamar','Hail']
};
for (let i=1; i<=3; i++) bindings['min'+i] = ['v_mining_use_consumable'+i,'Consumible '+i,'Consumable '+i];
layouts[6].forEach((id,i) => {
  bindings[id] = ['emote_'+id, ['Saludar','Saludo militar','Presentarse','Señalar','Aplaudir','Bailar','Reír','Asentir','Negar','Sentarse','Esperar','Celebrar'][i], id[0].toUpperCase()+id.slice(1)];
});

export function starProfile(lang = 'es') {
  const ix = lang === 'es' ? 1 : 2;
  function nav(pageIndex, icon) {
    return {actionId:'profile.gotoPage', title:sections[pageIndex][ix], icon, config:{pageIndex}};
  }
  function panel(id, page) {
    const [command = '',label] = bindings[id] || [];
    const style = ['shield','hull','h2','qtFuel','boost','health','oxygen','food','water','spool','calibration'].includes(id)
      ? 'ring' : id === 'speed' ? 'tape' : 'number';
    return {actionId:'star.panel',title:'',config:{field:label ? '' : id,command,style,accent:colors[page]}};
  }
  return {
    name:'Star Citizen', starAuto:true, starDelay:800,
    pages:sections.map((s,i) => ({
      name:s[ix], starRole:s[0],
      buttons:i === 0
        ? [panel('game',0), ...sections.slice(1).map((_,n) => nav(n+1,['✈','⚙','⌖','◇','♙','✧','◆','⬡','◎'][n])),
          ...['shield','hull','speed','crime','place'].map(id => panel(id,0))]
        : [...layouts[i].map(id => panel(id,i)), nav(i === 1 ? 9 : i-1,'‹'), nav(0,'⌂'), nav(i === 9 ? 1 : i+1,'›')]
    }))
  };
}

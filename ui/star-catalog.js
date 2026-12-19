import { bindings } from './star-profile.js';

// Stable public command identifiers. The connected game's list takes precedence for execution.
export const catalog = new Map();
function add(id, label) {
  const group = id.startsWith('emote_') ? 'Gestos/Emotes'
    : id.startsWith('v_ifcs_') ? 'Control de vuelo/Flight controls'
    : id.startsWith('v_weapon_') ? 'Armamento/Weapons'
    : id.startsWith('v_power_') ? 'Energía/Power'
    : id.startsWith('v_salvage_') ? 'Reciclaje/Salvage'
    : id.startsWith('v_mining_') ? 'Minería/Mining'
    : id.startsWith('v_') ? 'Nave/Ship' : 'Personal/Personal';
  catalog.set(id,{id,label,group});
}
for (const [id] of Object.values(bindings)) add(id);
for (const [name,label] of Object.entries({
  lights:'Luces',light_amplification:'Visión nocturna',flight_advanced_hud:'HUD avanzado',ifcs_gsafe:'Seguridad G',
  ifcs_command:'IFCS mando',ifcs_core:'Núcleo IFCS',ifcs_gravity_compensation:'Compensar gravedad',
  ifcs_proximity_assist:'Ayuda de proximidad',ifcs_speed_limiter:'Limitador',ifcs_stability:'Estabilidad',
  ifcs_vector_decoupling:'Desacoplar',ifcs_wind_compensation:'Compensar viento',vtol:'VTOL',
  power_set:'Energía',power_set_shields:'Escudos',power_set_thrusters:'Motores',power_set_weapons:'Armas',
  weapon_pip_fade:'Atenuar PIP',weapon_pip_prec_line:'Línea de precisión',weapon_staggered_fire:'Fuego alternado',weapon_ui_scale:'Zoom de armas'
})) {
  add('v_'+name+'_on',label+' · activar');
  add('v_'+name+'_off',label+' · desactivar');
  if (['flight_advanced_hud','ifcs_command','weapon_pip_fade','weapon_ui_scale'].includes(name)) add('v_'+name+'_toggle',label+' · alternar');
}
for (const [name,label] of Object.entries({
  angry:'Enfado',atease:'Descanso',attention:'Firmes',blah:'Bla bla',bored:'Aburrimiento',bow:'Reverencia',
  burp:'Eructar',chicken:'Gallina',come:'Ven aquí',cry:'Llorar',failure:'Fracaso',flex:'Músculos',flirt:'Coquetear',
  gasp:'Sorpresa',gloat:'Presumir',launch:'Despegue',rude:'Grosería',sleep:'Dormir',smell:'Oler',
  taunt:'Provocar',threaten:'Amenazar',whistle:'Silbar'
})) add('emote_'+name,label);
for (const [id,label] of Object.entries({
  visor_wipe:'Limpiar visor',pc_pit_inventory:'Inventario',foip_cyclechannel:'Cambiar canal',foip_pushtotalk:'Hablar',
  foip_pushtotalk_proximity:'Hablar por proximidad',foip_viewownplayer:'Ver personaje',headtrack_enabled:'Seguimiento de cabeza',
  headtrack_recenter_device:'Centrar seguimiento',hmd_recenter:'Centrar visor',hmd_theater_mode_toggle:'Modo cine',hmd_toggle:'Alternar visor',
  v_close_all_doors:'Cerrar puertas',v_lock_all_doors:'Bloquear puertas',v_lock_all_ports:'Bloquear puertos',
  v_open_all_doors:'Abrir puertas',v_toggle_all_portlocks:'Alternar puertos',v_unlock_all_doors:'Desbloquear puertas',
  v_unlock_all_ports:'Desbloquear puertos',v_eject:'Eyección',v_emergency_exit:'Salida de emergencia',
  v_enter_remote_turret_2:'Torreta 2',v_enter_remote_turret_3:'Torreta 3',v_operator_mode_cycle_back:'Modo anterior',
  v_operator_mode_cycle_forward:'Modo siguiente',v_set_quantum_mode:'Modo cuántico',v_set_refuel_mode:'Repostaje',
  v_toggle_docking_request:'Solicitar acople',v_self_destruct:'Autodestrucción',v_jettison_volatile_cargo:'Expulsar carga volátil',
  v_atc_loading_area_request:'Solicitar área de carga',v_deploy_landing_system:'Bajar tren',v_retract_landing_system:'Subir tren',
  v_ifcs_reset_gmeter_max:'Reiniciar máximo G',v_ifcs_speed_limiter_down:'Reducir límite',v_ifcs_speed_limiter_up:'Aumentar límite',
  v_ifcs_throttle_swap_mode:'Alternar acelerador',v_ifcs_throttle_set_sticky:'Acelerador fijo',v_ifcs_throttle_set_normal:'Acelerador normal',
  v_master_mode_set_nav:'Modo NAV',v_master_mode_set_scm:'Modo SCM',v_transform_deploy:'Desplegar',v_transform_retract:'Recoger',
  v_salvage_cycle_modifiers_focused:'Modificar selección',v_salvage_cycle_modifiers_left:'Modificar izquierda',
  v_salvage_cycle_modifiers_right:'Modificar derecha',v_salvage_cycle_modifiers_structural:'Modificar estructura',
  tractor_beam_vehicle_increase_distance:'Alejar rayo tractor',tractor_beam_vehicle_decrease_distance:'Acercar rayo tractor',
  v_weapon_gimbals_state_set_locked:'Fijar gimbal',v_weapon_gimbals_state_set_unlocked:'Liberar gimbal',
  v_weapon_pip_combination_type_set_combined_weapon_group:'PIP combinado',v_weapon_pip_combination_type_set_single:'PIP individual',
  v_weapon_pip_combination_type_toggle:'Alternar grupo PIP',v_weapon_pip_set_lag:'PIP retrasado',v_weapon_pip_set_lead:'PIP adelantado'
})) add(id,label);

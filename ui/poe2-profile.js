// Menu order and initial shortcuts follow the player's in-game key assignments.
// The title is intentionally short enough to read on a single SS-550 key.
const panels = {
  inventory: ['I', 'Inventario', 'Inventory'],
  skills: ['G', 'Habilidades', 'Skills'],
  passives: ['P', 'Pasivas', 'Passives'],
  character: ['C', 'Personaje', 'Character'],
  world: ['U', 'Mundo', 'World'],
  overlay: ['Tab', 'Mapa', 'Overlay map'],
  social: ['J', 'Social', 'Social'],
  market: ['Slash', 'Mercado', 'Market'],
  challenges: ['H', 'Desafíos', 'Challenges'],
  events: ['', 'Eventos', 'Events'],
  cosmetics: ['K', 'Cosméticos', 'Cosmetics'],
  options: ['O', 'Opciones', 'Options']
};

export function poe2Profile(lang = 'es') {
  const buttons = Object.entries(panels).map(([poePanel, [shortcut, es, en]]) => ({
    actionId: 'system.hotkey', title: lang === 'es' ? es : en,
    config: { poePanel, shortcut }
  }));
  return {
    name: 'Path of Exile 2',
    pages: [{ name: lang === 'es' ? 'Paneles' : 'Panels', buttons: [...buttons, null, null, null] }]
  };
}

export function isPoePanel(button) {
  return button?.actionId === 'system.hotkey' && Object.hasOwn(panels, button.config?.poePanel);
}

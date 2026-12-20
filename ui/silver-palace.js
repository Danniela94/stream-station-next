// PC bindings, editable through the standard shortcut recorder.
const pages = [
  [
    ['B','Inventario','Items','inventory'],
    ['C','Personajes','Characters','character'],
    ['M','Mapa','Map','world'],
    ['J','Encargos','Commissions','orders'],
    ['T','Compañeros','Partners','social'],
    ['F1','Eventos','City events','events'],
    ['F2','Agenda','Agenda','calendar'],
    ['F3','Revelación','Revelation','cosmetics'],
    ['N','Hora','Time','time'],
    ['I','Correo','Mail','mail'],
    ['H','Guía','Guide','book'],
    ['F5','Tienda','Store','market'],
    ['F6','Foto','Photo mode','camera'],
    ['Esc','Menú','Menu','options']
  ], [
    ['1','Aliado 1','Partner 1','character'],
    ['2','Aliado 2','Partner 2','character'],
    ['3','Aliado 3','Partner 3','character'],
    ['4','Aliado 4','Partner 4','character'],
    ['G','Seguir misión','Track quest','overlay'],
    ['F','Interactuar','Interact','hand'],
    ['V','Montura','Mount','mount'],
    ['Z','Sigilo','Stealth','eye'],
    ['E','Habilidad','Skill','skills'],
    ['Q','Definitiva','Ultimate','burst'],
    ['L','Orden','Warrant','orders'],
    ['K','Plan de fase','Phase plan','passives'],
    ['R','Reconstruir','Recreate','city'],
    ['Enter','Chat','Chat','chat']
  ]
];

export function silverPalaceProfile(lang = 'es') {
  const titles = lang === 'es' ? ['Paneles', 'Exploración'] : ['Panels', 'Exploration'];
  return {
    name: 'Silver Palace',
    pages: pages.map((rows, i) => ({
      name: titles[i],
      buttons: [
        ...rows.map(([shortcut, es, en, silverPanel]) => ({
          actionId:'system.hotkey', title:lang === 'es' ? es : en, config:{ shortcut, silverPanel }
        })),
        {actionId:'profile.gotoPage', title:titles[1-i], config:{ pageIndex:1-i }}
      ]
    }))
  };
}

const symbols = new Set(pages.flat().map(row => row[3]));
export function isSilverPanel(button) {
  return button?.actionId === 'system.hotkey' && symbols.has(button.config?.silverPanel);
}

export const silverOutlines = {
  orders:'M16 7H7V44H41V7H32 M16 4H32V12H16Z M14 22H34M14 30H34M14 37H24',
  calendar:'M5 11H43V43H5Z M14 5V16M34 5V16 M5 20H43 M14 27H17M25 27H34M14 35H17M25 35H34',
  time:'M4 24a20 20 0 1 0 40 0a20 20 0 1 0 -40 0M24 11V24L33 30',
  mail:'M3 9H45V39H3Z M3 10L24 27L45 10M4 38L17 23M44 38L31 23',
  book:'M24 12Q18 6 4 7V37Q18 36 24 42Q30 36 44 37V7Q30 6 24 12V42M10 16L17 18M31 18L38 16',
  camera:'M4 13H14L18 7H30L34 13H44V41H4Z M15 26a9 9 0 1 0 18 0a9 9 0 1 0 -18 0',
  hand:'M13 30V10Q17 5 20 10V24V5Q24 1 27 5V24V9Q31 5 34 9V26V15Q40 11 41 17V32L35 44H17L4 28Q5 22 13 30',
  mount:'M9 43L17 27L8 31L4 24L18 8L17 3L26 8Q43 12 42 43ZM17 17H19M28 16L33 24',
  eye:'M3 24Q24 -6 45 24Q24 54 3 24ZM16 24a8 8 0 1 0 16 0a8 8 0 1 0 -16 0 M6 43L42 5',
  burst:'M24 2L29 17L42 10L34 22L46 28L31 30L33 44L24 34L15 44L17 30L2 28L14 22L6 10L19 17Z',
  city:'M3 42H45M6 42V19H16V42M16 19L24 4L32 19V42M32 19H42V42M24 22V26M24 34V42',
  chat:'M4 7H44V35H24L12 44V35H4Z M13 18H35M13 26H27'
};

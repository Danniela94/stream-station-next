import { isSilverPanel, silverOutlines } from './silver-palace.js';
import { isPoePanel } from './poe2-profile.js';
import { spacePanel, spaceOutlines } from './space-profiles.js';

export const isGamePanel = button => isPoePanel(button) || isSilverPanel(button) || Boolean(spacePanel(button));

export function hasShortcut(button) {
  return typeof button?.config?.shortcut === 'string' && Boolean(button.config.shortcut.trim());
}

export function shortcutBadge(shortcut, lang) {
  if (!shortcut) return lang === 'es' ? 'Sin asignar' : 'Unbound';
  return String(shortcut).replace(/Slash$/, '/').replace(/Tab$/, 'TAB');
}

// Original line drawings in a 48-unit grid. All faces share the same physical and UI canvas.
const outlines = {
  inventory: 'M16 12V9Q16 4 21 4H27Q32 4 32 9V12 M7 23V40Q7 44 12 44H36Q41 44 41 40V23 M5 12H43V22L29 28M19 28L5 22V12 M19 23H29V33H19Z M24 33V37',
  skills: 'M24 3L34 15L24 27L14 15Z M12 24L21 34L12 44L3 34Z M36 24L45 34L36 44L27 34Z',
  passives: 'M24 44V32L10 22V14M24 32L38 22V14M24 32V13 M19 8a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M5 10a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M33 10a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M17 44H31',
  character: 'M14 15Q14 4 24 4Q34 4 34 15C34 21 29 24 30 28L41 34L44 43H4L7 34L18 28C19 24 14 21 14 15Z M17 30L24 37L31 30',
  world: 'M4 10L17 4L31 10L44 4V38L31 44L17 38L4 44Z M17 5V38M31 10V43 M9 31L13 27M21 23L26 19M36 16L40 12M36 12L40 16',
  overlay: 'M5 24a19 19 0 1 0 38 0a19 19 0 1 0 -38 0 M24 2V9M24 39V46M2 24H9M39 24H46 M34 13L29 28L14 35L19 20Z M19 20L29 28',
  social: 'M16 16a8 8 0 1 0 16 0a8 8 0 1 0 -16 0 M11 42V38Q11 29 24 29Q37 29 37 38V42Z M10 13Q2 17 9 25L4 30L3 36 M38 13Q46 17 39 25L44 30L45 36',
  market: 'M24 4V42M15 43H33 M5 13L24 9L43 13 M11 12L3 30Q11 39 19 30L11 12 M37 12L29 30Q37 39 45 30L37 12 M4 30H18M30 30H44',
  challenges: 'M12 5H36V15Q36 27 24 31Q12 27 12 15Z M12 10H4Q4 24 15 24 M36 10H44Q44 24 33 24 M24 31V38L15 42H33L24 38 M24 12V21M20 16H28',
  events: 'M9 4V44 M9 9Q18 3 26 9Q35 14 42 8L38 18L42 28Q35 34 26 29Q18 23 9 29',
  cosmetics: 'M4 17L14 6H34L44 17L24 43Z M4 17H44 M24 43L15 17L24 6L33 17L24 43',
  options: 'M17 24a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M20 4H28L29 9L34 11L39 8L44 15L40 19L41 24L46 26L43 34H37L33 38V43L24 45L21 40L16 38L11 41L5 35L8 30L6 25L2 22L5 14H11L15 10L14 6Z'
};

export function drawGamePanel(ctx, button, { title, lang, textColor, titleScale, iconScale, background, resized }) {
  const silver = isSilverPanel(button);
  const space = spacePanel(button);
  const bound = hasShortcut(button);
  const [accent,center,edge,shade] = space?.palette || (silver
    ? ['#95e6ff','#203c59','#070c1e','#9a9ded']
    : bound ? ['#eac483','#42301e','#0b0909','#bc8544'] : ['#afa79b','#2b2928','#0b0909','#766f68']);
  if (!background) {
    const glow = ctx.createRadialGradient(150, 77, 12, 150, 77, 220);
    glow.addColorStop(0, center);
    glow.addColorStop(1, edge);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 300, 300);
  }
  ctx.strokeStyle = accent + '85';
  ctx.lineWidth = 3;
  ctx.stroke(new Path2D('M10 37V10H37 M263 10H290V37 M10 263V290H37 M263 290H290V263'));
  const showLabel = Boolean(title) && !resized;
  ctx.save();
  ctx.translate(150, showLabel ? 89 : 150);
  const size = Math.min(showLabel ? 146 : 244, (showLabel ? 115 : 156) * iconScale) / 48;
  ctx.scale(size, size);
  ctx.translate(-24,-24);
  const metal = ctx.createLinearGradient(0, 0, 6, 48);
  metal.addColorStop(0, silver || space ? '#f6fbff' : '#fff4ce');
  metal.addColorStop(0.6, accent);
  metal.addColorStop(1, shade);
  ctx.lineWidth = 3.6;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = metal;
  const symbol = space?.symbol ?? (silver ? button.config.silverPanel : button.config.poePanel);
  ctx.stroke(new Path2D(spaceOutlines[symbol] || silverOutlines[symbol] || outlines[symbol]));
  ctx.restore();
  if (!showLabel) return;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + Math.min(52, 41 * titleScale) + 'px "Segoe UI", sans-serif';
  ctx.fillStyle = textColor || (silver ? '#effbff' : '#fff4de');
  ctx.fillText(title, 150, 191, 268);
  const label = shortcutBadge(button.config.shortcut, lang);
  ctx.font = 'bold 33px "Segoe UI", sans-serif';
  const half = Math.min(125, Math.max(31,ctx.measureText(label).width / 2 + 16));
  ctx.fillStyle = '#100d0bce';
  ctx.strokeStyle = accent + 'a8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(150-half, 225, half*2, 52, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.fillText(label, 150, 250, half*2-20);
}

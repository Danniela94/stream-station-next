const hexColor = /^#[0-9a-f]{6}$/i;

export function normalizeTileBackground(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const type = value.type;
  if (type === 'solid') {
    return hexColor.test(value.color) ? { type, color: value.color.toLowerCase() } : null;
  }
  if (!['linear', 'radial'].includes(type) || !Array.isArray(value.stops)) return null;
  if (value.stops.length < 2 || value.stops.length > 5) return null;
  const stops = value.stops.map((stop) => {
    if (!stop || typeof stop !== 'object' || !hexColor.test(stop.color)) return null;
    const position = Number(stop.position);
    if (!Number.isFinite(position)) return null;
    return { color: stop.color.toLowerCase(), position: Math.max(0, Math.min(100, Math.round(position))) };
  });
  if (stops.some((stop) => !stop)) return null;
  stops.sort((left, right) => left.position - right.position);
  if (type === 'radial') return { type, stops };
  const angle = Number(value.angle);
  if (!Number.isFinite(angle)) return null;
  return { type, angle: ((Math.round(angle) % 360) + 360) % 360, stops };
}

export function tileBackgroundCss(value) {
  const background = normalizeTileBackground(value);
  if (!background) return '';
  if (background.type === 'solid') return background.color;
  const stops = background.stops.map(({ color, position }) => `${color} ${position}%`).join(', ');
  return background.type === 'radial'
    ? `radial-gradient(circle, ${stops})`
    : `linear-gradient(${background.angle}deg, ${stops})`;
}

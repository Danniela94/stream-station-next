import { normalizeTileBackground } from './tile-background.js';

const tileParts = ['title', 'value', 'detail', 'location', 'condition', 'icon'];
const validColor = /^#[0-9a-f]{6}$/i;

export function captureTileDesign(button, { supportsAccent = false, defaultAccent = 'auto' } = {}) {
  if (!button || typeof button !== 'object') return null;
  const background = normalizeTileBackground(button.background);
  const textColor = typeof button.textColor === 'string' && validColor.test(button.textColor.trim())
    ? button.textColor.trim().toLowerCase()
    : '';
  const tileSizes = {};
  for (const part of tileParts) {
    const scale = Number(button.tileSizes?.[part]);
    if (Number.isFinite(scale)) tileSizes[part] = Math.max(0.5, Math.min(1.8, scale));
  }
  const style = {
    icon: typeof button.icon === 'string' && button.icon.trim() ? button.icon : '',
    imageRef: typeof button.imageRef === 'string' ? button.imageRef : '',
    background,
    textColor,
    showTitle: button.showTitle !== false,
    textSize: Math.max(14, Math.min(36, Number(button.textSize) || 22)),
    tileSizes,
  };
  if (supportsAccent) style.accentColor = button.config?.accentColor || defaultAccent || 'auto';

  const hasCustomStyle = Boolean(style.icon || style.imageRef || style.background || style.textColor
    || button.showTitle === false || button.textSize || Object.keys(style.tileSizes).length
    || (style.accentColor && style.accentColor !== 'auto'));
  return hasCustomStyle ? style : null;
}

export function applyTileDesign(button, style, { supportsAccent = false, defaultAccent = 'auto' } = {}) {
  if (!button || typeof button !== 'object' || !style || typeof style !== 'object') return button;
  for (const [key, value] of Object.entries({
    icon: style.icon,
    imageRef: style.imageRef,
    background: style.background,
    textColor: style.textColor,
    showTitle: style.showTitle,
    textSize: style.textSize,
    tileSizes: style.tileSizes,
  })) {
    if (key === 'tileSizes') {
      if (value && typeof value === 'object' && Object.keys(value).length) button.tileSizes = { ...value };
      else delete button.tileSizes;
    } else if (key === 'background' || key === 'textColor' || key === 'imageRef' || key === 'icon') {
      if (value) button[key] = key === 'background' ? structuredClone(value) : value;
      else delete button[key];
    } else {
      button[key] = value;
    }
  }
  if (supportsAccent) {
    button.config ||= {};
    button.config.accentColor = style.accentColor || defaultAccent || 'auto';
  }
  return button;
}

export function copyTileDesignImageAsset(profile, button, imageRef, imageAsset, { createRef = () => `custom-${crypto.randomUUID()}` } = {}) {
  if (!profile || typeof profile !== 'object' || !button || typeof button !== 'object' || typeof imageRef !== 'string' || !imageRef.trim()) return null;
  const sourceRef = imageRef.trim().toLowerCase();
  profile.legacy ||= {};
  profile.legacy.assets ||= {};
  const assets = profile.legacy.assets;
  const existing = assets[sourceRef];
  if (!imageAsset || typeof imageAsset.mimeType !== 'string' || typeof imageAsset.data !== 'string') {
    if (existing) {
      button.imageRef = sourceRef;
      return sourceRef;
    }
    delete button.imageRef;
    return null;
  }

  let targetRef = sourceRef;
  if (existing && (existing.mimeType !== imageAsset.mimeType || existing.data !== imageAsset.data)) targetRef = String(createRef()).toLowerCase();
  if (!assets[targetRef]) assets[targetRef] = structuredClone(imageAsset);
  button.imageRef = targetRef;
  return targetRef;
}

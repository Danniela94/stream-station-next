import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTileDesign, captureTileDesign, copyTileDesignImageAsset } from '../ui/tile-design.js';

test('captures only visual properties and clamps per-part text scales', () => {
  const design = captureTileDesign({
    actionId: 'system.metric',
    title: 'Keep source title out of copied style',
    icon: '◉',
    imageRef: 'asset-a',
    applicationIcon: 'data:image/png;base64,source-only',
    background: { type: 'linear', angle: 90, stops: [{ color: '#102030', position: 0 }, { color: '#40d0e0', position: 100 }] },
    textColor: '#ABCDEF',
    showTitle: false,
    textSize: 45,
    tileSizes: { value: 2, icon: 0.3, unknown: 1.5 },
    size: { width: 3, height: 2 },
    config: { metric: 'net', accentColor: 'violet', target: 'leave-this-alone' },
  }, { supportsAccent: true, defaultAccent: 'auto' });

  assert.deepEqual(design, {
    icon: '◉',
    imageRef: 'asset-a',
    background: { type: 'linear', angle: 90, stops: [{ color: '#102030', position: 0 }, { color: '#40d0e0', position: 100 }] },
    textColor: '#abcdef',
    showTitle: false,
    textSize: 36,
    tileSizes: { value: 1.8, icon: 0.5 },
    accentColor: 'violet',
  });
});

test('does not offer a copy for a tile with only default appearance', () => {
  assert.equal(captureTileDesign({ actionId: 'system.open', config: { target: 'app.exe' } }), null);
  assert.equal(captureTileDesign({ actionId: 'system.metric', config: { accentColor: 'auto' } }, { supportsAccent: true }), null);
});

test('applies appearance while preserving the target action, config, title and physical size', () => {
  const target = {
    actionId: 'system.open',
    title: 'Calculator',
    config: { target: 'calc.exe', applicationName: 'Calculator' },
    size: { width: 2, height: 1 },
    icon: 'old',
    imageRef: 'old-image',
    background: { type: 'solid', color: '#ff0000' },
    textColor: '#ffffff',
    showTitle: false,
    textSize: 33,
    tileSizes: { title: 1.5 },
  };
  const style = {
    icon: '', imageRef: '', background: null, textColor: '#00aaff', showTitle: true,
    textSize: 24, tileSizes: { title: 1.1, icon: 1.3 }, accentColor: 'violet',
  };

  applyTileDesign(target, style);

  assert.equal(target.actionId, 'system.open');
  assert.equal(target.title, 'Calculator');
  assert.deepEqual(target.config, { target: 'calc.exe', applicationName: 'Calculator' });
  assert.deepEqual(target.size, { width: 2, height: 1 });
  assert.equal(target.icon, undefined);
  assert.equal(target.imageRef, undefined);
  assert.equal(target.background, undefined);
  assert.equal(target.textColor, '#00aaff');
  assert.equal(target.showTitle, true);
  assert.equal(target.textSize, 24);
  assert.deepEqual(target.tileSizes, { title: 1.1, icon: 1.3 });
});

test('copies accent only into actions that declare an accent setting', () => {
  const target = { actionId: 'system.metric', config: { metric: 'net', accentColor: 'green' } };
  applyTileDesign(target, { accentColor: 'violet' }, { supportsAccent: true, defaultAccent: 'auto' });
  assert.deepEqual(target.config, { metric: 'net', accentColor: 'violet' });

  const ordinary = { actionId: 'system.open', config: { target: 'app.exe' } };
  applyTileDesign(ordinary, { accentColor: 'violet' });
  assert.deepEqual(ordinary.config, { target: 'app.exe' });
});

test('copies the referenced image asset into a profile without overwriting its other data', () => {
  const profile = { name: 'Target', pages: [] };
  const button = { actionId: 'system.open', config: { target: 'app.exe' } };
  const image = { mimeType: 'image/png', data: 'cG5n', size: 3 };

  assert.equal(copyTileDesignImageAsset(profile, button, 'custom-source', image), 'custom-source');
  assert.equal(button.imageRef, 'custom-source');
  assert.deepEqual(profile.legacy.assets['custom-source'], image);
  assert.deepEqual(profile.pages, []);
});

test('preserves an existing image with a conflicting reference by creating a new one', () => {
  const profile = { legacy: { assets: { 'builtin-white-play': { mimeType: 'image/png', data: 'b2xk', size: 3 } } } };
  const button = {};
  const image = { mimeType: 'image/png', data: 'bmV3', size: 3 };

  const reference = copyTileDesignImageAsset(profile, button, 'builtin-white-play', image, { createRef: () => 'custom-copy-1' });

  assert.equal(reference, 'custom-copy-1');
  assert.equal(button.imageRef, 'custom-copy-1');
  assert.equal(profile.legacy.assets['builtin-white-play'].data, 'b2xk');
  assert.equal(profile.legacy.assets['custom-copy-1'].data, 'bmV3');
});

test('keeps an existing reference when no asset transfer is needed and clears broken references', () => {
  const profile = { legacy: { assets: { image: { mimeType: 'image/png', data: 'cG5n' } } } };
  const button = {};
  assert.equal(copyTileDesignImageAsset(profile, button, 'image', null), 'image');
  assert.equal(button.imageRef, 'image');
  assert.equal(copyTileDesignImageAsset(profile, button, 'missing', null), null);
  assert.equal(button.imageRef, undefined);
});

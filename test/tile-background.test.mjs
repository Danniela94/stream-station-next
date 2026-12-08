import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeTileBackground, tileBackgroundCss } from '../ui/tile-background.js';

test('normalizes safe solid colors and CSS gradient stops', () => {
  assert.deepEqual(normalizeTileBackground({ type: 'solid', color: '#AABBCC' }), {
    type: 'solid', color: '#aabbcc'
  });
  assert.equal(tileBackgroundCss({
    type: 'linear', angle: -30,
    stops: [{ color: '#FFFFFF', position: 100 }, { color: '#000000', position: 0 }]
  }), 'linear-gradient(330deg, #000000 0%, #ffffff 100%)');
  assert.equal(tileBackgroundCss({
    type: 'radial',
    stops: [{ color: '#FF0000', position: 0 }, { color: '#0000FF', position: 100 }]
  }), 'radial-gradient(circle, #ff0000 0%, #0000ff 100%)');
});

test('rejects invalid colors, modes, and stop counts', () => {
  assert.equal(normalizeTileBackground({ type: 'solid', color: 'red; background:url(x)' }), null);
  assert.equal(normalizeTileBackground({ type: 'conic', angle: 45, stops: [] }), null);
  assert.equal(normalizeTileBackground({ type: 'linear', angle: 45, stops: [{ color: '#ffffff', position: 0 }] }), null);
  assert.equal(tileBackgroundCss(null), '');
});

test('clamps and orders gradient stops while rejecting injected CSS', () => {
  assert.deepEqual(normalizeTileBackground({
    type: 'linear', angle: 720,
    stops: [
      { color: '#ffffff', position: 140 },
      { color: '#000000', position: -20 }
    ]
  }), {
    type: 'linear', angle: 0,
    stops: [{ color: '#000000', position: 0 }, { color: '#ffffff', position: 100 }]
  });
  assert.equal(normalizeTileBackground({
    type: 'linear', angle: 45,
    stops: [{ color: '#ffffff', position: 0 }, { color: 'red; background:url(x)', position: 100 }]
  }), null);
});

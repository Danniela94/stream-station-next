import test from 'node:test';
import assert from 'node:assert/strict';
import { poe2Profile, isPoePanel } from '../ui/poe2-profile.js';
import { hasShortcut, shortcutBadge } from '../ui/game-panel.js';
import { shouldRunPhysicalActionOnEdge } from '../device/physical-actions.js';

test('PoE 2 keeps the menu order, 11 shortcuts, unbound Events and three free keys', () => {
  const {pages} = poe2Profile();
  assert.equal(pages.length,1);
  const keys = pages[0].buttons;
  assert.deepEqual(keys.map(key => key?.config.shortcut ?? null),
    ['I','G','P','C','U','Tab','J','Slash','H','','K','O',null,null,null]);
  assert.deepEqual(keys.filter(isPoePanel).map(key => key.title), [
    'Inventario','Habilidades','Pasivas','Personaje','Mundo','Mapa',
    'Social','Mercado','Desafíos','Eventos','Cosméticos','Opciones'
  ]);
  assert.equal(keys.filter(hasShortcut).length,11);
  for (const key of keys.filter(hasShortcut)) {
    assert.equal(shouldRunPhysicalActionOnEdge(key.actionId,key.config,'press'), true);
    assert.equal(shouldRunPhysicalActionOnEdge(key.actionId,key.config,'release'), false);
  }
});

test('reassigning a panel updates its badge and leaves independent presets untouched', () => {
  const copy = poe2Profile('en').pages[0].buttons[9];
  assert.equal(copy.title,'Events');
  assert.equal(shortcutBadge(copy.config.shortcut,'en'),'Unbound');
  copy.config.shortcut = 'Ctrl+Slash';
  assert.equal(hasShortcut(copy),true);
  assert.equal(shortcutBadge(copy.config.shortcut,'en'),'Ctrl+/');
  assert.equal(shortcutBadge('Tab','es'),'TAB');
  const original = poe2Profile().pages[0].buttons[9];
  assert.equal(hasShortcut(original),false);
  assert.equal(shortcutBadge(original.config.shortcut,'es'),'Sin asignar');
  assert.equal(isPoePanel({actionId:'system.hotkey',config:{shortcut:'I'}}),false);
  assert.equal(isPoePanel({actionId:'system.open',config:copy.config}),false);
});

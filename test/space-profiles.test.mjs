import test from 'node:test';
import assert from 'node:assert/strict';
import { spaceProfile, spacePanel } from '../ui/space-profiles.js';
import { drawGamePanel, isGamePanel } from '../ui/game-panel.js';

for (const [game,expected] of [
  ['helldivers','1 2 3 4 5 V R F C G Q E Tab B Enter'],
  ['nms','Tab X C T Z G R K E M X B R F T']
]) {
  test(game + ' has 15 editable controls and a vector for every key', t => {
    const {buttons} = spaceProfile(game).pages[0];
    assert.deepEqual(buttons.map(b=>b.config.shortcut),expected.split(' '));
    assert.equal(buttons.filter(b=>spacePanel(b).galaxy).length,game==='nms'?5:0);
    const original = globalThis.Path2D;
    t.after(()=>{ if(original) globalThis.Path2D=original; else delete globalThis.Path2D; });
    globalThis.Path2D = class { constructor(d) { assert.match(d,/^M/); } };
    const ctx = new Proxy({}, {get:()=>()=>({addColorStop(){}})});
    for (const button of buttons) {
      assert.ok(isGamePanel(button));
      drawGamePanel(ctx,button,{title:button.title,lang:'es',titleScale:1,iconScale:1});
    }
    buttons[0].config.shortcut='F12';
    assert.notEqual(spaceProfile(game,'en').pages[0].buttons[0].config.shortcut,'F12');
  });
}

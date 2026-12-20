import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutoProfileSession } from '../ui/auto-profile.js';

function fixture() {
  const home = {name:'Principal', activePage:2};
  const game = {name:'PoE', autoSwitchEnabled:true, autoSwitchApplication:'F:/Games/PoE.exe', activePage:0};
  const game2 = {name:'SC', autoSwitchEnabled:true, autoSwitchApplication:'G:/Games/StarCitizen.exe', activePage:1};
  const other = {name:'Otro', activePage:1};
  const profiles = [home, game, game2, other];
  const session = createAutoProfileSession();
  let current = home;
  const update = event => (current = session.update(profiles,current,event));
  const focus = profile => update({target:profile.autoSwitchApplication});
  const select = profile => { current = profile; session.reconcile(profiles,current); };
  const close = profile => update({target:'C:/Next.exe',isNextWindow:true,focusChanged:false,closedApplications:[profile.autoSwitchApplication]});
  return {home,game,game2,other,profiles,session,update,focus,close,select};
}

test('keep a game on Alt+Tab, then return to the previous profile and page on background exit', () => {
  const {home,game,other,profiles,session,update,select,close} = fixture();
  select(other);
  assert.equal(update({target:'f:\\games\\POE.EXE'}),game);
  assert.deepEqual(session.targets(),['f:\\games\\poe.exe']);
  assert.equal(session.startupIndex(profiles,1),3);
  assert.equal(update({target:'C:/editor.exe'}),game);
  assert.equal(update({target:'',isNextWindow:true}),game);
  assert.equal(close(game),other);
  assert.equal(other.activePage,1);
  assert.equal(home.activePage,2);
  assert.deepEqual(session.targets(),[]);
});

test('switch between two linked applications and skip any that already closed', () => {
  for (const backgroundExit of [false,true]) {
    const {home,game,game2,focus,close} = fixture();
    focus(game);
    assert.equal(focus(game2),game2);
    if (backgroundExit) assert.equal(close(game),game2);
    assert.equal(close(game2),backgroundExit ? home : game);
    assert.equal(close(game),home);
  }
});

test('manual selection, unlinking and removal of the previous profile remain safe', () => {
  const {home,game,other,profiles,select,focus,update,close} = fixture();
  focus(game);
  select(other);
  assert.equal(close(game),other);
  select(home);
  focus(game);
  game.autoSwitchEnabled = false;
  assert.equal(close(game),game);
  game.autoSwitchEnabled = true;
  focus(game);
  profiles.splice(profiles.indexOf(home),1);
  assert.equal(close(game),other);
  assert.equal(update({target:'C:/unrelated/PoE.exe'}),other);
});

test('a linked profile already selected can return to the first normal profile', () => {
  const {profiles,home,game,session} = fixture();
  session.update(profiles,game,{target:game.autoSwitchApplication});
  assert.equal(session.update(profiles,game,{target:'',closedApplications:[game.autoSwitchApplication]}),home);
});

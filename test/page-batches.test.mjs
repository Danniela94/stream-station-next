import test from 'node:test';
import assert from 'node:assert/strict';
import { createSs550WindowsHidImageSequenceCandidate, ss550ImageBatches } from '../device/ss550-protocol.js';
import { silverPalaceProfile, isSilverPanel } from '../ui/silver-palace.js';
import { isGamePanel, hasShortcut } from '../ui/game-panel.js';
import { shouldRunPhysicalActionOnEdge } from '../device/physical-actions.js';

test('15 JPEGs share one host write with all BAT / data / STP reports intact and in order', () => {
  const sequences = Array.from({length:15},(_,i) => ({
    physicalKey:i+1,reports:createSs550WindowsHidImageSequenceCandidate(i+1,new Uint8Array(3000+i).fill(i+1))
  }));
  const batches = Array.from(ss550ImageBatches(sequences));
  assert.equal(batches.length,1);
  assert.equal(batches[0].reports.length,120);
  assert.deepEqual(batches[0].reports,sequences.flatMap(s=>s.reports));
  const split = Array.from(ss550ImageBatches(sequences,17));
  assert.equal(split.length,8);
  assert.deepEqual(split.flatMap(batch=>batch.keys),batches[0].keys);
  for (const batch of split) assert.equal(batch.reports.length,8*batch.keys.length);
});

test('single refresh preserves all image data and slot order but sends only one final STP', () => {
  const sequences = Array.from({length:15},(_,i) => ({
    physicalKey:i+1, reports:createSs550WindowsHidImageSequenceCandidate(15-i,new Uint8Array(3000+i).fill(i+1))
  }));
  const expected = sequences.flatMap(s => s.reports.slice(0,-1));
  const stp = sequences.at(-1).reports.at(-1);
  assert.equal(Buffer.from(stp.subarray(6,9)).toString(),'STP');
  const batches = Array.from(ss550ImageBatches(sequences,512,true));
  assert.equal(batches.length,1);
  assert.equal(batches[0].reports.length,106);
  assert.deepEqual(batches[0].reports,[...expected,stp]);
  // Bounding native writes must not flush the first chunk mid-page.
  const split = Array.from(ss550ImageBatches(sequences,14,true));
  assert.ok(split.length>1);
  assert.deepEqual(split.flatMap(b=>b.reports),[...expected,stp]);
  assert.deepEqual(split.flatMap(b=>b.keys),batches[0].keys);
  assert.deepEqual([...ss550ImageBatches([sequences[0]],512,true)][0].reports,sequences[0].reports);
  assert.deepEqual([...ss550ImageBatches([],512,true)],[]);
});

test('Silver Palace has editable, independent controls with two-way navigation', () => {
  const profile = silverPalaceProfile();
  const keys = profile.pages.flatMap(p=>p.buttons.filter(isSilverPanel));
  assert.equal(keys.length,28);
  assert.deepEqual(keys.map(b=>b.config.shortcut),[
    'B','C','M','J','T','F1','F2','F3','N','I','H','F5','F6','Esc',
    '1','2','3','4','G','F','V','Z','E','Q','L','K','R','Enter'
  ]);
  profile.pages.forEach(({buttons},i)=>{
    assert.equal(buttons.length,15);
    assert.equal(buttons[14].actionId,'profile.gotoPage');
    assert.equal(buttons[14].config.pageIndex,1-i);
  });
  for (const b of keys) {
    assert.ok(isGamePanel(b) && hasShortcut(b));
    assert.equal(shouldRunPhysicalActionOnEdge(b.actionId,b.config,'press'),true);
    assert.equal(shouldRunPhysicalActionOnEdge(b.actionId,b.config,'release'),false);
  }
  keys[0].config.shortcut = 'F10';
  const other = silverPalaceProfile('en').pages[0].buttons[0];
  assert.equal(other.title,'Items');
  assert.equal(other.config.shortcut,'B');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import http2 from 'node:http2';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createStarLink } from '../server/star-link.mjs';
import { decodeTelemetry, triggerBody } from '../server/star-wire.mjs';
import { roleFor, starProfile } from '../ui/star-profile.js';
import { catalog } from '../ui/star-catalog.js';
import { instruments, panelData, panelName } from '../ui/star-panel.js';
import { shouldRunPhysicalActionOnEdge } from '../device/physical-actions.js';

test('10 SS-550 pages with complete controls and valid destinations', () => {
  assert.equal(catalog.size,193);
  for (const lang of ['es','en']) {
    const {pages} = starProfile(lang);
    assert.equal(pages.length,10);
    for (const page of pages) {
      assert.equal(page.buttons.length,15);
      for (const {actionId,config} of page.buttons) {
        if (actionId === 'profile.gotoPage') assert.ok(pages[config.pageIndex]);
        else {
          assert.equal(actionId,'star.panel');
          if (config.command) assert.ok(catalog.has(config.command));
          assert.ok(instruments.has(config.field) || (!config.field && config.command));
          assert.ok(panelName(config,lang));
          assert.equal(shouldRunPhysicalActionOnEdge(actionId,config,'press'),true);
          assert.equal(shouldRunPhysicalActionOnEdge(actionId,config,'release'),false);
        }
      }
    }
  }
  assert.equal(roleFor({game:3,role:1,operator:7}),'mining');
  assert.equal(roleFor({game:3,role:2}),'gunner');
  assert.equal(roleFor({game:3,locomotion:2}),'foot');
  assert.equal(roleFor({game:1,role:2}),'');
});

const msg = (key,bytes) => [key*8+2,bytes.length,...bytes];
const number = (key,n) => [key*8,n];
const float = (key,n) => {
  const bytes = Buffer.alloc(4);
  bytes.writeFloatLE(n);
  return [key*8+5,...bytes];
};
const str = (key,value) => msg(key,Buffer.from(value));
const frame = Buffer.from([
  ...msg(3,msg(2,[...msg(8,msg(3,float(1,187.5))),...msg(10,float(1,0.5)),...msg(9,[])])),
  ...msg(6,msg(2,[...number(2,1),...msg(6,[...msg(1,str(2,'System')),...msg(1,str(2,'City'))])])),
  ...msg(9,number(1,3))
]);

test('telemetry distinguishes absent, off and low, and keeps contract details only across matching revisions', () => {
  const {data} = decodeTelemetry(frame);
  assert.equal(data.place,'City');
  assert.equal(data.region,'System');
  assert.equal(data.speed,187.5);
  assert.equal(data.shield,0.5);
  assert.equal(data.power,0);
  assert.equal(data.vtol,undefined);
  assert.equal(data.role,1);
  const face = panelData({field:'shield'}, {data,status:'live'},'es');
  assert.equal(face.value,'50%');
  const contract = (rev,extra=[]) => Buffer.from(msg(6,msg(2,msg(7,[...number(1,rev),...extra]))));
  const first = decodeTelemetry(contract(1,msg(2,str(2,'Mission'))));
  assert.equal(decodeTelemetry(contract(1),first).data.mission,'Mission');
  assert.equal(decodeTelemetry(contract(2),first).data.mission,undefined);
  assert.throws(()=>decodeTelemetry(Buffer.from([26,64])));
  assert.deepEqual([...triggerBody('test',500)],[10,4,116,101,115,116,16,244,3]);
});

test('local gRPC catalog, split stream, single command and disconnect', {timeout:6000}, async t => {
  const mock = http2.createServer();
  mock.listen(0,'127.0.0.1');
  await once(mock,'listening');
  const connect = http2.connect;
  t.mock.method(http2,'connect',url=>{
    assert.equal(url,'http://127.0.0.1:2942');
    return connect('http://127.0.0.1:'+mock.address().port);
  });
  const link = createStarLink();
  t.after(()=>{link.update({op:'disconnect'});mock.close();});
  const sent = [];
  mock.on('stream',(stream,headers)=>{
    assert.equal(headers.authorization,'Bearer dummy');
    const method = headers[':path'].split('/').pop();
    const input = [];
    stream.on('data',chunk=>input.push(chunk));
    stream.on('end',()=>{
      let body;
      if (method==='ListTriggerableActions') body = Buffer.from(msg(1,[...str(1,'v_lights'),...str(2,'lights'),...number(3,1)]));
      else if (method==='TelemetryStream') body = frame;
      else {
        assert.equal(method,'TriggerGameAction');
        sent.push(Buffer.concat(input).subarray(5));
        body = Buffer.from([8,1]);
      }
      const prefix = Buffer.alloc(5);
      prefix.writeUInt32BE(body.length,1);
      stream.respond({':status':200,'content-type':'application/grpc'},{waitForTrailers:true});
      stream.on('wantTrailers',()=>stream.sendTrailers({'grpc-status':'0'}));
      stream.write(prefix);
      stream.write(body);
      if (method!=='TelemetryStream') stream.end();
    });
  });
  link.update({op:'connect',key:'dummy'});
  for(let n=0;n<100 && link.update({}).status!=='live';n++) await delay(20);
  const view = link.update({});
  assert.equal(view.status,'live');
  assert.equal(view.data.speed,187.5);
  assert.equal(view.actions[0].id,'v_lights');
  assert.equal(JSON.stringify(view).includes('dummy'),false);
  await assert.rejects(link.trigger({command:'not_supported'}),/sc_unsupported/);
  await link.trigger({command:'v_lights',holdMs:500});
  assert.deepEqual(sent,[triggerBody('v_lights',500)]);
  assert.equal(link.update({op:'disconnect'}).status,'idle');
  await assert.rejects(link.trigger({command:'v_lights'}),/sc_offline/);
});

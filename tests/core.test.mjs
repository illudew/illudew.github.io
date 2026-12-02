import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {period,fitCSV} from '../assets/physics.mjs';
import {emptyState,validateState,createStore,KEY} from '../assets/store.mjs';
import {connectionsFor,directGraph,traceGraph,wireLayout,NODE_WIDTH,NODE_HEIGHT} from '../assets/physics-map-layout.mjs';
const csv=readFileSync(new URL('../data/pendulum.csv',import.meta.url),'utf8');
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};};
test('period has correct length and gravity scaling',()=>{
 assert.ok(Math.abs(period(1)/period(.25)-2)<1e-12);
 assert.ok(Math.abs(period(1,9.8/6)/period(1,9.8)-Math.sqrt(6))<1e-12);
 assert.throws(()=>period(0));assert.throws(()=>period(1,NaN));
});
test('published synthetic dataset reproduces independent Python results',()=>{
 const fit=fitCSV(csv);assert.equal(fit.observations,21);assert.equal(fit.n,7);
 assert.ok(Math.abs(fit.gravity-9.809277602262293)<1e-9);
 assert.ok(Math.abs(fit.uncertainty-.011414829373140823)<1e-9);
 assert.ok(Math.abs(fit.points.reduce((s,p)=>s+p.residual,0))<1e-12);
});
test('exact linear data recovers slope and near-zero uncertainty',()=>{
 const data='length_m,trial,cycles,elapsed_s\n'+[.2,.4,.8,1].map(x=>`${x},1,1,${Math.sqrt(4*x+.01)}`).join('\n');
 const fit=fitCSV(data);assert.ok(Math.abs(fit.slope-4)<1e-12);assert.ok(fit.uncertainty<1e-12);
});
test('rejects insufficient, duplicate, nonphysical and nonnumeric data',()=>{
 for(const bad of [csv.replace('21.859113','NaN'),csv.replace('21.859113','-1'),csv.replace('0.30,2','0.30,1'),csv.split('\n').slice(0,4).join('\n'),csv.replace('0.30,1,20','0.30,1,2.5'),csv.replace('length_m','length')])assert.throws(()=>fitCSV(bad));
 assert.throws(()=>fitCSV('length_m,trial,cycles,elapsed_s\n1,1,1,3\n2,1,1,2\n3,1,1,1'));
});
test('state roundtrip, copy isolation and targeted deletion',()=>{
 const storage=memory(),store=createStore(storage),state=emptyState();
 state.lessons.observe={note:'我的预测',complete:true,updated:new Date().toISOString(),due:null};
 assert.ok(store.update(state));state.lessons.observe.note='outside mutation';
 assert.equal(createStore(storage).get().lessons.observe.note,'我的预测');
 storage.setItem('unrelated','keep');assert.ok(store.clear());assert.equal(storage.getItem('unrelated'),'keep');assert.equal(storage.getItem(KEY),null);
});
test('malformed backup is retained and cannot be silently overwritten',()=>{
 const storage=memory();storage.setItem(KEY,'{bad');const warnings=[];const store=createStore(storage,m=>warnings.push(m));
 assert.equal(store.update(emptyState()),false);assert.equal(storage.getItem(KEY),'{bad');assert.equal(warnings.length,1);
 assert.ok(store.update(emptyState(),true));assert.equal(JSON.parse(storage.getItem(KEY)).version,1);
});
test('failed persistence never reports success or replaces in-memory state',()=>{
 const storage=memory();storage.setItem=()=>{throw Error('quota');};const warnings=[];const store=createStore(storage,m=>warnings.push(m)),next=emptyState();
 next.lessons.observe={note:'保留输入',complete:false,updated:null,due:null};assert.equal(store.update(next),false);assert.deepEqual(store.get(),emptyState());assert.equal(warnings.length,1);
});
test('stale tab cannot overwrite another tab',()=>{
 const storage=memory(),a=createStore(storage),b=createStore(storage);const next=emptyState();next.lessons.observe={note:'最新',complete:false,updated:null,due:null};assert.ok(a.update(next));assert.equal(b.update(emptyState()),false);assert.equal(a.get().lessons.observe.note,'最新');
});
test('backup validation rejects malicious keys and invalid records',()=>{
 const next=emptyState();next.entries.push({id:'x',title:'<img src=x onerror=alert(1)>',body:'仅文字',created:new Date().toISOString()});assert.equal(validateState(next).entries[0].title,next.entries[0].title);
 assert.throws(()=>validateState({...next,version:2}));
 assert.throws(()=>validateState({...next,entries:[...next.entries,...next.entries]}));
 assert.throws(()=>validateState({version:1,entries:[],lessons:{unknown:{note:'x'}}}));
 assert.throws(()=>validateState({version:1,entries:[],lessons:{observe:{note:'',complete:true,updated:null,due:null}}}));
});

test('map routes stay outside concept cards on desktop and mobile', () => {
  const html = readFileSync(new URL('../physics-map.html', import.meta.url), 'utf8');
  const {edges, nodes} = JSON.parse(html.match(/id="map-data">([^<]*)<\/script>/)[1]);
  for (const id of Object.keys(nodes)) {
    const direct = directGraph(id, connectionsFor(id, edges));
    const trace = traceGraph(id, edges, Infinity);
    for (const graph of [direct, trace]) for (const vertical of [false, true]) {
      const {routes, positions} = wireLayout(graph, vertical);
      assert.equal(routes.length, graph.links.length);
      for (const {link, points} of routes) for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x);
        const top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
        for (const [other, box] of positions) {
          const passesThrough = left < box.x + NODE_WIDTH && right > box.x &&
            top < box.y + NODE_HEIGHT && bottom > box.y;
          if (passesThrough) assert.fail(`${id}: ${link.from} → ${link.to} intersects ${other}`);
        }
      }
    }
  }
});

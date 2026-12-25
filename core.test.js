const test=require('node:test'),assert=require('node:assert'),C=require('../core.js');
const G={root:7,minor:false},open=[28,33,38,43];
test('exact, chord tone and passing note score 1 / .5 / .5',()=>{
  const base={target:31,chord:'G',key:G,beat:.5,goals:[{m:36,in:.4}]};
  assert.equal(C.classify({...base,played:43}),'exact');
  assert.equal(C.classify({...base,played:35}),'chordTone');
  assert.equal(C.classify({...base,played:37}),'passingTone'); // C# into C
  assert.equal(C.classify({...base,played:32,goals:[{m:36,in:3}]}),'miss');
  const r=new Map();C.award(r,0,'exact');C.award(r,1,'chordTone');C.award(r,2,'passingTone');
  assert.deepEqual(C.tally(r,4),{exact:1,chordTone:1,passingTone:1,miss:1,points:2,total:4,pct:50});
});
test('one note never scores twice',()=>{const r=new Map();C.award(r,0,'chordTone');C.award(r,0,'passingTone');C.award(r,0,'exact');C.award(r,0,'exact');assert.equal(C.tally(r,1).points,1)});
function song(parts){const notes=[],chords=[];let t=0;for(const[up,len]of parts)for(let i=0;i<len;i++){const[root,name]=[[31,'G'],[36,'C'],[38,'D'],[31,'G']][i%4];
  chords.push({t,name:C.NAMES[(C.NAMES.indexOf(name)+up)%12]});for(const iv of[0,4,7,0]){notes.push({t,d:.45,m:root+up+iv});t+=.5}}return{notes,chords}}
test('steady song is one key region; G maps to 1',()=>{const s=song([[0,24]]),r=C.keyRegions(s.notes,s.chords,120);
  assert.equal(r.length,1);assert.equal(C.keyName(r[0]),'G major');assert.equal(C.degree(31,r[0]),'1')});
test('a modulation makes a second region with its own numbers',()=>{const s=song([[0,20],[3,20]]),r=C.keyRegions(s.notes,s.chords,120);
  assert.deepEqual(r.map(C.keyName),['G major','Bb major']);assert.ok(Math.abs(r[1].t-40)<=6,String(r[1].t));
  assert.equal(C.degree(34,C.keyAt(r,50)),'1');assert.ok(r[1].startBar>1&&r[1].confidence>.5)});
test('4 and 5 fret windows',()=>{const notes=[31,33,35,36,38,40,42].map(m=>({m}));
  for(const size of[4,5]){const p=C.positions(notes,open,size,2);for(const x of p)if(!x.outside)assert.ok(x.f>=2&&x.f<2+size)}
  assert.ok(C.positions(notes,open,5,2).every(x=>!x.outside));
  assert.ok(C.scaleShape(G,open,4,2).every(x=>x.f>=2&&x.f<6))});
test('routines for gamed songs start in Game mode',()=>{const scores=[{id:'a|1'}];
  assert.equal(C.routineSong({k:'slow:a|1'},scores),'a|1');assert.equal(C.routineSong({k:'weak:a|1:G'},scores),'a|1');
  assert.equal(C.routineSong({k:'x',action:{id:'a|1'}},scores),'a|1');assert.equal(C.routineSong({k:'g:metro'},scores),null)});
test('goal moves to 60 without rewriting past days',()=>{const s=C.migrateStats({goal:30,days:{'2026-12-20':1900}},'2026-12-26');
  assert.equal(s.goal,60);assert.equal(C.goalFor(s,'2026-12-20'),30);assert.equal(C.goalFor(s,'2026-12-26'),60);
  assert.equal(C.migrateStats({goal:45,days:{}},'2026-12-26').goal,45)});
test('tuner finds pitch, string and cents',()=>{
  for(const sr of[44100,48000])for(const f of[41.2,55,82.41,196,329.63]){const b=Float32Array.from({length:8192},(_,i)=>.3*Math.sin(2*Math.PI*f*i/sr)+.15*Math.sin(4*Math.PI*f*i/sr));
    const got=C.detectPitch(b,sr,{D:2});assert.ok(Math.abs(1200*Math.log2(got/f))<6,f+' '+got)}
  assert.deepEqual(C.tune(41.2,'bass'),{midi:28,name:'E1',string:0,cents:0});
  assert.equal(C.tune(110*2**(10/1200),'guitar').cents,10);assert.equal(C.tune(432,'chromatic',432).cents,0);
  assert.equal(C.detectPitch(new Float32Array(8192),48000),null)});

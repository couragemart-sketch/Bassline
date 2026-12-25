/* Pure music logic shared by the app and the tests. */
(function(root){
const NAMES=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'],MAJ=[0,2,4,5,7,9,11],MIN=[0,2,3,5,7,8,10];
const KSM=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],KSN=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
const mod=n=>((n%12)+12)%12,dist=(a,b)=>{const d=mod(a-b);return Math.min(d,12-d)};
const scaleOf=k=>k.minor?MIN:MAJ,inScale=(pc,k)=>scaleOf(k).includes(mod(pc-k.root));
const keyName=k=>NAMES[k.root]+(k.minor?' minor':' major');
function degree(m,k){const sc=scaleOf(k),i=mod(m-k.root),x=sc.indexOf(i);if(x>=0)return String(x+1);
for(let j=i+1;j<12;j++){const y=sc.indexOf(j);if(y>=0)return'♭'+(y+1)}return'♯7'}
const QUAL={'':[0,4,7],m:[0,3,7],'7':[0,4,7,10],m7:[0,3,7,10],maj7:[0,4,7,11]};
function chordPcs(name){const m=/^([A-G](?:#|b)?)(maj7|m7|m|7)?$/.exec(name||'');if(!m)return[];const r=NAMES.indexOf(m[1]);return r<0?[]:QUAL[m[2]||''].map(i=>(r+i)%12)}

/* scoring */
const POINTS={exact:1,chordTone:.5,passingTone:.5,miss:0};
/* c: {played, target, chord, key, goals:[{m,in}], beat} where "in" is seconds until that goal starts */
function classify(c){const p=mod(c.played);if(p===mod(c.target))return'exact';
if(chordPcs(c.chord).includes(p))return'chordTone';
for(const g of c.goals||[]){if(g.m==null||g.in>(c.beat||.5)*1.5||g.in<-.15)continue;const d=dist(p,g.m);if(d===1||(d===2&&c.key&&inScale(p,c.key)))return'passingTone'}
return'miss'}
/* results: Map noteIndex -> class */
function award(results,i,cls){if(cls!=='miss'&&(!results.has(i)||POINTS[cls]>POINTS[results.get(i)])){results.set(i,cls);return true}return false}
function tally(results,total){const t={exact:0,chordTone:0,passingTone:0,miss:0,points:0,total};
for(const[i,c]of results)if(c!=='miss'){t[c]++;t.points+=POINTS[c]}
t.miss=total-t.exact-t.chordTone-t.passingTone;t.pct=total?Math.round(t.points/total*100):0;return t}

/* keys */
function rankKeys(h){const cor=(a,b)=>{const ma=a.reduce((x,y)=>x+y)/12,mb=b.reduce((x,y)=>x+y)/12;let s=0,sa=0,sb=0;for(let i=0;i<12;i++){s+=(a[i]-ma)*(b[i]-mb);sa+=(a[i]-ma)**2;sb+=(b[i]-mb)**2}return s/Math.sqrt(sa*sb||1)};
const out=[];for(let r=0;r<12;r++){const rot=h.map((_,i)=>h[(i+r)%12]);out.push(cor(rot,KSM),cor(rot,KSN))}return out}
const keyAtIndex=i=>({root:i>>1,minor:!!(i&1)});
function histogram(notes,chords,a,b){const h=new Array(12).fill(0);
for(const n of notes){const o=Math.min(b,n.t+n.d)-Math.max(a,n.t);if(o>0)h[mod(n.m)]+=Math.min(o,2)}
(chords||[]).forEach((c,i)=>{const o=Math.min(b,chords[i+1]?.t??b)-Math.max(a,c.t);if(o>0)for(const p of chordPcs(c.name))h[p]+=o*.4});return h}
function detectKey(notes,chords){const s=rankKeys(histogram(notes,chords,0,Infinity));let b=0;for(let i=1;i<24;i++)if(s[i]>s[b])b=i;return{...keyAtIndex(b),c:s[b]}}
/* Windowed key scores, smoothed so a change must hold for a while. */
function keyRegions(notes,chords,bpm,win=12,hop=2,penalty=.9,minLen=10){
const end=notes.reduce((a,n)=>Math.max(a,n.t+n.d),0),bar=240/(bpm||90);
const make=(a,b,k,conf)=>({t:a,end:b,root:k.root,minor:k.minor,confidence:Math.round(Math.max(0,Math.min(1,conf))*100)/100,startBar:Math.floor(a/bar)+1,endBar:Math.max(1,Math.ceil(b/bar))});
if(end<=win*1.5){const k=detectKey(notes,chords);return[make(0,end,k,k.c)]}
const S=[];for(let a=0;a+win<=end+hop;a+=hop)S.push(rankKeys(histogram(notes,chords,a,a+win)));
let prev=S[0].slice();const back=[];
for(let t=1;t<S.length;t++){let bi=0;for(let i=1;i<24;i++)if(prev[i]>prev[bi])bi=i;const cur=[],bp=[];
for(let k=0;k<24;k++){const stay=prev[k],jump=prev[bi]-penalty;cur[k]=Math.max(stay,jump)+S[t][k];bp[k]=stay>=jump?k:bi}prev=cur;back.push(bp)}
let k=prev.indexOf(Math.max(...prev));const path=[k];for(let t=back.length-1;t>=0;t--){k=back[t][k];path.unshift(k)}
let runs=[];path.forEach((k,i)=>{const last=runs[runs.length-1];if(last&&last.k===k)last.b=i+1;else runs.push({k,a:i,b:i+1})});
const time=i=>i===0?0:i>=S.length?end:Math.min(end,i*hop+win/2-hop/2);
let regs=runs.map(r=>({k:r.k,t:time(r.a),end:time(r.b)})).filter(r=>r.end>r.t);
for(let i=0;i<regs.length&&regs.length>1;)if(regs[i].end-regs[i].t<minLen){const r=regs.splice(i,1)[0];if(i)regs[i-1].end=r.end;else regs[0].t=r.t;i=0}else i++;
regs=regs.reduce((a,r)=>{const l=a[a.length-1];if(l&&l.k===r.k)l.end=r.end;else a.push(r);return a},[]);
return regs.map(r=>make(r.t,r.end,keyAtIndex(r.k),rankKeys(histogram(notes,chords,r.t,r.end))[r.k]))}
const keyAt=(regs,t)=>{let k=regs[0];for(const r of regs)if(r.t<=t+.001)k=r;return k};

/* fretboard */
function fitsIn(m,open,a,size){return open.some(o=>m-o>=a&&m-o<a+size)}
function bestStart(notes,open,size){let best=0,score=-1;for(let a=0;a<=13-size;a++){let n=0;for(const x of notes)if(fitsIn(x.m,open,a,size))n++;if(n>score){score=n;best=a}}return best}
/* size 0 = no lock. A locked note moves by octave, or is marked "outside" if the window has no such pitch. */
function positions(notes,open,size=0,start=null){let hand=3;const a=size?(start??bestStart(notes,open,size)):0,top=size?Math.min(12,a+size-1):12;
return notes.map(n=>{const find=(m,lo,hi)=>{let best=null,cost=1e9;open.forEach((o,s)=>{const f=m-o;if(f<lo||f>hi)return;const c=(f?Math.abs(f-hand):1)+f*.15;if(c<cost){cost=c;best={s,f,m}}});return best};
let p=find(n.m,a,top);
if(!p&&size)p=find(n.m-12,a,top)||find(n.m+12,a,top);
if(!p){p=find(n.m,0,12);if(p&&size)p.outside=true}
if(p&&p.f)hand=hand*.5+p.f*.5;return p})}
/* all scale notes inside a window */
function scaleShape(key,open,size,start){const out=[];open.forEach((o,s)=>{for(let f=start;f<start+size;f++){const m=o+f;if(inScale(m,key))out.push({s,f,m,degree:degree(m,key)})}});return out}

/* routines */
function routineSong(r,scores){const id=r.action?.id??(/^(?:slow|clean|tempo):(.*)$/.exec(r.k||'')||/^weak:(.*):[^:]*$/.exec(r.k||''))?.[1];
return id!=null&&scores.some(s=>s.id===id)?id:null}

/* daily goal: past days keep the target that applied then */
function migrateStats(s,today){if(s.v>=2)return s;const old=s.goal||30,goal=old===30?60:old;return{...s,v:2,goal,goalHist:[['',old],[today,goal]]}}
const dayNum=d=>{if(!d)return 0;const[y,m,x]=d.split('-').map(Number);return y*10000+m*100+x};
function goalFor(s,day){let g=s.goal;for(const[from,v]of s.goalHist||[])if(dayNum(from)<=dayNum(day))g=v;return g}

/* pitch and tuner */
function detectPitch(buf,sr,{D=4,gate=.008,fmax=450,fmin=28}={}){const n=buf.length/D|0,x=new Float32Array(n);let e=0;
for(let i=0;i<n;i++){let s=0;for(let j=0;j<D;j++)s+=buf[i*D+j];x[i]=s/D;e+=x[i]*x[i]}
if(Math.sqrt(e/n)<gate)return null;const fs=sr/D,tmin=Math.max(2,Math.floor(fs/fmax)),tmax=Math.min(n/2|0,Math.ceil(fs/fmin)),m=n-tmax,d=new Float32Array(tmax+1);
for(let t=1;t<=tmax;t++){let s=0;for(let j=0;j<m;j++){const v=x[j]-x[j+t];s+=v*v}d[t]=s}
let run=0;const c=new Float32Array(tmax+1);c[0]=1;for(let t=1;t<=tmax;t++){run+=d[t];c[t]=run?d[t]*t/run:1}
for(let t=tmin;t<tmax;t++){if(c[t]<.15){while(t+1<tmax&&c[t+1]<c[t])t++;const a=c[t-1],b=c[t],g=c[t+1],den=a-2*b+g,sh=den?.5*(a-g)/den:0;return fs/(t+sh)}}
return null}
const TUNINGS={bass:[28,33,38,43],guitar:[40,45,50,55,59,64],chromatic:null};
const noteLabel=m=>NAMES[mod(m)]+(Math.floor(m/12)-1);
function tune(f,mode='chromatic',a4=440){const x=69+12*Math.log2(f/a4),t=TUNINGS[mode];let m=Math.round(x),string=null;
if(t){string=0;t.forEach((v,i)=>{if(Math.abs(v-x)<Math.abs(t[string]-x))string=i});m=t[string]}
return{midi:m,name:noteLabel(m),string,cents:Math.round((x-m)*100)}}

const Core={NAMES,degree,keyName,chordPcs,POINTS,classify,award,tally,detectKey,keyRegions,keyAt,inScale,bestStart,positions,scaleShape,routineSong,migrateStats,goalFor,detectPitch,TUNINGS,noteLabel,tune};
if(typeof module!=='undefined')module.exports=Core;else root.Core=Core;
})(this);

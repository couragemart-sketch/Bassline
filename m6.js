/* MOTU M6 support. Does nothing unless the page runs inside the Bassline M6 Android app. */
(function(){
const native=window.M6Native;if(!native)return;
const RATE=48000,M6=window.M6={on:false};
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));return btoa(s)};
let feed=null,master=null,tap=null,timer=null,next=0,peak=0,shown=0,savedLat;

const box=document.createElement('div');box.className='panel';
box.innerHTML='<h2>MOTU M6</h2><div class="row"><button class="primary" id="m6Btn">Connect M6</button><label class="sel">Listen to <select id="m6In"></select></label></div><p class="small" id="m6Msg" role="status">Plug the M6 into the phone, then tap Connect. Press MON on the M6 to hear your bass.</p><p class="small">To hear your bass, press MON on its input on the M6 and turn the input monitor mix knob toward the middle.</p><progress id="m6Level" max="60" value="0"></progress><p class="small" id="m6Db">Input level: connect the M6, then play.</p>';
$('audioBox').prepend(box);
const inputOptions=n=>$('m6In').replaceChildren(...Array.from({length:n},(_,i)=>new Option('Input '+(i+1),1<<i)),...(n>1?[new Option('Inputs 1 + 2',3)]:[]));
inputOptions(4);
$('m6In').onchange=e=>{native.setInputs(+e.target.value);saveMeta('m6in',+e.target.value)};
$('m6Btn').onclick=()=>M6.on?native.disconnect():native.connect();

/* Anything that asks for a microphone gets the M6 input instead. */
const media=navigator.mediaDevices,realGUM=media.getUserMedia.bind(media);
media.getUserMedia=async c=>{if(!M6.on||!c.audio||c.video)return realGUM(c);
const d=audioCtx().createMediaStreamDestination();feed.connect(d);return d.stream};

function pull(){const s=native.read();if(!s)return;const bin=atob(s),n=bin.length>>1;if(!n)return;
const c=audioCtx(),buf=c.createBuffer(1,n,RATE),x=buf.getChannelData(0);
for(let i=0;i<n;i++){let v=bin.charCodeAt(2*i)|bin.charCodeAt(2*i+1)<<8;if(v>32767)v-=65536;x[i]=v/32768;peak=Math.max(peak,Math.abs(x[i]))}
if(performance.now()-shown>200){const db=peak?20*Math.log10(peak):-90;$('m6Level').value=Math.max(0,db+60);
$('m6Db').textContent=peak<.008?'Input level: no signal. Check the input chosen above and the M6 gain knob.':peak>.98?'Input level: clipping. Turn the M6 gain down.':`Input level: ${Math.round(db)} dB, good.`;peak=0;shown=performance.now()}
if(next<c.currentTime+.01||next>c.currentTime+.3)next=c.currentTime+.05;
const src=c.createBufferSource();src.buffer=buf;src.connect(feed);src.start(next);next+=buf.duration}

/* Everything the app sends to ctx.destination is collected and written to M6 outputs 1-2. */
const theme=v=>{document.documentElement.dataset.theme=v;$('m6Theme').value=v};
box.insertAdjacentHTML('beforeend','<label class="f">Song plays through <select id="m6Out"><option value="m6">M6 outputs</option><option value="phone">Phone or Bluetooth speaker</option></select></label><label class="f">App colours <select id="m6Theme"><option value="dark">Dark</option><option value="light">Light</option></select></label>');
const vol=document.createElement('label');vol.className='f';vol.innerHTML='Song volume to M6 <input type="range" id="m6Vol" min="0" max="100" value="60"><span id="m6VolOut">60%</span>';
$('transport').append(vol);
/* squared so the lower half of the slider gives fine control */
const level=()=>(+$('m6Vol').value/100)**2;
const setVol=v=>{$('m6Vol').value=v;$('m6VolOut').textContent=v+'%';if(master)master.gain.value=level()};
$('m6Vol').oninput=e=>{setVol(+e.target.value);saveMeta('m6vol',+e.target.value)};
$('m6Theme').onchange=e=>{theme(e.target.value);saveMeta('m6theme',e.target.value)};
$('m6Out').onchange=e=>{saveMeta('m6dest',e.target.value);if(M6.on){audio.pause();stopMix();route6(false);route6(true)}};
theme('dark');
store('meta','readonly',x=>x.getAll()).then(all=>{const get=k=>all?.find(m=>m.id===k)?.value;theme(get('m6theme')||'dark');setVol(get('m6vol')??60);$('m6Out').value=get('m6dest')||'m6'});

function route6(on){const c=audioCtx();
if(!nodes){const s=c.createMediaElementSource(audio),a=c.createBiquadFilter(),b=c.createBiquadFilter();s.connect(a).connect(b).connect(c.destination);nodes=[a,b];route()}
nodes[1].disconnect();
if(on){feed=c.createGain();timer=setInterval(pull,20);if($('m6Out').value==='m6'){master=c.createGain();master.gain.value=level();tap=c.createScriptProcessor(4096,2,2);let pos=0,lastL=0,lastR=0;
tap.onaudioprocess=e=>{const L=e.inputBuffer.getChannelData(0),R=e.inputBuffer.getChannelData(1),step=e.inputBuffer.sampleRate/RATE,out=[];
/* smooth resampling to 48 kHz that carries its position across blocks, so there are no clicks at the joins */
for(;pos<L.length-1;pos+=step){const j=Math.floor(pos),f=pos-j,a=j<0?lastL:L[j],b=j<0?lastR:R[j];
out.push(Math.max(-1,Math.min(1,a+(L[j+1]-a)*f))*32767,Math.max(-1,Math.min(1,b+(R[j+1]-b)*f))*32767)}
pos-=L.length;lastL=L[L.length-1];lastR=R[R.length-1];
const pcm=new Int16Array(out);
native.write(b64(new Uint8Array(pcm.buffer)))};
master.connect(tap);tap.connect(c.destination);/* the tap outputs silence */
Object.defineProperty(c,'destination',{value:master,configurable:true})}}
else{clearInterval(timer);delete c.destination;master?.disconnect();tap?.disconnect();feed?.disconnect();if(tap)tap.onaudioprocess=null;master=tap=null}
nodes[1].connect(c.destination)}

M6.onState=s=>{const was=M6.on;$('m6Msg').textContent=s.message;
if(s.on!==was){if(game)gameStop(false);if(recording)stopRec();closeTuner();stopMix();audio.pause();M6.on=s.on;route6(s.on);
if(s.on){savedLat=latencyMs;if(latencyMs==null)latencyMs=300}else latencyMs=savedLat;calUI();
if(s.on){inputOptions(s.inputs);store('meta','readonly',x=>x.get('m6in')).then(m=>{const v=m?.value||1;$('m6In').value=v;native.setInputs(+$('m6In').value||1)})}
$('m6Btn').textContent=s.on?'Disconnect M6':'Connect M6';say(s.on?'M6 connected. Run Calibrate delay in Cover before Game mode.':s.message)}};

/* ---------- songs on the phone ---------- */
const scanBox=document.createElement('div');scanBox.className='box';
scanBox.innerHTML='<h2>Songs on this phone</h2><div class="row"><button class="primary" id="scanBtn">Scan phone for songs</button></div><p class="small" id="scanMsg" role="status">Finds your music like a music player. Each song is analysed the first time you play it.</p>';
$('t-library').prepend(scanBox);
async function scan(){$('scanMsg').textContent='Scanning…';await new Promise(r=>setTimeout(r,50));
const found=JSON.parse(native.scan());if(found.error){$('scanMsg').textContent=found.error;return}
await refresh();const byId=new Map(songs.map(s=>[s.id,s])),save=[];let added=0;
for(const f of found.songs){const name=f.file.replace(/\.[^.]+$/,''),id=name+'|'+f.size,old=byId.get(id);
if(old){if(old.folder!==f.folder||(!old.blob&&old.mediaId!==f.id)){if(!old.blob)old.mediaId=f.id;old.folder=f.folder;save.push(old)}continue}
const r={id,name,mediaId:f.id,folder:f.folder,artist:f.artist,album:f.album,plays:0,used:Date.now(),added:Date.now()};byId.set(id,r);save.push(r);added++}
if(save.length&&!await store('songs','readwrite',s=>{let q;for(const r of save)q=s.put(r);return q})){$('scanMsg').textContent='Could not save the song list.';return}
await refresh();$('scanMsg').textContent=`${added} new song${added===1?'':'s'} added. ${found.songs.length} on this phone.`}
$('scanBtn').onclick=scan;M6.onScanPermission=scan;
/* Phone songs are read when opened. The audio is not enumerable, so it is never copied into the app's storage. */
const open0=openSong;
openSong=async(r,autoplay)=>{if(!r.blob&&r.mediaId!=null){try{say('Loading '+r.name+'…');const res=await fetch('/media/'+r.mediaId);if(!res.ok)throw 0;
Object.defineProperty(r,'blob',{value:await res.blob(),writable:true,configurable:true,enumerable:false})}catch{say('That song is no longer on the phone. Scan again.');return false}}
return open0(r,autoplay)};

/* A WebView cannot download blob links, so files are handed to Android (Downloads/Bassline). */
saveBlob=async(name,blob)=>{if(!native.saveStart(name,blob.type||'application/octet-stream'))throw{code:'unavailable'};
try{for(let o=0;o<blob.size;o+=393216)if(!native.saveChunk(b64(new Uint8Array(await blob.slice(o,o+393216).arrayBuffer()))))throw{code:'write'}}finally{native.saveEnd()}};
})();

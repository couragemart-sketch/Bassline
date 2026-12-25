/* MOTU M6 support. Does nothing unless the page runs inside the Bassline M6 Android app. */
(function(){
const native=window.M6Native;if(!native)return;
const RATE=48000,M6=window.M6={on:false};
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));return btoa(s)};
let feed=null,master=null,tap=null,timer=null,next=0;

const box=document.createElement('div');box.className='panel';
box.innerHTML='<h2>MOTU M6</h2><div class="row"><button class="primary" id="m6Btn">Connect M6</button><label class="sel">Listen to <select id="m6In"></select></label></div><p class="small" id="m6Msg" role="status">Plug the M6 into the phone, then tap Connect. Song audio plays from the M6 outputs.</p>';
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
for(let i=0;i<n;i++){let v=bin.charCodeAt(2*i)|bin.charCodeAt(2*i+1)<<8;if(v>32767)v-=65536;x[i]=v/32768}
if(next<c.currentTime+.01||next>c.currentTime+.3)next=c.currentTime+.05;
const src=c.createBufferSource();src.buffer=buf;src.connect(feed);src.start(next);next+=buf.duration}

/* Everything the app sends to ctx.destination is collected and written to M6 outputs 1-2. */
function route6(on){const c=audioCtx();
if(!nodes){const s=c.createMediaElementSource(audio),a=c.createBiquadFilter(),b=c.createBiquadFilter();s.connect(a).connect(b).connect(c.destination);nodes=[a,b];route()}
nodes[1].disconnect();
if(on){feed=c.createGain();master=c.createGain();tap=c.createScriptProcessor(2048,2,2);
tap.onaudioprocess=e=>{const L=e.inputBuffer.getChannelData(0),R=e.inputBuffer.getChannelData(1),step=e.inputBuffer.sampleRate/RATE,n=Math.floor(L.length/step),out=new Int16Array(n*2);
for(let i=0;i<n;i++){const j=Math.floor(i*step);out[2*i]=Math.max(-1,Math.min(1,L[j]))*32767;out[2*i+1]=Math.max(-1,Math.min(1,R[j]))*32767}
native.write(b64(new Uint8Array(out.buffer)))};
master.connect(tap);tap.connect(c.destination);/* the tap outputs silence */
Object.defineProperty(c,'destination',{value:master,configurable:true});timer=setInterval(pull,20)}
else{clearInterval(timer);delete c.destination;master?.disconnect();tap?.disconnect();feed?.disconnect();if(tap)tap.onaudioprocess=null}
nodes[1].connect(c.destination)}

M6.onState=s=>{const was=M6.on;$('m6Msg').textContent=s.message;
if(s.on!==was){if(game)gameStop(false);if(recording)stopRec();closeTuner();stopMix();audio.pause();M6.on=s.on;route6(s.on);
if(s.on){inputOptions(s.inputs);store('meta','readonly',x=>x.get('m6in')).then(m=>{const v=m?.value||1;$('m6In').value=v;native.setInputs(+$('m6In').value||1)})}
$('m6Btn').textContent=s.on?'Disconnect M6':'Connect M6';say(s.on?'M6 connected. Run Calibrate delay in Cover once.':s.message)}};

/* A WebView cannot download blob links, so files are handed to Android (Downloads/Bassline). */
saveBlob=async(name,blob)=>{if(!native.saveStart(name,blob.type||'application/octet-stream'))throw{code:'unavailable'};
try{for(let o=0;o<blob.size;o+=393216)if(!native.saveChunk(b64(new Uint8Array(await blob.slice(o,o+393216).arrayBuffer()))))throw{code:'write'}}finally{native.saveEnd()}};
})();

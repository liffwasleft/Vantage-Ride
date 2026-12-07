'use strict';
const $=id=>document.getElementById(id);
const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const zones=['left','right','rear'];
const imageSrc=name=>'assets/'+name+'.webp';
const art=(name,cls='',alt='')=>'<img class="'+cls+'" src="'+imageSrc(name)+'" alt="'+alt+'">';
const demoLogs=samples.map((plan,i)=>({rows:makeSample(plan).stats.rows,start:[8,20,7][i]*hourMs}));
let importedLogs=[], importedFiles=new Set(), rides=periodReports(demoLogs,true);
const hours=r=>r.period===0?'06:00 to 18:00 WIB':'18:00 to 06:00 WIB';
const localClock=t=>new Date(((t%dayMs)+dayMs)%dayMs).toISOString().slice(11,19);

let profile={name:'Rider',focus:'auto'};
try{const p=JSON.parse(localStorage.getItem('vantage.rider.v1'));if(p&&typeof p.name==='string'&&['auto',...zones].includes(p.focus))profile={name:p.name.slice(0,24)||'Rider',focus:p.focus}}catch{}
let ride=rides[0],chosen=1,filter='all',signal='left',screen='overview',uploadToken=0;
const guides={
 left:'A left signal lights the left indicator. On your next ride, include the left mirror in your check before moving left.',
 right:'A right signal lights the right indicator. On your next ride, include the right mirror in your check before moving right.',
 rear:'A rear signal lights both indicators together. When you see that pattern, check behind when it is safe.'
};
const instructions={left:'An object enters the left detection area. The left indicator lights up.',right:'An object enters the right detection area. The right indicator lights up.',rear:'An object enters the area directly behind the bike. Both indicators light up.'};
const nameOf=k=>categories[k]||'Unconfirmed direction';
const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
const stamp=e=>e.localTime===null?'Reading '+e.from:localClock(e.localTime)+' WIB';
const plural=n=>n===1?'alert':'alerts';
const source=()=>ride.demo?'Exhibition sample':'Imported ride';
const count=k=>ride.stats.counts[k]||0;
const status=msg=>{const el=$('status');el.hidden=!msg;el.textContent=msg};
function selectOptions(){
 $('trip').replaceChildren(...rides.map((r,i)=>new Option(r.name,i,false,r===ride)));
}
function changeRide(i){stopReplay();selectedZone=null;comparison=null;resetQuiz();ride=rides[i];filter='all';chosen=1;selectOptions();render()}
function replay(){
 const s=ride.stats,available=s.episodes.filter(e=>filter==='all'||e.type===filter);
 const event=available.find(e=>e.id===chosen)||available[0];if(event)chosen=event.id;
 const gps=s.rows.some(r=>r.gps);
 const response=e=>[e.left?'left indicator':'',e.right?'right indicator':'',e.sound?'buzzer':''].filter(Boolean).join(', ')||'No indicator or buzzer recorded';
 return '<div class="titleblock replayhead"><div><p class="kicker">'+source()+'</p><h1>Route replay</h1><p>'+escapeText(ride.name)+'. Select an alert to inspect that moment.</p></div>'+art('watchowl','replayowl')+'</div><div class="routegrid"><article class="panel"><div class="head"><h2>Ride trace</h2><small>'+s.episodes.length+' '+plural(s.episodes.length)+'</small></div>'+(gps?'<div class="map"><canvas id="map" aria-label="GPS trace with numbered alert positions. The alert list provides the same selections."></canvas><small>'+(ride.demo?'Illustrative GPS trace near Depok':'Recorded GPS positions')+'. Numbers mark alerts. The square marks the start.</small></div>':'<p class="readout">This log has no GPS positions. Use the alert list to review the recorded signals.</p>')+(event?.gps?'<a class="linkbtn wide" href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(event.gps.join(','))+'" target="_blank" rel="noopener noreferrer">Open alert '+event.id+' in Google Maps</a>':event?'<p class="muted">No position was recorded when this alert began.</p>':'')+'</article><article class="panel"><h2>Ride alerts</h2><label for="filter">Show </label><select id="filter"><option value="all">All signals</option>'+Object.keys(categories).filter(count).map(k=>'<option value="'+k+'" '+(filter===k?'selected':'')+'>'+nameOf(k)+'</option>').join('')+'</select><div class="events">'+available.map(e=>'<button class="ev" data-event="'+e.id+'" aria-pressed="'+(event.id===e.id)+'"><strong>'+e.id+'. '+nameOf(e.type)+'</strong><span>'+stamp(e)+'</span></button>').join('')+'</div>'+(event?'<div class="readout"><h3>Alert '+event.id+'</h3><p>'+stamp(event)+', at '+event.startSpeed+' km/h.</p><strong>Recorded response</strong><div>'+response(event)+'</div></div>':'<p>No alerts to replay.</p>')+'</article></div>';
}
function render(){
 screen=['route','signals'].includes(location.hash.slice(1))?location.hash.slice(1):'overview';
 document.querySelectorAll('nav a').forEach(a=>{if(a.hash==='#'+screen)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 $('view').innerHTML=screen==='overview'?overview():screen==='route'?replay():practice();
 if(screen==='route') mountReplay();else stopReplay();if($('map'))paint();
}
function paint(){
 const canvas=$('map');if(!canvas)return;
 const ctx=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio||1,2);
 canvas.width=w*ratio;canvas.height=h*ratio;ctx.scale(ratio,ratio);
 const pts=ride.stats.rows.filter(r=>r.gps).map(r=>r.gps);
 const bounds=pts.reduce((b,p)=>[Math.min(b[0],p[0]),Math.max(b[1],p[0]),Math.min(b[2],p[1]),Math.max(b[3],p[1])],[90,-90,180,-180]);
 const [south,north,west,east]=bounds,correct=Math.max(.01,Math.cos((south+north)*Math.PI/360)),scale=Math.min((w-76)/Math.max(.00001,(east-west)*correct),(h-68)/Math.max(.00001,north-south));
 const xy=p=>[w/2+(p[1]-(west+east)/2)*correct*scale,h/2-(p[0]-(south+north)/2)*scale];
 ctx.fillStyle='#eaf3f1';ctx.fillRect(0,0,w,h);
 ctx.strokeStyle='#d9e7e4';ctx.lineWidth=1;ctx.beginPath();for(let x=0;x<w;x+=26){ctx.moveTo(x,0);ctx.lineTo(x,h)}for(let y=0;y<h;y+=26){ctx.moveTo(0,y);ctx.lineTo(w,y)}ctx.stroke();
 ctx.fillStyle='#50786e';ctx.font='700 12px "Hanken Grotesk"';ctx.fillText('North',12,22);
 ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();
 let prev=null;
 ride.stats.rows.forEach(r=>{if(r.gps){const p=xy(r.gps);if(!r.breakBefore&&prev?.gps&&(r.seq===null||prev.seq===null||r.seq===prev.seq+1))ctx.lineTo(...p);else ctx.moveTo(...p)}prev=r});
 ctx.strokeStyle='white';ctx.lineWidth=9;ctx.stroke();ctx.strokeStyle='#168997';ctx.lineWidth=4;ctx.stroke();
 const start=xy(pts[0]);ctx.fillStyle='#124a58';ctx.fillRect(start[0]-5,start[1]-5,10,10);
 const eventPins=ride.stats.episodes.filter(e=>e.gps&&(filter==='all'||e.type===filter)).sort((a,b)=>Number(a.id===chosen)-Number(b.id===chosen));
 for(const e of eventPins){const [x,y]=xy(e.gps),active=e.id===chosen;ctx.beginPath();ctx.arc(x,y,active?14:11,0,2*Math.PI);ctx.fillStyle=active?'#063f80':'white';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#075b8f';ctx.stroke();ctx.fillStyle=active?'white':'#104467';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='750 11px "Hanken Grotesk"';ctx.fillText(e.id,x,y)}
 canvas.onclick=evt=>{const rect=canvas.getBoundingClientRect();for(const e of [...eventPins].reverse()){const [x,y]=xy(e.gps);if(Math.hypot(evt.clientX-rect.left-x,evt.clientY-rect.top-y)<18){stopReplay();chosen=e.id;render();break}}};
}
function saveProfile(){
 try{localStorage.setItem('vantage.rider.v1',JSON.stringify(profile));return true}catch{return false}
}
function profileDialog(){
 $('ridername').value=profile.name;$('pref').value=profile.focus;$('settings').showModal();
}
$('profile').onclick=profileDialog;
$('settings').addEventListener('close',()=>{if($('settings').returnValue==='save'){selectedZone=null;resetQuiz();profile={name:$('ridername').value.trim()||'Rider',focus:$('pref').value};learned=recall();status(saveProfile()?'Ride notes updated.':'Profile updated for this session.');render()}$('settings').returnValue=''});
$('view').onclick=e=>{
 const b=e.target.closest('button,a');if(!b)return;
 if(b.dataset.guide)signal=b.dataset.guide;
 if(b.dataset.event){stopReplay();chosen=Number(b.dataset.event);render();$('view').querySelector('[data-event="'+chosen+'"]').focus({preventScroll:true});$('view').querySelector('[data-event="'+chosen+'"]').scrollIntoView({block:'nearest'})}
 if(b.dataset.zone){signal=b.dataset.zone;render();$('view').querySelector('[data-zone="'+signal+'"]').focus({preventScroll:true})}
 if(b.dataset.focus){profile.focus=b.dataset.focus;const saved=saveProfile();location.hash='overview';status(saved?'Your ride note now follows this direction.':'Focus updated for this session.')}
};
$('view').onchange=e=>{if(e.target.id==='filter'){stopReplay();filter=e.target.value;render();$('filter').focus({preventScroll:true})}};
$('trip').onchange=e=>{uploadToken++;changeRide(+e.target.value);status('')};
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;const token=++uploadToken;
 try{
 if(file.size>4*1024*1024)throw Error('Choose a file smaller than 4 MB.');
 const raw=await file.text();
 if(token!==uploadToken)return;
 if(importedFiles.has(raw))throw Error('This file is already included.');
 const rows=parseLog(raw);
 const hasTime=rows.every(r=>r.time!==null);
 if (!hasTime && rows.some(r=>r.time!==null))throw Error('Some readings are missing timestamps.');
 if(hasTime && rows.some((r,i)=>i>0&&r.time<=rows[i-1].time))throw Error('Timestamps must increase within one log.');
 const epoch=rows[0].epoch;
 const start=epoch!==null?epoch+7*hourMs:await askStart(hasTime && rows.length>1);
 if(start===null || token!==uploadToken)return;
 const nextLogs=[...importedLogs,{rows,start}];
 const nextReports=periodReports(nextLogs,false);
 importedLogs=nextLogs;importedFiles.add(raw);rides=nextReports;
 $('samplesButton').hidden=false;
 changeRide(periodAt(start));location.hash='overview';status('Showing your imported readings only.');
 }catch(err){if(token===uploadToken)status('Could not import this ride. '+(err instanceof SyntaxError?'Check the JSON format.':err.message))}
 finally{e.target.value=''}
};
function askStart(timed){
 const dialog=$('timeDialog');
 $('startClock').value='';$('startClock').required=timed;
 $('clockLabel').hidden=!timed;$('wholeLabel').hidden=timed;
 $('wholePeriod').value='';$('wholePeriod').required=!timed;
 dialog.returnValue='';dialog.showModal();
 return new Promise(resolve=>dialog.addEventListener('close',()=>{
 if(dialog.returnValue!=='apply')return resolve(null);
 if(!timed)return resolve(Number($('wholePeriod').value)*hourMs);
 const [h,m,sec=0]=$('startClock').value.split(':').map(Number);
 resolve(h*hourMs+m*60000+sec*1000);
 },{once:true}));
}
$('samplesButton').onclick=()=>{uploadToken++;rides=periodReports(demoLogs,true);importedLogs=[];importedFiles.clear();$('samplesButton').hidden=true;changeRide(0);status('Showing exhibition samples.')};
window.addEventListener('resize',paint);window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0)});
let selectedZone=null,comparison=null,timer=0,motion=true,quizRound=null;
const palette={left:'#0057B3',right:'#00A5C1',rear:'#00B16A',other:'#6c798c'};
const dir=k=>({left:'Left',right:'Right',rear:'Rear',other:'Other signals'}[k]);
const allZones=['left','right','rear','other'];
function metrics(r){const s=r.stats;return {left:s.counts.left,right:s.counts.right,rear:s.counts.rear,other:s.episodes.length-zones.reduce((a,k)=>a+s.counts[k],0)}}
function leading(){
 const a=metrics(ride),max=Math.max(...zones.map(k=>a[k]));return zones.filter(k=>max>0&&a[k]===max);
}
function focusZone(){return selectedZone||(zones.includes(profile.focus)?profile.focus:leading()[0]||'left')}
function elapsed(r){return r.complete?r.duration:null}
function shortTime(ms){return ms===null?'Time unavailable':ms<60000?Math.round(ms/1000)+' sec':+(ms/60000).toFixed(1)+' min'}
function resetQuiz(){quizRound=null}
function stopReplay(){clearInterval(timer);timer=0}
function practiceKey(){return 'vantage.practice.v2.'+profile.name.trim().toLowerCase()}
function recall(){try{return JSON.parse(localStorage.getItem(practiceKey()))||{}}catch{return {}}}
let learned=recall();
function scoreFor(k){return ['correct','review'].includes(learned?.[k])?learned[k]:null}
function saveResult(k,v){if(!learned||typeof learned!=='object')learned={};learned[k]=v;try{localStorage.setItem(practiceKey(),JSON.stringify(learned))}catch{}}
function stage(){
 const items=['palm','building','shop','tree','kiosk','stop'];
 const block=items.map(k=>art(k,'prop '+k)).join('');
 return '<div class="window '+(ride.period?'afterdark ':'')+(motion?'':'still')+'"><div class="sun" aria-hidden="true"></div><div class="skytrack nearcloud" aria-hidden="true"></div><div class="skytrack farcloud" aria-hidden="true"></div><div class="scenery" aria-hidden="true"><div>'+block+'</div><div>'+block+'</div></div><div class="streetbed"></div>'+art('rider','cruiser','Vantage owl riding a scooter')+'<button class="motion" data-motion="yes" aria-label="'+(motion?'Pause':'Start')+' mascot animation">'+(motion?'Pause motion':'Start motion')+'</button></div>';
}
function overview(){
 const s=ride.stats,events=s.episodes,n=events.length,values=metrics(ride),k=focusZone(),v=values[k],who=profile.name==='Rider'?'Your':escapeText(profile.name)+'&#39;s';
 const selected=events.filter(e=>k==='other'?!zones.includes(e.type):e.type===k);
 const heard=selected.filter(e=>e.sound).length,first=selected[0];
 const heading=n?(leading().length===1?dir(leading()[0])+' alerts were the most common.':leading().length?'Several directions tied.':'Review the recorded signals.'):(s.rows.length?'No alerts in these readings.':'No readings for this period.');
 const stop=allZones.reduce((acc,z)=>{const start=acc.total;acc.total+=100*values[z]/Math.max(1,n);acc.parts.push(palette[z]+' '+start+'% '+acc.total+'%');return acc},{total:0,parts:[]});
 return '<section class="banner"><div class="bcopy"><span class="chip">'+source()+'</span><h1>'+escapeText(ride.name)+'</h1><p>'+who+' readings, '+hours(ride)+'. '+heading+'</p><div class="bnums"><div><b>'+n+'</b><span>Recorded alerts</span></div><div><b>'+shortTime(elapsed(ride))+'</b><span>Recorded time</span></div></div><a class="playcta" href="#route">Replay alerts</a></div>'+stage()+'</section>'+
 '<div class="deskhead"><div><p class="eyebrow">Ride notebook</p><h2>'+who+' blind spot report</h2></div><span class="method">'+(ride.demo?'Sample sensor readings':'Your sensor readings')+'</span></div><div class="analysisgrid"><article class="paper signalboard"><div class="boardheading"><div><h3>Your alerts by side</h3><p>Pick a side to see its moments.</p></div>'+art('parking','parksign')+'</div><div class="breakdown"><div class="donut" style="background:'+(n?'conic-gradient('+stop.parts.join(',')+')':'#e0e9ed')+'"><div>'+art('watchowl','hubowl')+'<b>'+n+'</b><small>'+plural(n)+'</small></div></div><div class="legend">'+allZones.filter(z=>z!=='other'||values.other).map(z=>'<button style="--zone:'+palette[z]+'" data-lens="'+z+'" aria-pressed="'+(k===z)+'"><i></i>'+dir(z)+'<b>'+values[z]+'</b></button>').join('')+'</div></div><details><summary>What counts as one alert?</summary><p>One alert starts when a signal turns on and ends when the readings go quiet or the log has a gap. Several readings can belong to the same alert. A changing or unclear direction appears under Other signals.</p></details></article>'+
 noteCard(k,n,selected,heard)+'</div>'+comparePanel()+practiceTeaser();
}
function noteCard(k,n,items,heard){
 const first=items[0],v=items.length;
 const where={left:'on your left',right:'on your right',rear:'behind you',other:'with mixed or unclear signals'}[k];
 const owl={left:'leftowl',right:'rightowl',rear:'rearowl',other:'thinking'}[k];
 const headline=v?v+' '+plural(v)+' '+where:'No '+(k==='other'?'mixed':k)+' alerts';
 const summary=v?(heard===0?'The buzzer stayed quiet.':heard===v?'The buzzer was active each time.':'The buzzer was active during '+heard+' of them.'):'Try another direction to explore this period.';
 const marker=e=>'<button class="moment" data-jump="'+e.id+'" aria-label="Replay alert '+e.id+' at '+stamp(e)+'">'+stamp(e)+'</button>';
 return '<article class="paper notebook"><div class="fieldnote"><div class="postcard"><span class="noteportrait'+(k==='rear'?' rearportrait':'')+'">'+art(owl,'postowl','')+'</span></div><div class="notetext"><p class="eyebrow">'+(selectedZone?'Your selection':profile.focus==='auto'?'In this period':'Your saved focus')+'</p><h3>'+headline+'</h3><p>'+summary+'</p></div></div>'+(first?'<div class="moments"><span>Replay a moment</span><div>'+items.slice(0,4).map(marker).join('')+(v>4?'<button data-jump="'+first.id+'">Open replay</button>':'')+'</div></div>':'')+'<div class="notefoot">'+(zones.includes(k)?'<button class="inkbtn" data-train="'+k+'">Practice this signal</button>':'')+(zones.includes(k)&&profile.focus!==k?'<button data-savezone="'+k+'">Follow '+k+' alerts</button>':'')+'</div></article>';
}
function comparePanel(){
 const peers=rides.filter(r=>r!==ride&&r.demo===ride.demo&&elapsed(r)>0);
 if(!peers.length||!(elapsed(ride)>0))return '<section class="paper wide"><h3>Day and night comparison</h3><p>Both periods need timed readings before alerts per 10 minutes can be compared.</p></section>';
 const prev=peers.includes(comparison)?comparison:peers[0],k=focusZone(),rate=r=>metrics(r)[k]*600000/elapsed(r),a=rate(ride),b=rate(prev);
 const bar=(r,val,cls)=>'<div class="compbar"><span>'+escapeText(r.name)+'</span><div><i class="'+cls+'" style="width:'+100*val/Math.max(1,a,b)+'%"></i></div><b>'+val.toFixed(1)+'</b></div>';
 return '<section class="paper compare"><div class="comparetitle"><p class="eyebrow">Day and night comparison</p><h3>How often did '+(k==='other'?'other':k)+' alerts appear?</h3><p>Each bar shows '+(k==='other'?'other':k)+' alerts per 10 recorded minutes. Time between rides is excluded.</p></div><div class="lanes"><div class="lanescene" aria-hidden="true"></div>'+bar(ride,a,'current')+bar(prev,b,'previous')+'<p>'+(Math.abs(a-b)<0.05?'Both periods had about the same rate.':escapeText(ride.name)+' had '+Math.abs(a-b).toFixed(1)+(a>b?' more':' fewer')+' per 10 minutes.')+' Traffic and route conditions can vary.</p></div></section>';
}
function practiceTeaser(){const k=targetZone();return '<section class="drillstrip">'+art('quizowl','stripowl')+'<div><p class="eyebrow">Signal practice</p><h3>'+ (scoreFor(k)==='review'?'Try the '+k+' signal again.':'Can you read the lights?')+'</h3><p>Try three signals. Your next round starts with a signal you missed.</p></div><a class="inkbtn" href="#signals">Start practice</a></section>'}
function targetZone(){return zones.find(k=>scoreFor(k)==='review')||(zones.includes(profile.focus)?profile.focus:leading()[0]||'left')}
function newQuiz(){const k=targetZone();quizRound={order:[k,...zones.filter(z=>z!==k)],i:0,answers:[]}}
function practice(){
 if(!quizRound)newQuiz();const q=quizRound,done=q.i===3;
 if(done){const good=q.answers.filter(x=>x.ok).length,miss=q.answers.filter(x=>!x.ok);
 return '<div class="titleblock"><p class="eyebrow">Signal practice</p><h1>Your practice result</h1></div><section class="finish">'+art(good===3?'cheer':'wave','finishowl')+'<div><h2>'+good+' of 3 signals identified</h2><p>'+(miss.length?'Review the '+miss.map(x=>x.k).join(' and ')+' signal'+(miss.length>1?'s':'')+' again. Your next round starts with a missed signal.':'You recognized every indicator pattern in this round.')+'</p><button class="playcta" data-restart="yes">Practice again</button> <a href="#overview">Back to my ride</a></div></section>'}
 const k=q.order[q.i],a=q.answers[q.i];const lamp=(side,on)=>'<div class="bulb '+(on?'lit':'')+'"><i></i>'+side+' '+(on?'on':'off')+'</div>';
 return '<div class="titleblock"><p class="eyebrow">Signal practice</p><h1>Read the lights</h1><p>Assume one sensor detects an object. Choose where it is.</p></div><div class="drillgrid"><section class="training"><div class="trainhead"><span>Single sensor simulation</span><b>Round '+(q.i+1)+' of 3</b></div><div class="lamps">'+lamp('Left',k!=='right')+'<span class="quizportrait">'+ art(a?(a.ok?'cheer':'thinking'):'quiz','puzzleowl') +'</span>'+lamp('Right',k!=='left')+'</div><p>Your view from the seat</p></section><section class="paper"><p class="eyebrow">Your turn</p><h2>Where is the object?</h2><div class="choices">'+zones.map(z=>'<button data-answer="'+z+'" '+(a?'disabled':'')+'>'+({left:'On my left',right:'On my right',rear:'Directly behind me'}[z])+'</button>').join('')+'</div><div role="status">'+(a?'<h3>'+(a.ok?'You got it.':'This one was '+dir(k).toLowerCase()+'.')+'</h3><p>'+instructions[k]+'</p><button class="inkbtn" data-nextq="yes">'+(q.i===2?'See my result':'Next signal')+'</button>':'<p>'+ (q.i===0?(scoreFor(k)==='review'?'This round starts with a signal you missed last time.':'The first signal follows your ride or saved focus.'):'Read both indicators before choosing.')+'</p>')+'</div></section></div><details class="paper wide"><summary>How the three sensors work</summary><p>Left and right activate their matching lights. A detection directly behind the bike activates both. Each sensor covers 45 degrees up, down, left and right. Buzzer activity is shown separately in the ride replay.</p></details>';
}
function mountReplay(){
 const list=ride.stats.episodes.filter(e=>filter==='all'||e.type===filter);
 const e=list.find(e=>e.id===chosen)||list[0];if(!e){stopReplay();return}
 const ix=list.indexOf(e);
 const response=(label,on)=>'<span class="out '+(on?'active':'')+'">'+label+' '+(on?'on':'off')+'</span>';
 const panel=document.createElement('section');panel.className='transport';
 panel.innerHTML='<div class="transportcopy"><p class="eyebrow">Alert playback</p><h2>'+dirLabel(e.type)+' at '+stamp(e)+'</h2><div class="outputs">'+response('Left',e.left)+response('Right',e.right)+response('Buzzer',e.sound)+'</div></div><div class="controls"><label for="seek">Alert '+(ix+1)+' of '+list.length+'</label><input type="range" id="seek" min="1" max="'+list.length+'" value="'+(ix+1)+'" '+(list.length<2?'disabled':'')+'><div class="playerbuttons"><button data-step="-1" '+(ix===0?'disabled':'')+'>Previous</button><button class="playcta" data-play="yes" '+(list.length<2?'disabled':'')+'>'+(timer?'Pause replay':'Play alerts')+'</button><button data-step="1" '+(ix===list.length-1?'disabled':'')+'>Next</button></div></div>';
 $('view').querySelector('.routegrid').before(panel);
 const jump=i=>{chosen=list[i].id;render()};
 $('seek').oninput=evt=>{stopReplay();panel.querySelector('[data-play]').textContent='Play alerts';panel.querySelector('label').textContent='Alert '+evt.target.value+' of '+list.length};
 $('seek').onchange=evt=>{jump(Number(evt.target.value)-1);$('seek').focus({preventScroll:true})};
 panel.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{stopReplay();jump(ix+Number(b.dataset.step))});
 panel.querySelector('[data-play]').onclick=()=>{
 if(timer){stopReplay();render();return}
 let i=ix===list.length-1?0:ix;
 timer=setInterval(()=>{i++;if(i>=list.length-1){i=list.length-1;stopReplay()}jump(i)},1700);
 jump(i);
 };
}
function dirLabel(k){return zones.includes(k)?dir(k)+' signal':nameOf(k)}
const oldClick=$('view').onclick;
$('view').onclick=e=>{
 const b=e.target.closest('button,a');if(!b)return;
 const d=b.dataset;
 if(d.motion){motion=!motion;document.body.classList.toggle("motion-paused",!motion);b.closest('.window').classList.toggle('still',!motion);b.textContent=motion?'Pause motion':'Start motion';b.setAttribute('aria-label',motion?'Pause mascot animation':'Start mascot animation');return}
 if(d.lens){selectedZone=d.lens;render();$('view').querySelector('[data-lens="'+selectedZone+'"]').focus({preventScroll:true});return}
 if(d.jump){chosen=Number(d.jump);filter='all';location.hash='route';return}
 if(d.savezone){profile.focus=d.savezone;selectedZone=null;resetQuiz();const saved=saveProfile();render();status(saved?'Focus saved for your next ride.':'Focus saved for this session.');return}
 if(d.train){quizRound={order:[d.train,...zones.filter(z=>z!==d.train)],i:0,answers:[]};location.hash='signals';return}
 if(d.answer&&quizRound&&!quizRound.answers[quizRound.i]){const k=quizRound.order[quizRound.i],ok=k===d.answer;quizRound.answers.push({k,ok});saveResult(k,ok?'correct':'review');render();$('view').querySelector('[data-nextq]').focus({preventScroll:true});return}
 if(d.nextq&&quizRound.answers[quizRound.i]){quizRound.i++;render();return}
 if(d.restart){newQuiz();render();return}
 oldClick(e);
};
const oldChange=$('view').onchange;
$('view').onchange=e=>{if(e.target.id==='against'){comparison=rides[Number(e.target.value)];render();$('against').focus({preventScroll:true});return}oldChange(e)};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&timer){stopReplay();render()}});
selectOptions();render();

document.fonts.ready.then(()=>{if($('map'))paint()});

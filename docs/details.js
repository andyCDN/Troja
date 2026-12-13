'use strict';
let analytics = null, selectedPoint = null;
const score3 = x => x.toLocaleString('sv-SE', {minimumFractionDigits: 3, maximumFractionDigits: 3});
const rarePct=x=>x===0?'0 %':(x*100).toLocaleString('sv-SE',{minimumFractionDigits:x<.001?3:x<.01?2:1,maximumFractionDigits:x<.001?3:x<.01?2:1})+' %';
function wilson(k,n){const p=k/n,z=1.96,den=1+z*z/n,mid=(p+z*z/(2*n))/den,half=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;return [Math.max(0,mid-half),Math.min(1,mid+half)]}
function renderImpact(){if(!current||!$('impact'))return;let a=games.filter(g=>!tg(g)&&g.date>=asOf&&g.date<=new Date(Date.parse(asOf)+7*86400000).toISOString().slice(0,10)).map(g=>({g,e:effect(current,g.i)})).filter(x=>x.e).sort((a,b)=>b.e.value-a.e.value);$('impact').innerHTML=a.slice(0,8).map(({g,e})=>`<div class="impact"><div class="impact-top"><strong>${datefmt(g.date)} · ${name(g)}</strong><strong class="red">${pp(e.value)}</strong></div><small>Högst topp 10-sannolikhet vid vinst för ${teams[g[e.better]].name} · Topp 10 vid hemmavinst ${pct(e.home)}, bortavinst ${pct(e.away)}</small><div class="impactbar"><i style="width:${100*e.value/Math.max(a[0].e.value,.001)}%"></i></div></div>`).join('')||'Inga olåsta matcher i perioden.'}

function scenarioOptions(g){
 const order=g.a===T?[3,2,1,0]:[0,1,2,3];
 return order.map((k,j)=>({k,label:tg(g)?(3-j)+' poäng':(k<2?teams[g.h].name:teams[g.a].name)+' '+(k===0||k===3?3:2)+' p'}));
}
function updateScenarioTotals(){
 const el=$('scenarioPoints');if(!el)return;
 const own=games.filter(tg),fixed=own.filter(g=>Object.hasOwn(locks,g.i));
 const points=fixed.reduce((sum,g)=>sum+(g.h===T?homePts[locks[g.i]]:3-homePts[locks[g.i]]),0);
 el.textContent=fixed.length+' av '+own.length+' Trojamatcher låsta · '+points+' p i valda matcher'+(fixed.length===own.length?' · '+(teams[T].pts+points)+' slutpoäng':'');
}
function bestGuessLocks(s){
 if(!s||s.outcomes?.length!==games.length)return null;
 const result={};
 for(const g of games.filter(tg)){
  const order=scenarioOptions(g).map(x=>x.k),counts=s.outcomes[g.i];
  if(!counts||counts.length!==4||!counts.every(Number.isFinite))return null;
  // Ties: choose the lower points outcome rather than inflate the scenario.
  result[g.i]=order.reduce((best,k)=>counts[k]>=counts[best]?k:best,order[0]);
 }
 return result;
}
function useBestGuess(){
 if($('run')?.disabled||$('refreshData')?.disabled||!baseline)return;
 const guess=bestGuessLocks(baseline);if(!guess)return;
 for(const [i,k] of Object.entries(guess))locks[i]=k;
 renderLocks();run();
}
function renderLocks(){
 if(!$('scenarioList'))return;
 const all=$('simFilter').value==='all';
 $('scenarioList').innerHTML=games.filter(g=>all||tg(g)).map(g=>{
  const options=scenarioOptions(g).map(({k,label})=>'<option value="'+k+'" '+(locks[g.i]===k?'selected':'')+'>'+label+'</option>').join('');
  return '<div class="scenario-row"><div><strong>'+matchLabel(g)+'</strong><small>'+datefmt(g.date)+'</small></div><select data-game="'+g.i+'" aria-label="'+(tg(g)?'Trojas poäng mot '+matchLabel(g):'Resultat '+name(g))+' '+datefmt(g.date)+'"><option value="">Ej låst</option>'+options+'</select></div>';
 }).join('');
 $('scenarioList').querySelectorAll('select').forEach(el=>el.addEventListener('change',()=>{
  let i=+el.dataset.game;if(el.value==='')delete locks[i];else locks[i]=+el.value;
  updateScenarioTotals();$('status').textContent='Ändrat scenario – tryck Beräkna scenario.';
 }));
 updateScenarioTotals();
}
function run(){ if(!baseline||$('run').disabled)return; $('status').textContent='Simulerar 20 000 säsonger…';$('run').disabled=true;if($('bestGuess'))$('bestGuess').disabled=true;setTimeout(()=>{current=Object.keys(locks).length?simulate(locks,N,false,true,analytics.context):baseline;render(current);$('status').textContent='Beräkningen klar · '+N.toLocaleString('sv-SE')+' simuleringar.';$('run').disabled=false;if($('bestGuess'))$('bestGuess').disabled=false},20)}
function renderHistory(){
 if(!analytics||!$('historyMetric'))return;const data=analytics.history,k=$('historyMetric').value,fmt=x=>k==='mean'?dec(x):k==='promotion'?rarePct(x):percent1(x),values=data.filter(x=>Number.isFinite(x[k]));
 if(!values.length){$('historyChart').textContent='Inga sparade värden.';return}
 $('historyChart').className='';
 if(values.length===1){$('historyChart').innerHTML='<div class="big red">'+fmt(values[0][k])+'</div><small>Första sparade prognosen · '+new Date(values[0].at).toLocaleString('sv-SE')+'</small>'}
 else{
 const lo=k==='mean'?Math.max(0,Math.floor(Math.min(...values.map(x=>x[k]))-5)):0,hi=k==='mean'?Math.max(lo+10,Math.ceil(Math.max(...values.map(x=>x[k]))+5)):1;
 const t0=Date.parse(values[0].at),t1=Date.parse(values.at(-1).at),x=(v,i)=>35+(t1===t0?i/(values.length-1):(Date.parse(v.at)-t0)/(t1-t0))*290,y=v=>138-(v[k]-lo)/(hi-lo)*120;
 $('historyChart').innerHTML='<svg viewBox="0 0 340 165" width="100%" role="img" aria-label="Prognos över tid">'+[0,.25,.5,.75,1].map(t=>'<line x1="35" x2="325" y1="'+(138-t*120)+'" y2="'+(138-t*120)+'" stroke="#ddd"/><text x="30" y="'+(141-t*120)+'" text-anchor="end" font-size="9" fill="#666">'+(k==='mean'?Math.round(lo+t*(hi-lo)):Math.round(t*100)+'%')+'</text>').join('')+'<polyline fill="none" stroke="#b51e31" stroke-width="2.5" points="'+values.map((v,i)=>x(v,i)+','+y(v)).join(' ')+'"/>'+values.map((v,i)=>'<circle cx="'+x(v,i)+'" cy="'+y(v)+'" r="3" fill="#b51e31"><title>'+new Date(v.at).toLocaleString('sv-SE')+' · '+fmt(v[k])+'</title></circle>').join('')+'<text x="35" y="156" font-size="9" fill="#666">'+datefmt(values[0].at.slice(0,10))+'</text><text x="325" y="156" text-anchor="end" font-size="9" fill="#666">'+datefmt(values.at(-1).at.slice(0,10))+'</text></svg>';
 }
 $('historyTable').innerHTML='<table><thead><tr><th>Datum</th><th>Topp 10</th><th>Slutpoäng</th><th>Avancemang</th></tr></thead><tbody>'+[...data].reverse().slice(0,15).map(x=>'<tr><td>'+new Date(x.at).toLocaleDateString('sv-SE')+'</td><td>'+percent1(x.top10)+'</td><td>'+dec(x.mean)+'</td><td>'+rarePct(x.promotion)+'</td></tr>').join('')+'</tbody></table>';
}
function renderPointRadar(s){if(!$('pointRadar'))return;
 const specs=[{i:2,label:'Undvika play out'},{i:1,label:'Topp 10'},{i:0,label:'Topp 6'}],t=stats(s,T),remaining=games.filter(tg).length;
 const q=(a,p)=>a[Math.min(a.length-1,Math.floor(p*(a.length-1)))];
 const vals=specs.map(({i,label})=>{const a=[...s.cutoffs[i]].sort((a,b)=>a-b);return {label,lo:q(a,.1),med:q(a,.5),hi:q(a,.9)}});
 const lo=Math.max(0,Math.floor((Math.min(t.lo,...vals.map(v=>v.lo))-3)/5)*5),hi=Math.max(lo+10,Math.ceil((Math.max(t.hi,...vals.map(v=>v.hi))+3)/5)*5);
 const xx=p=>20+(p-lo)/(hi-lo)*300;
 $('pointRadar').innerHTML='<svg viewBox="0 0 340 172" width="100%" role="img" aria-label="Poänggränser och förväntad slutpoäng">'+vals.map((v,i)=>'<text x="20" y="'+(15+i*44)+'" font-size="12" fill="currentColor">'+v.label+'</text><line x1="20" x2="320" y1="'+(29+i*44)+'" y2="'+(29+i*44)+'" stroke="#ddd" stroke-width="8" stroke-linecap="round"/><line x1="'+xx(v.lo)+'" x2="'+xx(v.hi)+'" y1="'+(29+i*44)+'" y2="'+(29+i*44)+'" stroke="#b51e31" opacity=".55" stroke-width="9" stroke-linecap="round"/><circle cx="'+xx(v.med)+'" cy="'+(29+i*44)+'" r="5" fill="#b51e31"/><text x="'+xx(v.med)+'" y="'+(44+i*44)+'" font-size="10" text-anchor="middle" fill="currentColor">'+v.med+'</text>').join('')+'<line x1="'+xx(t.mean)+'" x2="'+xx(t.mean)+'" y1="17" y2="130" stroke="currentColor" stroke-dasharray="3 3"/>'+Array.from({length:5},(_,i)=>lo+(hi-lo)*i/4).map(v=>'<text x="'+xx(v)+'" y="146" font-size="9" text-anchor="middle" fill="currentColor">'+Math.round(v)+'</text>').join('')+'<text x="20" y="165" font-size="10" fill="currentColor">Streckad linje: Trojas slutpoäng '+dec(t.mean)+'</text></svg>';
 const actual=teams[T],recent=recentResults.filter(g=>tg(g)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5),known=recent.map(g=>{const v=regulation(g);return v?(g.h===T?homePts[v[2]]:3-homePts[v[2]]):null}).filter(x=>x!==null);
 $('pointTargets').innerHTML='<p class="sub">Poängtakt hittills: '+dec(actual.pts/Math.max(1,actual.gp))+' p/match'+(known.length===5?' · senaste fem: '+dec(known.reduce((a,b)=>a+b,0)/5)+' p/match':'')+'</p><table><thead><tr><th>Mål</th><th>Median</th><th>80 % intervall</th><th>Poäng kvar*</th><th>P/match*</th></tr></thead><tbody>'+vals.map(v=>'<tr><td>'+v.label+'</td><td>'+v.med+'</td><td>'+v.lo+'–'+v.hi+'</td><td>'+Math.max(0,v.med-actual.pts)+'</td><td>'+(remaining?dec(Math.max(0,v.med-actual.pts)/remaining):'—')+'</td></tr>').join('')+'</tbody></table><small>* Till medianen, ej en säker kvalgräns.</small>';
}
function renderPower(){if(!$('powerRows'))return;
 if(!modern){$('powerRows').innerHTML='<tr><td colspan="6">Periodresultat saknas i reservdata.</td></tr>';return}
 const date=new Date(Date.parse(asOf)-28*86400000).toISOString().slice(0,10),past=recentResults.filter(g=>g.date<date),old=makeRatings({teams,recentResults:past},date);
 const applyBias = (t,b) => ({...t, power:t.power*Math.exp(2*b),
   attack:t.attack*Math.exp(b), defence:t.defence/Math.exp(b)});
 const order=teams.map(t=>applyBias(t,analytics.learning.bias[t.i])).sort((a,b)=>b.power-a.power);
 $('powerRows').innerHTML=order.map((t,i)=>{const change=t.power-applyBias(old[t.i],analytics.learning.pastBias[t.i]).power;return '<tr class="'+(t.i===T?'troja':'')+'"><td>'+(i+1)+'</td><td class="name">'+t.name+'</td><td><strong>'+Math.round(t.power)+'</strong></td><td>'+Math.round(t.attack*100)+'</td><td>'+Math.round(100/t.defence)+'</td><td>'+(change>=0?'+':'')+Math.round(change)+'</td></tr>'}).join('');
}
function renderNear(s){
 if(!$('nearSummary')||!s.near)return;const gs=games.filter(tg).slice(0,5),n=gs.length;if(!n){$('nearSummary').textContent='Inga återstående matcher.';return}
 const mean=s.near.reduce((a,c,i)=>a+i*c,0)/s.n,goal=Math.ceil(n*2),rank=s.nearRank.reduce((a,c,i)=>a+(i+1)*c,0)/s.n,top=s.nearRank.slice(0,10).reduce((a,c)=>a+c,0)/s.n;
 $('nearSummary').innerHTML='<div class="kpis"><div class="kpi"><div class="sub">Förväntade poäng</div><div class="big">'+dec(mean)+'</div><small>av '+n*3+'</small></div><div class="kpi"><div class="sub">Minst '+goal+' poäng</div><div class="big">'+pct(s.near.slice(goal).reduce((a,b)=>a+b,0)/s.n)+'</div></div><div class="kpi"><div class="sub">Topp 10 efter perioden</div><div class="big">'+pct(top)+'</div><small>Förväntad plats '+dec(rank)+'</small></div></div><small>'+n+' Trojamatcher till '+datefmt(gs.at(-1).date)+', tabell efter samtliga matcher den dagen.</small>';
}
function renderCalculator(s){
 const el=$('pointSlider');if(!el||!s.joint)return;const own=games.filter(tg), fixed=own.filter(g=>Object.hasOwn(locks,g.i));
 const min=teams[T].pts+fixed.reduce((v,g)=>v+(g.h===T?3-locks[g.i]:locks[g.i]),0),remaining=own.length-fixed.length,max=min+remaining*3;
 el.min=min;el.max=max;el.value=String(Math.max(min,Math.min(max,selectedPoint??Math.round(stats(s,T).mean))));el.oninput=()=>{selectedPoint=+el.value;update()};function update(){const p=+el.value,row=s.joint[p]||[0,0,0,0],n=row[0];$('pointValue').textContent=p+' p';$('pointCalc').innerHTML='<p>'+Math.max(0,p-min)+' poäng kvar · '+(remaining?dec((p-min)/remaining):'—')+' p/match</p><p><strong>Topp 10: '+(n>=50?percent1(row[2]/n):'Otillräckligt urval')+'</strong> · '+n.toLocaleString('sv-SE')+' simuleringar med exakt '+p+' slutpoäng.</p><small>Villkorad sannolikhet, inte en garanti. Minst 50 simuleringar krävs.</small>'}update();
}
async function loadUnderlying(){
 if(!$('underlyingStats'))return;try{const r=await fetch(publishedUrl('underlying.json'),{cache:'no-store'});if(!r.ok)throw Error();const v=await r.json();if(v.played!==teams[T].gp)throw Error();const n=x=>Number.isFinite(x)?dec(x)+' %':'—';$('underlyingStats').innerHTML='<table><tbody><tr><td>Skott/match för</td><td>'+dec(v.shotsFor/v.played)+'</td></tr><tr><td>Skott/match emot</td><td>'+dec(v.shotsAgainst/v.played)+'</td></tr><tr><td>Skottandel</td><td>'+percent1(v.shotShare)+'</td></tr><tr><td>Skotteffektivitet</td><td>'+n(v.shootingPct)+'</td></tr><tr><td>Räddningsprocent</td><td>'+n(v.savePct)+'</td></tr><tr><td>Power play</td><td>'+n(v.powerplayPct)+'</td></tr><tr><td>Box play</td><td>'+n(v.penaltyKillPct)+'</td></tr></tbody></table><small>'+v.played+' matcher · Swehockey. Beskrivande statistik, ännu inte en validerad prognosvariabel.</small>'}catch(e){$('underlyingStats').textContent='Verifierad aktuell skottstatistik saknas.'}
}


function rankQuantile(a,n,q){let c=0;for(let i=0;i<a.length;i++){c+=a[i];if(c>=n*q)return i+1}return a.length}
function trajectoryRows(s){
 const t=teams[T];return [{date:asOf,mean:t.rank,lo:t.rank,hi:t.rank,top:t.rank<=10?1:0,points:t.pts},...(s.trajectory||[]).map(c=>({date:c.date,mean:c.rank.reduce((a,x,i)=>a+x*(i+1),0)/s.n,lo:rankQuantile(c.rank,s.n,.1),hi:rankQuantile(c.rank,s.n,.9),top:c.rank.slice(0,10).reduce((a,b)=>a+b,0)/s.n,points:c.points/s.n}))];
}
function renderTrajectory(s){
 if(!$('trajectoryChart')||!s.trajectory)return;
 const rows=trajectoryRows(s),width=720,height=240,left=32,right=700,top=18,bottom=202,t0=Date.parse(rows[0].date),t1=Date.parse(rows.at(-1).date),x=(r,i)=>left+(right-left)*(t1>t0?(Date.parse(r.date)-t0)/(t1-t0):i/Math.max(1,rows.length-1)),y=r=>top+(r-1)/19*(bottom-top),pts=(key,a=rows)=>a.map((r,i)=>x(r,i)+','+y(r[key])).join(' ');
 const upper=rows.map((r,i)=>x(r,i)+','+y(r.lo)),lower=rows.map((r,i)=>x(r,i)+','+y(r.hi)).reverse();
 const ticks=[0,Math.floor((rows.length-1)/3),Math.floor((rows.length-1)*2/3),rows.length-1].filter((v,i,a)=>a.indexOf(v)===i);
 $('trajectoryChart').innerHTML='<svg viewBox="0 0 '+width+' '+height+'" width="100%" role="img" aria-label="Förväntad tabellplacering med 80-procentsintervall"><rect x="'+left+'" y="'+top+'" width="'+(right-left)+'" height="'+(y(10)-top)+'" fill="#316c58" opacity=".075"/>'+[1,5,10,15,20].map(r=>'<line x1="'+left+'" x2="'+right+'" y1="'+y(r)+'" y2="'+y(r)+'" stroke="#bdbab1" '+(r===10?'stroke-dasharray="4 3"':'')+'/><text x="24" y="'+(y(r)+4)+'" text-anchor="end" font-size="12" fill="currentColor">'+r+'</text>').join('')+'<polygon points="'+upper.concat(lower).join(' ')+'" fill="#b51e31" opacity=".14"/><polyline points="'+pts('mean')+'" fill="none" stroke="#b51e31" stroke-width="2.8"/>'+rows.map((r,i)=>'<circle cx="'+x(r,i)+'" cy="'+y(r.mean)+'" r="3" fill="#b51e31"><title>'+datefmt(r.date)+' · plats '+dec(r.mean)+' · topp 10 '+percent1(r.top)+'</title></circle>').join('')+ticks.map(i=>'<text x="'+x(rows[i],i)+'" y="226" font-size="12" fill="currentColor" text-anchor="'+(i===0?'start':i===rows.length-1?'end':'middle')+'">'+datefmt(rows[i].date)+'</text>').join('')+'</svg>';
 $('trajectoryTable').innerHTML='<table><thead><tr><th>Efter datum</th><th>Plats (medel)</th><th>80 % intervall</th><th>Poäng</th><th>Topp 10</th></tr></thead><tbody>'+rows.map((r,i)=>'<tr><td>'+(i?datefmt(r.date):'Nu')+'</td><td>'+dec(r.mean)+'</td><td>'+r.lo+'–'+r.hi+'</td><td>'+dec(r.points)+'</td><td>'+percent1(r.top)+'</td></tr>').join('')+'</tbody></table>';
}
function rivalRows(s){
 return teams.filter(t=>t.i!==T).map(t=>{
  const gs=games.filter(g=>!tg(g)&&(g.h===t.i||g.a===t.i));let effects=[];
  for(const g of gs){const n=s.outcomes[g.i],q=s.qual[g.i],win=g.h===t.i?0:3,lose=3-win;if(n[win]>=50&&n[lose]>=50)effects.push(q[lose]/n[lose]-q[win]/n[win])}
  const close=(s.rivalClose?.[t.i]||0)/s.n,e=effects.length?effects.reduce((a,b)=>a+b,0)/effects.length:null;
  return {i:t.i,name:t.name,close,impact:e,top10:stats(s,t.i).top10,matches:effects.length};
 }).sort((a,b)=>b.close-a.close||(b.impact??0)-(a.impact??0));
}
function renderRivals(s){
 if(!$('rivalRows')||!s.rivalClose)return;
 $('rivalRows').innerHTML=rivalRows(s).slice(0,10).map(r=>'<tr><td class="name">'+r.name+'</td><td class="prob-cell" style="--prob:'+Math.round(r.close*100)+'%">'+percent1(r.close)+'</td><td>'+(r.impact===null?'—':(r.impact>0?'+':'')+pp(r.impact))+'</td><td>'+percent1(r.top10)+'</td></tr>').join('');
}
function scheduleRows(){
 if(!modern)return [];
 return teams.map(t=>{let total=0,n=0;for(const g of games.filter(g=>g.h===t.i||g.a===t.i)){
  const home=g.h===t.i,opp=teams[home?g.a:g.h],neutral={...t,attack:1,defence:1,slowAttack:1,slowDefence:1},d=strengthDecay(g.date,asOf);
  const adj = analytics.learning.bias[opp.i]*d*5.6;
  const p=home?gameParams(neutral,opp,d,-adj).p:gameParams(opp,neutral,d,adj).p.slice().reverse();total+=p.reduce((a,x,i)=>a+x*homePts[i],0);n++;
 }return {name:t.name,i:t.i,n,ppg:n?total/n:null}}).filter(x=>x.n).sort((a,b)=>a.ppg-b.ppg);
}
function renderSchedule(s){
 if(!$('scheduleRows'))return;const rows=scheduleRows();$('scheduleRows').innerHTML=rows.length?rows.map((r,i)=>'<tr class="'+(r.i===T?'troja':'')+'"><td>'+(i+1)+'</td><td class="name">'+r.name+'</td><td>'+r.n+'</td><td>'+r.ppg.toLocaleString('sv-SE',{minimumFractionDigits:2,maximumFractionDigits:2})+'</td></tr>').join(''):'<tr><td colspan="4">Inga verifierade återstående matcher.</td></tr>';
}

function renderPromotion(p) {
  const labels = ['Åttondelsfinal', 'Kvartsfinal', 'Semifinal', 'Final', 'Hockeyallsvenskan'];
  $('promotionHeadline').textContent = p.counts[4] ? rarePct(p.probabilities[4]) : '0 av ' + p.n.toLocaleString('sv-SE');
  $('promotionRows').className = '';
  $('promotionRows').innerHTML = labels.map((label, i) =>
    '<div class="impact"><div class="impact-top"><span>' + label + '</span><strong>' +
    rarePct(p.probabilities[i]) + '</strong></div><div class="impactbar"><i style="width:' +
    p.probabilities[i] * 100 + '%"></i></div></div>').join('');
  $('promotionNote').textContent = p.counts[4] + ' avancemang av ' + p.n.toLocaleString('sv-SE') +
    ' simuleringar från dagens läge. 95 % intervall för simuleringsosäkerheten ' +
    wilson(p.counts[4], p.n).map(rarePct).join(' – ') + '. Modellfel tillkommer. ' + p.assumptions;
}

function archiveRows(records) {
  return Object.values(records).filter(tg).sort((a,b) => a.date.localeCompare(b.date)).map(r => {
    const home = r.h === T;
    const p = home ? r.probabilities.corrected : [...r.probabilities.corrected].reverse();
    const actual = Number.isInteger(r.actual) ? (home ? 3 - r.actual : r.actual) + ' p' : '—';
    return [datefmt(r.date) + ' · ' + matchLabel(r),
      new Date(r.at).toLocaleString('sv-SE', {timeZone:'Europe/Stockholm'}), ...p.map(percent1), actual];
  });
}

function render(s) {
  const t = stats(s,T), b = stats(baseline,T);
  renderNear(s);
  renderCalculator(s);
  renderTrajectory(s);
  renderRivals(s);
  renderWishes(s);
  renderTable();
  renderImpact();
  renderPointRadar(s);
  renderWishCombinations(s);
  const fixed = Object.keys(locks).length;
  const rank = s.rank[T].map(x => x / s.n), mx = Math.max(...rank,.01);
  $('rankplot').innerHTML = rank.map((x,i) => `<div class="barcol" title="Plats ${i+1}: ${dec(x*100)} %" style="--h:${x/mx*82}%"><span class="val">${x>.015?pct(x):''}</span><div class="bar" style="height:${x/mx*82}%;background:${colors[zone(i)]}"></div><span class="lab">${i+1}</span></div>`).join('');
  $('scTop').textContent = percent1(t.top10);
  $('scenarioSummary').innerHTML = '<p><strong>' + fixed + ' låsta matcher</strong> · Utan låsningar ' +
    percent1(b.top10) + '</p>' + track(t.zones) + legend(t.zones) +
    '<p>Förväntad slutpoäng ' + dec(t.mean) + ' (' + t.lo + '–' + t.hi + ')</p>';
}
function renderWishCombinations(s) {
  const combo = analytics?.wishes;
  const fixed = Object.keys(locks).length, stamp = stockholmMinute(), upcoming = wishRows(s,stamp);
  const ids = upcoming.rows.map(r=>String(r.i)).sort().join(',');
  const valid = a=>a&&Object.keys(a.fixed||{}).sort().join(',')===ids;
  if (!fixed && !overdueWishGames(games,stamp).length && upcoming.date && combo?.date===upcoming.date && valid(combo.best) && valid(combo.worst)) {
    const show = (a, label) => '<div class="half"><h3>' + label + '</h3><div class="big red">' +
      percent1(a.top10) + '</div><small>' + Object.entries(a.fixed).map(([i,k]) => wishLabel(games[i],k)).join(' · ') +
      '</small></div>';
    $('wishCombinations').innerHTML = '<div class="grid">' + show(combo.best,'Gynnsam kombination') +
      show(combo.worst,'Ogynnsam kombination') + '</div><p class="note">' +
      combo.best.n.toLocaleString('sv-SE') + ' simuleringar per kombination. Trojas egen match är olåst.</p>';
  } else $('wishCombinations').textContent = fixed ? 'Nollställ scenariot för att se kombinationer.' : 'Kombinationerna uppdateras automatiskt när nästa verifierade prognos finns.';
}

const TrojaDetail = {
  refreshWishes() { if (current) { renderWishes(current); renderWishCombinations(current); } },
  start() {
    $('simFilter').addEventListener('change', renderLocks);
    $('historyMetric').addEventListener('change', renderHistory);
    $('run').addEventListener('click', run);
    $('bestGuess').addEventListener('click', useBestGuess);
    $('reset').addEventListener('click', () => {
      Object.keys(locks).forEach(k => delete locks[k]);
      renderLocks();
      run();
    });
  },
  pending() {
    baseline = current = analytics = null;
    $('forecastDetails').hidden = true;
    $('forecastPending').hidden = false;
    $('forecastPending').textContent = 'Väntar på en självkorrigerande prognos för aktuella matchdata.';
    $('refreshStatus').textContent = 'Hämtar prognos. Du kan försöka igen om den saknas.';
    if (updatedAt) TrojaResearch.load();
  },
  display(value, sim, first) {
    analytics = value;
    baseline = current = sim;
    Object.keys(locks).forEach(k => delete locks[k]);
    TrojaResearch.load(value);
    renderLocks();
    render(current);
    renderPower();
    renderSchedule();
    renderPromotion(value.promotion);
    renderHistory();
    const rows = archiveRows(value.archive.records);
    $('archiveRows').innerHTML = rows.length ? TrojaResearch.table(
      ['Match', 'Sparad', '3 p', '2 p', '1 p', '0 p', 'Utfall'], rows) : 'Inga sparade Trojaprognoser ännu.';
    $('bestGuess').disabled = $('run').disabled = false;
    $('status').textContent = 'Prognosen är klar.';
    $('forecastDetails').hidden = false;
    $('forecastPending').hidden = true;
    loadUnderlying();
    if (first && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior: 'instant'});
  }
};

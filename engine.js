'use strict';
let teams = ['Karlskrona', 'Borås', 'Tranås', 'Mariestad', 'Halmstad', 'Dalen', 'Tingsryd', 'Vita Hästen', 'Huddinge', 'Boro/Vetlanda', 'Troja-Ljungby', 'Västervik', 'Kungälv', 'Hanviken', 'Grästorp', 'Tyringe', 'Mjölby', 'Grums', 'Mörrum', 'Nyköping'].map((name,i)=>({name,i}));
let recentResults=[], games=[], asOf=null, updatedAt=null;
const legacyFormWeight=.65, formHalfLife=3, formDecayDays=35;
function calculateForm(){for(const t of teams){
  const recent=recentResults.filter(g=>g.h===t.i||g.a===t.i).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
  let num=0,den=0,gd=0,wins=0;
  recent.forEach((g,k)=>{
    const home=g.h===t.i,opp=teams[home?g.a:g.h],margin=home?g.hg-g.ag:g.ag-g.hg;
    const expected=5.6*Math.tanh((t.rating-opp.rating+(home?.45:-.45))/5.6);
    const residual=Math.max(-5,Math.min(5,margin-expected)),w=Math.pow(2,-k/formHalfLife);
    num+=w*residual;den+=w;gd+=margin;if(margin>0)wins++;
  });
  t.form=den?num/den:0;t.formGD=gd;t.formWins=wins;t.formN=recent.length;
  t.formDelta=legacyFormWeight*t.form*(recent.length/5);
}}

const T=10,N=20000,colors=['#316c58','#88a99a','#92948d','#b51e31'],zn=['Direkt till åttondelsfinal','Play in','Ingen efterserie','Play out'];const $=id=>document.getElementById(id);const pct=n=>Math.round(n*100)+' %';const dec=n=>n.toLocaleString('sv-SE',{minimumFractionDigits:1,maximumFractionDigits:1});const datefmt=d=>new Date(d+'T12:00:00').toLocaleDateString('sv-SE',{day:'numeric',month:'short'});const zone=r=>r<6?0:r<10?1:r<16?2:3;const tg=g=>g.h===T||g.a===T;const locks={};let baseline,current;
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}function normal(r){return Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r())}function poisson(l){let a=[Math.exp(-l)];for(let i=1;i<25;i++)a.push(a[i-1]*l/i);return a}const cache=[];for(let j=0;j<=120;j++){let d=(j-60)/10,lh=5.6/(1+Math.exp(-2*d/5.6)),la=5.6-lh,ph=poisson(lh),pa=poisson(la),p=Array(4).fill(0),m=[[],[],[],[]];let overtime=1/(1+Math.exp(-d/2.5));const dif=Array(49).fill(0);for(let h=0;h<25;h++)for(let a=0;a<25;a++)dif[h-a+24]+=ph[h]*pa[a];for(let k=-24;k<=24;k++){let mass=dif[k+24];if(k>0){p[0]+=mass;m[0].push([k,p[0]])}else if(k<0){p[3]+=mass;m[3].push([k,p[3]])}else{p[1]=mass*overtime;p[2]=mass*(1-overtime);m[1]=[[1,p[1]]];m[2]=[[-1,p[2]]]}}for(let k=0;k<4;k++)m[k]=m[k].map(([d,c])=>[d,c/p[k]]);cache.push({p,m})}const params=d=>cache[Math.max(0,Math.min(120,Math.round(d*10)+60))];const homePts=[3,2,1,0];
// Trojaflow 0.5: time-weighted, regularized attack/defence Poisson model.
const MODEL={halfLife:90,prior:2,home:1.10,noise:.45};
function regulation(g){
 const periods=[...(g.venue||'').matchAll(/(\d+)\s*-\s*(\d+)/g)];
 if(periods.length<3)return null;
 const h=periods.slice(0,3).reduce((a,p)=>a+Number(p[1]),0),a=periods.slice(0,3).reduce((a,p)=>a+Number(p[2]),0);
 if(h===a&&Math.min(g.hg,g.ag)===h&&Math.abs(g.hg-g.ag)===1)return [h,a,g.hg>g.ag?1:2];
 if(h===g.hg&&a===g.ag&&h!==a)return [h,a,h>a?0:3];
 return null;
}
function fitStrength(data,date,opt=MODEL){
 const n=data.teams.length,day=Date.parse(date),prior=opt.prior,rows=[];
 let hg=0,ag=0,wtotal=0;
 for(const g of data.recentResults){
  const reg=regulation(g);if(!reg)continue;
  const age=Math.max(0,(day-Date.parse(g.date))/86400000),w=Number.isFinite(opt.halfLife)?Math.pow(2,-age/opt.halfLife):1;
  rows.push({h:g.h,a:g.a,hg:reg[0],ag:reg[1],w});hg+=w*reg[0];ag+=w*reg[1];wtotal+=w;
 }
 const baseH=(hg+12*2.9)/(wtotal+12),baseA=(ag+12*2.6)/(wtotal+12);
 const attack=Array(n).fill(1),defence=Array(n).fill(1);
 for(let iter=0;iter<12;iter++){
  let num=Array(n).fill(prior*(baseH+baseA)/2),den=[...num];
  for(const g of rows){const {h,a,w}=g;num[h]+=w*g.hg;num[a]+=w*g.ag;den[h]+=w*baseH*defence[a];den[a]+=w*baseA*defence[h]}
  for(let i=0;i<n;i++)attack[i]=Math.max(.25,Math.min(3,num[i]/den[i]));
  num=Array(n).fill(prior*(baseH+baseA)/2);den=[...num];
  for(const g of rows){const {h,a,w}=g;num[h]+=w*g.ag;num[a]+=w*g.hg;den[h]+=w*baseA*attack[a];den[a]+=w*baseH*attack[h]}
  for(let i=0;i<n;i++)defence[i]=Math.max(.25,Math.min(3,num[i]/den[i]));
 }
 return {attack,defence,baseH,baseA,n:rows.length};
}
const goalCache=new Map();
function goalParams(lh,la){
 const h=Math.max(1,Math.min(80,Math.round(lh*10))),a=Math.max(1,Math.min(80,Math.round(la*10))),key=h*100+a;
 if(goalCache.has(key))return goalCache.get(key);
 lh=h/10;la=a/10;
 const ph=poisson(lh),pa=poisson(la),p=[0,0,0,0],m=[[],[],[],[]],dif=Array(49).fill(0);
 for(let i=0;i<25;i++)for(let j=0;j<25;j++)dif[i-j+24]+=ph[i]*pa[j];
 const ot=lh/(lh+la);
 for(let k=-24;k<=24;k++){let mass=dif[k+24];if(k>0){p[0]+=mass;m[0].push([k,p[0]])}else if(k<0){p[3]+=mass;m[3].push([k,p[3]])}else{p[1]=mass*ot;p[2]=mass*(1-ot);m[1]=[[1,p[1]]];m[2]=[[-1,p[2]]]}}
 const total=p.reduce((a,b)=>a+b,0);for(let k=0;k<4;k++)m[k]=m[k].map(([d,c])=>[d,c/p[k]]);
 const result={p:p.map(x=>x/total),m};goalCache.set(key,result);return result;
}
function makeRatings(data,date,opt=MODEL){
 const fast=fitStrength(data,date,opt),slow=fitStrength(data,date,{...opt,halfLife:Infinity});
 return data.teams.map((t,i)=>({...t,attack:fast.attack[i],defence:fast.defence[i],slowAttack:slow.attack[i],slowDefence:slow.defence[i],baseH:fast.baseH,baseA:fast.baseA,power:100*fast.attack[i]/fast.defence[i],formDelta:(fast.attack[i]-fast.defence[i]-slow.attack[i]+slow.defence[i])*(fast.baseH+fast.baseA)/2}));
}
function pairRates(h,a,decay=1,noise=0,home=true){
 const blend=(v,s)=>s*Math.pow(v/s,decay),ha=blend(h.attack,h.slowAttack),hd=blend(h.defence,h.slowDefence),aa=blend(a.attack,a.slowAttack),ad=blend(a.defence,a.slowDefence);
 const baseH=home?(h.baseH+a.baseH)/2:(h.baseA+a.baseA)/2,baseA=home?(h.baseA+a.baseA)/2:(h.baseH+a.baseH)/2;
 return [baseH*ha*ad*Math.exp(noise/5.6),baseA*aa*hd*Math.exp(-noise/5.6)];
}
function gameParams(h,a,decay=1,noise=0,home=true){return goalParams(...pairRates(h,a,decay,noise,home))}
function strengthDecay(date,ref,opt=MODEL){return Number.isFinite(opt.halfLife)?Math.pow(2,-Math.max(0,(Date.parse(date)-Date.parse(ref))/86400000)/opt.halfLife):1}

let modern=false;
function fitCurrent(){modern=recentResults.filter(g=>regulation(g)).length>=teams.length*5;if(modern)teams=makeRatings({teams,recentResults},asOf)}
function simulate(fixed={},n=N,ensemble=false,extended=true,factorContext=null){const r=rng(332026),rank=teams.map(()=>Array(20).fill(0)),point=teams.map(()=>Array(115).fill(0)),sum=teams.map(()=>0),outcomes=games.map(()=>[0,0,0,0]),qual=games.map(()=>[0,0,0,0]),res=new Uint8Array(games.length),cutoffs=[[],[],[]],joint=Array.from({length:115},()=>[0,0,0,0]),decays=games.map(g=>strengthDecay(g.date,asOf)),rates=modern?games.map((g,i)=>{const r=pairRates(teams[g.h],teams[g.a],decays[i]),f=factorContext?.fixtures?.[i];return f?[r[0]*f.rateH,r[1]*f.rateA]:r}):null,components=ensemble&&modern?makeComponents({teams,recentResults},asOf,ENS_CAL.chosen.opt,ENS_CAL.changeOpt,teams):null,componentGameRates=components?components.map((c,k)=>games.map((g,i)=>componentRates(c,k,g.h,g.a,decays[i]))):null,near=Array(16).fill(0),nearRank=Array(20).fill(0),nearGames=games.filter(tg).slice(0,5),endIndex=nearGames.length?games.findLastIndex(g=>g.date===nearGames.at(-1).date):-1,nearIds=new Set(nearGames.map(g=>g.i)),checkpointDates=[...new Set(games.filter(tg).map(g=>g.date))],checkpointIndex=new Map(checkpointDates.map((date,j)=>[games.findLastIndex(g=>g.date===date),j])),trajectory=checkpointDates.map(date=>({date,rank:Array(20).fill(0),points:0})),rivalClose=teams.map(()=>0);for(let s=0;s<n;s++){const activeRates=componentGameRates?componentGameRates[chooseComponent(r,ENS_CAL.chosen.weights)]:rates;let nearPoints=0;let pts=teams.map(t=>t.pts),gd=teams.map(t=>t.gd),noise=teams.map(()=>MODEL.noise*normal(r)),factors=noise.map(x=>Math.exp(x/5.6)),str=teams.map((t,i)=>t.rating+noise[i]),tie=teams.map(()=>r());for(let i=0;i<games.length;i++){const {h,a}=games[i];let decay=decays[i], {p,m}=modern?extendedParams(goalParams(activeRates[i][0]*factors[h]/factors[a],activeRates[i][1]*factors[a]/factors[h]),factorContext?.fixtures?.[i]):params(str[h]-str[a]+.45+Math.pow(2,-Math.max(0,(Date.parse(games[i].date)-Date.parse(asOf))/86400000)/formDecayDays)*(teams[h].formDelta-teams[a].formDelta)),u=r(),v=r(),k=u<p[0]?0:u<p[0]+p[1]?1:u<p[0]+p[1]+p[2]?2:3;if(Object.hasOwn(fixed,i))k=+fixed[i];res[i]=k;outcomes[i][k]++;let margins=m[k],margin=margins[margins.length-1][0];for(let q=0;q<margins.length;q++)if(v<=margins[q][1]){margin=margins[q][0];break}pts[h]+=homePts[k];pts[a]+=3-homePts[k];gd[h]+=margin;gd[a]-=margin;if(nearIds.has(i))nearPoints+=h===T?homePts[k]:3-homePts[k];if(i===endIndex||extended&&checkpointIndex.has(i)){let trank=0;for(let j=0;j<teams.length;j++)if(j!==T&&(pts[j]>pts[T]||pts[j]===pts[T]&&(gd[j]>gd[T]||gd[j]===gd[T]&&tie[j]>tie[T])))trank++;if(i===endIndex)nearRank[trank]++;if(extended&&checkpointIndex.has(i)){const c=trajectory[checkpointIndex.get(i)];c.rank[trank]++;c.points+=pts[T]}}}near[nearPoints]++;const order=teams.map(t=>t.i).sort((a,b)=>pts[b]-pts[a]||gd[b]-gd[a]||tie[b]-tie[a]);for(let i=0;i<20;i++){let t=order[i];rank[t][i]++;point[t][pts[t]]++;sum[t]+=pts[t]}[5,9,15].forEach((k,i)=>cutoffs[i].push(pts[order[k]]));const j=joint[pts[T]],tr=order.indexOf(T);if(extended&&tr>=6&&tr<=13)for(let k=6;k<=13;k++)if(k!==tr&&Math.abs(k-tr)<=3)rivalClose[order[k]]++;j[0]++;if(tr<6)j[1]++;if(tr<10)j[2]++;if(tr<16)j[3]++;if(tr<10)for(let i=0;i<games.length;i++)qual[i][res[i]]++}return {n,rank,point,sum,outcomes,qual,cutoffs,joint,near,nearRank,trajectory,rivalClose}}
function stats(s,i){let a=s.rank[i],tot=(x,y)=>a.slice(x,y).reduce((p,v)=>p+v,0)/s.n,quant=q=>{let c=0;for(let j=0;j<s.point[i].length;j++){c+=s.point[i][j];if(c>=s.n*q)return j}return 114};return {i,mean:s.sum[i]/s.n,top6:tot(0,6),top10:tot(0,10),out:tot(16,20),zones:[tot(0,6),tot(6,10),tot(10,16),tot(16,20)],lo:quant(.1),hi:quant(.9)}}
function probability(s,i){return s.outcomes[i].map(x=>x/s.n)}function effect(s,i){let a=s.outcomes[i],q=s.qual[i];if(!a[0]||!a[3])return null;let home=q[0]/a[0],away=q[3]/a[3];return {value:Math.abs(home-away),home,away,better:home>=away?'h':'a'}}function legend(vals,names=zn,c=colors){return '<div class="legend">'+vals.map((v,i)=>`<div class="leg"><span class="swatch" style="background:${c[i]}"></span>${names[i]} <b>${pct(v)}</b></div>`).join('')+'</div>'}function track(vals,c=colors){return '<div class="track">'+vals.map((v,i)=>`<span style="width:${v*100}%;background:${c[i]}"></span>`).join('')+'</div>'}function name(g){return teams[g.h].name+' – '+teams[g.a].name}function matchLabel(g){return tg(g)?teams[g.h===T?g.a:g.h].name+(g.h===T?", hemma":", borta"):name(g)}function pp(x){return dec(x*100)+' pp'}
function renderMatches(){if(!current||!$('matches'))return;let s=current,all=$('matchFilter').value==='all';$('matches').innerHTML=games.filter(g=>all||tg(g)).map(g=>{let p=probability(s,g.i),e=effect(s,g.i),focus=tg(g)?T:g.h,q=focus===g.h?p:[...p].reverse(),ex=q.reduce((a,v,i)=>a+v*homePts[i],0);return `<tr${tg(g)?' class="troja"':''}><td>${datefmt(g.date)}</td><td class="name"><button class="match-link" data-match="${g.i}">${matchLabel(g)}${Object.hasOwn(locks,g.i)?' · låst':''}</button></td>${q.map(v=>`<td class="prob-cell" style="--prob:${Math.round(v*100)}%">${pct(v)}</td>`).join('')}<td>${dec(ex)}</td><td>${e?pp(e.value):'—'}</td></tr>`}).join('')}
function renderTable(){if(!current)return;let a=teams.map(t=>({...t,...stats(current,t.i)})),order=[...a].sort((a,b)=>b.mean-a.mean);let by=$('sortTable')?.value||'mean';a.sort((a,b)=>by==='current'?a.rank-b.rank:b[by]-a[by]);if($('standings'))$('standings').innerHTML=a.map(t=>{let k=order.findIndex(z=>z.i===t.i)+1;return `<tr class="${t.i===T?'troja ':''}${[6,10,16].includes(k)&&by==='mean'?'cut':''}"><td>${k}</td><td class="name">${t.name}</td><td>${t.rank}</td><td>${t.pts}</td><td><strong>${dec(t.mean)}</strong></td><td>${pct(t.top6)}</td><td>${pct(t.top10)}</td><td>${pct(t.out)}</td></tr>`}).join('');if($('matrix'))$('matrix').innerHTML='<thead><tr><th class="name">Lag</th>'+Array.from({length:20},(_,i)=>`<th>${i+1}</th>`).join('')+'</tr></thead><tbody>'+order.map(t=>`<tr class="${t.i===T?'troja':''}"><td class="name">${t.name}</td>`+current.rank[t.i].map((x,i)=>{let p=x/current.n;return `<td class="heat" title="${t.name}, plats ${i+1}: ${dec(p*100)} %" style="background:rgba(181,30,49,${Math.min(.94,p*1.8)});color:${p>.34?'white':'inherit'}">${p>=.005?Math.round(p*100):'·'}</td>`}).join('')+'</tr>').join('')+'</tbody>'}
function pendingFinalResults(){
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 const now=Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':00Z');
 return games.some(g=>/^\d\d:\d\d$/.test(g.time||'')&&now-Date.parse(g.date+'T'+g.time+':00Z')>=135*60000);
}
function renderMetadata(){
 const t=teams[T],g=games.find(tg);
 if($('currentRank')){$('currentRank').textContent=t.rank+':'+([1,2].includes(t.rank)?'a':'e');$('currentRecord').textContent=t.pts+' p · '+t.gp+' spelade';}
 $('remainingCount').textContent=games.length+' matcher kvar i serien';
 if($('filterTroja')){$('filterTroja').textContent='Trojas '+games.filter(tg).length+' matcher';$('filterAll').textContent='Alla '+games.length+' matcher';}
 $('dataTime').textContent='Senast hämtat '+new Date(updatedAt).toLocaleString('sv-SE',{timeZone:'Europe/Stockholm'});
 $('dataStatus').textContent=pendingFinalResults()?'Inväntar bekräftade matchresultat':'Uppdateras efter avslutade matcher';
 if($('nextTitle')){$('nextTitle').textContent=g?matchLabel(g):'Grundserien avslutad';
 $('nextDate').textContent=g?[datefmt(g.date),g.time,g.venue].filter(Boolean).join(' · '):'';
 $('nextTeams').textContent='';}
}
function acceptData(x){
 if(x.version!==1||x.series!=='21044'||!Array.isArray(x.teams)||x.teams.length!==20||!Array.isArray(x.games)||!Array.isArray(x.recentResults)||x.played+x.games.length!==380||x.played!==x.recentResults.length||!x.asOf||!x.updatedAt)throw Error('Ogiltig data');
 if(x.teams.some((t,i)=>t.i!==i||!Number.isInteger(t.gp)||!Number.isInteger(t.pts)||!Number.isInteger(t.gd)||!Number.isInteger(t.rank)))throw Error('Ogiltiga lag');
 teams=teams.map((t,i)=>({...t,...x.teams[i],rating:x.teams[i].gd/(x.teams[i].gp+8)}));
 games=x.games.map((g,i)=>({...g,i}));recentResults=x.recentResults;asOf=x.asOf;updatedAt=x.updatedAt;
}
const percent1=x=>(x*100).toLocaleString('sv-SE',{minimumFractionDigits:1,maximumFractionDigits:1})+' %';
function logGamma(z){
 const p=[676.5203681218851,-1259.1392167224028,771.3234287776531,-176.6150291621406,12.507343278686905,-.13857109526572012,9.984369578019572e-6,1.5056327351493116e-7];
 if(z<.5)return Math.log(Math.PI)-Math.log(Math.sin(Math.PI*z))-logGamma(1-z);
 z-=1;let x=.9999999999998099;for(let i=0;i<p.length;i++)x+=p[i]/(z+i+1);const t=z+p.length-.5;return .5*Math.log(2*Math.PI)+(z+.5)*Math.log(t)-t+Math.log(x);
}
function changeEvidence(obs,priorGames,priorChange,minSegment=4){
 const n=obs.length;if(n<2*minSegment||priorChange===0)return {prob:0,post:null,date:null};
 const ys=[0],es=[0];
 for(const o of obs){ys.push(ys.at(-1)+o.y);es.push(es.at(-1)+o.e)}
 const a=priorGames*2.75,b=a,constant=a*Math.log(b)-logGamma(a);
 const ml=(l,r)=>{let y=ys[r]-ys[l],e=es[r]-es[l];return constant+logGamma(a+y)-(a+y)*Math.log(b+e)};
 const baseLL=ml(0,n),candidates=[];
 for(let k=minSegment;k<=n-minSegment;k++)candidates.push({date:obs[k].date,log:ml(0,k)+ml(k,n)-baseLL,post:(a+ys[n]-ys[k])/(b+es[n]-es[k])});
 const logPrior=Math.log(priorChange/(1-priorChange)/candidates.length),weights=candidates.map(x=>Math.exp(Math.max(-100,Math.min(100,x.log+logPrior)))),total=weights.reduce((a,b)=>a+b,0);
 return {prob:total/(1+total),post:candidates.reduce((s,x,i)=>s+x.post*weights[i],0)/total,date:candidates[weights.indexOf(Math.max(...weights))].date};
}
function adaptiveRatings(data,date,opt,base=null){
 const ts=base||makeRatings(data,date),obs=ts.map(()=>({attack:[],defence:[]}));
 for(const g of [...data.recentResults].sort((a,b)=>a.date.localeCompare(b.date))){
  const reg=regulation(g);if(!reg)continue;
  const h=ts[g.h],a=ts[g.a],bh=h.baseH,ba=h.baseA;
  obs[g.h].attack.push({y:reg[0],e:bh*a.defence,date:g.date});
  obs[g.a].attack.push({y:reg[1],e:ba*h.defence,date:g.date});
  obs[g.h].defence.push({y:reg[1],e:ba*a.attack,date:g.date});
  obs[g.a].defence.push({y:reg[0],e:bh*h.attack,date:g.date});
 }
 return ts.map((t,i)=>{
  const a=changeEvidence(obs[i].attack,opt.prior,opt.chance,opt.min),d=changeEvidence(obs[i].defence,opt.prior,opt.chance,opt.min),mix=(v,c)=>c.post===null?v:v*(1-c.prob)+c.post*c.prob;
  const attack=mix(t.attack,a),defence=mix(t.defence,d),slowAttack=mix(t.slowAttack,a),slowDefence=mix(t.slowDefence,d);
  return {...t,attack,defence,slowAttack,slowDefence,power:100*attack/defence,changeAttack:a.prob,changeDefence:d.prob,changeAttackDate:a.date,changeDefenceDate:d.date,basePower:t.power,baseAttack:t.attack,baseDefence:t.defence};
 });
}

const ENSEMBLE_NAMES=['Poisson','Brytpunkt','Elo','Korttidsform'];
function eloRatings(data,opt){
 const n=data.teams.length,r=Array(n).fill(0);
 for(const date of [...new Set(data.recentResults.map(g=>g.date))].sort()){
  const delta=Array(n).fill(0);
  for(const g of data.recentResults.filter(g=>g.date===date)){
   const y=g.hg>g.ag?1:0,p=1/(1+Math.exp(-(r[g.h]-r[g.a]+.25)));
   const d=opt.k*(y-p);delta[g.h]+=d;delta[g.a]-=d;
  }
  for(let i=0;i<n;i++)r[i]+=delta[i];
 }
 return r;
}
function makeComponents(data,date,opt,changeOpt,base=null){
 const b=base||makeRatings(data,date);
 return [b,adaptiveRatings(data,date,changeOpt,b),eloRatings(data,opt),makeRatings(data,date,{...MODEL,halfLife:opt.short,prior:opt.shortPrior})];
}
function componentRates(comp,k,h,a,decay=1,home=true){
 if(k===2){
  const diff=(comp[h]-comp[a])*2.4+(home?.45:-.45),lh=5.6/(1+Math.exp(-2*diff/5.6));return [lh,5.6-lh];
 }
 return pairRates(comp[h],comp[a],decay,0,home);
}
function componentProb(comp,k,h,a,decay=1,home=true){
 return goalParams(...componentRates(comp,k,h,a,decay,home)).p;
}
function mixProb(list,weights){return [0,1,2,3].map(i=>list.reduce((s,p,k)=>s+weights[k]*p[i],0))}
function chooseComponent(r,weights){let u=r();for(let i=0;i<weights.length-1;i++){u-=weights[i];if(u<0)return i}return weights.length-1}

const ENS_CAL={
  "chosen": {
    "opt": {
      "k": 0.12,
      "short": 28,
      "shortPrior": 2
    },
    "weights": [
      0.2,
      0.7,
      0,
      0.1
    ],
    "metrics": {
      "n": 325,
      "log4": 0.9355472452051727,
      "brier4": 0.501593719798641,
      "correct": 0.7153846153846154,
      "brier": 0.18278775778685089,
      "log": 0.5397915636916834
    }
  },
  "test": {
    "n": 324,
    "log4": 1.029527281616795,
    "brier4": 0.5418264829882606,
    "correct": 0.7253086419753086,
    "brier": 0.18087477156890386,
    "log": 0.5416124803471094
  },
  "components": [
    {
      "name": "Poisson",
      "metrics": {
        "n": 324,
        "log4": 1.0256640096185519,
        "brier4": 0.5390870470143441,
        "correct": 0.7391975308641975,
        "brier": 0.17919973446643653,
        "log": 0.5377132446277857
      }
    },
    {
      "name": "Brytpunkt",
      "metrics": {
        "n": 324,
        "log4": 1.0300304064372816,
        "brier4": 0.5423110526421626,
        "correct": 0.7268518518518519,
        "brier": 0.18109969730233158,
        "log": 0.5419396563762056
      }
    },
    {
      "name": "Elo",
      "metrics": {
        "n": 324,
        "log4": 1.0469112600419284,
        "brier4": 0.5542485832292365,
        "correct": 0.7021604938271605,
        "brier": 0.1917827123351549,
        "log": 0.5650610194748111
      }
    },
    {
      "name": "Korttidsform",
      "metrics": {
        "n": 324,
        "log4": 1.0372344672825997,
        "brier4": 0.546545895715522,
        "correct": 0.7191358024691358,
        "brier": 0.1840548863595175,
        "log": 0.5502695515134007
      }
    }
  ],
  "trainingSeries": "18270",
  "testSeries": "18271",
  "grid": "18 parameter combinations × 286 weight combinations; training four-outcome log loss",
  "changeOpt": {
    "chance": 0.1,
    "prior": 2,
    "min": 3
  }
};

function currentDataKey(){return JSON.stringify([asOf,teams.map(t=>[t.gp,t.pts,t.gd,t.rank]),games.map(g=>[g.date,g.h,g.a]),recentResults.map(g=>[g.date,g.h,g.a,g.hg,g.ag,g.venue||''])])}
function outcomeTable(s,g){
 const order=g.a===T?[3,2,1,0]:[0,1,2,3],title=tg(g)?'Poäng':'Hemmalagets poäng';
 const rates=order.map(i=>{const n=s.outcomes[g.i][i],p=n/s.n,q=n?s.qual[g.i][i]/n:null;return '<tr><td>'+(3-order.indexOf(i))+' p</td><td class="prob-cell" style="--prob:'+Math.round(p*100)+'%">'+percent1(p)+'</td><td>'+(q===null?'—':percent1(q))+'</td></tr>'});
 return '<table class="outcome-table"><thead><tr><th>'+title+'</th><th>Chans</th><th>Topp 10 vid utfallet</th></tr></thead><tbody>'+rates.join('')+'</tbody></table><small>Trojas chans till topp 10 i simuleringar med det här utfallet.</small>';
}
function openMatch(i){const g=games[i],d=$('matchDialog');if(!g||!d||!current)return;$('matchDialogTitle').textContent=matchLabel(g)+' · '+datefmt(g.date);$('matchDialogBody').innerHTML=outcomeTable(current,g);d.showModal()}
// The server computes wishes for its verified fixture list. In the browser do
// not present a match that has already started as an upcoming wish.
function stockholmMinute(now=new Date()){
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
function upcomingWishGames(fixtures,stamp){
 const day=stamp?.slice(0,10);
 return fixtures.filter(g=>!tg(g)&&!Object.hasOwn(locks,g.i)&&(!stamp||g.date>day||(g.date===day&&/^\d\d:\d\d$/.test(g.time||'')&&g.date+'T'+g.time>stamp))).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||''));
}
function overdueWishGames(fixtures,stamp){
 const end=new Date(Date.parse(stamp+'Z')-135*60000).toISOString().slice(0,16);
 return fixtures.filter(g=>/^\d\d:\d\d$/.test(g.time||'')&&g.date+'T'+g.time<=end);
}
function wishRows(s,stamp=null){
 const eligible=upcomingWishGames(games,stamp),first=eligible[0];if(!first)return {date:null,rows:[]};const date=first.date,base=stats(s,T).top10;
 const rows=eligible.filter(g=>g.date===date).map(g=>{
  const n=s.outcomes[g.i],q=s.qual[g.i],choices=n.map((x,k)=>({k,n:x,p:x/s.n,conditional:x>=50?q[k]/x:null})).filter(x=>x.conditional!==null).sort((a,b)=>b.conditional-a.conditional);
  return choices.length?{i:g.i,best:choices[0],worst:choices.at(-1),delta:choices[0].conditional-base,span:choices[0].conditional-choices.at(-1).conditional}:null;
 }).filter(Boolean).sort((a,b)=>b.delta-a.delta);
 return {date,rows};
}
function wishLabel(g,k){return teams[k<2?g.h:g.a].name+' '+(k===0||k===3?'3 p':'2 p')}
function wishScenarios(s,ensemble=false,n=10000,searchN=1500,context=null){
 const {date,rows}=wishRows(s);if(!rows.length)return {date,rows:[],best:null,worst:null};
 const solve=max=>{
  let fixed=Object.fromEntries(rows.map(r=>[r.i,(max?r.best:r.worst).k]));
  let score=f=>stats(simulate(f,searchN,ensemble,false,context),T).top10;
  // Coordinate search over every available outcome, starting from marginal extremes.
  // This is a local optimization with common random numbers, not an exhaustive proof.
  let value=score(fixed);
  for(const r of rows){let winner=fixed[r.i],best=value;for(let k=0;k<4;k++){if(k===fixed[r.i])continue;let c={...fixed,[r.i]:k},p=score(c);if(max?p>best:p<best){winner=k;best=p}}fixed[r.i]=winner;value=best}
  const result=stats(simulate(fixed,n,ensemble,false,context),T);
  return {fixed,top10:result.top10,mean:result.mean,n};
 };
 return {date,rows,best:solve(true),worst:solve(false)};
}
function renderWishes(s){
 const el=$('wishMini')||$('wishFull');if(!el)return;const stampNow=stockholmMinute(),w=wishRows(s,stampNow),overdue=overdueWishGames(games,stampNow);if(overdue.length){el.textContent='Inväntar verifierade slutresultat för '+overdue.length+' matcher. Önskeresultat räknas om automatiskt när nya matchdata och prognoser publiceras.';return}if(!w.date){el.textContent='Inga kommande övriga matcher.';return}
 const day=new Date(w.date+'T12:00:00+01:00').toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm',weekday:'long',day:'numeric',month:'long'});const list=w.rows;const stamp=updatedAt?new Date(updatedAt).toLocaleString('sv-SE',{timeZone:'Europe/Stockholm',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'reservdata';
 el.innerHTML='<p class="sub">'+day+' · '+list.length+' övriga matcher<br><small>Underlag: '+stamp+' · '+(w.date<stockholmDay()?'Inväntar bekräftade resultat':'Nästa speldag med övriga matcher')+'</small></p>'+(list.length?'<div class="scroll"><table><thead><tr><th>Match</th><th>Önskat utfall</th><th>Topp 10</th><th>Δ</th></tr></thead><tbody>'+list.map(r=>{const g=games[r.i];return '<tr><td class="name">'+name(g)+'</td><td>'+wishLabel(g,r.best.k)+'</td><td>'+percent1(r.best.conditional)+'</td><td>'+(r.delta>0?'+':'')+pp(r.delta)+'</td></tr>'}).join('')+'</tbody></table></div>':'<p>Inga övriga matcher på nästa speldag.</p>');
}
// Experimental expanded model. No claim of historical calibration for team aggregates or external inputs.
const EXT_WEIGHTS={shots:.25,shooting:.25,goalkeeping:.25,specialTeams:.15,market:.20,rest:[0,0],availability:1};
const clampExt=(x,l,h)=>Math.max(l,Math.min(h,x));
function extRest(past,g){
 const last=i=>{const dates=past.filter(x=>x.date<g.date&&(x.h===i||x.a===i)).map(x=>x.date).sort();return dates.length?Math.max(1,Math.min(7,(Date.parse(g.date)-Date.parse(dates.at(-1)))/86400000)):3};
 const load=i=>past.filter(x=>x.date<g.date&&(x.h===i||x.a===i)&&(Date.parse(g.date)-Date.parse(x.date))/86400000<=7).length;
 return [last(g.h),last(g.a),load(g.h),load(g.a)];
}
function extMarket(row,g,ref){
 if(!row||row.market!=='regulation-1x2'||!Array.isArray(row.odds)||row.odds.length!==3||!row.odds.every(x=>Number.isFinite(x)&&x>1&&x<100)||!/^https:\/\//.test(row.source||''))return null;
 const at=Date.parse(row.observedAt),start=Date.parse(g.date+'T'+(g.time||'00:00')+':00'+(new Date(g.date).getUTCMonth()>=3&&new Date(g.date).getUTCMonth()<=9?'+02:00':'+01:00'));
 if(!Number.isFinite(at)||!Number.isFinite(start)||at>=start||start-at>72*3600000)return null;
 // Observations may be externally supplied; never use an entry after its scheduled faceoff.
 const p=row.odds.map(x=>1/x),sum=p.reduce((a,b)=>a+b,0);if(sum<.95||sum>1.3)return null;
 return {p:p.map(x=>x/sum),source:row.source,observedAt:row.observedAt,sourceType:'single snapshot',margin:sum-1};
}
function extAvailability(row,g){
 if(!row||!/^https:\/\//.test(row.source||'')||!row.note)return null;
 const at=Date.parse(row.observedAt),date=Date.parse(g.date);if(!Number.isFinite(at)||!Number.isFinite(date)||at>=date+24*3600000||at<date-7*86400000)return null;
 const keys=['homeAttack','awayAttack','homeDefence','awayDefence'];
 if(!keys.every(k=>Number.isFinite(row[k])&&row[k]>=.7&&row[k]<=1.3))return null;
 return {h:row.homeAttack*row.awayDefence,a:row.awayAttack*row.homeDefence,source:row.source,note:row.note};
}
function buildExtended(data,ratings,teamFactors,external,restCal){
 const ts=data.teams,all=[...data.recentResults,...data.games],valid=teamFactors?.series===data.series&&JSON.stringify(teamFactors.seasonKey)===JSON.stringify(ts.map(t=>[t.gp,t.pts,t.gd]))&&teamFactors.teams?.length===ts.length;
 const rows=valid?teamFactors.teams:null,mean=(k)=>rows.reduce((s,t)=>s+t[k],0)/rows.reduce((s,t)=>s+t.gp,0);
 const total=(k)=>rows.reduce((a,t)=>a+t[k],0);
 const leagueShots=valid?mean('shotsFor'):null,leagueConversion=valid?total('gf')/total('shotsFor'):null,leagueConcede=valid?total('ga')/total('shotsAgainst'):null;
 const special=valid&&rows.every(t=>Number.isFinite(t.powerplayPct)&&Number.isFinite(t.penaltyKillPct)&&t.ppOpportunities>0);
 const ppMean=special?total('ppGoals')/total('ppOpportunities'):null;
 const rating=(t)=>{const sf=(t.shotsFor+8*leagueShots)/(t.gp+8),sa=(t.shotsAgainst+8*leagueShots)/(t.gp+8),sc=(t.gf+250*leagueConversion)/(t.shotsFor+250),gc=(t.ga+250*leagueConcede)/(t.shotsAgainst+250);
  const pp=special?(t.ppGoals+35*ppMean)/(t.ppOpportunities+35):null,pk=special?((1-t.penaltyKillPct/100)*t.gp+8*ppMean)/(t.gp+8):null;
  return {sf:sf/leagueShots,sa:sa/leagueShots,sc:sc/leagueConversion,gc:gc/leagueConcede,pp:pp===null?null:pp/ppMean,pk:pk===null?null:pk/ppMean}
 };
 const strengths=valid?rows.map(rating):null,restW=restCal?.chosen?.w||[0,0];
 const fixtures=data.games.map((g,i)=>{
  const d=strengthDecay(g.date,data.asOf),base=pairRates(ratings[g.h],ratings[g.a],d),h=valid?strengths[g.h]:null,a=valid?strengths[g.a]:null;
  const hBase=(ratings[g.h].baseH+ratings[g.a].baseH)/2,aBase=(ratings[g.h].baseA+ratings[g.a].baseA)/2;
  const extra=(x,y,b,ref)=>{
   if(!x||!y)return {ratio:1,shots:1,efficiency:1,goalkeeping:1,special:1};
   // A conservative blend with the goal model. Decompose shot volume, finishing and goalkeeping.
   const sh=x.sf*y.sa,fin=x.sc,gk=y.gc,shotRate=ref*sh*fin*gk;
   const structural=Math.exp(EXT_WEIGHTS.shots*Math.log(clampExt(sh,.35,2.5))+EXT_WEIGHTS.shooting*Math.log(clampExt(fin,.35,2.5))+EXT_WEIGHTS.goalkeeping*Math.log(clampExt(gk,.35,2.5))-.25*Math.log(clampExt(b/ref,.25,4)));
   const sp=special?Math.pow(clampExt(x.pp*y.pk,.3,3),EXT_WEIGHTS.specialTeams):1;
   return {ratio:clampExt(structural*sp,.65,1.5),shots:sh,efficiency:fin,goalkeeping:gk,special:sp};
  };
  const hr=extra(h,a,base[0],hBase),ar=extra(a,h,base[1],aBase),rest=extRest(all,g);
  const shift=restW[0]*Math.log(rest[0]/rest[1])+restW[1]*(rest[3]-rest[2]);
  const m=external?.market?.find(x=>x.h===g.h&&x.a===g.a&&x.date===g.date),av=external?.availability?.find(x=>x.h===g.h&&x.a===g.a&&x.date===g.date);
  const market=extMarket(m,g,data.asOf),availability=extAvailability(av,g);
  const rateH=hr.ratio*Math.exp(shift)*(availability?.h||1),rateA=ar.ratio*Math.exp(-shift)*(availability?.a||1);
  return {i,h:g.h,a:g.a,date:g.date,rateH,rateA,rest,home:hr,away:ar,market,availability,base};
 });
 return {version:1,weights:{...EXT_WEIGHTS,rest:restW},teamFactors:valid?teamFactors:null,coverage:{shots:valid?ts.length:0,specialTeams:special?ts.length:0,rest:fixtures.length,market:fixtures.filter(g=>g.market).length,availability:fixtures.filter(g=>g.availability).length},fixtures,restCalibration:restCal||null,experimental:true};
}
function extendedParams(base,fixture){
 if(!fixture?.market)return base;
 const w=EXT_WEIGHTS.market,p=base.p,q=fixture.market.p,draw=p[1]+p[2],share=draw?p[1]/draw:.5;
 return {...base,p:[(1-w)*p[0]+w*q[0],(1-w)*p[1]+w*q[1]*share,(1-w)*p[2]+w*q[1]*(1-share),(1-w)*p[3]+w*q[2]]};
}
function stockholmDay(){const p=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const f=Object.fromEntries(p.map(x=>[x.type,x.value]));return f.year+'-'+f.month+'-'+f.day}
// Local test servers can serve the checked-out data. GitHub Pages serves docs/ alone.
function publishedUrl(file){
 const local=typeof location!=='undefined'&&/^https?:$/.test(location.protocol)&&!location.hostname.endsWith('.github.io');
 return (local?'/data/':'https://raw.githubusercontent.com/andyCDN/Troja/main/data/')+file;
}
async function fetchPublished(file,fresh=false){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);
 try{
  const url=publishedUrl(file)+(fresh?'?fresh=1&ts=':'?ts=')+Date.now();
  const r=await fetch(url,{cache:'no-store',signal:c.signal});if(!r.ok)throw Error('HTTP '+r.status);
  return await r.json();
 }finally{clearTimeout(timer)}
}

if (typeof module !== 'undefined') module.exports = {rng, normal};

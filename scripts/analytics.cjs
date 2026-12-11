// Server-side analytics; shares the browser's goal and form model.
const fs=require('node:fs'),crypto=require('node:crypto');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(p,x)=>fs.writeFileSync(p,JSON.stringify(x)+'\n');
const south=read('data/season.json'),north=read('data/north.json');
const historical=['18270','18271'].map(id=>read('data/history-'+id+'.json'));
const old=fs.existsSync('data/analytics.json')?read('data/analytics.json'):null;
const html=fs.readFileSync('index.html','utf8');
const core=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const adaptiveCal=read('data/calibration-v06.json');
const optional=p=>fs.existsSync(p)?read(p):null;
const teamFactors=optional('data/team-factors.json'),externalFactors=optional('data/external-factors.json'),restCal=optional('data/calibration-rest.json');
const inputKey=crypto.createHash('sha256').update(JSON.stringify([south.asOf,south.teams,south.recentResults,south.games,north.teams,north.recentResults,north.games,'analytics-0.6-r2'])).digest('hex');
const reusePromotion=old?.inputKey===inputKey&&old?.promotion?.n===1000000;
const reuseViews=reusePromotion&&old?.simulation?.trajectory&&old?.ensemble?.simulation?.trajectory&&old?.wishes&&old?.matchArchive?.version===1;
const payload=new Function('south','north','historical','old','adaptiveCal','reusePromotion','reuseViews','teamFactors','externalFactors','restCal',core+String.raw`
;acceptData(south);calculateForm();fitCurrent();if(!modern)throw Error('Insufficient verified regulation scores');
const modelVersion='0.5';
const priorGames=8;
function ratingList(data,date){
  const ts=data.teams.map(t=>({...t,rating:t.gd/(t.gp+priorGames)}));
  for(const t of ts){
    const recent=data.recentResults.filter(g=>g.h===t.i||g.a===t.i).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
    let num=0,den=0;
    recent.forEach((g,k)=>{
      const home=g.h===t.i,opp=ts[home?g.a:g.h],margin=home?g.hg-g.ag:g.ag-g.hg;
      const expected=5.6*Math.tanh((t.rating-opp.rating+(home?.45:-.45))/5.6);
      const w=Math.pow(2,-k/formHalfLife);num+=w*Math.max(-5,Math.min(5,margin-expected));den+=w;
    });
    t.formDelta=den?legacyFormWeight*num/den*(recent.length/5):0;
  }
  return ts;
}
function validateSeason(data){
  const ts=data.teams.map(t=>({i:t.i,gp:0,gd:0,pts:0}));
  const past=[], bins=Array.from({length:10},()=>({n:0,p:0,w:0}));
  const metrics={form:{brier:0,log:0,correct:0},noForm:{brier:0,log:0,correct:0},even:{brier:0,log:0,correct:0}};
  const rr=rng(84329),offsets=Array.from({length:128},()=>.45*Math.sqrt(2)*normal(rr));
  let n=0;
  const dates=[...new Set(data.recentResults.map(g=>g.date))].sort();
  for(const date of dates){
    const games=data.recentResults.filter(g=>g.date===date);
    const strength=ratingList({teams:ts,recentResults:past},date);
    for(const g of games){
      // Warm-up excludes early matches; all ratings use only earlier calendar dates.
      if(ts[g.h].gp<5||ts[g.a].gp<5)continue;
      const h=strength[g.h],a=strength[g.a],y=+(g.hg>g.ag);
      const avg=d=>offsets.reduce((sum,z)=>{let p=params(d+z).p;return sum+p[0]+p[1]},0)/offsets.length;
      const x={form:avg(h.rating-a.rating+.45+h.formDelta-a.formDelta),noForm:avg(h.rating-a.rating+.45),even:.5};
      for(const [k,p] of Object.entries(x)){
        const q=Math.max(1e-8,Math.min(1-1e-8,p)),m=metrics[k];
        m.brier+=(p-y)**2;m.log-=y*Math.log(q)+(1-y)*Math.log(1-q);m.correct+=p===.5?.5:+((p>.5)===Boolean(y));
      }
      let b=bins[Math.min(9,Math.floor(x.form*10))];b.n++;b.p+=x.form;b.w+=y;n++;
    }
    for(const g of games){const d=g.hg-g.ag;ts[g.h].gp++;ts[g.a].gp++;ts[g.h].gd+=d;ts[g.a].gd-=d;past.push(g)}
  }
  return {series:data.series,n,metrics,bins};
}
function combineValidation(data){
  const series=data.map(validateSeason),n=series.reduce((a,x)=>a+x.n,0);
  const metrics={};for(const k of ['form','noForm','even']){metrics[k]={};for(const m of ['brier','log','correct'])metrics[k][m]=series.reduce((a,x)=>a+x.metrics[k][m],0)/n}
  const bins=Array.from({length:10},(_,i)=>{let n=0,p=0,w=0;for(const x of series){n+=x.bins[i].n;p+=x.bins[i].p;w+=x.bins[i].w}return {n,p:n?p/n:null,w:n?w/n:null}});
  return {n,metrics,bins,series:series.map(x=>({series:x.series,n:x.n})),target:'Matchvinnare inklusive OT/straffar; inte fyra poängutfall',warmup:5};
}

function fixtureKey(g){return g.h+'-'+g.a}
function stockholmStamp(iso){
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second;
}
function buildMatchArchive(oldArchive,data,base,ens){
 const records={...(oldArchive?.records||{})},at=new Date().toISOString(),stamp=stockholmStamp(at);
 for(const [i,g] of data.games.entries()){
  if(!/^\d\d:\d\d$/.test(g.time||'')||stamp>=g.date+'T'+g.time+':00')continue;
  const key=fixtureKey(g),existing=records[key];
  if(existing?.actual!==null&&existing?.actual!==undefined)continue;
  const same=existing?.date===g.date&&existing?.time===g.time;
  if(same&&Date.parse(existing.at)>=Date.parse(at))continue;
  records[key]={h:g.h,a:g.a,date:g.date,time:g.time,at,sourceAt:data.updatedAt,firstAt:same?existing.firstAt||existing.at:at,modelVersion:'0.5',p:probability(base,i),ensemble:probability(ens,i),actual:null};
 }
 for(const g of data.recentResults){
  const key=fixtureKey(g),r=records[key],reg=regulation(g);
  if(!r||!reg)continue;
  if(r.date!==g.date||r.time!==g.time||stockholmStamp(r.at)>=g.date+'T'+g.time+':00'){delete records[key];continue}
  records[key]={...r,actual:reg[2],score:[g.hg,g.ag]};
 }
 const settled=Object.values(records).filter(r=>Number.isInteger(r.actual));
 const metric=field=>{let log4=0,brier4=0,correct=0;for(const r of settled){const p=r[field],y=r.actual;log4-=Math.log(Math.max(1e-12,p[y]));brier4+=p.reduce((a,x,i)=>a+(x-+(i===y))**2,0);correct+=((p[0]+p[1]>.5)===(y<2))?1:0}let n=settled.length;return {n,log4:n?log4/n:null,brier4:n?brier4/n:null,correct:n?correct/n:null}};
 return {version:1,records,metrics:metric('p'),ensembleMetrics:metric('ensemble')};
}
function buildMatchReport(data,archive,history,stat,version){
 const past=data.recentResults.filter(tg).sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)),g=past.at(-1);if(!g)return null;
 const h=g.h===T,opp=teams[h?g.a:g.h].name,reg=regulation(g),pts=reg?(h?homePts[reg[2]]:3-homePts[reg[2]]):null,gf=h?g.hg:g.ag,ga=h?g.ag:g.hg,t=teams[T],recent=past.slice(-5),recentPoints=recent.map(g=>{const r=regulation(g);return r?g.h===T?homePts[r[2]]:3-homePts[r[2]]:null});
 const prev=[...history].reverse().find(x=>x.modelVersion===version&&x.trojaPlayed===t.gp-1&&stockholmStamp(x.at)<g.date+'T'+g.time+':00');
 const saved=archive.records[fixtureKey(g)],expected=saved&&Number.isInteger(saved.actual)?(h?saved.p:saved.p.slice().reverse()).reduce((a,x,i)=>a+x*homePts[i],0):null;
 const fmt=x=>x.toLocaleString('sv-SE',{maximumFractionDigits:1}),sign=x=>(x>0?'+':'')+fmt(x);
 let text='Troja '+(gf>ga?'vann':'förlorade')+' med '+gf+'–'+ga+' mot '+opp+' ('+(h?'hemma':'borta')+').';
 if(pts!==null)text+=' '+pts+' poäng.';
 if(expected!==null)text+=' Förhandsprognosen var '+fmt(expected)+' förväntade poäng.';
 if(recentPoints.every(x=>x!==null))text+=' '+recentPoints.reduce((a,b)=>a+b,0)+' av '+recent.length*3+' möjliga poäng på de senaste '+recent.length+' matcherna.';
 text+=' Aktuell grundprognos: '+fmt(stat.top10*100)+' % chans till topp 10 och '+fmt(stat.mean)+' slutpoäng.';
 if(prev)text+=' Sedan föregående jämförbara prognos före matchen: '+sign((stat.top10-prev.top10)*100)+' procentenheter för topp 10 och '+sign(stat.mean-prev.mean)+' slutpoäng. Övriga resultat ingår.';
 return {date:g.date,match:fixtureKey(g),title:opp+' '+(h?'hemma':'borta')+' · '+gf+'–'+ga,text,comparable:!!prev};
}

const northT=makeRatings(north,asOf);if(north.recentResults.filter(g=>regulation(g)).length<north.teams.length*5)throw Error('Insufficient northern regulation scores');
function prep(data,ts){
  return {ts,games:data.games.map(g=>({...g,rates:pairRates(ts[g.h],ts[g.a],strengthDecay(g.date,asOf))}))};
}
const S=prep(south,teams),B=prep(north,northT),random=rng(339141);
function regular(region){
  const ts=region.ts,pts=ts.map(t=>t.pts),gd=ts.map(t=>t.gd),noise=ts.map(()=>MODEL.noise*normal(random)),factors=noise.map(x=>Math.exp(x/5.6)),tie=ts.map(()=>random());
  for(const g of region.games){
    const {h,a}=g,{p,m}=goalParams(g.rates[0]*factors[h]/factors[a],g.rates[1]*factors[a]/factors[h]);
    const u=random(),v=random(),k=u<p[0]?0:u<p[0]+p[1]?1:u<p[0]+p[1]+p[2]?2:3;
    let margin=m[k].at(-1)[0];for(const [d,c] of m[k])if(v<=c){margin=d;break}
    pts[h]+=homePts[k];pts[a]+=3-homePts[k];gd[h]+=margin;gd[a]-=margin;
  }
  return ts.map((t,i)=>({i,pts:pts[i],gd:gd[i],tie:tie[i],rating:t,noise:noise[i],strength:Math.log(t.power/100)+noise[i]/2.8,ppg:pts[i]/(2*(ts.length-1))})).sort((a,b)=>b.pts-a.pts||b.gd-a.gd||b.tie-a.tie).map((t,i)=>({...t,rank:i+1}));
}
function duel(a,b,best,neutral=false){
  let x=0,y=0;
  for(let i=0;i<best;i++){
    const home=(best===3?[false,true,true]:[true,false,true,false,true])[i];
    const decay=strengthDecay('2027-03-03',asOf);const p=gameParams(a.rating,b.rating,decay,a.noise-b.noise,home).p;
    if(random()<p[0]+p[1])x++;else y++;
    if(x>best/2)return a;if(y>best/2)return b;
  }
  throw Error('series incomplete');
}
function rankedRound(list,cross=false){
  let a=[...list].sort((a,b)=>cross?(b.ppg-a.ppg||a.rank-b.rank||b.strength-a.strength):(a.rank-b.rank)),wins=[];
  while(a.length)wins.push(duel(a.shift(),a.pop(),5));
  return wins;
}
function playoffs(a,hit){
  const w=[duel(a[6],a[9],3),duel(a[7],a[8],3)].sort((a,b)=>a.rank-b.rank);
  let eight=a.slice(0,6).concat(w);hit(0,eight);
  let four=rankedRound(eight);hit(1,four);return four;
}
const n=1000000,counts=[0,0,0,0,0],regularTop=[0,0,0,0];let totalPoints=0;
for(let i=0;i<(reusePromotion?0:n);i++){
 const a=regular(S).map(t=>({...t,region:'S'})),t=a.find(t=>t.i===T);
 const isTroja=t=>t.region==='S'&&t.i===T;
 totalPoints+=t.pts;regularTop[zone(t.rank-1)]++;if(t.rank>10)continue;
 const hit=(k,arr)=>{if(arr.some(isTroja))counts[k]++};
 const af=playoffs(a,hit);if(!af.some(isTroja))continue;const b=regular(B).map(t=>({...t,region:'N'})),bf=playoffs(b,()=>{});
 // Four best-ranked teams choose opponents among four lower-ranked teams.
 // Approximation: select the weakest available by modeled strength.
 const eight=af.concat(bf).sort((a,b)=>b.ppg-a.ppg||a.rank-b.rank||b.strength-a.strength);
 const top=eight.slice(0,4),bottom=eight.slice(4),semi=[];
 for(const a of top){bottom.sort((a,b)=>a.strength-b.strength);semi.push(duel(a,bottom.shift(),5))}
 hit(2,semi);const finalists=rankedRound(semi,true);hit(3,finalists);
 const winner=rankedRound(finalists,true);hit(4,winner);
}
const base=reuseViews?old.simulation:simulate({},20000),stat=stats(base,T),ensSim=reuseViews?old.ensemble.simulation:simulate({},20000,true);const wishes=reuseViews?old.wishes:wishScenarios(base);const pointRadar=base.cutoffs.map(a=>{a.sort((x,y)=>x-y);return [0.1,0.5,0.9].map(p=>a[Math.floor(p*(a.length-1))])});
const originalTeams=teams,ng=games.find(tg),baseNext=ng?probability(base,ng.i):null;
teams=adaptiveRatings(south,asOf,adaptiveCal.chosen,teams);const alt=simulate({},20000),at=teams[T],altStat=stats(alt,T),altNext=ng?probability(alt,ng.i):null;
const adaptive={n:20000,base:stat,alternative:altStat,baseNext,altNext,next:ng?matchLabel(ng):null,team:{power:at.power,basePower:at.basePower,attack:at.attack,defence:at.defence,baseAttack:at.baseAttack,baseDefence:at.baseDefence,changeAttack:at.changeAttack,changeDefence:at.changeDefence,changeAttackDate:at.changeAttackDate,changeDefenceDate:at.changeDefenceDate},calibration:{chosen:adaptiveCal.chosen,test:adaptiveCal.test,baseline:adaptiveCal.testBaseline},played:south.played};teams=originalTeams;
const dataKey=currentDataKey();
const extContext=buildExtended(south,teams,teamFactors,externalFactors,restCal);
const extSimulation=simulate({},20000,false,true,extContext);
const expanded={context:extContext,simulation:extSimulation,stats:stats(extSimulation,T)};
const matchArchive=buildMatchArchive(old?.matchArchive,south,base,ensSim);
const matchReport=buildMatchReport(south,matchArchive,old?.history||[],stat,modelVersion);
const promotion=reusePromotion?old.promotion:{n,counts,probabilities:counts.map(c=>c/n),qualification:regularTop.slice(0,2).reduce((a,b)=>a+b)/n,assumptions:'Kvartsfinalval approximeras med svagaste tillgängliga motståndare; rankning över serier sker med poäng per match, vid lika approximerat med placering och styrka. Inga interseriedata för relativa styrkor.'};
return {modelVersion,dataKey,expanded,wishes,matchArchive,matchReport,simulation:base,ensemble:{simulation:ensSim,stats:stats(ensSim,T),weights:ENS_CAL.chosen.weights},adaptive,pointRadar,power:teams.map(t=>({name:t.name,power:t.power,attack:t.attack,defence:t.defence})),validation:combineValidation(historical),promotion,snapshot:{at:south.updatedAt,played:south.played,trojaPlayed:south.teams[T].gp,powerRank:teams.slice().sort((a,b)=>b.power-a.power).findIndex(t=>t.i===T)+1,northPlayed:north.recentResults.length,top10:stat.top10,top6:stat.top6,out:stat.out,mean:stat.mean,promotion:promotion.probabilities[4],modelVersion}};
`)(south,north,historical,old,adaptiveCal,reusePromotion,reuseViews,teamFactors,externalFactors,restCal);
const signature=crypto.createHash('sha256').update(JSON.stringify([south.teams,south.recentResults,south.games,north.teams,north.recentResults,north.games,payload.modelVersion,'analytics-0.6'])).digest('hex');
let history=old?.history||[];
if(history.at(-1)?.signature!==signature)history.push({...payload.snapshot,signature});
write('data/analytics.json',{version:1,inputKey,updatedAt:south.updatedAt,modelVersion:payload.modelVersion,dataKey:payload.dataKey,simulation:payload.simulation,ensemble:payload.ensemble,expanded:payload.expanded,wishes:payload.wishes,matchArchive:payload.matchArchive,matchReport:payload.matchReport,validation:payload.validation,promotion:payload.promotion,adaptive:payload.adaptive,pointRadar:payload.pointRadar,power:payload.power,history});
console.log(JSON.stringify({validation:payload.validation,promotion:payload.promotion,snapshot:payload.snapshot,pointRadar:payload.pointRadar,power:payload.power}));

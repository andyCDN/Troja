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
const inputKey=crypto.createHash('sha256').update(JSON.stringify([south.asOf,south.teams,south.recentResults,south.games,north.teams,north.recentResults,north.games,'analytics-0.6-r2'])).digest('hex');
if(old?.inputKey===inputKey&&old?.promotion?.n===1000000&&old.simulation&&old.ensemble?.simulation){write('data/analytics.json',{...old,updatedAt:south.updatedAt});console.log('Unchanged input; reuse verified forecasts');process.exit(0)}
const payload=new Function('south','north','historical','old','adaptiveCal',core+String.raw`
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
for(let i=0;i<n;i++){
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
const base=simulate({},20000),stat=stats(base,T),ensSim=simulate({},20000,true);const pointRadar=base.cutoffs.map(a=>{a.sort((x,y)=>x-y);return [0.1,0.5,0.9].map(p=>a[Math.floor(p*(a.length-1))])});
const originalTeams=teams,ng=games.find(tg),baseNext=ng?probability(base,ng.i):null;
teams=adaptiveRatings(south,asOf,adaptiveCal.chosen,teams);const alt=simulate({},20000),at=teams[T],altStat=stats(alt,T),altNext=ng?probability(alt,ng.i):null;
const adaptive={n:20000,base:stat,alternative:altStat,baseNext,altNext,next:ng?matchLabel(ng):null,team:{power:at.power,basePower:at.basePower,attack:at.attack,defence:at.defence,baseAttack:at.baseAttack,baseDefence:at.baseDefence,changeAttack:at.changeAttack,changeDefence:at.changeDefence,changeAttackDate:at.changeAttackDate,changeDefenceDate:at.changeDefenceDate},calibration:{chosen:adaptiveCal.chosen,test:adaptiveCal.test,baseline:adaptiveCal.testBaseline},played:south.played};teams=originalTeams;
const dataKey=currentDataKey();
return {modelVersion,dataKey,simulation:base,ensemble:{simulation:ensSim,stats:stats(ensSim,T),weights:ENS_CAL.chosen.weights},adaptive,pointRadar,power:teams.map(t=>({name:t.name,power:t.power,attack:t.attack,defence:t.defence})),validation:combineValidation(historical),promotion:{n,counts,probabilities:counts.map(c=>c/n),qualification:regularTop.slice(0,2).reduce((a,b)=>a+b)/n,assumptions:'Kvartsfinalval approximeras med svagaste tillgängliga motståndare; rankning över serier sker med poäng per match, vid lika approximerat med placering och styrka. Inga interseriedata för relativa styrkor. Offensiv och defensiv skattas separat för båda serierna.'},snapshot:{at:south.updatedAt,played:south.played,trojaPlayed:south.teams[T].gp,powerRank:teams.slice().sort((a,b)=>b.power-a.power).findIndex(t=>t.i===T)+1,northPlayed:north.recentResults.length,top10:stat.top10,top6:stat.top6,out:stat.out,mean:stat.mean,promotion:counts[4]/n,modelVersion}};
`)(south,north,historical,old,adaptiveCal);
const signature=crypto.createHash('sha256').update(JSON.stringify([south.teams,south.recentResults,south.games,north.teams,north.recentResults,north.games,payload.modelVersion,'analytics-0.6'])).digest('hex');
let history=old?.history||[];
if(history.at(-1)?.signature!==signature)history.push({...payload.snapshot,signature});
write('data/analytics.json',{version:1,inputKey,updatedAt:south.updatedAt,modelVersion:payload.modelVersion,dataKey:payload.dataKey,simulation:payload.simulation,ensemble:payload.ensemble,validation:payload.validation,promotion:payload.promotion,adaptive:payload.adaptive,pointRadar:payload.pointRadar,power:payload.power,history});
console.log(JSON.stringify({validation:payload.validation,promotion:payload.promotion,snapshot:payload.snapshot,pointRadar:payload.pointRadar,power:payload.power}));

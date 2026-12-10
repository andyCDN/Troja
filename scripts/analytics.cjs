// Server-side analytics; shares the browser's goal and form model.
const fs=require('node:fs'),crypto=require('node:crypto');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(p,x)=>fs.writeFileSync(p,JSON.stringify(x)+'\n');
const south=read('data/season.json'),north=read('data/north.json');
const historical=['18270','18271'].map(id=>read('data/history-'+id+'.json'));
const old=fs.existsSync('data/analytics.json')?read('data/analytics.json'):null;
const html=fs.readFileSync('index.html','utf8');
const core=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const payload=new Function('south','north','historical','old',core+String.raw`
;acceptData(south);calculateForm();
const modelVersion='0.4';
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
    t.formDelta=den?formWeight*num/den*(recent.length/5):0;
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
const northT=ratingList(north,asOf);
function prep(data,ts){
  return {ts,games:data.games.map(g=>({...g,decay:Math.pow(2,-Math.max(0,(Date.parse(g.date)-Date.parse(asOf))/86400000)/formDecayDays)}))};
}
const S=prep(south,teams),B=prep(north,northT),random=rng(339141);
function regular(region){
  const ts=region.ts,pts=ts.map(t=>t.pts),gd=ts.map(t=>t.gd),str=ts.map(t=>t.rating+.45*normal(random)),tie=ts.map(()=>random());
  for(const g of region.games){
    const {h,a}=g,{p,m}=params(str[h]-str[a]+.45+g.decay*(ts[h].formDelta-ts[a].formDelta));
    const u=random(),v=random(),k=u<p[0]?0:u<p[0]+p[1]?1:u<p[0]+p[1]+p[2]?2:3;
    let margin=m[k].at(-1)[0];for(const [d,c] of m[k])if(v<=c){margin=d;break}
    pts[h]+=homePts[k];pts[a]+=3-homePts[k];gd[h]+=margin;gd[a]-=margin;
  }
  return ts.map((t,i)=>({i,pts:pts[i],gd:gd[i],tie:tie[i],strength:str[i]+t.formDelta*Math.pow(2,-Math.max(0,(Date.parse('2027-03-03')-Date.parse(asOf))/86400000)/formDecayDays),ppg:pts[i]/(2*(ts.length-1))})).sort((a,b)=>b.pts-a.pts||b.gd-a.gd||b.tie-a.tie).map((t,i)=>({...t,rank:i+1}));
}
function duel(a,b,best,neutral=false){
  let x=0,y=0;
  for(let i=0;i<best;i++){
    const edge=neutral?0:((best===3?[false,true,true]:[true,false,true,false,true])[i]?.45:-.45);
    const p=params(a.strength-b.strength+edge).p;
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
const n=30000,counts=[0,0,0,0,0],regularTop=[0,0,0,0];let totalPoints=0;
for(let i=0;i<n;i++){
 const a=regular(S).map(t=>({...t,region:'S'})),b=regular(B).map(t=>({...t,region:'N'})),t=a.find(t=>t.i===T);
 const isTroja=t=>t.region==='S'&&t.i===T;
 totalPoints+=t.pts;regularTop[zone(t.rank-1)]++;
 const hit=(k,arr)=>{if(arr.some(isTroja))counts[k]++};
 const af=playoffs(a,hit),bf=playoffs(b,()=>{});
 // Four best-ranked teams choose opponents among four lower-ranked teams.
 // Approximation: select the weakest available by modeled strength.
 const eight=af.concat(bf).sort((a,b)=>b.ppg-a.ppg||a.rank-b.rank||b.strength-a.strength);
 const top=eight.slice(0,4),bottom=eight.slice(4),semi=[];
 for(const a of top){bottom.sort((a,b)=>a.strength-b.strength);semi.push(duel(a,bottom.shift(),5))}
 hit(2,semi);const finalists=rankedRound(semi,true);hit(3,finalists);
 const winner=rankedRound(finalists,true);hit(4,winner);
}
const base=simulate({},20000),stat=stats(base,T);
return {modelVersion,validation:combineValidation(historical),promotion:{n,counts,probabilities:counts.map(c=>c/n),qualification:regularTop.slice(0,2).reduce((a,b)=>a+b)/n,assumptions:'Kvartsfinalval approximeras med svagaste tillgängliga motståndare; rankning över serier sker med poäng per match, vid lika approximerat med placering och styrka. Inga interseriedata för relativa styrkor.'},snapshot:{at:south.updatedAt,played:south.played,northPlayed:north.recentResults.length,top10:stat.top10,top6:stat.top6,out:stat.out,mean:stat.mean,promotion:counts[4]/n,modelVersion}};
`)(south,north,historical,old);
const signature=crypto.createHash('sha256').update(JSON.stringify([south.teams,south.recentResults,south.games,north.teams,north.recentResults,north.games,payload.modelVersion])).digest('hex');
let history=old?.history||[];
if(history.at(-1)?.signature!==signature)history.push({...payload.snapshot,signature});
write('data/analytics.json',{version:1,updatedAt:south.updatedAt,modelVersion:payload.modelVersion,validation:payload.validation,promotion:payload.promotion,history});
console.log(JSON.stringify({validation:payload.validation,promotion:payload.promotion,snapshot:payload.snapshot}));

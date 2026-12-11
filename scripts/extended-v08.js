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

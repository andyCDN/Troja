const {makeRatings, regulation} = require('./model-v05.js');

// Empirical Bayes change-point mixture. Independent offense and defence.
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

module.exports={adaptiveRatings};

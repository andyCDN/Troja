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
// Home multipliers act in opposite directions on the two scoring rates.
// Fit log multipliers with a zero-centred penalty so sparse teams stay near 1.
function updateHome(rows, attack, defence, baseH, baseA, home, prior) {
  const sums = home.map(() => ({margin: 0, expectedH: 0, expectedA: 0}));
  for (const {h, a, hg, ag, w} of rows) {
    sums[h].margin += w * (hg - ag);
    sums[h].expectedH += w * baseH * attack[h] * defence[a];
    sums[h].expectedA += w * baseA * attack[a] * defence[h];
  }
  const penalty = prior * (baseH + baseA);
  sums.forEach(({margin, expectedH, expectedA}, i) => {
    let b = Math.log(home[i]);
    for (let k = 0; k < 4; k++) {
      const x = expectedH * Math.exp(b), y = expectedA * Math.exp(-b);
      const step = (margin - x + y - penalty * b) / (x + y + penalty);
      b = Math.max(-.4, Math.min(.4, b + step));
    }
    home[i] = Math.exp(b);
  });
}

function fitStrength(data, date, opt = MODEL) {
  const n = data.teams.length, day = Date.parse(date), rows = [];
  const ages = Array(n).fill(0);
  const weights = {};
  let hg = 0, ag = 0, total = 0;
  // Match-age observations are supplied in chronological order by the backtest.
  const games = opt.matchHalfLife ? [...data.recentResults].reverse() : data.recentResults;
  for (const g of games) {
    const reg = regulation(g);
    if (!reg) continue;
    const age = opt.matchHalfLife
      ? (ages[g.h]++ + ages[g.a]++) / 2
      : Math.max(0, (day - Date.parse(g.date)) / 86400000);
    const half = opt.matchHalfLife || opt.halfLife;
    const w = Number.isFinite(half) ? 2 ** (-age / half) : 1;
    weights[g.h + '-' + g.a] = w;
    rows.push({h: g.h, a: g.a, hg: reg[0], ag: reg[1], w});
    hg += w * reg[0];
    ag += w * reg[1];
    total += w;
  }
  const baseH = (hg + 12 * 2.9) / (total + 12), baseA = (ag + 12 * 2.6) / (total + 12);
  const prior = opt.prior * (baseH + baseA) / 2;
  const attack = Array(n).fill(1), defence = Array(n).fill(1), home = Array(n).fill(1);
  const clip = x => Math.max(.25, Math.min(3, x));
  for (let iter = 0; iter < 12; iter++) {
    let num = Array(n).fill(prior), den = [...num];
    for (const {h, a, hg, ag, w} of rows) {
      num[h] += w * hg;
      num[a] += w * ag;
      den[h] += w * baseH * defence[a] * home[h];
      den[a] += w * baseA * defence[h] / home[h];
    }
    for (let i = 0; i < n; i++) attack[i] = clip(num[i] / den[i]);
    num = Array(n).fill(prior);
    den = [...num];
    for (const {h, a, hg, ag, w} of rows) {
      num[h] += w * ag;
      num[a] += w * hg;
      den[h] += w * baseA * attack[a] / home[h];
      den[a] += w * baseH * attack[h] * home[h];
    }
    for (let i = 0; i < n; i++) defence[i] = clip(num[i] / den[i]);
    if (opt.homePrior) updateHome(rows, attack, defence, baseH, baseA, home, opt.homePrior);
  }
  return {attack, defence, home, baseH, baseA, weights, n: rows.length};
}
function poisson(l){
 const p=[Math.exp(-l)];
 for(let i=1;i<25;i++)p.push(p[i-1]*l/i);
 return p;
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

module.exports={MODEL,regulation,fitStrength,goalParams,makeRatings,pairRates,strengthDecay};

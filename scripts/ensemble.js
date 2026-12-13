const {MODEL,makeRatings,pairRates,goalParams} = require('./model-v05.js');
const {adaptiveRatings} = require('./adaptive-v06.js');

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

module.exports={makeComponents,componentProb,mixProb};

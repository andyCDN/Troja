'use strict';
function research(train,test,south,north){
 const BASE={days:90,prior:2,home:0,mix:1}, grid=[BASE];
 for(const half of [3,6,10,15])for(const prior of [2,6])for(const home of [0,12,30])for(const mix of [.65,1])grid.push({half,prior,home,mix});
 const cache=new Map();
 function reg(g){const p=[...(g.venue||'').matchAll(/(\d+)\s*-\s*(\d+)/g)];if(p.length<3)return null;const h=p.slice(0,3).reduce((s,x)=>s+Number(x[1]),0),a=p.slice(0,3).reduce((s,x)=>s+Number(x[2]),0);if(h===a&&Math.abs(g.hg-g.ag)===1)return [h,a,g.hg>g.ag?1:2];if(h===g.hg&&a===g.ag&&h!==a)return [h,a,h>a?0:3];return null}
 function fit(data,past,date,opt){let n=data.teams.length,rows=[],ages=Array(n).fill(0),gh=0,ga=0,sw=0;for(let j=past.length-1;j>=0;j--){const g=past[j],v=reg(g);const age=(Date.parse(date)-Date.parse(g.date))/86400000;const k=(ages[g.h]+ages[g.a])/2;ages[g.h]++;ages[g.a]++;if(!v)continue;const w=opt.half?2**(-k/opt.half):opt.days?2**(-Math.max(0,age)/opt.days):1;rows.push({h:g.h,a:g.a,x:v[0],y:v[1],w});gh+=w*v[0];ga+=w*v[1];sw+=w}
 const bh=(gh+12*2.9)/(sw+12),ba=(ga+12*2.6)/(sw+12),prior=opt.prior*(bh+ba)/2;
 const a=Array(n).fill(1),d=Array(n).fill(1),v=Array(n).fill(1);
 const clip=(x,l=.25,u=3)=>Math.max(l,Math.min(u,x));
 for(let it=0;it<12;it++){
 let num=Array(n).fill(prior),den=Array(n).fill(prior);
 for(const g of rows){let {h,a:t,w,x,y}=g;num[h]+=w*x;num[t]+=w*y;den[h]+=w*bh*d[t]*v[h];den[t]+=w*ba*d[h]/v[h]}
 for(let i=0;i<n;i++)a[i]=clip(num[i]/den[i]);
 num=Array(n).fill(prior);den=Array(n).fill(prior);
 for(const g of rows){let {h,a:t,w,x,y}=g;num[h]+=w*y;num[t]+=w*x;den[h]+=w*ba*a[t]/v[h];den[t]+=w*bh*a[h]*v[h]}
 for(let i=0;i<n;i++)d[i]=clip(num[i]/den[i]);
 if(opt.home){const z=Array(n).fill(0),u=Array(n).fill(0),q=Array(n).fill(0);for(const g of rows){let {h,a:t,w,x,y}=g;z[h]+=w*(x-y);u[h]+=w*bh*a[h]*d[t];q[h]+=w*ba*a[t]*d[h]}
 for(let i=0;i<n;i++){let b=Math.log(v[i]);for(let k=0;k<4;k++){const x=u[i]*Math.exp(b),y=q[i]*Math.exp(-b),pen=opt.home*(bh+ba);b=clip(b+(z[i]-x+y-pen*b)/(x+y+pen),-.4,.4)}v[i]=Math.exp(b)}}
 }return {a,d,v,bh,ba}}
 function blend(f,s,m){if(m===1)return f;let b=(x,y)=>x.map((v,i)=>y[i]*(v/y[i])**m);return {...f,a:b(f.a,s.a),d:b(f.d,s.d)}}
 function predict(f,h,a){return probs(f.bh*f.a[h]*f.d[a]*f.v[h],f.ba*f.a[a]*f.d[h]/f.v[h])}
 function probs(lh,la){let h=Math.max(1,Math.min(80,Math.round(lh*10))),a=Math.max(1,Math.min(80,Math.round(la*10))),key=h*100+a;if(cache.has(key))return cache.get(key);lh=h/10;la=a/10;let x=[Math.exp(-lh)],y=[Math.exp(-la)],p=[0,0,0,0];for(let j=1;j<25;j++){x.push(x[j-1]*lh/j);y.push(y[j-1]*la/j)}for(let i=0;i<25;i++)for(let j=0;j<25;j++){let v=x[i]*y[j];if(i>j)p[0]+=v;else if(i<j)p[3]+=v;else {p[1]+=v*lh/(lh+la);p[2]+=v*la/(lh+la)}}let sum=p.reduce((a,b)=>a+b,0);p=p.map(x=>x/sum);cache.set(key,p);return p}
 function validate(data,opts){const games=data.recentResults.slice().sort((a,b)=>a.date.localeCompare(b.date)||String(a.time).localeCompare(String(b.time))),dates=[...new Set(games.map(g=>g.date))],past=[],gp=Array(data.teams.length).fill(0),scores=opts.map(()=>({n:0,log:0,brier:0,mae:0,wins:0,bins:Array.from({length:10},()=>({n:0,p:0,y:0}))}));
 for(const date of dates){const today=games.filter(g=>g.date===date),eligible=today.filter(g=>gp[g.h]>=5&&gp[g.a]>=5&&reg(g));if(eligible.length){for(let i=0;i<opts.length;i++){const opt=opts[i],fast=fit(data,past,date,opt),f=opt.mix===1?fast:blend(fast,fit(data,past,date,{days:90,prior:opt.prior,home:opt.home}),opt.mix),s=scores[i];for(const g of eligible){const p=predict(f,g.h,g.a),y=reg(g)[2],w=p[0]+p[1];s.n++;s.log-=Math.log(Math.max(1e-12,p[y]));s.brier+=p.reduce((sum,z,k)=>sum+(z-+(k===y))**2,0);s.mae+=Math.abs(p.reduce((sum,z,k)=>sum+z*(3-k),0)-(3-y));s.wins+=+((w>=.5)===(y<2));const bin=s.bins[Math.min(9,Math.floor(w*10))];bin.n++;bin.p+=w;bin.y+=+(y<2)}}}
 for(const g of today){past.push(g);gp[g.h]++;gp[g.a]++}}
 return scores.map((s,i)=>({params:opts[i],n:s.n,log:s.log/s.n,brier:s.brier/s.n,mae:s.mae/s.n,accuracy:s.wins/s.n,bins:s.bins.map(b=>({n:b.n,forecast:b.n?b.p/b.n:null,actual:b.n?b.y/b.n:null}))}))}
 const ranked=validate(train,grid).sort((a,b)=>a.log-b.log),best=ranked.find(x=>x.params.half),homeBest=ranked.find(x=>x.params.half&&x.params.home),opts=[BASE,best.params,homeBest.params];
 const held=[{series:test.series,season:"2025/26",scores:validate(test,opts)},{series:south.series,season:"2026/27",scores:validate(south,opts)},{series:north.series,season:"2026/27",scores:validate(north,opts)}];
 const pass=held.every(r=>r.scores[1].log<r.scores[0].log&&r.scores[1].brier<=r.scores[0].brier);
 const lastDate=south.asOf||south.recentResults.map(g=>g.date).sort().at(-1),past=south.recentResults.slice().sort((a,b)=>a.date.localeCompare(b.date)||String(a.time).localeCompare(String(b.time)));
 const fast=fit(south,past,lastDate,best.params),slow=fit(south,past,lastDate,{days:90,prior:best.params.prior,home:best.params.home}),f=blend(fast,slow,best.params.mix),individual=fit(south,past,lastDate,homeBest.params),base=fit(south,past,lastDate,BASE);
 const g=south.games.filter(g=>g.h===10||g.a===10).sort((a,b)=>a.date.localeCompare(b.date))[0];
 const orient=(p)=>g.h===10?p:p.slice().reverse();
 const next=g?{date:g.date,home:g.h,away:g.a,base:orient(predict(base,g.h,g.a)),candidate:orient(predict(f,g.h,g.a)),teamHome:orient(predict(individual,g.h,g.a))}:null;
 const byTeam=south.teams.map((t,i)=>({i,attack:f.a[i],defence:f.d[i],power:100*f.a[i]/f.d[i],slowPower:100*slow.a[i]/slow.d[i],homeFactor:individual.v[i]}));
 if(held.some(x=>x.scores.some(s=>!Number.isFinite(s.log)||s.n<1))||byTeam.some(x=>!Number.isFinite(x.homeFactor)))throw Error("Invalid result");
 if(next&&[next.base,next.candidate,next.teamHome].some(p=>Math.abs(p.reduce((a,b)=>a+b,0)-1)>1e-8))throw Error("Probabilities not normalized");
 return {version:1,asOf:lastDate,training:{series:train.series,season:"2025/26",grid:ranked.length,base:ranked.find(x=>!x.params.half),best,homeBest},held,pass,next,byTeam,method:"Day-batched walk-forward; five prior matches each; regulation scores only; four point outcomes; match age averaged across participating teams; shrinkage on home log-rate; no current-season tuning."};
}
const fs=require('node:fs');const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));const result=research(read('data/history-18270.json'),read('data/history-18271.json'),read('data/season.json'),read('data/north.json'));fs.writeFileSync('data/model-research.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({training:result.training.best.params,held:result.held.map(r=>({series:r.series,n:r.scores[0].n,log:r.scores.map(s=>s.log)})),pass:result.pass}));

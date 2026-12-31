/*
 * АРХИВ И СПРАВКА ДЛЯ СТРАНИЦЫ — собирает один раз и проверяет (--verify) два неизменяемых файла:
 *   docs/market-archive-v1.json — недельные точки с мая 2018 по 14.07.2026: цена, балл рынка по нынешним правилам, средние за 200
 *     недель и 200 дней, средняя цена покупки;
 *   docs/score-reference-v1.mjs — что бывало дальше: чем кончалось улучшение балла ниже нуля и как часто цена росла за 90 дней.
 * Баллы семей — реконструкция backtest/out/timeline.json (на каждую дату только данные до неё), правила — ревизия 4: «бирж» в
 * спросе нет, тренд не ниже −1. MVRV — backtest/data/coinmetrics_deep.json. Дни с 19.07.2026 — затравка score-days-seed-v1.json до
 * 31.12.2026. В тестах сборка не запускается: исходные ряды весят 11 МБ.
 */
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { SCORE_FAMILIES, SCORE_NAMES, blockScore, decodeScore, marketScore } from "../docs/score-line-v1.mjs";
const at=p=>new URL(`../${p}`,import.meta.url),J=p=>JSON.parse(readFileSync(at(p),"utf8")),DAY=864e5,num=s=>Math.floor(Date.parse(s+"T00:00:00Z")/DAY),key=d=>new Date(d*DAY).toISOString().slice(0,10),fin=Number.isFinite;
const T=J("backtest/out/timeline.json"),seed=J("scripts/score-days-seed-v1.json"),cm=J("backtest/data/coinmetrics_deep.json").CapMVRVCur,mvrv=new Map(cm.map(p=>Array.isArray(p)?[Math.floor(p[0]/DAY),p[1]]:[Math.floor(p.t/DAY),p.v]));
const total=f=>marketScore(Object.fromEntries(Object.keys(SCORE_FAMILIES).map(b=>[b,blockScore(b,k=>f[k])])));
const days=new Map();for(const r of T){const f={...r.families};if(fin(f.trend))f.trend=Math.max(f.trend,-1);days.set(num(r.date),{p:r.price,s:total(f)})}
const end=num("2026-07-14"),START=[...days].filter(([,x])=>fin(x.s)).map(([d])=>d).sort((a,b)=>a-b)[0];
// Средние — по всем дням ряда цены, поэтому и у 2018 года они настоящие.
const all=[...days.keys()].sort((a,b)=>a-b),pos=new Map(all.map((d,i)=>[d,i])),sum=[0];for(const d of all)sum.push(sum.at(-1)+days.get(d).p);
const mean=(d,k)=>{const i=pos.get(d);return i+1>=k?Math.round((sum[i+1]-sum[i+1-k])/k):null},cost=d=>{const v=[];for(let q=d-3;q<=d+3;q++)if(mvrv.has(q)&&days.has(q))v.push(days.get(q).p/mvrv.get(q));v.sort((a,b)=>a-b);return v.length?Math.round(v[v.length>>1]):null};
const weekly=[];for(let d=end;d>=START;d-=7)weekly.unshift(d);
const archive={from:key(weekly[0]),to:key(end),step_days:7,price:weekly.map(d=>Math.round(days.get(d).p)),score:weekly.map(d=>Math.round(days.get(d).s*10)/10),ma_200w:weekly.map(d=>mean(d,1400)),ma_200d:weekly.map(d=>mean(d,200)),cost:weekly.map(cost)};
for(const k of ["price","score","ma_200w","ma_200d","cost"])assert.ok(archive[k].every(fin)&&archive[k].length===weekly.length,k);

// ОДИН РЯД: архив, затем затравка. Сутки между ними (15–18.07.2026) — последнее известное значение.
const line=[];{const f0=num(seed.from),live=new Map(seed.price.map((p,i)=>{const f=Object.fromEntries(SCORE_NAMES.map(k=>[k,decodeScore(seed.fam[k][i])]));return[f0+i,{p,s:total(f)}]}));let last=null;
  for(let d=START;d<f0+seed.price.length;d++){const x=d>=f0?live.get(d):d<=end?days.get(d):null;if(x&&fin(x.p)&&fin(x.s))last=x;line.push({d,...last})}}
const n=line.length,m=line.map((_,i)=>{const w=line.slice(Math.max(0,i-6),i+1);return w.reduce((a,x)=>a+x.s,0)/w.length}),LAG=28,i0=LAG+6;
// ЧЕТВЕРТИ: 0 — ниже нуля и лучше, чем 28 дней назад, 1 — выше нуля и лучше, 2 — выше нуля и хуже, 3 — ниже нуля и хуже. Смена
// засчитана, если новая четверть держится семь дней подряд.
const q=m.map((v,i)=>i<i0?null:v>=0?(v-m[i-LAG]>=0?1:2):(v-m[i-LAG]>=0?0:3)),E=[];
{let c=q[i0],b=i0;for(let i=i0;i<=n-7;i++)if(q[i]!==c&&q.slice(i,i+7).every(x=>x===q[i])){E.push([c,b]);c=q[i];b=i}E.push([c,b])}
const next=[0,0,0,0];for(let k=0;k+1<E.length;k++)if(E[k][0]===0)next[E[k+1][0]]++;
const H=90,rise=sel=>{const x=[];for(let i=30;i+H<n;i++)if(sel(i))x.push(line[i+H].p>line[i].p);return{days:x.length,up:Math.round(100*x.filter(Boolean).length/x.length)}};
const runs=sel=>{let k=0,last=-1e9;for(let i=30;i+H<n;i++)if(sel(i)){if(i-last>H)k++;last=i}return k};
const LV=[[20,null],[0,20],[-20,0],[-30,-20],[null,-30]],levels=LV.map(([lo,hi])=>{const sel=i=>(lo===null||line[i].s>lo)&&(hi===null||line[i].s<=hi);return{above:lo,upto:hi,...rise(sel),episodes:runs(sel)}});
const ref={computed_at:key(line.at(-1).d),since:key(START),horizon_days:H,improving:{total:next.reduce((a,x)=>a+x,0),fell:next[3],crossed:next[1]+next[2],smooth_days:7,lag_days:LAG,hold_days:7,up_pct:rise(i=>q[i]===0).up},levels,levels_from:key(line[30].d),levels_to:key(line[n-1-H].d),all:rise(()=>true).up};
const mod=`/*
 * ЧТО БЫВАЛО ДАЛЬШЕ — неизменяемая справка по баллу рынка: решение её не читает, страница показывает как есть. Собрана
 * scripts/score-history-build.mjs, правила — ревизия 4. На истории, по которой правила и калибровались; отдельных эпизодов мало.
 * improving — балл ниже нуля, но лучше, чем 28 дней назад (среднее за неделю): fell — снова пошёл вниз, crossed — поднялся выше нуля.
 * levels — в каком проценте дней с levels_from по levels_to цена через 90 дней была выше; above < балл ≤ upto. Архив — по правилам ревизии 4, кроме
 * сети и оценки: их баллы посчитаны прежней формулой, общий балл от этого сдвигается не больше чем на 6 пунктов.
 */
export const SCORE_REFERENCE_V1=Object.freeze(${JSON.stringify(ref,null,1).replace(/"(\w+)":/g,"$1:")});
`;
const A="docs/market-archive-v1.json",R="docs/score-reference-v1.mjs",text=JSON.stringify(archive);
if(process.argv.includes("--verify")){assert.equal(readFileSync(at(A),"utf8"),text,A);assert.equal(readFileSync(at(R),"utf8"),mod,R);console.log("score-history-build: архив и справка воспроизводятся OK")}
else{writeFileSync(at(A),text);writeFileSync(at(R),mod);console.log(JSON.stringify(ref));console.log("архив",archive.from,archive.to,archive.price.length,"точек",text.length,"байт")}

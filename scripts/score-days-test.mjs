/*
 * ИСТОРИЯ БАЛЛОВ СТРАНИЦЫ: сутки дописываются один раз и только после фикса, пропуски остаются пустыми, предел держится, битый ряд
 * заменяется затравкой, балл рынка собран так же, как его собирает правило, линии цены видят только закрытые дни.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCORE_FAMILIES, SCORE_NAMES, blockScore, decodeScore, encodeScore, factRowV1, marketScore } from "../docs/score-line-v1.mjs";
import { MODEL_POLICY_V1 } from "../docs/model-policy-v1.mjs";
import { POLICY_V3_CANDIDATE, blockScoresV1Port } from "../docs/policy-v3-candidate.mjs";
import { SCORE_REFERENCE_V1 } from "../docs/score-reference-v1.mjs";
import { FACT_DAYS, SCORE_DAYS_MAX, priceLinesV1, scoreDaysOkV1, scoreDaysV1 } from "./score-days-v1.mjs";
import { OPTIONAL_FIELD_MAX_BYTES, jsonBytesV1, optionalFieldProblemsV1 } from "./public-snapshot-contract.mjs";
const J=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")),DAY=864e5,eq=(a,b,m="не равно")=>assert.deepEqual(a,b,`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`.slice(0,600)),T=s=>Date.parse(s),seed=J("./score-days-seed-v1.json"),archive=J("../docs/market-archive-v1.json");

// Знаки семей: туда и обратно, чужое — прочерк.
for(let v=-2;v<=2;v+=.5)eq(decodeScore(encodeScore(v)),v+0);for(const bad of [null,undefined,NaN,2.5,.3,"1"])eq(encodeScore(bad),"-");for(const bad of ["-","j","",null,"ab"])eq(decodeScore(bad),null);
// Семьи и веса — те же, что у правила: блоки сверяются с движком на всех сочетаниях по одной семье.
{
  const mute=POLICY_V3_CANDIDATE.scoring.non_voting_families,full={macro:{liquidity:.5,conditions:-1,stress:0},demand:{etf:-2,stablecoins:-1.5,exchange_supply:2,institutional:1},cycle:{valuation:1,network:-.5,activity:.5,miners:-1,trend:-1}};
  const same=f=>{const own=Object.fromEntries(Object.keys(SCORE_FAMILIES).map(b=>[b,blockScore(b,k=>f[b][k])])),eng=blockScoresV1Port(f,mute);for(const b of Object.keys(own))assert.ok(own[b]===eng[b]||Math.abs(own[b]-eng[b])<1e-9,`${b}: ${own[b]} против ${eng[b]}`);return own};
  same(full);for(const b of Object.keys(SCORE_FAMILIES))for(const k of SCORE_FAMILIES[b])for(const v of [-2,-.5,0,1.5,2,null])same({...full,[b]:{...full[b],[k]:v}});
  const b=same(full);eq(Object.values(SCORE_FAMILIES).flat(),[...SCORE_NAMES]);assert.ok(Math.abs(marketScore(b)-(b.macro*30+b.demand*40+b.cycle*30)/100)<1e-9);eq(Object.keys(SCORE_FAMILIES).reduce((a,x)=>a+MODEL_POLICY_V1.blocks[x].strategicWeight,0),100,"веса направлений в сумме 100");eq(marketScore({macro:0,demand:null,cycle:0}),null,"без направления общего балла нет");
}
// Дописывание: до часа фикса — нет, после — один раз, запись дня не переписывается.
const live={families:{macro:{liquidity:.5,conditions:-.5,stress:0},demand:{etf:-.5,stablecoins:-1.5,exchange_supply:0,institutional:-1},cycle:{valuation:0,network:0,activity:-.5,miners:-1,trend:-1}},mvrv_percentile:2.8,mvrv_percentile_deep:13.8};
const metrics=[{id:"liquidity_regime",delta:"4н 0.5% · 13н 1.5%"},{id:"financial_conditions",delta:"TIPS -3 б.п. · USD 1.0%"},{id:"system_stress",delta:"HY 0 б.п. · VIX/VIX3M 0.84"},{id:"etf_regime",delta:"5д 7 тыс. BTC · 20д -33 тыс. BTC"},{id:"stablecoin_regime",delta:"30д -0.3% · 90д -8.0%"},{id:"network_activity",delta:"адреса 3.3% · tx -10.9%"},{id:"miner_regime",delta:"revenue/hash 30д -25.2%"}],ruleFacts={network:{score:0,hashrate_pct:-.7},trend:{score:-1,to_200d_pct:-26.7},institutional:{managers_4w_pp:-2.7}};
const facts=[[.5],[-3,1],[0],[-33000],[-.3],[-2.7],[2.8,13.8],[-.7],[3.3,-10.9],[-25.2],[-26.7]],call=(now,o={})=>scoreDaysV1({previous:null,seed:null,live,metrics,ruleFacts,price:51234.6,now:T(now),...o});
eq(factRowV1({metrics,live,ruleFacts}),facts);eq(factRowV1({}),Array(11).fill(null));eq(factRowV1({metrics:[{id:"etf_regime",delta:"5д 0 BTC · 20д -850 BTC"}]})[3],[-850]);eq(factRowV1({metrics:[{id:"etf_regime",delta:"20д 1.2 млн BTC"}]})[3],[1200000]);
eq(call("2027-01-05T05:59:00Z"),null,"до фикса ряд не начинается");
const a=call("2027-01-05T06:01:00Z");eq([a.from,a.price,a.fam.etf+a.fam.trend+a.fam.liquidity,a.facts],["2027-01-05",[51235],"dcf",[facts]]);
eq(call("2027-01-05T23:00:00Z",{previous:a,price:60000}),a,"запись дня не переписывается");eq(call("2027-01-06T05:00:00Z",{previous:a}),a,"до фикса новых суток нет");
const b=call("2027-01-08T07:00:00Z",{previous:a,price:60000});eq([b.price,b.fam.etf,b.facts.map(x=>x&&x[0])],[[51235,null,null,60000],"d--d",[[.5],null,null,[.5]]],"сутки без фикса пусты");eq(a.price.length,1,"прошлый ряд не изменён");
for(const o of [{live:null},{price:null},{live:{}}])eq(call("2027-01-06T07:00:00Z",{previous:a,...o}),a,"нет входов — ряд прежний");
// Битый прошлый ряд — затравка; она же — при первом такте выпуска. Чужая затравка — новый ряд.
for(const bad of [{},{...a,price:[1,2]},{...a,fam:{...a.fam,etf:"z"}},{...a,from:"вчера"},{...a,facts:[[1]]},{...a,facts:"x"},"x"]){eq(scoreDaysOkV1(bad),false);eq(call("2027-01-06T07:00:00Z",{previous:bad,seed:a}).price,[51235,51235])}
eq(call("2027-01-06T07:00:00Z",{previous:{},seed:{}}).price,[51235]);
// Накопленный ряд главнее затравки: иначе всё, что после неё, терялось бы каждый такт. Ряд из будущего негоден.
{const mine={...a,price:a.price.map(()=>777)};eq(call("2027-01-06T07:00:00Z",{previous:mine,seed:a}).price,[777,51235]);eq(call("2027-01-06T07:00:00Z",{previous:{...mine,from:"2027-03-01"},seed:a}).price,[51235,51235])}
// Предел поля держит самый тяжёлый ряд: 400 суток, шестизначные цены, длинные измерения.
{const n=SCORE_DAYS_MAX,big={from:"2026-01-01",price:Array(n).fill(123456),fam:Object.fromEntries(SCORE_NAMES.map(k=>[k,"a".repeat(n)])),facts:Array(33).fill([[-10.5],[-120,-10.5],[-120],[-120000],[-10.5],[-10.5],[-10.5,-10.5],[-10.5],[-10.5,-10.5],[-100.5],[-100.5]])};eq(optionalFieldProblemsV1("score_days",big),[])}
// Предел длины и строк facts, разрыв длиннее предела, вес поля на пределе.
{
  let s=a;const day=i=>new Date(T("2027-01-05T06:30:00Z")+i*DAY).toISOString();for(let i=1;i<=SCORE_DAYS_MAX+20;i++)s=call(day(i),{previous:s,price:123456});
  eq([s.price.length,s.fam.etf.length,s.facts.length,s.from],[SCORE_DAYS_MAX,SCORE_DAYS_MAX,FACT_DAYS,day(21).slice(0,10)]);eq(optionalFieldProblemsV1("score_days",s),[]);assert.ok(jsonBytesV1(s)<OPTIONAL_FIELD_MAX_BYTES.score_days,`вес на пределе ${jsonBytesV1(s)}`);
  eq(call(day(SCORE_DAYS_MAX*3),{previous:s}).price,[51235],"разрыв длиннее предела — ряд заново");
  const L=priceLinesV1({days:s,priceDaily:Array.from({length:2400},(_,i)=>({t:T("2022-01-01T00:00:00Z")+i*DAY,v:123456.7})),mvrv:Array.from({length:2400},(_,i)=>({t:T("2022-01-01T00:00:00Z")+i*DAY,v:1.01})),now:T(day(SCORE_DAYS_MAX+20))});eq(optionalFieldProblemsV1("price_lines",L),[]);assert.ok(L.cost.length===SCORE_DAYS_MAX&&jsonBytesV1({...L,ma_200w:L.ma_200w.map(()=>123456)})<OPTIONAL_FIELD_MAX_BYTES.price_lines,"вес линий на пределе");
}
// Линии: сутки d видят закрытие d−1, незакрытый день не участвует, MVRV с опозданием — вчерашнее отношение.
{
  const t0=T("2026-01-01T00:00:00Z"),px=Array.from({length:260},(_,i)=>({t:t0+i*DAY,v:1000+i})),end=t0+259*DAY,days={from:new Date(end-DAY).toISOString().slice(0,10),price:[1,1,1]},L=priceLinesV1({days,priceDaily:[...px,{t:end+DAY,v:9e6}],mvrv:px.slice(0,-1).map(p=>({t:p.t,v:2})),now:end+DAY+7*36e5});
  const mean=i=>Math.round(px.slice(i-199,i+1).reduce((s,p)=>s+p.v,0)/200);eq(L,{from:days.from,ma_200w:[null,null,null],ma_200d:[mean(257),mean(258),mean(259)],cost:[Math.round(1257/2),Math.round(1258/2),Math.round(1258/2)]});
  eq(priceLinesV1({days,priceDaily:px,mvrv:px.slice(0,-4).map(p=>({t:p.t,v:2})),now:end+DAY+7*36e5}).cost,[Math.round(1255/2),Math.round(1255/2),null],"MVRV старше трёх суток не годится");
  eq([priceLinesV1({days:null}),priceLinesV1({days,priceDaily:px.slice(0,50),now:end})],[null,null]);for(const x of [{},{from:"x"},{...L,cost:[1]},{...L,cost:[0,1,1]},[]])assert.ok(optionalFieldProblemsV1("price_lines",x).length>0);assert.ok(optionalFieldProblemsV1("score_days",{...a,price:[]}).length>0);
}
// Затравка и архив: целые, без пропусков, встык.
assert.ok(scoreDaysOkV1(seed)&&seed.from==="2026-07-19"&&seed.price.length>=166&&seed.price.every(Boolean));assert.ok(!Object.values(seed.fam).join("").includes("-"),"в затравке нет суток без данных");
{const n=archive.price.length,gap=(T(seed.from)-T(archive.to))/DAY;eq([archive.from,archive.to,archive.step_days],["2018-05-08","2026-07-14",7]);assert.ok(["score","ma_200w","ma_200d","cost"].every(k=>archive[k].length===n)&&(T(archive.to)-T(archive.from))/DAY===7*(n-1)&&gap>0&&gap<=7,"архив и затравка стыкуются");assert.ok(archive.score.every(v=>Math.abs(v)<=100))}
{const R=SCORE_REFERENCE_V1;eq(R.improving.fell+R.improving.crossed,R.improving.total);assert.ok(R.levels.every((x,i)=>x.up>=0&&x.up<=100&&(i===0?x.upto===null:x.upto===R.levels[i-1].above))&&R.levels.at(-1).above===null,"уровни идут встык")}
console.log("score-days-test: ряд, пропуски, пределы, линии, затравка и справка OK");

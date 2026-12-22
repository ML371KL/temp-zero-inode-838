/*
 * ПОЛЯ ДЛЯ СТРАНИЦЫ: путь доли, график цикла и числа правила (page-fields-v1.mjs). Главная проверка — путь доли шаг в шаг совпадает с боевым
 * движком, который прошёл бы те же сутки на продлённых рядах: путь собран из функций движка отдельно, и порядок шагов обязан
 * остаться его порядком.
 */
import assert from "node:assert/strict";
import { evaluateShadowVariantsV1, evaluateV3Inputs, blockScoresV1Port, POLICY_V3_CANDIDATE } from "../docs/policy-v3-candidate.mjs";
import { cycleChartV1, ruleFactsV1, targetPathV1, TARGET_PATH_BAND_PCT, CYCLE_CHART } from "./page-fields-v1.mjs";
import { floorExitProjectionV1, mvrvFixesV1 } from "./outlook-v1.mjs";
import { optionalFieldProblemsV1 } from "./public-snapshot-contract.mjs";

const DAY=864e5,iso=t=>new Date(t).toISOString();let checks=0;const eq=(a,b,m)=>{checks++;assert.deepEqual(a,b,m)},ok=(x,m)=>{checks++;assert.ok(x,m)};
// Ряды: средняя цена покупки сползает на 0,31 % в сутки, MVRV в истории размазан, последнее значение — около порога «дёшево».
const N=2200,end=Date.parse("2026-12-21T00:00:00Z"),T=i=>end-(N-1-i)*DAY,R=i=>60000*Math.exp(-.0031*Math.max(0,i-(N-60))),M=i=>i===N-1?.9:(i<N-1461?.84:.88)+((i*7919)%N)/N*1.2;
const deep=Array.from({length:N},(_,i)=>({t:T(i),v:M(i)})),mvrv=deep.slice(-1461),priceDaily=Array.from({length:N},(_,i)=>({t:T(i),v:M(i)*R(i)})),last=priceDaily.at(-1).v,fixAt=Date.parse("2026-12-22T06:10:00Z"),nextFix="2026-12-23T06:00:00.000Z";
const FAM={macro:{liquidity:.5,conditions:-.5,stress:.5},demand:{etf:-2,stablecoins:-1.5,exchange_supply:0,institutional:0},cycle:{valuation:1,network:0,activity:-.5,miners:-1,trend:-1}},with_=(o={})=>Object.fromEntries(Object.entries(FAM).map(([b,f])=>[b,{...f,...o[b]}]));
const calcOf=fam=>({families:fam,critical_ok:true,valuation:{deep_window_used:true}});
const viewOf=(o={})=>({state:"defensive",target_pct:40,fix_at:iso(fixAt),next_fix_at:nextFix,pending:null,floor:{closes:0},capitulation:{active:true,clear_fixes:0},...o});
// Движок с тем же состоянием проходит сутки за сутками; ряды продлеваются ценой на месте, прочие баллы держатся.
function engine(price,view,fam,days){
  const walk=mvrvFixesV1({mvrv,mvrvDeep:deep,priceDaily,price,nextFixAt:view.next_fix_at,maxDays:days});let st={v:1,v3:{s:view.state,p:view.pending?.candidate??null,n:view.pending?.fixes??0,d:Math.floor(Date.parse(view.fix_at)/DAY),at:view.fix_at,tg:view.target_pct,fl:view.floor.closes,cf:view.capitulation.active?1:0,cx:view.capitulation.clear_fixes,ov:[],c:view.state,in:null},dc:null,fh:null,nc:null},shown=[view.target_pct,view.state];const out=[],r0=R(N-1),drift=Math.exp(-.0031);
  // Тренд, сеть и биржи движок считает по рядам: здесь они подобраны под нужный балл.
  const flat=(v,k)=>Array.from({length:1500},(_,i)=>({t:end+k*DAY-(1499-i)*DAY,v}));
  for(let k=0;k<days;k++){
    const now=Date.parse(view.next_fix_at)+k*DAY+6e5,today=Math.floor(now/DAY)*DAY,md=deep.slice();for(let t=end+DAY,i=1;t<today;t+=DAY,i++)md.push({t,v:price/(r0*drift**i)});
    const lag=(today-end)/DAY-1,trend={"-1":flat(100,lag).map((p,i)=>({...p,v:i<300?60:i===1499?90:100})),"2":flat(100,lag).map((p,i)=>({...p,v:i===1499?130:100}))}[fam.cycle.trend];
    const r=evaluateShadowVariantsV1({now,state:st,inputs:{v1:{state:view.state,candidate:view.state,critical_ok:true,mvrv_percentile:walk.fixes[k].percentile},families:fam,series:{hashrate:flat(1e21,lag),difficulty:flat(1e14,lag),exchange_supply:flat(2.7e6,lag),exchange_netflow:[],mvrv,mvrv_deep:md,price_daily:trend},observed_at:{}}});
    st=r.state;const v=r.variants.policy_v3_shadow;if(k===0)eq([v.inputs.families.trend.v3,v.inputs.families.network.v3,v.inputs.families.exchange_supply.v3],[fam.cycle.trend,fam.cycle.network,fam.demand.exchange_supply],"фикстура: движок читает те же баллы, что путь");
    if(v.target_pct!==shown[0]||v.state!==shown[1])out.push([iso(now).slice(0,10),v.target_pct,v.state]);shown=[v.target_pct,v.state];
  }
  return out;
}
{
  const cases=[["пол капитуляции, кандидат «ухудшается»",viewOf({pending:{candidate:"transition",fixes:1,need:2}}),FAM],["второй день «ухудшается» уже идёт",viewOf({pending:{candidate:"deteriorating",fixes:1,need:2}}),FAM],["признаки разворота есть",viewOf({target_pct:40}),with_({demand:{etf:0}})],["ступень пола восстановления",viewOf({state:"transition",target_pct:60,floor:{closes:2}}),with_({demand:{etf:0},cycle:{trend:2}})],["один день без «дёшево» позади",viewOf({capitulation:{active:true,clear_fixes:1}}),FAM],["спрос вернулся",viewOf(),with_({demand:{etf:0,stablecoins:0}})]];
  const seen=new Set();for(const [name,view,fam] of cases)for(const k of [.93,.98,1.01,1.05,1.2]){const price=last*k,p=targetPathV1({view,calc:calcOf(fam),mvrv,mvrvDeep:deep,priceDaily,price,maxDays:25}),mine=p.steps.map(x=>[x.at.slice(0,10),x.target_pct,x.strategic]);eq(mine,engine(price,view,fam,25).slice(0,12),`${name}, цена ×${k}: путь доли разошёлся с движком`);for(const s of mine)seen.add(`${s[1]} ${s[2]}`);eq(optionalFieldProblemsV1("target_path",p),[],name)}
  ok(["5 defensive","60 transition","80 transition"].every(x=>seen.has(x)),`фикстура проходит разные доли: ${[...seen].join(", ")}`);
}
// «Дёшево» кончилось — вместе с полом уходит и балл оценки: «Цикл» −15 → −25, режим возвращается в «защитный», под полом 5 %, а не 20.
{
  const view=viewOf({state:"deteriorating"}),p=targetPathV1({view,calc:calcOf(FAM),mvrv,mvrvDeep:deep,priceDaily,price:last*1.01});
  eq([blockScoresV1Port(FAM,POLICY_V3_CANDIDATE.scoring.non_voting_families).cycle,blockScoresV1Port(with_({cycle:{valuation:0}}),POLICY_V3_CANDIDATE.scoring.non_voting_families).cycle],[-15,-25]);
  eq([p.steps.at(-1).target_pct,p.steps.at(-1).strategic],[5,"defensive"]);
  // Срок снятия пола — тот же, что в «Что изменит долю» (floor_exit): обе величины из одной ходки.
  const exit=floorExitProjectionV1({mvrv,mvrvDeep:deep,priceDaily,price:last*1.01,nextFixAt:nextFix});eq(p.steps.find(s=>s.target_pct!==40).at,exit.exit_fix);
  // Чем выше цена, тем раньше: near — первая смена при цене на 3 % ниже и выше.
  eq(p.near.map(x=>x.price_usd),[1-TARGET_PATH_BAND_PCT/100,1+TARGET_PATH_BAND_PCT/100].map(k=>Math.round(last*1.01*k)));ok(Date.parse(p.near[1].at)<=Date.parse(p.steps.find(s=>s.target_pct!==40).at)&&(p.near[0].at===null||Date.parse(p.near[0].at)>=Date.parse(p.steps.find(s=>s.target_pct!==40).at)));
  // Нет решения, аварийный режим, нехватка данных, негодные ряды — пути нет.
  const base={view,calc:calcOf(FAM),mvrv,mvrvDeep:deep,priceDaily,price:last};for(const bad of [{view:null},{view:viewOf({state:"emergency",target_pct:0})},{view:viewOf({target_pct:null})},{calc:null},{calc:{...calcOf(FAM),critical_ok:false}},{mvrv:mvrv.slice(-5)},{priceDaily:[]},{price:null},{view:viewOf({next_fix_at:null})}])eq(targetPathV1({...base,...bad}),null);
  eq(targetPathV1({...base,calc:calcOf(with_({macro:{liquidity:null,conditions:null,stress:null}}))})?.from_pct??null,40);
}
// График цикла: последняя точка — последний закрытый день, шаг — неделя, средняя — 1400 дней, цена покупки — цена к MVRV.
{
  const now=Date.parse("2026-12-22T10:00:00Z"),c=cycleChartV1({priceDaily:[...priceDaily,{t:end+DAY,v:1}],mvrv:deep,now});
  eq([c.as_of,c.step_days,c.price.length,c.price.at(-1),optionalFieldProblemsV1("cycle_chart",c)],[iso(end),7,CYCLE_CHART.weeks,Math.round(last),[]],"незакрытый день в график не идёт");
  const i=N-1-7*10,mean=priceDaily.slice(i-1399,i+1).reduce((s,p)=>s+p.v,0)/1400;eq([c.price.at(-11),c.cost.at(-11)],[Math.round(priceDaily[i].v),Math.round(R(i))]);ok(Math.abs(c.ma_200w.at(-11)-mean)<=1);ok(c.ma_200w[0]===null&&c.ma_200w.at(-1)>0,"средняя появляется, когда хватает 1400 дней");
  const hole=cycleChartV1({priceDaily:priceDaily.filter(p=>p.t!==end-7*DAY*3),mvrv:deep,now});eq([hole.price.length,hole.price.at(-4),hole.price.at(-5)],[CYCLE_CHART.weeks,null,c.price.at(-5)],"пропуск в ряду — null, а не сдвиг");
  const lag=cycleChartV1({priceDaily,mvrv:deep.slice(0,-1),now});ok(lag.cost.at(-1)>0,"MVRV отстаёт на день — цена покупки вчерашняя");eq([cycleChartV1({priceDaily:priceDaily.slice(-30),mvrv:deep,now}),cycleChartV1({now})],[null,null]);ok(JSON.stringify(c).length<6000);
}
// Числа правила — те, по которым движок поставил балл: сеть — по 30-дневным средним (последний провал в них тонет), тренд — по
// закрытому дню, а не по незакрытой свече.
{
  const now=Date.parse("2026-12-22T10:00:00Z"),flat=(v,last=v)=>Array.from({length:1500},(_,i)=>({t:end-(1499-i)*DAY,v:i===1499?last:v})),hash=flat(100).map((p,i)=>i>=1470?{...p,v:i===1499?82:105}:p),px=[...flat(100,80),{t:end+DAY,v:300}];
  const calc=evaluateV3Inputs({now,inputs:{v1:{state:"defensive",candidate:"defensive",critical_ok:true,mvrv_percentile:5},families:FAM,series:{hashrate:hash,difficulty:flat(50),price_daily:px,mvrv:[],mvrv_deep:[],exchange_supply:flat(3e6),exchange_netflow:flat(0)},observed_at:{}}});
  const row=(t,al,ls)=>({t,oi:100,assetLong:al,assetShort:5,levShort:ls,levLong:10}),cot=[row(1,12,20),row(2,30,30),row(3,15,21),row(4,15,21),row(5,15,21),row(6,8,26)],f=ruleFactsV1({calc,cot});
  eq([calc.families.cycle.network,calc.families.cycle.trend],[f.network.score,f.trend.score]);eq(f.network,{score:0,hashrate_pct:4.2,difficulty_pct:0},"средняя за 30 дней, а не последняя точка: та упала на 18 %");
  eq([f.trend.close_usd,f.trend.score,f.trend.to_200d_pct<-19&&f.trend.to_200d_pct>-21],[80,-1,true],"незакрытая свеча в тренд не идёт");eq(f.institutional,{managers_4w_pp:-22,hedge_shorts_4w_pp:-4},"к отчёту четырёхнедельной давности — пятому с конца");
  eq(optionalFieldProblemsV1("rule_facts",f),[]);eq(optionalFieldProblemsV1("rule_facts",ruleFactsV1({calc})),[]);eq([ruleFactsV1(),ruleFactsV1({calc:null,cot:cot.slice(0,4)}),ruleFactsV1({calc,cot:cot.slice(0,4)}).institutional],[null,null,null]);
  for(const x of [[],{network:{hashrate_pct:1}},{network:{score:0,hashrate_pct:"1"}},{чужое:{score:1}},{institutional:{score:1}},{trend:"x"}])ok(optionalFieldProblemsV1("rule_facts",x).length>0,`контракт пропустил ${JSON.stringify(x)}`);
}
// Контракт снимка отвергает испорченные поля.
{
  const p={price_usd:1,from_pct:40,until:iso(end+DAY*9),steps:[{at:iso(end+DAY),target_pct:5,base_target_pct:5,strategic:"defensive",overlays:[]}],near:[{price_usd:1,at:null,target_pct:null}]},bad=(name,x)=>optionalFieldProblemsV1(name,x).length>0;
  eq(optionalFieldProblemsV1("target_path",p),[]);for(const x of [{...p,steps:[{...p.steps[0],strategic:"неведомый"}]},{...p,steps:[p.steps[0],p.steps[0]]},{...p,steps:[{...p.steps[0],target_pct:120}]},{...p,near:[{price_usd:1,at:null,target_pct:5}]},{...p,until:"x"},[]])ok(bad("target_path",x));
  const c={as_of:iso(end),step_days:7,price:Array(10).fill(5),ma_200w:Array(10).fill(null),cost:Array(10).fill(4)};eq(optionalFieldProblemsV1("cycle_chart",c),[]);for(const x of [{...c,cost:Array(9).fill(4)},{...c,price:[...Array(9).fill(5),null]},{...c,step_days:1},{...c,price:Array(10).fill(-1)}])ok(bad("cycle_chart",x));
}
console.log(`Page fields tests OK: ${checks} checks — путь доли против движка, срок и цена, график цикла, числа правила, контракт`);

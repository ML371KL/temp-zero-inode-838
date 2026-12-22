/*
 * ПОВЕДЕНИЕ СТРАНИЦЫ: содержание, которое view.mjs, guide.mjs и ai.mjs строят из снимка. Проверяется смысл на экране, а не
 * текст исходника: что делать, почему, что изменит долю, пауза, журнал, показатели, результат. Прежде эти проверки жили в
 * static-audit.mjs и держались за старую вёрстку; смысл каждой сохранён, слова — новые.
 *
 * Закоммиченный снимок проверяется НЕ фатально: `npm run check` на сервере стоит перед сбором, и отображение не имеет права
 * останавливать конвейер данных из-за формы одного снимка. Функции проверяются на синтетических состояниях.
 */
import "./isolated-state.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POLICY_V1, allocationDecisionV1 } from "../docs/policy-v1.mjs";
import { OUTLOOK_REFERENCE_V1 } from "../docs/outlook-reference-v1.mjs";
import { optionalFieldProblemsV1 } from "./public-snapshot-contract.mjs";
import * as E3 from "../docs/policy-v3-candidate.mjs";
import * as L3 from "./live-decision-v3.mjs";
import { addDeepValuationLevelsV3 } from "./fetch-snapshot.mjs";
import * as V from "../docs/view.mjs";
import * as G from "../docs/guide.mjs";
import * as A from "../docs/ai.mjs";
import * as C from "../docs/charts.mjs";

const HOUR=3600e3,DAY=24*HOUR,NB="\u00a0",plain=s=>String(s).replaceAll(NB," ").replaceAll("\u2060",""),snap=JSON.parse(readFileSync(new URL("../docs/snapshot.json",import.meta.url),"utf8")),pageWarnings=[];
const near=(a,b,e,m)=>assert.ok(Math.abs(a-b)<=e,`${m??""}: ${a} против ${b}`);

// ---------- Фикстуры ----------
const FAM={macro:{liquidity:"liquidity_regime",conditions:"financial_conditions",stress:"system_stress"},demand:{etf:"etf_regime",stablecoins:"stablecoin_regime",exchange_supply:"exchange_supply",institutional:"institutional_quality"},cycle:{valuation:"mvrv_cycle",network:"network_security",activity:"network_activity",miners:"miner_regime",trend:"trend_regime"}};
// mk — снимок ПРЕЖНЕЙ формы: решение набора v1 (policy_id названо в записи). Такой снимок лежит в репозитории и
// на витрине до первого сбора новым кодом; страница показывает его по правилам v1. Снимок набора v3 — mk3, ниже.
// По умолчанию — состояние 10.10.2026: Макро −41,7 (неблагоприятен), Спрос −6,3, Цикл +25 → «переходный», 45 %.
const SUITE_V1="btc-decision-suite-v1";
function mk({now,scores={},mvrv=42,strategic="transition",candidate=strategic,tactical="balanced",recovery="calm",shock="calm",events=[],hold=null,extra={}}){
  const sc={liquidity_regime:0,financial_conditions:-2,system_stress:-0.5,etf_regime:-0.5,stablecoin_regime:0,exchange_supply:0,institutional_quality:0,us_spot_premium:0,mvrv_cycle:mvrv>=95?-2:mvrv>=82?-1:mvrv<=10?1:0,network_security:0,network_activity:0.5,miner_regime:0,trend_regime:2,...scores};
  const metrics=Object.entries(FAM).flatMap(([block,f])=>Object.entries(f).map(([family,id])=>({id,block,family,name:`«${id}»`,vote:true,strategic:true,tactical:id!=="mvrv_cycle",score:sc[id],value_num:id==="mvrv_cycle"?mvrv:sc[id],value:"слово движка",delta:"числа движка",note:"",observed_at:new Date(now-DAY).toISOString(),stale:false})));
  metrics.push({id:"us_spot_premium",block:"demand",family:"us_spot",name:"«us_spot_premium»",vote:true,strategic:false,tactical:true,score:sc.us_spot_premium,value_num:0,value:"0 б.п.",delta:"",note:""});
  const blocks=Object.fromEntries(Object.entries(FAM).map(([block,f])=>{const families=Object.fromEntries(Object.entries(f).filter(([,id])=>sc[id]!=null).map(([k,id])=>[k,sc[id]])),v=Object.values(families);return[block,{strategic:{score:v.length?v.reduce((a,b)=>a+b,0)/v.length*50:null,coverage:1,families,expected:Object.keys(f)},tactical:{score:0,families:{}}}]}));
  blocks.leverage={strategic:{score:null,families:{}},tactical:{score:0,families:{}}};blocks.market={strategic:{score:null,families:{}},tactical:{score:0,families:{}}};
  const alloc=r=>allocationDecisionV1({strategic:r,recoveryState:recovery,macroShockState:shock,mvrvPercentile:mvrv}),d=alloc(strategic);
  return{generated_at:new Date(now-5*60e3).toISOString(),verdict:"ВЕРДИКТ",regime:{strategic,tactical},regime_meta:{strategic:{state:strategic,candidate,since:new Date(now-6*HOUR).toISOString(),...(hold?{hold_until:new Date(now+hold*HOUR).toISOString()}:{})},tactical:{state:tactical,candidate:tactical}},
    scores:{critical_coverage_ok:true,critical_missing:{strategic:[],tactical:[]}},metrics,blocks,
    detectors:[["recovery",recovery],["macro_shock",shock],["distribution","calm"],["integrity","calm"]].map(([id,state])=>({id,state})),
    decision:{...d,policy_id:SUITE_V1,regime_targets_pct:Object.fromEntries(POLICY_V1.strategic_order.map(r=>[r,alloc(r).target_pct])),quality:{status:"good"}},
    history:Array.from({length:14},(_,i)=>({t:new Date(now-(14-i)*15*60e3).toISOString()})),
    monitoring:{started_at:new Date(now-83*DAY).toISOString(),days_elapsed:83,health:{operational_status:"healthy"},decision_events:events.map(([hoursAgo,s,target_pct,binding_overlays=[]])=>({t:new Date(now-hoursAgo*HOUR).toISOString(),strategic:s,tactical:"balanced",target_pct,binding_overlays}))},...extra};
}
const weakDemand={etf_regime:-1,stablecoin_regime:-1,exchange_supply:-1,financial_conditions:0,system_stress:0}; // Спрос −37,5, Макро 0, Цикл +25 → «ухудшается»
const dmtL=t=>{const d=new Date(t),p=x=>String(x).padStart(2,"0");return`${p(d.getDate())}.${p(d.getMonth()+1)} ${p(d.getHours())}:${p(d.getMinutes())}`};
const OWN={trend:"cycle",network:"cycle",valuation:"cycle",exchange_supply:"demand"};
const DET_TEXT={recovery:["оценка низкая · подтверждений 1/3","Низкая циклическая оценка (MVRV <25-го перцентиля) — обязательный якорь; плюс минимум два подтверждения стабилизации тренда/ETF/биржевого предложения."],macro_shock:["условий 1/3","Сжатие Net Liquidity, ужесточение ставок/доллара и кредитный стресс должны подтвердить друг друга."],
  distribution:["оценка не высокая · подтверждений 1/2","Высокая накопленная прибыль (MVRV) — обязательный якорь. Оба подтверждения (рост биржевого предложения И потеря ценовых опор) — «сработал» и ограничение вердикта сверху; одно из двух — «наблюдение»."],integrity:["peg 0.10% · spread 6 б.п.","Hard override."]};
// НОВЫЕ ПОЛЯ ВЫПУСКА 2.15.1 в фикстуре пишут те же функции, что и в снимке сборщика: карточки детекторов —
// liveInputsV3 (liveDetectorCardsV3), разницу фиксов — liveRegimeMetaV3, уровни всей истории и цену правила —
// addDeepValuationLevelsV3 поверх уровней формы 2.15.0. Уровни окна четырёх лет — числа боевого снимка 21.11.2026.
const LEVELS_215={as_of:"2026-11-20T00:00:00.000Z",mvrv:1.1049,realized_price_usd:53229,window_days:1460,levels:[{key:"capitulation_floor",percentile:10,mvrv:1.2006,price_usd:63908},{key:"recovery_anchor",percentile:25,mvrv:1.3598,price_usd:72381},{key:"valuation_gate",percentile:82,mvrv:2.235,price_usd:118966},{key:"euphoria",percentile:95,mvrv:2.467,price_usd:131318}]};
// Уровни пробного сбора 21.11.2026 (форма 2.15.1, два окна): порог пола — 63 908 $ за 4 года и 48 974 $ по всей
// истории, цена правила — меньшая. Объект выписан явно и сверен с контрактом публичного снимка.
const TICK1_LEVELS={...LEVELS_215,levels:LEVELS_215.levels.map(l=>l.key==="capitulation_floor"?{...l,mvrv_deep:.9201,price_usd_deep:48974,rule_price_usd:48974}:l.key==="recovery_anchor"?{...l,mvrv_deep:1.2834,price_usd_deep:68317,rule_price_usd:68317}:l),deep:{used:true,as_of:"2026-11-20T00:00:00.000Z",mvrv:1.1049,realized_price_usd:53229,points:5967,percentile:16.45}};
assert.deepEqual(optionalFieldProblemsV1("valuation_levels",TICK1_LEVELS),[],"уровни пробного сбора обязаны проходить контракт публичного снимка");
// Ряд всей истории: 2200 суток, значения ровно размазаны по 0,5…3,0, последняя точка — MVRV уровней (вчера по UTC).
// Его 10-й и 25-й перцентили ниже уровней окна четырёх лет: цена правила — цена всей истории, как на бою 21.11.
const DEEP_N=2200,deepSeries=now=>{const end=Math.floor(now/DAY)*DAY-DAY;return Array.from({length:DEEP_N},(_,i)=>({t:end-(DEEP_N-1-i)*DAY,v:i===DEEP_N-1?LEVELS_215.mvrv:.5+((i*7919)%DEEP_N)/DEEP_N*2.5}))};
// deepUsed — читает ли правило окно всей истории на этом прогоне; cut — ряд, который движок не примет (уровни сняты).
function levels3(now,deepUsed,{cut=false}={}){
  const s=deepSeries(now),out=addDeepValuationLevelsV3(structuredClone(LEVELS_215),{mvrvDeep:cut?s.slice(-500):s,priceSeries:[{t:s.at(-1).t,v:LEVELS_215.mvrv*LEVELS_215.realized_price_usd}],now,engineDeepUsed:deepUsed});
  assert.deepEqual(optionalFieldProblemsV1("valuation_levels",out),[],"уровни фикстуры обязаны проходить контракт публичного снимка");
  return out;
}
// Цена так, как её печатает страница, — посчитана здесь независимо.
const kusdT=p=>`≈ ${Math.round(p/1e3)} тыс. $`,levelOf=(S,key)=>S.valuation_levels.levels.find(l=>l.key===key);
// Что правило прочитало бы на этих баллах. own — баллы семей, которые движок считает сам (иначе — как на карточке).
function calc3({now,scores={},own={},mvrv=42,deep=mvrv,hard=false}){
  const cards=mk({now,scores,mvrv}).metrics,fam=Object.fromEntries(Object.entries(FAM).map(([block,f])=>[block,Object.fromEntries(Object.entries(f).map(([family,id])=>[family,cards.find(m=>m.id===id).score]))]));
  const valuation=E3.scoreValuationV3({percentile:mvrv,percentileDeep:deep});fam.cycle.valuation=valuation.score;
  for(const [family,score] of Object.entries(own))fam[OWN[family]][family]=score;
  const mute=E3.POLICY_V3_CANDIDATE.scoring.non_voting_families,blocks=E3.blockScoresV1Port(fam,mute),shock=E3.macroShockStateV1Port(fam.macro),recovery=E3.recoveryStateV1Port({anchor:valuation.anchor,trend:fam.cycle.trend,etf:fam.demand.etf,exchangeSupply:fam.demand.exchange_supply});
  return{candidate:E3.strategicCandidateV1Port({families:fam,criticalOk:true,hardOverride:hard,macroShockState:shock,distributionState:"calm",recoveryState:recovery.state,exclude:mute}),families:fam,blocks,macro_shock_state:shock,recovery,valuation,
    record:{mvrv_percentile:mvrv,mvrv_percentile_deep:deep,deep_window_used:deep!=null,observed:{closed_day:new Date(now-DAY).toISOString().slice(0,10)}}};
}
// fix — чем входы на фиксе отличались от нынешних (по умолчанию фикс видел то же, что видно сейчас); strategic —
// действующий режим (по умолчанию — кандидат фикса); floor — число фиксов подряд с подтверждённым восстановлением;
// pending — повышение, ждущее второго фикса; hard — аварийный режим; view — вид линии целиком (для паузы);
// prevFix — чем входы ПРОШЛОГО фикса отличались от входов последнего (тогда в состоянии режима есть fix_diff);
// form215 — снимок формы 2.15.0, какой лежит на витрине в окне выпуска: без карточек детекторов боевого правила,
// без уровней всей истории и цены правила, без разницы фиксов.
function mk3({now,scores={},own={},mvrv=42,deep=mvrv,fix=null,strategic=null,floor=0,pending=null,hard=false,fixHoursAgo=3.5,tactical="balanced",events=[],extra={},view,prevFix=null,form215=false,capActive=null,capClear=0,close=null}){
  const cur=calc3({now,scores,own,mvrv,deep,hard}),at=fix?calc3({now,scores:{...scores,...fix.scores},own:{...own,...fix.own},mvrv:fix.mvrv??mvrv,deep:"deep" in fix?fix.deep:deep}):hard?calc3({now,scores,own,mvrv,deep}):cur;
  // Пол капитуляции (выпуск 2.16.0): стоит, пока не прошло три фикса подряд без «дёшево» — capActive/capClear.
  const capOn=capActive??at.valuation.cheap,capitulation={active:capOn,clear_fixes:capOn?capClear:0,need:E3.POLICY_V3_CANDIDATE.capitulation_floor_exit_fixes};
  if(Number.isFinite(close))cur.record.families={trend:{close}};
  const state=strategic??at.candidate,alloc=E3.allocationDecisionV3({strategic:state,floorCloses:floor,cheap:capOn}),fixMs=now-fixHoursAgo*HOUR,generatedAt=new Date(now-5*60e3).toISOString();
  const record={blocks:at.blocks,families:Object.fromEntries(Object.keys(OWN).map(f=>[f,{v3:at.families[OWN[f]][f]}])),mvrv_percentile:at.record.mvrv_percentile,mvrv_percentile_deep:at.record.mvrv_percentile_deep,deep_window_used:at.record.deep_window_used,recovery:at.recovery,macro_shock_state:at.macro_shock_state,notes:[]};
  const line=view!==undefined?view:{target_pct:hard?0:alloc.target_pct,base_target_pct:alloc.base_target_pct,state:hard?"emergency":state,candidate:hard?"emergency":at.candidate,fix_at:new Date(fixMs).toISOString(),next_fix_at:new Date(E3.fixClockV3(now,Math.floor(fixMs/DAY)).next_at).toISOString(),
    floor:{active:floor>0,rung:floor||null,level_pct:alloc.floor_level_pct,closes:floor},capitulation,binding_overlays:hard?["emergency_override"]:alloc.binding_overlays,pending,inputs:record,reason_codes:hard?["emergency_override","between_fixes"]:["between_fixes",`base:${state}`,...alloc.binding_overlays,...(pending?[`upgrade_pending:${pending.candidate}:${pending.fixes}/${pending.need}`]:[])]};
  const decision=L3.buildLiveDecisionV3({generatedAt,v1Decision:{tactical,quality:{critical_coverage_ok:true},input_hash:"fixture"},view:line});
  assert.equal(decision.policy_id,L3.LIVE_SUITE_ID_V3);assert.equal(L3.reproduceDecisionV3(decision).ok,true,"фикстура набора v3 обязана воспроизводиться правилом набора");
  // Карточки, блоки и детекторы снимка — по методике v1: якорь восстановления по одному окну, баллы карточек.
  const S=mk({now,scores,mvrv,strategic:hard?"emergency":state,tactical,events,extra}),card=id=>S.metrics.find(m=>m.id===id).score;
  const cardState={recovery:E3.recoveryStateV1Port({anchor:mvrv<25,trend:card("trend_regime"),etf:card("etf_regime"),exchangeSupply:card("exchange_supply")}).state,macro_shock:cur.macro_shock_state,distribution:"calm",integrity:hard?"fired":"calm"};
  S.detectors=Object.entries(DET_TEXT).map(([id,[inputs,logic]])=>({id,name:`«${id}»`,state:cardState[id],inputs,logic}));
  // Состояние режима прошлого фикса (сутки назад) — той же функцией: от него liveRegimeMetaV3 считает разницу фиксов.
  const before=prevFix?L3.liveRegimeMetaV3({decision,view:{...line,fix_at:new Date(fixMs-DAY).toISOString()},previousMeta:null,now:fixMs-DAY,calc:calc3({now,scores:{...scores,...prevFix.scores},own:{...own,...prevFix.own},mvrv:prevFix.mvrv??mvrv,deep:"deep" in prevFix?prevFix.deep:deep})}):null;
  const out=Object.assign(S,{regime:{strategic:decision.strategic,tactical},regime_meta:{strategic:L3.liveRegimeMetaV3({decision,view:line,previousMeta:before,now,calc:at,metrics:S.metrics}),tactical:{state:tactical,candidate:tactical}},decision,live_inputs:L3.liveInputsV3(cur,generatedAt),
    valuation_levels:levels3(now,cur.record.deep_window_used),
    reference_v1:{decision:{strategic:state,target_pct:S.decision.target_pct,binding_overlays:S.decision.binding_overlays}},...(hard?{override:"НАРУШЕНИЕ ЦЕЛОСТНОСТИ РЫНКА"}:{})});
  assert.ok(out.live_inputs.detectors&&"fix_diff" in out.regime_meta.strategic&&out.valuation_levels.deep,"ядро перестало писать новые поля 2.15.1 — фикстура проверяла бы страницу на снимке прежней формы");
  if(form215){delete out.live_inputs.detectors;delete out.regime_meta.strategic.fix_diff;out.valuation_levels=structuredClone(LEVELS_215);}
  return out;
}
const twoAdverse={stablecoin_regime:-2,institutional_quality:-1,etf_regime:0,trend_regime:-1}; // Макро −41,7 и Спрос −37,5 неблагоприятны
// Дата и время так, как их печатает страница, — посчитаны здесь независимо.
const MONG=["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"],hm=t=>new Date(t).toTimeString().slice(0,5),dw=t=>`${new Date(t).getDate()} ${MONG[new Date(t).getMonth()]}`,ds=t=>{const d=new Date(t);d.setHours(0,0,0,0);return d.getTime()};
const dn=(t,now)=>{const k=Math.round((ds(t)-ds(now))/DAY);return k===0?"сегодня":k===1?"завтра":k===-1?"вчера":dw(t)},dt=(t,now)=>`${dn(t,now)} в ${hm(t)}`,k1=p=>`${(p/1e3).toFixed(1).replace(".",",")} тыс. $`;
const cap=s=>s[0].toUpperCase()+s.slice(1),act=(S,now)=>{const a=V.actionOf(S,now);return a&&{...a,title:plain(a.title),text:plain(a.text),note:a.note&&plain(a.note)}},steps=(S,now)=>V.stepsOf(S,now).map(x=>({...x,title:plain(x.title),text:plain(x.text??""),when:x.when&&plain(x.when)})),find=(S,now,re)=>steps(S,now).filter(x=>re.test(x.title));
// Всё, что страница и руководство говорят словами о решении и правилах.
const said=(S,now)=>{const a=V.actionOf(S,now),r=V.reasonOf(S,now),n=V.nextOf(S,now),t=V.tacticalOf(S,a);return[a?.title,a?.text,a?.note,a?.cause,r.title,...r.lines,r.note,n?.title,n?.when,n?.text,t.title,t.text,V.whyOf(S).rule,...V.stepsOf(S,now).flatMap(x=>[x.title,x.text,x.when]),...V.levelsOf(S).flatMap(l=>[l.name,l.text]),...V.changeLog(S).map(c=>c.cause),...V.detView(S).flatMap(d=>[d.name,d.word,d.role])].filter(Boolean).map(plain)};
const guide=S=>[...G.methodParts(S),...G.readingParts()].flat().concat(Object.values(G.policyFacts(S)),G.SIGNALS.flat()).map(plain);
const FUNCS={now:["actionOf","stepsOf","reasonOf","nextOf","timelineOf","eventsOf","dataOf"],plain:["changeLog","blockRows","whyOf","tactRows","warnMap","monitorModel","resultOf","tactOf","detView","alarms","marketOf","levelsOf","cycleOf","outlookOf","pathOf","movesOf","lifeOf","fixOf","factsOf"]};
const runAll=(S,now,why)=>{for(const f of FUNCS.now)assert.doesNotThrow(()=>V[f](S,now),`${f} упала: ${why}`);for(const f of FUNCS.plain)assert.doesNotThrow(()=>V[f](S),`${f} упала: ${why}`);assert.doesNotThrow(()=>V.tacticalOf(S,V.actionOf(S,now)));assert.doesNotThrow(()=>guide(S));assert.doesNotThrow(()=>A.aiPolicy(S))};
const JARGON=/фикс(?!ир)|\bгейт|полушаг|перцентил|(?:^|[^а-яё])пц(?:[^а-яё]|$)|транш|макрошок|делеверидж|дистрибуц|среднесрок|undefined|NaN|\[object/i;

// ---------- 1. Закоммиченный снимок — какой бы формы он ни был ----------
{
  const now=Date.parse(snap.generated_at)+5*60e3,run=(name,fn)=>{try{fn()}catch(e){pageWarnings.push(`${name}: ${e.message}`)}};
  for(const f of FUNCS.now)run(f,()=>V[f](snap,now));for(const f of FUNCS.plain)run(f,()=>V[f](snap));run("guide",()=>guide(snap));run("aiPolicy",()=>A.aiPolicy(snap));
  for(const code of ["snapshot_stale","time_invalid","snapshot_in_future","decision_missing","decision_not_actionable","decision_quality_not_actionable","operational_status_not_healthy"])run(`pauseOf:${code}`,()=>assert.ok(V.pauseOf(snap,{actionable:false,code,age_hours:5},{okAt:now},now,3).title));
  run("копия дерева режима не воспроизвела кандидата сервера",()=>{const cand=V.whyOf(snap).cand;if(cand&&cand!=="emergency"&&!snap.mock)assert.equal(V.whyOf(snap).ok,true)});
  // Каждый показатель снимка назван по-человечески, и его числа разобраны: иначе на странице окажется подпись движка.
  for(const g of V.marketOf(snap))for(const m of [...g.main,...g.rest])run(`показатель ${m.id}`,()=>{assert.ok(m.known,`слова снимка не разобраны: «${m.value}» · «${m.fact}»`);assert.doesNotMatch(`${m.value} ${m.fact}`,/netflow|hashrate|\bOI\b|STH|\bTIPS\b|\bUSD \d|перцентил|\d\.\d/)});
  run("слова движка на странице",()=>{for(const x of said(snap,now))assert.doesNotMatch(x,JARGON,`«${x}»`)});
}
// ---------- 2. Что делать, доля и её история. Время — параметр; семь дней недели подряд ----------
for(let weekday=0;weekday<7;weekday++){
  const now=Date.parse("2026-03-02T09:30:00.000Z")+weekday*DAY;
  // Действие — из направления и возраста смены доли: повышение 5 → 20 % при режиме «ухудшается» не читается как приказ сокращать.
  const up=mk({now,strategic:"deteriorating",scores:weakDemand,events:[[400,"defensive",5],[2,"deteriorating",20]]}),a=act(up,now);
  assert.deepEqual([a.kind,a.title,a.text],["buy","Докупать до 20 %","Тремя частями, по одной в сутки"]);assert.match(a.note,/ доля поднята с 5 до 20 %$/);
  assert.equal(plain(a.cause),"Режим «защитный» → «ухудшается»","причина восстанавливается из decision_events, пока нет журнала");
  const down=act(mk({now,strategic:"deteriorating",scores:weakDemand,events:[[400,"transition",45],[3,"deteriorating",20]]}),now);
  assert.deepEqual([down.kind,down.title,down.plan],["cut","Сократить до 20 %",null],"понижение исполняется сразу и до ступени, а не «на сколько-то»");
  const steady=mk({now,events:[[900,"deteriorating",20],[17*24,"transition",45]]}),h=act(steady,now);
  assert.deepEqual([h.kind,h.title,h.text,h.note],["hold","Держать","Ничего делать не нужно",`Доля не менялась с ${dw(now-17*24*HOUR)}`],"старая смена доли не остаётся приказом действовать");
  // Окно призыва: повышение — пока остаются части (три, по одной в сутки, первая не раньше 06:00 UTC следующих суток).
  assert.deepEqual([a.plan.n,a.plan.left,a.plan.parts.map(p=>p.state),a.plan.each],[3,3,["next","later","later"],5]);
  assert.equal(a.plan.parts[0].at,(Math.floor((now-2*HOUR)/DAY)+1)*DAY+6*HOUR);
  const upAt=x=>mk({now,strategic:"deteriorating",scores:weakDemand,events:[[400,"defensive",5],[x,"deteriorating",20]]});
  assert.deepEqual(act(upAt(47.5),now).plan.parts.map(p=>p.state),["done","now","next"],"позавчерашнее повышение: первая часть позади, вторая — сейчас");
  assert.deepEqual([act(upAt(71.5),now).kind,act(upAt(71.5),now).plan.parts.map(p=>p.state)],["buy",["done","done","now"]],"в день последней части призыв на месте");
  assert.equal(act(upAt(95.5),now).kind,"hold","через сутки после третьей части призыв снят");
  const ruled=upAt(47.5);ruled.monitoring.assumptions={tranched_execution:{tranches:2,per:"utc_day",first_not_before_utc_hour:6}};
  assert.deepEqual([act(ruled,now).text,act(ruled,now).plan.parts.map(p=>p.state)],["Двумя частями, по одной в сутки",["done","now"]],"число частей берётся из соглашения монитора");
  for(const bad of [2.5,0,-1,"3",11,null]){const odd=upAt(47.5);odd.monitoring.assumptions={tranched_execution:{tranches:bad,first_not_before_utc_hour:99}};assert.deepEqual([act(odd,now).plan.n,act(odd,now).plan.left],[3,1],`мусор в соглашении (${bad}) не принимается`)}
  assert.equal(V.ACT_DOWN_H,24);for(const [x,kind] of [[23,"cut"],[25,"hold"]])assert.equal(act(mk({now,strategic:"deteriorating",scores:weakDemand,events:[[400,"transition",45],[x,"deteriorating",20]]}),now).kind,kind,"призыв сократить живёт сутки");
  // Журнал главнее decision_events, дополняется сменами до его первой записи и молчит, если не сходится с долей.
  const withLog=mk({now,events:[[900,"deteriorating",20],[17*24,"transition",45]]});withLog.monitoring.target_change_log=[{t:new Date(now-30*HOUR).toISOString(),from_pct:20,to_pct:45,direction:"up",price:86198,strategic_from:"deteriorating",strategic_to:"transition",cause:{text:"блок «Спрос» вышел из неблагоприятной полосы",families:[{id:"etf_regime",name:"x",from:-0.5,to:0}]}}];
  assert.deepEqual([act(withLog,now).title,plain(act(withLog,now).cause),V.changeLog(withLog).at(-1).price,V.changeLog(withLog).at(-1).detail],["Докупать до 45 %","Режим «ухудшается» → «переходный»: Потоки в биткоин-ETF в США −0,5 → 0",86198,"блок «Спрос» вышел из неблагоприятной полосы"],"причина — словами страницы, запись журнала — в раскрытии");
  const merged=mk({now,events:[[900,"defensive",5],[600,"deteriorating",20],[17*24,"transition",45]]});merged.monitoring.target_change_log=[{t:new Date(now-17*24*HOUR).toISOString(),from_pct:20,to_pct:45,price:86198,cause:{text:"причина сервера"}}];
  assert.deepEqual(V.changeLog(merged).map(x=>[x.from,x.to,x.price]),[[5,20,null],[20,45,86198]]);
  assert.deepEqual([act(mk({now,events:[[900,"deteriorating",20],[40,"transition",95]]}),now).kind,act(mk({now,events:[[900,"deteriorating",20],[40,"transition",95]]}),now).note],["hold",null],"журнал, не сходящийся с долей, чужую дату не подставляет");
  // Запрет докупок не стоит рядом с «докупать».
  const paused=mk({now,tactical:"demand_break",strategic:"deteriorating",scores:weakDemand,events:[[400,"defensive",5],[2,"deteriorating",20]]}),pa=act(paused,now);
  assert.deepEqual([pa.kind,pa.title,pa.text,pa.plan],["wait","Пока не докупать","Докупка отложена: спрос сломлен",null]);assert.match(V.tacticalOf(paused,pa).text,/^Докупки на паузе/);
  for(const tactical of ["demand_break","deleveraging","overheated_supported"]){
    // Пол капитуляции включается при сломе спроса — это его назначение: пауза его не касается.
    const f=mk({now,tactical,strategic:"defensive",mvrv:3});assert.equal(f.decision.target_pct,40);
    f.monitoring.target_change_log=[{t:new Date(now-2*HOUR).toISOString(),from_pct:5,to_pct:40,strategic_from:"defensive",strategic_to:"defensive",overlays_from:[],overlays_to:["capitulation_floor"],cause:{text:"пол"}}];
    const fa=act(f,now);assert.deepEqual([fa.kind,fa.free,fa.plan.left,fa.cause],["buy","capitulation_floor",3,"BTC стал исторически дёшев: включён пол капитуляции"]);
    assert.equal(V.tacticalOf(f,fa).text,"Докупить по плану до пола капитуляции, сверх него — нет.");
    const later=mk({now,tactical,strategic:"transition",mvrv:3});later.monitoring.target_change_log=[...f.monitoring.target_change_log.map(x=>({...x,t:new Date(now-50*HOUR).toISOString()})),{t:new Date(now-2*HOUR).toISOString(),from_pct:40,to_pct:45,strategic_from:"defensive",strategic_to:"transition",overlays_from:["capitulation_floor"],overlays_to:[],cause:{text:"режим"}}];
    assert.equal(act(later,now).kind,"wait","пол, включённый раньше, не освобождает от паузы следующее повышение режима");
  }
  const back=mk({now,tactical:"demand_break",strategic:"defensive"});back.monitoring.target_change_log=[{t:new Date(now-3*HOUR).toISOString(),from_pct:5,to_pct:0,strategic_from:"defensive",strategic_to:"emergency",overlays_from:[],overlays_to:["emergency_override"],cause:{text:"x"}},{t:new Date(now-2.75*HOUR).toISOString(),from_pct:0,to_pct:5,strategic_from:"emergency",strategic_to:"defensive",overlays_from:["emergency_override"],overlays_to:[],cause:{text:"x"}}];
  assert.deepEqual([act(back,now).kind,act(back,now).free,act(back,now).cause,V.tacticalOf(back,act(back,now)).text],["buy","emergency","Сбой прошёл, доля вернулась","Вернуть долю по плану после сбоя, сверх неё не докупать."],"возврат после сбоя паузой не откладывается");
  assert.equal(act(mk({now,tactical:"demand_break",strategic:"defensive",mvrv:3,events:[[400,"defensive",5],[2,"defensive",40,["capitulation_floor"]]]}),now).kind,"buy","пол из decision_events тоже идёт мимо паузы");
  // Что уже куплено по плану — из линии монитора; число вне коридора плана не печатается.
  const half=upAt(47.5);half.monitoring.performance={policy_v1_tranched:{current_target_pct:10}};assert.equal(act(half,now).plan.done,10);half.monitoring.performance.policy_v1_tranched.current_target_pct=80;assert.equal(act(half,now).plan.done,null);
  // Пауза: два рода устаревания различимы; сбой рынка при неполных данных не читается как «ничего не делать».
  const stale={actionable:false,code:"snapshot_stale",age_hours:4};
  assert.equal(V.pauseOf(steady,stale,{okAt:now-60e3},now,3).title,"Сервер не присылает снимки");const tab=V.pauseOf(steady,stale,{okAt:now-4*HOUR,err:"HTTP 503"},now,3);
  assert.deepEqual([tab.title,tab.tab,tab.stale],["Вкладка не обновлялась",true,true]);assert.match(tab.text,/^Нет связи с сервером \(HTTP 503\)\./);
  const crash=mk({now,strategic:"emergency",extra:{override:"НАРУШЕНИЕ ЦЕЛОСТНОСТИ РЫНКА"}});crash.scores.critical_missing={strategic:[],tactical:["etf_regime | us_spot_premium"]};
  const cp=V.pauseOf(crash,{actionable:false,code:"decision_quality_not_actionable"},{okAt:now},now,3);assert.deepEqual([cp.title,plain(cp.text),!!cp.stale],["На рынке сбой","Нет данных: Потоки в биткоин-ETF в США или Премия американских бирж. Доля скрыта.",false]);
  for(const code of ["snapshot_stale","time_invalid","snapshot_in_future","decision_missing","decision_not_actionable","operational_status_not_healthy"]){const p=V.pauseOf(steady,{actionable:false,code},{okAt:now},now,3);assert.match(p.text,/[Дд]оля (?:скрыта|появится)/,`пауза ${code} говорит, что с долей`)}
  // Снимок прежних правил v1: доля и действие показаны, правил набора v3 он не обещает.
  const old=mk({now,strategic:"defensive",candidate:"transition",hold:40,mvrv:19,recovery:"good",events:[[400,"defensive",5],[1,"defensive",80,["recovery_floor"]]]});
  assert.equal(old.decision.target_pct,80);runAll(old,now,"снимок прежних правил");assert.deepEqual(steps(old,now).map(x=>[x.pct,x.title]),[[null,"Снимок принят прежними правилами"]]);assert.equal(V.whyOf(old).ok,false);
  assert.deepEqual([V.reasonOf(old,now).floor,act(old,now).kind,G.policyFacts(old).name],["recovery_floor","buy","Правила v1"]);assert.ok(!said(old,now).some(x=>/ступень \d из/.test(x)),"у прежнего пола ступеней не было");
  old.live_inputs={families:{cycle:{trend:2}},blocks:{cycle:99}};assert.ok(old.metrics.every(m=>V.ruleScore(old,m)===null)&&V.blockRows(old).find(r=>r.key==="cycle").score!==99,"баллы прежнего снимка — с карточек");
  assert.match(A.aiPolicy(old).status,/ЭТОТ снимок ещё принят прежним набором v1/);
}
// ---------- 3. Набор v3: решение раз в сутки ----------
for(let weekday=0;weekday<7;weekday++){
  const now=Date.parse("2026-03-02T09:30:00.000Z")+weekday*DAY,E1=[[900,"deteriorating",20],[17*24,"transition",45]],E2=[[900,"transition",45],[100,"defensive",5]];
  const base=mk3({now,events:E1}),FX=Date.parse(base.regime_meta.strategic.next_fix_at),onFix=dt(FX,now),twice=`не раньше ${dt(FX+DAY,now)}: нужны два дня подряд`;
  assert.deepEqual([base.decision.target_pct,FX],[45,Math.floor(now/DAY)*DAY+DAY+6*HOUR]);
  // 3.1. Условия — из live_inputs, доли — из снимка, сроки — в днях решения.
  const w=V.whyOf(base);assert.deepEqual([w.ok,plain(w.rule)],[true,"Вниз тянет Мировые условия — это режим «переходный»"]);
  const rows=Object.fromEntries(V.blockRows(base).map(r=>[r.key,r]));assert.deepEqual([rows.macro.band,rows.demand.band,rows.cycle.band,rows.macro.near,rows.demand.near],["adverse","neutral","supportive",{to:"neutral",k:3},{to:"adverse",k:2}]);
  for(const r of Object.values(rows))near(r.families.reduce((s,f)=>s+f.contrib,0),r.score,.01,"вклады показателей в сумме дают направление");
  // Показатель, которого нет, назван: иначе направление выглядит полным.
  const gone=structuredClone(base);delete gone.live_inputs.families.demand.stablecoins;assert.deepEqual([V.blockRows(gone).find(r=>r.key==="demand").missing,rows.demand.missing],[["Объём стейблкоинов"],[]]);
  const bt=steps(base,now),d=bt.find(x=>x.dir==="dn"),u=bt.find(x=>x.dir==="up");
  assert.deepEqual([d.pct,d.title,d.text,d.when],[5,"Спрос потянет вниз","Спрос: сейчас −8, нужно ниже −20.",onFix],"понижение — в ближайшее решение");
  assert.deepEqual([u.pct,u.title,u.when],[100,"Мировые условия перестанут тянуть вниз, спрос начнёт поддерживать",twice],"повышение — на второй день подряд");assert.equal(u.text,"Мировые условия: сейчас −42, нужно выше −20. Спрос: сейчас −8, нужно выше +20.");
  const odd=mk3({now,events:E1});odd.decision.regime_targets_pct={...odd.decision.regime_targets_pct,defensive:7,constructive:93};assert.deepEqual(["dn","up"].map(x=>steps(odd,now).find(y=>y.dir===x).pct),[7,93],"доли ступеней — из снимка, даже если они «неправильные»");
  // Баллы сети, бирж, оценки и тренда — те, что считает правило; балл карточки остаётся рядом.
  const own=mk3({now,own:{trend:0},events:E1}),oc=V.blockRows(own).find(r=>r.key==="cycle"),tr=oc.families.find(f=>f.id==="trend_regime");near(oc.score,5,1e-9,"балл направления — правила");assert.deepEqual([tr.score,tr.card,oc.band],[0,2,"neutral"]);
  assert.deepEqual(V.ruleScore(own,own.metrics.find(m=>m.id==="trend_regime")),{score:0,why:"тренд — по закрытому дню"});
  const om=V.marketOf(own).find(g=>g.id==="cycle").main.find(m=>m.id==="trend_regime");assert.deepEqual([om.score,om.rule.score,om.strategic],[2,0,0],"вклад показателя в режим — по баллу правила");
  assert.deepEqual(base.metrics.filter(m=>V.ruleScore(base,m)!==null).map(m=>m.id),["exchange_supply"],"без расхождения балл правила отдельно не называется — кроме показателя без голоса");
  const exch=mk3({now,scores:{exchange_supply:2},events:E1}),xd=V.blockRows(exch).find(r=>r.key==="demand");assert.deepEqual([xd.n,xd.score,xd.families.some(f=>f.id==="exchange_supply"),xd.muted.map(f=>f.score)],[3,rows.demand.score,false,[2]],"запас на биржах режим не двигает и назван отдельно");
  assert.equal(V.marketOf(exch).find(g=>g.id==="demand").main.find(m=>m.id==="exchange_supply").strategic,null);
  const oldRev=structuredClone(exch);oldRev.decision.policy_hash="ba35a89352b7e2d903b9c0cdc89c9fa2534fe077b325502e1682a2c93824fb28";assert.deepEqual([V.blockRows(oldRev).find(r=>r.key==="demand").n,V.blockRows(oldRev).find(r=>r.key==="demand").muted],[4,[]],"решение прежней ревизии показано по её составу");
  assert.deepEqual(V.ruleScore(mk3({now,scores:{trend_regime:-2},own:{trend:-1},events:E1}),{id:"trend_regime",block:"cycle",family:"trend",vote:true,strategic:true,score:-2}),{score:-1,why:"ниже 200-недельной средней — тоже −1"});

  // 3.2. Пол восстановления: ступени 40 / 60 / 80 по дням подряд.
  const rung=(n,strategic,pending=null)=>mk3({now,strategic,pending,floor:n,mvrv:19,deep:21,scores:twoAdverse,events:[[400,"defensive",5],[3.5,strategic,[40,60,80][n-1],["recovery_floor"]]]}),r1=rung(1,"defensive",{candidate:"transition",fixes:1,need:2}),r2=rung(2,"transition"),r3=rung(3,"transition");
  const recPx=k1(levelOf(base,"recovery_anchor").rule_price_usd),capPx=k1(levelOf(base,"capitulation_floor").rule_price_usd);
  assert.deepEqual([r1,r2,r3].map(s=>s.decision.target_pct),[40,60,80]);
  for(const [s,n,t] of [[r1,1,40],[r2,2,60],[r3,3,80]]){const l=V.reasonOf(s,now).lines.map(plain).join(" ");assert.ok(l.includes(`Поэтому доля не меньше ${t} %: это пол восстановления, ступень ${n} из 3.`),l);assert.ok(l.includes("признаки разворота — 2 из 3"))}
  const t1=steps(r1,now),t2=steps(r2,now),t3=steps(r3,now);
  assert.deepEqual([t1[0].dir,t1[0].pct,t1[0].more,t1[0].title,t1[0].text,t1[0].when],["dn",5,true,"Признаки разворота пропадут",`Нужно два из трёх, сейчас 2, и цена ниже ${recPx}.`,onFix],"первым стоит снятие пола, который держит долю");
  assert.deepEqual([t1[1].pct,t1[1].title,t1[1].when,t2[0].pct,t2[1].pct],[60,"Признаки разворота продержатся ещё день",onFix,45,80]);assert.deepEqual(t1[0].checks.map(c=>[c.label,c.ok]),[["Тренд цены",false],["Потоки в ETF",true],["Запас на биржах",true]]);
  assert.ok(!t3.some(x=>/продержатся/.test(x.title)),"на последней ступени следующей нет");for(const t of [t1,t2,t3])assert.ok(!t.some(x=>x.pct===0),"при поле нижней строкой снова названа авария");
  const nearFloor=mk3({now,mvrv:20,deep:22,scores:{...twoAdverse,etf_regime:-1,exchange_supply:-0.5},events:E2}),nf=find(nearFloor,now,/разворота из трёх/)[0];
  assert.deepEqual([nf.dir,nf.pct,nf.text,nf.when],["up",40,"Сейчас 0. Доля растёт ступенями 40 → 60 → 80 %, по одной в день.",onFix]);
  const armed=mk3({now,strategic:"defensive",mvrv:20,deep:22,scores:twoAdverse,fix:{scores:{etf_regime:-1,exchange_supply:-0.5}},events:E2}),ar=find(armed,now,/продержатся 1 день/)[0];assert.deepEqual([armed.decision.target_pct,ar.pct,ar.when],[5,40,onFix],"признаки уже есть, решение их ещё не видело");
  const oneWin=mk3({now,mvrv:20,deep:31,scores:{...twoAdverse,trend_regime:0},events:E2});assert.equal(oneWin.detectors.find(x=>x.id==="recovery").state,"good");assert.equal(V.detView(oneWin).find(x=>x.id==="recovery").state,"calm","сигнал разворота показан так, как его читает правило");
  assert.equal(find(oneWin,now,/разворота/).length,0,"дешевизна в одном окне пол восстановления не обещает");
  const shocked=mk3({now,strategic:"defensive",mvrv:20,deep:22,scores:{...twoAdverse,liquidity_regime:-2,financial_conditions:-2,system_stress:-2},events:E2});assert.ok(shocked.live_inputs.macro_shock_state==="fired"&&V.reasonOf(shocked,now).lines.some(x=>/мировой шок не даёт поднять долю/.test(x))&&!find(shocked,now,/разворота/).length);

  // 3.3. «Дёшево» — только при согласии двух окон; порог — цена правила из снимка.
  const allAdverse={...twoAdverse,etf_regime:-1,exchange_supply:-1,network_security:-1,network_activity:-1,miner_regime:-1};
  const halfway=mk3({now,mvrv:7,deep:18,scores:allAdverse,events:E2}),hc=find(halfway,now,/исторически дешёвым/)[0];
  assert.deepEqual([halfway.decision.target_pct,hc.dir,hc.pct,hc.text],[5,"up",40,`Закрытие ниже ${capPx}. Сейчас дешевле, чем в 93 % дней за четыре года и в 82 % за всю историю.`]);assert.equal(V.reasonOf(halfway,now).floor,null);assert.ok(!said(halfway,now).some(x=>/BTC исторически дёшев —/.test(x)));
  assert.equal(V.blockRows(halfway).find(r=>r.key==="cycle").families.find(f=>f.id==="mvrv_cycle").score,0,"балл оценки — правила (0), а не карточки (+1)");
  const noPx=mk3({now,form215:true,mvrv:7,deep:18,scores:allAdverse,events:E2});assert.equal(find(noPx,now,/исторически дешёвым/)[0].text,"Нужно попасть в 10 % самых дешёвых дней в обоих окнах. Сейчас дешевле, чем в 93 % дней за четыре года и в 82 % за всю историю.","цены правила нет — порог назван без цены");
  assert.equal(V.levelsOf(noPx).some(l=>/дёшево/i.test(l.name)),false);
  // Цена правила в снимке, чья форма её не обещает, и негодное число порогом не называются.
  const tick=mk3({now,mvrv:4.83,deep:16.45,scores:allAdverse,events:E2});tick.valuation_levels=structuredClone(TICK1_LEVELS);assert.deepEqual(["capitulation_floor","recovery_anchor"].map(k=>V.rulePx(tick,k)),[48974,68317]);
  assert.deepEqual(V.levelsOf(tick).map(l=>l.usd),[118966,68317,53229,48974]);const alien=structuredClone(tick);alien.valuation_levels.levels[0].rule_price_usd=55555;assert.equal(V.rulePx(alien,"capitulation_floor"),55555,"цена правила — число снимка, страница её не выводит");
  for(const deep of [{used:false,reason:"mvrv_deep_stale"},{used:false},{used:"true"},undefined,null,"x"]){const s=structuredClone(tick);if(deep===undefined)delete s.valuation_levels.deep;else s.valuation_levels.deep=deep;assert.equal(V.rulePx(s,"capitulation_floor"),null,JSON.stringify(deep))}
  for(const bad of [null,"48974",0,-5,NaN,{}]){const s=structuredClone(tick);for(const l of s.valuation_levels.levels)if("rule_price_usd" in l)l.rule_price_usd=bad;assert.equal(V.rulePx(s,"capitulation_floor"),null);assert.ok(said(s,now).every(x=>!/undefined|NaN|Закрытие ниже/.test(x)))}
  // Округление не переносит число через порог: 10,3 — это 89,7, а не 90.
  assert.match(plain(V.cheaper({p:10.3,deep:9,two:true})),/в 89,7 % дней .* в 91 % за всю историю/);assert.equal(plain(V.cheaper({p:96,two:false})),"дороже, чем в 96 % дней за четыре года");
  // Пол включён: почему столько, сколько до снятия.
  const capOn=mk3({now,mvrv:7,deep:9,scores:allAdverse,events:[[900,"transition",45],[3.5,"defensive",40,["capitulation_floor"]]]}),cr=V.reasonOf(capOn,now);assert.equal(plain(cr.title),"Почему 40 %, а не 5 %");
  assert.equal(plain(cr.lines[1]),"Но BTC исторически дёшев — дешевле, чем в 93 % дней за четыре года и в 91 % за всю историю. Поэтому доля не меньше 40 %: это пол капитуляции.");
  assert.deepEqual([steps(capOn,now)[0].pct,steps(capOn,now)[0].title,steps(capOn,now)[0].text],[5,"BTC перестанет быть исторически дешёвым",`Три дня подряд закрытие выше порога, сегодня он ${capPx}.`]);
  const capHold=mk3({now,mvrv:13,deep:12,capActive:true,capClear:1,scores:allAdverse,events:[[900,"transition",45],[27.5,"defensive",40,["capitulation_floor"]]]});assert.match(steps(capHold,now)[0].text,/ Уже 1 из 3\.$/);assert.equal(plain(V.reasonOf(capHold,now).lines[1]),"Доля не меньше 40 %: пол капитуляции ещё стоит, хотя BTC уже не так дёшев. До снятия — 2 дня из 3.");
  const capPrev=structuredClone(capOn);delete capPrev.decision.inputs.capitulation_floor;assert.deepEqual([steps(capPrev,now)[0].text,steps(capPrev,now)[0].when],[`Закрытие выше порога, сегодня он ${capPx}.`,onFix],"запись прежней ревизии — её правило: снятие в ближайшее решение");
  const single=mk3({now,mvrv:7,deep:null,scores:allAdverse,events:[[900,"transition",45],[3.5,"defensive",40,["capitulation_floor"]]]});assert.ok(!said(single,now).some(x=>/за всю историю|в обоих окнах/.test(x)),"при одном окне страница о двух не говорит");assert.ok(steps(single,now)[0].text.includes(k1(63908)));
  // Сползающий порог и срок — из снимка; без пути доли назван срок при нынешней цене.
  const slide=(x,extra={})=>{const s=structuredClone(capOn);Object.assign(s.valuation_levels,{floor_exit:x});Object.assign(s,extra);return steps(s,now)[0]},exitAt=FX+6*DAY;
  assert.deepEqual([slide({price_usd:44900,drift_week_pct:-2.2,first_clear_fix:null,exit_fix:new Date(exitAt).toISOString()}).when,slide({price_usd:44900,drift_week_pct:-2.2,first_clear_fix:null,exit_fix:null}).when],[`${dw(exitAt)}, если цена останется 44,9 тыс. $`,"не раньше чем через два месяца при нынешней цене"]);
  assert.match(slide({price_usd:44900,drift_week_pct:-2.2,exit_fix:null}).text,/и опускается на 2,2 % в неделю\.$/);assert.match(slide({price_usd:44900,drift_week_pct:1.4,exit_fix:null}).text,/и растёт на 1,4 % в неделю\.$/);
  // Закрытие дня уже ниже порога, а оценка — за день раньше.
  const rp=levelOf(capOn,"capitulation_floor").rule_price_usd,belowCap=mk3({now,mvrv:12,deep:13,close:rp*.94,scores:allAdverse,events:E2});belowCap.metrics.find(m=>m.id==="mvrv_cycle").observed_at=new Date(now-2*DAY).toISOString();
  const bl=find(belowCap,now,/стал исторически дёшев/)[0];assert.deepEqual([bl.pct,bl.when],[40,onFix]);assert.ok(bl.text.includes(`закрытие ${k1(rp*.94)}, порог ${capPx}`));
  belowCap.metrics.find(m=>m.id==="mvrv_cycle").observed_at=belowCap.live_inputs.closed_day+"T00:00:00.000Z";assert.equal(find(belowCap,now,/стал исторически дёшев/).length,0,"правило этот день уже прочитало — обещать нечего");
  const both=mk3({now,strategic:"defensive",mvrv:7,deep:9,fix:{deep:18},scores:allAdverse,events:E2});assert.deepEqual(find(both,now,/стал исторически дёшев/).map(x=>[x.pct,x.when]),[[40,onFix]]);

  // 3.4. Повышение, ждущее второго дня; режим по свежим данным, которого решение ещё не видело.
  const pend=mk3({now,strategic:"deteriorating",pending:{candidate:"transition",fixes:1,need:2},events:[[900,"transition",45],[150,"deteriorating",20]]}),pu=steps(pend,now).find(x=>x.dir==="up");
  assert.deepEqual([pend.decision.target_pct,pu.pct,pu.title,pu.text,pu.when,pu.weak],[20,45,"Режим «переходный» подтвердится второй день подряд","Первый день засчитан.",onFix,false]);
  const late=structuredClone(pend);late.regime_meta.strategic.hold_until=late.regime_meta.strategic.next_fix_at=late.decision.inputs.next_fix_at=new Date(now-HOUR).toISOString();assert.equal(steps(late,now).find(x=>x.dir==="up").when,"в ближайший день решения","прошедший срок датой не печатается");assert.equal(V.fixOf(late).at,null);
  const strong={etf_regime:-0.5,stablecoin_regime:0,exchange_supply:0,financial_conditions:-2,system_stress:-0.5},fading=mk3({now,strategic:"deteriorating",pending:{candidate:"transition",fixes:1,need:2},scores:weakDemand,fix:{scores:strong},events:[[900,"transition",45],[150,"deteriorating",20]]}),fu=steps(fading,now).find(x=>x.dir==="up");
  assert.deepEqual([fu.text,fu.weak],["Первый день засчитан, но по свежим данным режим уже «ухудшается».",true]);
  const worse=mk3({now,scores:weakDemand,fix:{scores:strong},events:E1}),wd=steps(worse,now).find(x=>x.dir==="dn");assert.deepEqual([worse.regime.strategic,worse.live_inputs.candidate,wd.pct,wd.title,wd.when],["transition","deteriorating",20,"Режим станет «ухудшается»",onFix]);
  assert.equal(plain(V.reasonOf(worse,now).note),`По свежим данным режим — «ухудшается», это 20 %. Вступит ${onFix}.`,"расчёт по свежим данным подписан, когда расходится с действующим режимом");
  const better=mk3({now,fix:{scores:weakDemand},events:[[900,"transition",45],[150,"deteriorating",20]]}),bu=steps(better,now).find(x=>x.dir==="up");assert.deepEqual([bu.pct,bu.title,bu.when],[45,"Режим станет «переходный»",twice]);assert.match(plain(V.reasonOf(better,now).note),/Вступит после двух дней подряд\.$/);assert.equal(V.reasonOf(base,now).note,null);
  // Сбой рынка: сразу, на любом снимке. Разброс на одном снимке ждёт второго.
  const crash=mk3({now,hard:true,events:[[900,"transition",45],[1,"emergency",0,["emergency_override"]]]});assert.deepEqual([crash.decision.target_pct,act(crash,now).kind,act(crash,now).title,steps(crash,now).map(x=>x.title),V.nextOf(crash,now),V.whyOf(crash).ok],[0,"exit","Выйти из позиции",["Сбой на рынке пройдёт"],null,false]);
  const wait=mk3({now,events:E1});wait.live_inputs.detectors.integrity=L3.liveIntegrityCardV3({state:"pending",by:null,streak:{since:new Date(now-5*60e3).toISOString(),snapshots:1}});Object.assign(wait.detectors.find(x=>x.id==="integrity"),{state:"watch",pending:true});
  assert.deepEqual([wait.decision.target_pct,steps(wait,now)[0].pct,steps(wait,now)[0].when,V.detView(wait).find(x=>x.id==="integrity").pending],[45,0,"следующий снимок",true]);assert.ok(!steps(base,now).some(x=>/разошлись/.test(x.title)));
  // Решение на паузе: доли нет, причина названа, функции не падают.
  const blind=mk3({now,view:null}),noFix=mk3({now,view:{state:"transition",target_pct:null,candidate:"transition",reason_codes:["fix_deferred","insufficient_data"]}}),gp={actionable:false,code:"decision_not_actionable"};
  assert.deepEqual([blind,noFix].map(s=>plain(V.pauseOf(s,gp,{okAt:now},now,3).text)),["Расчёт правил не выполнен. Доля скрыта.","В день решения не хватило данных. Доля скрыта."]);for(const s of [blind,noFix]){assert.deepEqual([V.stepsOf(s,now),V.actionOf(s,now),V.nextOf(s,now)],[[],null,null]);runAll(s,now,"решение на паузе")}
  // Дорогой BTC закрывает верхние ступени.
  const hot=mk3({now,mvrv:96,deep:97,scores:{financial_conditions:1,system_stress:0,liquidity_regime:1,etf_regime:1,stablecoin_regime:1},events:E1});
  assert.equal(plain(V.whyOf(hot).rule),"Поддерживают Мировые условия и Спрос — это режим «конструктивный», но BTC дорогой — «переходный»");assert.deepEqual(find(hot,now,/не поднимется/).map(x=>[x.title,x.text]),[["Выше 45 % доля не поднимется","BTC дороже, чем в 96 % дней за четыре года. Нужно меньше 82 %."]]);assert.ok(!steps(hot,now).some(x=>x.dir==="up"&&x.pct>45));
  // Справочный сигнал «дорого, и монеты несут на биржи» ничего не меняет, потолка у доли нет.
  const before=[V.whyOf(hot).rule,JSON.stringify(V.stepsOf(hot,now)),V.alarms(hot).length];hot.detectors.find(x=>x.id==="distribution").state="fired";assert.deepEqual([V.whyOf(hot).rule,JSON.stringify(V.stepsOf(hot,now)),V.alarms(hot).length],before);
  const dist=V.detView(hot).find(x=>x.id==="distribution");assert.deepEqual([dist.state,dist.reference,dist.role],["fired",true,"справочный: на режим и долю не влияет"]);
  // Без live_inputs условий страница не выдумывает: называет соседние ступени.
  const bare=mk3({now,events:E1});bare.live_inputs=null;assert.equal(V.whyOf(bare).ok,false);assert.deepEqual(steps(bare,now).map(x=>[x.dir,x.pct,x.title]),[["up",95,"Режим станет «положительный, спрос не подтвердил»"],["dn",20,"Режим ухудшится"]]);

  // 3.5. Сигналы — карточки боевого правила; текст методики v1 для «восстановления» и «дистрибуции» не печатается.
  const sub=mk3({now,mvrv:20,deep:31,scores:{...twoAdverse,trend_regime:0},events:E2}),SD=sub.live_inputs.detectors,cards=S=>Object.fromEntries(V.detView(S).map(x=>[x.id,x]));Object.assign(SD.recovery,{state:"watch",inputs:"ВХОДЫ ПРАВИЛА",logic:"ТЕКСТ ПРАВИЛА"});SD.macro_shock.state="fired";SD.distribution.logic="ТЕКСТ СПРАВОЧНОГО";const sc=cards(sub);
  assert.deepEqual([sc.recovery.state,sc.recovery.inputs,sc.recovery.logic,sc.macro_shock.state,sc.macro_shock.logic,sc.distribution.logic,sc.distribution.reference],["watch","ВХОДЫ ПРАВИЛА","ТЕКСТ ПРАВИЛА","fired",DET_TEXT.macro_shock[1],"ТЕКСТ СПРАВОЧНОГО",true]);
  for(const s of [mk3({now,form215:true,mvrv:20,deep:31,scores:{...twoAdverse,trend_regime:0},events:E2}),bare]){const c=cards(s);assert.deepEqual([c.recovery.inputs,c.recovery.logic,c.distribution.inputs,c.distribution.logic,c.distribution.reference],["","","","",true],"без карточки правила текст не печатается")}
  assert.equal(plain(cards(base).recovery.role),"поднимает режим до «переходный» и включает пол 40 / 60 / 80 %, по ступени в день");assert.equal(plain(cards(capOn).macro_shock.count),"1 из 3","счёт условий — из строки входов");

  // 3.6. Ни в одном состоянии страница не говорит словами движка и не обещает правил, которых нет.
  for(const [name,s] of Object.entries({base,r1,r2,r3,nearFloor,armed,halfway,noPx,capOn,capHold,single,pend,fading,worse,better,hot,crash,wait,bare,shocked,belowCap})){
    for(const x of said(s,now)){assert.doesNotMatch(x,JARGON,`${name}: «${x}»`);assert.doesNotMatch(x,/потол\S* эйфори|euphoria|снимк\S* подряд двумя|48 ч/i,`${name}: «${x}»`)}
    for(const x of guide(s))assert.doesNotMatch(x,/потол\S* эйфори|euphoria|undefined|NaN|\[object/i,`руководство: «${x}»`);runAll(s,now,name);
  }
  // 3.7. Руководство: числа правил — из контрактов, час решения — и по часам устройства.
  const P=Object.fromEntries(G.methodParts(base).map(([k,x])=>[k,plain(x)])),dev=hm(FX);
  assert.deepEqual(Object.keys(P),["Доля","Баллы","Режим","Дорогой BTC","День решения","Пол капитуляции","Пол восстановления","Аварийный режим","Исполнение","Ближайшие дни","Баллы правила и карточки"]);
  assert.ok(P["День решения"].startsWith(`Режим, полы и доля решаются раз в сутки: по первому снимку не раньше 06:00 UTC (09:00 МСК${dev==="09:00"?"":`, у вас это ${dev}`}). Ухудшение принимается в тот же день, улучшение — на второй день подряд`),P["День решения"]);
  assert.match(P["Режим"],/«защитный», 5 %\..*«ухудшается», 20 %\..*«переходный», 45 %;.*«конструктивный», 100 %\..*«положительный, спрос не подтвердил», 95 %\.$/);assert.match(P["Пол капитуляции"],/не меньше 40 %.*в 10 % самых дешёвых дней.*на третий день подряд/);assert.match(P["Пол восстановления"],/40 \/ 60 \/ 80 %.*25 % самых дешёвых.*два признака из трёх не ниже нуля.*При мировом шоке пол не действует/);assert.match(P["Аварийный режим"],/Верхнего потолка у доли нет/);assert.match(P["Доля"],/лимита B: вашего собственного потолка позиции в BTC\. Это ступень модельной аллокации, а не вероятность роста/);
  assert.deepEqual([G.policyFacts(base).name,plain(G.policyFacts(base).since)],["Правила v3","утверждены 20.11.2026, ревизия 3 от 22.12.2026"]);assert.match(plain(G.policyFacts(base).frozen),/^Историческая перекалибровка отключена.*отдельной версией policy/);assert.match(plain(G.policyFacts(base).decision),/^Решение [0-9a-f]{12}, .*пересмотры старых точек временного ряда сохраняются в журнале аудита/);
  // ИИ-разбор получает то, что читает правило, и правила набора.
  const ai=A.aiPolicy(base);assert.deepEqual([ai.id,ai.target_pct,ai.rules.daily_fix.hour_utc,ai.rules.recovery_floor_ladder_pct.join(),ai.decision_inputs.next_fix_at],[L3.LIVE_SUITE_ID_V3,45,6,"40,60,80",base.regime_meta.strategic.next_fix_at]);assert.deepEqual([ai.live_inputs,ai.ladder_pct],[base.live_inputs,base.decision.regime_targets_pct]);
  assert.match(A.aiHead(),/РАЗ В СУТКИ, на фиксе — первом снимке не раньше 06:00 UTC: понижение режима принимается на этом фиксе, повышение — на втором фиксе подряд/);assert.match(A.aiHead(),/fix_diff — разница двух последних фиксов/);assert.match(A.aiHead(),/rule_price_usd — цена правила: ниже неё «дёшево» выполнено во всех окнах, которые читает правило/);
  const lv=A.aiPolicy(tick).valuation_levels;assert.deepEqual([lv.deep,lv.levels,tick.valuation_levels.levels.length],[tick.valuation_levels.deep,tick.valuation_levels.levels.slice(0,3),4],"уровень 95-го перцентиля в разбор не уходит: потолка у правил нет");
  const sent=A.aiCompact({...base,outlook:{trail:[1]},target_path:{steps:[]},cycle_chart:{price:[1]}});assert.deepEqual([sent.regime_meta===base.regime_meta,"cycle_chart" in sent,sent.outlook.trail,!!sent.target_path],[true,false,undefined,true]);

  // 3.8. Мусор в полях (их пишут другие потоки) страницу не роняет и доли с историей не отнимает.
  const J=["x",7,null,[],true,{recovery:"x",macro_shock:null,distribution:7},{recovery:{state:5,inputs:{},logic:[]},macro_shock:{state:{}},distribution:{reference:"да",logic:null}},{__proto__:null,recovery:{state:"неведомое"}}],JL=["x",7,null,[],{levels:"x",deep:"x"},{levels:[null,7,"x",{key:"capitulation_floor",rule_price_usd:"1",price_usd:"2"}],deep:{used:true}},{levels:{a:1},deep:[]},{levels:[{key:"capitulation_floor",rule_price_usd:Infinity,price_usd:null}],deep:{used:false,reason:7},floor_exit:{price_usd:"1"}}],JP=["x",7,[],{},{from_pct:5,steps:"x",until:"x"},{from_pct:5,until:"2027-01-01",steps:[null,{at:"x"}],near:"x"},{from_pct:5,until:"2027-01-01",steps:[{at:"2026-12-30",target_pct:"5"}],near:[null,7]}],JC=["x",7,[],{price:"x"},{price:[1],as_of:"x"},{as_of:"2026-01-01",price:Array(12).fill("x"),ma_200w:Array(12).fill(null),cost:Array(11).fill(1)}];
  for(let i=0;i<8;i++){const s=mk3({now,mvrv:7,deep:18,scores:allAdverse,events:E2});s.live_inputs.detectors=J[i];s.valuation_levels=JL[i];s.target_path=JP[i%JP.length];s.cycle_chart=JC[i%JC.length];s.outlook=[1,"x",[],{horizons:[null,{range68:[1],range90:[]}],reason:{}},{horizons:[{expiry:5,range68:[1,2],range90:[1,2],levels:[null]}],history_state:"toString"}][i%5];s.events=[null,{at:5}];s.quality_reasons=[null,{text:5}];
    runAll(s,now,`мусор, набор ${i}`);assert.deepEqual([act(s,now).kind,act(s,now).note],["hold",`Доля не менялась с ${dw(now-100*HOUR)}`]);for(const x of said(s,now))assert.doesNotMatch(x,/undefined|NaN|\[object/,`набор ${i}: «${x}»`)}
  const junk=mk3({now,events:E1});Object.assign(junk,{live_inputs:{blocks:"x",families:7},reference_v1:"x",regime_birth:{strategic:7}});Object.assign(junk.regime_meta.strategic,{pending:7,floor:"x",fix:1,next_fix_at:"не дата",hold_until:{},since:null});junk.decision.inputs="x";
  const junk2=mk3({now,events:E1});Object.assign(junk2.live_inputs,{families:{macro:"x",demand:null,cycle:{trend:"2",valuation:{}}},blocks:{macro:"−41",demand:null},recovery:"x",candidate:42,mvrv_percentile:"7",mvrv_percentile_deep:{},cheap:"да"});junk2.regime_meta.strategic={pending:{candidate:"неведомый",fixes:"1"},floor:{closes:99,level_pct:"x"}};junk2.decision.inputs={floor_closes:-3,pending:"x"};
  const junk3=mk({now,events:E1});Object.assign(junk3,{valuation_levels:{levels:{a:1}},data_warnings:"oops"});junk3.metrics.unshift(null,7,"x");junk3.detectors.unshift(null,"x");junk3.history.push(null,3);Object.assign(junk3.monitoring,{target_change_log:[null,7,{t:"не дата",from_pct:5,to_pct:20},{from_pct:"5"}],strategy_meta:[1],comparisons:"x",timing_null:{since_start:"x"},corrections:{},revision_alerts:"x",performance:{policy_v1:null,odd:7},daily:[null,7,{t:junk3.monitoring.started_at,nav:{policy_v1:1}}],v2_theta:"x"});
  for(const s of [junk,junk2,junk3]){runAll(s,now,"мусор в полях решения");assert.deepEqual([act(s,now).title,act(s,now).note],["Держать",`Доля не менялась с ${dw(now-17*24*HOUR)}`])}assert.equal(V.tactOf(junk3),15,"такт считается по целым записям");
}
// ---------- 4. Прогноз, риск, путь доли, лента, события ----------
{
  const O=await import("./outlook-v1.mjs"),FXB=JSON.parse(readFileSync(new URL("./outlook-fixture.json",import.meta.url),"utf8")),bookAt=Date.parse("2026-12-22T08:15:00Z"),now=bookAt+5*60e3;
  const book=["29JAN27","26MAR27"].flatMap(e=>FXB[e].rows.flatMap(([k,p,c,po,co])=>[["P",p,po],["C",c,co]].filter(x=>x[1]!==null).map(([t,iv,oi])=>({instrument_name:`BTC-${e}-${k}-${t}`,mark_iv:iv,underlying_price:FXB[e].forward,open_interest:oi}))));
  const expiries=O.buildImpliedV1(book,bookAt),trend={close:45000,ma_200d:68715,ma_20w:71067,ma_200w:68721},mkOut=(x={})=>O.buildOutlookV1({implied:{at:new Date(bookAt).toISOString(),expiries},price:44900,targetPct:45,trend,now:bookAt,...x}),base=mk3({now,events:[[900,"deteriorating",20],[17*24,"transition",45]]}),with_=(o,extra={})=>({...structuredClone(base),price:44900,outlook:o,...extra});
  const v=V.outlookOf(with_(mkOut()));assert.deepEqual([v.empty,v.ranges.map(r=>plain(r.title)),v.ranges[0].in,v.levels.map(l=>`${l.side} ${l.usd}`),v.changes],[null,["к 29 января","к 26 марта"],mkOut().horizons[0].range68,["above 60000","above 55000","above 50000","below 40000","below 35000","below 30000"],null],"границы и уровни — из снимка, сверху вниз");
  // Итог у уровней — из снимка и только для этой доли; разошлись — столбца нет.
  assert.deepEqual(v.levels.map(l=>l.result),mkOut().risk.levels.map(l=>l.pct));assert.deepEqual(mkOut().risk.levels.map(l=>l.pct),[60000,55000,50000,40000,35000,30000].map(u=>Math.round(45*(u/44900-1)*10)/10));assert.deepEqual([v.risk.month,v.risk.deep.usd],[mkOut().risk.month_move_pct,mkOut().risk.losses[0].low90_usd]);
  for(const t of [40,null]){const x=V.outlookOf(with_(mkOut({targetPct:t})));assert.deepEqual([x.risk,x.levels.every(l=>l.result===null)],[null,true])}
  assert.deepEqual([v.history.label,v.history.ratio,v.history.rows.map(r=>[r.after,r.median,r.up]),v.history.episodes.length],["ниже 200-недельной средней",.655,[[30,5,74],[90,34,71],[365,121,100]],5]);for(const state of ["above","mixed","below_200d"])assert.deepEqual([V.outlookOf(with_({...mkOut(),history_state:state})).history.episodes.length,V.outlookOf(with_({...mkOut(),history_state:state})).history.ratio],[0,null]);assert.equal(V.outlookOf(with_({...mkOut(),history_state:null})).history,null);
  assert.deepEqual([V.outlookOf(with_(mkOut({implied:null}))).empty,V.outlookOf(with_(mkOut({implied:null}))).history.rows.length],["Прогноза нет: нет цен опционов Deribit. На долю это не влияет.",3]);assert.match(V.outlookOf(with_(mkOut({now:bookAt+4*HOUR}))).empty,/старше трёх часов/);
  const was={t:new Date(bookAt-24*HOUR).toISOString(),e:Object.fromEntries(expiries.map(x=>[x.expiry,[x.from,x.step,...x.above.map(p=>Math.max(0,p-20))]]))},moved=V.outlookOf(with_(mkOut({previousTrail:[was]})));assert.deepEqual([moved.changes,moved.levels[2].cells[0].day],["day",2]);
  // События: прошедшее снято, дата без часа — до конца суток.
  const ev=(h,extra={})=>({key:"k",title:"событие",at:new Date(now+h*HOUR).toISOString(),url:"https://x.y",...extra}),evs=V.eventsOf({...base,events:[ev(-1),ev(-2,{date_only:true}),ev(1,{oi_btc:200553}),ev(2,{url:"javascript:1"}),{title:1}]},now);assert.deepEqual(evs.map(e=>[plain(e.title),e.time===null,!!e.url]),[["Событие",true,true],["Событие, 201 тыс. BTC",false,true],["Событие",false,false]],"ссылка — только https");
  // Путь доли: срок — диапазоном по цене; путь не от этой доли не показывается.
  const at=(d,h=6)=>new Date(Date.parse("2026-12-23T00:00:00Z")+d*DAY+h*HOUR).toISOString(),path=(x={})=>({price_usd:44900,from_pct:45,until:at(59),steps:[{at:at(1),target_pct:45,base_target_pct:45,strategic:"deteriorating",overlays:[]},{at:at(4),target_pct:5,base_target_pct:5,strategic:"defensive",overlays:[]}],near:[{price_usd:43553,at:at(12),target_pct:5},{price_usd:46247,at:at(2),target_pct:5}],...x});
  const N=V.nextOf({...base,target_path:path()},now);assert.deepEqual([N.kind,N.pct,plain(N.title),plain(N.when),plain(N.text)],["down",5,"Дальше — доля 5 %",`между ${dw(Date.parse(at(2)))} и ${dw(Date.parse(at(12)))}`,"Режим станет «защитный». Если цена останется 44–46 тыс. $."],"дата не выглядит точнее, чем есть");
  for(const low of [{price_usd:43553,at:null,target_pct:null},{price_usd:43553,at:at(12),target_pct:20}]){const L=V.nextOf({...base,target_path:path({near:[low,{price_usd:46247,at:at(2),target_pct:5}]})},now);assert.deepEqual([plain(L.when),plain(L.text)],[`не раньше ${dw(Date.parse(at(2)))}`,`Режим станет «защитный». При нынешней цене — ${dn(Date.parse(at(4)),now)}.`],"при другой цене доля не сменится или станет иной — назван самый ранний срок")}
  assert.equal(plain(V.nextOf({...base,target_path:path({near:[]})},now).when),dn(Date.parse(at(4)),now));
  assert.equal(V.nextOf({...base,target_path:path({steps:[],near:[]})},now).kind,"calm");assert.match(plain(V.nextOf({...base,target_path:path({steps:[],near:[{price_usd:43553,at:null,target_pct:null},{price_usd:46247,at:at(2),target_pct:5}]})},now).text),/При 46 тыс\. \$ станет 5 %\.$/);
  for(const bad of [path({from_pct:40}),path({until:"x"}),path({steps:"x"}),null])assert.deepEqual([V.pathOf({...base,target_path:bad}),V.nextOf({...base,target_path:bad},now)],[null,null],"чужой или негодный путь не показывается");
  // Лента: доля — ступенями журнала, цена — из дневных строк, конец — нынешний снимок.
  const daily=Array.from({length:30},(_,i)=>({t:new Date(now-(30-i)*DAY).toISOString(),price:60000-i*500,nav:{policy_v1:1+i/1000,buy_and_hold:1-i/100,fixed_50:1-i/200}})),S=with_(mkOut(),{target_path:path(),events:[ev(5)]});S.monitoring.daily=daily;const M=V.timelineOf(S,now);
  assert.deepEqual([M.past.length,M.past.at(-1).p,M.share.map(x=>x.pct),M.now.pct,M.fan.ranges.length,M.path.moves.map(m=>m.pct)],[31,44900,[20,45],45,2,[5]]);assert.equal(V.timelineOf({...S,monitoring:{daily:[]}},now),null,"без ряда цены ленты нет");
  assert.deepEqual(V.movesOf({...S,history:[{t:new Date(Date.parse(S.generated_at)-DAY).toISOString(),price:44451}]}).map(m=>[m.label,Math.round(m.pct*10)/10])[0],["за сутки",1]);
  // Графики: есть подписи и подсказки, нет цвета в атрибутах (тема меняется без перерисовки) и мусора в координатах.
  M.next=V.nextOf(S,now);const cyc={as_of:at(-1,0),step_days:7,price:Array.from({length:60},(_,i)=>30000+i*300),ma_200w:Array.from({length:60},(_,i)=>i<20?null:40000),cost:Array.from({length:60},()=>35000)},CY=V.cycleOf({cycle_chart:cyc}),charts=[...[1280,390].flatMap(w=>[C.timeline(M,{w,phone:w<700,marks:[{usd:68721,name:"средняя",kind:"line"},{usd:45691,name:"порог",kind:"rule"},{usd:45900,name:"рядом",kind:"line"}]}),C.cycle(CY,[{usd:60000,name:"a",text:"b",kind:"rule"}],44900,{w,phone:w<700}),C.returns(V.resultOf(S).nav,{w,phone:w<700,labels:{policy:"п",btc:"б",half:"д"}}),C.detail({name:"Показатель",unit:"единица",fmt:x=>V.num(x,1),series:daily.map(d=>({t:Date.parse(d.t),v:d.price}))},{w})])];
  for(const c of charts){assert.doesNotMatch(c.svg,/NaN|undefined|Infinity|(?:fill|stroke|stop-color)="(?!none)/);assert.ok(c.rows.length>5&&c.rows.every(r=>Number.isFinite(r.x)&&r.rows.length)&&/aria-label="[^"]{10,}"/.test(c.svg))}
  assert.ok(V.cycleOf({cycle_chart:cyc}).ma[0]===null&&!/NaN/.test(C.cycle(CY,[],44900,{w:900}).svg),"разрыв ряда рвёт линию");const sp=C.spread([{y:10},{y:12},{y:14}],15,0,100).map(x=>x.ly);assert.ok(sp[1]-sp[0]>=14.9&&sp[2]-sp[1]>=14.9&&sp[0]>=0,"подписи уровней не налезают друг на друга");
  assert.equal(C.esc('<b title="x">&'),"&lt;b title=&quot;x&quot;&gt;&amp;");assert.ok(!C.timeline({...M,events:[],past:M.past},{w:900,marks:[{usd:50000,name:"<img>",kind:"line"}]}).svg.includes("<img>"),"подписи экранируются");
}
// ---------- 5. Показатели, результат, данные ----------
{
  assert.deepEqual([-2,-1,-.5,0,.5,1,2,null].map(V.scoreWord),["сильно против","против","слабо против","нейтрально","слабо за","за","сильно за","нет данных"]);assert.deepEqual([V.num(-.4),V.sgn(0),V.sgn(-41.67,1),V.sgn(25,1),V.num(null),plain(V.num(45312)),V.num(4980)],["0","0","−41,7","+25,0","—","45 312","4980"]);
  const ind=(m,S={metrics:[m]})=>{const x=V.indicator(S,m);return[plain(x.value),plain(x.fact),x.known]};
  assert.deepEqual(ind({id:"system_stress",vote:true,score:-.5,value_num:-.5,value:"нейтрально",delta:"HY 45 б.п. · VIX/VIX3M 0.86"}),["Спред за 4 недели +45 б.п., VIX к VIX3M 0,86","",true],"при ±0,5 вместо слова движка стоят числа");assert.equal(ind({id:"network_activity",vote:true,score:.5,value_num:.5,value:"стабильна",delta:""})[0],"Слабо за","без чисел — слово балла, а не движка");
  assert.deepEqual(ind({id:"etf_regime",vote:true,score:-2,value_num:-2,value:"устойчивый отток",delta:"5д -19 тыс. BTC · 20д -75 тыс. BTC"}),["Устойчивый отток","за 5 дней −19 тыс. BTC, за 20 −75 тыс. BTC",true]);assert.deepEqual(ind({id:"mvrv_cycle",vote:true,score:1,value_num:1.95,value:"2-й перцентиль 4 лет",delta:"MVRV 0.91 · Δ90д -43.9%"}),["Дешевле, чем в 98 % дней","MVRV 0,91, за 90 дней −43,9 %",true]);
  assert.deepEqual(ind({id:"etf_regime",vote:true,score:-1,value_num:-1,value:"слово",delta:"новая форма 5.5%"}),["Слово","новая форма 5,5 %",false],"незнакомая форма печатается как есть и помечается");assert.equal(ind({id:"неведомый",name:"Имя сборщика",vote:false,value:"$902 млрд"})[0],"902 млрд $");assert.deepEqual([ind({id:"us_spot_premium",vote:true,score:0,value_num:-.2,value:"-0 б.п."})[0],plain(V.typo("к 200D -34.0%"))],["0 б.п.","к 200D −34,0 %"],"«−0» не печатается");assert.match(plain(V.indicator({metrics:[]},{id:"mvrv_cycle",note:"x (реконструкция 2019–2026: +27.7% в среднем за 90д)"}).note),/три дна, 129 дней/);
  for(const m of snap.metrics)assert.doesNotThrow(()=>V.indicator(snap,m));
  // Имена — те же, что у бота в Telegram. Укороченные под строку названы здесь поимённо.
  const bot=readFileSync(new URL("./notify.mjs",import.meta.url),"utf8"),dict=bot.slice(bot.indexOf("const HUMAN"),bot.indexOf("const RELEASE_HUMAN")),SHORTER={two_year:1,macro_lens:1,etf_1d:1,etf_5d:1,etf_20d:1,institutional_quality:1,sth_pricing:1,realized_pnl:1,network_security:1,hash_ribbons:1,drawdown:1,carry_regime:1,options_vol:1,oi_quality:1,tga_daily:1,g3_liquidity:1};let same=0;
  for(const [id,d] of Object.entries(V.IND)){const t=new RegExp(`\\b${id}: \\{ t: "([^"]+)"`).exec(dict)?.[1];if(!t)continue;if(SHORTER[id]){const w=s=>s.toLowerCase().replace(/[^а-яёa-z0-9 -]/g,"").split(" ").map(x=>x.slice(0,4)).filter(x=>x.length>3);assert.ok(w(d.t).filter(x=>w(t).includes(x)).length>=1,`«${d.t}» и «${t}» — о разном`)}else{assert.equal(d.t,t,`имя показателя ${id} разошлось с ботом`);same++}}
  assert.ok(same>=15);for(const [k,r] of Object.entries(V.REG))assert.ok(bot.includes(`${k}: "${r.name}"`),`имя режима ${k} разошлось с ботом`);for(const [k,t] of Object.entries(V.FLOOR))assert.ok(bot.includes(`${k}: "${t}"`),`имя пола ${k} разошлось с ботом`);for(const k of ["macro","demand","cycle"])assert.match(bot,new RegExp(`${k}: "${V.BLK[k].toLowerCase()}"`));
  // Группы: голосующие — на виду, справочные — отдельно, ни один показатель не потерян.
  const all=V.marketOf(snap).flatMap(g=>[...g.main,...g.rest].map(m=>m.id));assert.deepEqual([...all].sort(),snap.metrics.map(m=>m.id).sort());for(const g of V.marketOf(snap))assert.ok(g.main.every(m=>m.vote)&&g.rest.every(m=>!m.vote)&&g.main.length>0);

  const now=Date.parse("2026-03-04T12:00:00.000Z"),s=mk({now,events:[[900,"deteriorating",20],[17*24,"transition",45]]}),P=(net,sharpe,cur)=>({net_return_pct:net,sharpe_excess:sharpe,max_drawdown_pct:-3,annualized_volatility_pct:12,turnover_pct:100,transaction_cost_pct:.1,current_target_pct:cur});
  Object.assign(s.monitoring,{target_changes:15,next_review_day:90,v2_theta:{pct:null,fixed_at_day:null},performance:{policy_v1:P(1.4,.3,45),buy_and_hold:P(27.8,2.9,100),fixed_50:P(13.9,2.9,50),cash:P(.9,0,0),trend_vol_25:P(14.2,2.5,58),static_theta:P(5.8,2.2,33.6),policy_v2_shadow:P(2.4,.7,45)},daily:[{t:s.monitoring.started_at,nav:{policy_v1:1,buy_and_hold:1,fixed_50:1,cash:1,trend_vol_25:1}},{t:new Date(Date.parse(s.monitoring.started_at)+4*DAY).toISOString(),nav:{policy_v1:1,static_theta:1,policy_v2_shadow:1}}],revision_alerts:Array.from({length:100},(_,i)=>({quality_impact:i<3?"quality":"audit",detected_at:new Date(now-(100-i)*26*60e3).toISOString()}))});
  let m=V.monitorModel(s);const row=(k,id)=>m.groups.find(g=>g.kind===k).rows.find(r=>r.id===id);
  assert.deepEqual(m.groups.map(g=>g.kind),["live","benchmark","candidate"]);assert.match(plain(row("benchmark","static_theta").label),/^сглаженная доля политики, до фиксации на 90-й день, с \d+ [а-я]+$/);assert.equal(row("benchmark","static_theta").gap,null,"линию с более поздним стартом нельзя сравнивать без общего окна");near(row("benchmark","fixed_50").gap.pp,12.5,1e-9);
  assert.equal(plain(m.revisions),"последние 100 событий за 43 ч, влияют на качество — 3");assert.deepEqual([m.inv.retLimit,m.inv.sharpeLimit,m.inv.fromDay],[10,.25,180]);near(m.inv.ret,12.5,1e-9);near(m.inv.sharpe,2.6,1e-9);
  assert.deepEqual(V.resultOf(s).rows.map(r=>[plain(r.label),r.pct]),[["Правила панели",1.4],["Постоянные 50 %",13.9],["Купить и держать BTC",27.8]]);
  const s215=structuredClone(s);Object.assign(s215.monitoring.performance,{policy_v1_frozen:P(1.1,.2,40),policy_v3_shadow:P(1.2,.3,5)});const lab=id=>plain(V.monitorModel(s215).groups.flatMap(g=>g.rows).find(r=>r.id===id).label);assert.deepEqual([lab("policy_v1"),lab("policy_v1_frozen"),lab("policy_v3_shadow")],["Правила панели","прежние правила v1","правила v3, след с 13.10"]);s215.monitoring.strategy_meta={policy_v1_frozen:{kind:"attribution",label:"прежние правила v1 (после 2.15.0)"}};assert.equal(lab("policy_v1_frozen"),"прежние правила v1 (после 2.15.0)","подписи монитора главнее запасных");
  Object.assign(s.monitoring,{v2_theta:{pct:34.5,fixed_at_day:90},strategy_meta:{policy_v1:{kind:"live",label:"x",started_at:s.monitoring.started_at},policy_v2_shadow:{kind:"candidate",label:"кандидат v2"},v1_no_cftc:{kind:"attribution",label:"v1 без CFTC"},policy_v1_tranched:{kind:"execution",label:"частями"}},comparisons:{policy_v2_shadow:{vs:"policy_v1",days:80,net_return_gap_pp:.98,closed_days:80},v1_no_cftc:{vs:"policy_v1",days:3.2,closed_days:3,net_return_gap_pp:.2}},observation_days:84,timing_null:{since_start:{from:s.monitoring.started_at,days:83.1,share_pct:32.9,policy_net_return_pct:1.43,null_net_return_pct:9.38,hodl_net_return_pct:27.82,level_pp:-18.5,timing_pp:-7.4,costs_pp:-.4,capture_ratio:.05}}});
  Object.assign(s.monitoring.performance,{v1_no_cftc:P(1.6,.3,45),policy_v1_tranched:P(2.3,.6,45)});m=V.monitorModel(s);
  assert.deepEqual(m.groups.map(g=>g.kind),["live","benchmark","candidate","attribution","execution"]);assert.equal(m.groups[1].rows[0].id,"timing_null","честный ноль стоит среди ориентиров");near(m.groups[1].rows[0].gap.pp,7.95,1e-9);assert.deepEqual(row("candidate","policy_v2_shadow").gap,{pp:.98,days:80});assert.match(row("benchmark","static_theta").label,/^постоянная доля Θ, зафиксирована на 90-й день/);
  assert.deepEqual([m.split.level,m.split.timing,m.split.costs],[-18.5,-7.4,-.4]);near(m.split.gap,-26.39,1e-9);assert.deepEqual(V.resultOf(s).rows.map(r=>plain(r.label)),["Правила панели","Постоянная доля 33 %","Купить и держать BTC"]);
  // Годовой Sharpe молодой линии — со своей ошибкой; у линии с окном политики она не повторяется.
  assert.deepEqual([m.se,plain(row("attribution","v1_no_cftc").sharpe),row("candidate","policy_v2_shadow").sharpe,row("live","policy_v1").sharpe],["2,1","0,3 ± 11,0","0,7","0,3"]);s.monitoring.comparisons.v1_no_cftc.closed_days=0;assert.equal(plain(V.monitorModel(s).groups[3].rows[0].sharpe),"0,3");s.monitoring.observation_days=87;s.monitoring.comparisons.policy_v2_shadow.closed_days=82;assert.equal(plain(V.monitorModel(s).groups[2].rows[0].sharpe),"0,7","разница окон в считанные дни — не своя ошибка");s.monitoring.comparisons.policy_v2_shadow.closed_days=30;assert.equal(plain(V.monitorModel(s).groups[2].rows[0].sharpe),"0,7 ± 3,5");
  // На виду — правила, три средние, постоянная доля и BTC; остальное — под раскрытием, без потерь и повторов.
  const live=V.monitorModel(snap),ids=g=>g.flatMap(x=>x.rows).map(r=>r.id);assert.deepEqual(live.main.map(r=>r.id),["policy_v1","trend_ma3","timing_null","buy_and_hold"]);assert.deepEqual([...live.main.map(r=>r.id),...ids(live.rest)].sort(),ids(live.groups).sort());assert.deepEqual(V.monitorModel({...snap,monitoring:{...snap.monitoring,timing_null:null}}).main.map(r=>r.id),["policy_v1","trend_ma3","fixed_50","buy_and_hold"]);
  const win=s.monitoring.timing_null.since_start;s.monitoring.timing_null={since_start:null,d365:{...win,days:365}};assert.equal(plain(V.resultOf(s).period),"за 365 дн.");assert.equal(plain(V.monitorModel(s).groups[1].rows[0].label),"Постоянная средняя доля, за 365 дн.");
  s.monitoring.health.performance_numbers={sharpe_gap_vs_best_simple_benchmark:2.63,net_return_gap_vs_fixed_50_pct_points:12.51,thresholds:{investigation:{min_days:180,sharpe_gap_vs_best_simple_benchmark:.25,net_return_gap_vs_fixed_50_pct_points:10}}};assert.deepEqual(V.monitorModel(s).inv,{ret:12.51,retLimit:10,sharpe:2.63,sharpeLimit:.25,fromDay:180},"числа порогов — те, что опубликовал монитор");
  s.monitoring.target_change_log=[{t:new Date(now-30*HOUR).toISOString(),from_pct:20,to_pct:45,price:86198,cause:{text:"причина сервера"},gate:"closed"},{t:s.monitoring.started_at,from_pct:null,to_pct:5,kind:"start",cause:{text:"старт"}}];assert.deepEqual(V.changeLog(s).filter(x=>x.price).map(x=>[x.gate,x.detail]),[[true,"причина сервера"]]);assert.ok(V.changeLog(s).every(x=>Number.isFinite(x.from)&&Number.isFinite(x.to)),"запись старта сменой доли не считается");
  // Данные: причины словами, запоздавшие голоса названы, предупреждения доходят до своих показателей.
  s.data_warnings=[{code:"redundancy_lost",text:"Потоки ETF идут с одного источника из трёх (16.12)",affects:["etf_regime"]}];s.metrics.find(x=>x.id==="trend_regime").stale=true;s.decision.quality={status:"degraded"};s.quality_reasons=[{code:"a",text:"раз"},{code:"b",text:"два"}];s.sources={a:{state:"ok",legs:[{state:"ok"},{state:"fail",error:"HTTP 503"}]},b:{state:"ok"},c:{state:"fail"}};
  const D=V.dataOf(s,now);assert.deepEqual([D.word,D.ok,D.reasons,D.notes.map(plain),D.live,D.total,D.bad.map(x=>x.id)],["есть оговорка",false,["раз","два"],["Потоки ETF идут с одного источника из трёх (16.12)","Доля посчитана на запоздавших данных: Тренд цены биткоина"],2,3,["a","c"]],"даты в тексте сборщика не превращаются в дроби");
  s.decision.quality.status="good";s.metrics.find(x=>x.id==="trend_regime").stale=false;assert.deepEqual([V.dataOf(s,now).word,V.dataOf(s,now).reasons],["данные в порядке",[]]);assert.deepEqual(V.marketOf(s).find(g=>g.id==="demand").main.find(x=>x.id==="etf_regime").warn.map(plain),["Потоки ETF идут с одного источника из трёх (16.12)"]);
  const leg=(...ok)=>ok.map((x,i)=>({name:"нога "+i,state:x?"ok":"fail"}));assert.deepEqual([{state:"ok",legs:leg(1,1,0)},{state:"ok",legs:leg(0,1,0)},{state:"ok"},{state:"stale",legs:leg(1,1,1)},{state:"неведомое"}].map(V.srcState),["ok","partial","ok","stale","fail"]);
  // Исполнение: у круглосуточного рынка нет сессий, порог отклонения — из контракта.
  assert.equal(plain(V.executionSentence({tranches:3})),"Вверх — тремя частями, по одной в сутки со следующего дня, вниз — сразу. Между сменами доли выравнивать, когда она ушла от цели больше чем на 15 п.п. Свободные деньги — в доходный инструмент, без плеча.");for(const bad of [2.5,0,"3",11])assert.equal(V.executionSentence({tranches:bad}),V.executionSentence());assert.equal(V.tactOf(s),15);
}
// ---------- 6. Снимок перечитывается: 304 оставляет прежний, 200 заменяет, отказ сети не стирает страницу ----------
{
  let clock=1e12;const now=()=>clock,calls=[],res=(status,body,etag)=>({status,ok:status>=200&&status<300,json:async()=>body,headers:{get:k=>k==="etag"?etag:null}});let reply=()=>res(200,{generated_at:"A"},'"a"');const stub=async(url,opt)=>{calls.push({url,opt});return reply()};
  let st=await V.pullSnapshot({snap:null,etag:null,okAt:0,err:null},stub,now);assert.deepEqual([st.snap.generated_at,st.changed,st.etag,st.okAt],["A",true,'"a"',1e12]);assert.match(calls[0].url,/^\.\/snapshot\.json\?ts=\d+$/);assert.deepEqual([calls[0].opt.cache,calls[0].opt.headers],["no-store",{}]);
  clock+=3e5;reply=()=>res(304,null,'"a"');st=await V.pullSnapshot(st,stub,now);assert.deepEqual([calls[1].opt.headers,st.snap.generated_at,st.changed,st.okAt],[{"If-None-Match":'"a"'},"A",false,clock],"304 — успешная сверка: метка связи обновляется");
  clock+=3e5;reply=()=>{throw new Error("сеть недоступна")};st=await V.pullSnapshot(st,stub,now);assert.deepEqual([st.snap.generated_at,st.err,st.okAt],["A","сеть недоступна",clock-3e5]);clock+=3e5;reply=()=>res(503,{},null);st=await V.pullSnapshot(st,stub,now);assert.deepEqual([st.err,st.snap.generated_at],["HTTP 503","A"]);
  clock+=3e5;reply=()=>res(200,{generated_at:"B"},'"b"');st=await V.pullSnapshot(st,stub,now);assert.deepEqual([st.snap.generated_at,st.changed,st.err,st.etag],["B",true,null,'"b"']);assert.ok(V.POLL_MS>0&&V.POLL_MS<=15*60e3,"вкладка перечитывает снимок не реже, чем сервер его выпускает");
}
if(pageWarnings.length)console.error("Страница споткнулась на закоммиченном снимке (не фатально):\n- "+pageWarnings.join("\n- "));
console.log("Page view tests OK: действие, причины, условия, полы, пауза, прогноз, путь доли, показатели, журнал, результат, руководство");

/*
 * Боевое решение по набору btc-decision-suite-v3 (выпуск 2.15.0).
 *
 * Модуль ничего не решает: решает движок docs/policy-v3-candidate.mjs, тот же, что с 13.10.2026
 * считал теневую линию policy_v3_shadow. Здесь его ответ («вид линии») превращается в запись
 * решения прежней формы — её читают витрина, уведомления, монитор и сторож, — и проверяется, что
 * запись воспроизводится правилом набора.
 *
 * Чистые функции, без сети и часов: время и входы передаются явно.
 */

import { createHash } from "node:crypto";
import { POLICY_V1, allocationDecisionV1 } from "../docs/policy-v1.mjs";
import { POLICY_SUITE_V1 } from "../docs/policy-suite-v1.mjs";
import { POLICY_SUITE_V3, policySuiteContractV3 } from "../docs/policy-suite-v3.mjs";
import { POLICY_V3_CANDIDATE, allocationDecisionV3, policyV3CandidateMetadata } from "../docs/policy-v3-candidate.mjs";

// Тот же канонический вид и тот же хэш, что в forward-monitor-v1.mjs (импорт оттуда дал бы цикл).
function stableStringify(value){
  if(value===undefined)return "null";
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return`[${value.map(stableStringify).join(",")}]`;
  return`{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
}
const sha256=value=>createHash("sha256").update(typeof value==="string"?value:stableStringify(value)).digest("hex");
export const policySuiteDigestV3=()=>sha256(policySuiteContractV3());

const isObject=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const isNum=x=>typeof x==="number"&&Number.isFinite(x);
const num=x=>isNum(x)?x:null;
const str=x=>typeof x==="string"&&x?x:null;
const iso=t=>new Date(t).toISOString();
// Метаданные правила аллокации для снимка: движок кандидата, поставленный на бой набором v3.
// Сам модуль движка не правится (его статус там — «теневой кандидат»): боевым его делает набор.
export function liveAllocationMetadataV3(){return{...policyV3CandidateMetadata(),status:"live",live_suite:POLICY_SUITE_V3.id,live_approved_at:POLICY_SUITE_V3.approved_at};}
export const LIVE_REGIMES_V3=Object.freeze(["defensive","deteriorating","transition","unconfirmed_positive","constructive"]);
const EMERGENCY="emergency",CHEAP_SCORE=1;

// Наборы, решения которых эта версия кода умеет проверять. Боевой — один; прежний остаётся
// известным: его решения лежат в журнале, в опоре и в снимке, с которого стартует выпуск.
export const LIVE_SUITE_ID_V3=POLICY_SUITE_V3.id;
export const KNOWN_SUITE_HASHES=Object.freeze({[POLICY_SUITE_V1.id]:POLICY_SUITE_V1.contract_sha256,[POLICY_SUITE_V3.id]:POLICY_SUITE_V3.contract_sha256});
// Хэши прежних ревизий боевого набора (ревизия 1 от 20.11.2026, ревизия 2 от 05.12.2026). Решение такой ревизии
// воспроизводится нынешним правилом доли, но боевым не считается: только стартовый снимок выпуска.
export const SUPERSEDED_SUITE_HASHES_V3=Object.freeze((POLICY_SUITE_V3.superseded_revisions||[]).map(r=>r.contract_sha256));
const supersededV3=d=>isObject(d)&&d.policy_id===POLICY_SUITE_V3.id&&SUPERSEDED_SUITE_HASHES_V3.includes(d.policy_hash);

// Когда решение ПРЕЖНЕГО набора допустимо в проверяемом снимке. Боевой набор один — v3; снимок с
// решением набора v1 законен только как стартовый: он лежит в репозитории и на витрине до первого
// сбора новым кодом. strict — проверка, которая стартового снимка видеть не может: кандидат на
// публикацию (REQUIRE_LIVE=1) и снимок, переживший окно выпуска. Общее правило для гейта публикации
// и сторожа: разойдись они, сбор либо не стартовал бы после выпуска, либо пропускал бы откат.
// Выпуск 2.16.0: так же — решение прежней ревизии набора v3 (тот же id, хэш из superseded_revisions).
export function acceptsSupersededSuiteV3(decision,{strict=false}={}){
  return strict!==true&&isObject(decision)&&(decision.policy_id===POLICY_SUITE_V1.id||supersededV3(decision));
}
// Опубликованные метаданные прежних ревизий набора (поля policy и policy_suite снимка) — по хэшу контракта.
// Стартовый снимок выпуска несёт их; гейт публикации сверяет их так же строго, как метаданные боевой ревизии.
export const SUPERSEDED_PUBLISHED_V3=Object.freeze({
  "8bee895487aece7561e2aa347f205b36b3800bf13fa82987b6ea29b084e422ab":Object.freeze({
    policy:Object.freeze({id:"btc-decision-suite-v3-candidate",version:1,revision:2,revised:"2026-11-09",status:"live",created:"2026-10-10",base_suite:"btc-decision-suite-v1",live_suite:"btc-decision-suite-v3",live_approved_at:"2026-11-20"}),
    policy_suite:Object.freeze({id:"btc-decision-suite-v3",version:3,status:"live",approved_at:"2026-11-20",historical_recalibration:"disabled",supersedes:"btc-decision-suite-v1",decision_engine_id:"btc-decision-suite-v3-candidate",decision_engine_revision:2,engine_module_sha256:"8a3f1aec058428a65065fff7b59bd2637c788bbf1cdc1434623040ac71ddd3c0",model_policy_id:"btc-model-policy-v1",execution_policy_id:"btc-execution-policy-v1",contract_sha256:"8bee895487aece7561e2aa347f205b36b3800bf13fa82987b6ea29b084e422ab"}),
  }),
  "ba35a89352b7e2d903b9c0cdc89c9fa2534fe077b325502e1682a2c93824fb28":Object.freeze({
    policy:Object.freeze({id:"btc-decision-suite-v3-candidate",version:1,revision:3,revised:"2026-12-05",status:"live",created:"2026-10-10",base_suite:"btc-decision-suite-v1",live_suite:"btc-decision-suite-v3",live_approved_at:"2026-11-20"}),
    policy_suite:Object.freeze({id:"btc-decision-suite-v3",version:3,revision:2,revised_at:"2026-12-05",status:"live",approved_at:"2026-11-20",historical_recalibration:"disabled",supersedes:"btc-decision-suite-v1",decision_engine_id:"btc-decision-suite-v3-candidate",decision_engine_revision:3,engine_module_sha256:"ae798b38687df30eabcd4c2aa5872f4216d9c8df932630d8bee6ee8a0075eaac",model_policy_id:"btc-model-policy-v1",execution_policy_id:"btc-execution-policy-v1",contract_sha256:"ba35a89352b7e2d903b9c0cdc89c9fa2534fe077b325502e1682a2c93824fb28",superseded_revisions:Object.freeze([Object.freeze({revision:1,approved_at:"2026-11-20",engine_revision:2,engine_module_sha256:"8a3f1aec058428a65065fff7b59bd2637c788bbf1cdc1434623040ac71ddd3c0",contract_sha256:"8bee895487aece7561e2aa347f205b36b3800bf13fa82987b6ea29b084e422ab",last_commit:"ed5784d45c86b19109f65f77622fe93687545e1f"})])}),
  }),
});
// Что обязан нести снимок с решением прежней ревизии v3: {suite:{id,contract_sha256}, policy, policy_suite}; null — не она.
export function supersededMetadataV3(decision){
  if(!supersededV3(decision))return null;
  const published=SUPERSEDED_PUBLISHED_V3[decision.policy_hash];
  return published?{suite:{id:POLICY_SUITE_V3.id,contract_sha256:decision.policy_hash},policy:published.policy,policy_suite:published.policy_suite}:null;
}
// Хэш контракта, которым обязан быть подписан принятый прежний снимок: набора v1 или прежней ревизии v3.
export function supersededSuiteHashV3(decision){
  return !isObject(decision)?null:decision.policy_id===POLICY_SUITE_V1.id?POLICY_SUITE_V1.contract_sha256:supersededV3(decision)?decision.policy_hash:null;
}

// «Дёшево» движок решает сам (согласие двух окон MVRV) и записывает баллом оценки: +1 ставится
// только при cheap. Перцентили в записи округлены, поэтому признак берётся из балла, а не из них.
const cheapOf=record=>isObject(record)?record.families?.valuation?.v3===CHEAP_SCORE:null;
// Пол капитуляции стоит ли (ревизия 3: держится до третьего фикса подряд без «дёшево»). Запись прежней
// ревизии поля не знает — там пол стоял ровно тогда, когда фикс был «дёшево».
const capitulationActive=inputs=>isObject(inputs?.capitulation_floor)?inputs.capitulation_floor.active===true:inputs?.cheap===true;

function regimeTargets(floorCloses,cheap){
  const out={[EMERGENCY]:POLICY_V1.ladder.emergency};
  for(const strategic of LIVE_REGIMES_V3)out[strategic]=allocationDecisionV3({strategic,floorCloses,cheap:cheap===true}).target_pct;
  return out;
}

/*
 * Запись боевого решения.
 *   v1Decision — запись решения прежнего набора на этом же прогоне: из неё берутся краткосрочный
 *                режим и оценка качества входов (покрытие, несвежие источники, пересмотры);
 *   view       — вид линии policy_v3_shadow из прогона движка вариантов; null — движок не ответил.
 * Цели нет (движок не ответил, фикс без данных, до первого режима v1) — решение на паузе: витрина
 * цель не показывает, монитор держит прежнюю долю.
 */
// integrity — результат integrityConfirmStepV3 этого прогона (ревизия 3): его счёт снимков с разбросом
// площадок переносится в записи решения к следующему прогону; null — сборщик его не посчитал.
// degradedInputs — сколько входов правила сборщик прочитал с правкой, понижающей качество (сутки перекладки бирж).
export function buildLiveDecisionV3({generatedAt,v1Decision,view=null,engineError=null,integrity=null,degradedInputs=0}={}){
  const v=isObject(view)?view:null,policyHash=POLICY_SUITE_V3.contract_sha256;
  const state=str(v?.state),hard=state===EMERGENCY,known=hard||LIVE_REGIMES_V3.includes(state);
  const target=num(v?.target_pct),actionable=known&&target!==null&&target>=0&&target<=100;
  const strategic=known?state:"insufficient",tactical=v1Decision?.tactical??null;
  const record=isObject(v?.inputs)?v.inputs:null,floorCloses=Number.isInteger(v?.floor?.closes)&&v.floor.closes>=0?v.floor.closes:0,cheap=cheapOf(record);
  const cap=isObject(v?.capitulation)?{active:v.capitulation.active===true,clear_fixes:Number.isInteger(v.capitulation.clear_fixes)?v.capitulation.clear_fixes:0,need:num(v.capitulation.need)}:null;
  const streak=isObject(integrity?.streak)&&typeof integrity.streak.since==="string"&&Number.isInteger(integrity.streak.snapshots)?{since:integrity.streak.since,snapshots:integrity.streak.snapshots}:null;
  const integrityOut=isObject(integrity)&&typeof integrity.state==="string"?{state:integrity.state,by:str(integrity.by),streak}:null;
  const overlays=hard?["emergency_override"]:Array.isArray(v?.binding_overlays)?v.binding_overlays.filter(x=>typeof x==="string"):[];
  const codes=(Array.isArray(v?.reason_codes)?v.reason_codes.filter(x=>typeof x==="string"):[]).slice(0,24);
  if(!actionable)codes.unshift(!v?(engineError?"live_engine_failed":"live_engine_not_run"):!known?"waiting_first_regime":"no_target_on_fix");
  const status=actionable?"actionable":"paused";
  const base=!actionable?null:hard?POLICY_V1.ladder.emergency:num(v.base_target_pct);
  const inputs={
    strategic,candidate:str(v?.candidate),floor_closes:floorCloses,cheap,capitulation_floor:cap,integrity:integrityOut,
    // Воспроизводимо правилом набора всё, что решено на фиксе. До первого фикса линия держит цель,
    // унаследованную при рождении, — её правило набора не выводит.
    reproducible:actionable&&!hard&&record!==null,
    fix_at:str(v?.fix_at),next_fix_at:str(v?.next_fix_at),pending:isObject(v?.pending)?{candidate:str(v.pending.candidate),fixes:num(v.pending.fixes),need:num(v.pending.need)}:null,
    mvrv_percentile:num(record?.mvrv_percentile),mvrv_percentile_deep:num(record?.mvrv_percentile_deep),deep_window_used:typeof record?.deep_window_used==="boolean"?record.deep_window_used:null,
    recovery_state:str(record?.recovery?.state),macro_shock_state:str(record?.macro_shock_state),
  };
  const q=v1Decision?.quality||{},coverageOk=q.critical_coverage_ok===true,degraded=Math.max(0,Number(degradedInputs)||0);
  const quality={
    status:!coverageOk||!actionable?"paused":(Number(q.stale_or_partial_sources)||0)||(Number(q.quality_affecting_revision_alerts)||0)||degraded?"degraded":"good",
    critical_coverage_ok:coverageOk,stale_or_partial_sources:Number(q.stale_or_partial_sources)||0,revision_alerts:Number(q.revision_alerts)||0,
    quality_affecting_revision_alerts:Number(q.quality_affecting_revision_alerts)||0,audit_revision_alerts:Number(q.audit_revision_alerts)||0,
    ...(degraded?{degraded_inputs:degraded}:{}),
  };
  // Хэш входов: то, что прочитал движок на фиксе, плюс обязательства прежней записи (её input_hash
  // покрывает баллы всех карточек и винтажи источников этого прогона).
  const inputHash=sha256(JSON.parse(JSON.stringify({generated_at:generatedAt,regime:{strategic,tactical},live_inputs:inputs,engine_inputs_sha256:record?sha256(record):null,v1_input_hash:v1Decision?.input_hash??null})));
  const targetOut=actionable?target:null;
  const stateHash=sha256({policy_hash:policyHash,status,strategic,tactical,base_target_pct:base,target_pct:targetOut,binding_overlays:actionable?overlays:[]});
  const decision={
    schema:1,decided_at:generatedAt,policy_id:POLICY_SUITE_V3.id,policy_hash:policyHash,input_hash:inputHash,state_hash:stateHash,
    status,strategic,tactical,base_target_pct:base,target_pct:targetOut,
    regime_targets_pct:regimeTargets(floorCloses,cap?cap.active:cheap),binding_overlays:actionable?overlays:[],reason_codes:[...new Set(codes)],inputs,quality,
  };
  decision.decision_hash=sha256(decision);
  return decision;
}

// Проверка записи правилом набора, названного в ней самой. Возвращает {ok, suite, reason}.
// Набор v1 проверяется как раньше (allocationDecisionV1 от записанных входов), v3 — ниже.
export function reproduceDecisionV3(decision){
  const d=isObject(decision)?decision:null;
  if(!d)return{ok:false,suite:null,reason:"decision_missing"};
  if((KNOWN_SUITE_HASHES[d.policy_id]===undefined||KNOWN_SUITE_HASHES[d.policy_id]!==d.policy_hash)&&!supersededV3(d))return{ok:false,suite:d.policy_id??null,reason:"unknown_suite_or_hash"};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(d.policy_id===POLICY_SUITE_V1.id){
    const r=allocationDecisionV1({strategic:d.inputs?.strategic,recoveryState:d.inputs?.recovery_state,macroShockState:d.inputs?.macro_shock_state,mvrvPercentile:d.inputs?.mvrv_percentile});
    return{ok:same([r.status,r.base_target_pct,r.target_pct,r.binding_overlays],[d.status,d.base_target_pct,d.target_pct,d.binding_overlays]),suite:d.policy_id,reason:"v1_allocation"};
  }
  if(d.status==="paused")return{ok:d.target_pct===null&&d.base_target_pct===null&&same(d.binding_overlays,[]),suite:d.policy_id,reason:"paused"};
  if(d.status!=="actionable")return{ok:false,suite:d.policy_id,reason:"unknown_status"};
  // Ревизия 3: «ждёт подтверждения» и аварийный режим взаимоисключающи — запись, где они встретились, неверна.
  const integrityState=d.inputs?.integrity?.state;
  if(d.strategic===EMERGENCY)return{ok:integrityState!=="pending"&&d.target_pct===POLICY_V1.ladder.emergency&&d.base_target_pct===POLICY_V1.ladder.emergency&&same(d.binding_overlays,["emergency_override"]),suite:d.policy_id,reason:"emergency"};
  if(integrityState==="fired")return{ok:false,suite:d.policy_id,reason:"integrity_fired_without_emergency"};
  if(!LIVE_REGIMES_V3.includes(d.strategic)||d.inputs?.strategic!==d.strategic)return{ok:false,suite:d.policy_id,reason:"regime_mismatch"};
  if(d.inputs.reproducible!==true)return{ok:isNum(d.target_pct)&&d.target_pct>=0&&d.target_pct<=100&&d.base_target_pct===POLICY_V3_CANDIDATE.ladder[d.strategic],suite:d.policy_id,reason:"inherited_before_first_fix"};
  const capOn=capitulationActive(d.inputs),r=allocationDecisionV3({strategic:d.inputs.strategic,floorCloses:d.inputs.floor_closes,cheap:capOn});
  const targets=regimeTargets(d.inputs.floor_closes,capOn);
  return{ok:same([r.base_target_pct,r.target_pct,r.binding_overlays],[d.base_target_pct,d.target_pct,d.binding_overlays])&&same(targets,d.regime_targets_pct),suite:d.policy_id,reason:"v3_allocation"};
}

// Карта «блок.семья → карточка» из голосующих среднесрочных карточек: имена для текста причин.
function familyCards(metrics){
  const map=new Map();
  for(const m of Array.isArray(metrics)?metrics:[])if(m?.vote&&m.strategic!==false&&m.block&&m.family&&m.score!==undefined&&!map.has(`${m.block}.${m.family}`))map.set(`${m.block}.${m.family}`,{id:m.id??null,name:m.name??null});
  return map;
}

// Снимок того, на чём принят фикс: баллы всех семей как их прочитал движок, блоки, детекторы,
// оценка, ступень пола. Хранится в состоянии режима и сравнивается со следующим фиксом.
export function fixSnapshotV3(calc,view){
  if(!isObject(calc)||!isObject(calc.families))return null;
  const round=x=>isNum(x)?Math.round(x*100)/100:null,families={};
  for(const [block,scores] of Object.entries(calc.families))families[block]=Object.fromEntries(Object.entries(scores||{}).map(([family,score])=>[family,num(score)]));
  return{
    families,blocks:Object.fromEntries(Object.entries(calc.blocks||{}).map(([k,v])=>[k,round(v)])),
    recovery_state:str(calc.recovery?.state),macro_shock_state:str(calc.macro_shock_state),
    mvrv_percentile:round(calc.record?.mvrv_percentile),mvrv_percentile_deep:round(calc.record?.mvrv_percentile_deep),
    floor_closes:Number.isInteger(view?.floor?.closes)?view.floor.closes:0,cheap:calc.valuation?.cheap===true,
    // Какой ревизией движка посчитан фикс: разница баллов двух ревизий — правило, а не рынок (выпуск 2.17.0).
    engine_revision:POLICY_V3_CANDIDATE.revision,
  };
}
// Снимки фиксов до выпуска 2.17.0 ревизии не называли — это ревизия 3 движка.
const ENGINE_REVISION_BEFORE_2170=3;
const sameRules=(a,b)=>(num(a?.engine_revision)??ENGINE_REVISION_BEFORE_2170)===(num(b?.engine_revision)??ENGINE_REVISION_BEFORE_2170);

// Снимок фикса из записи движка (вид линии, поле inputs) — неполный: без баллов семей, которые
// движок берёт готовыми. Отмечен partial.
export function fixFromRecordV3(view){
  const r=isObject(view?.inputs)?view.inputs:null;
  if(!r||!isObject(r.blocks))return null;
  const own=key=>num(r.families?.[key]?.v3),pick=o=>Object.fromEntries(Object.entries(o).filter(([,x])=>x!==null));
  return{
    families:{demand:pick({exchange_supply:own("exchange_supply")}),cycle:pick({valuation:own("valuation"),network:own("network"),trend:own("trend")})},
    blocks:Object.fromEntries(Object.entries(r.blocks).map(([k,x])=>[k,num(x)])),
    recovery_state:str(r.recovery?.state),macro_shock_state:str(r.macro_shock_state),
    mvrv_percentile:num(r.mvrv_percentile),mvrv_percentile_deep:num(r.mvrv_percentile_deep),
    floor_closes:Number.isInteger(view?.floor?.closes)?view.floor.closes:0,cheap:cheapOf(r)===true,partial:true,
  };
}

/*
 * Состояние боевого среднесрочного режима в прежней форме regime_meta.strategic.
 *   count — сколько фиксов подряд движок видит этого кандидата; since — фикс, на котором он появился;
 *   hold_until — время следующего фикса, пока повышение ждёт подтверждения (нижняя граница, как и была);
 *   fix — снимок последнего состоявшегося фикса (для причин смены режима и оверлея).
 * `calc` передаётся только на прогоне, где фикс состоялся (evaluateV3Inputs на тех же входах).
 */
export function liveRegimeMetaV3({decision,view=null,previousMeta=null,now,calc=null,metrics=null}={}){
  const v=isObject(view)?view:null,prev=isObject(previousMeta)&&typeof previousMeta.fix_at==="string"?previousMeta:null;
  const state=decision?.strategic??"insufficient",candidate=str(v?.candidate)??state,fixAt=str(v?.fix_at);
  const newFix=fixAt!==null&&fixAt!==(prev?.fix_at??null),same=prev!==null&&prev.candidate===candidate;
  const count=same?(Number(prev.count)||1)+(newFix?1:0):1,since=same&&str(prev.since)?prev.since:fixAt??iso(now);
  const pending=isObject(v?.pending)?{candidate:str(v.pending.candidate),fixes:num(v.pending.fixes),need:num(v.pending.need)}:null;
  // Снимка прошлого фикса может не быть: первый прогон после выпуска (фикс делал прежний код) или
  // отказ расчёта на фиксе. Тогда берётся то, что движок сам записал о своём последнем фиксе, —
  // блоки, детекторы, оценка и четыре семьи, которые он считает сам; остальные семьи появятся на
  // следующем фиксе.
  const made=newFix&&calc?fixSnapshotV3(calc,v):null;
  const fix=made??prev?.fix??fixFromRecordV3(v);
  // РАЗНИЦА ДВУХ ПОСЛЕДНИХ ФИКСОВ (выпуск 2.15.1). Считается на прогоне, где фикс состоялся и есть оба
  // снимка — этого фикса и прошлого, — и переносится до следующего фикса: по ней уведомления называют,
  // какой вход сдвинулся, когда записи журнала смен цели об этом шаге нет (цель не менялась либо бот
  // пропустил прогон). null — разницу посчитать не из чего: фикс без расчёта, прошлого снимка нет.
  // Справочное поле не имеет права уронить состояние режима: отказ расчёта разницы — её отсутствие.
  let diff=null;
  try{diff=made&&prev?.fix?fixDiffV3(prev.fix,made,metrics):null;}catch{diff=null;}
  const carried=!newFix&&isObject(prev?.fix_diff)&&prev.fix_diff.at===fixAt?prev.fix_diff:null;
  const fixDiff=diff?{...diff,at:fixAt,from_at:str(prev.fix_at)}:carried;
  return{
    state,candidate,count,since,downStreak:0,anchor:state,
    ...(pending&&str(v?.next_fix_at)?{hold_until:v.next_fix_at}:{}),
    fix_at:fixAt,next_fix_at:str(v?.next_fix_at),pending,
    floor:{closes:Number.isInteger(v?.floor?.closes)?v.floor.closes:0,level_pct:num(v?.floor?.level_pct)},
    fix,fix_diff:fixDiff,
  };
}

// Сколько семей несёт разница фиксов: всего голосующих среднесрочных семей двенадцать, больше не бывает.
const FIX_DIFF_MAX_FAMILIES=12;
// Что изменилось между двумя фиксами — в форме tick_diff: семьи, детекторы, оба перцентиля MVRV.
export function fixDiffV3(previousFix,currentFix,metrics){
  if(!isObject(previousFix)||!isObject(currentFix))return null;
  const cards=familyCards(metrics),families=[],detectors=[];
  for(const [block,scores] of Object.entries(currentFix.families||{}))for(const [family,to] of Object.entries(scores||{})){
    const from=previousFix.families?.[block]?.[family];
    if(isNum(from)&&isNum(to)&&from!==to){const card=cards.get(`${block}.${family}`)||{};families.push({block,family,id:card.id??null,name:card.name??null,from,to});}
  }
  for(const [id,key] of [["recovery","recovery_state"],["macro_shock","macro_shock_state"]])if(str(previousFix[key])&&str(currentFix[key])&&previousFix[key]!==currentFix[key])detectors.push({id,from:previousFix[key],to:currentFix[key]});
  const moved=key=>isNum(previousFix[key])&&isNum(currentFix[key])&&previousFix[key]!==currentFix[key]?{[key]:{from:previousFix[key],to:currentFix[key]}}:{};
  // Прошлый снимок фикса может быть неполным (partial: первый фикс после выпуска — без баллов семей,
  // которые движок берёт готовыми): тогда семьи, которых в нём нет, в разницу не попадают, и это помечено.
  return{families:families.slice(0,FIX_DIFF_MAX_FAMILIES),detectors,...moved("mvrv_percentile"),...moved("mvrv_percentile_deep"),...(previousFix.partial===true?{partial:true}:{}),source:"fix"};
}

// КАРТОЧКИ ДЕТЕКТОРОВ ТАК, КАК ИХ ЧИТАЕТ БОЕВОЕ ПРАВИЛО (выпуск 2.15.1). Сборщик публикует detectors[] по
// методике v1 — её тексты лежат в запертом разделе модели и не правятся. Здесь, вне замка, для набора v3
// пишется то, что в них стало неверно: якорь «восстановления» — по двум окнам MVRV и его пол ступенями,
// у «Дистрибуции» права на режим нет (признак reference). Состояние — из расчёта движка на этом прогоне.
// Витрина берёт карточки отсюда и сама тексты больше не правит; роль детектора (пол ступенями, «справочный»)
// она печатает отдельной строкой, поэтому в тексте карточки роль не повторяется.
const ordinalPct=n=>`${n}-го перцентиля`;
export function liveDetectorCardsV3(calc){
  if(!isObject(calc)||!isObject(calc.recovery))return null;
  const P=POLICY_V3_CANDIDATE.scoring,anchorPct=P.valuation.recovery_anchor_below_percentile,need=P.recovery?.good_min_supports??2;
  const two=calc.record?.deep_window_used===true,anchor=calc.recovery.anchor===true,supports=num(calc.recovery.supports);
  return{
    recovery:{
      state:str(calc.recovery.state),
      inputs:`оценка ${anchor?"низкая":"не низкая"}${two?(anchor?" в обоих окнах MVRV":" хотя бы в одном окне MVRV"):""} · подтверждений ${supports??"—"}/3`,
      logic:`Низкая циклическая оценка (MVRV ниже ${ordinalPct(anchorPct)}${two?" и за 4 года, и по всей истории":" за 4 года; окна всей истории сейчас нет"}) — обязательный якорь; плюс минимум ${need===2?"два подтверждения":`${need} подтверждения`} стабилизации тренда/ETF/биржевого предложения. Положительный статус поднимает защитный/ухудшающийся вердикт до переходного (не действует при сработавшем макрошоке).`,
    },
    macro_shock:{state:str(calc.macro_shock_state)},
    distribution:{
      reference:true,
      logic:"Высокая накопленная прибыль (MVRV) — обязательный якорь. Оба подтверждения (рост биржевого предложения И потеря ценовых опор) — «сработал»; одно из двух — «наблюдение».",
    },
  };
}

// КАРТОЧКА «ЦЕЛОСТНОСТИ РЫНКА» ПО БОЕВОМУ ПРАВИЛУ (выпуск 2.16.0, ревизия 3). Карточка detectors[] пишется
// запертой секцией v1: на первом снимке с разбросом площадок там «сработал», а боевое правило ждёт второго.
// Сборщик публикует detectors[] с этой карточкой, а витрина и бот читают её отсюда.
const INTEGRITY_LOGIC="Аварийный режим: депег крупного стейблкоина (≥ 10 % либо ≥ 5 % или двойной от 1 % с подтверждением рынком) — сразу; разброс цен площадок (≥ 300 б.п. в одной группе котирования или ≥ 100 б.п. в обеих) — на втором снимке подряд, не раньше чем через 10 минут после первого. Выход — первый снимок без условия.";
export function liveIntegrityCardV3(integrity){
  if(!isObject(integrity)||typeof integrity.state!=="string")return null;
  const pending=integrity.state==="pending",state=pending?"watch":["calm","watch","fired"].includes(integrity.state)?integrity.state:null;
  if(!state)return null;
  const note=pending?"разброс цен площадок выше порога — ждёт подтверждения следующим снимком; решение не меняется"
    :integrity.state==="fired"?(integrity.by==="depeg"?"депег крупного стейблкоина — аварийный режим сразу":"разброс цен площадок подтверждён вторым снимком подряд — аварийный режим")
    :null;
  return{state,pending,by:str(integrity.by),...(note?{note}:{}),...(isObject(integrity.streak)?{since:str(integrity.streak.since),snapshots:num(integrity.streak.snapshots)}:{}),logic:INTEGRITY_LOGIC};
}

// То, что боевое правило читает на ЭТОМ прогоне (решает оно на фиксе): баллы всех семей как их видит
// движок, блоки, полосы, кандидат, детекторы, оба перцентиля MVRV. Карточки снимка показывают баллы
// методики v1; для четырёх семей (сеть, биржи, оценка, тренд) движок считает свои — витрина и
// уведомления берут их отсюда.
export function liveInputsV3(calc,at,{integrity=null}={}){
  const snapshot=fixSnapshotV3(calc,null);
  if(!snapshot)return null;
  const cards=liveDetectorCardsV3(calc),integrityCard=liveIntegrityCardV3(integrity);
  const{floor_closes,recovery_state,engine_revision,...rest}=snapshot;
  return{
    at:str(at),...rest,bands:Object.fromEntries(Object.entries(snapshot.blocks).map(([k,v])=>[k,BAND(v)])),candidate:str(calc.candidate),
    recovery:{state:recovery_state,anchor:calc.recovery?.anchor===true,supports:num(calc.recovery?.supports)},
    deep_window_used:calc.record?.deep_window_used===true,closed_day:str(calc.record?.observed?.closed_day),
    // Закрытие этого дня (выпуск 2.16.0): витрина сравнивает его с ценой правила пола капитуляции.
    closed_close:num(calc.record?.families?.trend?.close),
    detectors:cards&&integrityCard?{...cards,integrity:integrityCard}:cards,
  };
}

const BAND=score=>!isNum(score)?"unknown":score>=20?"supportive":score<=-20?"adverse":"neutral";

/*
 * Рождение кандидата боевого режима — в форме regime_birth.strategic. Новая запись появляется на
 * фиксе, где кандидат сменился; причина — разница с предыдущим фиксом. В остальных прогонах
 * переносится прежняя запись.
 */
export function liveRegimeBirthV3({previousBirth=null,previousMeta=null,meta,metrics,now,price}={}){
  const prev=isObject(previousMeta)&&typeof previousMeta.fix_at==="string"?previousMeta:null;
  if(!isObject(meta))return previousBirth??null;
  const changed=prev!==null&&meta.fix_at!==prev.fix_at&&meta.candidate!==prev.candidate;
  // Переносится только запись о ТЕКУЩЕМ кандидате и не из будущего — как в buildRegimeBirthV1: запись о
  // другом кандидате (в том числе рождённая прежним набором правил) читателя обманула бы.
  const t=now instanceof Date?now.getTime():typeof now==="string"?Date.parse(now):now;
  const carried=isObject(previousBirth)&&previousBirth.candidate===meta.candidate&&!(Date.parse(previousBirth.t)>t)?previousBirth:null;
  if(!changed)return carried;
  // Первый фикс новой ревизии: баллы двух фиксов посчитаны разными правилами, и причиной названо правило.
  if(prev.fix&&meta.fix&&!sameRules(prev.fix,meta.fix))return{t:iso(now),candidate:meta.candidate,from_candidate:prev.candidate,price:num(price),blocks:{},families:[],detectors:[],note:"rules"};
  const diff=fixDiffV3(prev.fix,meta.fix,metrics),blocks={};
  for(const key of Object.keys(meta.fix?.blocks||{})){
    const from=prev.fix?.blocks?.[key],to=meta.fix.blocks[key];
    // Как в buildRegimeBirthV1: блок записывается при любой смене балла; полосы — для текста причины.
    if(isNum(from)&&isNum(to)&&from!==to)blocks[key]={from,to,band_from:BAND(from),band_to:BAND(to)};
  }
  // Семья без голоса (ревизия 3 набора: биржевое предложение) полосу блока не сдвигает и причиной смены режима не бывает.
  const voting=(diff?.families||[]).filter(f=>!POLICY_V3_CANDIDATE.scoring.non_voting_families.includes(f.family));
  return{t:iso(now),candidate:meta.candidate,from_candidate:prev.candidate,price:num(price),blocks,families:voting.slice(0,8),detectors:diff?.detectors||[],note:diff?null:"no_previous_fix"};
}

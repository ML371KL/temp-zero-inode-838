/*
 * СИНТЕТИЧЕСКИЙ СНИМОК ДЛЯ ТЕСТОВ СТРАНИЦЫ: баллы, цена и состояние правила задаёт тест, решение по ним принимает движок. Закоммиченный
 * снимок и рабочий кэш не читаются, часы — NOW, поэтому тесты не зависят от дня, в который их запустили.
 */
import * as E from "../docs/policy-v3-candidate.mjs";
import { SCORE_FAMILIES, SCORE_NAMES, encodeScore } from "../docs/score-line-v1.mjs";
import { POLICY_SUITE_V3 } from "../docs/policy-suite-v3.mjs";
process.env.TZ="UTC"; // слова «сегодня» и «завтра» зависят от пояса; страницу в других поясах гоняет page-view-test
export const DAY=864e5,NOW=Date.parse("2027-01-10T09:30:00Z"),mute=E.POLICY_V3_CANDIDATE.scoring.non_voting_families,LAD=E.POLICY_V3_CANDIDATE.ladder,CAP=E.POLICY_V3_CANDIDATE.capitulation_floor_pct;
export const all=v=>Object.fromEntries(SCORE_NAMES.map(k=>[k,v])),days=(n,v)=>Array.from({length:n},()=>all(v)),byBlock=(f,ex=f.exchange_supply??-1)=>{const o=Object.fromEntries(Object.entries(SCORE_FAMILIES).map(([b,l])=>[b,Object.fromEntries(l.map(k=>[k,f[k]]))]));o.demand.exchange_supply=ex;return o};
export const PX={cheap:45000,anchor:63000,dear:110000,top:121000};
// Перцентиль оценки и балл тренда при цене p — так, как их ставит правило: пороги оценки в PX, средние — d и w.
export const pctOf=p=>p<=PX.cheap?5:p<PX.anchor?15:p<PX.dear?50:p<PX.top?85:97,trendOf=(p,d,w)=>p>d&&p>w?2:p>d||p>w?0:-1;
export const readAt=(f,p,d,w)=>{const v=E.scoreValuationV3({percentile:pctOf(p),percentileDeep:pctOf(p)}),x={...f,valuation:v.score,trend:trendOf(p,d,w)};return{f:x,v}};
// Шесть решений подряд при неизменных баллах — функциями движка по семьям. Независимая сверка для pathFor, который идёт от зон.
export function future(st,f,v,n=6,shockOff=false){
  let s={s:st.s,p:st.p??null,n:st.n??0},fl=st.fl??0,cap={cf:st.cf??0,cx:st.cx??0};const F=byBlock(f),out=[],shock=shockOff?"calm":E.macroShockStateV1Port(F.macro),rec=E.recoveryStateV1Port({anchor:v.anchor,trend:F.cycle.trend,etf:F.demand.etf,exchangeSupply:F.demand.exchange_supply}).state;
  for(let i=0;i<n;i++){const c=E.strategicCandidateV1Port({families:F,criticalOk:true,macroShockState:shock,distributionState:"calm",recoveryState:rec,exclude:mute});s=E.dailyHysteresisStepV3(s,c,{consecutive:true});fl=rec==="good"&&shock!=="fired"?Math.min(3,fl+1):0;cap=E.capitulationFloorStepV3(cap,v.cheap,{consecutive:true});out.push(E.allocationDecisionV3({strategic:s.s,floorCloses:fl,cheap:cap.cf===1}).target_pct)}
  return out;
}
// rows — баллы по дням от старых к новым (последний — вчера), live — семьи сейчас (оценку и тренд ставит цена, если не сказано raw).
export function snap({rows=[],live={},close=50000,price=close,d=close/.9,w=close/.8,ma200w=5,raw=false,st=null,prices,lines=true,facts=null,...o}={}){
  const n=rows.length,from=new Date(Math.floor(NOW/DAY-n)*DAY).toISOString().slice(0,10),fam=Object.fromEntries(SCORE_NAMES.map(k=>[k,rows.map(r=>r===null?"-":encodeScore(r[k])).join("")])),base={...all(0),...live},R=readAt(base,close,d,w),f=raw?base:R.f,v=R.v,families=byBlock(f),blocks=E.blockScoresV1Port(families,mute);
  const shock=E.macroShockStateV1Port(families.macro),rec=E.recoveryStateV1Port({anchor:v.anchor,trend:f.trend,etf:f.etf,exchangeSupply:families.demand.exchange_supply}),cand=E.strategicCandidateV1Port({families,criticalOk:true,macroShockState:shock,distributionState:"calm",recoveryState:rec.state,exclude:mute}),S={s:cand,p:null,n:0,fl:0,cf:v.cheap?1:0,cx:0,...st},A=E.allocationDecisionV3({strategic:S.s,floorCloses:S.fl,cheap:S.cf===1}),p=pctOf(close),cap={active:S.cf===1,clear_fixes:S.cx,need:3},pending=S.p?{candidate:S.p,fixes:S.n,need:2}:null,next="2027-01-11T06:00:00.000Z";
  return{version:"9.9.9",generated_at:new Date(NOW).toISOString(),price,regime:{strategic:S.s,tactical:"balanced"},regime_meta:{strategic:{state:S.s,candidate:cand,pending,next_fix_at:next,floor:{closes:S.fl,level_pct:A.floor_level_pct}}},
    decision:{policy_id:POLICY_SUITE_V3.id,policy_hash:POLICY_SUITE_V3.contract_sha256,status:"actionable",quality:{status:"good"},strategic:S.s,target_pct:A.target_pct,base_target_pct:A.base_target_pct,binding_overlays:A.binding_overlays,regime_targets_pct:Object.fromEntries(Object.keys(LAD).map(k=>[k,k==="emergency"?LAD[k]:E.allocationDecisionV3({strategic:k,floorCloses:S.fl,cheap:S.cf===1}).target_pct])),inputs:{mvrv_percentile:p,mvrv_percentile_deep:p,deep_window_used:true,cheap:v.cheap,floor_closes:S.fl,capitulation_floor:cap,pending,next_fix_at:next,recovery_state:rec.state,macro_shock_state:shock}},
    live_inputs:{families,blocks,candidate:cand,mvrv_percentile:p,mvrv_percentile_deep:p,deep_window_used:true,cheap:v.cheap,recovery:rec,macro_shock_state:shock,detectors:{}},
    blocks:{},metrics:[],detectors:[],rule_facts:{trend:{close_usd:close,to_200d_pct:(close/d-1)*100,to_20w_pct:(close/w-1)*100,to_200w_pct:ma200w}},
    valuation_levels:{deep:{used:true},realized_price_usd:48000,levels:[{key:"capitulation_floor",rule_price_usd:PX.cheap},{key:"recovery_anchor",rule_price_usd:PX.anchor},{key:"valuation_gate",price_usd:PX.dear},{key:"euphoria",price_usd:PX.top}]},
    monitoring:{health:{operational_status:"healthy"},target_change_log:[],daily:[]},
    score_days:{from,price:rows.map((r,i)=>r===null?null:prices?.[i]??60000),fam,facts:facts??[]},price_lines:lines?{from,ma_200w:rows.map((_,i)=>40000+i*10),ma_200d:rows.map(()=>55000),cost:rows.map(()=>48000)}:null,...o};
}

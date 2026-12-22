/*
 * ПОЛЯ ДЛЯ СТРАНИЦЫ, вне решения: путь доли, график цикла и числа правила. Решение собрано раньше и их не читает; отказ
 * расчёта — null, страница без них работает.
 *
 * ПУТЬ ДОЛИ (target_path) — что сделает правило, если цена и данные не изменятся. Меняется при этом одно: средняя цена
 * покупки всей сети сползает своим темпом, MVRV растёт сам, и «дёшево» кончается. От этого зависят пол капитуляции, балл
 * оценки (а с ним блок «Цикл») и якорь восстановления. Каждый следующий фикс проходится шагами самого движка набора v3
 * (docs/policy-v3-candidate.mjs) в том же порядке, что stepV3: равенство с движком — в redesign-test.mjs.
 */
import { POLICY_V3_CANDIDATE, allocationDecisionV3, capitulationFloorStepV3, dailyHysteresisStepV3, macroShockStateV1Port, recoveryStateV1Port, scoreValuationV3, strategicCandidateV1Port } from "../docs/policy-v3-candidate.mjs";
import { mvrvFixesV1 } from "./outlook-v1.mjs";

const DAY=864e5,fin=x=>typeof x==="number"&&Number.isFinite(x),iso=t=>new Date(t).toISOString(),dayOf=t=>Math.floor(t/DAY);
const REGIMES=Object.keys(POLICY_V3_CANDIDATE.ladder).filter(x=>x!=="emergency");
export const TARGET_PATH_DAYS=60;

// view — вид боевой линии (policy_v3_shadow) на этом прогоне, calc — входы правила по текущим данным (evaluateV3Inputs).
function walkTarget({view,calc,maxDays,...series}){
  const walk=mvrvFixesV1({...series,mvrvDeep:calc.valuation?.deep_window_used?series.mvrvDeep:null,nextFixAt:view.next_fix_at,maxDays});
  if(!walk)return null;
  const exclude=POLICY_V3_CANDIDATE.scoring.non_voting_families,rungs=POLICY_V3_CANDIDATE.floor_ladder_pct.length,shock=macroShockStateV1Port(calc.families.macro),lastFix=Date.parse(view.fix_at);
  let st={s:view.state,p:view.pending?.candidate??null,n:view.pending?.fixes??0},fl=view.floor?.closes??0,cap={cf:view.capitulation?.active?1:0,cx:view.capitulation?.clear_fixes??0},shown={target_pct:view.target_pct,strategic:view.state};
  const steps=[];
  for(const[k,f]of walk.fixes.entries()){
    const consecutive=k>0||(fin(lastFix)&&dayOf(f.at)===dayOf(lastFix)+1),valuation=scoreValuationV3({percentile:f.percentile,percentileDeep:f.percentile_deep});
    const families={...calc.families,cycle:{...calc.families.cycle,valuation:valuation.score}};
    const recovery=recoveryStateV1Port({anchor:valuation.anchor,trend:families.cycle.trend,etf:families.demand.etf,exchangeSupply:families.demand.exchange_supply});
    const candidate=strategicCandidateV1Port({families,criticalOk:true,macroShockState:shock,distributionState:"calm",recoveryState:recovery.state,exclude});
    if(!REGIMES.includes(candidate))return null;
    st=dailyHysteresisStepV3(st,candidate,{consecutive});
    fl=recovery.state==="good"&&shock!=="fired"?Math.min(rungs,(consecutive?fl:0)+1):0;
    cap=capitulationFloorStepV3(cap,valuation.cheap,{consecutive});
    const a=allocationDecisionV3({strategic:st.s,floorCloses:fl,cheap:cap.cf===1});
    if(a.target_pct!==shown.target_pct||st.s!==shown.strategic)steps.push({at:iso(f.at),target_pct:a.target_pct,base_target_pct:a.base_target_pct,strategic:st.s,overlays:a.binding_overlays});
    shown={target_pct:a.target_pct,strategic:st.s};
  }
  return{until:iso(walk.fixes.at(-1).at),steps};
}
/*
 * СРОК ЗАВИСИТ ОТ ЦЕНЫ: 22.12.2026 сдвиг цены на 0,6 % перенёс снятие пола на двое суток. Поэтому рядом с путём при цене на
 * месте публикуется near — первая смена доли, если цена встанет на ±3 % от нынешней (обычный дневной ход BTC).
 */
export const TARGET_PATH_BAND_PCT=3;
export function targetPathV1({view=null,calc=null,mvrv=[],mvrvDeep=null,priceDaily=[],price=null,maxDays=TARGET_PATH_DAYS}={}){
  if(!view||!REGIMES.includes(view.state)||!fin(view.target_pct)||!calc?.families||calc.critical_ok===false||!fin(price)||!(price>0))return null;
  const at=p=>walkTarget({view,calc,mvrv,mvrvDeep,priceDaily,price:p,maxDays}),own=at(price);if(!own)return null;
  const near=[1-TARGET_PATH_BAND_PCT/100,1+TARGET_PATH_BAND_PCT/100].map(x=>{const p=price*x,first=at(p)?.steps.find(s=>s.target_pct!==view.target_pct)??null;return{price_usd:Math.round(p),at:first?.at??null,target_pct:first?.target_pct??null};});
  return{price_usd:Math.round(price),from_pct:view.target_pct,until:own.until,steps:own.steps.slice(0,12),near};
}

/*
 * ГРАФИК ЦИКЛА (cycle_chart): недельные точки за четыре года — цена закрытия, средняя за 200 недель и средняя цена
 * покупки всех монет (цена к MVRV). Последняя точка — последний закрытый день (as_of), шаг назад — семь суток;
 * дня без цены в ряду нет — null.
 */
export const CYCLE_CHART=Object.freeze({weeks:209,ma_days:1400});
export function cycleChartV1({priceDaily=[],mvrv=[],now}={}){
  const clean=a=>(Array.isArray(a)?a:[]).filter(p=>p&&fin(p.t)&&fin(p.v)&&p.v>0),today=dayOf(now),closes=clean(priceDaily).filter(p=>dayOf(p.t)<today),mv=new Map(clean(mvrv).map(p=>[dayOf(p.t),p.v]));
  if(closes.length<60)return null;
  const byDay=new Map(closes.map((p,i)=>[dayOf(p.t),i])),sums=[0];for(const p of closes)sums.push(sums.at(-1)+p.v);
  const end=dayOf(closes.at(-1).t),rows=[];
  for(let k=CYCLE_CHART.weeks-1;k>=0;k--){
    const d=end-7*k,i=byDay.get(d);if(i===undefined){if(rows.length)rows.push([null,null,null]);continue;}
    // MVRV публикуется на день позже закрытия: у последней точки берётся вчерашнее отношение.
    const m=mv.get(d)??mv.get(d-1)??null,c=mv.has(d)?closes[i].v:byDay.has(d-1)?closes[byDay.get(d-1)].v:null;
    rows.push([Math.round(closes[i].v),i+1>=CYCLE_CHART.ma_days?Math.round((sums[i+1]-sums[i+1-CYCLE_CHART.ma_days])/CYCLE_CHART.ma_days):null,m&&c?Math.round(c/m):null]);
  }
  if(rows.length<9)return null;
  return{as_of:iso(end*DAY),step_days:7,price:rows.map(r=>r[0]),ma_200w:rows.map(r=>r[1]),cost:rows.map(r=>r[2])};
}

/*
 * ЧИСЛА ПРАВИЛА (rule_facts). У трёх показателей карточка печатает не то, по чему посчитан балл: мощность сети правило берёт
 * по 30-дневным средним (карточка — по одной дневной точке, а та скачет на 8 %), тренд — по закрытому дню, позиции на CME —
 * по изменению за четыре недели (карточка — уровень). Без этих чисел строка спорит сама с собой: 22.12.2026 рядом стояли
 * «ослабевает, −15,4 %» и балл 0. calc — входы правила по текущим данным (evaluateV3Inputs), cot — отчёты CFTC.
 */
const r1=v=>fin(v)?Math.round(v*10)/10+0:null,rel=(a,b)=>fin(a)&&fin(b)&&b>0?r1((a/b-1)*100):null;
export function ruleFactsV1({calc=null,cot=[]}={}){
  const f=calc?.families?.cycle,n=calc?.network,t=calc?.trend,rows=Array.isArray(cot)?cot:[],now=rows.at(-1),was=rows.length>4?rows.at(-5):null,share=(x,a,b)=>(Number(x[a])-Number(x[b]))/x.oi*100;
  const out={
    network:fin(f?.network)&&n?{score:r1(f.network),hashrate_pct:r1(n.hashrate_change_pct),difficulty_pct:r1(n.difficulty_change_pct)}:null,
    trend:fin(f?.trend)&&fin(t?.close)?{score:r1(f.trend),close_usd:Math.round(t.close),to_20w_pct:rel(t.close,t.ma_20w),to_200d_pct:rel(t.close,t.ma_200d),to_200w_pct:rel(t.close,t.ma_200w)}:null,
    institutional:now?.oi>0&&was?.oi>0?{managers_4w_pp:r1(share(now,"assetLong","assetShort")-share(was,"assetLong","assetShort")),hedge_shorts_4w_pp:r1(share(now,"levShort","levLong")-share(was,"levShort","levLong"))}:null,
  };
  return Object.values(out).some(Boolean)?out:null;
}

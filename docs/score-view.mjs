/*
 * БАЛЛ РЫНКА НА СТРАНИЦЕ: чистые функции «снимок → модель и слова». Балл и линии — из score_days и price_lines снимка, до
 * 19.07.2026 — из неизменяемого архива (market-archive-v1.json). Ничего не решает: доля приходит готовой. «Что если» и цены, которые её
 * меняют, проходят шагами движка от нынешнего состояния (pathFor): режим, ожидание второго дня, признаки разворота, шок, оба пола.
 */
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
import { SCORE_FAMILIES, SCORE_NAMES, blockScore, decodeScore, factRowV1, marketScore } from "./score-line-v1.mjs";
import { SCORE_REFERENCE_V1 } from "./score-reference-v1.mjs";
import { allocationDecisionV3, capitulationFloorStepV3, dailyHysteresisStepV3, recoveryStateV1Port } from "./policy-v3-candidate.mjs";
import { CAP, FL, MON, NB, V3, actionOf, bandOf, blockRows, candOf, changeLog, dateWord, dayTime, factsOf, fin, fixOf, floorOf, kusd, leadOf, liveIn, nextOf, num, pathOf, pc, plural, rulePx, sgn, spc, whyOf } from "./view.mjs";

const DAY=864e5,HOUR=36e5,dayNo=t=>Math.floor(t/DAY),isObj=x=>!!x&&typeof x==="object"&&!Array.isArray(x),low=s=>s?s[0].toLowerCase()+s.slice(1):"",cap=s=>s?s[0].toUpperCase()+s.slice(1):"";
export const BLOCKS=Object.keys(SCORE_FAMILIES),familyBlock=k=>BLOCKS.find(b=>SCORE_FAMILIES[b].includes(k))??null;
export const weightOf=b=>MODEL_POLICY_V1.blocks[b].strategicWeight;
// Разница печатается между напечатанными числами: «+1, было −28» при нынешнем −28 читалось бы ошибкой.
const whole=v=>Number(v.toFixed(0))+0;

// РЯД ПО СУТКАМ: запись дня — баллы и цена на фиксе. Последняя точка — нынешний снимок, запись того же дня она заменяет.
export function scoreOf(S){
  const at=Date.parse(S?.generated_at),D=isObj(S?.score_days)?S.score_days:null,P=isObj(S?.price_lines)?S.price_lines:null,days=[];
  const mk=(t,p,pick,l)=>{const b=Object.fromEntries(BLOCKS.map(x=>[x,blockScore(x,pick)])),s=marketScore(b);return s===null||!fin(p)||!(p>0)?null:{t,day:dayNo(t),p,s,b,f:Object.fromEntries(SCORE_NAMES.map(k=>[k,pick(k)])),l}};
  const p0=P?dayNo(Date.parse(P.from+"T00:00:00Z")):0,lines=d=>{const g=k=>{const v=P?.[k]?.[d-p0];return fin(v)&&v>0?v:null};return P?{w:g("ma_200w"),d:g("ma_200d"),c:g("cost")}:{w:null,d:null,c:null}};
  if(D&&Array.isArray(D.price)&&isObj(D.fam)){const d0=dayNo(Date.parse(D.from+"T00:00:00Z"));D.price.forEach((p,i)=>{const d=d0+i,x=fin(d)?mk(d*DAY+V3.daily_fix.hour_utc*HOUR,p,k=>decodeScore(D.fam[k]?.[i]),lines(d)):null;if(x)days.push(x)})}
  const L=liveIn(S),live=L&&fin(at)?mk(at,S.price,k=>{const v=L.families[familyBlock(k)]?.[k];return fin(v)?v:null},null):null;
  if(live){while(days.length&&days.at(-1).day>=live.day)days.pop();const n=P?.cost?.length??0,last=k=>{for(let i=n-1;i>=Math.max(0,n-4);i--){const v=P[k]?.[i];if(fin(v)&&v>0)return v}return null};live.l={w:last("ma_200w"),d:last("ma_200d"),c:last("cost")};days.push(live)}
  if(!days.length)return null;
  const now=days.at(-1),ago=k=>{const want=now.day-k,x=days.filter(q=>Math.abs(q.day-want)<=2).sort((a,b)=>Math.abs(a.day-want)-Math.abs(b.day-want))[0];return x&&x!==now?x:null};
  return{days,now,live:!!live,ago,facts:factsPair(S,now)};
}
// Что правило измерило сейчас и тридцать суток назад.
function factsPair(S,now){
  const D=S.score_days,rows=Array.isArray(D?.facts)?D.facts:[],n=D?.price?.length??0,d0=dayNo(Date.parse(D?.from+"T00:00:00Z")),i=now.day-30-(d0+n-rows.length),was=Array.isArray(rows[i])?rows[i]:null;
  return{now:factRowV1({metrics:S.metrics,live:S.live_inputs,ruleFacts:S.rule_facts}),was};
}

// ПЕРВЫЙ ЭКРАН: уровень и ход балла словами. Меньше четырёх пунктов — шум: столько даёт полшага одной семьи.
const STILL=4;
export function headOf(X){
  if(!X)return null;const s=X.now.s,w=X.ago(7),m=X.ago(30),gap=a=>a?whole(s)-whole(a.s):null,d7=gap(w),d30=gap(m);
  const level=s<=-50?"Рынок очень слабый":s<=-20?"Рынок слабый":s<20?"Перевеса на рынке нет":s<50?"Рынок сильный":"Рынок очень сильный";
  const move=d30===null?"":d30>=8?(d7!==null&&d7<=-STILL?"но улучшение прервалось":s<0?"но давление спадает":"и условия улучшаются"):d30<=-8?(d7!==null&&d7>=STILL?"но ухудшение остановилось":s<0?"и давление растёт":"но условия ухудшаются"):"и за месяц мало что изменилось";
  const week=d7===null?"":Math.abs(d7)<STILL?"За последнюю неделю балл почти не сдвинулся.":`За последнюю неделю балл ${d7>0?"поднялся":"опустился"} на${NB}${num(Math.abs(d7))}.`;
  return{score:s,title:level+(move?`, ${move}`:""),text:[Math.round(s)===0?"Ноль — силы равны.":s<0?"Ниже нуля условия против роста.":"Выше нуля условия за рост.",week].filter(Boolean).join(" "),d7,d30};
}
// КУДА ИДЁТ: три срока и — для состояния «ниже нуля, но лучше, чем месяц назад» — чем такое кончалось.
export function goOf(X){
  if(!X)return null;const s=X.now.s,terms=[[7,"За неделю"],[30,"За месяц"],[90,"За три месяца"]].map(([k,title])=>{const a=X.ago(k);if(!a)return null;const d=whole(s)-whole(a.s);return{k,title,d,was:a.s,word:Math.abs(d)<STILL?"почти на месте":d>0?"лучше":"хуже",line:X.days.filter(q=>q.day>=a.day).map(q=>({t:q.t,v:q.s}))}}).filter(Boolean);
  // Случаи в справке считались от hold_days дней подряд — и здесь фраза ждёт столько же.
  const R=SCORE_REFERENCE_V1.improving,mean=end=>{const a=X.days.filter(q=>q.day<=end&&q.day>end-R.smooth_days);return a.length>=R.smooth_days-2?a.reduce((x,q)=>x+q.s,0)/a.length:null},better=end=>{const n=mean(end),b=mean(end-R.lag_days);return n!==null&&b!==null&&n<0&&n>=b};
  return{terms,past:s<0&&Array.from({length:R.hold_days},(_,i)=>better(X.now.day-i)).every(Boolean)?{total:R.total,fell:R.fell,crossed:R.crossed,since:SCORE_REFERENCE_V1.since.slice(0,4)}:null};
}

// ГЛАВНЫЙ ГРАФИК. С июля — по дням; четыре года и с 2018-го — по неделям, до первой записи — архив.
export const RANGES=["days","four","all"];
export function archiveOk(A){return isObj(A)&&A.step_days===7&&fin(Date.parse(A.from))&&["price","score","ma_200w","ma_200d","cost"].every(k=>Array.isArray(A[k])&&A[k].length>8&&A[k].length===A.price.length&&A[k].every(v=>v===null||fin(v)))}
export function plotOf(X,A,range){
  if(!X||X.days.length<8)return null;const long=range!=="days"&&archiveOk(A),{now}=X;let pts=X.days;
  if(long){const t0=Date.parse(A.from+"T06:00:00Z"),first=X.days[0].t,cut=range==="four"?now.t-4*365.25*DAY:0,old=A.price.map((p,i)=>({t:t0+i*7*DAY,p,s:A.score[i],l:{w:A.ma_200w[i],d:A.ma_200d[i],c:A.cost[i]}})).filter(q=>q.t<first&&q.t>=cut&&fin(q.p)&&fin(q.s));pts=[...old,...X.days.filter(q=>(now.day-q.day)%7===0)]}
  const d=new Date(X.days[0].t);return{pts,weekly:long,range:long?range:"days",first:X.days[0].t,title:X.days.length>340?"За год":`С${NB}${["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"][d.getUTCMonth()]}`};
}
/*
 * ПУТЬ ДОЛИ ПРИ НЕИЗМЕННЫХ УСЛОВИЯХ — шагами движка (порядок — stepV3), от состояния, которое записано в снимке: режим, засчитанный день
 * повышения, ступень пола восстановления, счёт снятия пола капитуляции. Условия: зоны трёх направлений, балл оценки, «дёшево», якорь
 * разворота, признаки разворота и шок. Шести решений хватает, чтобы путь встал: повышение ждёт двух дней, полы — трёх.
 */
const STEPS=6;
export function pathFor(S,c){
  const m=isObj(S.regime_meta?.strategic)?S.regime_meta.strategic:{},k=isObj(S.decision?.inputs?.capitulation_floor)?S.decision.inputs.capitulation_floor:{},cand=candOf(c,c),live=c.rec==="good"&&c.shock!=="fired",out=[];
  let r={s:S.regime?.strategic,p:m.pending?.candidate??null,n:m.pending?.fixes??0},fl=floorOf(S).rung,cap={cf:k.active===true?1:0,cx:Number.isInteger(k.clear_fixes)?k.clear_fixes:0};
  for(let i=0;i<STEPS;i++){r=dailyHysteresisStepV3(r,cand);fl=live?Math.min(FL.length,fl+1):0;cap=capitulationFloorStepV3(cap,c.cheap);out.push(allocationDecisionV3({strategic:r.s,floorCloses:fl,cheap:cap.cf===1}).target_pct)}
  return out;
}
const condOf=S=>{const F=factsOf(S);return{...Object.fromEntries(whyOf(S).rows.map(r=>[r.key,r.band])),val:F.val,cheap:F.cheap,anchor:F.anchor,rec:F.rec,shock:F.shock}};
// Ступени пути: {day — которое решение по счёту, pct}.
export const movesFor=(t,path)=>{let was=t;const out=[];path.forEach((pct,i)=>{if(pct!==was)out.push({day:i+1,pct});was=pct});return out};
const usable=S=>!!liveIn(S)&&fin(S?.decision?.target_pct)&&S.regime?.strategic!=="emergency"&&whyOf(S).ok;
/*
 * ЦЕНЫ, КОТОРЫЕ МЕНЯЮТ ДОЛЮ: ближайшая сверху и снизу, за которой путь доли кончается не там, где без движения цены. Цена входит в правило
 * тремя путями: балл тренда (средние за 200 дней и 20 недель), оценка (дёшево, дорого) и якорь разворота. Остальное считается прежним, поэтому
 * это условие, а не обещание. Модель цены обязана воспроизвести вчерашнее закрытие; не воспроизводит — молчит.
 */
export function priceMoves(S){
  const out={stay:null,up:null,down:null};if(!usable(S))return out;
  const L=liveIn(S),T=S.rule_facts?.trend,close=T?.close_usd,ma=v=>fin(v)&&fin(close)?close/(1+v/100):null,d=ma(T?.to_200d_pct),w=ma(T?.to_20w_pct),cheap=rulePx(S,"capitulation_floor"),anchor=rulePx(S,"recovery_anchor"),gate=k=>{const p=(S.valuation_levels?.levels??[]).find(q=>q?.key===k)?.price_usd;return fin(p)&&p>0?p:null},dear=gate("valuation_gate"),top=gate("euphoria");
  if(![d,w,cheap,anchor,dear,S.price].every(fin))return out;
  const now=condOf(S),at=p=>{const above=(p>d)+(p>w),trend=above===2?2:above?0:-1,val=fin(top)&&p>=top?-2:p>=dear?-1:p<=cheap?1:0,low=p<anchor;
    return{...now,cycle:bandOf(blockScore("cycle",k=>k==="trend"?trend:k==="valuation"?val:L.families.cycle[k])),val,cheap:p<=cheap,anchor:low,rec:recoveryStateV1Port({anchor:low,trend,etf:L.families.demand?.etf,exchangeSupply:L.families.demand?.exchange_supply}).state,trend}};
  const c0=at(close);if(c0.trend!==L.families.cycle.trend||["val","cheap","anchor","rec","cycle"].some(k=>c0[k]!==now[k]))return out;
  const t=S.decision.target_pct,stay=pathFor(S,at(S.price)),end=stay.at(-1),levels=[...new Set([d,w,cheap,anchor,dear,...(fin(top)?[top]:[])])];out.stay=movesFor(t,stay);
  const seek=(list,k)=>{for(const usd of list){const path=pathFor(S,at(usd*(1+k*1e-6)));if(path.at(-1)!==end)return{usd,pct:path.at(-1),moves:movesFor(t,path)}}return null};
  out.up=seek(levels.filter(v=>v>S.price).sort((a,b)=>a-b),1);out.down=seek(levels.filter(v=>v<S.price).sort((a,b)=>b-a),-1);
  return out;
}
const tk=v=>num(v/1e3,1);
// share=false — решение на паузе: о доле ни слова.
export function priceSense(S,X,share=true){
  if(!X)return"";const{w,d,c}=X.now.l??{},p=X.now.p,t=S.decision?.target_pct,M=share?priceMoves(S):{stay:null,up:null,down:null},out=[];
  if(fin(w)&&fin(d))out.push(p<w&&p<d?"Цена ниже обеих длинных средних: рынок слабее своего обычного уровня.":p>w&&p>d?"Цена выше обеих длинных средних: рынок сильнее своего обычного уровня.":"Цена между двумя длинными средними.");
  if(fin(c)){const m=(p/c-1)*100;out.push(Math.abs(m)<.5?"Средний владелец биткоина на нуле.":`Средний владелец биткоина ${m>0?"в прибыли":"в убытке"} ${Math.abs(m)<10?"всего ":""}на${NB}${pc(Math.abs(m))}.`)}
  if(M.stay?.length)out.push(`Если цена останется прежней, доля ${M.stay.at(-1).pct>t?"поднимется":"опустится"} до${NB}${pc(M.stay.at(-1).pct)}.`);
  // Одно ближайшее решение — «закрытие дня», иначе цене надо удержаться.
  const say=(m,side,it)=>{const v=m.pct,at=`${side} ${kusd(m.usd,1)}`,fast=m.moves.length===1&&m.moves[0].day===1;return v===t?`Если цена удержится ${at}, ${it?"она":"доля"} останется ${pc(v)}.`:fast?`Закрытие дня ${at} ${v>t?"поднимет":"опустит"} ${it?"её":"долю"} до${NB}${pc(v)}.`:`Если цена удержится ${at}, ${it?"она":"доля"} может ${v>t?"подняться":"опуститься"} до${NB}${pc(v)}.`};
  if(M.up)out.push(say(M.up,"выше",false));if(M.down)out.push(say(M.down,"ниже",!!M.up));
  return out.join(" ");
}
// Строки у концов линий. Порог «дёшево» меняется со средней ценой покупки, поэтому на графике он — короткая черта у края.
export function linesOf(S,share=true){const px=rulePx(S,"capitulation_floor"),D=share?priceMoves(S).down:null;return{names:{w:`средняя за 200${NB}недель`,d:`средняя за 200${NB}дней`,c:"средняя цена покупки",p:`цена, тыс.${NB}$`,m:D&&D.usd===px?`ниже — доля ${pc(D.pct)}`:"порог «дёшево»"},mark:fin(px)?px:null}}

// НАПРАВЛЕНИЯ: число, откуда пришло, линия с первой записи и чего не хватает до нейтральной зоны.
export function dirsOf(S,X){
  if(!X)return[];const was=X.ago(30),lim=V3&&MODEL_POLICY_V1.regime_bands,rows=blockRows(S);
  return BLOCKS.map(b=>{const v=X.now.b[b],w=was?.b[b]??null,r=rows.find(q=>q.key===b),n=SCORE_FAMILIES[b].filter(k=>fin(X.now.f[k])).length,band=bandOf(v);let need=null;if(band==="adverse")for(let i=1;i<=8*n&&need===null;i++)if(v+i*25/n>lim.adverse_max+1e-6)need=i/2;
    return{id:b,name:r?.label??b,v,was:w,d:w===null?null:whole(v)-whole(w),band,need,line:X.days.map(q=>({t:q.t,v:q.b[b]})),missing:r?.missing??[],
      text:band==="adverse"?["Тянет вниз.",need===null?"":`Перестанет, если его показатели прибавят вместе ${num(need,need%1?1:0)}${NB}${need%1?"балла":plural(need,"балл","балла","баллов")}.`]:band==="supportive"?["Поддерживает рост.",""]:["Не мешает и не помогает.",""]}});
}
export function dirsTitle(D){const a=D.filter(x=>x.band==="adverse").length,s=D.filter(x=>x.band==="supportive").length,w=["","Одно направление из трёх","Два направления из трёх","Все три направления"];return a?`${w[a]} ${a===1?"тянет":"тянут"} вниз`:s?`${w[s]} ${s===1?"поддерживает":"поддерживают"} рост`:"Ни одно направление не перевешивает"}

// ПОКАЗАТЕЛИ. Балл сейчас и месяц назад — той семьи, которую читает правило; строка «было → стало» — тем, что оно измерило.
const CARD={liquidity_regime:"liquidity",financial_conditions:"conditions",system_stress:"stress",etf_regime:"etf",stablecoin_regime:"stablecoins",institutional_quality:"institutional",mvrv_cycle:"valuation",network_security:"network",network_activity:"activity",miner_regime:"miners",trend_regime:"trend"};
export const familyOf=id=>Object.hasOwn(CARD,id)?CARD[id]:null;
const P=v=>spc(v,1),coins=v=>Math.abs(v)>=1e3?`${sgn(v/1e3)}${NB}тыс.${NB}BTC`:`${sgn(v)}${NB}BTC`;
const pace=(a,b,grow,fall)=>a>0&&a<b?`${grow} медленнее: `:a<0&&a>b?`${fall} медленнее: `:"";
const SAY={
  liquidity:(a,b)=>`${b?pace(a[0],b[0],"Растёт","Сокращается"):""}за 4${NB}недели ${P(a[0])}${b?`, месяц назад было ${P(b[0])}`:""}`,
  conditions:(a,b)=>a.length<2?null:`За 4${NB}недели ставка ${sgn(a[0])}${NB}б.п., доллар ${P(a[1])}${b?.length===2?`. Месяц назад ${sgn(b[0])} и${NB}${P(b[1])}`:""}`,
  stress:(a,b)=>`Надбавка за риск за 4${NB}недели ${a[0]===0?"не изменилась":`${sgn(a[0])}${NB}б.п.`}${b?`, месяц назад ${b[0]===0?"тоже без перемен":`${sgn(b[0])}${NB}б.п.`}`:""}`,
  etf:(a,b)=>`За 20 торговых дней ${coins(a[0])}${b?`, месяц назад было ${coins(b[0])}`:""}`,
  stablecoins:(a,b)=>`${b?pace(a[0],b[0],"Растут","Сокращаются"):""}за 30${NB}дней ${P(a[0])}${b?`, месяц назад было ${P(b[0])}`:""}`,
  activity:(a,b)=>a.length<2?null:`Адреса ${P(a[0])}, переводы ${P(a[1])}${b?.length===2?`. Месяц назад ${P(b[0])} и${NB}${P(b[1])}`:""}`,
  miners:(a,b)=>`За 30${NB}дней ${P(a[0])}${b?`, месяц назад было ${P(b[0])}`:""}`,
  trend:(a,b)=>`К${NB}средней за 200${NB}дней ${spc(a[0])}${b?`, месяц назад ${spc(b[0])}`:""}`,
};
export function familyRow(X,id){
  const k=familyOf(id);if(!k||!X)return null;const i=SCORE_NAMES.indexOf(k),v=X.now.f[k],w=X.ago(30)?.f[k]??null,a=X.facts.now[i],b=X.facts.was?.[i]??null,ok=Array.isArray(a)&&a.every(fin),text=ok&&SAY[k]?SAY[k](a,Array.isArray(b)&&b.every(fin)?b:null):null;
  return{k,score:v,was:w,d:fin(v)&&fin(w)?v-w:null,word:!fin(v)||!fin(w)?null:v>w?"лучше":v<w?"хуже":"без перемен",text:text?cap(text).replace(/\.$/,"")+".":null};
}
const WN=["ни один","один","два","три","четыре","пять","шесть","семь","восемь","девять","десять","одиннадцать"];
export function rowsTitle(X){
  const r=Object.keys(CARD).map(id=>familyRow(X,id)).filter(q=>q&&q.d!==null);if(!r.length)return"Показатели";
  const u=r.filter(q=>q.d>0).length,d=r.filter(q=>q.d<0).length;if(!u&&!d)return"За месяц показатели не сдвинулись";
  const say=(n,w)=>`${WN[n]} ${n===1?"показатель стал":n<5?"показателя стали":"показателей стали"} ${w} за месяц`;return cap(u?`${say(u,"лучше")}, ${WN[d]} — хуже`:`${say(d,"хуже")}, лучше — ни один`);
}

// ЧТО ЕСЛИ: зоны трёх направлений и оценка → доля, шагами движка от нынешнего состояния. Нетронутое остаётся как сейчас: потоки в ETF и
// тренд, от которых зависят признаки разворота, и мировой шок, пока не тронуты мировые условия.
export const VALS=["cheap","usual","dear"],ZONES=["adverse","neutral","supportive"];
export function whatIfNow(S){
  const L=liveIn(S),F=factsOf(S);if(!usable(S)||BLOCKS.some(b=>!fin(L.blocks[b])))return null;
  return{macro:bandOf(L.blocks.macro),demand:bandOf(L.blocks.demand),cycle:bandOf(L.blocks.cycle),val:F.val===null||F.val<=-1?"dear":F.cheap?"cheap":"usual"};
}
const NM={macro:"мировые условия",demand:"спрос",cycle:"«цикл и сеть»"},first=s=>s.startsWith("«")?"«"+cap(s.slice(1)):cap(s);
export function whatIf(S,st){
  const own=whatIfNow(S),now=condOf(S),L=liveIn(S),t=S.decision.target_pct,c={...now,macro:st.macro,demand:st.demand,cycle:st.cycle};
  if(st.macro!==own.macro)c.shock="calm";
  if(st.val!==own.val){c.val=st.val==="dear"?-1:st.val==="cheap"?1:0;c.cheap=st.val==="cheap";c.anchor=c.cheap||(st.val==="usual"&&now.anchor);c.rec=recoveryStateV1Port({anchor:c.anchor,trend:L.families.cycle?.trend,etf:L.families.demand?.etf,exchangeSupply:L.families.demand?.exchange_supply}).state}
  const path=pathFor(S,c),pct=path.at(-1),moves=movesFor(t,path),bare={...st,val:0,shock:"calm",rec:"calm"},free=candOf(bare,bare),dear=candOf(bare,{...bare,val:c.val}),shut=candOf(bare,{...bare,val:c.val,shock:c.shock}),of=z=>BLOCKS.filter(b=>st[b]===z).map(b=>NM[b]),lows=of("adverse"),ups=of("supportive"),list=a=>a.length>2?`${a.slice(0,-1).join(", ")} и${NB}${a.at(-1)}`:a.join(` и${NB}`),many=a=>a.length>1||a[0]===NM.macro;let text;
  if(lows.length===3)text="Вниз тянут все три направления.";else if(lows.length)text=`Вниз ${many(lows)?"тянут":"тянет"} ${lows.length===1?"только ":""}${list(lows)}.`;
  else if(V3.ladder[free]>V3.ladder.transition)text=`Рост ${many(ups)?"поддерживают":"поддерживает"} ${list(ups)}.`;else text=ups.length?`${first(list(ups))} ${many(ups)?"поддерживают":"поддерживает"} рост, но этого мало.`:"Перевеса нет ни у кого.";
  if(dear!==free)text+=` Но биткоин дорогой: доля не выше ${pc(V3.ladder.transition)}.`;
  if(shut!==dear)text+=` Но действует мировой шок: доля не выше ${pc(V3.ladder[shut])}.`;
  if(pct>V3.ladder[shut])text+=c.rec==="good"&&c.shock!=="fired"&&pct>(c.cheap?CAP:0)?` Но есть признаки разворота: доля не ниже ${pc(pct)}.`:` Но биткоин исторически дёшев: доля не ниже ${pc(pct)}.`;
  return{pct,text,moves,same:Object.keys(own).every(k=>own[k]===st[k]),when:whenMoves(moves)};
}
const DAYS=["","","два","три","четыре","пять","шесть"],and=a=>a.length>1?`${a.slice(0,-1).join(", ")} и${NB}${a.at(-1)}`:a[0];
function whenMoves(m){
  if(!m.length)return"Доля не изменится.";
  if(m.length===1)return m[0].day===1?"Вступит в ближайшее решение.":`Нужны ${DAYS[m[0].day]} таких дня подряд.`;
  return`Не сразу: ${and(m.map(x=>num(x.pct)))}${NB}%, ${m.at(-1).day-m[0].day===m.length-1?"по ступени в день":"за несколько дней"}.`;
}
// Карточка переключателей: нынешнее положение показывает долю из решения и куда она идёт сама, другое — чем кончится путь.
export function ifCard(S,st,now){
  const r=whatIf(S,st),t=S.decision.target_pct,own=r.moves.length||(S.decision.binding_overlays||[]).length?leadOf(S,now)||r.text:r.text;
  return r.same?{title:"Доля сейчас",pct:t,same:true,text:own+(r.moves.length?` Если всё так и останется, доля ${r.moves.at(-1).pct>t?"поднимется":"опустится"} до${NB}${pc(r.moves.at(-1).pct)}${r.moves.length>1?` ступенями: ${and(r.moves.map(x=>num(x.pct)))}`:""}.`:"")}:{title:"Доля станет",pct:r.pct,same:false,text:`${r.text} ${r.when}`};
}

/*
 * КАРТОЧКА ДОЛИ: число, метка «что делать сегодня», слова и куда доля пойдёт дальше, если данные не изменятся. Число — из решения, путь — от
 * сборщика (target_path). Предохранитель проверяет страница: на паузе эта функция не вызывается.
 */
export function cardOf(S,now){
  const D=S.decision||{};const target=Number.isFinite(D.target_pct)?D.target_pct:null,A=actionOf(S,now)||{kind:"hold",title:"Держать",text:"",note:null,plan:null},FX=fixOf(S),idle=A.text==="Ничего делать не нужно",calm=S.regime?.strategic!=="emergency";
  // У докупки метка — её очередная часть.
  const part=A.plan?.parts.findIndex(p=>p.state==="now")??-1,soon=A.plan?.parts.find(p=>p.state==="next");
  const tag={buy:part>=0?`Сейчас — ${part+1}-я часть`:soon?`Начать ${dayTime(soon.at,now)}`:"Нужно докупить",cut:"Нужно продать",exit:target===0&&!idle?"Нужно выйти":null,wait:"Подождать"}[A.kind]??null;
  return{pct:target,tag,tone:tag&&["cut","exit"].includes(A.kind)?A.kind:null,lines:[idle?`${A.title}, ${low(A.text)}`:A.title,idle?null:A.text,(D.binding_overlays||[]).length||!calm?leadOf(S,now):null].filter(Boolean),next:aheadOf(S,now),
    note:cap([A.note,FX.at&&calm?`следующее решение ${dayTime(FX.at,now)}`:null].filter(Boolean).join(", ")),plan:A.plan,title:A.title};
}
// Куда доля пойдёт сама. Дни подряд — одной фразой, дальняя смена — со сроком и ценой, при которой он верен.
export function aheadOf(S,now){
  const N=nextOf(S,now),P=pathOf(S);if(!N||N.kind==="calm")return null;
  const run=[P.moves[0]];for(const m of P.moves.slice(1)){if(m.at-run.at(-1).at<=1.5*DAY&&m.pct>run.at(-1).pct===(run[0].pct>S.decision.target_pct))run.push(m);else break}
  const verb=N.kind==="up"?"поднимется":"опустится",then=run.length>1?`, затем до${NB}${and(run.slice(1).map(m=>num(m.pct)))}${NB}%`:"";
  return`${cap(N.when)} доля ${verb} до${NB}${pc(N.pct)}${then}, если ${N.range?`цена останется ${N.range}`:"данные не изменятся"}.`;
}

// ЧТО БЫВАЛО С ЦЕНОЙ при таком балле — неизменяемая справка; выделена строка нынешнего балла.
export function levelRows(X){
  const s=X?.now.s,R=SCORE_REFERENCE_V1;return{all:R.all,since:`${dateWord(R.levels_from)} ${R.levels_from.slice(0,4)}`,until:`${dateWord(R.levels_to)} ${R.levels_to.slice(0,4)}`,days:R.horizon_days,min:Math.min(...R.levels.map(l=>l.episodes)),max:Math.max(...R.levels.map(l=>l.episodes)),
    rows:R.levels.map(l=>({name:l.upto===null?`выше ${sgn(l.above)}`:l.above===null?`ниже ${num(l.upto)}`:`от ${num(l.above)} до ${sgn(l.upto)}`,up:l.up,on:fin(s)&&(l.above===null||s>l.above)&&(l.upto===null||s<=l.upto)}))};
}
// РАСПРЕДЕЛЕНИЕ ИСХОДОВ по ценам опционов: ряд вероятностей «цена выше уровня» этого же снимка (outlook.curve), шаг — у каждого срока свой.
// У снимков до 2.20.0 его нет — берётся последняя точка следа, она отстаёт до шести часов.
export function distOf(S){
  const O=S?.outlook,E=isObj(O?.curve)?O.curve:Array.isArray(O?.trail)?O.trail.at(-1)?.e:null;if(!isObj(E)||!Array.isArray(O.horizons))return[];
  return S.outlook.horizons.map(h=>{const a=E[h?.expiry];if(!Array.isArray(a)||a.length<5||!a.every(fin))return null;const[lo,step,...q]=a,p=q.map(v=>v/10);if(!(lo>0)||!(step>0)||p.some((v,i)=>v<0||v>100||(i&&v>p[i-1])))return null;
    const bins=[{lo:null,hi:lo,p:100-p[0]},...p.slice(1).map((v,i)=>({lo:lo+i*step,hi:lo+(i+1)*step,p:p[i]-v})),{lo:lo+(p.length-1)*step,hi:null,p:p.at(-1)}];
    const in68=Array.isArray(h.range68)&&h.range68.length===2&&h.range68.every(fin)?h.range68:null;return{expiry:h.expiry,title:dateWord(h.expiry),step,bins,in68}}).filter(Boolean);
}
export const distNote=(D,price)=>`Шансы в процентах, цена в${NB}тысячах долларов. Выделен столбец с нынешней ценой, ${tk(price)}.${D.in68?` Две трети исходов — от ${num(D.in68[0]/1e3)} до ${num(D.in68[1]/1e3)}.`:""}`;

// ИТОГ одной фразой.
export function resultTitle(rules,btc){
  if(!fin(rules)||!fin(btc))return"Что дали правила";
  return rules>=0&&btc<0?"Правила сохранили деньги, биткоин подешевел":rules<0&&btc<0?(rules>=btc?"Правила потеряли меньше, чем биткоин":"Правила потеряли больше, чем биткоин"):rules<0?"Правила в минусе, биткоин подорожал":rules>=btc?"Правила заработали больше, чем биткоин":"Правила заработали меньше, чем биткоин";
}
export const axisMonth=t=>MON[new Date(t).getUTCMonth()].replace("мая","май");
// Доля, с которой закончились сутки решения: последняя смена до следующего часа решения. Само решение приходит через минуты после часа.
export const shareOn=(S,t)=>{const end=(dayNo(t)+1)*DAY+V3.daily_fix.hour_utc*HOUR;let v=null;for(const c of changeLog(S))if(Date.parse(c.t)<end)v=c.to;return v};

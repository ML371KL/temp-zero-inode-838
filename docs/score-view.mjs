/*
 * БАЛЛ РЫНКА НА СТРАНИЦЕ: чистые функции «снимок → модель и слова». Балл и линии — из score_days и price_lines снимка, до
 * 19.07.2026 — из неизменяемого архива (market-archive-v1.json). Ничего не решает: доля приходит готовой, а «что если» проходит то же
 * дерево, что и подсказки «когда менять долю» (candOf в view.mjs).
 */
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
import { SCORE_FAMILIES, SCORE_NAMES, blockScore, decodeScore, factRowV1, marketScore } from "./score-line-v1.mjs";
import { SCORE_REFERENCE_V1 } from "./score-reference-v1.mjs";
import { CAP, MON, NB, TO, V3, bandOf, blockRows, candOf, changeLog, dateWord, factsOf, fin, kusd, liveIn, num, pc, plural, rulePx, sgn, spc, whyOf } from "./view.mjs";

const DAY=864e5,HOUR=36e5,dayNo=t=>Math.floor(t/DAY),isObj=x=>!!x&&typeof x==="object"&&!Array.isArray(x),low=s=>s?s[0].toLowerCase()+s.slice(1):"",cap=s=>s?s[0].toUpperCase()+s.slice(1):"";
export const BLOCKS=Object.keys(SCORE_FAMILIES),familyBlock=k=>BLOCKS.find(b=>SCORE_FAMILIES[b].includes(k))??null;
export const weightOf=b=>MODEL_POLICY_V1.blocks[b].strategicWeight;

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
  if(!X)return null;const s=X.now.s,w=X.ago(7),m=X.ago(30),d7=w?s-w.s:null,d30=m?s-m.s:null;
  const level=s<=-50?"Рынок очень слабый":s<=-20?"Рынок слабый":s<20?"Перевеса на рынке нет":s<50?"Рынок сильный":"Рынок очень сильный";
  const move=d30===null?"":d30>=8?(d7!==null&&d7<=-STILL?"но улучшение прервалось":s<0?"но давление спадает":"и условия улучшаются"):d30<=-8?(d7!==null&&d7>=STILL?"но ухудшение остановилось":s<0?"и давление растёт":"но условия ухудшаются"):"и за месяц мало что изменилось";
  const week=d7===null?"":Math.abs(d7)<STILL?"За последнюю неделю балл почти не сдвинулся.":`За последнюю неделю балл ${d7>0?"поднялся":"опустился"} на${NB}${num(Math.abs(d7))}.`;
  return{score:s,title:level+(move?`, ${move}`:""),text:[Math.round(s)===0?"Ноль — силы равны.":s<0?"Ниже нуля условия против роста.":"Выше нуля условия за рост.",week].filter(Boolean).join(" "),d7,d30};
}
// КУДА ИДЁТ: три срока и — для состояния «ниже нуля, но лучше, чем месяц назад» — чем такое кончалось.
export function goOf(X){
  if(!X)return null;const s=X.now.s,terms=[[7,"За неделю"],[30,"За месяц"],[90,"За три месяца"]].map(([k,title])=>{const a=X.ago(k);if(!a)return null;const d=s-a.s;return{k,title,d,was:a.s,word:Math.abs(d)<STILL?"почти на месте":d>0?"лучше":"хуже",line:X.days.filter(q=>q.day>=a.day).map(q=>({t:q.t,v:q.s}))}}).filter(Boolean);
  const R=SCORE_REFERENCE_V1.improving,mean=end=>{const a=X.days.filter(q=>q.day<=end&&q.day>end-R.smooth_days);return a.length>=R.smooth_days-2?a.reduce((x,q)=>x+q.s,0)/a.length:null},n=mean(X.now.day),b=mean(X.now.day-R.lag_days);
  return{terms,past:s<0&&n!==null&&b!==null&&n<0&&n>=b?{total:R.total,fell:R.fell,crossed:R.crossed}:null};
}

// ГЛАВНЫЙ ГРАФИК. С июля — по дням; четыре года и с 2018-го — по неделям, до первой записи — архив.
export const RANGES=["days","four","all"];
export function archiveOk(A){return isObj(A)&&A.step_days===7&&fin(Date.parse(A.from))&&["price","score","ma_200w","ma_200d","cost"].every(k=>Array.isArray(A[k])&&A[k].length>8&&A[k].length===A.price.length&&A[k].every(v=>v===null||fin(v)))}
export function plotOf(X,A,range){
  if(!X||X.days.length<8)return null;const long=range!=="days"&&archiveOk(A),{now}=X;let pts=X.days;
  if(long){const t0=Date.parse(A.from+"T06:00:00Z"),first=X.days[0].t,cut=range==="four"?now.t-4*365.25*DAY:0,old=A.price.map((p,i)=>({t:t0+i*7*DAY,p,s:A.score[i],l:{w:A.ma_200w[i],d:A.ma_200d[i],c:A.cost[i]}})).filter(q=>q.t<first&&q.t>=cut&&fin(q.p)&&fin(q.s));pts=[...old,...X.days.filter(q=>(now.day-q.day)%7===0)]}
  const d=new Date(X.days[0].t);return{pts,weekly:long,range:long?range:"days",first:X.days[0].t,title:X.days.length>340?"За год":`С${NB}${["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"][d.getUTCMonth()]}`};
}
// УРОВНИ, ГДЕ ДОЛЯ ИЗМЕНИТСЯ ИЗ-ЗА ЦЕНЫ. Вверх — закрытие выше ближайшей из двух средних, по которым правило ставит балл тренда;
// вниз — порог «исторически дёшево». Остальное считается прежним, поэтому это условие, а не обещание.
export function priceMoves(S){
  const L=liveIn(S),t=S?.decision?.target_pct,W=whyOf(S),F=factsOf(S),R=S?.decision?.regime_targets_pct,out={up:null,down:null};if(!L||!fin(t)||!W.ok||S.regime?.strategic==="emergency")return out;
  const px=rulePx(S,"capitulation_floor");if(fin(px)&&t<CAP&&!F.cheap&&S.price>px)out.down={usd:px,pct:CAP};
  const T=S.rule_facts?.trend,near=[["d",T?.to_200d_pct],["w20",T?.to_20w_pct]].filter(([,v])=>fin(v)&&v<0).map(([k,v])=>({k,usd:T.close_usd/(1+v/100)})).sort((a,b)=>a.usd-b.usd);
  if(L.families.cycle.trend===-1&&near.length===2){
    const b=blockScore("cycle",k=>k==="trend"?0:L.families.cycle[k]),bands=Object.fromEntries(W.rows.map(r=>[r.key,r.band])),pct=isObj(R)?R[candOf({...bands,cycle:bandOf(b)},F)]:null;
    if(fin(pct)&&pct>t)out.up={usd:near[0].usd,line:near[0].k,pct};
  }
  return out;
}
const tk=v=>num(v/1e3,1);
// share=false — решение на паузе: о доле ни слова.
export function priceSense(S,X,share=true){
  if(!X)return"";const{w,d,c}=X.now.l??{},p=X.now.p,M=share?priceMoves(S):{up:null,down:null},out=[];
  if(fin(w)&&fin(d))out.push(p<w&&p<d?"Цена ниже обеих длинных средних: рынок слабее своего обычного уровня.":p>w&&p>d?"Цена выше обеих длинных средних: рынок сильнее своего обычного уровня.":"Цена между двумя длинными средними.");
  if(fin(c)){const m=(p/c-1)*100;out.push(Math.abs(m)<.5?"Средний владелец биткоина на нуле.":`Средний владелец биткоина ${m>0?"в прибыли":"в убытке"} ${Math.abs(m)<10?"всего ":""}на${NB}${pc(Math.abs(m))}.`)}
  if(M.up)out.push(`Если цена удержится выше ${kusd(M.up.usd,1)}, доля может подняться до${NB}${pc(M.up.pct)}.`);
  if(M.down)out.push(`Закрытие дня ниже ${kusd(M.down.usd,1)} поднимет ${M.up?"её":"долю"} до${NB}${pc(M.down.pct)}.`);
  return out.join(" ");
}
// Строки у концов линий. Порог «дёшево» меняется со средней ценой покупки, поэтому на графике он — короткая черта у края.
export function linesOf(S,share=true){const px=rulePx(S,"capitulation_floor"),M=share?priceMoves(S):{down:null};return{names:{w:`средняя за 200${NB}недель`,d:`средняя за 200${NB}дней`,c:"средняя цена покупки",p:`цена, тыс.${NB}$`,m:M.down?`ниже — доля ${pc(M.down.pct)}`:"порог «дёшево»"},mark:fin(px)?px:null}}

// НАПРАВЛЕНИЯ: число, откуда пришло, линия с первой записи и чего не хватает до нейтральной зоны.
export function dirsOf(S,X){
  if(!X)return[];const was=X.ago(30),lim=V3&&MODEL_POLICY_V1.regime_bands,rows=blockRows(S);
  return BLOCKS.map(b=>{const v=X.now.b[b],w=was?.b[b]??null,r=rows.find(q=>q.key===b),n=SCORE_FAMILIES[b].filter(k=>fin(X.now.f[k])).length,band=bandOf(v);let need=null;if(band==="adverse")for(let i=1;i<=8*n&&need===null;i++)if(v+i*25/n>lim.adverse_max+1e-6)need=i/2;
    return{id:b,name:r?.label??b,v,was:w,d:w===null?null:v-w,band,need,line:X.days.map(q=>({t:q.t,v:q.b[b]})),missing:r?.missing??[],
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

// ЧТО ЕСЛИ: зоны трёх направлений и оценка → доля. Полы, которые держатся днями, и ожидание второго дня сюда не входят.
export const VALS=["cheap","usual","dear"],ZONES=["adverse","neutral","supportive"];
export function whatIfNow(S){
  const L=liveIn(S),F=factsOf(S);if(!L||!fin(S?.decision?.target_pct)||S.regime?.strategic==="emergency"||BLOCKS.some(b=>!fin(L.blocks[b])))return null;
  return{macro:bandOf(L.blocks.macro),demand:bandOf(L.blocks.demand),cycle:bandOf(L.blocks.cycle),val:F.val===null||F.val<=-1?"dear":F.cheap||(S.decision.binding_overlays||[]).includes("capitulation_floor")?"cheap":"usual"};
}
const NM={macro:"мировые условия",demand:"спрос",cycle:"«цикл и сеть»"};
export function whatIf(st){
  const F={val:st.val==="dear"?-1:0,shock:"calm",rec:"calm"},r=candOf(st,F),free=candOf(st,{...F,val:0}),of=z=>BLOCKS.filter(b=>st[b]===z).map(b=>NM[b]),lows=of("adverse"),ups=of("supportive"),list=a=>a.length>2?`${a.slice(0,-1).join(", ")} и${NB}${a.at(-1)}`:a.join(` и${NB}`),many=a=>a.length>1||a[0]===NM.macro;let pct=V3.ladder[r],text;
  if(lows.length===3)text="Вниз тянут все три направления.";else if(lows.length)text=`Вниз ${many(lows)?"тянут":"тянет"} ${lows.length===1?"только ":""}${list(lows)}.`;
  else if(V3.ladder[free]>V3.ladder.transition)text=`Рост ${many(ups)?"поддерживают":"поддерживает"} ${list(ups)}.`;else text=ups.length?`${cap(list(ups))} ${many(ups)?"поддерживают":"поддерживает"} рост, но этого мало.`:"Перевеса нет ни у кого.";
  if(free!==r)text+=` Но биткоин дорогой: доля не выше ${pc(V3.ladder.transition)}.`;
  const floor=st.val==="cheap"&&pct<CAP;if(floor){pct=CAP;text+=` Но биткоин исторически дёшев: доля не ниже ${pc(CAP)}.`}
  return{pct,text,floor};
}

// ЧТО БЫВАЛО С ЦЕНОЙ при таком балле — неизменяемая справка; выделена строка нынешнего балла.
export function levelRows(X){
  const s=X?.now.s,R=SCORE_REFERENCE_V1;return{all:R.all,since:dateWord(R.since)+" "+R.since.slice(0,4),until:dateWord(R.computed_at)+" "+R.computed_at.slice(0,4),days:R.horizon_days,min:Math.min(...R.levels.map(l=>l.episodes)),max:Math.max(...R.levels.map(l=>l.episodes)),
    rows:R.levels.map(l=>({name:l.upto===null?`выше ${sgn(l.above)}`:l.above===null?`ниже ${num(l.upto)}`:`от ${num(l.above)} до ${sgn(l.upto)}`,up:l.up,on:fin(s)&&(l.above===null||s>l.above)&&(l.upto===null||s<=l.upto)}))};
}
// РАСПРЕДЕЛЕНИЕ ИСХОДОВ по ценам опционов: последняя точка ряда вероятностей «цена выше уровня», шаг — у каждого срока свой.
export function distOf(S){
  const E=Array.isArray(S?.outlook?.trail)?S.outlook.trail.at(-1)?.e:null;if(!isObj(E)||!Array.isArray(S.outlook.horizons))return[];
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
export const axisMonth=t=>MON[new Date(t).getUTCMonth()].replace("мая","май"),shareOn=(S,t)=>{let v=null;for(const c of changeLog(S))if(Date.parse(c.t)<=t)v=c.to;return v};

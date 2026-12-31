/*
 * ЧТО ПОКАЗАТЬ: чистые функции «снимок → содержание страницы». Без DOM, часов и хранилища: время приходит параметром.
 * Их исполняет scripts/static-audit.mjs. Решение считает сервер: режим, полы и доля берутся из снимка готовыми, из
 * контрактов — только числа правил. Новые поля снимка необязательны: у каждого есть запасной путь.
 *
 * Слова общие с ботом в Telegram: имена показателей, режимов и полов — те же, что в scripts/notify.mjs. Термины движка
 * («фикс», «гейт», «полушаг», «перцентиль») на страницу не выходят: они объяснены в guide.html.
 */
import { POLICY_V1, applyStrategicDetectorPolicyV1 } from "./policy-v1.mjs";
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
import { EXECUTION_POLICY_V1 } from "./execution-policy-v1.mjs";
import { POLICY_SUITE_V3 } from "./policy-suite-v3.mjs";
import { POLICY_V3_CANDIDATE } from "./policy-v3-candidate.mjs";
import { capitulationFloorStepV3, dailyHysteresisStepV3 } from "./policy-v3-candidate.mjs";
import { OUTLOOK_REFERENCE_V1 } from "./outlook-reference-v1.mjs";

export const fin=Number.isFinite,arr=x=>Array.isArray(x)?x:[],objs=x=>arr(x).filter(o=>o&&typeof o==="object"),isObj=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
export const NB="\u00a0";
// Соединитель слов: диапазон «44–47» не рвётся на тире.
export const TO="\u2060–\u2060";
const DAY=864e5,HOUR=36e5;
export const V3=POLICY_V3_CANDIDATE,FL=V3.floor_ladder_pct,FIXR=V3.daily_fix,VAL=V3.scoring.valuation,CAP=V3.capitulation_floor_pct,RB=MODEL_POLICY_V1.regime_bands,HY=MODEL_POLICY_V1.hysteresis;

// ЧИСЛА. Двойное округление убирает «−0».
export const num=(v,d=0)=>{if(!fin(v))return"—";const s=Number(v.toFixed(d)).toFixed(d),[i,f]=s.replace("-","").split("."),g=i.length>4?i.replace(/\B(?=(\d{3})+$)/g,NB):i;return(s.startsWith("-")&&Number(s)!==0?"−":"")+g+(f?","+f:"")};
export const sgn=(v,d=0)=>(fin(v)&&Number(v.toFixed(d))>0?"+":"")+num(v,d);
export const pc=(v,d=0)=>num(v,d)+NB+"%";
export const spc=(v,d=0)=>sgn(v,d)+NB+"%";
export const usd=p=>num(Math.round(p))+NB+"$",kusd=(p,d=0)=>`${num(p/1e3,d)}${NB}тыс.${NB}$`;
export const plural=(n,a,b,c)=>{const m=Math.abs(n)%100,k=m%10;return m>10&&m<20?c:k===1?a:k>1&&k<5?b:c};
const days=n=>`${n}${NB}${plural(n,"день","дня","дней")}`;
const listed=a=>a.length<2?a[0]??"":`${a.slice(0,-1).join(", ")} и ${a.at(-1)}`;
const cap1=s=>s?s[0].toUpperCase()+s.slice(1):s;

// ВРЕМЯ — по часам устройства; дата дневного наблюдения — по UTC, как её датирует источник.
export const MON=["янв","фев","мар","апр","мая","июн","июл","авг","сен","окт","ноя","дек"],MON_G=["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"];
const p2=x=>String(x).padStart(2,"0"),T=x=>typeof x==="number"?x:Date.parse(x);
export const hm=t=>{const d=new Date(T(t));return`${p2(d.getHours())}:${p2(d.getMinutes())}`};
export const dayMon=t=>{const d=new Date(T(t));return`${d.getDate()}${NB}${MON[d.getMonth()]}`};
export const dayMonU=t=>{const d=new Date(T(t));return`${d.getUTCDate()}${NB}${MON[d.getUTCMonth()]}`};
export const dayWord=t=>{const d=new Date(T(t));return`${d.getDate()}${NB}${MON_G[d.getMonth()]}`};
export const dateWord=iso=>{const d=new Date(iso+"T00:00:00Z");return fin(d.getTime())?`${d.getUTCDate()}${NB}${MON_G[d.getUTCMonth()]}`:"—"};
const midnight=t=>{const d=new Date(T(t));d.setHours(0,0,0,0);return d.getTime()};
export const dayName=(t,now)=>{const k=Math.round((midnight(t)-midnight(now))/DAY);return k===0?"сегодня":k===1?"завтра":k===-1?"вчера":dayWord(t)};
export const dayTime=(t,now)=>`${dayName(t,now)} в${NB}${hm(t)}`;
export const tzLabel=()=>{const o=-new Date().getTimezoneOffset(),a=Math.abs(o);return"UTC"+(o?`${o<0?"−":"+"}${Math.floor(a/60)}${a%60?":"+p2(a%60):""}`:"")};
export const ago=(t,now)=>{const m=Math.max(0,Math.round((now-T(t))/6e4));return!fin(m)?"—":m<1?"только что":m<90?`${m}${NB}мин назад`:m<2880?`${Math.round(m/60)}${NB}ч назад`:`${Math.floor(m/1440)}${NB}дн. назад`};
export const span=ms=>{const m=ms/6e4;return m<90?`${Math.round(m)}${NB}мин`:m<2880?`${Math.round(m/60)}${NB}ч`:days(Math.round(m/1440))};
const median=a=>{const s=[...a].sort((x,y)=>x-y),n=s.length;return n?n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2:null};
const ruDate=s=>String(s||"").split("-").reverse().join(".")||"не указана";

// СЛОВА. Имена — как у бота (REGIME_WORD, OVERLAY_WORD, BLOCK_NOM в notify.mjs); say — что это значит одной фразой.
export const REG={
  emergency:{name:"аварийный",say:"На рынке сбой"},
  defensive:{name:"защитный",say:"Рынок слабый"},
  deteriorating:{name:"ухудшается",say:"Спрос уходит"},
  transition:{name:"переходный",say:"Ясного направления нет"},
  unconfirmed_positive:{name:"положительный, спрос не подтвердил",say:"Условия хорошие, но спрос их не подтверждает"},
  constructive:{name:"конструктивный",say:"Рынок сильный"},
};
const known=x=>Object.hasOwn(REG,x)&&x!=="emergency",reg=x=>`«${REG[x]?.name??x}»`;
export const TACT={
  demand_break:{title:"Спрос сломлен",text:"Докупки на паузе, падения не выкупать."},
  deleveraging:{title:"Идёт сброс плеча",text:"Докупки отложить, пока сброс не закончится."},
  fragile:{title:"Рынок хрупкий",text:"Возможно резкое падение без смены режима. План не опережать."},
  overheated_supported:{title:"Плечо перегрето",text:"За ценой не гнаться: докупать, когда плечо остынет."},
  short_squeeze:{title:"Возможен рывок вверх",text:"Продавцы с плечом в ловушке. Сверх плана не докупать."},
  spot_led:{title:"Рост ведут настоящие покупки",text:"Докупать по плану, частями на откатах."},
  balanced:{title:"Рынок ровный",text:"Обычная ребалансировка."},
  insufficient:{title:"Краткосрочная картина не посчитана",text:"Не хватает данных."},
  emergency:{title:"Рынку нельзя верить",text:"Котировкам и сигналам не доверять, пока сбой не пройдёт."},
};
export const FLOOR={recovery_floor:"пол восстановления",capitulation_floor:"пол капитуляции"};
export const BLK={macro:"Мировые условия",demand:"Спрос",cycle:"Цикл и сеть",leverage:"Плечо и волатильность",market:"Качество цены"};
const STRAT_BLOCKS=["macro","demand","cycle"],BANDS=["adverse","neutral","supportive"];
export const ZONE={adverse:"тянет вниз",neutral:"нейтрально",supportive:"поддерживает",unknown:"нет данных"};

// СНИМОК. Прежний набор правил v1 решал по снимкам; его решение страница показывает, но условий смены не называет.
export const legacy=S=>S?.decision?.policy_id===POLICY_SUITE_V3.supersedes;
const muted=S=>S?.decision?.policy_id===POLICY_SUITE_V3.id&&S.decision.policy_hash===POLICY_SUITE_V3.contract_sha256?V3.scoring.non_voting_families:[];
// То, что правило читает по данным сейчас. Решает оно раз в сутки.
export const liveIn=S=>{const x=S?.live_inputs;return!legacy(S)&&isObj(x)&&isObj(x.blocks)&&isObj(x.families)?x:null};
export const met=(S,id)=>objs(S.metrics).find(x=>x.id===id)||{};
const det=(S,id)=>objs(S.detectors).find(x=>x.id===id)||{};
const lvl=S=>Object.fromEntries(arr(S.valuation_levels?.levels).filter(x=>x&&x.key).map(x=>[x.key,x]));
// ЦЕНА ПРАВИЛА у порогов «дёшево» — levels[].rule_price_usd. Страница её не считает и не выводит из цен окон: нет её в
// снимке или уровни не обещают, что она — цена правила, — порог называется без цены.
export const rulePx=(S,k)=>{const d=S.valuation_levels?.deep,p=lvl(S)[k]?.rule_price_usd;return!legacy(S)&&isObj(d)&&(d.used===true||(d.used===false&&d.reason==="single_window"))&&fin(p)&&p>0?p:null};
const gatePct=()=>VAL.expensive_min_percentile;
// Три признака разворота — те же баллы, что читает движок (балл не ниже нуля).
export const recFacts=S=>{const L=liveIn(S),f=L?.families,parts=[["Тренд цены","trend_regime",f?.cycle?.trend],["Потоки в ETF","etf_regime",f?.demand?.etf],["Запас на биржах","exchange_supply",f?.demand?.exchange_supply]].map(([label,id,v])=>{const s=L?v:met(S,id).score;return{label,id,score:fin(s)?s:null,ok:fin(s)&&s>=0}}),n=L?.recovery?.supports;return{parts,hits:Number.isInteger(n)?n:parts.filter(x=>x.ok).length}};
// ВХОДЫ ПРАВИЛА. «Дёшево» требует согласия двух окон: четырёх лет и всей истории.
export function factsOf(S){
  const L=liveIn(S),I=isObj(S.decision?.inputs)?S.decision.inputs:{},r=recFacts(S),src=L||I,p=fin(src.mvrv_percentile)?src.mvrv_percentile:null,deep=fin(src.mvrv_percentile_deep)&&src.deep_window_used!==false?src.mvrv_percentile_deep:null;
  return{p,deep,two:deep!=null,cheap:src.cheap===true,anchor:L?.recovery?.anchor===true,val:L?L.families.cycle?.valuation??null:undefined,rec:L?.recovery?.state||I.recovery_state,shock:L?.macro_shock_state||I.macro_shock_state,cand:L?.candidate,...r};
}
// «Дешевле, чем в 98 % дней». Округление не переносит число через порог правила: 10,3 — это 89,7, а не 90.
const share=p=>{const v=100-p,r=Math.round(v),t=[VAL.cheap_max_percentile,VAL.recovery_anchor_below_percentile,VAL.expensive_min_percentile].map(x=>100-x);return t.some(x=>(v>=x)!==(r>=x)||(v>x)!==(r>x))?num(v,1):num(r)};
export const cheaper=F=>F.p==null?"нет данных об оценке":F.p>50?`дороже, чем в${NB}${share(100-F.p)}${NB}% дней за${NB}четыре года`:`дешевле, чем в${NB}${share(F.p)}${NB}% дней за${NB}четыре года${F.two?` и${NB}в${NB}${share(F.deep)}${NB}% за${NB}всю историю`:""}`;

// ДЕНЬ РЕШЕНИЯ — из снимка. Срок, прошедший к моменту снимка (решение отложено), не печатается.
export function fixOf(S){
  const m=isObj(S.regime_meta?.strategic)?S.regime_meta.strategic:{},g=Date.parse(S.generated_at),ahead=x=>typeof x==="string"&&fin(Date.parse(x))&&!(Date.parse(x)<=g)?x:null,at=ahead(m.next_fix_at)||ahead(S.decision?.inputs?.next_fix_at);
  return{at,hold:ahead(m.hold_until)||at};
}
const whenFix=(at,now)=>at?dayTime(at,now):"в ближайший день решения";

// ЖУРНАЛ СМЕН ДОЛИ: monitoring.target_change_log; чего в нём нет — из decision_events.
const events=S=>arr(S.monitoring?.decision_events).filter(e=>e&&fin(Date.parse(e.t))&&fin(e.target_pct));
const scoreMove=f=>`${nameOf(f.id,f.name)} ${sc(f.from)} → ${sc(f.to)}`;
function causeOf(r){
  const on=arr(r.o2).filter(o=>!arr(r.o1).includes(o)),off=arr(r.o1).filter(o=>!arr(r.o2).includes(o)),fam=objs(r.families).filter(f=>fin(f.to)).slice(0,3).map(scoreMove),because=fam.length?`: ${fam.join(", ")}`:"";
  if(r.policySwitch)return"Сменились правила расчёта доли";
  if(r.s2==="emergency"&&r.s1!=="emergency")return"Аварийный режим: сбой на рынке";
  if(r.s1==="emergency"&&r.s2!=="emergency")return"Сбой прошёл, доля вернулась";
  if(on.includes("capitulation_floor"))return"BTC стал исторически дёшев: включён пол капитуляции";
  if(off.includes("capitulation_floor")&&r.s1===r.s2)return"BTC перестал быть исторически дешёвым: снят пол капитуляции";
  if(on.includes("recovery_floor"))return`Появились признаки разворота: включён пол восстановления${fam.length?`. ${fam.join(", ")}`:""}`;
  if(off.includes("recovery_floor")&&r.s1===r.s2)return`Признаки разворота пропали: снят пол восстановления${fam.length?`. ${fam.join(", ")}`:""}`;
  if(r.s1&&r.s2&&r.s1!==r.s2)return`Режим ${reg(r.s1)} → ${reg(r.s2)}${because}`;
  if(on.length||off.length)return"Изменился пол доли";
  if(arr(r.o2).includes("recovery_floor"))return"Пол восстановления: следующая ступень";
  return r.text?cap1(String(r.text)):"";
}
export function changeLog(S){
  const turnedOn=(to,from)=>arr(to).filter(o=>!arr(from).includes(o));
  const row=(t,from,to,price,r,gate)=>({t,from,to,price,on:turnedOn(r.o2,r.o1),sFrom:r.s1??null,cause:causeOf(r),detail:typeof r.text==="string"&&r.text?r.text:null,gate});
  const rows=arr(S.monitoring?.target_change_log).filter(x=>x&&fin(Date.parse(x.t))&&fin(x.from_pct)&&fin(x.to_pct)).map(x=>row(x.t,x.from_pct,x.to_pct,fin(x.price)?x.price:null,{o1:x.overlays_from,o2:x.overlays_to,s1:x.strategic_from,s2:x.strategic_to,families:x.cause?.families,text:x.cause?.text,policySwitch:!!x.policy_switch},x.gate==="closed"));
  // Журнал главнее событий; они дополняют то, что было до его первой записи.
  const ev=events(S),t0=Math.min(...rows.map(r=>Date.parse(r.t)));
  for(let i=1;i<ev.length;i++)if(ev[i].target_pct!==ev[i-1].target_pct&&Date.parse(ev[i].t)<t0-1e3)rows.push(row(ev[i].t,ev[i-1].target_pct,ev[i].target_pct,null,{o1:ev[i-1].binding_overlays,o2:ev[i].binding_overlays,s1:ev[i-1].strategic,s2:ev[i].strategic},false));
  rows.sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));
  rows.forEach((r,i)=>{r.life=rows[i+1]?Date.parse(rows[i+1].t)-Date.parse(r.t):null});
  return rows;
}

// ЧТО ДЕЛАТЬ — из направления и возраста последней смены доли, а не из названия режима. Повышение исполняется частями по
// соглашению, которым монитор меряет линию «исполнение траншами»; понижение — сразу, призыв живёт сутки.
export const ACT_DOWN_H=24;
const WAIT_UP={demand_break:"спрос сломлен",deleveraging:"идёт сброс плеча",overheated_supported:"плечо перегрето"};
// Мимо паузы идут пол капитуляции (он и включается при сломе спроса) и возврат после аварийного режима.
const upNoWait=c=>c?.sFrom==="emergency"?"emergency":arr(c?.on).includes("capitulation_floor")?"capitulation_floor":null;
const trancheN=c=>Number.isInteger(c?.tranches)&&c.tranches>0&&c.tranches<11?c.tranches:null;
const trancheRule=S=>{const c=S.monitoring?.assumptions?.tranched_execution||{},h=c.first_not_before_utc_hour;return{n:trancheN(c)||3,hour:fin(h)&&h>=0&&h<24?h:6}};
export function trancheOf(S,now,c){
  const{n,hour}=trancheRule(S),all=[...Array(n)].map((_,k)=>(Math.floor(Date.parse(c.t)/DAY)+k+1)*DAY+hour*HOUR),left=all.filter(x=>x>now).length;
  // Последняя часть остаётся на экране сутки после своего срока, иначе призыв исчезал бы в ту самую минуту, когда её пора купить.
  if(!left&&now-all.at(-1)>=DAY)return null;
  const done=S.monitoring?.performance?.policy_v1_tranched?.current_target_pct;
  return{n,left,parts:all.map((at,k)=>({at,state:at>now?(all[k-1]===undefined||all[k-1]<=now?"next":"later"):k===n-1||all[k+1]>now?"now":"done"})),each:(c.to-c.from)/n,done:fin(done)&&done>=c.from&&done<=c.to?done:null};
}
const COUNT={2:"двумя",3:"тремя",4:"четырьмя",5:"пятью"};
export function actionOf(S,now){
  const t=S.decision?.target_pct;if(!fin(t))return null;
  const c=changeLog(S).at(-1),ev=events(S),hold=note=>({kind:t===0?"exit":"hold",title:t===0?"Вне рынка":"Держать",text:"Ничего делать не нужно",note,plan:null,free:null});
  // Журнал, не сходящийся с нынешней долей, молчит: лучше без истории, чем чужая дата.
  if(!c||c.to!==t){
    if(S.regime?.strategic==="emergency")return{kind:"exit",title:"Выйти из позиции",text:"Аварийный режим: на рынке сбой",note:null,plan:null,free:null};
    return hold(!c&&ev.length&&ev.every(e=>e.target_pct===t)?`Доля не менялась с${NB}${dayWord(ev[0].t)}`:null);
  }
  const up=c.to>c.from,free=up?upNoWait(c):null,wait=free?null:WAIT_UP[S.regime?.tactical],plan=up?trancheOf(S,now,c):null,moved=`${dayName(c.t,now)} доля ${up?"поднята":"снижена"} с${NB}${num(c.from)} до${NB}${pc(c.to)}`;
  if(up?!plan:!((now-Date.parse(c.t))/HOUR<ACT_DOWN_H))return hold(`Доля не менялась с${NB}${dayWord(c.t)}`);
  if(!up)return{kind:c.to===0?"exit":"cut",title:c.to===0?"Выйти из позиции":`Сократить до${NB}${pc(c.to)}`,text:"Сразу, одной сделкой",note:cap1(moved),plan:null,free,cause:c.cause};
  if(wait)return{kind:"wait",title:"Пока не докупать",text:`Докупка отложена: ${wait}`,note:cap1(moved),plan:null,free,cause:c.cause};
  return{kind:"buy",title:`Докупать до${NB}${pc(c.to)}`,text:`${cap1(COUNT[plan.n]||String(plan.n))} частями, по одной в${NB}сутки`,note:cap1(moved),plan,free,cause:c.cause};
}
// КРАТКОСРОЧНО. Запрет докупок не имеет права стоять рядом с «докупать»: когда добор идёт мимо паузы, строка называет, что
// именно добирается, и запрещает только сверх этого.
export function tacticalOf(S,act){
  const t=S.regime?.tactical,x=TACT[t]||TACT.insufficient,free=act?.kind==="buy"&&WAIT_UP[t]?act.free:null;
  return{title:x.title,text:free==="capitulation_floor"?"Докупить по плану до пола капитуляции, сверх него — нет.":free==="emergency"?"Вернуть долю по плану после сбоя, сверх неё не докупать.":x.text};
}

// ТРИ НАПРАВЛЕНИЯ. Режим задают их зоны ±20, а не среднее. Баллы — те, что читает правило (live_inputs); балл карточки,
// если он другой, остаётся рядом (card).
export const bandOf=s=>!fin(s)?"unknown":s>=RB.supportive_min?"supportive":s<=RB.adverse_max?"adverse":"neutral";
// Наименьшее число шагов по 0,5 балла одной семьи до зоны to: по нему выбирается ближайшая смена доли.
function hop(s,n,to){const dir=BANDS.indexOf(to)>BANDS.indexOf(bandOf(s))?1:-1;for(let k=1;k<=8*n;k++)if(bandOf(Math.round((s+dir*k*25/n)*1e6)/1e6)===to)return k;return null}
export function blockRows(S){
  const L=liveIn(S);
  return STRAT_BLOCKS.map(key=>{
    const st=isObj(S.blocks?.[key]?.strategic)?S.blocks[key].strategic:{},own=L?.families[key],fam=isObj(own)?own:isObj(st.families)?st.families:{},off=muted(S),ids=Object.keys(fam).filter(f=>fin(fam[f])&&!off.includes(f)),n=ids.length,raw=L?L.blocks[key]:st.score,score=fin(raw)?raw:null,card=f=>objs(S.metrics).find(x=>x.block===key&&x.family===f&&x.vote&&x.strategic)||{};
    const near=score==null||!n?null:(bandOf(score)==="neutral"?["adverse","supportive"]:["neutral"]).map(to=>({to,k:hop(score,n,to)})).filter(x=>x.k).sort((a,b)=>a.k-b.k)[0]||null;
    return{key,label:BLK[key],score,band:bandOf(score),n,near,
      families:ids.map(f=>{const m=card(f);return{id:m.id||f,name:nameOf(m.id,m.name||f),short:shortOf(m.id,m.name||f),score:fam[f],card:!!L&&fin(m.score)&&m.score!==fam[f]?m.score:null,contrib:50*fam[f]/n,stale:!!m.stale}}),
      missing:arr(st.expected).filter(f=>!ids.includes(f)&&!off.includes(f)).map(f=>nameOf(card(f).id,card(f).name||f)),
      muted:off.filter(f=>fin(fam[f])).map(f=>({name:nameOf(card(f).id,card(f).name||f),score:fam[f]}))};
  });
}
// БАЛЛ ПРАВИЛА. Сеть, оценку и тренд правило считает само, и строка показателя показывает его балл; у запаса на биржах голоса
// в режиме нет. null — карточка и правило согласны.
export const ruleScore=(S,m)=>{const L=liveIn(S),s=L&&m&&m.vote&&m.strategic?L.families[m.block]?.[m.family]:null;return!fin(s)?null:muted(S).includes(m.family)?{score:s,why:"в режиме не голосует, только подтверждает разворот"}:s!==m.score?{score:s}:null};

// Копия дерева режима — только для подсказок «что изменит долю». Ей верят, пока она на этом же снимке воспроизводит
// кандидата сервера; иначе подсказки называют соседние ступени без условий.
const treeV1=(M,D,C)=>{const a=[M,D,C].filter(x=>x==="adverse").length;return a>=2?"defensive":D==="adverse"?"deteriorating":a?"transition":D==="supportive"&&(C==="supportive"||M==="supportive")?"constructive":M==="supportive"&&C==="supportive"&&D==="neutral"?"unconfirmed_positive":"transition"};
const lofty=r=>r==="constructive"||r==="unconfirmed_positive",dear=F=>F.val==null||F.val<=-1;
export function candOf(b,F){
  let r=treeV1(b.macro,b.demand,b.cycle);
  if(dear(F)&&lofty(r))r="transition";
  return applyStrategicDetectorPolicyV1({strategic:r,macroShockState:F.shock,distributionState:"calm",recoveryState:F.rec});
}
export function whyOf(S){
  const rows=blockRows(S),cur=Object.fromEntries(rows.map(r=>[r.key,r.band])),F=factsOf(S),cand=legacy(S)?S.regime_meta?.strategic?.candidate:F.cand,ok=!legacy(S)&&known(cand)&&candOf(cur,F)===cand;let rule=null;
  if(ok){
    const adv=rows.filter(r=>r.band==="adverse").map(r=>r.label),sup=rows.filter(r=>r.band==="supportive").map(r=>r.label);let r=treeV1(cur.macro,cur.demand,cur.cycle);
    rule=(adv.length>1?`Вниз тянут ${listed(adv)}`:adv.length?`Вниз тянет ${adv[0]}`:lofty(r)?`Поддерживают ${listed(sup)}`:"Ни одно направление не перевешивает")+` — это режим ${reg(r)}`;
    if(dear(F)&&lofty(r)){r="transition";rule+=`, но ${F.val==null?"нет данных об оценке":"BTC дорогой"} — ${reg("transition")}`}
    if(r!==cand)rule+=`, а ${F.rec==="good"&&cand==="transition"?"признаки разворота поднимают его":"макрошок опускает его"} до ${reg(cand)}`;
  }
  return{rows,ok,rule,cand};
}
// ПОЧЕМУ СТОЛЬКО: режим даёт ступень, пол поднимает её. Числа и полы — из решения.
export function floorOf(S){
  const I=isObj(S.decision?.inputs)?S.decision.inputs:{},f=isObj(S.regime_meta?.strategic?.floor)?S.regime_meta.strategic.floor:{},c=Number.isInteger(I.floor_closes)?I.floor_closes:Number.isInteger(f.closes)?f.closes:0,rung=Math.max(0,Math.min(FL.length,c));
  return{rung,level:rung?(fin(f.level_pct)?f.level_pct:FL[rung-1]):null,next:rung<FL.length?FL[rung]:null};
}
const capState=S=>{const c=S.decision?.inputs?.capitulation_floor;return isObj(c)&&c.active===true&&Number.isInteger(c.clear_fixes)&&Number.isInteger(c.need)&&c.need>0?c:null};
// СБОЙ НА РЫНКЕ: слова — как у бота и у сигнала «Сбой рынка», причина — из решения (integrity.by). Нет причины — названы обе.
export function failureOf(S){
  if(!S?.override)return null;
  const by=S.decision?.inputs?.integrity?.by??liveIn(S)?.detectors?.integrity?.by,ins=String(det(S,"integrity").inputs??""),bp=Number(/spread (\d+) б\.п\./.exec(ins)?.[1]??NaN),coins=[...String(met(S,"stablecoin_peg").delta??"").matchAll(/([A-Z]{3,5}) ([\d.]+)/g)].map(x=>[x[1],Number(x[2])]).sort((a,b)=>Math.abs(b[1]-1)-Math.abs(a[1]-1));
  return{title:"Сбой на рынке",cause:by==="depeg"?`${coins[0]&&Math.abs(coins[0][1]-1)>=.01?`${coins[0][0]} стоит ${num(coins[0][1],2)}${NB}$ вместо одного`:"стейблкоин потерял привязку к доллару"}`:by==="dispersion"?`цены на биржах разошлись${fin(bp)&&bp>=100?` на${NB}${pc(bp/100,1)}`:""}`:"цены на биржах разошлись или стейблкоин потерял привязку к доллару"};
}
export function reasonOf(S,now){
  const D=S.decision||{},t=D.target_pct,base=fin(D.base_target_pct)?D.base_target_pct:null,s=S.regime?.strategic,b=arr(D.binding_overlays),F=factsOf(S),out=[];
  if(!fin(t))return{title:"Почему доля скрыта",lines:[],regime:s,base:null,floor:null};
  const lifted=base!==null&&t!==base,title=lifted?`Почему ${pc(t)}, а${NB}не${NB}${pc(base)}`:`Почему ${pc(t)}`;
  if(s==="emergency")return{title,lines:[`${cap1(failureOf({...S,override:true}).cause)}. Пока сбой не пройдёт, держать BTC нельзя.`],regime:s,base,floor:null};
  if(known(s)&&base!==null)out.push(`${REG[s].say}. Режим ${reg(s)}${lifted?" сам по себе даёт":" — это"} ${pc(base)}.`);
  let floor=null;
  if(b.includes("recovery_floor")){const fl=floorOf(S);floor="recovery_floor";out.push(`Но BTC дёшев и есть признаки разворота — ${F.hits} из${NB}3. Поэтому доля не меньше ${pc(fl.level??t)}: это пол восстановления${fl.rung&&!legacy(S)?`, ступень ${fl.rung} из${NB}${FL.length}`:""}.`)}
  else if(b.includes("capitulation_floor")){const c=capState(S),I=isObj(D.inputs)?D.inputs:{},at={p:fin(I.mvrv_percentile)?I.mvrv_percentile:null,deep:I.mvrv_percentile_deep,two:fin(I.mvrv_percentile_deep)&&I.deep_window_used!==false};floor="capitulation_floor";
    out.push(c&&c.clear_fixes?`Доля не меньше ${pc(CAP)}: пол капитуляции ещё стоит, хотя BTC уже не${NB}так дёшев. До снятия — ${days(c.need-c.clear_fixes)} из${NB}${c.need}.`:`Но BTC исторически дёшев${at.p==null?"":` — ${cheaper(at)}`}. Поэтому доля не меньше ${pc(CAP)}: это пол капитуляции.`)}
  else if(F.rec==="good"&&F.shock==="fired")out.push("Признаки разворота есть, но мировой шок не даёт поднять долю.");
  const note=liveNote(S,now);
  return{title,lines:out,note,regime:s,base,floor};
}
/*
 * СЛЕДУЮЩИЕ РЕШЕНИЯ ПРИ НЕИЗМЕННЫХ УСЛОВИЯХ — шагами движка (порядок — stepV3) от состояния, записанного в снимке: режим, засчитанный день
 * повышения, ступень пола восстановления, счёт снятия пола капитуляции. cand — режим по этим условиям, live — признаки разворота действуют.
 */
export function stepsAhead(S,{cand,live,cheap},n){
  const m=isObj(S.regime_meta?.strategic)?S.regime_meta.strategic:{},k=isObj(S.decision?.inputs?.capitulation_floor)?S.decision.inputs.capitulation_floor:{},out=[];let r={s:S.regime?.strategic,p:m.pending?.candidate??null,n:m.pending?.fixes??0},rung=floorOf(S).rung,cap={cf:k.active===true?1:0,cx:Number.isInteger(k.clear_fixes)?k.clear_fixes:0};
  for(let i=0;i<n;i++){r=dailyHysteresisStepV3(r,cand);rung=live?Math.min(FL.length,rung+1):0;cap=capitulationFloorStepV3(cap,cheap);out.push({regime:r.s,rung,cap:cap.cf===1})}
  return out;
}
// Доля на решении k (0 — ближайшее), если режим по данным станет cand; «дёшево» и признаки разворота — нынешние или заданные. Доли режимов — из снимка
// (regime_targets_pct, с полами, какие стоят сейчас); пол уходит — из лестницы правил. floor — только полы.
function sharesAhead(S,o={}){
  const R=isObj(S.decision?.regime_targets_pct)?S.decision.regime_targets_pct:{},F=factsOf(S),rung=floorOf(S).rung,had=!!capState(S)||arr(S.decision?.binding_overlays).includes("capitulation_floor"),live=o.live??(F.rec==="good"&&F.shock!=="fired"),cheap=o.cheap??F.cheap,fl=n=>n?FL[n-1]:0;
  const at=(cand,k)=>{const x=stepsAhead(S,{cand,live,cheap},k+1).at(-1),floor=Math.max(fl(x.rung),x.cap?CAP:0),own=x.rung<rung||(had&&!x.cap)?V3.ladder[x.regime]:R[x.regime];return{pct:fin(own)?Math.max(own,floor):null,byRegime:fin(own)&&V3.ladder[x.regime]>floor}};
  return liveIn(S)?at:cand=>({pct:R[cand]??null,byRegime:true});
}
// Режим по свежим данным, если он уже не тот, что действует. Ухудшение принимается сразу, улучшение — на второй день подряд.
function liveNote(S,now){
  const s=S.regime?.strategic,c=liveIn(S)?.candidate,O=POLICY_V1.strategic_order;if(!known(s)||!known(c)||c===s)return null;const up=O.indexOf(c)>O.indexOf(s),x=sharesAhead(S)(c,up?1:0),to=x.pct;if(up&&fin(to)&&to!==S.decision.target_pct&&!x.byRegime)return null;
  const head=`По свежим данным режим — ${reg(c)}`;
  return!fin(to)?`${head}.`:to===S.decision.target_pct?`${head}. Пока держит пол, на${NB}долю это не влияет.`:`${head}, это ${pc(to)}. Вступит ${O.indexOf(c)<O.indexOf(s)?whenFix(fixOf(S).at,now):"после двух дней подряд"}.`;
}

// ЧТО ИЗМЕНИТ ДОЛЮ. Доли — из снимка: regime_targets_pct уже учитывает полы. Строка: доля, условие, где мы сейчас, срок.
const MOVE={up:{neutral:["перестанет тянуть вниз","перестанут тянуть вниз"],supportive:["начнёт поддерживать","начнут поддерживать"]},dn:{adverse:["потянет вниз","потянут вниз"],neutral:["перестанет поддерживать","перестанут поддерживать"]}};
function routesOf(S,rows){
  const at=sharesAhead(S),target=S.decision?.target_pct,F=factsOf(S),stay=[0,1].map(k=>at(F.cand,k).pct),opt=rows.map(r=>r.score==null||!r.n?[{b:r.band,k:0}]:BANDS.map(b=>({b,k:b===r.band?0:hop(r.score,r.n,b)})).filter(o=>o.k!=null));
  const better=(x,y,nearer)=>!y||x.k<y.k||(x.k===y.k&&(x.moves.length<y.moves.length||(x.moves.length===y.moves.length&&nearer)));let up=null,down=null;
  for(const m of opt[0])for(const d of opt[1])for(const c of opt[2]){
    const k=m.k+d.k+c.k,cand=candOf({macro:m.b,demand:d.b,cycle:c.b},F);if(!k)continue;const lo=at(cand,0).pct,hi=at(cand,1).pct;
    const x={k,moves:[m,d,c].map((o,i)=>({row:rows[i],to:o.b,k:o.k})).filter(o=>o.k)};
    // Улучшение — на втором решении, ухудшение — на ближайшем; строка есть, только если без этого условия доля в тот день будет другой.
    if(fin(hi)&&hi>target&&hi>stay[1]&&better(x,up,up&&hi<up.pct))up={...x,pct:hi};
    if(fin(lo)&&lo<target&&lo!==stay[0]&&better(x,down,down&&lo>down.pct))down={...x,pct:lo};
  }
  return{up,down};
}
function routeText(x){
  const byVerb=new Map(),at=[];
  for(const m of x.moves){const up=BANDS.indexOf(m.to)>BANDS.indexOf(m.row.band),edge=m.to==="supportive"||(m.to==="neutral"&&!up)?RB.supportive_min:RB.adverse_max,verb=MOVE[up?"up":"dn"][m.to];
    if(!byVerb.has(verb))byVerb.set(verb,[]);byVerb.get(verb).push(m.row);at.push(`${m.row.label}: сейчас ${sgn(m.row.score)}, нужно ${up?"выше":"ниже"} ${sgn(edge)}`)}
  const low=t=>t[0].toLowerCase()+t.slice(1),parts=[...byVerb].map(([v,r],i)=>`${r.map((q,k)=>i||k?low(q.label):q.label).join(" и ")} ${v[r.length>1||r[0].key!=="demand"?1:0]}`);
  return{title:x.moves.length>2?`${x.moves.every(m=>BANDS.indexOf(m.to)>BANDS.indexOf(m.row.band))?"Улучшатся":"Изменятся"} все три направления`:parts.join(", "),text:at.join(". ")+"."};
}
const integrityOf=S=>{const c=liveIn(S)?.detectors?.integrity;return isObj(c)?c:null};
// Закрытие дня уже ниже цены правила, а оценка на странице — за день раньше: пол включится в ближайшее решение.
export function closedBelowCap(S){
  const L=liveIn(S),px=rulePx(S,"capitulation_floor"),close=L?.closed_close,day=L?.closed_day,mv=met(S,"mvrv_cycle").observed_at;
  if(!fin(px)||!fin(close)||typeof day!=="string"||!(close<px)||(typeof mv==="string"&&mv.slice(0,10)>=day))return null;
  return{day:dateWord(day),close,px};
}
// Доля в день, когда пол капитуляции снимется: цена выше порога, поэтому «дёшево» больше не добавляет балла циклу, а до снятия проходит столько
// решений, сколько осталось в счёте. Режим за это время может и улучшиться — тогда доля не упадёт, и строки нет.
function capGone(S,F,w){
  if(!liveIn(S)||!w.ok)return S.decision.base_target_pct;const c=capState(S),k=c?c.need-c.clear_fixes-1:0,cur=Object.fromEntries(w.rows.map(r=>[r.key,r.band])),cyc=w.rows.find(r=>r.key==="cycle"),val=F.val>0?0:F.val;
  if(F.val>0&&fin(cyc?.score))cur.cycle=bandOf(cyc.score-50*F.val/cyc.n);
  return sharesAhead(S,{cheap:false})(candOf(cur,{...F,val}),k).pct;
}
function capExit(S,F,now,pct){
  const c=capState(S),need=c?.need??1,px=rulePx(S,"capitulation_floor"),X=isObj(S.valuation_levels?.floor_exit)?S.valuation_levels.floor_exit:null,drift=X&&fin(X.drift_week_pct)?X.drift_week_pct:null;
  const bar=px?`закрытие выше порога, сегодня он ${kusd(px,1)}${drift?` и${NB}${drift<0?"опускается":"растёт"} на${NB}${num(Math.abs(drift),1)}${NB}% в${NB}неделю`:""}`:`цена вне ${VAL.cheap_max_percentile}${NB}% самых дешёвых дней`;
  const text=`${need>1?`${cap1({2:"два",3:"три",4:"четыре"}[need]||String(need))} дня подряд ${bar}`:cap1(bar)}.${c?.clear_fixes?` Уже ${c.clear_fixes} из${NB}${need}.`:""}`;
  // Срок — тот же диапазон, что в «Дальше»: дата сильно зависит от цены. Без пути доли — срок при нынешней цене.
  const N=nextOf(S,now),same=N?.when&&pathOf(S)?.moves[0]?.pct===pct&&!pathOf(S).moves[0].overlays.includes("capitulation_floor");
  const when=same?`${N.when}${N.range?`, если цена останется ${N.range}`:N.loose?"":", если цена и данные не изменятся"}`:X&&fin(X.price_usd)?(fin(Date.parse(X.exit_fix))?`${dayName(X.exit_fix,now)}, если цена останется ${kusd(X.price_usd,1)}`:"не раньше чем через два месяца при нынешней цене"):need>1?null:whenFix(fixOf(S).at,now);
  return{title:"BTC перестанет быть исторически дешёвым",text,when};
}
export function stepsOf(S,now,w=whyOf(S)){
  const D=S.decision||{},target=D.target_pct,base=D.base_target_pct,b=arr(D.binding_overlays),s=S.regime?.strategic,R=isObj(D.regime_targets_pct)?D.regime_targets_pct:{},at=sharesAhead(S),meta=isObj(S.regime_meta?.strategic)?S.regime_meta.strategic:{},first=[],soon=[],hint=[];
  if(!fin(target))return[];
  if(legacy(S))return[{dir:"",pct:null,title:"Снимок принят прежними правилами",text:"Условия смены появятся со следующим снимком.",when:null}];
  const F=factsOf(S),fl=floorOf(S),FX=fixOf(S),onFix=whenFix(FX.at,now),twice=FX.at?`не раньше ${dayTime(T(FX.at)+DAY,now)}: нужны два дня подряд`:"нужны два дня подряд",live=F.rec==="good"&&F.shock!=="fired",checks=F.parts;
  if(s==="emergency")return[{dir:"up",pct:null,title:"Сбой на рынке пройдёт",text:"Первый же снимок без сбоя возвращает прежнюю долю.",when:null}];
  // Разброс цен площадок выше порога аварии на одном снимке: правило ждёт второго.
  if(integrityOf(S)?.pending)first.push({dir:"dn",pct:V3.ladder.emergency,title:"Цены на биржах разошлись",text:"Если это повторится на следующем снимке, включится аварийный режим.",when:"следующий снимок"});
  const recPx=rulePx(S,"recovery_anchor"),capPx=rulePx(S,"capitulation_floor"),twoOf=`нужно два из${NB}трёх, сейчас ${F.hits}`;
  // Пол, который держит долю: первым стоит его снятие.
  const cur=Object.fromEntries(w.rows.map(r=>[r.key,r.band])),own=!!liveIn(S)&&w.ok;
  if(b.includes("recovery_floor")&&fin(base)){const after=own?sharesAhead(S,{live:false})(candOf(cur,{...F,rec:"calm"}),0).pct:Math.max(base,F.cheap?CAP:0);
    if(after<target)first.push({dir:"dn",pct:after,more:after>V3.ladder.defensive,title:"Признаки разворота пропадут",text:`${cap1(twoOf)}, и${NB}цена ${recPx?`ниже ${kusd(recPx,1)}`:`среди ${VAL.recovery_anchor_below_percentile}${NB}% самых дешёвых дней`}.`,when:onFix,checks})}
  else if(b.includes("capitulation_floor")&&fin(base)){const after=capGone(S,F,w);if(fin(after)&&after<target)first.push({dir:"dn",pct:after,...capExit(S,F,now,after)})}
  let up=null,dn=null;
  // Если к этому дню режим сам даёт больше пола, строку называет режим.
  const step=fl.rung&&live&&fin(fl.next)&&fl.next>target&&!(own&&at(F.cand,0).byRegime)?{dir:"up",pct:fl.next,title:"Признаки разворота продержатся ещё день",text:`${cap1(twoOf)}. Пол восстановления поднимется на ступень ${fl.rung+1} из${NB}${FL.length}.`,when:onFix,checks}:null;
  // Режим, чью ступень в его день обгонит пол, в список не идёт: доля тогда будет выше.
  const above=x=>!!x&&fin(x.pct)&&x.pct>target&&x.byRegime;
  // Повышение, ждущее второго дня; режим по свежим данным, которого решение ещё не видело.
  const pend=isObj(meta.pending)&&known(meta.pending.candidate)?meta.pending:null,pt=pend?at(pend.candidate,0):null,cand=known(F.cand)&&F.cand!==s?F.cand:null,ct=cand?at(cand,1):null,cd=cand?at(cand,0).pct:null,fading=pend&&known(F.cand)&&F.cand!==pend.candidate;
  if(pend&&above(pt))up={dir:"up",pct:pt.pct,title:`Режим ${reg(pend.candidate)} подтвердится второй день подряд`,text:fading?`Первый день засчитан, но по свежим данным режим уже ${reg(F.cand)}.`:"Первый день засчитан.",when:whenFix(FX.hold,now),weak:!!fading};
  if(!up&&above(ct))up={dir:"up",pct:ct.pct,title:`Режим станет ${reg(cand)}`,text:"По свежим данным уже так.",when:twice};
  if(fin(cd)&&cd<target)dn={dir:"dn",pct:cd,title:`Режим станет ${reg(cand)}`,text:"По свежим данным уже так.",when:onFix};
  if(w.ok){const r=routesOf(S,w.rows);
    if(!up&&r.up)up={dir:"up",pct:r.up.pct,...routeText(r.up),when:twice};
    if(!dn&&r.down)dn={dir:"dn",pct:r.down.pct,...routeText(r.down),when:onFix};
  }else{const O=POLICY_V1.strategic_order,i=O.indexOf(s),shut=x=>lofty(x)&&(!fin(F.p)||F.p>=gatePct());
    if(!up)for(let k=i+1;i>=0&&k<O.length;k++)if(!shut(O[k])&&fin(R[O[k]])&&R[O[k]]>target){up={dir:"up",pct:R[O[k]],title:`Режим станет ${reg(O[k])}`,text:"",when:twice};break}
    if(!dn)for(let k=i-1;k>0;k--)if(fin(R[O[k]])&&R[O[k]]<target){dn={dir:"dn",pct:R[O[k]],more:R[O[k]]>V3.ladder.defensive,title:"Режим ухудшится",text:"",when:onFix};break}
  }
  if(!up&&target<V3.ladder.unconfirmed_positive&&(F.val===null||F.val<=-1))hint.push({dir:"",pct:null,title:`Выше ${pc(V3.ladder.transition)} доля не поднимется`,text:F.val===null?"Нет данных об оценке BTC.":`BTC ${cheaper(F)}. Нужно меньше ${gatePct()}${NB}%.`,when:null});
  // Пол восстановления ещё не включён, а BTC для него достаточно дёшев.
  const k=FL.findIndex(x=>x>target),rec=!fl.rung&&F.anchor&&F.shock!=="fired"&&k>=0?own?sharesAhead(S,{live:true})(candOf(cur,{...F,rec:"good"}),k):{pct:FL[k],byRegime:false}:null;
  if(rec&&!(live&&rec.byRegime))(live?soon:hint).push({dir:"up",pct:rec.pct,title:live?`Признаки разворота продержатся ${days(k+1)}`:"Появятся два признака разворота из трёх",text:live?`Сейчас ${F.hits} из${NB}3 — достаточно.`:`Сейчас ${F.hits}. Доля растёт ступенями ${FL.join(`${NB}→${NB}`)}${NB}%, по одной в${NB}день.`,when:FX.at?`${k?"не раньше ":""}${dayTime(T(FX.at)+k*DAY,now)}`:null,checks});
  const below=!b.includes("capitulation_floor")&&target<CAP&&!F.cheap?closedBelowCap(S):null;
  if(below)hint.push({dir:"up",pct:CAP,title:"BTC стал исторически дёшев",text:`${cap1(below.day)} закрытие ${kusd(below.close,1)}, порог ${kusd(below.px,1)}. Осталось подтверждение Coin${NB}Metrics.`,when:onFix});
  else if(!b.includes("capitulation_floor")&&target<CAP&&fin(F.p)&&F.p<VAL.recovery_anchor_below_percentile)hint.push(F.cheap?{dir:"up",pct:CAP,title:"BTC стал исторически дёшев",text:`${cap1(cheaper(F))}.`,when:onFix}:{dir:"up",pct:CAP,title:"BTC станет исторически дешёвым",text:`${capPx?`Закрытие ниже ${kusd(capPx,1)}.`:`Нужно попасть в${NB}${VAL.cheap_max_percentile}${NB}% самых дешёвых дней${F.two?" в обоих окнах":""}.`} Сейчас ${cheaper(F)}.`,when:null});
  const out=[...first,...(step?[step]:[]),...soon,...(up?[up]:[]),...hint,...(dn?[dn]:[])];
  return out.length?out:[{dir:"dn",pct:V3.ladder.emergency,title:"Сбой на рынке",text:"Стейблкоин теряет привязку — сразу. Цены бирж расходятся — на втором снимке подряд.",when:null}];
}

// ЕСЛИ НИЧЕГО НЕ ИЗМЕНИТСЯ — путь доли от сборщика (target_path). Срок зависит от цены, поэтому называется диапазоном: когда
// доля сменится, если цена встанет на ±3 % от нынешней (near). Путь не от этой доли не показывается.
export function pathOf(S){
  const p=S?.target_path,t=S?.decision?.target_pct;if(!isObj(p)||!fin(t)||p.from_pct!==t||!Array.isArray(p.steps)||!fin(Date.parse(p.until)))return null;
  const steps=objs(p.steps).filter(x=>fin(Date.parse(x.at))&&fin(x.target_pct));let was=t;const moves=[];for(const x of steps){if(x.target_pct!==was)moves.push({at:Date.parse(x.at),pct:x.target_pct,overlays:arr(x.overlays),strategic:x.strategic});was=x.target_pct}
  const near=objs(p.near).filter(x=>fin(x.price_usd)).map(x=>({price:x.price_usd,at:x.at?Date.parse(x.at):null,pct:fin(x.target_pct)?x.target_pct:null}));
  return{price:p.price_usd,until:Date.parse(p.until),moves,near};
}
export function nextOf(S,now){
  const p=pathOf(S),t=S?.decision?.target_pct;if(!fin(t)||S.regime?.strategic==="emergency")return null;
  if(!p)return null;
  const m=p.moves[0],b=arr(S.decision?.binding_overlays);
  if(!m){const early=p.near.filter(x=>x.at!==null).sort((a,b)=>a.at-b.at)[0];return{kind:"calm",title:"Смены не видно",text:early?`При нынешней цене доля не изменится ещё два месяца. При ${kusd(early.price)} станет ${pc(early.pct)}.`:"Если цена и данные не изменятся, доля останется прежней ещё два месяца."}}
  // same — при обеих ценах доля станет той же: срок — диапазон. Иначе известен только самый ранний.
  const hit=p.near.filter(x=>x.at!==null&&x.pct===m.pct),same=p.near.length===2&&hit.length===2,dates=[m.at,...hit.map(x=>x.at)].sort((a,b)=>a-b),from=dates[0],to=dates.at(-1),wide=same&&to-from>=DAY,loose=p.near.length===2&&!same;
  const why=b.includes("capitulation_floor")&&!m.overlays.includes("capitulation_floor")?"BTC перестанет быть исторически дешёвым":b.includes("recovery_floor")&&!m.overlays.includes("recovery_floor")?"признаков разворота станет меньше двух":m.overlays.includes("recovery_floor")?"признаки разворота держатся":known(m.strategic)&&m.strategic!==S.regime?.strategic?`режим станет ${reg(m.strategic)}`:null;
  const lo=Math.min(...p.near.map(x=>x.price)),hi=Math.max(...p.near.map(x=>x.price));
  return{kind:m.pct<t?"down":"up",loose,pct:m.pct,from,to:wide||loose?to:from,why,title:`Дальше — доля ${pc(m.pct)}`,when:wide?`между ${dayWord(from)} и${NB}${dayWord(to)}`:loose?`не раньше ${dayWord(from)}`:dayName(from,now),range:wide?`${num(lo/1e3)}${TO}${kusd(hi)}`:null,
    text:`${why?cap1(why)+". ":""}${wide?`Если цена останется ${num(lo/1e3)}${TO}${kusd(hi)}.`:loose?`При нынешней цене — ${dayName(m.at,now)}.`:"Если цена и данные не изменятся."}`};
}

// ПЕРВЫЙ ЭКРАН. Слово о рынке, одна фраза «почему столько», два направления доли и четыре факта. Всё — из тех же функций,
// что разделы ниже: первый экран ничего не считает заново.
export const MOOD={emergency:"bad",defensive:"bad",deteriorating:"warn",transition:"warn",unconfirmed_positive:"warn",constructive:"good"};
export const moodOf=S=>{const s=S?.regime?.strategic;return Object.hasOwn(REG,s)?{word:REG[s].say,tone:MOOD[s]}:null};
export function leadOf(S,now){
  const R=reasonOf(S,now),t=S.decision?.target_pct;if(!fin(t))return"";
  if(R.regime==="emergency")return R.lines[0]||"";
  const own=known(R.regime)&&R.base!==null&&R.base!==t?`По рынку доля была бы ${pc(R.base)}, но `:"",say=x=>own?own+x:cap1(x).replace("поэтому она","поэтому доля");
  if(R.floor==="capitulation_floor")return capState(S)?.clear_fixes?say(`BTC только выходит из зоны «исторически дёшево», и${NB}доля пока держится на${NB}${pc(t)}.`):say(`BTC исторически дёшев — поэтому она не${NB}ниже ${pc(t)}.`);
  if(R.floor==="recovery_floor")return say(`BTC дёшев и${NB}есть признаки разворота — поэтому она не${NB}ниже ${pc(t)}.`);
  return known(R.regime)?`Для такого рынка правила держат ${pc(t)} лимита.`:"";
}
// Из чего получилась доля: режим и то, что его поправило. Строка — имя, пояснение, сколько даёт.
export function chainOf(S,now){
  const R=reasonOf(S,now),D=S.decision||{},F=factsOf(S),out=[];if(!fin(D.target_pct))return out;
  if(R.regime==="emergency")return[{name:"Сбой на рынке",text:R.lines[0]||"",value:pc(D.target_pct)}];
  if(known(R.regime)&&R.base!==null)out.push({name:REG[R.regime].say,text:`Режим ${reg(R.regime)}`,value:pc(R.base)});
  if(R.floor==="capitulation_floor"){const c=capState(S),I=isObj(D.inputs)?D.inputs:{},at={p:fin(I.mvrv_percentile)?I.mvrv_percentile:null,deep:I.mvrv_percentile_deep,two:fin(I.mvrv_percentile_deep)&&I.deep_window_used!==false};
    out.push({name:c?.clear_fixes?"BTC был исторически дёшев":"BTC исторически дёшев",text:c?.clear_fixes?`Уже не${NB}так дёшев: до снятия пола ${days(c.need-c.clear_fixes)} из${NB}${c.need}`:at.p==null?"Нет данных об оценке":cap1(cheaper(at)),value:`не${NB}меньше ${pc(CAP)}`})}
  else if(R.floor==="recovery_floor"){const fl=floorOf(S);out.push({name:"Есть признаки разворота",text:`${F.hits} из${NB}3, и BTC дёшев${fl.rung&&!legacy(S)?`. Ступень ${fl.rung} из${NB}${FL.length}`:""}`,value:`не${NB}меньше ${pc(fl.level??D.target_pct)}`})}
  else if(F.rec==="good"&&F.shock==="fired")out.push({name:"Мировой шок",text:"Признаки разворота есть, но шок не даёт поднять долю",value:"—"});
  return out;
}
// Куда доля может сдвинуться: next — путь при нынешней цене, если он посчитан, other — ближайшее условие в другую сторону.
export function waysOf(S,now){
  const t=S.decision?.target_pct;if(!fin(t)||legacy(S)||S.regime?.strategic==="emergency")return{next:null,other:null};
  const N=nextOf(S,now),st=stepsOf(S,now).filter(x=>x.dir&&fin(x.pct)&&!x.weak&&x.pct!==t),of=x=>x?{dir:x.dir,pct:x.pct,more:!!x.more,text:`${x.title}${x.when?`. ${cap1(x.when)}`:""}.`}:null,verb=(dir,pct)=>`${dir==="dn"?"Сократить":"Поднять"} до${NB}${pc(pct)}`;
  const next=!N?null:N.kind==="calm"?{dir:"",pct:null,title:"Без перемен",text:N.text}:{dir:N.kind==="down"?"dn":"up",pct:N.pct,main:true,title:verb(N.kind==="down"?"dn":"up",N.pct),text:`${cap1(N.when)}${N.range?`, если BTC останется ${N.range}`:N.loose?"":", если цена и данные не изменятся"}.`};
  const first=of(st[0]),dir=next?.dir||null,other=dir?of(st.find(x=>x.dir!==dir)):first;
  return{next:next??(first?{...first,title:verb(first.dir,first.pct)}:null),other:next?other:of(st.find(x=>x.dir!==st[0]?.dir))};
}
export function heroFacts(S,now){
  const W=waysOf(S,now),O=outlookOf(S),R=O?.risk,mv=movesOf(S),m=k=>mv.find(x=>x.label===k),day=m("за сутки"),mon=m("за месяц"),out=[];
  if(W.next)out.push({label:nextOf(S,now)?"Что дальше":"Что изменит долю",title:W.next.title,text:W.next.text});
  if(W.other)out.push({label:W.other.dir==="dn"?"Что снизит долю":"Что поднимет долю",title:`До${NB}${pc(W.other.pct)}${W.other.more?" или ниже":""}`,text:W.other.text});
  if(fin(S.price))out.push({label:"Цена BTC",title:usd(S.price),text:cap1([mon?`${spc(mon.pct)} за месяц`:"",day?`${spc(day.pct,1)} за сутки`:""].filter(Boolean).join(", "))});
  if(R)out.push({label:"Риск при вашей доле",title:`±${num(R.month)}${NB}% лимита в месяц`,text:R.deep?`${spc(R.deep.pct)}, если BTC упадёт до ${kusd(R.deep.usd)}`:""});
  return out;
}

// ПРОГНОЗ. Границы и вероятности посчитал сборщик; «что бывало» — неизменяемая справка. На решение не влияет.
const OUT_WHY={no_options:"нет цен опционов Deribit",options_stale:"цены опционов Deribit старше трёх часов",no_price:"нет цены BTC",no_expiry:"нет подходящего срока опционов",failed:"расчёт не выполнен"};
export function outlookOf(S){
  const o=isObj(S?.outlook)?S.outlook:null;if(!o)return null;
  const pair=r=>Array.isArray(r)&&r.length===2&&r.every(x=>fin(x)&&x>0)&&r[0]<r[1],hz=objs(o.horizons).filter(h=>pair(h.range68)&&pair(h.range90)&&typeof h.expiry==="string"&&fin(Date.parse(h.expiry+"T08:00:00Z")));
  const ranges=hz.map(h=>({at:Date.parse(h.expiry+"T08:00:00Z"),title:`к${NB}${dateWord(h.expiry)}`,short:dayMonU(h.expiry+"T08:00:00Z"),days:h.days,in:h.range68,out:h.range90})),R=isObj(o.risk)&&o.risk.target_pct===S.decision?.target_pct?o.risk:null,at=new Map(objs(R?.levels).filter(x=>fin(x.usd)&&fin(x.pct)).map(x=>[x.usd,x.pct]));
  const keys=[...new Set(hz.flatMap(h=>objs(h.levels).map(l=>`${l.side}|${l.usd}`)))].map(k=>{const[side,u]=k.split("|");return{side,usd:Number(u)}}).filter(l=>fin(l.usd)).sort((a,b)=>b.usd-a.usd);
  const levels=keys.map(l=>({...l,result:at.get(l.usd)??null,cells:hz.map(h=>{const c=objs(h.levels).find(y=>y.usd===l.usd&&y.side===l.side);return c&&fin(c.p)?{p:c.p,day:fin(c.day)?c.day:null,week:fin(c.week)?c.week:null}:null})}));
  const loss=objs(R?.losses)[0],risk=R&&fin(R.month_move_pct)&&R.target_pct>0?{month:R.month_move_pct,deep:loss&&fin(loss.low90_usd)&&fin(loss.low90_pct)?{usd:loss.low90_usd,pct:loss.low90_pct}:null}:null;
  const K=OUTLOOK_REFERENCE_V1,st=typeof o.history_state==="string"&&Object.hasOwn(K.states,o.history_state)?K.states[o.history_state]:null;
  const history=st?{label:st.label,days:st.days,ratio:o.history_state==="below_200w"&&fin(o.price_to_200w)?o.price_to_200w:null,rows:K.horizons_days.map((d,i)=>({after:d,median:st.outcomes[i].median,up:st.outcomes[i].up})),episodes:o.history_state==="below_200w"?K.below_200w_episodes:[],computed:K.computed_at,since:K.since.slice(0,4)}:null;
  return{empty:ranges.length?null:`Прогноза нет: ${OUT_WHY[o.reason]||"нет данных"}. На долю это не влияет.`,price:fin(o.price)?o.price:null,at:fin(Date.parse(o.observed_at))?Date.parse(o.observed_at):null,ranges,levels,risk,history,changes:levels.some(l=>l.cells.some(c=>c&&c.week!==null))?"week":levels.some(l=>l.cells.some(c=>c&&c.day!==null))?"day":null};
}
// СОБЫТИЯ. Дата без часа — сутки UTC.
export function eventsOf(S,now){
  return objs(S.events).filter(e=>typeof e.title==="string"&&fin(Date.parse(e.at))&&Date.parse(e.at)+(e.date_only?DAY:0)>now).map(e=>({at:Date.parse(e.at),day:e.date_only?dayMonU(e.at):dayMon(e.at),time:e.date_only?null:hm(e.at),title:cap1(e.title)+(fin(e.oi_btc)?`, ${num(e.oi_btc/1e3)}${NB}тыс.${NB}BTC`:""),url:/^https:\/\//.test(String(e.url))?e.url:null}));
}

// ЛЕНТА ВРЕМЕНИ: цена и доля с начала записи, сейчас, веер исходов и путь доли. Цены — из дневных строк монитора.
export const PAST_DAYS=160;
export function timelineOf(S,now){
  const t=S?.decision?.target_pct,at=fin(Date.parse(S?.generated_at))?Date.parse(S.generated_at):now,price=fin(S?.price)?S.price:null,rows=objs(S?.monitoring?.daily).filter(d=>fin(Date.parse(d.t))&&fin(d.price)&&d.price>0&&Date.parse(d.t)<=at&&at-Date.parse(d.t)<PAST_DAYS*DAY).map(d=>({t:Date.parse(d.t),p:d.price}));
  if(price&&(!rows.length||at-rows.at(-1).t>6e4))rows.push({t:at,p:price});
  if(rows.length<8)return null;
  const t0=rows[0].t,log=changeLog(S),share=[];
  if(log.length){let v=log[0].from;for(const c of log){if(Date.parse(c.t)<=t0){v=c.to;continue}if(!share.length)share.push({t:t0,pct:v});share.push({t:Date.parse(c.t),pct:c.to})}if(!share.length)share.push({t:t0,pct:v})}
  else if(fin(t))share.push({t:t0,pct:t});
  const O=outlookOf(S),p=pathOf(S),fan=O&&O.ranges.length&&O.price?{price:O.price,ranges:O.ranges}:null;
  return{past:rows,share,now:{t:at,p:rows.at(-1).p,pct:fin(t)?t:null},fan,path:p,until:Math.max(fan?O.ranges.at(-1).at:0,at+45*DAY),events:eventsOf(S,now),log:log.filter(c=>Date.parse(c.t)>=t0)};
}
// УРОВНИ ЦЕНЫ: что меняется, когда BTC их проходит. Цены — из снимка.
export function levelsOf(S){
  const C=cycleOf(S),L=lvl(S),out=[],put=(usd,name,text,kind)=>{if(fin(usd)&&usd>0)out.push({usd,name,text,kind})};
  put(L.valuation_gate?.price_usd,"BTC дорогой",`выше доля не больше ${pc(V3.ladder.transition)}`,"rule");
  const rare=OUTLOOK_REFERENCE_V1.states.below_200w.days;
  put(C?.ma.at(-1),"200-недельная средняя",`ниже BTC был ${num(rare)}${NB}${plural(rare,"день","дня","дней")} с${NB}${OUTLOOK_REFERENCE_V1.since.slice(0,4)} года`,"line");
  put(rulePx(S,"recovery_anchor"),"Дёшево для разворота","ниже возможен пол восстановления","rule");
  put(fin(S.valuation_levels?.realized_price_usd)?S.valuation_levels.realized_price_usd:C?.cost.at(-1),"Средняя цена покупки","ниже неё рынок в убытке","line");
  put(rulePx(S,"capitulation_floor"),"Исторически дёшево",`ниже доля не меньше ${pc(CAP)}`,"rule");
  return out.sort((a,b)=>b.usd-a.usd);
}
// ГРАФИК ЦИКЛА — недельные точки сборщика (cycle_chart), последняя — нынешняя цена.
export function cycleOf(S){
  const c=S?.cycle_chart;if(!isObj(c)||!Array.isArray(c.price)||c.price.length<9||!fin(Date.parse(c.as_of))||![c.ma_200w,c.cost].every(a=>Array.isArray(a)&&a.length===c.price.length))return null;
  const end=Date.parse(c.as_of),n=c.price.length,clean=a=>a.map(v=>fin(v)&&v>0?v:null);
  return{t:c.price.map((_,i)=>end-(n-1-i)*7*DAY),price:clean(c.price),ma:clean(c.ma_200w),cost:clean(c.cost)};
}
// ЦЕНА ЗА СУТКИ, НЕДЕЛЮ И МЕСЯЦ — из строк истории снимка и дневных строк монитора.
export function movesOf(S){
  const at=Date.parse(S?.generated_at),p=S?.price;if(!fin(at)||!fin(p))return[];
  const pts=[...objs(S.monitoring?.daily),...objs(S.history)].map(x=>({t:Date.parse(x.t),p:x.price})).filter(x=>fin(x.t)&&fin(x.p)&&x.p>0);
  return[["за сутки","сутки",DAY,3*HOUR],["за неделю","неделя",7*DAY,18*HOUR],["за месяц","месяц",30*DAY,30*HOUR]].map(([label,short,back,tol])=>{const b=pts.filter(x=>Math.abs(at-back-x.t)<=tol).sort((a,b)=>Math.abs(at-back-a.t)-Math.abs(at-back-b.t))[0];return b?{label,short,pct:(p/b.p-1)*100}:null}).filter(Boolean);
}

// КРАТКОСРОЧНАЯ КАРТИНА: три входа краткосрочного режима. Пороги — из запертой секции сборщика.
const TG={fragile:-35,calm:-10,led:15,market:-20};
export function tactRows(S){
  const L=S.blocks?.leverage?.tactical?.score,K=S.blocks?.market?.tactical?.score,q=["etf_regime","stablecoin_regime","exchange_supply","us_spot_premium"].map(id=>met(S,id).score).filter(x=>x!=null&&fin(x)),Q=q.length?q.reduce((a,x)=>a+x,0)/q.length*50:null;
  const row=(label,v,marks,zone,bad,good,note)=>({label,v:fin(v)?v:null,marks,zone,state:!fin(v)?"":bad(v)?"adverse":good(v)?"supportive":"neutral",note});
  return[row("Плечо и волатильность",L,[TG.fragile,TG.calm],[-100,TG.fragile,"adverse"],v=>v<=TG.fragile,()=>false,`хрупко ниже ${num(TG.fragile)}`),
    row("Быстрый спрос",Q,[0,TG.led],[TG.led,100,"supportive"],()=>false,v=>v>=TG.led,`покупатели ведут выше ${sgn(TG.led)}`),
    row("Качество цены",K,[TG.market],[-100,TG.market,"adverse"],v=>v<TG.market,()=>false,`норма выше ${num(TG.market)}`)];
}

// ПОКАЗАТЕЛИ. t — имя (как у бота), p — что это такое, s — единица ряда карточки, r — слова снимка → слова страницы.
const pct=x=>{const m=/([+-]?\d+(?:\.\d+)?)\s*%/.exec(x);return m?spc(Number(m[1]),1):null},val=x=>typo(x);
export const typo=s=>String(s??"").replace(/(^|[\s(])[-−]0(?=\s|%|$)/g,"$10").replace(/(^|[\s(·/])[-−](?=\d)/g,"$1−").replace(/(\d)\.(\d)/g,"$1,$2").replace(/(\d)%/g,`$1${NB}%`).replace(/\$\s?([\d,. ]+)(\s?(?:млрд|трлн|млн))?/g,(m,a,b)=>`${a.trim().replace(/,(?=\d{3}\b)/g,NB)}${b?NB+b.trim():""}${NB}$`).replace(/ (б\.п\.|п\.п\.|тыс\.|млн|млрд|трлн|BTC|\$|%)/g,`${NB}$1`);
// Готовый русский текст сборщика: только неразрывные пробелы. Точки в нём — даты.
const tidy=s=>String(s??"").replace(/ (б\.п\.|п\.п\.|тыс\.|млн|млрд|трлн|BTC|\$|%)/g,`${NB}$1`);
const two=(re,f)=>d=>{const m=re.exec(d);return m?f(...m.slice(1)):null},P=x=>spc(Number(x),1),N=(x,d)=>num(Number(x),d),S1=(x,d=1)=>sgn(Number(x),d);
export const IND={
  liquidity_regime:{t:"Чистая ликвидность ФРС",p:"сколько долларов от ФРС реально доступно рынкам",s:["млрд $",v=>num(v)],r:two(/^4н ([-\d.]+)% · 13н ([-\d.]+)%/,(a,b)=>`за 4 недели ${P(a)}, за 13 ${P(b)}`)},
  netliq_4w:{t:"Чистая ликвидность ФРС за 4 недели",p:"краткосрочное направление долларовой ликвидности",s:["изменение за 4 недели",v=>spc(v,1)],r:d=>rankWord(d)},
  netliq_13w:{t:"Чистая ликвидность ФРС за квартал",p:"среднесрочное направление долларовой ликвидности",s:["изменение за 13 недель",v=>spc(v,1)],r:d=>rankWord(d)},
  financial_conditions:{t:"Реальные ставки и курс доллара",p:"две главные цены, определяющие спрос на рисковые активы",s:["реальная доходность за 4 недели, б.п.",v=>sgn(v)],r:two(/^TIPS ([-\d.]+) б\.п\. · USD ([-\d.]+)%/,(a,b)=>`за 4 недели ставка ${S1(a,0)}${NB}б.п., доллар ${P(b)}`)},
  two_year:{t:"Доходность 2-летних облигаций США",p:"во что рынок оценивает будущую политику ФРС",s:["доходность",v=>pc(v,2)],v:v=>`${typo(v)} за${NB}4${NB}недели`,r:d=>`сейчас ${typo(d)}`},
  system_stress:{t:"Кредитный и рыночный стресс",p:"кредитные премии, страховка на акции и волатильность госдолга",s:["спред высокодоходных облигаций, п.п.",v=>num(v,2)],r:two(/^HY ([-\d.]+) б\.п\. · VIX\/VIX3M ([\d.]+)/,(a,b)=>`спред за 4 недели ${S1(a,0)}${NB}б.п., VIX к${NB}VIX3M ${N(b,2)}`)},
  macro_lens:{t:"Связь биткоина с Nasdaq",p:"торгуется ли биткоин как рисковый актив или живёт своей жизнью",v:v=>`корреляция ${typo(v)}`,r:two(/30д ([-+\d.]+) п\.п\./,a=>`за 30 дней отстал от индекса на ${S1(a)}${NB}п.п.`.replace("отстал от индекса на −","слабее индекса на ").replace("отстал от индекса на +","сильнее индекса на "))},
  tga_daily:{t:"Счёт Минфина США в ФРС",p:"когда Минфин тратит накопленное, деньги приходят в экономику",s:["млрд $",v=>num(v)],r:two(/([-+]\d+) млрд/,a=>`к среднему за неделю ${S1(a,0)}${NB}млрд`)},
  g3_liquidity:{t:"Балансы ФРС, ЕЦБ и Банка Японии",p:"мировая ликвидность целиком, а не только американская",s:["трлн $",v=>num(v,1)],r:two(/13н ([-+\d.]+)%/,a=>`за 13 недель ${P(a)}`)},
  gold_axis:{t:"Связь биткоина с золотом",p:"ведёт ли себя биткоин как защитный актив",s:["золото, $",v=>num(v)],v:v=>`корреляция ${typo(v)}`,r:two(/30д ([-+\d.]+) п\.п\./,a=>`за 30 дней ${Number(a)<0?"слабее":"сильнее"} золота на${NB}${N(Math.abs(Number(a)),1)}${NB}п.п.`)},
  etf_regime:{t:"Потоки в биткоин-ETF в США",p:"сколько денег инвесторы вложили в биткоин или вывели через биржевые фонды",s:["за 20 торговых дней, тыс. BTC",v=>sgn(v/1e3,1)],r:two(/^5д ([-\d.,]+(?: тыс\.| млн)?) BTC · 20д ([-\d.,]+(?: тыс\.| млн)?) BTC/,(a,b)=>`за 5 дней ${signed(a)}${NB}BTC, за 20 ${signed(b)}${NB}BTC`)},
  etf_1d:{t:"Потоки в ETF за день",p:"приток или отток денег за последний торговый день",s:["млн $",v=>sgn(v/1e6)]},
  etf_5d:{t:"Потоки в ETF за неделю",p:"приток или отток за пять торговых дней",s:["млн $",v=>sgn(v/1e6)],r:d=>rankWord(d)},
  etf_20d:{t:"Потоки в ETF за месяц",p:"приток или отток за двадцать торговых дней",s:["млрд $",v=>sgn(v/1e9,1)],r:d=>rankWord(d)},
  stablecoin_regime:{t:"Объём стейблкоинов",p:"сколько «долларов» внутри криптосистемы можно потратить на покупки",s:["млрд $",v=>num(v/1e9)],r:two(/^30д ([-\d.]+)% · 90д ([-\d.]+)%/,(a,b)=>`за 30 дней ${P(a)}, за 90 ${P(b)}`)},
  exchange_supply:{t:"Запас биткоинов на биржах",p:"растёт — монеты несут продавать, падает — уносят на хранение",s:["млн BTC",v=>num(v/1e6,2)],r:two(/^netflow 7д ([-+\d.,]+(?: тыс\.| млн)?) BTC · резерв 90д ([-\d.]+)%/,(a,b)=>`за 7 дней ${signed(a)}${NB}BTC, за 90 ${P(b)}`)},
  exchange_netflow_30d:{t:"Приток биткоинов на биржи за месяц",p:"чистое движение монет на биржи и с бирж",s:["тыс. BTC",v=>sgn(v/1e3)]},
  institutional_quality:{t:"Позиции фондов на CME",p:"покупают ли институционалы направленно или зарабатывают на арбитраже (отчёт CFTC)",s:["чистая позиция управляющих, % рынка",v=>pc(v,1)],r:(d,m,S)=>{const x=S.rule_facts?.institutional;return fin(x?.managers_4w_pp)&&fin(x?.hedge_shorts_4w_pp)?`за 4 недели управляющие ${S1(x.managers_4w_pp)}${NB}п.п., короткие позиции хедж-фондов ${S1(x.hedge_shorts_4w_pp)}`:two(/^asset mgr ([-\d.]+)% OI · lev\. net short ([-\d.]+)% OI/,(a,b)=>`управляющие ${P(a)} рынка, хедж-фонды ${P(-b)}`)(d)}},
  us_spot_premium:{t:"Премия американских бирж",p:"покупают ли биткоин дороже именно в США",r:()=>`Coinbase к другим биржам США, до ±8 — норма`},
  mvrv_cycle:{t:"Оценка рынка биткоина (MVRV)",p:"цена к средней цене покупки всех монет — мера накопленной прибыли рынка",s:["цена к средней цене покупки",v=>num(v,2)],v:(v,m)=>fin(m.value_num)?m.value_num>50?`дороже, чем в ${num(m.value_num)}${NB}% дней`:`дешевле, чем в ${share(m.value_num)}${NB}% дней`:typo(v),r:two(/^MVRV ([\d.]+) · Δ90д ([-\d.]+)%/,(a,b)=>`MVRV ${N(a,2)}, за 90 дней ${P(b)}`)},
  sth_pricing:{t:"Цена к средней цене покупки недавних держателей",p:"ниже единицы — недавние покупатели в убытке, это типично для медвежьей фазы",s:["средняя цена покупки недавних, $",v=>num(v)],r:two(/\$([\d,]+)/,a=>`их средняя цена — ${num(Number(a.replaceAll(",","")))}${NB}$`)},
  realized_pnl:{t:"Продают в прибыль или в убыток",p:"устойчивые продажи в убыток — признак капитуляции (SOPR)",s:["SOPR за сутки",v=>num(v,3)],v:v=>{const x=Number(v);return fin(x)?x<1?`в убыток, ${num((1-x)*100,1)}${NB}%`:`в прибыль, ${num((x-1)*100,1)}${NB}%`:typo(v)},r:two(/LTH-SOPR ([\d.]+)/,a=>`давние держатели: ${Number(a)<1?`убыток ${num((1-Number(a))*100)}`:`прибыль ${num((Number(a)-1)*100)}`}${NB}%`)},
  network_security:{t:"Мощность сети и сложность майнинга",p:"устойчивое падение: майнеры выключают оборудование и продают монеты",s:["эксахешей в секунду",v=>num(v/1e18)],r:two(/^hashrate 90д ([-\d.]+)% · difficulty 90д ([-\d.]+)%/,(a,b)=>`за 90 дней мощность ${P(a)}, сложность ${P(b)}`)},
  hash_ribbons:{t:"Тренд мощности сети",p:"снижается — майнеры выключают оборудование; перелом вверх обычно бывает в конце капитуляции",s:["эксахешей в секунду",v=>num(v/1e18)],v:(v,m)=>fin(m.value_num)?m.value_num<1?"снижается":"растёт":typo(v),f:m=>fin(m.value_num)?`средняя за 30 дней на ${pc(Math.abs(m.value_num-1)*100,1)} ${m.value_num<1?"ниже":"выше"} 60-дневной${two(/крест (\d+) дн/,n=>`, перелом ${days(Number(n))} назад`)(m.delta??"")??""}`:null},
  fee_pressure:{t:"Комиссии в сети биткоина",p:"спрос на место в блоках",v:v=>two(/^([\d.]+) sat/,a=>`${a} ${plural(Number(a),"сатоши","сатоши","сатоши")} за${NB}байт`)(v)??typo(v),r:two(/([-+\d.]+)%/,a=>`следующий пересчёт сложности ${P(a)}`)},
  network_activity:{t:"Активность сети биткоина",p:"сколько адресов и транзакций реально работает в сети",s:["активных адресов, тыс.",v=>num(v/1e3)],r:two(/^адреса ([-\d.]+)% · tx ([-\d.]+)%/,(a,b)=>`адреса ${P(a)}, транзакции ${P(b)}`)},
  miner_regime:{t:"Доходность майнинга",p:"сколько майнеры зарабатывают на единицу мощности",s:["$ за петахеш в сутки",v=>num(v*1e15,1)],r:two(/30д ([-\d.]+)%/,a=>`за 30 дней ${P(a)}`)},
  trend_regime:{t:"Тренд цены биткоина",p:"положение цены относительно её долгосрочных средних",s:["BTC, $",v=>num(v)],r:two(/200D ([-\d.]+)%/,a=>`к 200-дневной средней ${P(a)}`)},
  drawdown:{t:"Падение от исторического максимума",p:"на какой стадии цикла находится рынок",s:["BTC, $",v=>num(v)],r:()=>""},
  carry_regime:{t:"Стоимость плеча",p:"сколько стоит держать длинную позицию с плечом",r:two(/^funding ([-+\d.]+)%\/8ч · basis ([-\d.]+)%/,(a,b)=>`ставка ${spc(Number(a),3)} за 8 часов, фьючерс ${P(b)} годовых`)},
  funding:{t:"Ставка финансирования",p:"кто переплачивает за плечо: плюс — покупатели, минус — продавцы",v:v=>two(/([-+\d.]+)%/,a=>`${spc(Number(a),3)} за 8 часов`)(v)??typo(v),r:two(/(\d+)/,a=>`${a} ${plural(Number(a),"площадка","площадки","площадок")}`)},
  oi_quality:{t:"Открытый интерес по фьючерсам",p:"растёт ли плечо в системе вместе с ценой",s:["тыс. BTC",v=>num(v/1e3)],r:two(/^цена 7д ([-\d.]+)% · OI ([-\d.]+)%(?:.*охват (\d+)%)?/,(a,b,c)=>`за 7 дней цена ${P(a)}, позиции ${P(b)}${c?`; видно ${c}${NB}% рынка`:""}`)},
  oi_purge_24h:{t:"Открытый интерес за сутки",p:"резкий сброс вместе с ценой — каскад ликвидаций",v:v=>pct(v)??typo(v),r:d=>{const x=pct(d);return x?`цена ${x}`:typo(d)}},
  realized_volatility:{t:"Волатильность биткоина за 30 дней",p:"насколько сильно цена колебалась в последний месяц",s:["годовая волатильность",v=>pc(v)],v:v=>`${typo(v)} годовых`,r:(d,m)=>rankWord(d,`2${NB}года`)+(m.score<0&&/^([0-9]|[1-4]\d)-й/.test(d)?": подозрительно тихо":"")},
  options_vol:{t:"Волатильность опционов",p:"во сколько рынок оценивает страховку от движения цены",s:["индекс DVOL",v=>num(v)],r:two(/^DVOL ([\d.]+) · put-call IV ([-+\d.]+)/,(a,b)=>`DVOL ${N(a,1)}, защита от падения ${Number(b)>=0?"дороже":"дешевле"} на${NB}${N(Math.abs(Number(b)),1)}`)},
  vol_risk_premium:{t:"Ожидаемая волатильность минус прошлая",p:"дороже или дешевле обычного рынок продаёт страховку",v:v=>two(/([-+\d.]+)/,a=>`${S1(a)}${NB}п.п.`)(v)??typo(v),r:two(/RV30 ([\d.]+)/,a=>`прошлая за 30 дней ${N(a,1)}${NB}%`)},
  options_structure:{t:"Ближние опционы к дальним",p:"плюс — рынок ждёт движения прямо сейчас",r:two(/([\d.]+)$/,a=>`опционов на падение ${N(a,2)} на один на рост`)},
  spot_integrity:{t:"Согласованность цен на биржах",p:"расходятся ли цены между площадками — признак сбоя рынка",v:v=>`разброс ${typo(v)}`,r:two(/^USD ([\d.—]+) · USDT ([\d.—]+)/,(a,b)=>`норма — до 50: в долларах ${a}, в USDT ${b}`)},
  volume_confirmation:{t:"Объём торгов биткоином",p:"подкреплено ли движение цены реальным оборотом",s:["млрд $ в сутки",v=>num(v/1e9,1)],r:two(/^цена 30д ([-\d.]+)% · объём ([-\d.]+)%/,(a,b)=>`за 30 дней цена ${P(a)}, объём ${P(b)}`)},
  stablecoin_peg:{t:"Привязка стейблкоинов к доллару",p:"держат ли USDT и USDC курс один к одному",v:v=>two(/([\d.]+)%/,a=>`отклонение ${pc(Number(a),2)}`)(v)??typo(v),r:d=>typo(d)},
};
function signed(x){const t=typo(String(x).trim());return/^[−+—0]/.test(t)?t:"+"+t}
function rankWord(d,win){const m=/(\d+)-й перцентиль/.exec(d);if(!m)return typo(d);const p=Number(m[1]);return`${p>50?"выше":"ниже"}, чем в${NB}${p>50?p:100-p}${NB}% дней${win?` за${NB}${win}`:""}`}
export const nameOf=(id,fallback)=>IND[id]?.t||fallback||id||"";
// Короткие имена — для узкого столбца «Почему»; полные стоят в разделе «Рынок сейчас».
const SHORT={liquidity_regime:"Ликвидность ФРС",financial_conditions:"Ставки и доллар",system_stress:"Кредитный стресс",etf_regime:"Потоки в ETF",stablecoin_regime:"Стейблкоины",exchange_supply:"Запас на биржах",institutional_quality:"Фонды на CME",mvrv_cycle:"Оценка (MVRV)",network_security:"Мощность сети",network_activity:"Активность сети",miner_regime:"Доходность майнинга",trend_regime:"Тренд цены"};
export const shortOf=(id,fallback)=>SHORT[id]||nameOf(id,fallback);
export const sc=v=>sgn(v,Number.isInteger(v)?0:1);
// Слово балла: полшага входят в расчёт полным весом, поэтому «слабо», а не «нейтрально».
export const scoreWord=s=>{if(s==null||!fin(s))return"нет данных";const a=Math.abs(s);return a<.25?"нейтрально":s>0?(a>=1.5?"сильно за":a>=1?"за":"слабо за"):a>=1.5?"сильно против":a>=1?"против":"слабо против"};
// СЛОВА ДВИЖКА → слова страницы. Ключи — ровно то, что печатает сборщик: page-view-test сверяет их с его текстом, и новое слово
// без перевода роняет тест.
const flat="без явного перекоса";
export const WORDS={
  liquidity_regime:{"расширение":"растёт","сжатие":"сжимается","нейтрально":"нейтрально"},
  financial_conditions:{"смягчение":"смягчаются","ужесточение":"ужесточаются","смешанно":"нейтрально"},
  system_stress:{"спокойно":"спокойно","напряжение":"напряжение","нейтрально":"нейтрально"},
  etf_regime:{"устойчивый приток":"устойчивый приток","устойчивый отток":"устойчивый отток","слабый приток":"слабый приток","смешанно":flat},
  stablecoin_regime:{"расширение":"растёт","сжатие":"сокращается","замедление":"рост замедлился","стабильно":"стабильно"},
  exchange_supply:{"сокращается":"сокращается","растёт":"растёт","сбалансировано":flat},
  institutional_quality:{"направленный спрос подтверждён":"покупают в расчёте на рост","ETF-поток частично похож на basis trade":"покупки похожи на арбитраж","управляющие сокращают длинную позицию":"управляющие сокращают позиции","смешанное позиционирование":flat},
  mvrv_cycle:{"нет данных оценки":"нет данных"},
  network_security:{"усиливается":"устойчива","ослабевает":"снижается","стабильна":"устойчива"},
  network_activity:{"расширяется":"растёт","сжимается":"падает","стабильна":"как обычно"},
  miner_regime:{"устойчива":"растёт","нейтрально":"без больших перемен","стресс":"падает"},
  trend_regime:{"выше 20W и 200D":"выше 20-недельной и 200-дневной средних","смешанный тренд":"между 20-недельной и 200-дневной средними","ниже среднесрочных опор":"ниже 20-недельной и 200-дневной средних","ниже 200W":"ниже 200-недельной средней"},
  carry_regime:{"спокойно":"спокойно","напряжение":"напряжение","перегрето / стресс":m=>{const x=/^funding ([-+\d.]+)%\/8ч · basis ([-\d.]+)%/.exec(m.delta??"");return!x?"напряжение":Number(x[1])>.02||Number(x[2])>=20?"плечо перегрето":Number(x[2])<0?"фьючерс дешевле биткоина":"за плечо платят продавцы"}},
  oi_quality:{"цена ↓, OI ↑":"цена падает, а плечо растёт","рост на быстром наборе OI":"цена растёт на новом плече","очистка OI на падении":"лишнее плечо сброшено","OI стабилен":"плечо стабильно","смешанная динамика":flat,"история накапливается":"история ещё копится"},
  // Дорогая страховка и мёртвая тишина дают один и тот же минус: их различают наклон опционов и собственная история DVOL.
  options_vol:{"спокойно":"спокойно","лёгкое напряжение":"напряжение","напряжение / сжатая пружина":m=>{const x=/^DVOL ([\d.]+) · put-call IV ([-+\d.]+)/.exec(m.delta??""),mid=median(objs(m.series).map(p=>p.v).filter(fin));return!x?"напряжение":Number(x[2])>10||mid!==null&&Number(x[1])>=mid?"страховка дорогая":mid===null?"напряжение":"подозрительно тихо"}},
  volume_confirmation:{"рост подтверждён объёмом":"рост подтверждён объёмом","продажи подтверждены объёмом":"продажи подтверждены объёмом","боковой режим":"цена почти не меняется","движение без сильного подтверждения":"объём не подтверждает движение"},
  stablecoin_peg:{"неполное покрытие":"нет цены одной из двух монет"},
};
// ПОКАЗАТЕЛИ, КОТОРЫЕ ПРАВИЛО СЧИТАЕТ САМО. Слово — по баллу правила, число — то, по которому он посчитан (rule_facts; у снимка
// без этого поля — входы последнего решения, пока балл тот же). Чужое число рядом с баллом спорит с ним: 22.12.2026 строка
// показывала «ослабевает, −15,4 %» и балл 0.
const PP=v=>fin(v)?spc(v,1):"—",toMa=(c,m)=>fin(c)&&fin(m)&&m>0?(c/m-1)*100:null;
function ruleFacts(S,fam,score){
  const x=S.rule_facts?.[fam],y=S.monitoring?.v3_candidate?.inputs?.families?.[fam];
  if(isObj(x)&&x.score===score)return x;if(!isObj(y)||y.v3!==score)return null;
  return fam==="network"?{hashrate_pct:y.hashrate_30d_change_pct,difficulty_pct:y.difficulty_90d_change_pct}:{to_200d_pct:toMa(y.close,y.ma_200d),to_200w_pct:toMa(y.close,y.ma_200w)};
}
const OWN={
  network:(S,m,s)=>{const x=ruleFacts(S,"network",s);return{value:s>-.5?"устойчива":s>-1.5?"снижается":"резко падает",fact:x&&`за 90 дней мощность ${PP(x.hashrate_pct)}, сложность ${PP(x.difficulty_pct)}`}},
  trend:(S,m,s)=>{const x=ruleFacts(S,"trend",s),below=x&&fin(x.to_200w_pct)?x.to_200w_pct<0:m.value==="ниже 200W";return{value:WORDS.trend_regime[s>=2?"выше 20W и 200D":s>=0?"смешанный тренд":below?"ниже 200W":"ниже среднесрочных опор"],fact:x&&`закрытие к 200-дневной средней ${PP(x.to_200d_pct)}`}},
  // «Дёшево» требует согласия двух окон, поэтому показано то, в котором биткоин дороже.
  valuation:(S,m)=>{const F=factsOf(S);if(F.p===null)return null;const p=F.p<=50&&F.two?Math.max(F.p,F.deep):F.p;const say=x=>x>50?`дороже, чем в${NB}${share(100-x)}${NB}% дней`:`дешевле, чем в${NB}${share(x)}${NB}% дней`,also=x=>(x>50)===(p>50)?`в${NB}${share(x>50?100-x:x)}${NB}%`:say(x),four="за четыре года",all="за всю историю",mv=two(/^MVRV ([\d.]+)/,a=>`MVRV ${N(a,2)}`)(m.delta??"");
    return{value:say(p),fact:[F.two?p===F.p?`${four}, ${all} — ${also(F.deep)}`:`${all}, ${four} — ${also(F.p)}`:four,mv].filter(Boolean).join("; ")}},
};
// КАК СЧИТАЕТСЯ — коротко и без жаргона. Пояснения сборщика написаны языком методики и частью заперты вместе с правилом, поэтому
// заменены здесь. Числа порогов — из набора правил или сверены с ним в page-view-test.
const part=t=>()=>`Часть показателя «${IND[t].t}», отдельно не голосует.`;
export const NOTES={
  liquidity_regime:()=>"Баланс ФРС минус счёт Минфина и деньги, оставленные в ФРС на ночь. Изменения за 4 и 13 недель сравниваются с прошлыми пятью годами. Если за 13 недель стало меньше, балл не выше нуля. Другие центробанки не учтены.",
  netliq_4w:part("liquidity_regime"),netliq_13w:part("liquidity_regime"),
  financial_conditions:()=>"Изменения за 4 недели сравниваются с прошлыми. Доходность — за вычетом инфляции. Растут ставка и доллар — денег для риска меньше. Курс доллара ФРС публикует раз в неделю, поэтому он отстаёт на 3–11 дней: это не сбой.",
  two_year:()=>"Доходность падает и когда ждут мягкой политики, и когда боятся рецессии. Поэтому в расчёт не идёт.",
  system_stress:()=>"Три признака: надбавка за риск по слабым корпоративным облигациям, страховка на акции на месяц против трёх месяцев (VIX к VIX3M, выше единицы — паника) и колебания доходности 10-летнего госдолга США.",
  macro_lens:()=>"Насколько похожи дневные ходы за 60 дней: 1 — ходят вместе, 0 — каждый сам по себе. Чем выше, тем важнее для биткоина мировые условия.",
  tga_daily:()=>`Остаток на конец дня, с опозданием на сутки. В показателе «${IND.liquidity_regime.t}» стоит среднее за неделю: большой разрыв — движение, которого он ещё не видит.`,
  g3_liquidity:()=>"Три баланса сложены в долларах. В балл идёт только ФРС, а этот ряд показывает, что делает остальной мир. Банк Японии публикует данные раз в месяц.",
  gold_axis:()=>"Насколько похожи дневные ходы за 60 дней. Золото — по цене токена PAXG, она идёт за унцией с точностью до 0,3 %.",
  etf_regime:()=>"Потоки каждого дня переведены в биткоины по цене того же дня. Суммы за 5 и 20 торговых дней сравниваются с прошлыми. Если за 20 дней деньги уходили, балл не выше нуля.",
  etf_1d:()=>"Один день картины не меняет: правило смотрит на суммы за 5 и 20 дней.",etf_5d:part("etf_regime"),etf_20d:part("etf_regime"),
  stablecoin_regime:()=>"Изменения за 30 и 90 дней сравниваются с последними четырьмя годами. Это деньги, готовые к покупке, а не сами покупки. Если за 90 дней объём сократился, балл не выше нуля.",
  exchange_supply:()=>"Движение монет за 7 дней и изменение запаса за 90 сравниваются с последними четырьмя годами. Дни, когда биржи перекладывают монеты на свои же новые адреса, исключены. Часть движения — монеты ETF, поэтому с потоками в фонды показатель частично совпадает.",
  exchange_netflow_30d:()=>"Насколько изменился запас бирж за 30 дней. Плюс — монет на биржах стало больше.",
  institutional_quality:()=>"Отчёт CFTC выходит раз в неделю; правило смотрит, что изменилось за четыре недели. Плюс — управляющие покупают, а хедж-фонды не наращивают короткие позиции. Минус — управляющие продают или хедж-фонды наращивают короткие, пока в ETF идут деньги: это арбитраж, а не ставка на рост.",
  us_spot_premium:()=>"Цена на Coinbase против средней из трёх: Kraken, Bitstamp и Gemini. Всё в долларах, USDT не участвует.",
  mvrv_cycle:(S,m)=>`Процент — сколько прошлых дней биткоин по этой мере был дороже, чем сейчас. «Дёшево» — дешевле, чем в ${num(100-VAL.cheap_max_percentile)} % дней, сразу за четыре года и за всю историю; «дорого» — дороже, чем в ${num(VAL.expensive_min_percentile)} % дней за четыре года. Через 90 дней после «дёшево» цена была в среднем на 27,7 % выше, но это всего три дна, 129 дней с 2019 года.${two(/Δ90д ([-\d.]+)%/,a=>` Само отношение за 90 дней изменилось на ${P(a)}.`)(m.delta??"")??""}`,
  sth_pricing:()=>"Недавние — те, чьи монеты двигались за последние пять месяцев. На растущем рынке от их средней цены отскакивают вверх, на падающем в неё упираются снизу.",
  realized_pnl:()=>"Цена продажи к цене покупки по монетам, сменившим владельца, в среднем за 7 дней. Долго в убыток — идёт капитуляция, возврат в прибыль обычно её завершает.",
  network_security:()=>"Правило сравнивает среднюю за последние 30 дней со средней 90 дней назад: за один день мощность скачет на 8 %. Падение больше 5 % — минус, больше 15 % — сильный минус. Рост плюса не даёт: он сам идёт за ценой.",
  hash_ribbons:()=>"Признак запаздывает и всем известен, поэтому только для справки.",
  fee_pressure:()=>"Комиссии скачут из-за разовых волн, не связанных с ценой, поэтому не голосуют.",
  network_activity:()=>"Среднее за 30 дней против предыдущих 90, в сравнении с последними четырьмя годами. Адреса и переводы берутся у одного поставщика: разные считают их по-разному.",
  miner_regime:()=>"Доход майнеров в долларах, делённый на мощность сети: последние 30 дней против предыдущих 30. Падение больше 10 % — минус, больше 30 % — сильный минус, рост больше 15 % — плюс.",
  trend_regime:()=>"Правило берёт цену закрытия последних суток, а не текущую. Выше обеих средних, 20-недельной и 200-дневной, — сильный плюс, между ними — ноль, ниже обеих — минус.",
  drawdown:()=>"Сама глубина падения не говорит, дорого сейчас или дёшево, поэтому не голосует.",
  carry_regime:()=>"Две цены плеча: плата за бессрочный контракт раз в 8 часов, средняя по биржам, и надбавка фьючерса к биткоину в годовых. Умеренная цена — норма, поэтому плюса не бывает.",
  funding:()=>"Этой платой покупатели и продавцы бессрочных контрактов обмениваются каждые 8 часов. Глубокий минус — топливо для рывка вверх, но само по себе не сигнал.",
  oi_quality:(S,m)=>{const v=isObj(m.coverage?.venues)?Object.entries(m.coverage.venues).filter(([,x])=>fin(x)).sort((a,b)=>b[1]-a[1]):[],cme=m.coverage?.cme_btc;return`Открытые контракты в биткоинах и цена за 7 дней. Хуже всего, когда цена падает, а плечо растёт; когда падают оба, рынок очистился.${v.length?` Сейчас, тыс. BTC: ${v.map(([k,x])=>`${k} ${num(x/1e3)}`).join(", ")}.`:""}${fin(cme)?` На CME ещё ${num(cme/1e3)}, в балл они не входят.`:""}`},
  oi_purge_24h:()=>"Открытые контракты в биткоинах против снимка сутки назад. Резко упали вместе с ценой — каскад ликвидаций уже прошёл.",
  realized_volatility:()=>"По дневным ценам, в сравнении с последними двумя годами. Минус дают обе крайности: слишком бурно и слишком тихо. Спокойный рынок плюса не даёт.",
  options_vol:()=>"DVOL — каких колебаний на месяц вперёд ждёт рынок опционов Deribit, в сравнении с двумя годами. Второе число — насколько защита от падения дороже ставки на рост. Минус дают обе крайности: паника и полная тишина.",
  vol_risk_premium:()=>"Плюс — страховку продают дороже, чем рынок на деле колебался. Минус — движение вышло сильнее, чем ждали.",
  options_structure:()=>`Ожидаемая волатильность по ближним опционам минус по дальним, биржа Deribit. Не голосует: почти повторяет показатель «${IND.options_vol.t}».`,
  spot_integrity:()=>"Берётся худший из двух разбросов: между долларовыми парами и между парами к USDT. Доллар и USDT не смешиваются. Плюса не бывает.",
  volume_confirmation:()=>"Оборот за последние 30 дней против предыдущих 30 и ход цены за то же время. Падение на растущем обороте — минус, рост на растущем — плюс. Оборот — Coinbase, запасной источник — Blockchain.com.",
  stablecoin_peg:()=>"Худшее отклонение от одного доллара из двух монет. До 0,5 % — норма, от 1 % — сильный минус. Если цены одной монеты нет, балл не ставится.",
};
const noteOf=(S,m)=>{const f=NOTES[m.id];try{if(f)return typo(f(S,m))}catch{/* пояснение не роняет строку */}return typo(m.note??"")};
const WORDLIKE=m=>m.vote&&m.value_num===m.score;
export function indicator(S,m){
  const d=IND[m.id]||{},safe=(f,x)=>{try{return f?f(x,m,S):null}catch{return null}},rule=ruleScore(S,m),card=fin(m.score)?m.score:null,score=rule&&!rule.why?rule.score:card;
  const own=liveIn(S)&&m.vote&&m.strategic&&score!==null&&!rule?.why?safe(x=>OWN[x]?.(S,m,score),m.family):null,raw=String(m.value??""),w=WORDS[m.id]?.[raw],word=own?.value??(typeof w==="function"?safe(w,m):w)??safe(d.v,raw)??typo(m.value);
  // Числа карточки остаются, пока карточка и правило согласны; чужих правилу чисел рядом с его баллом нет.
  const told=own?.fact||(rule&&!rule.why&&m.family!=="valuation"?"":d.f?safe(()=>d.f(m))??"":m.delta?safe(d.r,String(m.delta))??typo(m.delta):"");
  // Слово движка при ±0,5 («нейтрально», «смешанно») спорит с баллом — на его месте числа, а без них — слово балла.
  const weak=score!==null&&Math.abs(score)===.5&&(WORDLIKE(m)||!!own),value=weak?cap1(told||scoreWord(score)):cap1(word),fact=weak?"":told;
  const series=objs(m.series).map(p=>({t:T(p.t),v:p.v})).filter(p=>fin(p.t)&&fin(p.v));
  return{id:m.id,name:nameOf(m.id,m.name),what:d.p||"",value:!value||value==="—"?"Нет данных":value,fact,vote:!!m.vote,score,card,rule,stale:!!m.stale,at:m.observed_at,note:noteOf(S,m),url:urlsOf(m),source:m.source||"",series:series.length>1?series:[],unit:d.s?.[0]??"",fmt:d.s?.[1]??(v=>num(v,Math.abs(v)<10?2:0)),known:!!IND[m.id]&&(!m.delta||!d.r||safe(d.r,String(m.delta))!=null)};
}
const urlsOf=o=>[...new Set([...arr(o?.source_urls),...arr(o?.urls),o?.source_url,o?.url].filter(u=>typeof u==="string"&&/^https:\/\//.test(u)))];
export const linksOf=urlsOf;
// Пять групп: голосующие — на виду, справочные — под раскрытием. Вклад — пункты блока, которые даёт балл показателя. Краткосрочная
// картина читает спрос, плечо и качество цены; у мировых условий и цикла краткосрочный балл есть, но ничего не решает.
const TACT_BLOCKS=["demand","leverage","market"];
export function marketOf(S){
  const L=liveIn(S),off=muted(S),warn=warnMap(S),fams=(b,h)=>{const own=h==="strategic"?L?.families[b]:null;return isObj(own)?own:isObj(S.blocks?.[b]?.[h]?.families)?S.blocks[b][h].families:{}},n=(b,h)=>Object.entries(fams(b,h)).filter(([f,v])=>fin(v)&&!(h==="strategic"&&off.includes(f))).length;
  const weight=(m,h)=>{if(!m.vote||!m[h]||(h==="strategic"?off.includes(m.family):!TACT_BLOCKS.includes(m.block)))return null;const own=h==="strategic"&&L?fams(m.block,"strategic")[m.family]:null,s=fin(own)?own:m.score,k=n(m.block,h);return fin(s)&&k?50*s/k:null};
  return Object.keys(BLK).map(id=>{
    const all=objs(S.metrics).filter(m=>m.block===id).map(m=>({...indicator(S,m),strategic:weight(m,"strategic"),tactical:weight(m,"tactical"),warn:warn[m.id]||[]})),b=S.blocks?.[id],own=L&&fin(L.blocks[id])?L.blocks[id]:fin(b?.strategic?.score)?b.strategic.score:null,tac=fin(b?.tactical?.score)?b.tactical.score:null;
    return{id,title:BLK[id],score:own,band:own===null?null:bandOf(own),tactical:TACT_BLOCKS.includes(id)?tac:null,main:all.filter(m=>m.vote),rest:all.filter(m=>!m.vote)};
  }).filter(g=>g.main.length||g.rest.length);
}

// СИГНАЛЫ (детекторы). Состояние — как его читает боевое правило: live_inputs.detectors, затем live_inputs, затем карточка.
// Имена — как у бота (DETECTOR_HUMAN). Текст карточки сборщика идёт в раскрытие как есть; текст методики v1 для «восстановления»
// и «дистрибуции» неверен и без карточки правила не печатается.
const POS_DET=["recovery","short_squeeze"],DET_STATES=["fired","watch","good","calm"],RULED_DET=["recovery","distribution"];
const DET_NAME={integrity:"Сбой рынка",macro_shock:"Мировой шок",demand_break:"Слом спроса",leverage:"Каскад плеча",short_squeeze:"Вынос продавцов вверх",recovery:"Разворот после капитуляции",distribution:"Дорого, и монеты несут на биржи"};
const DET_IN={leverage:["carry_regime","oi_quality","options_vol"],demand_break:["etf_regime","stablecoin_regime","exchange_supply","us_spot_premium"],macro_shock:["liquidity_regime","financial_conditions","system_stress"]};
export function detRole(id){
  const T1="меняет краткосрочную картину";
  return({macro_shock:`режим не лучше ${reg("deteriorating")}, пол восстановления запрещён`,distribution:"справочный: на режим и долю не влияет",recovery:`поднимает режим до ${reg("transition")} и включает пол ${FL.join(" / ")}${NB}%, по ступени в${NB}день`,
    integrity:`доля ${pc(V3.ladder.emergency)}: стейблкоин теряет привязку — сразу, цены бирж расходятся — вторым снимком подряд`,short_squeeze:T1,leverage:T1,demand_break:T1})[id]||"справочный";
}
export function detView(S){
  const L=liveIn(S),old=legacy(S),C=isObj(L?.detectors)?L.detectors:null,str=x=>typeof x==="string"?x:"";
  return objs(S.detectors).map(raw=>{
    const id=raw.id,c=C&&Object.hasOwn(C,id)&&isObj(C[id])?C[id]:null,ruled=!old&&RULED_DET.includes(id),own=!L?null:id==="recovery"?L.recovery?.state:id==="macro_shock"?L.macro_shock_state:null;
    const state=[c?.state,own,raw.state].find(x=>DET_STATES.includes(x))||"calm",ins=DET_IN[id]||[],have=ins.filter(x=>met(S,x).score!=null).length,inputs=!ruled?str(raw.inputs):id==="recovery"?str(c?.inputs):c?str(raw.inputs):"",positive=POS_DET.includes(id),reference=!old&&(id==="distribution"||c?.reference===true);
    const hit=/(\d+)\s*\/\s*(\d+)/.exec(inputs);
    return{id,name:DET_NAME[id]||raw.name||id,state,positive,reference,word:state==="fired"?"сработал":state==="good"?"подтверждён":state==="watch"?(positive?"есть признаки":"внимание"):positive?"нет":"спокойно",count:hit?`${hit[1]} из${NB}${hit[2]}`:"",
      inputs:`${typo(inputs)}${have<ins.length?`${inputs?" · ":""}данные есть по ${have} из ${ins.length}`:""}`,logic:ruled?str(c?.logic):id==="integrity"&&str(c?.logic)?c.logic:str(raw.logic),role:detRole(id),...(id==="integrity"&&c?.pending===true?{pending:true}:{})};
  });
}
export const alarms=S=>detView(S).filter(d=>!d.positive&&!d.reference&&(d.state==="fired"||d.state==="watch"));

// ДАННЫЕ: можно ли им верить. Одна причина — один пункт: сборщик пишет об одном и том же переезде монет в трёх местах, страница
// называет его раз и коротко. Его слова целиком — в подробностях (more). Незнакомый код печатается словами сборщика.
const ownWord=s=>tidy(s).replace("«Биржевого предложения»","«Запаса биткоинов на биржах»").replace("«Биржевое предложение»",`«${IND.exchange_supply.t}»`);
// Последний день, названный в текстах («21.12» или «21.12.2026»). На стыке годов январь новее декабря.
function lastDay(texts){
  const d=texts.flatMap(t=>[...String(t).matchAll(/(\d\d)\.(\d\d)(?!\d)/g)]).map(x=>({day:+x[1],mon:+x[2]})).filter(x=>x.mon>=1&&x.mon<=12&&x.day>=1&&x.day<=31),turn=d.some(x=>x.mon===12)&&d.some(x=>x.mon<6),k=x=>(turn&&x.mon<6?x.mon+12:x.mon)*32+x.day;
  if(!d.length)return null;const x=d.reduce((a,b)=>k(b)>k(a)?b:a);return`${x.day}${NB}${MON_G[x.mon-1]}`;
}
const afterColon=t=>tidy(String(t).slice(String(t).indexOf(":")+1).trim());
const CAUTION={
  exchange:x=>{const d=x.filter(y=>/^exchange_migration/.test(y.code)),day=lastDay(d.map(y=>y.text));return d.length?`Биржи перекладывают монеты на новые адреса${day?` (последний раз ${day})`:""}, поэтому запас биткоинов на биржах пока приблизительный`:"Потоки и запас биткоинов на биржах у поставщика не сходятся, панель считает по запасу"},
  daily_close_repaired:x=>`Дневная цена Coinbase в ${num(x[0].value)} ${plural(x[0].value,"случае","случаях","случаях")} разошлась с другими биржами, взята средняя из трёх`,
  etf_issuer_mismatch:x=>`Потоки ETF${lastDay([x[0].text])?` за ${lastDay([x[0].text])}`:""} не сходятся с отчётами самих фондов`,
  redundancy_lost:x=>x[0].alive===0?"Ни один источник потоков ETF не ответил":"Потоки ETF идут из одного источника, запасные не отвечают",
  sources:x=>`Работают не полностью: ${afterColon(x[0].text)}`,
  revisions:x=>`Поставщик пересчитал прошлые данные: ${afterColon(x[0].text)}`,
};
const cautionKey=c=>/^exchange_(migration|flow)/.test(c)?"exchange":c;
export function cautionsOf(S){
  const by=new Map(),add=(x,quality)=>{if(typeof x?.text!=="string"||!x.text)return;const k=Object.hasOwn(CAUTION,cautionKey(String(x.code)))?cautionKey(String(x.code)):`${x.code}|${x.text}`;if(!by.has(k))by.set(k,{raw:[],quality:false,affects:new Set()});const c=by.get(k);c.raw.push(x);c.quality||=quality;for(const id of arr(x.affects))c.affects.add(id)};
  if(S.decision?.quality?.status==="degraded")for(const x of objs(S.quality_reasons))add(x,true);for(const x of objs(S.data_warnings))add(x,false);
  return[...by].map(([k,c])=>{let text=null;try{text=CAUTION[k]?.(c.raw)??null}catch{/* слова сборщика */}const more=c.raw.map(x=>cap1(ownWord(x.text)));return{text:text&&!/undefined|NaN/.test(text)?text:more[0],more:text?more:more.slice(1),quality:c.quality,affects:[...c.affects]}});
}
export const warnMap=S=>{const o={};for(const c of cautionsOf(S))for(const id of c.affects)(o[id]??=[]).push(c.text);return o};
const dataMissing=S=>{const m=S.scores?.critical_missing||{};return[...arr(m.strategic),...arr(m.tactical)].map(g=>String(g).split(" | ").map(id=>nameOf(id.trim(),met(S,id.trim()).name)).join(" или ")).join("; ")};
const SRC_STATES=["ok","partial","stale","fail","mock"];
// Источник, потерявший резерв (живых ног меньше двух), — «частично», даже если данные пришли.
export const srcState=s=>{const k=SRC_STATES.includes(s?.state)?s.state:"fail",legs=arr(s?.legs);return k==="ok"&&legs.length&&legs.filter(l=>l?.state==="ok").length<2?"partial":k};
export function dataOf(S,now){
  const src=Object.entries(isObj(S.sources)?S.sources:{}).map(([k,s])=>({id:k,state:srcState(s),observed:s?.observed_at,fetched:s?.fetched_at,error:typeof s?.error==="string"?s.error:"",legs:objs(s?.legs).map(l=>({name:l.name,ok:l.state==="ok",error:l.error||""})),urls:urlsOf(s)})),bad=src.filter(s=>s.state!=="ok"&&s.state!=="mock"),q=S.decision?.quality?.status,late=objs(S.metrics).filter(m=>m.vote&&m.stale).map(m=>nameOf(m.id,m.name));
  const items=[...cautionsOf(S),...(late.length?[{text:`Доля посчитана на запоздавших данных: ${late.join(", ")}`,more:[],quality:true,affects:[]}]:[])],dead=src.filter(s=>s.state==="fail").length,doubt=items.some(x=>x.quality)||q==="degraded";
  const X=failureOf(S),quality=q==="paused"?"доля на паузе":X?"ценам верить нельзя":doubt?"есть оговорка":"данные в порядке",answer=q==="paused"?"Нет: доля на паузе.":X?`Источники отвечают, но ценам верить нельзя: ${X.cause}.`:!items.length?doubt?"Да, но сервер снизил оценку качества и причину не назвал.":"Да. Все голосующие показатели на месте и свежие.":items.length===1?"Да, с одной оговоркой.":"Да, с оговорками.";
  return{word:quality,ok:!doubt&&!X&&q!=="paused",answer,items,sources:src,live:src.length-dead,total:src.length,bad,coverage:[["режим",S.scores?.coverage_strategic],["краткосрочная картина",S.scores?.coverage_tactical],["данные сети",S.scores?.onchain_coverage]].filter(x=>fin(x[1])).map(([l,v])=>({label:l,pct:Math.round(v*100)})),age:ago(S.generated_at,now)};
}

// ПАУЗА. «Сервер не публикует» — свежий запрос вернул тот же старый снимок; «вкладка не обновлялась» — запросы не проходили.
export const POLL_MS=5*60*1000;
const ISSUE={policy_hash_mismatch:"правила не совпали с заявленными",missing_target_for_actionable_regime:"нет доли при действующем режиме",decision_paused:"решение на паузе"};
const PAUSE_WHY={no_target_on_fix:"в день решения не хватило данных",waiting_first_regime:"режим ещё не определён",live_engine_failed:"расчёт правил не выполнен",live_engine_not_run:"расчёт правил не выполнен"};
export function pauseOf(S,gate,net,now,limitH){
  const miss=dataMissing(S),issues=arr(S.monitoring?.health?.operational_issues).map(x=>ISSUE[x]||x).join(", ");
  switch(gate.code){
    case"snapshot_stale":return net?.okAt&&now-net.okAt>2*POLL_MS?{stale:true,tab:true,title:"Вкладка не обновлялась",text:`${net.err?`Нет связи с сервером (${net.err}).`:"Перечитываю снимок."} На экране снимок от ${dayWord(S.generated_at)}, ${hm(S.generated_at)}. Доля скрыта.`}
      :{stale:true,title:"Сервер не присылает снимки",text:`Последний — ${dayWord(S.generated_at)} в${NB}${hm(S.generated_at)}, ${ago(S.generated_at,now)}. Старше ${limitH}${NB}часов доля скрыта.`};
    case"time_invalid":return{stale:true,title:"Время снимка неизвестно",text:"Доля скрыта."};
    case"snapshot_in_future":return{stale:true,title:"Снимок из будущего",text:"Проверьте часы устройства. Доля скрыта."};
    case"decision_missing":return{title:"В снимке нет решения",text:"Доля появится со следующим снимком."};
    case"operational_status_not_healthy":return{title:"Проверка остановила решение",text:`${issues?cap1(issues)+". ":""}Доля скрыта до исправного снимка.`};
    // Сбой рынка при неполных данных: совет «ничего не делать» под плашкой о сбое недопустим — названы оба факта.
    default:{const why=arr(S.decision?.reason_codes).map(x=>PAUSE_WHY[x]).find(Boolean);
      return{title:S.override?"На рынке сбой":"Не хватает данных",text:`${miss?`Нет данных: ${miss}.`:why?cap1(why)+".":"Решение приостановлено."} Доля скрыта.`}}
  }
}

// РЕЗУЛЬТАТ. Честный ноль — постоянная средняя доля правила: чего стоит выбор момента.
const nullWindow=S=>{const t=isObj(S.monitoring?.timing_null)?S.monitoring.timing_null:{};return[t.since_start,t.d365].find(w=>w&&fin(w.policy_net_return_pct)&&fin(w.null_net_return_pct))||null};
const windowLabel=(S,n)=>n===S.monitoring?.timing_null?.since_start||!fin(n.days)?"":`за ${num(n.days)}${NB}дн.`;
export function resultOf(S){
  const mon=S.monitoring||{},n=nullWindow(S),Pf=isObj(mon.performance)?mon.performance:{},pol=Pf.policy_v1,row=(id,label,v,dd)=>({id,label,pct:v,drawdown:fin(dd)?dd:null});
  const rows=(n?[row("policy","Правила панели",n.policy_net_return_pct,pol?.max_drawdown_pct),row("flat",`Постоянная доля ${pc(n.share_pct)}`,n.null_net_return_pct),row("btc","Купить и держать BTC",n.hodl_net_return_pct,Pf.buy_and_hold?.max_drawdown_pct)]:fin(pol?.net_return_pct)?[row("policy","Правила панели",pol.net_return_pct,pol.max_drawdown_pct),row("half","Постоянные 50 %",Pf.fixed_50?.net_return_pct,Pf.fixed_50?.max_drawdown_pct),row("btc","Купить и держать BTC",Pf.buy_and_hold?.net_return_pct,Pf.buy_and_hold?.max_drawdown_pct)]:[]).filter(r=>fin(r.pct));
  const nav=objs(mon.daily).map(d=>({t:Date.parse(d.t),policy:d.nav?.policy_v1,btc:d.nav?.buy_and_hold,half:d.nav?.fixed_50})).filter(d=>fin(d.t)&&fin(d.policy)&&fin(d.btc));
  return{from:n?.from||mon.started_at||null,period:n?windowLabel(S,n):"",rows,nav:nav.length>7?nav.map(d=>({t:d.t,policy:(d.policy-1)*100,btc:(d.btc-1)*100,half:fin(d.half)?(d.half-1)*100:null})):[]};
}
const KIND={live:"Боевая линия",benchmark:"Ориентиры",candidate:"Кандидаты",attribution:"Разбор вклада",execution:"Исполнение"},KIND0={policy_v1:"live",policy_v2_shadow:"candidate",policy_v1_frozen:"attribution",policy_v3_shadow:"attribution"};
const STRAT={policy_v1:"Правила панели",policy_v1_frozen:"прежние правила v1",policy_v3_shadow:"правила v3, след с 13.10",previous_policy_shadow:"прежняя политика v0",policy_v2_shadow:"кандидат v2",buy_and_hold:"Купить и держать BTC",fixed_50:"Постоянные 50 %",cash:"кэш",trend_vol_25:"тренд и волатильность 25 %",trend_ma3:"Три средние 50/100/200"},OWN_LABEL=["policy_v1","buy_and_hold","fixed_50","trend_ma3"];
const OPS={healthy:"исправен",paused:"пауза"},PERF={collecting:"идёт сбор",operational_only:"только исправность",preliminary:"предварительная",investigate:"расследование",retire_candidate:"кандидат на остановку",first_meaningful_review:"первый полный рубеж"};
export function monitorModel(S){
  const mon=S.monitoring||{},Pf=isObj(mon.performance)?mon.performance:{},meta=isObj(mon.strategy_meta)?mon.strategy_meta:{},cmp=isObj(mon.comparisons)?mon.comparisons:{},pol=Pf.policy_v1,first=objs(mon.daily)[0]?.nav||{},th=isObj(mon.v2_theta)?mon.v2_theta:{};
  const startOf=id=>meta[id]?.started_at||(id in first?mon.started_at:objs(mon.daily).find(d=>fin(d.nav?.[id]))?.t)||null;
  // static_theta до фиксации — сглаженная копия политики, а не «нуль тайминга»: подписана тем, что она есть.
  const label=id=>OWN_LABEL.includes(id)?STRAT[id]:id==="static_theta"?(fin(th.pct)?`постоянная доля Θ, зафиксирована на ${th.fixed_at_day}-й день`:`сглаженная доля политики, до фиксации на ${mon.next_review_day||90}-й день`):(meta[id]?.label||STRAT[id]||id);
  // Годовой Sharpe по d суткам известен с ошибкой ≈ √(365/d). У линии, чьё окно заметно короче окна политики, она стоит рядом.
  const seRaw=d=>fin(d)&&d>=1?Math.sqrt(365/d):null,se0=seRaw(mon.observation_days),se=se0?num(se0,1):null,seOwn=d=>{const x=seRaw(d);return x&&(!se0||x>=1.5*se0)?`${NB}±${NB}${num(x,1)}`:""};
  const rows=Object.entries(Pf).filter(([,p])=>isObj(p)).map(([id,p])=>{const st=startOf(id),late=!!(st&&mon.started_at&&Date.parse(st)-Date.parse(mon.started_at)>DAY),c=isObj(cmp[id])?cmp[id]:null;
    return{id,kind:meta[id]?.kind||KIND0[id]||"benchmark",label:label(id)+(late?`, с${NB}${dayWord(st)}`:""),p,sharpe:fin(p.sharpe_excess)?num(p.sharpe_excess,1)+seOwn(c?.closed_days):"—",gap:c?(fin(c.net_return_gap_pp)&&!(c.days<1)?{pp:c.net_return_gap_pp,days:c.days}:null):id!=="policy_v1"&&pol&&st&&!late&&fin(p.net_return_pct)&&fin(pol.net_return_pct)?{pp:p.net_return_pct-pol.net_return_pct,days:null}:null}});
  const n=nullWindow(S),zero=n?{id:"timing_null",kind:"benchmark",label:"Постоянная средняя доля"+(windowLabel(S,n)&&", "+windowLabel(S,n)),p:{current_target_pct:n.share_pct,net_return_pct:n.null_net_return_pct},gap:fin(n.policy_net_return_pct)?{pp:n.null_net_return_pct-n.policy_net_return_pct,days:null}:null}:null;
  const groups=[...Object.keys(KIND),"other"].map(k=>({kind:k,title:KIND[k]||"Прочее",rows:[...(k==="benchmark"&&zero?[zero]:[]),...rows.filter(r=>k==="other"?!KIND[r.kind]:r.kind===k)]})).filter(g=>g.rows.length);
  // На виду — боевая линия, три средние, постоянная доля и BTC; остальные — под раскрытием.
  const pick=[["policy_v1"],["trend_ma3"],["timing_null","fixed_50"],["buy_and_hold"]].map(ids=>groups.flatMap(g=>g.rows).find(r=>ids.includes(r.id)&&(r.id!=="fixed_50"||!zero))).filter(Boolean),shown=new Set(pick.map(r=>r.id)),rest=groups.map(g=>({...g,rows:g.rows.filter(r=>!shown.has(r.id))})).filter(g=>g.rows.length);
  const R=MODEL_POLICY_V1.forward_monitoring,simple=R.simple_benchmarks.map(k=>Pf[k]?.sharpe_excess).filter(fin),pn=mon.health?.performance_numbers,ti=pn?.thresholds?.investigation;
  const inv=pn&&ti&&fin(pn.net_return_gap_vs_fixed_50_pct_points)&&fin(pn.sharpe_gap_vs_best_simple_benchmark)?{ret:pn.net_return_gap_vs_fixed_50_pct_points,retLimit:ti.net_return_gap_vs_fixed_50_pct_points,sharpe:pn.sharpe_gap_vs_best_simple_benchmark,sharpeLimit:ti.sharpe_gap_vs_best_simple_benchmark,fromDay:ti.min_days}:pol&&Pf.fixed_50&&simple.length&&fin(pol.sharpe_excess)?{ret:Pf.fixed_50.net_return_pct-pol.net_return_pct,retLimit:R.investigation_rules.net_return_gap_vs_fixed_50_pct_points,sharpe:Math.max(...simple)-pol.sharpe_excess,sharpeLimit:R.investigation_rules.sharpe_gap_vs_best_simple_benchmark,fromDay:R.review_days[1]}:null;
  const rev=objs(mon.revision_alerts),rt=rev.map(x=>Date.parse(x.detected_at)).filter(fin);
  return{days:mon.days_elapsed,from:mon.started_at,changes:mon.target_changes,next:mon.next_review_day,groups,main:pick,rest,inv,se,
    split:n&&fin(n.level_pp)&&fin(n.timing_pp)?{gap:n.policy_net_return_pct-n.hodl_net_return_pct,level:n.level_pp,timing:n.timing_pp,costs:fin(n.costs_pp)?n.costs_pp:null}:null,
    status:`проверка — ${OPS[mon.health?.operational_status]||"неизвестно"}, оценка — ${PERF[mon.health?.performance_status]||"идёт сбор"}`,
    revisions:rev.length?`последние ${rev.length} ${plural(rev.length,"событие","события","событий")}${rt.length>1?` за ${span(Math.max(...rt)-Math.min(...rt))}`:""}, влияют на качество — ${rev.filter(x=>x.quality_impact!=="audit").length}`:null,
    corrections:objs(mon.corrections).filter(x=>x.reason).slice(-3).map(x=>`${x.reason}: ${num(Number(x.from),3)} → ${num(Number(x.to),3)}`)};
}

// ПРАВИЛО ИСПОЛНЕНИЯ — из контракта исполнения; число частей — из соглашения, которым меряет монитор.
export function executionSentence(rule){
  const X=EXECUTION_POLICY_V1,n=trancheN(rule),up={tranches_from_next_session:n?`Вверх — ${COUNT[n]||n} частями, по одной в сутки со следующего дня`:"Вверх — частями со следующего дня"}[X.upgrades]||"Вверх — по правилу исполнения",down={immediate:"вниз — сразу"}[X.downgrades]||"вниз — по правилу исполнения",cash={income_instrument:"Свободные деньги — в доходный инструмент"}[X.unallocated_cash]||"Свободные деньги — по правилу исполнения",lev={prohibited:"без плеча"}[X.leverage]||"плечо — по правилу исполнения";
  return`${up}, ${down}. Между сменами доли выравнивать, когда она ушла от цели больше чем на ${X.off_cycle_rebalance_drift_pp}${NB}п.п. ${cash}, ${lev}.`;
}
// Такт снимков — из данных, а не из текста.
export function tactOf(S){const h=objs(S.history).slice(-13).map(x=>Date.parse(x.t)).filter(fin),d=[];for(let i=1;i<h.length;i++)d.push((h[i]-h[i-1])/6e4);return d.length<3?null:Math.round(median(d))}
export function lifeOf(S){const x=median(changeLog(S).map(r=>r.life).filter(fin));return x==null?null:span(x)}

// СНИМОК ПЕРЕЧИТЫВАЕТСЯ условным запросом по ETag: пока он прежний, сервер отвечает 304 без тела.
export async function pullSnapshot(st,fetchImpl,now){
  try{
    const r=await fetchImpl(`./snapshot.json?ts=${now()}`,{cache:"no-store",headers:st.etag?{"If-None-Match":st.etag}:{}});
    if(r.status===304&&st.snap)return{...st,okAt:now(),err:null,changed:false};
    if(!r.ok)throw new Error(`HTTP ${r.status}`);
    const snap=await r.json();
    return{snap,etag:r.headers?.get?.("etag")||null,okAt:now(),err:null,changed:snap?.generated_at!==st.snap?.generated_at};
  }catch(e){return{...st,err:String(e?.message||e),changed:false}}
}
export { ruDate, median, T as timeOf };

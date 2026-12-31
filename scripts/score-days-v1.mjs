/*
 * ИСТОРИЯ БАЛЛОВ ДЛЯ СТРАНИЦЫ, вне решения: баллы семей, которые читало правило на каждом суточном фиксе, цена в тот момент
 * и опорные линии цены. Решение собрано раньше и этих полей не читает; отказ расчёта — null, страница без них работает.
 *
 * score_days — одна запись на сутки UTC, от первого снимка не раньше часа фикса (POLICY_V3_CANDIDATE.daily_fix). Семья — строка
 * знаков, по одному на сутки: «a» — −2, «e» — 0, «i» — +2, шаг 0,5; «-» — данных нет. Блок и балл рынка страница выводит из семей
 * так же, как правило: среднее голосующих семей, веса блоков — из MODEL_POLICY_V1. До первого своего фикса ряд взят из затравки
 * (score-days-seed-v1.json): баллы дневных снимков с 19.07.2026, приведённые к ревизии 4 — «бирж» в спросе нет, тренд не ниже −1.
 * facts — что правило измерило у каждой семьи за последние 33 суток (строка — семьи по порядку SCORE_NAMES): из них «было → стало».
 *
 * price_lines — средние за 200 недель и 200 дней и средняя цена покупки всех монет (цена закрытия к MVRV) на те же сутки. На
 * фиксе известно закрытие вчерашнего дня, поэтому сутки d показывают значение на конец d−1. Ряд считается заново каждый раз.
 */
import { POLICY_V3_CANDIDATE } from "../docs/policy-v3-candidate.mjs";
import { SCORE_FAMILIES, SCORE_NAMES as NAMES, encodeScore } from "../docs/score-line-v1.mjs";

const DAY=864e5,fin=x=>typeof x==="number"&&Number.isFinite(x),dayOf=t=>Math.floor(t/DAY),key=d=>new Date(d*DAY).toISOString().slice(0,10),num=s=>dayOf(Date.parse(s+"T00:00:00Z"));
export const SCORE_DAYS_MAX=400,FACT_DAYS=33;
const FLAT=Object.entries(SCORE_FAMILIES).flatMap(([block,list])=>list.map(name=>[block,name]));

// ЧТО ИЗМЕРИЛО ПРАВИЛО. Числа — из подписей карточек того же снимка (delta), у сети, тренда и позиций на CME — из rule_facts.
const r1=v=>fin(v)?Math.round(v*10)/10+0:null,grab=(text,re)=>{const m=re.exec(String(text??""));return m?m.slice(1).map(x=>r1(Number(x))):null};
const coins=(text,re)=>{const m=re.exec(String(text??""));if(!m)return null;const v=Number(m[1].replace(",","."))*({"тыс.":1e3,"млн":1e6}[m[2]?.trim()]??1);return fin(v)?[Math.round(v)]:null};
export function factRowV1({metrics=[],live=null,ruleFacts=null}={}){
  const d=id=>(Array.isArray(metrics)?metrics:[]).find(m=>m?.id===id)?.delta,one=v=>fin(v)?[r1(v)]:null,pair=(a,b)=>fin(a)&&fin(b)?[r1(a),r1(b)]:fin(a)?[r1(a)]:null;
  const o={
    liquidity:grab(d("liquidity_regime"),/^4н ([-+\d.]+)%/),
    conditions:grab(d("financial_conditions"),/^TIPS ([-+\d.]+) б\.п\. · USD ([-+\d.]+)%/),
    stress:grab(d("system_stress"),/^HY ([-+\d.]+) б\.п\./),
    etf:coins(d("etf_regime"),/20д ([-+\d.,]+)( тыс\.| млн)? BTC/),
    stablecoins:grab(d("stablecoin_regime"),/^30д ([-+\d.]+)%/),
    institutional:one(ruleFacts?.institutional?.managers_4w_pp),
    valuation:pair(live?.mvrv_percentile,live?.mvrv_percentile_deep),
    network:one(ruleFacts?.network?.hashrate_pct),
    activity:grab(d("network_activity"),/^адреса ([-+\d.]+)% · tx ([-+\d.]+)%/),
    miners:grab(d("miner_regime"),/30д ([-+\d.]+)%/),
    trend:one(ruleFacts?.trend?.to_200d_pct),
  };
  return NAMES.map(k=>o[k]);
}

// Годный ряд: та же форма, какой его пишет эта функция. Чужой или битый — как будто его нет, берётся затравка.
export function scoreDaysOkV1(x){
  if(!x||typeof x!=="object"||!/^\d{4}-\d\d-\d\d$/.test(String(x.from))||!fin(num(x.from))||!Array.isArray(x.price)||!x.price.length||!x.fam||typeof x.fam!=="object"||!Array.isArray(x.facts))return false;
  const n=x.price.length;
  return x.price.every(p=>p===null||(fin(p)&&p>0))&&NAMES.every(k=>typeof x.fam[k]==="string"&&x.fam[k].length===n&&/^[a-i-]*$/.test(x.fam[k]))&&x.facts.length<=FACT_DAYS&&x.facts.every(r=>r===null||(Array.isArray(r)&&r.length===NAMES.length&&r.every(v=>v===null||(Array.isArray(v)&&v.length>0&&v.length<3&&v.every(q=>q===null||fin(q))))));
}
/*
 * Прошлый ряд плюс сегодняшние сутки, если фикс сегодня уже был, а записи о нём нет. Сутки без фикса остаются пустыми: их баллов
 * никто не читал. Запись дня не переписывается — это то, на чём правило решало.
 */
export function scoreDaysV1({previous=null,seed=null,live=null,metrics=[],ruleFacts=null,price=null,now}={}){
  const ok=[previous,seed].filter(scoreDaysOkV1).map(x=>({from:x.from,price:[...x.price],fam:Object.fromEntries(NAMES.map(k=>[k,x.fam[k]])),facts:x.facts.slice(-FACT_DAYS)})),fams=live?.families;
  let S=ok[0]??null;const today=dayOf(now),due=new Date(now).getUTCHours()>=POLICY_V3_CANDIDATE.daily_fix.hour_utc,ready=due&&fams&&fin(price)&&price>0;
  if(!S){if(!ready)return null;S={from:key(today),price:[],fam:Object.fromEntries(NAMES.map(k=>[k,""])),facts:[]}}
  let last=num(S.from)+S.price.length-1;
  if(ready&&last<today){
    // Разрыв длиннее предела — ряд начинается заново: тянуть за собой год пустых суток незачем.
    if(today-last>SCORE_DAYS_MAX)return scoreDaysV1({live,metrics,ruleFacts,price,now});
    for(;last<today-1;last++){S.price.push(null);for(const k of NAMES)S.fam[k]+="-";S.facts.push(null)}
    S.price.push(Math.round(price));for(const[b,k]of FLAT)S.fam[k]+=encodeScore(fams[b]?.[k]);S.facts.push(factRowV1({metrics,live,ruleFacts}));
  }
  const cut=Math.max(0,S.price.length-SCORE_DAYS_MAX);
  if(cut){S.from=key(num(S.from)+cut);S.price=S.price.slice(cut);for(const k of NAMES)S.fam[k]=S.fam[k].slice(cut)}
  S.facts=S.facts.slice(-FACT_DAYS);
  return S;
}

export function priceLinesV1({days=null,priceDaily=[],mvrv=[],now}={}){
  if(!days?.price?.length)return null;
  const clean=a=>(Array.isArray(a)?a:[]).filter(p=>p&&fin(p.t)&&fin(p.v)&&p.v>0),today=dayOf(now),closes=clean(priceDaily).filter(p=>dayOf(p.t)<today),mv=new Map(clean(mvrv).map(p=>[dayOf(p.t),p.v]));
  if(closes.length<200)return null;
  const at=new Map(closes.map((p,i)=>[dayOf(p.t),i])),sums=[0];for(const p of closes)sums.push(sums.at(-1)+p.v);
  const mean=(i,k)=>i+1>=k?Math.round((sums[i+1]-sums[i+1-k])/k):null,cost=d=>{for(let q=d;q>d-4;q--)if(mv.has(q)&&at.has(q))return Math.round(closes[at.get(q)].v/mv.get(q));return null};
  const T=POLICY_V3_CANDIDATE.scoring.trend,first=num(days.from),out={from:days.from,ma_200w:[],ma_200d:[],cost:[]};
  for(let k=0;k<days.price.length;k++){const d=first+k-1,i=at.get(d);out.ma_200w.push(i===undefined?null:mean(i,T.ma_200w_points));out.ma_200d.push(i===undefined?null:mean(i,T.ma_200d_points));out.cost.push(cost(d))}
  return out.ma_200d.some(fin)?out:null;
}

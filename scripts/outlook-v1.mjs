/*
 * «КУДА МОЖЕТ ПОЙТИ ЦЕНА» (выпуск 2.17.0): блок прогноза, риск позиции, срок снятия пола капитуляции и
 * строка событий. Справочный слой: решение о доле его не читает. Чистые функции — время и входы параметрами.
 *
 * Распределение цены — из книги опционов Deribit, которую сборщик и так качает. Для экспирации берётся улыбка
 * подразумеваемой волатильности (IV) опционов вне денег: ниже форварда — путы, выше — коллы; между страйками —
 * линейно по логарифму страйка, за крайними — крайняя. По ней цены коллов (Блэк, без ставки) и вероятность
 * «выше K» — минус производная цены колла по страйку. Это цена риска на рынке опционов, а не частота исходов.
 */
const DAY=864e5,HOUR=36e5;
const fin=x=>typeof x==="number"&&Number.isFinite(x);
const isObject=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const round=(x,d=0)=>fin(x)?Number(x.toFixed(d))+0:null;
const isoDay=t=>new Date(t).toISOString().slice(0,10);
const last=a=>a?.length?a[a.length-1]:null;

export const OUTLOOK_V1=Object.freeze({
  // Экспирации: ближайшие к 30 и 90 дням среди тех, где открытый интерес не меньше min_oi_btc.
  horizons:Object.freeze([Object.freeze({key:"near",target_days:30,min_days:14,max_days:60}),Object.freeze({key:"far",target_days:90,min_days:60,max_days:150})]),
  min_oi_btc:5_000,min_strikes:10,strike_low:0.8,strike_high:1.25,
  // Книга старше этого возраста прогнозом не служит.
  max_age_hours:3,
  levels_each_side:3,level_min_distance:0.05,
  // След для «за сутки» и «за неделю»: точка раз в 6 часов за полтора суток, дальше — одна в сутки.
  // В след идут уровни от 0,6 до 1,5 форварда: за неделю цена дальше не уходит, а каждая точка — байты снимка.
  trail:Object.freeze({low:0.6,high:1.5,step_hours:6,dense_hours:36,keep_days:8.5,day_hours:[18,30],week_hours:[156,180]}),
});
const MONTHS={JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11};
// Имя «BTC-26MAR27-82000-C». Экспирация Deribit — 08:00 UTC.
export function parseOptionName(name){
  const m=/^BTC-(\d{1,2})([A-Z]{3})(\d\d)-(\d+)-([CP])$/.exec(String(name));
  return m&&MONTHS[m[2]]!==undefined?{expiry:Date.UTC(2000+Number(m[3]),MONTHS[m[2]],Number(m[1]),8),strike:Number(m[4]),type:m[5]}:null;
}
// Функция нормального распределения (Абрамовиц — Стеган 26.2.17, ошибка до 7,5e-8).
const cdf=x=>{const t=1/(1+.2316419*Math.abs(x)),d=.3989422804*Math.exp(-x*x/2),p=d*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return x>0?1-p:p;};
// Шаг «круглых» уровней — около десятой доли цены.
export const roundStep=price=>price<4_000?250:price<9_000?500:price<18_000?1_000:price<30_000?2_500:price<75_000?5_000:price<250_000?10_000:25_000;

// Распределение для одной экспирации. rows — [{strike,type,iv,forward,oi}]. null — улыбки не хватает.
export function impliedDistribution(rows,{expiry,now}){
  const T=(expiry-now)/DAY/365,quotes=new Map(),forwards=[];let oi=0;
  if(!(T>0))return null;
  for(const r of rows){
    if(!fin(r.strike)||!(r.strike>0)||!fin(r.iv)||!(r.iv>1)||!(r.iv<500)||!fin(r.forward)||!(r.forward>0))continue;
    forwards.push(r.forward);oi+=fin(r.oi)&&r.oi>0?r.oi:0;
    const q=quotes.get(r.strike)||{};q[r.type]=r.iv;quotes.set(r.strike,q);
  }
  if(!forwards.length)return null;
  const forward=forwards.sort((a,b)=>a-b)[forwards.length>>1],strikes=[...quotes.keys()].sort((a,b)=>a-b);
  if(strikes.length<OUTLOOK_V1.min_strikes||strikes[0]>forward*OUTLOOK_V1.strike_low||last(strikes)<forward*OUTLOOK_V1.strike_high)return null;
  const own=k=>{const q=quotes.get(k);return k<forward?q.P??q.C:q.C??q.P;};
  const ivAt=K=>{const i=strikes.findIndex(k=>k>=K);if(i<0)return own(last(strikes));if(i===0)return own(strikes[0]);const a=strikes[i-1],b=strikes[i],w=Math.log(K/a)/Math.log(b/a);return own(a)*(1-w)+own(b)*w;};
  const call=K=>{const s=ivAt(K)/100*Math.sqrt(T),d1=(Math.log(forward/K)+s*s/2)/s;return forward*cdf(d1)-K*cdf(d1-s);};
  const raw=K=>{const h=K*.01;return Math.max(0,Math.min(1,(call(K-h)-call(K+h))/(2*h)));};
  // Вероятность «выше K» не может расти с K, а на изломах улыбки и за крайними страйками такое случается. Сетка
  // выравнивается от форварда к краям: в середине котировок больше всего, и край не переписывает середину.
  const sd=ivAt(forward)/100*Math.sqrt(T),half=200,grid=Array.from({length:2*half+1},(_,i)=>{const K=forward*Math.exp(6*(i-half)/half*sd);return[K,raw(K)];});
  for(let i=half-1;i>=0;i--)grid[i][1]=Math.max(grid[i][1],grid[i+1][1]);
  for(let i=half+1;i<grid.length;i++)grid[i][1]=Math.min(grid[i][1],grid[i-1][1]);
  const above=K=>{if(K<=grid[0][0])return grid[0][1];const i=grid.findIndex(g=>g[0]>=K);if(i<0)return last(grid)[1];const[a,pa]=grid[i-1],[b,pb]=grid[i],w=Math.log(K/a)/Math.log(b/a);return pa*(1-w)+pb*w;};
  const quantile=p=>{const i=grid.findIndex(g=>g[1]<=1-p);if(i<=0)return null;const[a,pa]=grid[i-1],[b,pb]=grid[i],w=pa===pb?1:(pa-(1-p))/(pa-pb);return a*(b/a)**w;};
  const q=[.05,.16,.5,.84,.95].map(quantile);
  if(q.some(x=>!fin(x))||q.some((x,i)=>i&&!(x>q[i-1])))return null;
  return{expiry,forward,oi_btc:oi,iv_pct:ivAt(forward),range90:[q[0],q[4]],range68:[q[1],q[3]],median:q[2],above};
}

// Книга опционов → сжатый вид для пакета сборщика: у каждой пригодной экспирации — границы и вероятности
// «выше K» на круглых уровнях (в десятых долях процента).
export function buildImpliedV1(options,now){
  const by=new Map();
  for(const o of Array.isArray(options)?options:[]){
    const p=parseOptionName(o?.instrument_name);if(!p||p.expiry-now<OUTLOOK_V1.horizons[0].min_days*DAY||p.expiry-now>OUTLOOK_V1.horizons[1].max_days*DAY)continue;
    if(!by.has(p.expiry))by.set(p.expiry,[]);
    by.get(p.expiry).push({strike:p.strike,type:p.type,iv:Number(o.mark_iv),forward:Number(o.underlying_price),oi:Number(o.open_interest)});
  }
  const out=[];
  for(const[expiry,rows]of[...by].sort((a,b)=>a[0]-b[0])){
    const d=impliedDistribution(rows,{expiry,now});if(!d||d.oi_btc<OUTLOOK_V1.min_oi_btc)continue;
    const step=roundStep(d.forward),from=Math.max(step,Math.floor(d.forward*.45/step)*step),to=Math.ceil(d.forward*1.75/step)*step,above=[];
    for(let k=from;k<=to;k+=step)above.push(Math.round(d.above(k)*1000));
    out.push({expiry:isoDay(expiry),days:round((expiry-now)/DAY,1),oi_btc:round(d.oi_btc),iv_pct:round(d.iv_pct,1),forward:round(d.forward),median:round(d.median),range68:d.range68.map(x=>round(x)),range90:d.range90.map(x=>round(x)),from,step,above});
  }
  return out;
}
// Вероятность «выше уровня», %: точка сетки, между точками — линейно по логарифму, вне сетки — null.
export function aboveAt(row,level){
  if(!isObject(row)||!Array.isArray(row.above)||!fin(row.from)||!fin(row.step)||!(row.step>0))return null;
  const x=(level-row.from)/row.step,i=Math.floor(x+1e-9);
  if(i<0||x>row.above.length-1+1e-9)return null;
  if(Math.abs(x-Math.round(x))<1e-9){const v=row.above[Math.round(x)];return fin(v)?v/10:null;}
  const a=row.above[i],b=row.above[i+1];if(!fin(a)||!fin(b))return null;
  const k0=row.from+i*row.step,w=Math.log(level/k0)/Math.log((k0+row.step)/k0);
  return(a*(1-w)+b*w)/10;
}
// Экспирации двух сроков: ближайшие к 30 и 90 дням.
export function pickHorizons(expiries){
  const rows=Array.isArray(expiries)?expiries.filter(isObject):[];
  return OUTLOOK_V1.horizons.map(h=>{const fit=rows.filter(e=>e.days>=h.min_days&&e.days<=h.max_days).sort((a,b)=>Math.abs(a.days-h.target_days)-Math.abs(b.days-h.target_days))[0];return fit?{key:h.key,row:fit}:null;})
    .filter(Boolean).filter((x,i,a)=>a.findIndex(y=>y.row.expiry===x.row.expiry)===i);
}
// Круглые уровни вокруг цены: по три с каждой стороны, не ближе 5 %.
export function roundLevels(price){
  if(!fin(price)||!(price>0))return[];
  const step=roundStep(price),n=OUTLOOK_V1.levels_each_side,d=OUTLOOK_V1.level_min_distance,up=Math.ceil(price*(1+d)/step-1e-9)*step,dn=Math.floor(price*(1-d)/step+1e-9)*step;
  return[...Array.from({length:n},(_,i)=>({usd:up+(n-1-i)*step,side:"above"})),...Array.from({length:n},(_,i)=>({usd:dn-i*step,side:"below"}))].filter(l=>l.usd>0);
}

// СЛЕД. Точка — {t, e:{экспирация:[from, step, ‰…]}}. Публикуется: внутренний кэш при переезде сборщика теряется.
const trailRow=v=>Array.isArray(v)&&v.length>4&&v.every(fin)?{from:v[0],step:v[1],above:v.slice(2)}:null;
// Ряд вероятностей «цена выше уровня» по экспирациям, в границах цены исполнения.
export const trailRowsV1=expiries=>{const T=OUTLOOK_V1.trail;return Object.fromEntries((expiries||[]).map(x=>{const rows=x.above.map((p,i)=>[x.from+i*x.step,p]).filter(([k])=>!fin(x.forward)||(k>=x.forward*T.low&&k<=x.forward*T.high));return rows.length>2?[x.expiry,[rows[0][0],x.step,...rows.map(r=>r[1])]]:null;}).filter(Boolean));};
export function advanceTrail(trail,expiries,now){
  const T=OUTLOOK_V1.trail,rows=(Array.isArray(trail)?trail:[]).filter(p=>isObject(p)&&isObject(p.e)&&fin(Date.parse(p.t))&&Date.parse(p.t)<=now&&now-Date.parse(p.t)<=T.keep_days*DAY).sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));
  const newest=last(rows),e=trailRowsV1(expiries);
  // Запас в 5 минут: такт сборщика не попадает в шаг ровно.
  if(Object.keys(e).length&&(!newest||now-Date.parse(newest.t)>=T.step_hours*HOUR-5*6e4))rows.push({t:new Date(now).toISOString(),e});
  const kept=[],days=new Set();
  for(const p of rows){const age=now-Date.parse(p.t),d=isoDay(Date.parse(p.t));if(age>T.dense_hours*HOUR){if(days.has(d))continue;days.add(d);}kept.push(p);}
  return kept;
}
// Точка следа, ближайшая к середине окна [от, до] часов назад.
export function trailPoint(trail,now,[from,to]){
  const mid=(from+to)/2,age=p=>(now-Date.parse(p.t))/HOUR;
  return(Array.isArray(trail)?trail:[]).filter(p=>isObject(p)&&isObject(p.e)&&age(p)>=from&&age(p)<=to).sort((a,b)=>Math.abs(age(a)-mid)-Math.abs(age(b)-mid))[0]||null;
}

/*
 * Блок прогноза снимка. implied — {at, expiries} из пакета деривативов; targetPct — цель решения (null — пауза).
 * Нет книги, она старше трёх часов или негодна — horizons пуст, reason называет причину; след переносится.
 */
export function buildOutlookV1({implied=null,price=null,targetPct=null,trend=null,previousTrail=null,now}={}){
  const at=Date.parse(implied?.at),expiries=Array.isArray(implied?.expiries)?implied.expiries:[];
  const reason=!implied||!fin(at)||!expiries.length?"no_options":now-at>OUTLOOK_V1.max_age_hours*HOUR?"options_stale":!fin(price)||!(price>0)?"no_price":null;
  const T=OUTLOOK_V1.trail,usable=reason?[]:expiries,day=trailPoint(previousTrail,now,T.day_hours),week=trailPoint(previousTrail,now,T.week_hours),levels=roundLevels(price);
  const horizons=pickHorizons(usable).map(({key,row})=>{
    const was=p=>trailRow(p?.e?.[row.expiry]),side=(r,l)=>{const p=r?aboveAt(r,l.usd):null;return p===null?null:l.side==="above"?p:100-p;},delta=(cur,p,l)=>{const v=side(was(p),l);return cur===null||v===null?null:round(cur-v,1);};
    return{key,expiry:row.expiry,days:Math.round(row.days),oi_btc:row.oi_btc,iv_pct:row.iv_pct,forward:row.forward,median:row.median,range68:row.range68,range90:row.range90,
      levels:levels.map(l=>{const p=side(row,l);return{usd:l.usd,side:l.side,p:round(p,1),day:delta(p,day,l),week:delta(p,week,l)};}).filter(l=>l.p!==null)};
  });
  const missing=reason||(horizons.length?null:"no_expiry");
  return{at:new Date(now).toISOString(),observed_at:fin(at)?new Date(at).toISOString():null,price:fin(price)?round(price):null,reason:missing,horizons,
    history_state:historyStateV1(trend),price_to_200w:trend&&fin(trend.close)&&fin(trend.ma_200w)&&trend.ma_200w>0?round(trend.close/trend.ma_200w,3):null,
    risk:buildRiskV1({targetPct,price,horizons}),
    // Те же ряды, но этого такта: след пишется раз в шесть часов, и столбцы исходов по нему отставали бы от вероятностей рядом.
    curve:trailRowsV1(usable.filter(x=>horizons.some(h=>h.expiry===x.expiry))),
    trail:advanceTrail(previousTrail,usable,now)};
}
// Расчёт не состоялся: блок пуст, след переносится, если сам годен.
export const failedOutlookV1=(previousTrail,now,problems=()=>[])=>{
  const empty=trail=>({at:new Date(now).toISOString(),observed_at:null,price:null,reason:"failed",horizons:[],history_state:null,price_to_200w:null,risk:null,trail});
  let kept=null;try{kept=empty(advanceTrail(previousTrail,[],now));}catch{}
  return kept&&!problems(kept).length?kept:empty([]);
};
// Состояние тренда для справки «что бывало»: по закрытию дня и трём средним — как считает его движок.
export function historyStateV1(trend){
  if(!isObject(trend)||![trend.close,trend.ma_200d,trend.ma_20w].every(fin))return null;
  const over=[trend.ma_200d,trend.ma_20w].filter(m=>trend.close>m).length;
  return over===2?"above":over===1?"mixed":fin(trend.ma_200w)&&!(trend.close>trend.ma_200w)?"below_200w":"below_200d";
}
/*
 * РИСК В ДЕНЬГАХ — в процентах лимита B. Обычное месячное колебание — доля × IV ближней экспирации / √12.
 * Потеря — если BTC придёт на нижние границы прогноза: две трети и девять из десяти исходов. levels — итог у круглых уровней.
 */
export function buildRiskV1({targetPct=null,price=null,horizons=[]}={}){
  if(!fin(targetPct)||!fin(price)||!(price>0)||!horizons.length)return null;
  const loss=usd=>round(targetPct*(usd/price-1),1);
  return{target_pct:targetPct,levels:roundLevels(price).map(l=>({usd:l.usd,pct:loss(l.usd)})),month_move_pct:round(targetPct*horizons[0].iv_pct/100/Math.sqrt(12),1),losses:horizons.map(h=>({expiry:h.expiry,low68_usd:h.range68[0],low68_pct:loss(h.range68[0]),low90_usd:h.range90[0],low90_pct:loss(h.range90[0])}))};
}

/*
 * КОГДА СНИМЕТСЯ ПОЛ КАПИТУЛЯЦИИ, ЕСЛИ ЦЕНА ОСТАНЕТСЯ НА МЕСТЕ. «Дёшево» — перцентиль MVRV не выше порога в окне
 * четырёх лет и по всей истории. MVRV — цена к средней цене покупки всей сети, а та сползает вслед за ценой:
 * при неподвижной цене MVRV растёт сам, и «дёшево» кончается. Средняя цена покупки продлевается её темпом за
 * последние семь суток; окна сдвигаются, как сдвинутся на деле. Фикс читает MVRV за вчера.
 */
const percentile=(values,v)=>{let less=0,equal=0;for(const x of values){if(x<v)less++;else if(x===v)equal++;}return(less+.5*equal)/values.length*100;};
// Что фиксы прочитают в MVRV, если цена останется на месте: по фиксу на сутки — перцентили окна четырёх лет и всей
// истории. Общая ходка для срока снятия пола и пути доли (page-fields-v1.mjs).
export function mvrvFixesV1({mvrv=[],mvrvDeep=null,priceDaily=[],price=null,nextFixAt=null,windowDays=1460,maxDays=60}={}){
  const day=t=>Math.floor(t/DAY),clean=a=>(Array.isArray(a)?a:[]).filter(p=>p&&fin(p.t)&&fin(p.v)&&p.v>0),own=clean(mvrv),deep=clean(mvrvDeep),close=new Map(clean(priceDaily).map(p=>[day(p.t),p.v]));
  const tail=last(own),fix=Date.parse(nextFixAt);
  if(!tail||own.length<30||!fin(price)||!(price>0)||!fin(fix))return null;
  const mv=new Map(own.map(p=>[day(p.t),p.v])),realized=d=>close.has(d)&&mv.has(d)?close.get(d)/mv.get(d):null,d0=day(tail.t),r0=realized(d0),r7=realized(d0-7);
  if(!fin(r0)||!fin(r7))return null;
  const drift=(r0/r7)**(1/7),series=own.map(p=>({d:day(p.t),v:p.v})),all=deep.map(p=>p.v),deepLast=deep.length?day(last(deep).t):null,fixes=[];
  // Сутки между последним MVRV и фиксом дописываются по одному разу; первый фикс читает вчерашние.
  let at=d0;
  for(let k=0;k<maxDays;k++){
    const fixDay=day(fix)+k;
    while(at<fixDay-1){at++;const v=price/(r0*drift**(at-d0));series.push({d:at,v});if(deepLast===null||at>deepLast)all.push(v);}
    const v=last(series).v,window=series.filter(p=>p.d>at-windowDays).map(p=>p.v);
    fixes.push({at:fix+k*DAY,percentile:percentile(window,v),percentile_deep:all.length?percentile(all,v):null});
  }
  return{drift_week_pct:round((drift**7-1)*100,1),fixes};
}
export function floorExitProjectionV1({clearFixes=0,need=3,cheapMax=10,...rest}={}){
  const path=mvrvFixesV1(rest);if(!path||!(need>0))return null;
  let clear=clearFixes,crossed=null;
  const out=exit=>({price_usd:round(rest.price),drift_week_pct:path.drift_week_pct,first_clear_fix:crossed===null?null:new Date(crossed).toISOString(),exit_fix:exit===null?null:new Date(exit).toISOString()});
  for(const f of path.fixes){
    if(f.percentile<=cheapMax&&(f.percentile_deep===null||f.percentile_deep<=cheapMax)){clear=0;continue;}
    crossed??=f.at;clear++;
    if(clear>=need)return out(f.at);
  }
  return out(null);
}

/*
 * СТРОКА СОБЫТИЙ. Календарь — файл scripts/market-events-v1.json (даты с официальных страниц, ссылка у каждого ряда);
 * крупные экспирации — из книги Deribit, с открытым интересом. Публикуются ближайшие восемь, на виду — пять.
 */
export const EVENTS_V1=Object.freeze({limit:8,min_expiry_oi_btc:50_000,ahead_warn_days:45});
export function expiryInterest(options,now){
  const by=new Map();
  for(const o of Array.isArray(options)?options:[]){const p=parseOptionName(o?.instrument_name),oi=Number(o?.open_interest);if(p&&p.expiry>now&&fin(oi)&&oi>0)by.set(p.expiry,(by.get(p.expiry)||0)+oi);}
  return[...by].sort((a,b)=>a[0]-b[0]).map(([t,oi])=>({t,oi_btc:Math.round(oi)}));
}
const calendarRows=calendar=>(Array.isArray(calendar?.series)?calendar.series:[]).flatMap(s=>(Array.isArray(s?.events)?s.events:[]).map(e=>({key:s.key,title:e.title||s.title,at:e.at,...(e.date_only?{date_only:true}:{}),url:s.url}))).filter(e=>typeof e.title==="string"&&fin(Date.parse(e.at)));
export function upcomingEventsV1({calendar=null,expiries=[],now,limit=EVENTS_V1.limit}={}){
  // Событие с датой без часа стоит в списке до конца своих суток UTC.
  const rows=calendarRows(calendar).filter(e=>Date.parse(e.at)+(e.date_only?DAY:0)>now);
  for(const x of Array.isArray(expiries)?expiries:[])if(isObject(x)&&fin(x.t)&&x.t>now&&fin(x.oi_btc)&&x.oi_btc>=EVENTS_V1.min_expiry_oi_btc)rows.push({key:"options",title:"экспирация опционов Deribit",at:new Date(x.t).toISOString(),oi_btc:x.oi_btc,url:"https://www.deribit.com/statistics/BTC/options-open-interest"});
  return rows.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)).slice(0,limit);
}
// Ряды календаря, у которых впереди меньше ahead_warn_days: предупреждение самопроверки, а не отказ.
export function calendarGapsV1(calendar,now){
  const out=[];
  for(const s of Array.isArray(calendar?.series)?calendar.series:[]){
    if(s?.once===true)continue;
    const ends=(Array.isArray(s?.events)?s.events:[]).map(e=>Date.parse(e?.at)).filter(fin),end=ends.length?Math.max(...ends):null;
    if(end===null||end-now<EVENTS_V1.ahead_warn_days*DAY)out.push({key:s?.key??"?",title:s?.title??s?.key??"?",last:end===null?null:isoDay(end)});
  }
  return out;
}

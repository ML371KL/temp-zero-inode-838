/*
 * ГРАФИКИ: чистые функции «данные и ширина → SVG». Цвет живёт только в классах CSS (page.css), поэтому тема меняется без
 * перерисовки. Каждый график с осью времени отдаёт и точки для подсказки: { svg, x0, x1, rows, at }.
 */
import { NB, num, pc, spc, sgn, kusd, usd, dayMon, dayWord, fin, MON } from "./view.mjs";

const DAY=864e5,f1=v=>v.toFixed(1);
export const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const line=p=>p.map((q,i)=>(i?"L":"M")+f1(q[0])+" "+f1(q[1])).join("");
const text=(x,y,t,c="",a="start")=>`<text x="${f1(x)}" y="${f1(y)}" class="${c}" text-anchor="${a}">${esc(t)}</text>`;
const svg=(w,h,body,label)=>`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;
// Разрывы ряда (null) рвут линию, а не соединяют края.
const broken=(xs,ys,x,y)=>{let out="",run=[];const flush=()=>{if(run.length>1)out+=line(run);run=[]};xs.forEach((t,i)=>{if(fin(ys[i]))run.push([x(t),y(ys[i])]);else flush()});flush();return out};
// Круглые деления логарифмической шкалы цены.
const TICKS=[10e3,15e3,20e3,25e3,30e3,40e3,50e3,60e3,70e3,80e3,100e3,120e3,150e3,200e3,300e3,400e3,600e3,1e6];
const logTicks=(lo,hi,want)=>{const t=TICKS.filter(v=>v>lo*1.03&&v<hi*.97);if(t.length<=want)return t;const out=[];let last=0;for(const v of t)if(!last||Math.log(v/last)>=Math.log(hi/lo)/(want+.5)){out.push(v);last=v}return out};
// Подписи на одном краю не налезают: раздвигаются от середины, порядок сохраняется.
export function spread(items,gap,lo,hi){
  const a=items.map(x=>({...x,ly:x.y})).sort((p,q)=>p.y-q.y);
  // Слипшиеся подписи собираются в группу вокруг своей середины; группы, которые столкнулись, сливаются.
  let g=a.map((x,i)=>({from:i,to:i,mid:x.y}));const top=q=>q.mid-(q.to-q.from)/2*gap,fit=q=>{const h=(q.to-q.from)/2*gap;q.mid=Math.max(lo+h,Math.min(hi-h,q.mid));return q};g.forEach(fit);
  for(let i=1;i<g.length;){const p=g[i-1],q=g[i];if(top(q)-(top(p)+(p.to-p.from)*gap)>=gap-1e-6){i++;continue}const k=p.to-p.from+1,m=q.to-q.from+1;g.splice(i-1,2,fit({from:p.from,to:q.to,mid:(p.mid*k+q.mid*m)/(k+m)}));i=Math.max(1,i-1)}
  for(const q of g)for(let i=q.from;i<=q.to;i++)a[i].ly=top(q)+(i-q.from)*gap;
  return a;
}
const hairline=b=>`<g class="hair" visibility="hidden"><line class="cross" y1="0" y2="${f1(b)}"/></g>`;
const months=(t0,t1)=>{const out=[],d=new Date(t0);d.setDate(1);d.setHours(0,0,0,0);for(;;){d.setMonth(d.getMonth()+1);if(d.getTime()>t1)return out;out.push(d.getTime())}};

/*
 * ШКАЛА ДОЛИ: сколько лимита в BTC сейчас и куда доля может сдвинуться. Стрелки — от нынешней доли к следующей; сроки и условия
 * стоят словами в фактах под шкалой. Пока доля не набрана или не сброшена, метка называется «цель».
 */
export function scale({now,ways=[],word="сейчас"},{w,phone=false}={}){
  const top=30,th=phone?30:34,base=top+th,x=v=>v/100*w,marks=ways.filter(m=>m&&fin(m.pct)&&m.pct!==now&&m.pct>=0&&m.pct<=100),H=base+(marks.length?44:8),xn=x(now),y=base+15;
  let g=`<rect class="sc-bg" x="0" y="${top}" width="${f1(w)}" height="${th}" rx="8"/>`;
  if(now>0){const e=now>=100?8:0;g+=`<path class="sc-on" d="M8 ${top}H${f1(Math.max(8,xn-e))}${e?`a8 8 0 0 1 8 8V${base-8}a8 8 0 0 1 -8 8`:`V${base}`}H8a8 8 0 0 1 -8 -8V${top+8}a8 8 0 0 1 8 -8Z"/>`}
  if(now<88&&!marks.some(m=>m.pct>90))g+=text(w-12,top+th/2+5,`100${NB}%`,"sc-s","end");
  // Подпись метки; у основного сценария — пояснение рядом, если оно не задевает соседнюю подпись.
  const at=m=>Math.max(14,Math.min(w-(m.pct>=100?22:18),x(m.pct))),NOTE=126;
  for(const m of marks){const X=x(m.pct),d=m.pct<now?-1:1,tx=at(m),c=m.main?"":" weak";
    g+=`<path class="sc-tick" d="M${f1(X)} ${top+4}V${base-4}"/>`;
    if(Math.abs(X-xn)>=34)g+=`<path class="sc-arr${c}" d="M${f1(xn+d*(marks.length>1?6:0))} ${y}H${f1(X-d*2)}m${-d*6} -4.5l${d*6} 4.5l${-d*6} 4.5"/>`;
    g+=text(tx,base+38,pc(m.pct),"sc-b","middle");
    if(m.main){const right=tx+24+NOTE<w,a=right?tx+22:tx-22,span=right?[a,a+NOTE]:[a-NOTE,a];if(span[0]>0&&!marks.some(o=>o!==m&&at(o)+18>span[0]&&at(o)-18<span[1]))g+=text(a,base+38,"при нынешней цене","sc-s",right?"start":"end")}}
  g+=`<path class="sc-halo" d="M${f1(xn)} ${top-5}V${base+5}"/><path class="sc-pin" d="M${f1(Math.max(1.5,Math.min(w-1.5,xn)))} ${top-5}V${base+5}"/>`+text(xn,16,word,"sc-b",xn<30?"start":xn>w-30?"end":"middle");
  return svg(w,H,g,`${word==="сейчас"?"Доля сейчас":"Цель"} ${pc(now)} лимита${marks.length?`; может стать ${marks.map(m=>pc(m.pct)).join(" или ")}`:""}`);
}

/*
 * ЦЕНА И ОЖИДАНИЯ РЫНКА. Всё лежит внутри своей ширины: линия цены, веер исходов по ценам опционов и один порог — тот, от
 * которого зависит доля. Подписи — в поле справа и друг на друга не налезают. Между сроками опционов границы проведены по
 * корню из времени в логарифме цены.
 */
export function priceChart(M,{w,phone=false,mark=null}={}){
  const gut=phone?44:64,H=phone?270:350,b=H-26,L=30,R=w-gut,past=phone?M.past.filter(p=>M.now.t-p.t<92*DAY):M.past,fan=M.fan,t0=past[0].t,t1=fan?fan.ranges.at(-1).at:M.now.t,x=t=>L+(t-t0)/(t1-t0)*(R-L),xn=x(M.now.t);
  const lows=[...past.map(p=>p.p),...(fan?fan.ranges.map(r=>r.out[0]):[]),...(mark?[mark.usd]:[])],highs=[...past.map(p=>p.p),...(fan?fan.ranges.map(r=>r.out[1]):[]),...(mark?[mark.usd]:[])],lo=Math.min(...lows)*.95,hi=Math.max(...highs)*1.05,y=v=>8+(Math.log(hi)-Math.log(v))/(Math.log(hi)-Math.log(lo))*(b-12);
  let g="",ticks="";for(const v of logTicks(lo,hi,phone?4:5)){g+=`<line class="grid" x1="${L}" x2="${f1(R)}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`;ticks+=text(0,y(v)+4.5,num(v/1e3),"tick")}
  const q=[];let ends=[];
  if(fan){
    const S=t=>Math.sqrt(Math.max(0,t-M.now.t)),at=(t,pick)=>{let a={t:M.now.t,v:Math.log(fan.price)};for(const r of fan.ranges){const c={t:r.at,v:Math.log(pick(r))};if(t<=r.at)return Math.exp(a.v+(c.v-a.v)*(S(t)-S(a.t))/(S(c.t)-S(a.t)||1));a=c}return Math.exp(a.v)};
    for(let t=M.now.t;t<t1;t+=(t1-M.now.t)/44)q.push(t);q.push(t1);
    const band=(lo,hi)=>line(q.map(t=>[x(t),y(at(t,lo))]))+line([...q].reverse().map(t=>[x(t),y(at(t,hi))])).replace("M","L")+"Z";
    g+=`<path class="f90" d="${band(r=>r.out[0],r=>r.out[1])}"/><path class="f68" d="${band(r=>r.in[0],r=>r.in[1])}"/>`;
    const e=fan.ranges.at(-1);ends=[[e.out[1],"tick"],[e.in[1],"lv"],[e.in[0],"lv"],[e.out[0],"tick"]].map(([v,c])=>({y:y(v),t:num(v/1e3),c}));
    M.fanAt=t=>({in:[at(t,r=>r.in[0]),at(t,r=>r.in[1])],out:[at(t,r=>r.out[0]),at(t,r=>r.out[1])]});
  }
  if(mark){g+=`<path class="level rule" d="M${L} ${f1(y(mark.usd))}H${f1(R)}"/>`;ends.push({y:y(mark.usd),t:num(mark.usd/1e3,1),c:"rl"})}
  for(const e of spread(ends,16,10,b-4))g+=text(R+9,e.ly+4.5,e.t,e.c);
  g+=`<path class="price" d="${line(past.map(p=>[x(p.t),y(p.p)]))}"/>${ticks}`;
  for(const m of months(t0,t1-9*DAY)){const X=x(m);g+=`<line class="grid" x1="${f1(X)}" x2="${f1(X)}" y1="${f1(b)}" y2="${H-20}"/>`+text(X+5,H-9,MON[new Date(m).getMonth()],"tick")}
  // Подпись нынешней цены — с той стороны, где в последние недели не было самой цены.
  const near=past.slice(-24).map(p=>y(p.p)),yn=y(M.now.p),nowY=near.filter(v=>v<yn-4).length>=near.filter(v=>v>yn+4).length?Math.min(b-6,Math.max(yn,...near)+24):Math.max(14,Math.min(yn,...near)-13);
  g+=`<line class="now" x1="${f1(xn)}" x2="${f1(xn)}" y1="0" y2="${f1(b)}"/><circle class="nowdot" cx="${f1(xn)}" cy="${f1(yn)}" r="5"/>`+text(xn>L+130?xn-10:xn+10,nowY,`сейчас ${num(M.now.p/1e3,1)}`,"nowv",xn>L+130?"end":"start")+hairline(b);
  const rows=[...past.map(p=>({t:p.t,x:x(p.t),head:dayWord(p.t),rows:[["price","Цена",usd(p.p)]]})),...q.slice(1).map(t=>{const v=M.fanAt(t),k=u=>num(u/1e3);return{t,x:x(t),head:dayWord(t),rows:[["f68","Две трети исходов",`${k(v.in[0])}–${kusd(v.in[1])}`],["f90","Девять из десяти",`${k(v.out[0])}–${kusd(v.out[1])}`]]}})];
  return{svg:svg(w,H,g,`Цена BTC с ${dayWord(t0)}; сейчас ${usd(M.now.p)}${fan?`; ${fan.ranges.map(r=>`${r.title} две трети исходов от ${kusd(r.in[0])} до ${kusd(r.in[1])}`).join(", ")}`:""}`),rows,h:H};
}

// ДОЛЯ СТУПЕНЯМИ: как она менялась. Подписаны ступени, которым хватает места; первыми — долгие.
export function shareStrip(M,{w,phone=false}={}){
  const top=20,b=top+(phone?64:76),H=b+26,t0=M.share[0].t,t1=M.now.t,x=t=>(t-t0)/(t1-t0||1)*w,y=v=>b-v/100*(b-top),bl=[];
  M.share.forEach((s,i)=>bl.push({a:s.t,b:M.share[i+1]?.t??t1,pct:s.pct}));
  const top1=bl.map(s=>`L${f1(x(s.a))} ${f1(y(s.pct))}L${f1(x(s.b))} ${f1(y(s.pct))}`).join("");
  let g=`<path class="share" d="M0 ${b}${top1}L${f1(w)} ${b}Z"/><path class="stepl" d="${top1.replace("L","M")}"/><line class="grid" x1="0" x2="${f1(w)}" y1="${b}" y2="${b}"/>`;
  const put=[];for(const s of [...bl].sort((p,q)=>(q.b-q.a)-(p.b-p.a))){const W=x(s.b)-x(s.a),X=(x(s.a)+x(s.b))/2,i=bl.indexOf(s),tall=Math.max(bl[i-1]?.pct??0,bl[i+1]?.pct??0);if(W<(tall>s.pct?30:14)||X<12||X>w-12||put.some(p=>Math.abs(p-X)<28))continue;put.push(X);g+=text(X,y(s.pct)-6,num(s.pct),"sv","middle")}
  for(const m of months(t0,t1-9*DAY)){const X=x(m);g+=`<line class="grid" x1="${f1(X)}" x2="${f1(X)}" y1="${b}" y2="${b+6}"/>`+text(X+5,H-8,MON[new Date(m).getMonth()],"tick")}
  g+=hairline(b);
  return{svg:svg(w,H,g,`Доля BTC с ${dayWord(t0)}, процентов лимита`),rows:bl.map(s=>({t:s.a,x:(x(s.a)+x(s.b))/2,head:`${dayWord(s.a)} – ${s.b===t1?"сейчас":dayWord(s.b)}`,rows:[["share","Доля",pc(s.pct)]]})),h:H};
}

// ЦИКЛ: четыре года по неделям. Справа — имя уровня и цена; что уровень меняет, написано в таблице под графиком.
export function cycle(C,levels,price,{w,phone=false}={}){
  const gut=phone?46:214,H=phone?280:350,R=w-gut,b=H-26,L=30,t0=C.t[0],t1=C.t.at(-1),x=t=>L+(t-t0)/(t1-t0)*(R-L),all=[...C.price,...C.ma,...C.cost,...levels.map(l=>l.usd),price].filter(fin),lo=Math.min(...all)*.94,hi=Math.max(...all)*1.05,y=v=>8+(Math.log(hi)-Math.log(v))/(Math.log(hi)-Math.log(lo))*(b-14);
  let g="",ticks="";for(const v of logTicks(lo,hi,phone?4:5)){g+=`<line class="grid" x1="${L}" x2="${f1(R)}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`;ticks+=text(0,y(v)+4.5,num(v/1e3),"tick")}
  for(let yr=new Date(t0).getFullYear()+1;;yr++){const t=new Date(yr,0,1).getTime();if(t>t1)break;g+=`<line class="grid" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${f1(b)}" y2="${H-20}"/>`+text(x(t)+5,H-9,String(yr),"tick")}
  for(const l of spread(levels.map(l=>({...l,y:y(l.usd)})),phone?16:21,12,b-6))g+=(l.kind==="rule"?`<path class="level rule" d="M${f1(L+(R-L)*.72)} ${f1(l.y)}H${f1(R)}"/>`:"")+(Math.abs(l.ly-l.y)>3?`<path class="lead" d="M${f1(R+2)} ${f1(l.y)}L${f1(R+9)} ${f1(l.ly)}"/>`:"")+text(R+(phone?11:12),l.ly+4.5,num(l.usd/1e3,1),l.kind==="rule"?"rl":"lv")+(phone?"":text(R+48,l.ly+4.5,l.name,"ln"));
  g+=`<path class="cost" d="${broken(C.t,C.cost,x,y)}"/><path class="ma" d="${broken(C.t,C.ma,x,y)}"/><path class="price" d="${broken(C.t,C.price,x,y)}"/>${ticks}<circle class="nowdot" cx="${f1(R)}" cy="${f1(y(price))}" r="5"/>${hairline(b)}`;
  const rows=C.t.map((t,i)=>({t,x:x(t),head:`${dayWord(t)} ${new Date(t).getFullYear()}`,rows:[["price","Цена",fin(C.price[i])?usd(C.price[i]):"—"],["ma","200-недельная средняя",fin(C.ma[i])?usd(C.ma[i]):"—"],["cost","Средняя цена покупки",fin(C.cost[i])?usd(C.cost[i]):"—"]]}));
  return{svg:svg(w,H,g,`Цена BTC за четыре года, 200-недельная средняя и средняя цена покупки всех монет. Сейчас ${usd(price)}`),rows,h:H};
}

// РЕЗУЛЬТАТ: доход линий с начала записи, в процентах от общего нуля.
export function returns(nav,{w,phone=false,labels}={}){
  const gut=phone?52:150,H=phone?220:270,L=48,R=w-gut,b=H-24,t0=nav[0].t,t1=nav.at(-1).t,x=t=>L+(t-t0)/(t1-t0)*(R-L),keys=["btc","half","policy"],all=nav.flatMap(d=>keys.map(k=>d[k])).filter(fin),lo=Math.min(0,...all),hi=Math.max(0,...all),p=(hi-lo)*.06||1,y=v=>8+(hi+p-v)/(hi-lo+2*p)*(b-10),step=[1,2,5,10,20,50,100,200,500].find(s=>(hi-lo)/s<=5)||1e3;
  let g="",ticks="";for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step){g+=`<line class="grid${v===0?" zero":""}" x1="${L}" x2="${f1(R)}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`;ticks+=text(0,y(v)+4.5,`${sgn(v)}${NB}%`,"tick")}
  for(const m of months(t0,t1-8*DAY))g+=text(x(m)+4,H-8,MON[new Date(m).getMonth()],"tick")+`<line class="grid" x1="${f1(x(m))}" x2="${f1(x(m))}" y1="${f1(b)}" y2="${H-8}"/>`;
  for(const k of keys)g+=`<path class="r-${k}" d="${broken(nav.map(d=>d.t),nav.map(d=>d[k]),x,y)}"/>`;
  g+=ticks;
  for(const l of spread(keys.filter(k=>fin(nav.at(-1)[k])).map(k=>({k,y:y(nav.at(-1)[k]),v:nav.at(-1)[k]})),phone?16:32,12,b-6))g+=`<path class="lead" d="M${f1(R+2)} ${f1(l.y)}L${f1(R+9)} ${f1(l.ly)}"/><circle class="d-${l.k}" cx="${f1(R)}" cy="${f1(l.y)}" r="4"/>`+(phone?text(R+11,l.ly+4,spc(l.v),"lv"):text(R+14,l.ly,spc(l.v,1),"lv")+text(R+14,l.ly+15,labels[l.k],"ln"));
  g+=hairline(b);
  return{svg:svg(w,H,g,`Доход с ${dayWord(t0)}: ${keys.map(k=>`${labels[k]} ${spc(nav.at(-1)[k],1)}`).join(", ")}`),rows:nav.map(d=>({t:d.t,x:x(d.t),head:dayWord(d.t),rows:["policy","half","btc"].filter(k=>fin(d[k])).map(k=>["r-"+k,labels[k],spc(d[k],1)])})),h:H};
}

// Маленький график в строке показателя: форма, без шкалы. Точка — последнее значение.
export function spark(series,{w=150,h=34}={}){
  if(series.length<2)return"";const v=series.map(p=>p.v),lo=Math.min(...v),hi=Math.max(...v),t0=series[0].t,t1=series.at(-1).t,x=t=>2+(t-t0)/(t1-t0||1)*(w-8),y=a=>h-4-(hi===lo?.5:(a-lo)/(hi-lo))*(h-8),step=Math.max(1,Math.floor(series.length/70)),pts=series.filter((_,i)=>i%step===0||i===series.length-1).map(p=>[x(p.t),y(p.v)]),zero=lo<0&&hi>0?`<line class="grid" x1="0" x2="${w}" y1="${f1(y(0))}" y2="${f1(y(0))}"/>`:"";
  return`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${zero}<path class="spark" d="${line(pts)}"/><circle class="sparkdot" cx="${f1(pts.at(-1)[0])}" cy="${f1(pts.at(-1)[1])}" r="2.6"/></svg>`;
}
// Тот же ряд крупно — в раскрытой строке: шкала, даты, подсказка.
export function detail(m,{w,phone=false}={}){
  const H=phone?170:190,gut=8,b=H-24,L=58,R=w-gut,s=m.series,v=s.map(p=>p.v),lo=Math.min(...v),hi=Math.max(...v),p=(hi-lo)*.08||Math.abs(hi)*.02||1,t0=s[0].t,t1=s.at(-1).t,x=t=>L+(t-t0)/(t1-t0||1)*(R-L),y=a=>10+(hi+p-a)/(hi-lo+2*p)*(b-14),long=t1-t0>500*DAY;
  let g="";const zero=lo<0&&hi>0,ticks=zero?[lo,0,hi]:[lo,(lo+hi)/2,hi];let marks="";for(const a of ticks){g+=`<line class="grid${a===0?" zero":""}" x1="${L}" x2="${f1(R)}" y1="${f1(y(a))}" y2="${f1(y(a))}"/>`;marks+=text(0,y(a)+4.5,a===0?"0":m.fmt(a),"tick")}
  const label=t=>long?`${MON[new Date(t).getMonth()]} ${new Date(t).getFullYear()}`:dayMon(t);
  g+=text(L,H-6,label(t0),"tick")+text(R,H-6,label(t1),"tick","end")+`<path class="price" d="${line(s.map(q=>[x(q.t),y(q.v)]))}"/>${marks}<circle class="nowdot" cx="${f1(R)}" cy="${f1(y(v.at(-1)))}" r="4.5"/><g class="hair" visibility="hidden"><line class="cross" y1="0" y2="${f1(b)}"/></g>`;
  return{svg:svg(w,H,g,`${m.name}: ${m.unit}`),rows:s.map(q=>({t:q.t,x:x(q.t),head:long||t1-t0<5*DAY?`${dayWord(q.t)}${long?" "+new Date(q.t).getFullYear():""}`:dayWord(q.t),rows:[["price",m.unit||m.name,m.fmt(q.v)]]})),h:H};
}

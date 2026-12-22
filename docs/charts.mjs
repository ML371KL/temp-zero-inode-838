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
// Подпись точки не ложится на линию уровня. Обычное место занято — подпись встаёт сбоку от своей точки, а если линия идёт и
// через саму точку — сдвигается дальше в ту же сторону. Середина цифр — на 4 px выше базовой линии.
export function place(at,want,lines,taken=[]){
  const free=y=>lines.every(l=>Math.abs(y-4-l)>=9)&&taken.every(t=>Math.abs(y-t)>=13),out=want>=at?1:-1;
  if(free(want))return{y:want,side:false};if(free(at+4))return{y:at+4,side:true};
  for(let k=1;k<=22;k++)if(free(want+out*k))return{y:want+out*k,side:false};
  return{y:want,side:false};
}
const months=(t0,t1)=>{const out=[],d=new Date(t0);d.setDate(1);d.setHours(0,0,0,0);for(;;){d.setMonth(d.getMonth()+1);if(d.getTime()>t1)return out;out.push(d.getTime())}};

/*
 * ЛЕНТА ВРЕМЕНИ. Сверху — цена, черта «сейчас» и веер исходов по ценам опционов; снизу на той же оси — доля, ступенями, и её
 * путь, если ничего не изменится. Границы веера между сроками опционов проведены по корню из времени в логарифме цены.
 */
export function timeline(M,{w,phone=false,marks=[]}={}){
  const gut=phone?46:198,left=0,pad=phone?16:40,ph=phone?228:246,sh=phone?70:84,sy=ph+34,H=sy+sh+26,R=w-gut,past=phone?M.past.filter(p=>M.now.t-p.t<92*DAY):M.past;
  const t0=past[0].t,t1=M.until+(phone?3:2)*DAY,x=t=>left+(t-t0)/(t1-t0)*(R-left),xn=x(M.now.t);
  const fan=M.fan,lows=[...past.map(p=>p.p),...(fan?fan.ranges.map(r=>r.out[0]):[]),...marks.map(m=>m.usd)],highs=[...past.map(p=>p.p),...(fan?fan.ranges.map(r=>r.out[1]):[]),...marks.map(m=>m.usd)];
  const lo=Math.min(...lows)*.95,hi=Math.max(...highs)*1.05,y=v=>6+(Math.log(hi)-Math.log(v))/(Math.log(hi)-Math.log(lo))*(ph-10),ys=v=>sy+sh-v/100*sh;
  let g=`<rect class="future" x="${f1(xn)}" y="0" width="${f1(R-xn)}" height="${sy+sh}"/>`;
  let ticks="";for(const v of logTicks(lo,hi,phone?4:5)){g+=`<line class="grid" x1="0" x2="${f1(R)}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`;ticks+=text(pad,y(v)-5,num(v/1e3),"tick")}
  // Веер.
  const q=[];
  if(fan){
    const S=t=>Math.sqrt(Math.max(0,t-M.now.t)),at=(t,pick)=>{let a={t:M.now.t,v:Math.log(fan.price)};for(const r of fan.ranges){const b={t:r.at,v:Math.log(pick(r))};if(t<=r.at)return Math.exp(a.v+(b.v-a.v)*(S(t)-S(a.t))/(S(b.t)-S(a.t)||1));a=b}return Math.exp(a.v)};
    const end=fan.ranges.at(-1).at;for(let t=M.now.t;t<end;t+=(end-M.now.t)/44)q.push(t);q.push(end);
    const band=(a,b)=>line(q.map(t=>[x(t),y(at(t,a))]))+line([...q].reverse().map(t=>[x(t),y(at(t,b))])).replace("M","L")+"Z";
    g+=`<path class="f90" d="${band(r=>r.out[0],r=>r.out[1])}"/><path class="f68" d="${band(r=>r.in[0],r=>r.in[1])}"/>`;
    M.fanAt=t=>({in:[at(t,r=>r.in[0]),at(t,r=>r.in[1])],out:[at(t,r=>r.out[0]),at(t,r=>r.out[1])]});
  }
  // Уровни цены: линия во весь график, подпись — в своём поле справа.
  const marksY=spread(marks.map(m=>({...m,y:y(m.usd)})),phone?15:31,10,ph-4);
  for(const m of marksY)g+=`<path class="level ${m.kind}" d="M${f1(xn-(phone?60:120))} ${f1(m.y)}H${f1(R)}L${f1(R+8)} ${f1(m.ly)}"/>`+(phone?text(R+11,m.ly+4,num(m.usd/1e3,1),"lv"):text(R+13,m.ly-1,num(m.usd/1e3,1),"lv")+text(R+13,m.ly+13,m.name,"ln"));
  g+=`<path class="price" d="${line(past.map(p=>[x(p.t),y(p.p)]))}"/>`+ticks;
  if(fan)for(const[i,r]of fan.ranges.entries()){const X=x(r.at),lastOne=i===fan.ranges.length-1,taken=[];// Границы двух третей подписаны изнутри веера, девяти из десяти — снаружи: так подписи не встречаются.
    for(const[v,strong,dy]of[[r.in[1],1,17],[r.in[0],1,-9],[r.out[1],0,-7],[r.out[0],0,16]]){const Y=y(v),L=place(Y,Y+dy,marksY.map(m=>m.y),taken);taken.push(L.y);g+=`<circle class="fdot" cx="${f1(X)}" cy="${f1(Y)}" r="${strong?3.5:2.5}"/>`+text(lastOne?X-(L.side?9:6):X+(L.side?8:0),L.y,num(v/1e3),strong?"fv":"fv thin",lastOne?"end":L.side?"start":"middle")}
    g+=text(X-(lastOne?6:0),14,`к${NB}${dayMon(r.at)}`,"tick",lastOne?"end":"middle")}
  // Доля ступенями.
  const st=[];let cur=M.share[0]?.pct??0;for(const s of M.share){if(s.t<=t0){cur=s.pct;continue}st.push([Math.max(t0,s.t),cur]);cur=s.pct;st.push([s.t,cur])}
  const base=ys(0),blocks=[{a:t0,pct:null}];{let v=M.share[0]?.pct??0,a=t0;for(const s of M.share){if(s.t<=t0){v=s.pct;continue}blocks.push({a,b:s.t,pct:v});a=s.t;v=s.pct}blocks.push({a,b:M.now.t,pct:v})}
  if(M.share.length)g+=`<path class="share" d="M${f1(x(t0))} ${f1(base)}${line([[t0,M.share[0].t<=t0?st.length?st[0][1]:cur:M.share[0].pct],...st,[M.now.t,cur]].map(p=>[x(p[0]),ys(p[1])])).replace("M","L")}L${f1(xn)} ${f1(base)}Z"/>`;
  // Подпись — у каждой ступени, которой хватает места; первыми подписываются долгие.
  const put=[];for(const b of blocks.filter(b=>b.pct!==null).sort((p,q)=>(q.b-q.a)-(p.b-p.a))){const X=(x(b.a)+x(b.b))/2,Y=ys(b.pct)-5,W=x(b.b)-x(b.a);const i=blocks.indexOf(b),tall=Math.max(blocks[i-1]?.pct??0,blocks[i+1]?.pct??0);if(W<(b.pct<10?30:tall>b.pct?22:4)||X<pad+8||X>xn-13||put.some(p=>Math.abs(p[0]-X)<21&&Math.abs(p[1]-Y)<14))continue;put.push([X,Y]);g+=text(X,Y,num(b.pct),"sv","middle")}
  g+=text(pad,sy-12,"Доля BTC, % лимита","cap")+`<line class="grid" x1="0" x2="${f1(R)}" y1="${f1(base)}" y2="${f1(base)}"/>`;
  // Путь доли: до первого возможного срока — как сейчас, между сроками — переход, дальше — новая доля.
  const P=M.path,step=P?.moves[0],T1=Math.min(t1,M.until);
  if(M.now.pct!==null&&P){
    if(!step)g+=`<rect class="share next" x="${f1(xn)}" y="${f1(ys(M.now.pct))}" width="${f1(x(T1)-xn)}" height="${f1(base-ys(M.now.pct))}"/>`;
    else{const a=M.next?.from??step.at,b=Math.max(M.next?.to??step.at,a),pts=[[M.now.t,M.now.pct],[a,M.now.pct],[Math.max(b,a+DAY/2),step.pct]];let v=step.pct;for(const m of P.moves.slice(1)){if(m.at>T1||m.at<b)continue;pts.push([m.at,v],[m.at,m.pct]);v=m.pct}pts.push([T1,v]);
      g+=`<path class="share next" d="M${f1(xn)} ${f1(base)}${line(pts.map(p=>[x(p[0]),ys(p[1])])).replace("M","L")}L${f1(x(T1))} ${f1(base)}Z"/>`+text(Math.min(x(b)+7,R-(phone?110:150)),ys(step.pct)-6,`${num(step.pct)}${phone?"":", если ничего не изменится"}`,"sv")}
  }
  let lastEv=-99;for(const e of M.events)if(e.at<T1&&x(e.at)-lastEv>=9&&(lastEv=x(e.at)))g+=`<path class="ev" d="M${f1(x(e.at))} ${f1(base-1)}l4 4l-4 4l-4 -4Z"/>`;
  for(const m of months(t0,T1-6*DAY)){const X=x(m);g+=`<line class="grid" x1="${f1(X)}" x2="${f1(X)}" y1="${f1(base)}" y2="${H-6}"/>`+(phone&&x(m)-x(m-30*DAY)<30&&new Date(m).getMonth()%2?"":text(X+5,H-8,MON[new Date(m).getMonth()],"tick"))}
  // Подпись нынешней цены — с той стороны, где в последние недели не было самой цены.
  const near=past.slice(-24).map(p=>y(p.p)),yn=y(M.now.p),nowY=near.filter(v=>v<yn-4).length>=near.filter(v=>v>yn+4).length?Math.min(ph-2,Math.max(yn,...near)+22):Math.max(14,Math.min(yn,...near)-12);
  g+=`<line class="now" x1="${f1(xn)}" x2="${f1(xn)}" y1="0" y2="${f1(base)}"/><circle class="nowdot" cx="${f1(xn)}" cy="${f1(y(M.now.p))}" r="5.5"/>`+text(xn-10,nowY,`сейчас ${num(M.now.p/1e3,1)}`,"nowv","end")+`<g class="hair" visibility="hidden"><line class="cross" y1="0" y2="${f1(base)}"/></g>`;
  const shareAt=t=>{let v=M.share[0]?.pct??null;for(const s of M.share)if(s.t<=t)v=s.pct;return v},pathAt=t=>{let v=M.now.pct;for(const m of P?.moves??[])if(m.at<=t)v=m.pct;return v};
  const rows=[...past.map(p=>({t:p.t,x:x(p.t),head:dayWord(p.t),rows:[["price","Цена",usd(p.p)],["share","Доля",shareAt(p.t)===null?"—":pc(shareAt(p.t))]]})),...q.slice(1).map(t=>{const v=M.fanAt(t),k=u=>num(u/1e3);return{t,x:x(t),head:dayWord(t),rows:[["f68","Две трети исходов",`${k(v.in[0])}–${kusd(v.in[1])}`],["f90","Девять из десяти",`${k(v.out[0])}–${kusd(v.out[1])}`],...(P?[["share","Доля, если ничего не изменится",pc(pathAt(t))]]:[])]}})];
  return{svg:svg(w,H,g,`Цена BTC и доля с ${dayWord(t0)}; сейчас ${usd(M.now.p)}${M.now.pct===null?"":`, доля ${pc(M.now.pct)}`}${fan?`; ${fan.ranges.map(r=>`${r.title} две трети исходов от ${kusd(r.in[0])} до ${kusd(r.in[1])}`).join(", ")}`:""}`),rows,h:H};
}

// ЦИКЛ: четыре года по неделям; уровни подписаны справа вместе с тем, что они меняют.
export function cycle(C,levels,price,{w,phone=false}={}){
  const gut=phone?52:246,H=phone?290:350,R=w-gut,b=H-24,t0=C.t[0],t1=C.t.at(-1),x=t=>(t-t0)/(t1-t0)*R,all=[...C.price,...C.ma,...C.cost,...levels.map(l=>l.usd),price].filter(fin),lo=Math.min(...all)*.94,hi=Math.max(...all)*1.05,y=v=>8+(Math.log(hi)-Math.log(v))/(Math.log(hi)-Math.log(lo))*(b-14);
  let g="",ticks="";for(const v of logTicks(lo,hi,phone?4:6)){g+=`<line class="grid" x1="0" x2="${f1(R)}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`;ticks+=text(0,y(v)-5,num(v/1e3),"tick")}
  for(let yr=new Date(t0).getFullYear()+1;;yr++){const t=new Date(yr,0,1).getTime();if(t>t1)break;g+=`<line class="grid" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${f1(b)}" y2="${H-8}"/>`+text(x(t)+5,H-8,String(yr),"tick")}
  const put=spread(levels.map(l=>({...l,y:y(l.usd)})),phone?16:36,12,b-6);
  for(const l of put)g+=`<path class="level ${l.kind}" d="M${f1(l.kind==="rule"?R*.72:R-6)} ${f1(l.y)}H${f1(R)}L${f1(R+9)} ${f1(l.ly)}"/>`+(phone?text(R+12,l.ly+4,num(l.usd/1e3,1),"lv"):text(R+14,l.ly,`${num(l.usd/1e3,1)}${NB}· ${l.name}`,"lv")+text(R+14,l.ly+15,l.text,"ln"));
  g+=`<path class="cost" d="${broken(C.t,C.cost,x,y)}"/><path class="ma" d="${broken(C.t,C.ma,x,y)}"/><path class="price" d="${broken(C.t,C.price,x,y)}"/>${ticks}<circle class="nowdot" cx="${f1(R)}" cy="${f1(y(price))}" r="5"/><g class="hair" visibility="hidden"><line class="cross" y1="0" y2="${f1(b)}"/></g>`;
  const rows=C.t.map((t,i)=>({t,x:x(t),head:`${dayWord(t)} ${new Date(t).getFullYear()}`,rows:[["price","Цена",fin(C.price[i])?usd(C.price[i]):"—"],["ma","200-недельная средняя",fin(C.ma[i])?usd(C.ma[i]):"—"],["cost","Средняя цена покупки",fin(C.cost[i])?usd(C.cost[i]):"—"]]}));
  return{svg:svg(w,H,g,`Цена BTC за четыре года, 200-недельная средняя и средняя цена покупки всех монет. Сейчас ${usd(price)}`),rows,h:H};
}

// РЕЗУЛЬТАТ: доход линий с начала записи, в процентах от общего нуля.
export function returns(nav,{w,phone=false,labels}={}){
  const gut=phone?56:176,H=phone?230:280,R=w-gut,b=H-24,t0=nav[0].t,t1=nav.at(-1).t,x=t=>(t-t0)/(t1-t0)*R,keys=["btc","half","policy"],all=nav.flatMap(d=>keys.map(k=>d[k])).filter(fin),lo=Math.min(0,...all),hi=Math.max(0,...all),p=(hi-lo)*.06||1,y=v=>8+(hi+p-v)/(hi-lo+2*p)*(b-10),step=[1,2,5,10,20,50,100,200,500].find(s=>(hi-lo)/s<=5)||1e3;
  let g="",ticks="";for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step){g+=`<line class="grid${v===0?" zero":""}" x1="0" x2="${f1(R)}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`;ticks+=text(0,y(v)-5,`${sgn(v)}${NB}%`,"tick")}
  for(const m of months(t0,t1-8*DAY))g+=text(x(m)+4,H-8,MON[new Date(m).getMonth()],"tick")+`<line class="grid" x1="${f1(x(m))}" x2="${f1(x(m))}" y1="${f1(b)}" y2="${H-8}"/>`;
  for(const k of keys)g+=`<path class="r-${k}" d="${broken(nav.map(d=>d.t),nav.map(d=>d[k]),x,y)}"/>`;
  g+=ticks;
  for(const l of spread(keys.filter(k=>fin(nav.at(-1)[k])).map(k=>({k,y:y(nav.at(-1)[k]),v:nav.at(-1)[k]})),phone?16:32,12,b-6))g+=`<path class="lead" d="M${f1(R+2)} ${f1(l.y)}L${f1(R+9)} ${f1(l.ly)}"/><circle class="d-${l.k}" cx="${f1(R)}" cy="${f1(l.y)}" r="4"/>`+(phone?text(R+11,l.ly+4,spc(l.v),"lv"):text(R+14,l.ly,spc(l.v,1),"lv")+text(R+14,l.ly+15,labels[l.k],"ln"));
  g+=`<g class="hair" visibility="hidden"><line class="cross" y1="0" y2="${f1(b)}"/></g>`;
  return{svg:svg(w,H,g,`Доход с ${dayWord(t0)}: ${keys.map(k=>`${labels[k]} ${spc(nav.at(-1)[k],1)}`).join(", ")}`),rows:nav.map(d=>({t:d.t,x:x(d.t),head:dayWord(d.t),rows:["policy","half","btc"].filter(k=>fin(d[k])).map(k=>["r-"+k,labels[k],spc(d[k],1)])})),h:H};
}

// Маленький график в строке показателя: форма, без шкалы. Точка — последнее значение.
export function spark(series,{w=150,h=34}={}){
  if(series.length<2)return"";const v=series.map(p=>p.v),lo=Math.min(...v),hi=Math.max(...v),t0=series[0].t,t1=series.at(-1).t,x=t=>2+(t-t0)/(t1-t0||1)*(w-8),y=a=>h-4-(hi===lo?.5:(a-lo)/(hi-lo))*(h-8),step=Math.max(1,Math.floor(series.length/70)),pts=series.filter((_,i)=>i%step===0||i===series.length-1).map(p=>[x(p.t),y(p.v)]),zero=lo<0&&hi>0?`<line class="grid" x1="0" x2="${w}" y1="${f1(y(0))}" y2="${f1(y(0))}"/>`:"";
  return`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${zero}<path class="spark" d="${line(pts)}"/><circle class="sparkdot" cx="${f1(pts.at(-1)[0])}" cy="${f1(pts.at(-1)[1])}" r="2.6"/></svg>`;
}
// Тот же ряд крупно — в раскрытой строке: шкала, даты, подсказка.
export function detail(m,{w,phone=false}={}){
  const H=phone?170:190,gut=6,b=H-24,R=w-gut,s=m.series,v=s.map(p=>p.v),lo=Math.min(...v),hi=Math.max(...v),p=(hi-lo)*.08||Math.abs(hi)*.02||1,t0=s[0].t,t1=s.at(-1).t,x=t=>(t-t0)/(t1-t0||1)*R,y=a=>10+(hi+p-a)/(hi-lo+2*p)*(b-14),long=t1-t0>500*DAY;
  let g="";const zero=lo<0&&hi>0,ticks=zero?[lo,0,hi]:[lo,(lo+hi)/2,hi];let marks="";for(const a of ticks){g+=`<line class="grid${a===0?" zero":""}" x1="0" x2="${f1(R)}" y1="${f1(y(a))}" y2="${f1(y(a))}"/>`;marks+=text(0,y(a)-5,a===0?"0":m.fmt(a),"tick")}
  const label=t=>long?`${MON[new Date(t).getMonth()]} ${new Date(t).getFullYear()}`:dayMon(t);
  g+=text(0,H-6,label(t0),"tick")+text(R,H-6,label(t1),"tick","end")+`<path class="price" d="${line(s.map(q=>[x(q.t),y(q.v)]))}"/>${marks}<circle class="nowdot" cx="${f1(R)}" cy="${f1(y(v.at(-1)))}" r="4.5"/><g class="hair" visibility="hidden"><line class="cross" y1="0" y2="${f1(b)}"/></g>`;
  return{svg:svg(w,H,g,`${m.name}: ${m.unit}`),rows:s.map(q=>({t:q.t,x:x(q.t),head:long||t1-t0<5*DAY?`${dayWord(q.t)}${long?" "+new Date(q.t).getFullYear():""}`:dayWord(q.t),rows:[["price",m.unit||m.name,m.fmt(q.v)]]})),h:H};
}

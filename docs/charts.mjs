/*
 * ГРАФИКИ: чистые функции «данные и ширина → SVG». Цвет живёт только в классах CSS (page.css), поэтому тема меняется без
 * перерисовки. Каждый график с осью времени отдаёт и точки для подсказки: { svg, x0, x1, rows, at }.
 */
import { NB, num, pc, spc, sgn, kusd, dayMon, dayWord, fin, MON } from "./view.mjs";
import { axisMonth } from "./score-view.mjs";

const DAY=864e5,f1=v=>v.toFixed(1);
export const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const line=p=>p.map((q,i)=>(i?"L":"M")+f1(q[0])+" "+f1(q[1])).join("");
const text=(x,y,t,c="",a="start")=>`<text x="${f1(x)}" y="${f1(y)}" class="${c}" text-anchor="${a}">${esc(t)}</text>`;
const svg=(w,h,body,label)=>`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;
// Разрывы ряда (null) рвут линию, а не соединяют края.
const broken=(xs,ys,x,y)=>{let out="",run=[];const flush=()=>{if(run.length>1)out+=line(run);run=[]};xs.forEach((t,i)=>{if(fin(ys[i]))run.push([x(t),y(ys[i])]);else flush()});flush();return out};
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

// РЕЗУЛЬТАТ: доход линий с начала записи, в процентах от общего нуля.
export function returns(nav,{w,phone=false,labels,bare=false}={}){
  const gut=bare?8:phone?52:150,H=phone?220:270,L=48,R=w-gut,b=H-24,t0=nav[0].t,t1=nav.at(-1).t,x=t=>L+(t-t0)/(t1-t0)*(R-L),keys=bare?["btc","policy"]:["btc","half","policy"],all=nav.flatMap(d=>keys.map(k=>d[k])).filter(fin),lo=Math.min(0,...all),hi=Math.max(0,...all),p=(hi-lo)*.06||1,y=v=>8+(hi+p-v)/(hi-lo+2*p)*(b-10),step=[1,2,5,10,20,50,100,200,500].find(s=>(hi-lo)/s<=5)||1e3;
  let g="",ticks="";for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step){g+=`<line class="grid${v===0?" zero":""}" x1="${L}" x2="${f1(R)}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`;ticks+=text(0,y(v)+4.5,`${sgn(v)}${NB}%`,"tick")}
  for(const m of months(t0,t1-8*DAY))g+=text(x(m)+4,H-8,MON[new Date(m).getMonth()],"tick")+`<line class="grid" x1="${f1(x(m))}" x2="${f1(x(m))}" y1="${f1(b)}" y2="${H-8}"/>`;
  for(const k of keys)g+=`<path class="r-${k}${k==="policy"&&nav.at(-1)[k]<0?" neg":""}" d="${broken(nav.map(d=>d.t),nav.map(d=>d[k]),x,y)}"/>`;
  g+=ticks;
  for(const l of spread(keys.filter(k=>fin(nav.at(-1)[k])).map(k=>({k,y:y(nav.at(-1)[k]),v:nav.at(-1)[k]})),phone?16:32,12,b-6))g+=(bare?"":`<path class="lead" d="M${f1(R+2)} ${f1(l.y)}L${f1(R+9)} ${f1(l.ly)}"/>`)+`<circle class="d-${l.k}" cx="${f1(R)}" cy="${f1(l.y)}" r="4"/>`+(bare?"":phone?text(R+11,l.ly+4,spc(l.v),"lv"):text(R+14,l.ly,spc(l.v,1),"lv")+text(R+14,l.ly+15,labels[l.k],"ln"));
  g+=hairline(b);
  return{svg:svg(w,H,g,`Доход с ${dayWord(t0)}: ${keys.map(k=>`${labels[k]} ${spc(nav.at(-1)[k],1)}`).join(", ")}`),rows:nav.map(d=>({t:d.t,x:x(d.t),head:dayWord(d.t),rows:["policy","half","btc"].filter(k=>keys.includes(k)&&fin(d[k])).map(k=>["r-"+k,labels[k],spc(d[k],1)])})),h:H};
}

// Тот же ряд крупно — в раскрытой строке: шкала, даты, подсказка.
export function detail(m,{w,phone=false}={}){
  const H=phone?170:190,gut=8,b=H-24,L=58,R=w-gut,s=m.series,v=s.map(p=>p.v),lo=Math.min(...v),hi=Math.max(...v),p=(hi-lo)*.08||Math.abs(hi)*.02||1,t0=s[0].t,t1=s.at(-1).t,x=t=>L+(t-t0)/(t1-t0||1)*(R-L),y=a=>10+(hi+p-a)/(hi-lo+2*p)*(b-14),long=t1-t0>500*DAY;
  let g="";const zero=lo<0&&hi>0,ticks=zero?[lo,0,hi]:[lo,(lo+hi)/2,hi];let marks="";for(const a of ticks){g+=`<line class="grid${a===0?" zero":""}" x1="${L}" x2="${f1(R)}" y1="${f1(y(a))}" y2="${f1(y(a))}"/>`;marks+=text(0,y(a)+4.5,a===0?"0":m.fmt(a),"tick")}
  const label=t=>long?`${MON[new Date(t).getMonth()]} ${new Date(t).getFullYear()}`:dayMon(t);
  g+=text(L,H-6,label(t0),"tick")+text(R,H-6,label(t1),"tick","end")+`<path class="price" d="${line(s.map(q=>[x(q.t),y(q.v)]))}"/>${marks}<circle class="nowdot" cx="${f1(R)}" cy="${f1(y(v.at(-1)))}" r="4.5"/><g class="hair" visibility="hidden"><line class="cross" y1="0" y2="${f1(b)}"/></g>`;
  return{svg:svg(w,H,g,`${m.name}: ${m.unit}`),rows:s.map(q=>({t:q.t,x:x(q.t),head:long||t1-t0<5*DAY?`${dayWord(q.t)}${long?" "+new Date(q.t).getFullYear():""}`:dayWord(q.t),rows:[["price",m.unit||m.name,m.fmt(q.v)]]})),h:H};
}

/*
 * СПОКОЙНЫЕ ЛИНИИ. Кривая проходит ровно через точки ряда и не выдумывает новых пиков (монотонная кубическая). Цвет один на график:
 * серое — история, цвет — то, что действует сейчас; тон (neg, pos, nil) выбирает класс.
 */
export const toneOf=v=>!fin(v)||v===0?"nil":v<0?"neg":"pos";
export function smooth(P){
  const k=P.length;if(k<3)return line(P);const d=[],m=[];for(let i=0;i<k-1;i++)d.push((P[i+1][1]-P[i][1])/(P[i+1][0]-P[i][0]||1));m[0]=d[0];m[k-1]=d[k-2];for(let i=1;i<k-1;i++)m[i]=d[i-1]*d[i]<=0?0:2*d[i-1]*d[i]/(d[i-1]+d[i]);
  let o=`M${f1(P[0][0])} ${f1(P[0][1])}`;for(let i=0;i<k-1;i++){const h=(P[i+1][0]-P[i][0])/3;o+=`C${f1(P[i][0]+h)} ${f1(P[i][1]+m[i]*h)} ${f1(P[i+1][0]-h)} ${f1(P[i+1][1]-m[i+1]*h)} ${f1(P[i+1][0])} ${f1(P[i+1][1])}`}return o;
}
const runs=(P,pick)=>{const out=[];let r=[];for(const q of P){if(fin(pick(q)))r.push(q);else{if(r.length>1)out.push(r);r=[]}}if(r.length>1)out.push(r);return out};
const clip=(id,x,y,w,h)=>`<clipPath id="${id}"><rect x="${f1(x)}" y="${f1(y)}" width="${f1(Math.max(0,w))}" height="${f1(h)}"/></clipPath>`,use=id=>` clip-path="url(#${id})"`;
// Знаковый ряд вокруг нуля: последний отрезок одного знака — цветом, всё до него — серым.
function signed(id,P,X,Y,w,h,cls=""){
  const pt=P.map(q=>[X(q),Y(q.v)]),n=P.length-1,cur=P[n].v,y0=Y(0),L=smooth(pt),A=`${L}L${f1(pt[n][0])} ${f1(y0)}L${f1(pt[0][0])} ${f1(y0)}Z`,tone=toneOf(cur);let xs=w+4;
  if(cur){let k=n;while(k>=0&&P[k].v*cur>0)k--;const a=k<0?0:Math.abs(P[k].v),b=k<0?1:Math.abs(P[k+1].v);xs=k<0?-4:pt[k][0]+(pt[k+1][0]-pt[k][0])*a/(a+b)}
  return`<defs>${clip(id+"a",-4,-20,xs+4,h+40)}${clip(id+"b",xs,-20,w+8-xs,h+40)}<linearGradient id="${id}g" x1="0" x2="0" y1="${f1(y0)}" y2="${cur<0?h:0}" gradientUnits="userSpaceOnUse"><stop class="g0 ${tone}"/><stop offset="1" class="g1 ${tone}"/></linearGradient></defs><path class="past" d="${A}"${use(id+"a")}/><path class="hist ${cls}" d="${L}"${use(id+"a")}/>${cur?`<path style="fill:url(#${id}g)" d="${A}"${use(id+"b")}/><path class="cur ${tone} ${cls}" d="${L}"${use(id+"b")}/>`:""}`;
}
const span=(P,w)=>q=>1+(q.t-P[0].t)/(P.at(-1).t-P[0].t||1)*(w-8);
const edge=(x,y,t,w,c)=>text(x<44?Math.max(0,x-3):x>w-44?w:x,y,t,c,x<44?"start":x>w-44?"end":"middle");
/*
 * ГЛАВНЫЙ ГРАФИК: балл и цена на одной оси. Подписи — в поле справа, у концов своих линий: число и имя; на телефоне — только числа, имена
 * стоят строкой под графиком. at — номер выбранной точки: числа поля показывают её, а не последнюю.
 */
export const GUTTER={wide:236,phone:58};
const gutter=(items,x,phone)=>items.map(z=>`${Math.abs(z.ly-z.y)>3?`<path class="lead" d="M${f1(x-2)} ${f1(z.y)}C${f1(x+8)} ${f1(z.y)} ${f1(x+6)} ${f1(z.ly)} ${f1(x+(phone?12:16))} ${f1(z.ly)}"/>`:""}${text(x+(phone?16:22),z.ly+6,z.v,`gv ${z.c||""}`)}${phone?"":text(x+72,z.ly+5.5,z.n,"gn")}`).join("");
export function plot(M,{w,phone=false,at=null,names,mark=null,price}={}){
  const P=M.pts,W=w-(phone?GUTTER.phone:GUTTER.wide),X=span(P,W),L=P.length-1,c=at===null?L:Math.max(0,Math.min(L,at)),q=P[c],past=c!==L,z=P[L],xq=X(q),near=x=>(past&&Math.abs(x-xq)<14)||W-7-x<3,rule=h=>past?`<path class="rule" d="M${f1(xq)} 0V${h}"/>`:"";
  const best=(pick,s)=>P.reduce((b,p,i)=>fin(pick(p))&&(b<0||s*pick(p)>s*pick(P[b]))?i:b,-1),fmt=v=>num(v/1e3,1);
  let score;{
    const h=216,H=h+18,mx=best(p=>p.s,1),mn=best(p=>p.s,-1),up=Math.max(28,P[mx].s+9),lo=Math.min(-60,P[mn].s-9),Y=v=>16+(up-v)/(up-lo)*(h-16),y0=Y(0),yz=Y(z.s),tone=past?"nil":toneOf(z.s);
    const put=(i,dy,t)=>near(X(P[i]))?"":edge(X(P[i]),Y(P[i].s)+dy,t,W,"ext");
    score=svg(w,H,signed("s",P.map(p=>({t:p.t,v:p.s})),X,Y,W,h,M.weekly?"thin":"")+`<path class="zero" d="M0 ${f1(y0)}H${f1(W)}"/>${put(mx,-10,sgn(P[mx].s))}${put(mn,20,num(P[mn].s))}${rule(H)}<circle class="halo ${tone}" cx="${f1(xq)}" cy="${f1(Y(q.s))}" r="10"/><circle class="dot ${tone}" cx="${f1(xq)}" cy="${f1(Y(q.s))}" r="5"/>${Math.abs(yz-y0)<24?"":text(W+(phone?16:22),y0+5,"0","gz")}${gutter(spread([{y:yz,v:sgn(past?q.s:z.s),n:past?"балл в этот день":"балл сейчас",c:past?"":toneOf(z.s)}],22,8,h),W,phone)}`,
      `Балл рынка: сейчас ${num(z.s)}, наибольший ${sgn(P[mx].s)}, наименьший ${num(P[mn].s)}`);
  }
  let money;{
    const H=290,bot=H-34,f=M.weekly?Math.log:v=>v,K=["w","d","c"],all=[...P.flatMap(p=>[p.p,...K.map(k=>p.l?.[k])]),price,mark].filter(v=>fin(v)&&v>0),a=f(Math.min(...all)),b=f(Math.max(...all)),Y=v=>22+(b-f(v))/(b-a||1)*(bot-30),mx=best(p=>p.p,1),mn=best(p=>p.p,-1);let ax="";
    if(M.weekly){for(let y=new Date(P[0].t).getUTCFullYear()+1;y<=new Date(z.t).getUTCFullYear();y++){const x=X({t:Date.UTC(y,0,1)});if(x>16&&x<W-20&&(W>520||M.range==="four"||y%2===0))ax+=text(x,H-6,String(y),"tick","middle")}}
    else{let last=-99;for(const p of P){const d=new Date(p.t),x=X(p);if(d.getUTCDate()===1&&x>14&&x<W-14&&x-last>44){ax+=text(x,H-6,axisMonth(p.t),"tick","middle");last=x}}}
    const lines=K.map(k=>runs(P,p=>p.l?.[k]).map(r=>`<path class="ln-${k}" d="${smooth(r.map(p=>[X(p),Y(p.l[k])]))}"/>`).join("")).join(""),x0=Math.max(0,W-Math.min(120,W*.16)),items=[{y:Y(price),v:fmt(past?q.p:price),n:names.p,c:"pos"},...K.filter(k=>fin(z.l?.[k])).map(k=>({y:Y(z.l[k]),v:fin(q.l?.[k])?fmt(q.l[k]):"—",n:names[k]})),...(fin(mark)&&!past?[{y:Y(mark),v:fmt(mark),n:names.m}]:[])];
    money=svg(w,H,`${lines}${fin(mark)&&!past?`<path class="ln-m" d="M${f1(x0)} ${f1(Y(mark))}H${f1(W-7)}"/>`:""}<path class="ln-p" d="${smooth(P.map(p=>[X(p),Y(p.p)]))}"/>${near(X(P[mx]))?"":edge(X(P[mx]),Y(P[mx].p)-9,fmt(P[mx].p),W,"ext")}${near(X(P[mn]))?"":edge(X(P[mn]),Y(P[mn].p)+20,fmt(P[mn].p),W,"ext")}${ax}${rule(bot+8)}${past?K.map(k=>fin(q.l?.[k])?`<circle class="ring" cx="${f1(xq)}" cy="${f1(Y(q.l[k]))}" r="3"/>`:"").join(""):""}<circle class="pdot" cx="${f1(xq)}" cy="${f1(Y(q.p))}" r="4.5"/>${gutter(spread(items,23,12,bot),W,phone)}`,
      `Цена BTC ${kusd(price,1)}${K.filter(k=>fin(z.l?.[k])).map(k=>`; ${names[k]} ${fmt(z.l[k])}`).join("")}${fin(mark)?`; порог «дёшево» ${fmt(mark)}`:""}`);
  }
  return{score,money,x:X,inner:W};
}
// Точка ряда под указателем.
export function pick(M,w,phone,px){const W=w-(phone?GUTTER.phone:GUTTER.wide),X=span(M.pts,W);let b=0;M.pts.forEach((p,i)=>{if(Math.abs(X(p)-px)<Math.abs(X(M.pts[b])-px))b=i});return b}
// Ход балла за срок: от пустой точки к сплошной.
export function mini(series,tone,{w,h=40}={}){
  if(series.length<2)return"";const v=series.map(p=>p.v),lo=Math.min(...v),hi=Math.max(...v),m=Math.max(hi-lo,12),X=span(series,w-6),Y=a=>6+((lo+hi)/2+m/2-a)/m*(h-12),P=series.map(p=>[3+X(p),Y(p.v)]),z=P.at(-1);
  return`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path class="hist thin" d="${smooth(P)}"/><circle class="open" cx="${f1(P[0][0])}" cy="${f1(P[0][1])}" r="3"/><circle class="dot ${tone}" cx="${f1(z[0])}" cy="${f1(z[1])}" r="4"/></svg>`;
}
// Направление с первой записи; пунктир — граница, за которой оно тянет вниз.
export function direction(id,series,limit,{w,h=84}={}){
  if(series.length<2)return"";const lo=Math.min(-60,...series.map(p=>p.v))-4,hi=Math.max(28,...series.map(p=>p.v))+4,X=span(series,w),Y=v=>(hi-v)/(hi-lo)*h,z=series.at(-1);
  return`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${signed(id,series,X,Y,w,h,"thin")}<path class="zero" d="M0 ${f1(Y(0))}H${w}"/><path class="limit" d="M0 ${f1(Y(limit))}H${w}"/><circle class="dot ${toneOf(z.v)}" cx="${f1(X(z))}" cy="${f1(Y(z.v))}" r="4"/></svg>`;
}
// Ряд показателя в строке: последний месяц — цветом нынешнего балла.
export function rowLine(id,series,tone,since,{w,h=64}={}){
  if(series.length<2)return"";const v=series.map(p=>p.v),lo=Math.min(...v),hi=Math.max(...v),X=span(series,w-6),Y=a=>7+(hi===lo?.5:(hi-a)/(hi-lo))*(h-14),step=Math.max(1,Math.floor(series.length/180)),S=series.filter((_,i)=>i%step===0||i===series.length-1),P=S.map(p=>[3+X(p),Y(p.v)]),L=smooth(P),z=P.at(-1),m=3+X({t:Math.max(series[0].t,Math.min(since,series.at(-1).t))});
  return`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs>${clip(id+"a",-2,-4,m+2,h+8)}${clip(id+"b",m,-4,w-m+4,h+8)}<linearGradient id="${id}g" x1="0" x2="0" y1="0" y2="1"><stop class="g1 ${tone}"/><stop offset="1" class="g0 ${tone}"/></linearGradient></defs><path style="fill:url(#${id}g)" d="${L}L${f1(z[0])} ${h}L${f1(P[0][0])} ${h}Z"${use(id+"b")}/><path class="hist thin" d="${L}"${use(id+"a")}/><path class="cur ${tone}" d="${L}"${use(id+"b")}/><circle class="dot ${tone}" cx="${f1(z[0])}" cy="${f1(z[1])}" r="4"/></svg>`;
}
// Балл показателя на шкале −2…+2: пустая точка — месяц назад, сплошная — сейчас.
export function gauge(now,was,{w,h=24}={}){
  if(!fin(now))return"";const X=v=>9+(Math.max(-2,Math.min(2,v))+2)/4*(w-18),y=h/2,tone=toneOf(now),moved=fin(was)&&was!==now;
  return`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path class="gg" d="M9 ${y}H${f1(w-9)}"/><path class="gm" d="M${f1(X(0))} ${y-7}V${y+7}"/>${moved?`<path class="gl ${tone}" d="M${f1(X(was))} ${y}H${f1(X(now))}"/><circle class="open ${tone}" cx="${f1(X(was))}" cy="${y}" r="5"/>`:""}<circle class="dot flat ${tone}" cx="${f1(X(now))}" cy="${y}" r="7"/></svg>`;
}
// Сто исходов по ценам опционов: столбцы — шаг цены, выделен тот, где цена сейчас.
export function outcomes(D,price,{w,phone=false}={}){
  const H=180,b=H-36,B=D.bins,g=phone?3:6,bw=(w-g*(B.length-1))/B.length,mx=Math.max(...B.map(q=>q.p),1);let s="";
  B.forEach((q,i)=>{const x=i*(bw+g),h=Math.max(2,q.p/mx*(b-22)),mid=((q.lo??q.hi-D.step)+(q.hi??q.lo+D.step))/2,on=(q.lo===null||price>=q.lo)&&(q.hi===null||price<q.hi);
    s+=`<rect class="oc ${on?"on":mid>price?"up":""}" x="${f1(x)}" y="${f1(b-h)}" width="${f1(bw)}" height="${f1(h)}" rx="${f1(Math.min(5,bw/4))}"/>${q.p>=2.5?text(x+bw/2,b-h-8,num(q.p),"ext","middle"):""}${q.lo!==null&&(!phone||i%2)?text(Math.max(10,x-g/2),H-12,num(q.lo/1e3),"tick","middle"):""}`});
  return svg(w,H,s,`Шансы цены BTC ${D.title}: ${B.map(q=>`${q.lo===null?`ниже ${num(q.hi/1e3)}`:q.hi===null?`выше ${num(q.lo/1e3)}`:`${num(q.lo/1e3)}–${num(q.hi/1e3)}`} — ${num(q.p)} %`).join(", ")}`);
}

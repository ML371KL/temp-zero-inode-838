/*
 * СТРАНИЦА: раскладывает по местам то, что посчитали view.mjs, score-view.mjs и charts.mjs. Долю показывает только через общий
 * предохранитель (action-gate-v1.mjs): любой операционный отказ — пауза, и число скрыто. Сама ничего не решает и не пересчитывает.
 */
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
import { evaluateActionGateV1 } from "./action-gate-v1.mjs";
import * as V from "./view.mjs";
import * as Q from "./score-view.mjs";
import * as C from "./charts.mjs";
import { mountAi } from "./ai.mjs";

const {NB,num,sgn,pc,spc,usd,kusd,fin,sc,dayMon,dayWord,hm,ago,plural}=V,{esc,detail,returns,shareStrip}=C;
const $=id=>document.getElementById(id),PHONE=()=>innerWidth<=760,clock=()=>Date.now()-(window.__shift||0),wide=el=>Math.max(60,Math.round(el.getBoundingClientRect().width));
let SNAP=null,NET={snap:null,etag:null,okAt:0,err:null},LOG_N=6,BUSY=false,TRIED=0,PAUSE=null,X=null,ARCHIVE=null,AT=null,PLOT=null,IFS=null,EXP=0;
const OPEN=new Set();
// Отказ одного блока не роняет страницу: доля от сервера обязана остаться.
const safe=(f,d=null)=>{try{return f()}catch(e){console.error(e);return d}};
const up1=s=>s?s[0].toUpperCase()+s.slice(1):"",low1=s=>s&&!/^(ETF|BTC|MVRV)/.test(s)?s[0].toLowerCase()+s.slice(1):s||"",dot=s=>/[.!?…]$/.test(s)?s:s+".";
const link=(u,t)=>`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`,host=u=>{try{return new URL(u).hostname.replace(/^www\./,"")}catch{return"источник"}},links=a=>a.map(u=>link(u,host(u))).join(", ");
// Состояние раскрытых разделов и выбранный период помнятся на устройстве.
const UI_LS="btc21m.ui.v2",ui=()=>{try{return JSON.parse(localStorage.getItem(UI_LS)||"{}")||{}}catch{return{}}},uiSave=(k,v)=>{try{localStorage.setItem(UI_LS,JSON.stringify({...ui(),[k]:v}))}catch{}};
const more=(key,title,note,body)=>`<details class="more" data-more="${key}"${ui()["more-"+key]?" open":""}><summary>${title}${note?` <span>${note}</span>`:""}</summary>${body}</details>`,seg=(attr,list,on)=>list.map(([v,t])=>`<button type="button" data-${attr}="${v}" aria-pressed="${v===on}">${t}</button>`).join("");
let RANGE=Q.RANGES.includes(ui().range)?ui().range:"days";

/* ПОДСКАЗКА НА ГРАФИКЕ: черта прилипает к ближайшей точке, значения — текстом рядом. */
function hover(fig,chart){
  const old=fig.querySelector(".tip");if(old)old.remove();
  const tip=document.createElement("div");tip.className="tip";tip.hidden=true;fig.appendChild(tip);
  const hair=fig.querySelector(".hair"),cross=fig.querySelector(".cross"),rows=chart.rows;if(!hair||!rows.length)return;
  const show=e=>{const box=fig.getBoundingClientRect(),x=e.clientX-box.left;let b=rows[0];for(const r of rows)if(Math.abs(r.x-x)<Math.abs(b.x-x))b=r;
    if(x>rows.at(-1).x+24){hide();return}
    cross.setAttribute("x1",b.x);cross.setAttribute("x2",b.x);hair.setAttribute("visibility","visible");tip.replaceChildren();
    const h=document.createElement("b");h.textContent=b.head;tip.append(h);
    for(const[,l,v]of b.rows){const d=document.createElement("div"),s=document.createElement("span"),i=document.createElement("i");s.textContent=l;i.textContent=v;d.append(s,i);tip.append(d)}
    tip.hidden=false;const w=tip.offsetWidth;tip.style.left=Math.max(4,Math.min(box.width-w-4,b.x+14+w>box.width?b.x-w-14:b.x+14))+"px"};
  const hide=()=>{tip.hidden=true;hair.setAttribute("visibility","hidden")};
  // Пальцем подсказка остаётся после касания, чтобы её успели прочесть; гасит её касание мимо графика.
  fig.onpointermove=show;fig.onpointerdown=show;fig.onpointerleave=e=>{if(e.pointerType!=="touch")hide()};fig.hideTip=hide;
}
addEventListener("pointerdown",e=>{for(const f of document.querySelectorAll(".fig"))if(f.hideTip&&!f.contains(e.target))f.hideTip()});
const draw=(fig,build)=>{const c=safe(build);if(!c){fig.hidden=true;return}fig.hidden=false;fig.innerHTML=c.svg;hover(fig,c)};

/* СНИМОК перечитывается по таймеру и при возврате на вкладку. */
async function refresh(){
  if(SNAP)render(false); // сперва часы: вкладка могла проспать, и предохранитель обязан сработать до ответа сети
  if(BUSY||Date.now()-TRIED<2e4)return;BUSY=true;TRIED=Date.now();
  const first=window.__first;window.__first=null;
  try{NET=await V.pullSnapshot(NET,(u,o)=>first||fetch(u,o),clock)}finally{BUSY=false}
  if(NET.snap){SNAP=NET.snap;render(NET.changed)}
  else{$("strategy").className="card off";$("strategy").innerHTML=`<div class="hd1"><span>Доля биткоина</span></div><b>—</b><p>Снимок недоступен</p><p>${esc(NET.err||"")}. Повторю через пять минут.</p>`;$("score").innerHTML='<span class="lbl">Балл рынка</span><b class="num off">—</b><h1>Данных пока нет</h1>';$("updated").textContent="нет связи"}
}
// Архив до 19.07.2026 неизменяем и нужен только длинным периодам: загружается один раз, без него остаётся график по дням.
async function archive(){try{const r=await fetch(window.__archive||"./market-archive-v1.json"),a=r.ok?await r.json():null;if(Q.archiveOk(a)){ARCHIVE=a;if(SNAP)safe(renderPlot)}}catch(e){console.error(e)}}
function render(full=true){
  const now=clock(),S=SNAP;document.body.classList.remove("loading");
  $("uiVersion").textContent=`версия ${SNAP.version||"?"}`;
  const F=safe(()=>V.failureOf(S));$("override").hidden=!S.override;$("override").innerHTML=S.override?`<div class="wrap"><b>${esc(F?.title||"Сбой на рынке")}</b>${F?`: ${esc(F.cause)}`:""}</div>`:"";
  $("demoBanner").hidden=!S.mock&&!window.__demo;$("demoBanner").innerHTML=`<div class="wrap">${esc(window.__demo||"Пробный снимок: числа ненастоящие.")}</div>`;
  const pause=PAUSE=renderStrategy(now),stale=!!pause?.stale;
  document.body.classList.toggle("paused",!!pause);document.body.classList.toggle("aged",stale);
  const D=safe(()=>V.dataOf(S,now));$("updated").innerHTML=`${stale||S.override||NET.err?'<i class="led bad"></i>':""}${esc(ago(S.generated_at,now))}${NET.err?", нет связи":D?.word&&innerWidth>1020?`, ${esc(D.word)}`:""}`;
  if(!full)return;
  X=safe(()=>Q.scoreOf(S));IFS=null;
  for(const f of [renderPrice,renderScore,()=>renderHint(pause),renderGo,renderPlot,()=>renderWhy(now,pause),renderBlocks,renderMeaning,()=>renderChange(now,pause),renderSignals,renderMonitoring,()=>renderLog(now),()=>renderAhead(now),()=>renderSources(now)])safe(f);
  const tact=V.tactOf(S);$("foot").textContent=`Снимок обновляется${tact?` каждые ${tact} ${plural(tact,"минуту","минуты","минут")}`:""}, время — ${V.tzLabel()}`;
}
function renderPrice(){$("price").textContent=fin(SNAP.price)?usd(SNAP.price):"";$("moves").textContent=V.movesOf(SNAP).slice(0,1).map(m=>spc(m.pct,1)+" "+m.label).join("")}
/* РЕШЕНИЕ — карточка. Браузер показывает готовое решение сервера. Когда нужно продавать, карточка меняет цвет. */
function renderStrategy(now){
  const D=SNAP.decision||{},el=$("strategy"),staleLimit=MODEL_POLICY_V1.forward_monitoring.operational_pause.snapshot_stale_hours,eye='<div class="hd1"><span>Доля биткоина от вашего лимита</span></div>';
  const gate=evaluateActionGateV1({generatedAt:SNAP.generated_at,now,staleLimitHours:staleLimit,decision:SNAP.decision,operationalStatus:SNAP.monitoring?.health?.operational_status});
  if(!gate.actionable){const p=safe(()=>V.pauseOf(SNAP,gate,NET,now,staleLimit))||{title:"Доля скрыта",text:""};
    el.className="card off";el.innerHTML=`${eye}<b>—</b><p>${esc(p.title)}</p><p>${esc(p.text)}</p>${p.tab?'<button class="btn" data-act="reload" type="button">Перечитать</button>':""}`;
    $("plan").hidden=true;document.title="Доля скрыта — Bitcoin";return p}
  const target=Number.isFinite(D.target_pct)?D.target_pct:null,A=safe(()=>V.actionOf(SNAP,now))||{kind:"hold",title:"Держать",text:"",note:null},FX=V.fixOf(SNAP),idle=A.text==="Ничего делать не нужно";
  // Метка — что делать сегодня: у докупки это её очередная часть.
  const part=A.plan?.parts.findIndex(p=>p.state==="now"),soon=A.plan?.parts.find(p=>p.state==="next");
  const tag={buy:part>=0?`Сейчас — ${part+1}-я часть`:soon?`Начать ${V.dayTime(soon.at,now)}`:"Нужно докупить",cut:"Нужно продать",exit:target===0&&!idle?"Нужно выйти":null,wait:"Подождать"}[A.kind];
  const lead=(D.binding_overlays||[]).length||SNAP.regime?.strategic==="emergency"?safe(()=>V.leadOf(SNAP,now),""):"",note=[A.note,FX.at&&SNAP.regime?.strategic!=="emergency"?`следующее решение ${V.dayTime(FX.at,now)}`:null].filter(Boolean).join(", ");
  el.className=`card${tag&&["cut","exit"].includes(A.kind)?` act-${A.kind}`:""}`;
  el.innerHTML=`${eye}<b>${target===null?"—":pc(target)}</b>${tag?`<em class="tag">${esc(tag)}</em>`:""}<p>${esc(idle?A.title+", "+low1(A.text):A.title)}</p>${!idle&&A.text?`<p>${esc(A.text)}</p>`:""}${lead?`<p>${esc(lead)}</p>`:""}<span class="sm">${esc(up1(note))}</span>`;
  $("plan").hidden=!A.plan;$("plan").innerHTML=A.plan?A.plan.parts.map((p,i)=>`<li class="${p.state==="next"?"next1":p.state}"><b>${i+1}-я часть, ${sgn(A.plan.each,A.plan.each%1?1:0)}${NB}%</b>${p.state==="now"?"можно сейчас":p.state==="done"?"срок прошёл":esc(V.dayTime(p.at,now))}</li>`).join(""):"";
  document.title=`${pc(target)} — ${A.title}. Bitcoin`;
  return null}
/* БАЛЛ РЫНКА и куда он идёт */
function renderScore(){
  const H=Q.headOf(X),M=V.moodOf(SNAP);
  $("score").innerHTML=H?`<span class="lbl">Балл рынка${X.live?"":`, ${esc(V.dateWord(new Date(X.now.t).toISOString().slice(0,10)))}`}</span><b class="num">${sgn(H.score)}</b><h1>${esc(H.title)}</h1><p>${esc(H.text)}</p>`:`<span class="lbl">Балл рынка</span><b class="num off">—</b><h1>${esc(M?.word||"Балла в снимке нет")}</h1><p>Баллы показателей сейчас недоступны, доля от этого не меняется.</p>`;
}
function renderHint(pause){
  const T=V.tacticalOf(SNAP,pause?null:V.actionOf(SNAP,clock())),loud=!pause&&!SNAP.override&&!["balanced","spot_led"].includes(SNAP.regime?.tactical);
  $("hint").hidden=!loud;$("hint").innerHTML=loud?`<i></i><b>${esc(T.title)}.</b> ${esc(T.text)}`:"";
}
function renderGo(){
  const G=Q.goOf(X),el=$("go");el.hidden=!G||!G.terms.length;if(el.hidden)return;const P=G.past,tone=C.toneOf(X.now.s);
  el.innerHTML=G.terms.map(q=>`<div><span>${esc(q.title)}</span><div class="q"><b>${sgn(q.d)}</b><span data-mini="${q.k}"></span></div><span>${esc(q.word)}, было ${num(q.was)}</span></div>`).join("")+(P?`<div><span>Чем такое улучшение кончалось раньше</span><div class="split"><i style="flex:${P.fell}"></i><i style="flex:${P.crossed}"></i></div><span><b>${P.fell} раз из ${P.total}</b> балл снова пошёл вниз, ${P.crossed} ${plural(P.crossed,"раз","раза","раз")} поднялся выше нуля</span></div>`:"");
  for(const e of el.querySelectorAll("[data-mini]"))e.innerHTML=C.mini(G.terms.find(q=>q.k===+e.dataset.mini).line,tone,{w:wide(e)});
}
/* ГЛАВНЫЙ ГРАФИК: балл и цена на одной оси; числа справа показывают выбранный день */
function renderPlot(){
  const can=!!ARCHIVE,range=can?RANGE:"days",M=PLOT=Q.plotOf(X,ARCHIVE,range);$("plot-sec").hidden=!M||!fin(SNAP.price);if($("plot-sec").hidden)return;AT=null;
  $("range").hidden=!can;$("range").innerHTML=seg("range",[["days",M.title],["four",`4${NB}года`],["all",`С${NB}${ARCHIVE?.from.slice(0,4)}`]],M.range);
  // На паузе доли не видно нигде: ни в пояснении к уровням, ни в подписи порога.
  $("cap2").textContent=Q.priceSense(SNAP,X,!PAUSE);drawPlot();
  const N=Q.linesOf(SNAP,!PAUSE).names,key=[["price","цена"],["ln-w",N.w],["ln-d",N.d],["ln-c",N.c],["ln-m",N.m]];$("leg").innerHTML=key.map(([c,n])=>`<span><svg viewBox="0 0 22 8"><path class="${c}" d="M1 4H21"/></svg>${esc(n)}</span>`).join("");
}
function drawPlot(){
  const M=PLOT;if(!M)return;const L=Q.linesOf(SNAP,!PAUSE),G=C.plot(M,{w:wide($("plot")),phone:PHONE(),at:AT,names:L.names,mark:L.mark,price:SNAP.price}),q=AT===null||AT>=M.pts.length-1?null:M.pts[AT],share=q&&q.t>=M.first?Q.shareOn(SNAP,q.t+12*6e4):null;
  $("gScore").innerHTML=G.score;$("gMoney").innerHTML=G.money;const d=q&&new Date(q.t);
  $("cap").innerHTML=q?`<b>${M.weekly?`${esc(Q.axisMonth(q.t))}${NB}${d.getUTCFullYear()}`:esc(V.dateWord(d.toISOString().slice(0,10)))}</b>${share===null||PAUSE?"":`, доля по правилам была <b>${pc(share)}</b>`}`:M.weekly?`Балл по неделям. До ${esc(V.dateWord(new Date(M.first).toISOString().slice(0,10)))} 2026${NB}года — расчёт по архиву нынешними правилами`:"Балл по дням. Ниже нуля условия против роста, выше — за рост";
}
{const el=$("plot"),go=e=>{if(!PLOT)return;const i=C.pick(PLOT,wide(el),PHONE(),e.clientX-el.getBoundingClientRect().left);if(i!==AT){AT=i;safe(drawPlot)}},off=()=>{if(AT!==null){AT=null;safe(drawPlot)}};
  el.addEventListener("pointermove",go);el.addEventListener("pointerdown",go);el.addEventListener("pointerleave",e=>{if(e.pointerType!=="touch")off()});addEventListener("pointerdown",e=>{if(!el.contains(e.target))off()})}
/* НАПРАВЛЕНИЯ и из чего получилась доля */
function renderWhy(now,pause){
  const D=Q.dirsOf(SNAP,X),R=pause?null:V.reasonOf(SNAP,now),chain=pause?[]:V.chainOf(SNAP,now),el=$("why"),lim=V.RB.adverse_max;el.hidden=!D.length&&!chain.length&&!pause;
  el.innerHTML=(D.length?`<h2>${esc(Q.dirsTitle(D))}</h2><p class="lead">Из них складывается балл. Цветом выделено, что действует сейчас, серым — история. Пунктир — граница ${num(lim)}: на ней и ниже направление тянет вниз.</p><div class="dirs">${D.map(d=>`<div><h3>${esc(d.name)}</h3><div class="v"><b>${num(d.v)}</b><span>${d.d===null?"":Math.abs(d.d)<3?"как месяц назад":`${d.d>0?"↑":"↓"} было ${num(d.was)}`}</span></div><div data-dir="${d.id}"></div><p><b class="${d.band==="adverse"?"neg-t":d.band==="supportive"?"pos-t":""}">${esc(d.text[0])}</b> ${esc(d.text[1])}${d.missing.length?` Нет данных: ${esc(d.missing.join(", "))}.`:""}</p></div>`).join("")}</div>`:"")
    +(chain.length>1||R?.note?`<ul class="chain">${chain.length>1?`<li><div><b>${esc(R.title)}</b></div><i>${pc(SNAP.decision.target_pct)}</i></li>${chain.map(c=>`<li><div>${esc(c.name)}${c.text?`<span>${esc(c.text)}</span>`:""}</div><i>${esc(c.value)}</i></li>`).join("")}`:""}</ul>${R?.note?`<p class="fine">${esc(R.note)}</p>`:""}`:"");
  for(const e of el.querySelectorAll("[data-dir]"))e.innerHTML=C.direction("d"+e.dataset.dir,D.find(d=>d.id===e.dataset.dir).line,lim,{w:wide(e)});
}
/* ПОКАЗАТЕЛИ */
const told=m=>m.value+(m.fact?(/\.$/.test(m.value)?" ":". ")+up1(m.fact):"");
const CARDS=new Map(),toneRow=m=>m.vote&&fin(m.score)?C.toneOf(m.score):"nil";
function rowHtml(m){
  const r=Q.familyRow(X,m.id),out=m.rule?.why?"в балле не участвует":!m.vote?"справочный":m.strategic===null?"на долю не влияет":null,moved=r?.d,own=r?.text??told(m);CARDS.set(m.id,m);
  return`<details class="row" data-id="${esc(m.id)}"><summary><span><span class="nm">${esc(m.name)}${m.stale?"<small>запаздывает</small>":""}</span><span class="vl">${esc(dot(own))}</span></span><span class="sp" data-sp="${esc(m.id)}"></span><span class="gau"${m.vote?` data-gau="${esc(m.id)}"`:""}></span><span class="sc"><b>${m.vote&&fin(m.score)?sc(m.score):"—"}</b>${out?`<span>${out}</span>`:r?.word?`<span${moved?' class="mv"':""}>${moved?(moved>0?"↑ ":"↓ "):""}${esc(r.word)}</span>`:""}</span></summary><div class="dt"></div></details>`;
}
function paintRows(box){
  const from=X?.days[0]?.t??0,month=Date.parse(SNAP.generated_at)-30*864e5;
  for(const e of box.querySelectorAll("[data-sp]")){const m=CARDS.get(e.dataset.sp),w=wide(e),near=m.series.filter(p=>p.t>=from);if(w<62)continue;e.innerHTML=C.rowLine("r"+m.id,near.length>5?near:m.series,toneRow(m),month,{w})}
  for(const e of box.querySelectorAll("[data-gau]")){const m=CARDS.get(e.dataset.gau),w=wide(e);if(w<62)continue;e.innerHTML=C.gauge(m.score,Q.familyRow(X,m.id)?.was??null,{w})}
}
function renderBlocks(){
  CARDS.clear();const G=V.marketOf(SNAP),mine=m=>!!Q.familyOf(m.id)||m.id==="exchange_supply",main=G.map(g=>({...g,rows:g.main.filter(mine)})).filter(g=>g.rows.length),rest=G.map(g=>({...g,rows:[...g.main.filter(m=>!mine(m)),...g.rest]})).filter(g=>g.rows.length),n=rest.reduce((a,g)=>a+g.rows.length,0);
  const group=(g,score)=>`<section class="grp"><div class="gh"><h3>${esc(g.title)}</h3>${score?`<span>${esc(V.ZONE[g.band]??"")}</span><span class="n">${num(g.score)}</span>`:g.tactical!==null&&g.score===null?`<span>влияет только на ближайшие дни</span><span class="n">${num(g.tactical)}</span>`:""}</div>${g.rows.map(rowHtml).join("")}</section>`;
  $("rowsTitle").textContent=Q.rowsTitle(X);
  $("blocks").innerHTML=`<div class="hd-r"><span>Показатель</span><span>${X?`${esc(PLOT?.range==="days"?PLOT.title:"С июля")}, последний месяц выделен`:"Последний месяц выделен"}</span><span><i>против роста</i><i>за рост</i></span><span>Балл</span></div>${main.map(g=>group(g,true)).join("")}${n?more("rest",`Ещё ${n} ${plural(n,"показатель","показателя","показателей")}`,"ближайшие дни и справочные, на долю не влияют",`<div>${rest.map(g=>group(g,false)).join("")}</div>`):""}`;
  paintRows($("blocks"));
  for(const d of document.querySelectorAll("#blocks .row"))if(OPEN.has(d.dataset.id)){d.open=true;fillRow(d)}
}
function fillRow(d){
  const m=CARDS.get(d.dataset.id),box=d.querySelector(".dt");if(!m||box.childElementCount)return;
  const say=[m.strategic===null?null:`${sgn(m.strategic)} п. к${NB}направлению`,m.tactical===null?null:`${sgn(m.tactical)} п. к${NB}ближайшим дням`].filter(Boolean),now=told(m);
  box.innerHTML=`<div>${m.series.length?`<div class="cap2x">${esc(up1(m.unit||m.name))}</div><figure class="fig"></figure>`:'<p class="q">Истории у этого показателя нет: он живёт минутами.</p>'}</div><div><p>${esc(up1(m.what))}.</p><p>${esc(dot(now))}</p>${m.vote?`<p>Балл ${sc(m.score)}: ${esc(V.scoreWord(m.score))}.${say.length?` Вклад: ${say.join(", ")}.`:""}${m.rule?.why?` ${esc(up1(m.rule.why))}.`:""}</p>`:'<p>Справочный: в расчёт доли не входит.</p>'}${m.warn.map(x=>`<p>${esc(x)}.</p>`).join("")}${m.note?`<p class="q">${esc(m.note)}</p>`:""}<p class="q">Наблюдение ${esc(ago(m.at,clock()))}. ${links(m.url)}</p></div>`;
  const f=box.querySelector(".fig");if(f)draw(f,()=>detail(m,{w:wide(f),phone:PHONE()}));
}
/* ЧТО ЭТО ЗНАЧИТ ДЛЯ ЦЕНЫ: как бывало при таком балле, чего ждут опционы, уровни и прошлые случаи */
function renderMeaning(){
  const R=Q.levelRows(X),tone=C.toneOf(X?.now.s);
  $("levels90").innerHTML=`<h3 class="hh">Как часто цена росла за ${num(R.days)} дней</h3><div class="hs">${R.rows.map(r=>`<span class="${r.on?"on":""}">${esc(r.name)}</span><i class="${r.on?`on ${tone}`:""}" style="width:${r.up}%"></i><span class="${r.on?"on":""}">${pc(r.up)}</span>`).join("")}</div><p class="nt">Слева балл рынка${X?", выделен нынешний":""}. Дни с ${esc(R.since)} по ${esc(R.until)}, в среднем цена росла в ${pc(R.all)} случаев. Отдельных эпизодов мало, от ${R.min} до ${R.max} на строку.</p>`;
  renderDist();const H=V.outlookOf(SNAP),lv=V.levelsOf(SNAP),past=pastHtml(H?.history);
  const table=lv.length?`<table class="lvt"><thead><tr><th>Уровень</th><th>тыс.${NB}$</th><th>Что меняет</th></tr></thead><tbody>${lv.map(l=>`<tr><td>${esc(l.name)}</td><td><b>${num(l.usd/1e3,1)}</b></td><td>${esc(up1(l.text))}</td></tr>`).join("")}</tbody></table>`:"";
  $("odds").innerHTML=(table?more("levels","Уровни цены","что меняет каждый",`<div>${table}</div>`):"")+(H?more("odds","Вероятности по уровням","из цен опционов",`<div id="oddsBox"></div>`):"")+(past?more("past","Что бывало после таких дней","каждый случай отдельно",`<div>${past}</div>`):"");
  safe(renderOdds);
}
function renderDist(){
  const D=Q.distOf(SNAP),el=$("dist"),O=V.outlookOf(SNAP);el.hidden=!D.length&&!O?.empty;if(!D.length){el.innerHTML=O?.empty?`<h3 class="hh">Цена, которую ждут опционы</h3><p class="nt">${esc(up1(O.empty))}</p>`:"";return}
  EXP=Math.min(EXP,D.length-1);const d=D[EXP];el.innerHTML=`<div class="hh"><h3>Цена, которую ждут опционы</h3>${D.length>1?`<div class="seg" role="group" aria-label="Срок">${seg("exp",D.map((q,i)=>[i,esc(q.title)]),EXP)}</div>`:""}</div><div id="distFig"></div><p class="nt">${esc(Q.distNote(d,SNAP.price))}</p>`;
  $("distFig").innerHTML=C.outcomes(d,SNAP.price,{w:wide($("distFig")),phone:PHONE()});
}
function renderOdds(){
  const O=V.outlookOf(SNAP),el=document.getElementById("oddsBox"),head="";if(!O||!el)return;
  if(O.empty){el.innerHTML=head+`<p class="cap">${esc(up1(O.empty))}</p>`;return}
  const res=O.levels.some(l=>l.result!==null),nowRow=`<tr class="sep"><td>сейчас ${num(O.price/1e3,1)}</td>${O.ranges.map(()=>"<td></td>").join("")}${res?"<td>0</td>":""}</tr>`,row=l=>`<tr><td>${l.side==="above"?"выше":"ниже"} ${num(l.usd/1e3)}</td>${l.cells.map(c=>{const d=c?O.changes==="week"?c.week:c.day:null;return`<td>${c?`<b>${num(c.p)}${NB}%</b>${O.changes?`<small>${d===null?"":sgn(d,Math.abs(d)<9.5?1:0)}</small>`:""}`:"—"}</td>`}).join("")}${res?`<td>${l.result===null?"—":spc(l.result)}</td>`:""}</tr>`;
  const upr=O.levels.filter(l=>l.side==="above"),dn=O.levels.filter(l=>l.side!=="above");
  el.innerHTML=head+`<p class="cap">Вероятности из цен опционов${O.changes?`, мелко — изменение за ${O.changes==="week"?"неделю":"сутки"}`:""}</p><table><thead><tr><th>BTC, тыс.${NB}$</th>${O.ranges.map(r=>`<th>${esc(r.title)}</th>`).join("")}${res?`<th>итог, %${NB}лимита</th>`:""}</tr></thead><tbody>${upr.map(row).join("")}${nowRow}${dn.map(row).join("")}</tbody></table>`;
}
const PER={30:"через месяц",90:"через квартал",180:"через полгода",365:"через год"};
function pastHtml(H){
  return!H?"":`<p class="cap" style="margin-bottom:12px">Цена ${esc(H.label)}${H.ratio?`, сейчас ${num(H.ratio*100)}${NB}% от неё`:""}. С${NB}${esc(H.since)} года — ${num(H.days)}${NB}${plural(H.days,"день","дня","дней")}</p><table style="max-width:560px"><thead><tr><th>Срок</th><th>обычно</th><th>дней с ростом</th></tr></thead><tbody>${H.rows.map(r=>`<tr><td>${PER[r.after]||`${num(r.after)} дн.`}</td><td><b>${spc(r.median)}</b></td><td>${num(r.up)}${NB}%</td></tr>`).join("")}</tbody></table>${H.episodes.length?`<p class="cap" style="margin:26px 0 12px">Каждый такой случай: изменение цены от входа, %</p><div class="scroll"><table class="ep"><thead><tr><th>Вход</th><th>30 дней</th><th>90</th><th>180</th><th>год</th><th>худшее</th></tr></thead><tbody>${H.episodes.map(e=>`<tr><td>${esc(V.ruDate(e.day))}<small>${num(e.price_usd)}${NB}$</small></td>${e.after.map(a=>`<td>${a==null?"идёт":a>=900?`×${num(1+a/100)}`:sgn(a)}</td>`).join("")}<td>${num(e.worst)}</td></tr>`).join("")}</tbody></table></div>`:""}`;
}
/* ЧТО ИЗМЕНИТ ДОЛЮ: что будет дальше, переключатели и условия */
const IF_ROWS=[["macro","Мировые условия",["тянут вниз","нейтральны","помогают"]],["demand","Спрос",["тянет вниз","нейтрально","помогает"]],["cycle","Цикл и сеть",["тянет вниз","нейтрально","помогает"]],["val","Оценка",["дёшево","обычно","дорого"]]];
function renderIf(){
  const own=Q.whatIfNow(SNAP),st=IFS??own,box=$("sim");if(!box)return;const t=SNAP.decision.target_pct,r=Q.whatIf(st),same=Object.keys(own).every(k=>own[k]===st[k]),base=Q.whatIf(own).pct;
  $("simRows").innerHTML=IF_ROWS.map(([k,name,words])=>`<div class="sw"><span>${esc(name)}</span><div class="seg" role="group" aria-label="${esc(name)}">${seg(`if="${k}" data-to`,(k==="val"?Q.VALS:Q.ZONES).map((z,i)=>[z,words[i]]),st[k])}</div></div>`).join("");
  const text=same?(base===t?r.text:safe(()=>V.leadOf(SNAP,clock()),"")||r.text):r.text+(r.pct>t?(r.floor?" Вступит в ближайшее решение.":" Нужны два таких дня подряд."):r.pct<t?" Вступит в ближайшее решение.":" Доля не изменится.");
  $("simCard").innerHTML=`<div class="hd1"><span>${same?"Доля сейчас":"Доля станет"}</span></div><b>${pc(same?t:r.pct)}</b><p>${esc(text)}</p>`;$("simBack").style.visibility=same?"hidden":"visible";
}
function renderChange(now,pause){
  const rows=pause?[]:V.stepsOf(SNAP,now),strong=rows.filter(r=>!r.weak),weak=rows.filter(r=>r.weak),facts=pause?[]:V.heroFacts(SNAP,now).filter(f=>["Что дальше","Риск при вашей доле"].includes(f.label)),can=!pause&&!!Q.whatIfNow(SNAP);
  const row=r=>`<div class="step"><div><b>${esc(r.title)}</b>${r.when?`<span class="when">${esc(up1(r.when))}</span>`:""}${r.text?`<span>${esc(r.text)}</span>`:""}${r.checks?`<ul class="chk">${r.checks.map(c=>`<li class="${c.ok?"ok":""}">${esc(c.label)}: ${c.score===null?"нет данных":c.ok?"да":"нет"}</li>`).join("")}</ul>`:""}</div><i>${fin(r.pct)?`${r.dir==="up"?"↑":r.dir==="dn"?"↓":""}${NB}${pc(r.pct)}`:""}${r.more?"<small>или ниже</small>":""}</i></div>`;
  $("change").innerHTML=`<h2>Что изменит долю</h2>${pause?`<p class="lead">${esc(dot(pause.text||"Доля скрыта"))} Условия вернутся вместе с долей.</p>`:""}${facts.length?`<div class="facts">${facts.map(f=>`<div><h3>${esc(f.label)}</h3><b>${esc(f.title)}</b><p>${esc(f.text)}</p></div>`).join("")}</div>`:""}${strong.length?`<div class="steps">${strong.map(row).join("")}</div>`:""}${weak.length?more("weak","Маловероятно",esc(weak.map(r=>fin(r.pct)?`доля ${pc(r.pct)}`:r.title).join(", ")),`<div>${weak.map(row).join("")}</div>`):""}${can?`<div class="sim" id="sim"><div><h3>Переключите условия и посмотрите, какую долю дадут правила</h3><div id="simRows" style="margin-top:12px"></div><button type="button" class="rst" id="simBack" data-act="if-reset">Вернуть как сейчас</button></div><div class="card" id="simCard"></div></div>`:""}${more("exec","Как менять","частями или сразу",`<p class="fine" style="margin-top:0">${esc(V.executionSentence(SNAP.monitoring?.assumptions?.tranched_execution))}</p>`)}`;
  if(can)safe(renderIf);
}
function renderAhead(now){
  const all=V.eventsOf(SNAP,now),el=$("ahead"),item=e=>`<li><b>${esc(e.day)}${e.time?` <span>${esc(e.time)}</span>`:""}</b>${e.url?link(e.url,e.title):esc(e.title)}</li>`,list=a=>`<ol class="ahead">${a.map(item).join("")}</ol>`,rest=all.slice(4);
  el.hidden=!all.length;el.innerHTML=all.length?`<h2>Ближайшие события</h2><p class="lead">Дни, вокруг которых цена ходит сильнее</p>${list(all.slice(0,4))}${rest.length?`<div style="margin-top:26px">${more("ahead",`Ещё ${rest.length} ${plural(rest.length,"событие","события","событий")}`,"",list(rest))}</div>`:""}`:"";
}
/* БЛИЖАЙШИЕ ДНИ И СИГНАЛЫ */
function renderSignals(){
  const A=safe(()=>V.actionOf(SNAP,clock())),T=V.tacticalOf(SNAP,A),X=v=>Math.max(0,Math.min(100,(v+60)/1.2));
  const ga=V.tactRows(SNAP).map(r=>`<div class="ga"><span>${esc(r.label)}</span><b class="n">${sgn(r.v)}</b><span class="track"><s class="${r.zone[2]}" style="left:${X(r.zone[0])}%;right:${100-X(r.zone[1])}%"></s>${r.v===null?"":`<u class="${r.state}" style="left:${X(r.v)}%"></u>`}</span><small>${esc(up1(r.note))}</small></div>`).join("");
  const sig=V.detView(SNAP).map(d=>`<details class="sig ${esc(d.state)}"><summary><em>${esc(d.name)}</em><span class="w">${esc(d.word)}</span><span class="n">${esc(d.count)}</span></summary><p>${esc(up1(d.role))}.</p>${d.logic?`<p>${esc(d.logic)}</p>`:""}${d.inputs?`<p>Сейчас: ${esc(dot(d.inputs))}</p>`:""}</details>`).join("");
  $("signals").innerHTML=`<h2>Ближайшие дни: ${esc(low1(T.title))}</h2><p class="lead">${esc(T.text)}</p><div class="gauges">${ga}</div><h3>Сигналы</h3><p class="cap" style="margin:2px 0 14px">Редкие события, которые меняют картину сразу</p><div>${sig}</div>`;
}
/* РЕЗУЛЬТАТ */
function renderMonitoring(){
  const el=$("monitoring"),mon=SNAP.monitoring;if(!mon){el.innerHTML='<h2>Что дали правила</h2><p class="lead">Журнал результата ещё не создан.</p>';return}
  const R=V.resultOf(SNAP),m=V.monitorModel(SNAP),p1=(v,d=1)=>v==null||!fin(Number(v))?"—":pc(Number(v),d),row=r=>`<tr><td>${esc(r.label)}</td><td><b>${fin(r.p.net_return_pct)?spc(r.p.net_return_pct,1):"—"}</b></td><td>${p1(r.p.max_drawdown_pct)}</td><td>${p1(r.p.current_target_pct,0)}</td><td>${p1(r.p.annualized_volatility_pct,0)}</td><td>${esc(r.sharpe??"—")}</td><td>${p1(r.p.turnover_pct,0)}</td><td>${p1(r.p.transaction_cost_pct,2)}</td><td>${r.gap?`${sgn(r.gap.pp,1)}${fin(r.gap.days)?`<small>${num(r.gap.days)}${NB}дн.</small>`:""}`:"—"}</td></tr>`,th=`<thead><tr><th>Линия</th><th>Доход</th><th>Худшая просадка</th><th>Доля сейчас</th><th>Волатильность в${NB}год</th><th>Sharpe${m.se?` (±${m.se})`:""}</th><th>Оборот</th><th>Издержки</th><th>К правилам, п.п.</th></tr></thead>`,count=m.rest.reduce((a,g)=>a+g.rows.length,0);
  const best=R.rows.find(r=>r.id==="policy"),btc=R.rows.find(r=>r.id==="btc"),labels={policy:"правила панели",btc:"держать BTC",half:"постоянные 50 %"},key=(r,t,c)=>r?`<div><b class="${c}">${spc(r.pct,1)}</b><span>${t}${fin(r.drawdown)?`, худшая просадка ${pc(r.drawdown)}`:""}</span></div>`:"";
  const when=`${R.period?up1(R.period):R.from?`С ${dayWord(R.from)}`:""}${!R.period&&fin(m.days)?`, ${num(m.days)}${NB}${plural(m.days,"день","дня","дней")}`:""}`;
  el.innerHTML=`<h2>${esc(best&&btc?Q.resultTitle(best.pct,btc.pct):"Что дали правила")}</h2><p class="lead">${when?when+". ":""}${m.split?`Разница ${sgn(m.split.gap,1)}${NB}п.п.: ${sgn(m.split.level,1)} — доля была меньше, ${sgn(m.split.timing,1)} — выбор момента${m.split.costs===null?"":`, ${sgn(m.split.costs,1)} — издержки`}.`:""}</p>
    <div class="res">${R.nav.length?'<figure class="fig" id="nav"></figure>':"<div></div>"}<div class="k">${key(best,"по правилам",best?.pct<0?"neg-t":"pos-t")}${key(btc,"весь лимит в биткоине","")}</div></div>
    ${more("lines","Все линии",`${count?`ещё ${count}: `:""}ориентиры, кандидаты, издержки, оборот`,`<div class="scroll"><table class="rest">${th}<tbody>${m.main.map(row).join("")}${m.rest.map(g=>`<tr class="sep"><td colspan="9">${esc(g.title)}</td></tr>${g.rows.map(row).join("")}`).join("")}</tbody></table></div>
    <p class="fine">Состояние: ${esc(m.status)}.${fin(m.next)?` Следующая проверка — день ${m.next}.`:""}${m.inv?` К порогам расследования (с ${m.inv.fromDay}-го дня): отставание от постоянных 50 % ${num(m.inv.ret,1)} п.п. при пороге ${num(m.inv.retLimit)}, разрыв Sharpe с лучшим ориентиром ${num(m.inv.sharpe,1)} при пороге ${num(m.inv.sharpeLimit,2)}.`:""}${m.revisions?` Пересмотры данных: ${esc(m.revisions)}.`:""}${m.corrections.map(x=>` Поправка: ${esc(x)}.`).join("")}</p>`)}`;
  const f=el.querySelector("#nav");if(f)draw(f,()=>returns(R.nav,{w:wide(f),phone:PHONE(),labels,bare:true}));
}
/* ЖУРНАЛ СМЕН ДОЛИ */
function renderLog(now=clock()){
  const log=V.changeLog(SNAP).reverse(),life=V.lifeOf(SNAP),more=log.length-LOG_N,mon=SNAP.monitoring||{};
  $("logSum").textContent=log.length?`${fin(mon.target_changes)?mon.target_changes:log.length} ${plural(fin(mon.target_changes)?mon.target_changes:log.length,"смена","смены","смен")}${fin(mon.days_elapsed)?` за ${num(mon.days_elapsed)} ${plural(mon.days_elapsed,"день","дня","дней")}`:""}${life?`, обычно доля живёт ${life}`:""}`:"";
  const M=V.timelineOf(SNAP,now),st=$("strip");st.hidden=!(M?.share.length>1);if(!st.hidden&&st.clientWidth>60)draw(st,()=>shareStrip(M,{w:st.clientWidth,phone:PHONE()}));
  $("changeLog").innerHTML=log.length?`<div class="lh"><span>Когда</span><span>Доля, %</span><span>BTC, $</span><span>Прожила</span><span>Почему</span></div>${log.slice(0,LOG_N).map(x=>`<details><summary><span>${dayMon(x.t)} <span class="q">${hm(x.t)}</span></span><span>${num(x.from)} → <b>${num(x.to)}</b></span><span>${x.price===null?"—":num(Math.round(x.price))}</span><span class="q">${x.life==null?"действует":V.span(x.life)}</span><span>${esc(x.cause||"—")}${x.gate?", решение было на паузе":""}</span></summary><p>${esc(x.detail?up1(x.detail)+".":"Подробностей в журнале нет.")}</p></details>`).join("")}${more>0?`<button class="btn" data-act="more" type="button">Ещё ${Math.min(10,more)}</button>`:""}`:'<p class="q">Доля ещё не менялась.</p>';
}
/* ДАННЫЕ */
const SRC_WORD={ok:"работает",partial:"частично",stale:"устарел",fail:"не отвечает",mock:"пробный"};
function renderSources(now=clock()){
  const D=V.dataOf(SNAP,now),el=$("data"),more=D.items.flatMap(x=>x.more),when=s=>`наблюдение ${esc(ago(s.observed,now))}, загружено ${esc(ago(s.fetched,now))}`,src=s=>`<div><b><i class="led ${s.state==="ok"?"":s.state==="fail"?"bad":"warn"}"></i>${esc(s.id)}</b> <span class="q">${SRC_WORD[s.state]}</span><p>${when(s)}${s.error&&!s.legs.length?`. ${esc(s.error)}`:""}</p>${s.legs.length?`<p>${s.legs.map(l=>`${esc(l.name)}: ${l.ok?"работает":`не отвечает${l.error?` (${esc(l.error)})`:""}`}`).join("; ")}</p>`:""}<p>${links(s.urls)}</p></div>`;
  el.innerHTML=`<h2>Можно ли верить данным</h2><p class="lead">${esc(D.answer)} ${D.live} из ${D.total} ${plural(D.total,"источника","источников","источников")} отвечают, снимок ${esc(D.age)}.</p>${D.items.length?`<ul class="warnl">${D.items.map(x=>`<li>${esc(x.text)}.</li>`).join("")}</ul>`:""}${more.length?`<details class="more" data-more="notes"${ui()["more-notes"]?" open":""}><summary>Подробности оговорок</summary>${more.map(x=>`<p class="fine">${esc(x)}.</p>`).join("")}</details>`:""}<details class="more" data-more="sources"${ui()["more-sources"]?" open":""}><summary>Все источники${D.bad.length?` <span>с замечаниями: ${D.bad.length}</span>`:""}</summary>${D.coverage.length?`<p class="fine" style="margin:0 0 14px">Полнота данных: ${D.coverage.map(c=>`${esc(c.label)} ${c.pct}${NB}%`).join(", ")}.</p>`:""}<div class="src">${[...D.bad,...D.sources.filter(s=>!D.bad.includes(s))].map(src).join("")}</div></details>`;
}

/* УПРАВЛЕНИЕ */
const themeWord=()=>{$("themeWord").textContent=document.documentElement.dataset.theme==="dark"?"Светлая":"Тёмная"};themeWord();
$("themeBtn").onclick=()=>{const next=document.documentElement.dataset.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=next;window.__theme.remember(next);themeWord()};
$("refresh").onclick=()=>location.reload();
addEventListener("click",e=>{
  const b=e.target?.closest?.("[data-act],[data-range],[data-exp],[data-if]");if(!b)return;const d=b.dataset;
  if(d.act==="reload")refresh();else if(d.act==="more"){LOG_N+=10;renderLog()}else if(d.act==="if-reset"){IFS=null;safe(renderIf)}
  else if(!SNAP)return;else if(d.range){RANGE=d.range;uiSave("range",RANGE);safe(renderPlot);$("range").querySelector(`[data-range="${RANGE}"]`)?.focus()}
  else if(d.exp){EXP=+d.exp;safe(renderDist);$("dist").querySelector(`[data-exp="${EXP}"]`)?.focus()}
  else if(d.if){IFS={...(IFS??Q.whatIfNow(SNAP)),[d.if]:d.to};safe(renderIf);$("simRows").querySelector(`[data-if="${d.if}"][data-to="${d.to}"]`)?.focus()}
});
addEventListener("toggle",e=>{const d=e.target;if(!d?.dataset)return;if(d.dataset.more){uiSave("more-"+d.dataset.more,d.open);if(d.open&&SNAP){if(d.dataset.more==="log")safe(renderLog);if(d.dataset.more==="rest")safe(()=>paintRows(d))}}if(d.classList.contains("row")){if(d.open){OPEN.add(d.dataset.id);fillRow(d)}else OPEN.delete(d.dataset.id)}},true);
if(ui()["more-log"])$("log-sec").open=true;
let rsz=null,WID=innerWidth;addEventListener("resize",()=>{if(innerWidth===WID)return;WID=innerWidth;clearTimeout(rsz);rsz=setTimeout(()=>{if(SNAP)render()},200)});
document.fonts?.ready.then(()=>{if(SNAP)safe(renderGo)});
mountAi($,()=>SNAP);
setInterval(refresh,V.POLL_MS);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh()});refresh().finally(archive);

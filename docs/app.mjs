/*
 * СТРАНИЦА: раскладывает по местам то, что посчитали view.mjs и charts.mjs. Долю показывает только через общий предохранитель
 * (action-gate-v1.mjs): любой операционный отказ — пауза, и число скрыто. Сама ничего не решает и не пересчитывает.
 */
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
import { evaluateActionGateV1 } from "./action-gate-v1.mjs";
import * as V from "./view.mjs";
import { esc, scale, priceChart, shareStrip, cycle, returns, spark, detail } from "./charts.mjs";
import { mountAi } from "./ai.mjs";

const {NB,num,sgn,pc,spc,usd,kusd,fin,sc,dayMon,dayWord,hm,ago,plural}=V;
const $=id=>document.getElementById(id),PHONE=()=>innerWidth<=700,clock=()=>Date.now()-(window.__shift||0);
let SNAP=null,NET={snap:null,etag:null,okAt:0,err:null},LOG_N=6,BUSY=false,TRIED=0,PAUSE=null;
const OPEN=new Set();
// Отказ одного блока не роняет страницу: доля от сервера обязана остаться.
const safe=(f,d=null)=>{try{return f()}catch(e){console.error(e);return d}};
const up1=s=>s?s[0].toUpperCase()+s.slice(1):"",low1=s=>s&&!/^(ETF|BTC|MVRV)/.test(s)?s[0].toLowerCase()+s.slice(1):s||"";
const link=(u,t)=>`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`,host=u=>{try{return new URL(u).hostname.replace(/^www\./,"")}catch{return"источник"}},links=a=>a.map(u=>link(u,host(u))).join(", ");
// Состояние раскрытых разделов помнится на устройстве.
const UI_LS="btc21m.ui.v2",ui=()=>{try{return JSON.parse(localStorage.getItem(UI_LS)||"{}")||{}}catch{return{}}},uiSave=(k,v)=>{try{localStorage.setItem(UI_LS,JSON.stringify({...ui(),[k]:v}))}catch{}};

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
  else{$("strategy").className="verdict";$("strategy").innerHTML=`<div><div class="eye">Доля биткоина</div><div class="num off">—</div><div class="unit">от вашего лимита</div></div><div class="say"><h1>Снимок недоступен</h1><p>${esc(NET.err||"")}. Повторю через пять минут.</p></div>`;$("updated").textContent="нет связи"}
}
function render(full=true){
  const now=clock(),S=SNAP;document.body.classList.remove("loading");
  $("uiVersion").textContent=`версия ${SNAP.version||"?"}`;
  const X=safe(()=>V.failureOf(S));$("override").hidden=!S.override;$("override").innerHTML=S.override?`<div class="wrap"><b>${esc(X?.title||"Сбой на рынке")}</b>${X?`: ${esc(X.cause)}`:""}</div>`:"";
  $("demoBanner").hidden=!S.mock&&!window.__demo;$("demoBanner").innerHTML=`<div class="wrap">${esc(window.__demo||"Пробный снимок: числа ненастоящие.")}</div>`;
  const pause=PAUSE=renderStrategy(now),stale=!!pause?.stale;
  document.body.classList.toggle("paused",!!pause);document.body.classList.toggle("aged",stale);
  $("price").textContent=fin(S.price)?usd(S.price):"";
  const D=safe(()=>V.dataOf(S,now));$("updated").innerHTML=`${stale||S.override||NET.err?'<i class="led bad"></i>':""}${esc(ago(S.generated_at,now))}${NET.err?", нет связи":D?.word&&innerWidth>1020?`, ${esc(D.word)}`:""}`;
  if(!full)return;
  for(const f of [()=>renderFacts(now,pause),renderMoves,()=>renderTimeline(now,pause),()=>renderAhead(now),()=>renderWhy(now,pause),()=>renderChange(now,pause),renderOdds,renderPast,renderBlocks,renderSignals,renderMonitoring,()=>renderLog(now),()=>renderSources(now)])safe(f);
  const tact=V.tactOf(S);$("foot").textContent=`Снимок обновляется${tact?` каждые ${tact} ${plural(tact,"минуту","минуты","минут")}`:""}, время — ${V.tzLabel()}`;
}
/* РЕШЕНИЕ. Браузер показывает готовое решение сервера. */
function renderStrategy(now){
  const D=SNAP.decision||{},el=$("strategy"),staleLimit=MODEL_POLICY_V1.forward_monitoring.operational_pause.snapshot_stale_hours;
  const gate=evaluateActionGateV1({generatedAt:SNAP.generated_at,now,staleLimitHours:staleLimit,decision:SNAP.decision,operationalStatus:SNAP.monitoring?.health?.operational_status});
  const eye=`<div class="eye">Доля биткоина</div>`,unit=`<div class="unit">от вашего лимита</div>`;el.className="verdict";
  if(!gate.actionable){const p=safe(()=>V.pauseOf(SNAP,gate,NET,now,staleLimit))||{title:"Доля скрыта",text:""};
    el.innerHTML=`<div>${eye}<div class="num off">—</div>${unit}</div><div class="say"><h1>${esc(p.title)}</h1><p>${esc(p.text)}</p>${p.tab?'<p><button class="btn" data-act="reload" type="button">Перечитать</button></p>':""}</div>`;
    $("mini").textContent="Доля скрыта";document.title=`Доля скрыта — Bitcoin`;return p}
  const target=Number.isFinite(D.target_pct)?D.target_pct:null,A=safe(()=>V.actionOf(SNAP,now))||{kind:"hold",title:"Держать",text:"",note:null},M=V.moodOf(SNAP),FX=V.fixOf(SNAP);
  // Метка — что делать сегодня: у докупки это её очередная часть.
  const part=A.plan?.parts.findIndex(p=>p.state==="now"),soon=A.plan?.parts.find(p=>p.state==="next");
  const tag={buy:["",part>=0?`Сейчас — ${part+1}-я часть`:soon?`Начать ${V.dayTime(soon.at,now)}`:"Нужно докупить"],cut:[" cut","Нужно продать"],exit:target===0&&A.text!=="Ничего делать не нужно"?[" cut","Нужно выйти"]:null,wait:[" wait","Подождать"]}[A.kind];
  const note=[A.note,FX.at&&SNAP.regime?.strategic!=="emergency"?`следующее решение ${V.dayTime(FX.at,now)}`:null].filter(Boolean).join(", ");
  const plan=A.plan?`<ol class="plan">${A.plan.parts.map((p,i)=>`<li class="${p.state==="next"?"next1":p.state}"><b>${i+1}-я, ${sgn(A.plan.each,A.plan.each%1?1:0)}${NB}%</b>${p.state==="now"?"можно сейчас":p.state==="done"?"срок прошёл":`${esc(V.dayTime(p.at,now))}`}</li>`).join("")}</ol>`:"";
  el.innerHTML=`${M?`<div class="mood ${M.tone}">${esc(M.word)}</div>`:""}<div>${eye}<div class="num">${target===null?"—":`${num(target)}%`}</div>${unit}</div><div class="say">${tag?`<div class="tag${tag[0]}">${tag[1]}</div>`:""}<h1>${esc(A.title)}<span>${esc(A.text)}</span></h1>${plan}<p>${esc(safe(()=>V.leadOf(SNAP,now),""))}</p><p class="sm">${esc(up1(note))}${note?".":""}</p></div>`;
  $("mini").textContent=`${pc(target)}, ${A.title.toLowerCase()}`;document.title=`${pc(target)} — ${A.title}. Bitcoin`;
  return null}
/* ШКАЛА И ЧЕТЫРЕ ФАКТА. На паузе доли не видно: шкалы и направлений нет, остаётся цена. */
function renderFacts(now,pause){
  const fig=$("scale"),box=$("facts"),t=SNAP.decision?.target_pct,W=pause?{next:null,other:null}:V.waysOf(SNAP,now),F=pause?V.heroFacts({...SNAP,decision:{}},now):V.heroFacts(SNAP,now),A=pause?null:V.actionOf(SNAP,now),T=V.tacticalOf(SNAP,A),loud=!pause&&!SNAP.override&&!["balanced","spot_led"].includes(SNAP.regime?.tactical);
  fig.hidden=!!pause||!fin(t);if(!fig.hidden)fig.innerHTML=scale({now:t,ways:[W.next,W.other],word:A?.kind==="hold"||(A?.kind==="exit"&&A.text==="Ничего делать не нужно")?"сейчас":"цель"},{w:fig.clientWidth,phone:PHONE()});
  box.hidden=!F.length;box.innerHTML=F.map(f=>`<div><h3>${esc(f.label)}</h3><b>${esc(f.title)}</b><p>${esc(f.text)}</p></div>`).join("");
  $("hint").hidden=!loud;$("hint").innerHTML=loud?`<i></i><b>${esc(T.title)}.</b>${esc(T.text)}`:"";
}
function renderMoves(){$("moves").textContent=[usd(SNAP.price),...V.movesOf(SNAP).map(m=>spc(m.pct,1)+" "+m.label)].join(", ")}
/* ЦЕНА: полгода с ожиданиями рынка или четыре года с уровнями — один график на двоих */
const SPANS=["half","cycle"];let SPAN=SPANS.includes(ui().span)?ui().span:"half";
function renderTimeline(now,pause){
  const M=V.timelineOf(SNAP,now),C=V.cycleOf(SNAP),L=V.levelsOf(SNAP),fig=$("timeline"),key=$("tlKey"),can={half:!!M,cycle:!!C},span=can[SPAN]?SPAN:SPANS.find(s=>can[s]);
  // На паузе доли не видно ни числом, ни концом графика.
  if(pause&&M){M.path=null;M.now.pct=null}
  $("price-sec").hidden=!span&&!V.outlookOf(SNAP);fig.hidden=key.hidden=!span;$("span").hidden=!(can.half&&can.cycle);
  for(const b of document.querySelectorAll("[data-span]"))b.setAttribute("aria-pressed",String(b.dataset.span===span));
  if(span==="half"){const mark=L.find(l=>l.name==="Исторически дёшево")||null,e=M.fan?.ranges.at(-1),k=v=>num(v/1e3);
    draw(fig,()=>priceChart(M,{w:fig.clientWidth,phone:PHONE(),mark}));
    key.innerHTML=(mark?`<span><i class="rule"></i>порог «дёшево» ${num(mark.usd/1e3,1)}: ${esc(mark.text)}</span>`:"")+(e?`<span><i class="box"></i>две трети исходов ${esc(e.title)}: ${k(e.in[0])}–${kusd(e.in[1])}</span><span><i class="box o"></i>девять из десяти: ${k(e.out[0])}–${kusd(e.out[1])}</span>`:"")}
  if(span==="cycle"){draw(fig,()=>cycle(C,L,SNAP.price,{w:fig.clientWidth,phone:PHONE()}));
    key.innerHTML=`<span><i></i>цена</span><span><i class="ma"></i>средняя за 200 недель</span><span><i class="cost"></i>средняя цена покупки всех монет</span><span><i class="rule"></i>уровень меняет долю</span>`}
  $("levels").innerHTML=L.length?`<details class="more" data-more="levels"${ui()["more-levels"]?" open":""}><summary>Уровни цены <span>что меняет каждый</span></summary><table class="lvt"><thead><tr><th>Уровень</th><th>тыс.${NB}$</th><th>Что меняет</th></tr></thead><tbody>${L.map(l=>`<tr><td>${esc(l.name)}</td><td><b>${num(l.usd/1e3,1)}</b></td><td>${esc(up1(l.text))}</td></tr>`).join("")}</tbody></table></details>`:"";
}
function renderAhead(now){
  const all=V.eventsOf(SNAP,now),el=$("ahead"),item=e=>`<li><b>${esc(e.day)}${e.time?` <span>${esc(e.time)}</span>`:""}</b><div>${e.url?link(e.url,e.title):esc(e.title)}</div></li>`,main=all.slice(0,6),rest=all.slice(6);
  el.hidden=!all.length;el.innerHTML=all.length?`<h3>Впереди</h3><p class="cap">События, вокруг которых цена ходит сильнее</p><ol class="ahead">${main.map(item).join("")}</ol>${rest.length?`<details class="more"><summary>Ещё ${rest.length} ${plural(rest.length,"событие","события","событий")}</summary><ol class="ahead">${rest.map(item).join("")}</ol></details>`:""}`:"";
}
/* ПОЧЕМУ: из чего получилась доля, затем три направления рынка. Полосы — на одной шкале ±60 пунктов. */
const half=v=>Math.min(50,Math.abs(v)/60*50),bar=(v,edges=[])=>`<span class="dv">${edges.map(e=>`<u style="left:${50+e/60*50}%"></u>`).join("")}${fin(v)&&v!==0?`<i class="${v<0?"con":"pro"}" style="width:${half(v).toFixed(1)}%"></i>`:""}</span>`;
function renderWhy(now,pause){
  const R=pause?null:V.reasonOf(SNAP,now),C=pause?[]:V.chainOf(SNAP,now),W=V.whyOf(SNAP),edges=[V.RB.adverse_max,V.RB.supportive_min],t=SNAP.decision?.target_pct;
  const top=r=>r.families.filter(f=>f.score!==0).sort((a,b)=>Math.abs(b.contrib)-Math.abs(a.contrib)),say=r=>{const x=top(r).filter(f=>r.band==="neutral"||Math.sign(f.contrib)===Math.sign(r.score)).slice(0,2);return`${V.ZONE[r.band]}${r.band!=="neutral"&&x.length?`: ${x.map(f=>low1(f.short)).join(", ")}`:""}`};
  let h=`<h2>${esc(pause?"Почему доля скрыта":R.title)}</h2>${pause?`<p class="sub">${esc(pause.text)}</p>`:""}`;
  if(C.length)h+=`<ul class="chain">${C.map(c=>`<li><div><b>${esc(c.name)}</b>${c.text?`<span>${esc(c.text)}</span>`:""}</div><i>${esc(c.value)}</i></li>`).join("")}${C.length>1?`<li class="sum"><b>Доля</b><i>${pc(t)}</i></li>`:""}</ul>`;
  if(R?.note)h+=`<p class="fine">${esc(R.note)}</p>`;
  h+=`<div class="parts"><h3>Что сейчас с рынком</h3>${W.rows.map(r=>`<div class="wr"><b>${esc(r.label)}<span>${esc(up1(say(r)))}</span></b>${bar(r.score)}<span class="n">${sgn(r.score)}</span></div>`).join("")}<details class="more" data-more="why"${ui()["more-why"]?" open":""}><summary>Весь расклад <span>по показателям</span></summary>`;
  for(const r of W.rows){
    h+=`<div class="wr s g"><span>${esc(r.label)}</span>${bar(r.score,edges)}<span class="n">${sgn(r.score)}</span></div>`;
    for(const f of [...top(r),...r.families.filter(f=>f.score===0)])h+=`<div class="wr s"><span>${esc(f.short)}${f.stale?' <span class="q">(запаздывает)</span>':""}</span>${bar(f.contrib)}<span class="n">${sgn(f.contrib)}</span></div>`;
    if(r.missing.length)h+=`<p class="fine">Нет данных: ${esc(r.missing.join(", "))}</p>`;
  }
  $("why").innerHTML=h+`<p class="fine">Пунктир — границы ±${num(V.RB.supportive_min)}: за ними направление тянет вниз или поддерживает.</p></details></div>`;
}
function renderChange(now,pause){
  const rows=pause?[]:V.stepsOf(SNAP,now),strong=rows.filter(r=>!r.weak),weak=rows.filter(r=>r.weak);
  const row=r=>`<div class="step"><div><b>${esc(r.title)}</b>${r.when?`<span class="when">${esc(up1(r.when))}</span>`:""}${r.text?`<span>${esc(r.text)}</span>`:""}${r.checks?`<ul class="chk">${r.checks.map(c=>`<li class="${c.ok?"ok":""}">${esc(c.label)}: ${c.score===null?"нет данных":c.ok?"да":"нет"}</li>`).join("")}</ul>`:""}</div><i>${fin(r.pct)?`${r.dir==="up"?"↑":r.dir==="dn"?"↓":""}${NB}${pc(r.pct)}`:""}${r.more?"<small>или ниже</small>":""}</i></div>`;
  $("change").innerHTML=`<h2>Когда менять долю</h2>${pause?'<p class="sub">Условия вернутся вместе с долей.</p>':""}<div class="steps">${strong.map(row).join("")}</div>${weak.length?`<details class="more" data-more="weak"${ui()["more-weak"]?" open":""}><summary>Маловероятно <span>${esc(weak.map(r=>fin(r.pct)?`доля ${pc(r.pct)}`:r.title).join(", "))}</span></summary>${weak.map(row).join("")}</details>`:""}<details class="more" data-more="exec"${ui()["more-exec"]?" open":""}><summary>Как менять <span>частями или сразу</span></summary><p class="fine" style="margin-top:0">${esc(V.executionSentence(SNAP.monitoring?.assumptions?.tranched_execution))}</p></details>`;
}
/* КУДА МОЖЕТ ПОЙТИ ЦЕНА И ЧТО БЫВАЛО РАНЬШЕ */
function renderOdds(){
  const O=V.outlookOf(SNAP),el=$("odds"),head="<h3>Куда может пойти цена</h3>";el.hidden=!O;if(!O)return;
  if(O.empty){el.innerHTML=head+`<p class="cap">${esc(up1(O.empty))}</p>`;return}
  const res=O.levels.some(l=>l.result!==null),nowRow=`<tr class="sep"><td>сейчас ${num(O.price/1e3,1)}</td>${O.ranges.map(()=>"<td></td>").join("")}${res?"<td>0</td>":""}</tr>`,row=l=>`<tr><td>${l.side==="above"?"выше":"ниже"} ${num(l.usd/1e3)}</td>${l.cells.map(c=>{const d=c?O.changes==="week"?c.week:c.day:null;return`<td>${c?`<b>${num(c.p)}${NB}%</b>${O.changes?`<small>${d===null?"":sgn(d,Math.abs(d)<9.5?1:0)}</small>`:""}`:"—"}</td>`}).join("")}${res?`<td>${l.result===null?"—":spc(l.result)}</td>`:""}</tr>`;
  const upr=O.levels.filter(l=>l.side==="above"),dn=O.levels.filter(l=>l.side!=="above");
  el.innerHTML=head+`<p class="cap">Вероятности из цен опционов${O.changes?`, мелко — изменение за ${O.changes==="week"?"неделю":"сутки"}`:""}</p><table><thead><tr><th>BTC, тыс.${NB}$</th>${O.ranges.map(r=>`<th>${esc(r.title)}</th>`).join("")}${res?`<th>итог, %${NB}лимита</th>`:""}</tr></thead><tbody>${upr.map(row).join("")}${nowRow}${dn.map(row).join("")}</tbody></table>`;
}
function renderPast(){
  const H=V.outlookOf(SNAP)?.history,el=$("past");el.hidden=!H;if(!H)return;
  const per={30:"через месяц",90:"через квартал",180:"через полгода",365:"через год"};
  el.innerHTML=`<div><h3>Что бывало после таких дней</h3><p class="cap">Цена ${esc(H.label)}${H.ratio?`, сейчас ${num(H.ratio*100)}${NB}% от неё`:""}. С${NB}${esc(H.since)} года — ${num(H.days)}${NB}${plural(H.days,"день","дня","дней")}</p><table><thead><tr><th>Срок</th><th>обычно</th><th>дней с ростом</th></tr></thead><tbody>${H.rows.map(r=>`<tr><td>${per[r.after]||`${num(r.after)} дн.`}</td><td><b>${spc(r.median)}</b></td><td>${num(r.up)}${NB}%</td></tr>`).join("")}</tbody></table></div>`
    +(H.episodes.length?`<div><h3>Каждый такой случай</h3><p class="cap">Изменение цены от входа, %</p><table class="ep"><thead><tr><th>Вход</th><th>30 дней</th><th>90</th><th>180</th><th>год</th><th>худшее</th></tr></thead><tbody>${H.episodes.map(e=>`<tr><td>${esc(V.ruDate(e.day))}<small>${num(e.price_usd)}${NB}$</small></td>${e.after.map(a=>`<td>${a==null?"идёт":a>=900?`×${num(1+a/100)}`:sgn(a)}</td>`).join("")}<td>${num(e.worst)}</td></tr>`).join("")}</tbody></table></div>`:"");
}
/* БЛИЖАЙШИЕ ДНИ И СИГНАЛЫ */
function renderSignals(){
  const A=safe(()=>V.actionOf(SNAP,clock())),T=V.tacticalOf(SNAP,A),X=v=>Math.max(0,Math.min(100,(v+60)/1.2));
  const ga=V.tactRows(SNAP).map(r=>`<div class="ga"><span>${esc(r.label)}</span><b class="n">${sgn(r.v)}</b><span class="track"><s class="${r.zone[2]}" style="left:${X(r.zone[0])}%;right:${100-X(r.zone[1])}%"></s>${r.v===null?"":`<u class="${r.state}" style="left:${X(r.v)}%"></u>`}</span><small>${esc(up1(r.note))}</small></div>`).join("");
  const sig=V.detView(SNAP).map(d=>`<details class="sig ${esc(d.state)}"><summary><em>${esc(d.name)}</em><span class="w">${esc(d.word)}</span><span class="n">${esc(d.count)}</span></summary><p>${esc(up1(d.role))}.</p>${d.logic?`<p>${esc(d.logic)}</p>`:""}${d.inputs?`<p>Сейчас: ${esc(d.inputs)}.</p>`:""}</details>`).join("");
  $("signals").innerHTML=`<div class="hd"><div><h2>Ближайшие дни: ${esc(low1(T.title))}</h2><p>${esc(T.text)}</p></div></div><div class="gauges">${ga}</div><h3>Сигналы</h3><p class="cap">Редкие события, которые меняют картину сразу</p><div class="cards dets">${sig}</div>`;
}
const CARDS=new Map();
function rowHtml(m){
  const s=m.score,tone=!m.vote||!fin(s)||s===0?"z":s<0?"con":"pro";CARDS.set(m.id,m);
  return`<details class="row" data-id="${esc(m.id)}"><summary><span><span class="nm">${esc(m.name)}${m.stale?"<small>запаздывает</small>":""}</span><span class="vl">${esc(m.value)}${m.fact?`${/\.$/.test(m.value)?"":"."} ${esc(up1(m.fact))}`:""}</span></span><span class="sp">${spark(m.series,PHONE()?{w:60,h:28}:{w:76,h:30})}</span><span class="sc n ${tone}" title="${m.vote?esc(V.scoreWord(s)):"справочный"}">${m.vote?s===null?"—":sc(s):"—"}</span></summary><div class="dt"></div></details>`;
}
function renderBlocks(){
  CARDS.clear();
  $("blocks").innerHTML=V.marketOf(SNAP).map(g=>`<section class="grp"><div class="gh"><h3>${esc(g.title)}</h3><span>${g.score===null?"влияет только на ближайшие дни":esc(V.ZONE[g.band])}</span><span class="n">${sgn(g.score??g.tactical)}</span></div><div class="cards">${g.main.map(rowHtml).join("")}</div>${g.rest.length?`<details class="more" data-more="${g.id}"${ui()["more-"+g.id]?" open":""}><summary>Ещё ${g.rest.length} для справки <span>на долю не влияют</span></summary><div class="cards">${g.rest.map(rowHtml).join("")}</div></details>`:""}</section>`).join("");
  for(const d of document.querySelectorAll("#blocks .row"))if(OPEN.has(d.dataset.id)){d.open=true;fillRow(d)}
}
function fillRow(d){
  const m=CARDS.get(d.dataset.id),box=d.querySelector(".dt");if(!m||box.childElementCount)return;
  const say=[m.strategic===null?null:`${sgn(m.strategic)} п. к${NB}режиму`,m.tactical===null?null:`${sgn(m.tactical)} п. к${NB}ближайшим дням`].filter(Boolean);
  box.innerHTML=`<div>${m.series.length?`<div class="cap2">${esc(up1(m.unit||m.name))}</div><figure class="fig"></figure>`:'<p class="q">Истории у этого показателя нет: он живёт минутами.</p>'}</div><div><p>${esc(up1(m.what))}.</p>${m.vote?`<p>Балл ${sc(m.score)}: ${esc(V.scoreWord(m.score))}.${say.length?` Вклад: ${say.join(", ")}.`:""}${m.rule?.why?` ${esc(up1(m.rule.why))}.`:""}</p>`:'<p>Справочный: в расчёт доли не входит.</p>'}${m.warn.map(x=>`<p>${esc(x)}.</p>`).join("")}${m.note?`<p class="q">${esc(m.note)}</p>`:""}<p class="q">Наблюдение ${esc(ago(m.at,clock()))}. ${links(m.url)}</p></div>`;
  const f=box.querySelector(".fig");if(f)draw(f,()=>detail(m,{w:f.clientWidth,phone:PHONE()}));
}
/* РЕЗУЛЬТАТ */
function renderMonitoring(){
  const el=$("monitoring"),mon=SNAP.monitoring;if(!mon){el.innerHTML='<div class="hd"><h2>Что дали правила</h2></div><p class="q">Журнал результата ещё не создан.</p>';return}
  const R=V.resultOf(SNAP),m=V.monitorModel(SNAP),p1=(v,d=1)=>v==null||!fin(Number(v))?"—":pc(Number(v),d),row=r=>`<tr><td>${esc(r.label)}</td><td><b>${fin(r.p.net_return_pct)?spc(r.p.net_return_pct,1):"—"}</b></td><td>${p1(r.p.max_drawdown_pct)}</td><td>${p1(r.p.current_target_pct,0)}</td><td>${p1(r.p.annualized_volatility_pct,0)}</td><td>${esc(r.sharpe??"—")}</td><td>${p1(r.p.turnover_pct,0)}</td><td>${p1(r.p.transaction_cost_pct,2)}</td><td>${r.gap?`${sgn(r.gap.pp,1)}${fin(r.gap.days)?`<small>${num(r.gap.days)}${NB}дн.</small>`:""}`:"—"}</td></tr>`,th=`<thead><tr><th>Линия</th><th>Доход</th><th>Худшая просадка</th><th>Доля сейчас</th><th>Волатильность в${NB}год</th><th>Sharpe${m.se?` (±${m.se})`:""}</th><th>Оборот</th><th>Издержки</th><th>К правилам, п.п.</th></tr></thead>`,count=m.rest.reduce((a,g)=>a+g.rows.length,0);
  const best=R.rows.find(r=>r.id==="policy"),btc=R.rows.find(r=>r.id==="btc"),labels={policy:"правила панели",btc:"держать BTC",half:"постоянные 50 %"},short=r=>`<tr><td>${esc(r.label)}</td><td><b>${fin(r.p.net_return_pct)?spc(r.p.net_return_pct,1):"—"}</b></td><td>${p1(r.p.max_drawdown_pct,0)}</td></tr>`;
  const when=`${R.period?up1(R.period):R.from?`С ${dayWord(R.from)}`:""}${!R.period&&fin(m.days)?`, ${num(m.days)}${NB}${plural(m.days,"день","дня","дней")}`:""}`;
  el.innerHTML=`<div class="hd"><div><h2>${best&&btc?`Правила ${spc(best.pct,1)}, BTC ${spc(btc.pct,1)}`:"Что дали правила"}</h2><p>${when?when+". ":""}${m.split?`Разница ${sgn(m.split.gap,1)}${NB}п.п.: ${sgn(m.split.level,1)} — доля была меньше, ${sgn(m.split.timing,1)} — выбор момента${m.split.costs===null?"":`, ${sgn(m.split.costs,1)} — издержки`}.`:""}</p></div></div>
    <div class="hist">${R.nav.length?'<figure class="fig" id="nav"></figure>':""}<table><thead><tr><th>Линия</th><th>Доход</th><th>Худшая просадка</th></tr></thead><tbody>${m.main.map(short).join("")}</tbody></table></div>
    <details class="more" data-more="lines"${ui()["more-lines"]?" open":""}><summary>Все линии <span>${count?`ещё ${count}: `:""}ориентиры, кандидаты, издержки, оборот</span></summary><div class="scroll"><table class="res">${th}<tbody>${m.main.map(row).join("")}${m.rest.map(g=>`<tr class="sep"><td colspan="9">${esc(g.title)}</td></tr>${g.rows.map(row).join("")}`).join("")}</tbody></table></div>
    <p class="fine">Состояние: ${esc(m.status)}.${fin(m.next)?` Следующая проверка — день ${m.next}.`:""}${m.inv?` К порогам расследования (с ${m.inv.fromDay}-го дня): отставание от постоянных 50 % ${num(m.inv.ret,1)} п.п. при пороге ${num(m.inv.retLimit)}, разрыв Sharpe с лучшим ориентиром ${num(m.inv.sharpe,1)} при пороге ${num(m.inv.sharpeLimit,2)}.`:""}${m.revisions?` Пересмотры данных: ${esc(m.revisions)}.`:""}${m.corrections.map(x=>` Поправка: ${esc(x)}.`).join("")}</p></details>`;
  const f=el.querySelector("#nav");if(f)draw(f,()=>returns(R.nav,{w:f.clientWidth,phone:PHONE(),labels}));
}
/* ЖУРНАЛ СМЕН ДОЛИ */
function renderLog(now=clock()){
  const log=V.changeLog(SNAP).reverse(),life=V.lifeOf(SNAP),more=log.length-LOG_N,mon=SNAP.monitoring||{};
  $("logSum").textContent=log.length?`${fin(mon.target_changes)?mon.target_changes:log.length} ${plural(fin(mon.target_changes)?mon.target_changes:log.length,"смена","смены","смен")}${fin(mon.days_elapsed)?` за ${num(mon.days_elapsed)} ${plural(mon.days_elapsed,"день","дня","дней")}`:""}${life?`, обычно доля живёт ${life}`:""}`:"";
  const M=V.timelineOf(SNAP,now),st=$("strip");st.hidden=!(M?.share.length>1);if(!st.hidden)draw(st,()=>shareStrip(M,{w:st.clientWidth,phone:PHONE()}));
  $("changeLog").innerHTML=log.length?`<div class="lh"><span>Когда</span><span>Доля, %</span><span>BTC, $</span><span>Прожила</span><span>Почему</span></div>${log.slice(0,LOG_N).map(x=>`<details><summary><span>${dayMon(x.t)} <span class="q">${hm(x.t)}</span></span><span>${num(x.from)} → <b>${num(x.to)}</b></span><span>${x.price===null?"—":num(Math.round(x.price))}</span><span class="q">${x.life==null?"действует":V.span(x.life)}</span><span>${esc(x.cause||"—")}${x.gate?", решение было на паузе":""}</span></summary><p>${esc(x.detail?up1(x.detail)+".":"Подробностей в журнале нет.")}</p></details>`).join("")}${more>0?`<button class="btn" data-act="more" type="button">Ещё ${Math.min(10,more)}</button>`:""}`:'<p class="q">Доля ещё не менялась.</p>';
}
/* ДАННЫЕ */
const SRC_WORD={ok:"работает",partial:"частично",stale:"устарел",fail:"не отвечает",mock:"пробный"};
function renderSources(now=clock()){
  const D=V.dataOf(SNAP,now),el=$("data"),more=D.items.flatMap(x=>x.more),when=s=>`наблюдение ${esc(ago(s.observed,now))}, загружено ${esc(ago(s.fetched,now))}`,src=s=>`<div><b><i class="led ${s.state==="ok"?"":s.state==="fail"?"bad":"warn"}"></i>${esc(s.id)}</b> <span class="q">${SRC_WORD[s.state]}</span><p>${when(s)}${s.error&&!s.legs.length?`. ${esc(s.error)}`:""}</p>${s.legs.length?`<p>${s.legs.map(l=>`${esc(l.name)}: ${l.ok?"работает":`не отвечает${l.error?` (${esc(l.error)})`:""}`}`).join("; ")}</p>`:""}<p>${links(s.urls)}</p></div>`;
  el.innerHTML=`<div class="hd"><div><h2>Можно ли верить данным</h2><p>${esc(D.answer)} ${D.live} из ${D.total} ${plural(D.total,"источника","источников","источников")} отвечают, снимок ${esc(D.age)}.</p></div></div>${D.items.length?`<ul class="warnl">${D.items.map(x=>`<li>${esc(x.text)}.</li>`).join("")}</ul>`:""}${more.length?`<details class="more" data-more="notes"${ui()["more-notes"]?" open":""}><summary>Подробности оговорок</summary>${more.map(x=>`<p class="fine">${esc(x)}.</p>`).join("")}</details>`:""}<details class="more" data-more="sources"${ui()["more-sources"]?" open":""}><summary>Все источники${D.bad.length?` <span>с замечаниями: ${D.bad.length}</span>`:""}</summary>${D.coverage.length?`<p class="fine" style="margin:0 0 14px">Полнота данных: ${D.coverage.map(c=>`${esc(c.label)} ${c.pct}${NB}%`).join(", ")}.</p>`:""}<div class="src">${[...D.bad,...D.sources.filter(s=>!D.bad.includes(s))].map(src).join("")}</div></details>`;
}

/* УПРАВЛЕНИЕ */
const themeWord=()=>{$("themeWord").textContent=document.documentElement.dataset.theme==="dark"?"Светлая":"Тёмная"};themeWord();
$("themeBtn").onclick=()=>{const next=document.documentElement.dataset.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=next;window.__theme.remember(next);themeWord()};
$("refresh").onclick=()=>location.reload();
addEventListener("click",e=>{const a=e.target?.closest?.("[data-act]")?.dataset.act;if(a==="reload")refresh();else if(a==="more"){LOG_N+=10;renderLog()}const s=e.target?.closest?.("[data-span]")?.dataset.span;if(s&&SNAP){SPAN=s;uiSave("span",s);safe(()=>renderTimeline(clock(),PAUSE))}});
addEventListener("toggle",e=>{const d=e.target;if(!d?.dataset)return;if(d.dataset.more)uiSave("more-"+d.dataset.more,d.open);if(d.classList.contains("row")){if(d.open){OPEN.add(d.dataset.id);fillRow(d)}else OPEN.delete(d.dataset.id)}},true);
// Шапка показывает долю, когда решение уехало за верх экрана.
const stick=()=>document.querySelector(".top").classList.toggle("stuck",$("strategy").getBoundingClientRect().bottom<56);addEventListener("scroll",stick,{passive:true});stick();
let rsz=null,WID=innerWidth;addEventListener("resize",()=>{if(innerWidth===WID)return;WID=innerWidth;clearTimeout(rsz);rsz=setTimeout(()=>{if(SNAP)render()},200)});
mountAi($,()=>SNAP);
setInterval(refresh,V.POLL_MS);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh()});refresh();

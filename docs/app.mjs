/*
 * СТРАНИЦА: раскладывает по местам то, что посчитали view.mjs и charts.mjs. Долю показывает только через общий предохранитель
 * (action-gate-v1.mjs): любой операционный отказ — пауза, и число скрыто. Сама ничего не решает и не пересчитывает.
 */
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
import { evaluateActionGateV1 } from "./action-gate-v1.mjs";
import * as V from "./view.mjs";
import { esc, timeline, cycle, returns, spark, detail } from "./charts.mjs";
import { mountAi } from "./ai.mjs";

const {NB,num,sgn,pc,spc,usd,kusd,fin,sc,dayMon,dayWord,hm,ago,plural}=V;
const $=id=>document.getElementById(id),PHONE=()=>innerWidth<=700,clock=()=>Date.now()-(window.__shift||0);
let SNAP=null,NET={snap:null,etag:null,okAt:0,err:null},LOG_N=10,BUSY=false,TRIED=0;
const OPEN=new Set();
// Отказ одного блока не роняет страницу: доля от сервера обязана остаться.
const safe=(f,d=null)=>{try{return f()}catch(e){console.error(e);return d}};
const up1=s=>s?s[0].toUpperCase()+s.slice(1):"";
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
  else{$("strategy").className="wrap verdict";$("strategy").innerHTML=`<div><div class="num off">—</div><div class="unit">доля от вашего лимита</div></div><div class="say"><h1>Снимок недоступен</h1><p>${esc(NET.err||"")}. Повторю через пять минут.</p></div>`;$("updated").textContent="нет связи"}
}
function render(full=true){
  const now=clock(),S=SNAP;document.body.classList.remove("loading");
  $("uiVersion").textContent=`версия ${SNAP.version||"?"}`;
  $("override").hidden=!S.override;$("override").innerHTML=S.override?`<div class="wrap">${esc(up1(String(S.override).toLowerCase()))}</div>`:"";
  $("demoBanner").hidden=!S.mock&&!window.__demo;$("demoBanner").innerHTML=`<div class="wrap">${esc(window.__demo||"Пробный снимок: числа ненастоящие.")}</div>`;
  const pause=renderStrategy(now),stale=!!pause?.stale;
  document.body.classList.toggle("paused",!!pause);document.body.classList.toggle("aged",stale);
  $("price").textContent=fin(S.price)?usd(S.price):"";
  const D=safe(()=>V.dataOf(S,now));$("updated").innerHTML=`<i class="led ${stale?"bad":D?.ok?"":"warn"}"></i>${esc(ago(S.generated_at,now))}${NET.err?", нет связи":PHONE()?"":`, ${esc(D?.word||"")}`}`;
  if(!full)return;
  for(const f of [renderMoves,()=>renderTimeline(now,pause),()=>renderAhead(now),()=>renderWhy(now,pause),()=>renderChange(now,pause),renderOdds,renderPrice,renderShort,renderBlocks,renderMonitoring,()=>renderLog(now),()=>renderSources(now)])safe(f);
  const tact=V.tactOf(S);$("foot").textContent=`Снимок обновляется${tact?` каждые ${tact} ${plural(tact,"минуту","минуты","минут")}`:""}, время — ${V.tzLabel()}`;
}
/* РЕШЕНИЕ. Браузер показывает готовое решение сервера. */
function renderStrategy(now){
  const D=SNAP.decision||{},el=$("strategy"),staleLimit=MODEL_POLICY_V1.forward_monitoring.operational_pause.snapshot_stale_hours;
  const gate=evaluateActionGateV1({generatedAt:SNAP.generated_at,now,staleLimitHours:staleLimit,decision:SNAP.decision,operationalStatus:SNAP.monitoring?.health?.operational_status});
  const unit=`<div class="unit">доля от вашего лимита</div>`;el.className="wrap verdict";
  if(!gate.actionable){const p=safe(()=>V.pauseOf(SNAP,gate,NET,now,staleLimit))||{title:"Доля скрыта",text:""};
    el.innerHTML=`<div><div class="num off">—</div>${unit}</div><div class="say"><h1>${esc(p.title)}</h1><p>${esc(p.text)}</p>${p.tab?'<p><button class="btn" data-act="reload" type="button">Перечитать</button></p>':""}</div>`;
    $("mini").innerHTML="<i></i>Доля скрыта";document.title=`Доля скрыта — Bitcoin`;return p}
  const target=Number.isFinite(D.target_pct)?D.target_pct:null,A=safe(()=>V.actionOf(SNAP,now))||{kind:"hold",title:"Держать",text:"",note:null},N=safe(()=>V.nextOf(SNAP,now)),FX=V.fixOf(SNAP);
  // Метка — что делать сегодня: у докупки это её очередная часть.
  const part=A.plan?.parts.findIndex(p=>p.state==="now"),soon=A.plan?.parts.find(p=>p.state==="next");
  const tag={buy:["",part>=0?`Сейчас — ${part+1}-я часть`:soon?`Начать ${V.dayTime(soon.at,now)}`:"Нужно докупить"],cut:[" cut","Нужно продать"],exit:target===0&&A.text!=="Ничего делать не нужно"?[" cut","Нужно выйти"]:null,wait:[" wait","Подождать"]}[A.kind];
  const note=[A.note,FX.at&&SNAP.regime?.strategic!=="emergency"?`следующее решение ${V.dayTime(FX.at,now)}`:null].filter(Boolean).join(", ");
  const plan=A.plan?`<ol class="plan">${A.plan.parts.map((p,i)=>`<li class="${p.state==="next"?"next1":p.state}"><b>${i+1}-я, ${sgn(A.plan.each,A.plan.each%1?1:0)}${NB}%</b>${p.state==="now"?"можно сейчас":p.state==="done"?"срок прошёл":`${esc(V.dayTime(p.at,now))}`}</li>`).join("")}</ol>`:"";
  el.innerHTML=`<div><div class="num">${target===null?"—":`${num(target)}<small>%</small>`}</div>${unit}</div><div class="say">${tag?`<div class="tag${tag[0]}">${tag[1]}</div>`:""}<h1>${esc(A.title)}<span>${esc(A.text)}</span></h1>${plan}<p>${esc(up1(note))}</p></div>${N?`<div class="next ${N.kind}"><b>${esc(N.title)}</b>${N.when?`<span class="when">${esc(up1(N.when))}</span>`:""}${N.text?`<span>${esc(N.text)}</span>`:""}</div>`:""}`;
  $("mini").innerHTML=`<i></i>${pc(target)}, ${esc(A.title.toLowerCase())}`;document.title=`${pc(target)} — ${A.title}. Bitcoin`;
  return null}
function renderMoves(){$("moves").innerHTML=V.movesOf(SNAP).map(m=>`<span><b>${spc(m.pct,1)}</b> ${PHONE()?m.short:m.label}</span>`).join("")}
/* ЛЕНТА ВРЕМЕНИ */
function renderTimeline(now,pause){
  const M=V.timelineOf(SNAP,now),fig=$("timeline");$("tlKey").hidden=!M;if(!M){fig.hidden=true;return}
  // На паузе доли не видно ни числом, ни концом графика.
  if(pause){M.path=null;M.now.pct=null}
  M.next=pause?null:V.nextOf(SNAP,now);
  const names={"200-недельная средняя":PHONE()?"200 недель":"средняя за 200 недель","Средняя цена покупки":PHONE()?"цена покупки":"средняя цена покупки","Исторически дёшево":"порог «дёшево»"},marks=V.levelsOf(SNAP).filter(l=>names[l.name]).map(l=>({...l,name:names[l.name]}));
  draw(fig,()=>timeline(M,{w:fig.clientWidth,phone:PHONE(),marks}));
  $("tlKey").innerHTML=`${M.fan?`<span><i class="box"></i>две трети исходов</span><span><i class="box o"></i>девять из десяти${PHONE()?"":", по ценам опционов"}</span>`:""}${PHONE()?marks.map(m=>`<span><i ${m.kind==="rule"?'class="rule"':'style="border-color:var(--soft)"'}></i>${num(m.usd/1e3,1)} ${esc(m.name)}</span>`).join(""):""}${M.events.length?'<span><i class="dia"></i>события</span>':""}`;
}
function renderAhead(now){
  const all=V.eventsOf(SNAP,now),el=$("ahead"),item=e=>`<li><b>${esc(e.day)}${e.time?` <span>${esc(e.time)}</span>`:""}</b><div>${e.url?link(e.url,e.title):esc(e.title)}</div></li>`,main=all.slice(0,6),rest=all.slice(6);
  el.hidden=!all.length;el.innerHTML=all.length?`<h2>Впереди</h2><ol>${main.map(item).join("")}</ol>${rest.length?`<details class="more"><summary><b>Ещё ${rest.length} ${plural(rest.length,"событие","события","событий")}</b></summary><ol>${rest.map(item).join("")}</ol></details>`:""}`:"";
}
/* ПОЧЕМУ. Все полосы — на одной шкале ±60 пунктов: показатели в сумме дают направление. */
const half=v=>Math.min(50,Math.abs(v)/60*50),bar=(v,cls="",edges=[])=>`<span class="dv ${cls}">${edges.map(e=>`<u style="left:${50+e/60*50}%"></u>`).join("")}${fin(v)&&v!==0?`<i class="${v<0?"con":"pro"}" style="width:${half(v).toFixed(1)}%"></i>`:""}</span>`;
function renderWhy(now,pause){
  const R=pause?{title:"Почему доля скрыта",lines:[pause.text]}:V.reasonOf(SNAP,now),W=V.whyOf(SNAP),edges=[V.RB.adverse_max,V.RB.supportive_min];
  let h=`<h2>${esc(R.title)}</h2><div class="lead">${R.lines.map(l=>`<p>${esc(l)}</p>`).join("")}${R.note?`<p class="note">${esc(R.note)}</p>`:""}</div><div class="why">`;
  for(const r of W.rows){
    const on=r.families.filter(f=>f.score!==0).sort((a,b)=>Math.abs(b.contrib)-Math.abs(a.contrib)),zero=[...r.families.filter(f=>f.score===0).map(f=>f.short)];
    h+=`<div class="wr h"><span>${esc(r.label)}<small>${V.ZONE[r.band]}</small></span>${bar(r.score,"big",edges)}<span class="n">${sgn(r.score)}</span></div>`;
    for(const f of on)h+=`<div class="wr"><span>${esc(f.short)}${f.stale?' <span class="q">(запаздывает)</span>':""}</span>${bar(f.contrib)}<span class="n">${sgn(f.contrib)}</span></div>`;
    if(zero.length)h+=`<div class="zero">На нуле: ${esc(zero.map((x,i)=>i&&!/^(ETF|MVRV)/.test(x)?x[0].toLowerCase()+x.slice(1):x).join(", "))}</div>`;
    if(r.missing.length)h+=`<div class="zero">Нет данных: ${esc(r.missing.join(", "))}</div>`;
  }
  $("why").innerHTML=h+`</div><p class="zero">Пунктир — границы ±${num(V.RB.supportive_min)}: за ними направление тянет вниз или поддерживает.</p>`;
}
function renderChange(now,pause){
  const rows=pause?[]:V.stepsOf(SNAP,now);
  $("change").innerHTML=`<h2>Что изменит долю</h2>${pause?'<p class="q">Условия вернутся вместе с долей.</p>':""}${rows.map(r=>`<div class="step${r.weak?" weak":""}"><b class="n">${r.dir?`<i class="${r.dir}">${r.dir==="up"?"↑":"↓"}</i>`:""}${fin(r.pct)?pc(r.pct):""}${r.more?"<small>или ниже</small>":""}</b><div><h3>${esc(r.title)}</h3>${r.text?`<p>${esc(r.text)}</p>`:""}${r.checks?`<ul class="chk">${r.checks.map(c=>`<li class="${c.ok?"ok":""}">${esc(c.label)}: ${c.score===null?"нет данных":c.ok?"да":"нет"}</li>`).join("")}</ul>`:""}${r.when?`<p class="when">${esc(up1(r.when))}</p>`:""}</div></div>`).join("")}<p class="exec">${esc(V.executionSentence(SNAP.monitoring?.assumptions?.tranched_execution))}</p>`;
}
/* КУДА МОЖЕТ ПОЙТИ ЦЕНА И ЧЕГО ЭТО СТОИТ */
function renderOdds(){
  const O=V.outlookOf(SNAP),el=$("odds"),head=`<h2>Куда может пойти цена</h2>`;el.hidden=!O;if(!O)return;
  if(O.empty){el.innerHTML=head+`<p class="q">${esc(O.empty)}</p>`;return}
  const R=O.risk,res=O.levels.some(l=>l.result!==null),nowRow=`<tr class="sep"><td>сейчас ${num(O.price/1e3,1)}</td>${O.ranges.map(()=>"<td></td>").join("")}${res?"<td>0</td>":""}</tr>`,row=l=>`<tr><td>${l.side==="above"?"выше":"ниже"} ${num(l.usd/1e3)}</td>${l.cells.map(c=>{const d=c?O.changes==="week"?c.week:c.day:null;return`<td class="p">${c?`<b>${num(c.p)}${NB}%</b>${O.changes?`<small>${d===null?"":sgn(d,Math.abs(d)<9.5?1:0)}</small>`:""}<i style="width:${Math.min(100,c.p*1.6).toFixed(0)}%"></i>`:"—"}</td>`}).join("")}${res?`<td>${l.result===null?"—":spc(l.result)}</td>`:""}</tr>`;
  const upr=O.levels.filter(l=>l.side==="above"),dn=O.levels.filter(l=>l.side!=="above");
  el.innerHTML=head+(R?`<div class="facts"><div><b class="n">±${num(R.month)}${NB}%</b><span>лимита — обычный месяц при вашей доле</span></div>${R.deep?`<div><b class="n">${spc(R.deep.pct)}</b><span>лимита, если BTC упадёт до ${kusd(R.deep.usd)}</span></div>`:""}</div>`:"")
    +`<table class="odds"><thead><tr><th>BTC, тыс.${NB}$</th>${O.ranges.map(r=>`<th>${esc(r.title)}</th>`).join("")}${res?`<th>итог, %${NB}лимита</th>`:""}</tr></thead><tbody>${upr.map(row).join("")}${nowRow}${dn.map(row).join("")}</tbody></table><p class="zero">Вероятности — из цен опционов.${O.changes?` Мелко — изменение за ${O.changes==="week"?"неделю":"сутки"}, п.п.`:""}</p>`;
}
/* ЦЕНА: цикл, уровни, прошлые случаи */
function renderPrice(){
  const C=V.cycleOf(SNAP),O=V.outlookOf(SNAP),H=O?.history,L=V.levelsOf(SNAP),box=$("price-sec"),el=$("priceBody");box.hidden=!C&&!H&&!L.length;if(box.hidden)return;
  let h=`<div class="hd"><h2>Где цена в цикле</h2>${C?`<div class="key"><span><i></i>цена</span><span><i class="ma"></i>средняя за 200 недель</span><span><i class="cost"></i>средняя цена покупки всех монет</span><span><i class="rule"></i>меняет долю</span></div>`:""}</div>${C?'<figure class="fig" id="cycle"></figure>':""}`;
  if(!C||PHONE())h+=`<table class="sum lvt"><thead><tr><th>Уровень</th><th>тыс.${NB}$</th><th>что меняет</th></tr></thead><tbody>${L.map(l=>`<tr><td>${esc(l.name)}</td><td><b>${num(l.usd/1e3,1)}</b></td><td>${esc(l.text)}</td></tr>`).join("")}</tbody></table>`;
  if(H){const per={30:"через месяц",90:"через квартал",365:"через год"};
    h+=`<div class="two"><div><h3>Что бывало после таких дней</h3><p class="q">Цена ${esc(H.label)}${H.ratio?`, сейчас ${num(H.ratio*100)}${NB}% от неё`:""}. ${num(H.days)}${NB}${plural(H.days,"день","дня","дней")} с${NB}${esc(H.since)} года.</p><div class="stat3">${H.rows.map(r=>`<div><b class="n">${spc(r.median)}</b><span>${per[r.after]||r.after+" дн."}</span><span>рост в ${num(r.up)}${NB}% дней</span></div>`).join("")}</div></div>
    ${H.episodes.length?`<div><h3>Все случаи с ${esc(H.since)} года, %</h3><table class="ep sum"><thead><tr><th>Вход</th><th>30 дней</th><th>90</th><th>180</th><th>год</th><th>худшее</th></tr></thead><tbody>${H.episodes.map(e=>`<tr><td>${esc(V.ruDate(e.day))}<small>${num(e.price_usd)}${NB}$</small></td>${e.after.map(a=>`<td>${a==null?"идёт":a>=900?`×${num(1+a/100)}`:sgn(a)}</td>`).join("")}<td>${num(e.worst)}</td></tr>`).join("")}</tbody></table></div>`:""}</div>`}
  el.innerHTML=h;const f=$("cycle")||el.querySelector("#cycle");if(C&&f)draw(f,()=>cycle(C,L,SNAP.price,{w:f.clientWidth,phone:PHONE()}));
}
/* РЫНОК: краткосрочная картина, сигналы и показатели */
function renderShort(){
  const A=safe(()=>V.actionOf(SNAP,clock())),T=V.tacticalOf(SNAP,A),X=v=>Math.max(0,Math.min(100,(v+60)/1.2));
  const ga=V.tactRows(SNAP).map(r=>`<div class="ga"><span>${esc(r.label)}<small>${esc(r.note)}</small></span><span class="track"><s class="${r.zone[2]}" style="left:${X(r.zone[0])}%;right:${100-X(r.zone[1])}%"></s>${r.v===null?"":`<u class="${r.state}" style="left:${X(r.v)}%"></u>`}</span><b class="n">${sgn(r.v)}</b></div>`).join("");
  const sig=V.detView(SNAP).map(d=>`<details class="sig ${esc(d.state)}"><summary><i></i><em>${esc(d.name)}</em><span>${esc(d.word)}</span><span class="n">${esc(d.count)}</span></summary><p>${esc(up1(d.role))}.</p>${d.logic?`<p>${esc(d.logic)}</p>`:""}${d.inputs?`<p>Сейчас: ${esc(d.inputs)}.</p>`:""}</details>`).join("");
  $("short").innerHTML=`<div><h3>${esc(T.title)}</h3><p class="q">Ближайшие дни. ${esc(T.text)}</p>${ga}</div><div><h3>Сигналы</h3><p class="q">Редкие события, которые меняют картину сразу</p><div style="margin-top:12px">${sig}</div></div>`;
}
const CARDS=new Map();
function rowHtml(m,now){
  const own=m.rule&&m.strategic!==null?m.rule.score:m.score;CARDS.set(m.id,m);
  return`<details class="row" data-id="${esc(m.id)}"><summary><span class="nm">${esc(m.name)}${m.stale?"<small>данные запаздывают</small>":""}</span><span class="vl"><b>${esc(m.value)}</b>${m.fact?`<span>${esc(up1(m.fact))}</span>`:""}</span><span class="sp">${spark(m.series,PHONE()?{w:84,h:30}:{})}</span>${m.vote?`<span class="mt" title="${esc(V.scoreWord(own))}">${`<span class="dv">${fin(own)&&own!==0?`<i class="${own<0?"con":"pro"}" style="width:${Math.abs(own)/2*50}%"></i>`:""}</span>`}<b class="n">${own===null?"—":sc(own)}</b></span>`:`<span class="mt"></span>`}<span class="chev"></span></summary><div class="dt"></div></details>`;
}
function renderBlocks(){
  const now=clock();CARDS.clear();
  $("blocks").innerHTML=`<div class="rh"><span>Показатель</span><span>Сейчас</span><span>Как менялся</span><span>Против и за</span><span></span></div>`+V.marketOf(SNAP).map(g=>`<section class="grp"><div class="gh"><h3>${esc(g.title)}</h3><span>${g.score===null?"влияет только на ближайшие дни":esc(V.ZONE[g.band])}</span><span class="n">${[g.score===null?null:`для режима ${sgn(g.score)}`,g.tactical===null?null:`для ближайших дней ${sgn(g.tactical)}`].filter(Boolean).join(", ")}</span></div>${g.main.map(m=>rowHtml(m,now)).join("")}${g.rest.length?`<details class="more" data-more="${g.id}"${ui()["more-"+g.id]?" open":""}><summary><b>Ещё ${g.rest.length} для справки</b><span class="wide">: ${esc(g.rest.map(m=>m.name).join(", "))}</span></summary><div class="rest">${g.rest.map(m=>rowHtml(m,now)).join("")}</div></details>`:""}</section>`).join("");
  for(const d of document.querySelectorAll("#blocks .row"))if(OPEN.has(d.dataset.id)){d.open=true;fillRow(d)}
}
function fillRow(d){
  const m=CARDS.get(d.dataset.id),box=d.querySelector(".dt");if(!m||box.childElementCount)return;
  const say=[m.strategic===null?null:`${sgn(m.strategic)} п. к${NB}режиму`,m.tactical===null?null:`${sgn(m.tactical)} п. к${NB}ближайшим дням`].filter(Boolean);
  box.innerHTML=`<div>${m.series.length?`<div class="cap2">${esc(up1(m.unit||m.name))}</div><figure class="fig"></figure>`:'<p class="q">Истории у этого показателя нет: он живёт минутами.</p>'}</div><div><p>${esc(up1(m.what))}.</p>${m.vote?`<p>Балл ${sc(m.score)}: ${esc(V.scoreWord(m.score))}.${say.length?` Вклад: ${say.join(", ")}.`:""}${m.rule?` ${m.strategic===null?up1(m.rule.why):`Для режима правило берёт ${sc(m.rule.score)}: ${esc(m.rule.why)}`}.`:""}</p>`:'<p>Справочный: в расчёт доли не входит.</p>'}${m.warn.map(x=>`<p>${esc(x)}</p>`).join("")}${m.note?`<p class="q">Как считается. ${esc(m.note)}</p>`:""}<p class="q">Наблюдение ${esc(ago(m.at,clock()))}. ${links(m.url)}</p></div>`;
  const f=box.querySelector(".fig");if(f)draw(f,()=>detail(m,{w:f.clientWidth,phone:PHONE()}));
}
/* РЕЗУЛЬТАТ */
function renderMonitoring(){
  const el=$("monitoring"),mon=SNAP.monitoring;if(!mon){el.innerHTML='<div class="hd"><h2>Что дали правила</h2></div><p class="q">Журнал результата ещё не создан.</p>';return}
  const R=V.resultOf(SNAP),m=V.monitorModel(SNAP),p1=(v,d=1)=>v==null||!fin(Number(v))?"—":pc(Number(v),d),row=r=>`<tr><td>${esc(r.label)}</td><td><b>${fin(r.p.net_return_pct)?spc(r.p.net_return_pct,1):"—"}</b></td><td>${p1(r.p.max_drawdown_pct)}</td><td>${p1(r.p.current_target_pct,0)}</td><td>${p1(r.p.annualized_volatility_pct,0)}</td><td>${esc(r.sharpe??"—")}</td><td>${p1(r.p.turnover_pct,0)}</td><td>${p1(r.p.transaction_cost_pct,2)}</td><td>${r.gap?`${sgn(r.gap.pp,1)}${fin(r.gap.days)?`<small>${num(r.gap.days)}${NB}дн.</small>`:""}`:"—"}</td></tr>`,th=`<thead><tr><th>Линия</th><th>Доход</th><th>Худшая просадка</th><th>Доля сейчас</th><th>Волатильность в${NB}год</th><th>Sharpe${m.se?` (±${m.se})`:""}</th><th>Оборот</th><th>Издержки</th><th>К правилам, п.п.</th></tr></thead>`,count=m.rest.reduce((a,g)=>a+g.rows.length,0);
  const best=R.rows.find(r=>r.id==="policy"),btc=R.rows.find(r=>r.id==="btc"),labels={policy:"правила панели",btc:"купить и держать BTC",half:"постоянные 50 %"};
  el.innerHTML=`<div class="hd"><h2>Что дали правила</h2><p>${R.period?up1(R.period):R.from?`С ${dayWord(R.from)}`:""}${!R.period&&fin(m.days)?`, ${num(m.days)}${NB}${plural(m.days,"день","дня","дней")}`:""}</p></div>${best&&btc?`<p class="sum" style="margin:0 0 14px">Правила ${spc(best.pct,1)}, BTC ${spc(btc.pct,1)}.${m.split?` Разница ${sgn(m.split.gap,1)}${NB}п.п.: ${sgn(m.split.level,1)} — потому что доля была меньше, ${sgn(m.split.timing,1)} — выбор момента${m.split.costs===null?"":`, ${sgn(m.split.costs,1)} — издержки`}.`:""}</p>`:""}${R.nav.length?'<figure class="fig" id="nav"></figure>':""}
    <div class="scroll"><table class="res sum" style="max-width:none">${th}<tbody>${m.main.map(row).join("")}</tbody></table></div>${count?`<details class="more" data-more="lines"${ui()["more-lines"]?" open":""}><summary><b>Ещё ${count} ${plural(count,"линия","линии","линий")}</b>: ориентиры, кандидаты, разбор вклада, исполнение</summary><div class="scroll"><table class="res">${th}<tbody>${m.rest.map(g=>`<tr class="sep"><td colspan="9">${esc(g.title)}</td></tr>${g.rows.map(row).join("")}`).join("")}</tbody></table></div>
    <p class="zero">Состояние: ${esc(m.status)}.${fin(m.next)?` Следующая проверка — день ${m.next}.`:""}${m.inv?` К порогам расследования (с ${m.inv.fromDay}-го дня): отставание от постоянных 50 % ${num(m.inv.ret,1)} п.п. при пороге ${num(m.inv.retLimit)}, разрыв Sharpe с лучшим ориентиром ${num(m.inv.sharpe,1)} при пороге ${num(m.inv.sharpeLimit,2)}.`:""}${m.revisions?` Пересмотры данных: ${esc(m.revisions)}.`:""}${m.corrections.map(x=>` Поправка: ${esc(x)}.`).join("")}</p></details>`:""}`;
  const f=el.querySelector("#nav");if(f)draw(f,()=>returns(R.nav,{w:f.clientWidth,phone:PHONE(),labels}));
}
/* ЖУРНАЛ СМЕН ДОЛИ */
function renderLog(now=clock()){
  const log=V.changeLog(SNAP).reverse(),life=V.lifeOf(SNAP),more=log.length-LOG_N,mon=SNAP.monitoring||{};
  $("logSum").textContent=log.length?`${fin(mon.target_changes)?mon.target_changes:log.length} ${plural(fin(mon.target_changes)?mon.target_changes:log.length,"смена","смены","смен")}${fin(mon.days_elapsed)?` за ${num(mon.days_elapsed)} ${plural(mon.days_elapsed,"день","дня","дней")}`:""}${life?`, обычно доля живёт ${life}`:""}`:"";
  $("changeLog").innerHTML=log.length?`<div class="lh"><span>Когда</span><span>Доля, %</span><span>BTC, $</span><span>Прожила</span><span>Почему</span><span></span></div>${log.slice(0,LOG_N).map(x=>`<details><summary><span>${dayMon(x.t)} <span class="q">${hm(x.t)}</span></span><span><i class="${x.to>x.from?"up":"dn"}">${x.to>x.from?"↑":"↓"}</i> ${num(x.from)} → <b>${num(x.to)}</b></span><span>${x.price===null?"—":num(Math.round(x.price))}</span><span class="q">${x.life==null?"действует":V.span(x.life)}</span><span>${esc(x.cause||"—")}${x.gate?", решение было на паузе":""}</span><span class="chev"></span></summary><p>${esc(x.detail?up1(x.detail)+".":"Подробностей в журнале нет.")}</p></details>`).join("")}${more>0?`<button class="btn" data-act="more" type="button">Ещё ${Math.min(10,more)}</button>`:""}`:'<p class="q">Доля ещё не менялась.</p>';
}
/* ДАННЫЕ */
const SRC_WORD={ok:"работает",partial:"частично",stale:"устарел",fail:"не отвечает",mock:"пробный"};
function renderSources(now=clock()){
  const D=V.dataOf(SNAP,now),el=$("sources"),when=s=>`наблюдение ${esc(ago(s.observed,now))}, загружено ${esc(ago(s.fetched,now))}`,src=s=>`<div><b><i class="led ${s.state==="ok"?"":s.state==="fail"?"bad":"warn"}"></i>${esc(s.id)}</b> <span class="q">${SRC_WORD[s.state]}</span><p>${when(s)}${s.error&&!s.legs.length?`. ${esc(s.error)}`:""}</p>${s.legs.length?`<p>${s.legs.map(l=>`${esc(l.name)}: ${l.ok?"работает":`не отвечает${l.error?` (${esc(l.error)})`:""}`}`).join("; ")}</p>`:""}<p>${links(s.urls)}</p></div>`;
  el.innerHTML=`<div class="hd"><h2>Можно ли верить данным</h2><p>${D.live} из ${D.total} ${plural(D.total,"источника","источников","источников")} отвечают, снимок ${esc(D.age)}</p></div><ul class="warnl">${[...D.reasons.map(x=>`Качество снижено: ${x}`),...D.notes].map(x=>`<li>${esc(x)}.</li>`).join("")||"<li style=\"padding-left:0\">Оговорок нет: все голосующие показатели на месте и свежие.</li>"}</ul>${D.coverage.length?`<p class="zero">Полнота данных: ${D.coverage.map(c=>`${esc(c.label)} ${c.pct}${NB}%`).join(", ")}.</p>`:""}<details class="more" data-more="sources"${ui()["more-sources"]?" open":""}><summary><b>Все источники</b>${D.bad.length?`, с замечаниями: ${D.bad.length}`:""}</summary><div class="src">${[...D.bad,...D.sources.filter(s=>!D.bad.includes(s))].map(src).join("")}</div></details>`;
}

/* УПРАВЛЕНИЕ */
const themeWord=()=>{$("themeWord").textContent=document.documentElement.dataset.theme==="dark"?"Светлая":"Тёмная"};themeWord();
$("themeBtn").onclick=()=>{const next=document.documentElement.dataset.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=next;window.__theme.remember(next);themeWord()};
$("refresh").onclick=()=>location.reload();
addEventListener("click",e=>{const a=e.target?.closest?.("[data-act]")?.dataset.act;if(a==="reload")refresh();else if(a==="more"){LOG_N+=10;renderLog()}});
addEventListener("toggle",e=>{const d=e.target;if(!d?.dataset)return;if(d.dataset.more)uiSave("more-"+d.dataset.more,d.open);if(d.classList.contains("row")){if(d.open){OPEN.add(d.dataset.id);fillRow(d)}else OPEN.delete(d.dataset.id)}},true);
// Полоса разделов показывает долю, когда решение уехало за верх экрана.
const stick=()=>$("bar").classList.toggle("stuck",$("strategy").getBoundingClientRect().bottom<50);addEventListener("scroll",stick,{passive:true});stick();
let rsz=null,WID=innerWidth;addEventListener("resize",()=>{if(innerWidth===WID)return;WID=innerWidth;clearTimeout(rsz);rsz=setTimeout(()=>{if(SNAP)render()},200)});
mountAi($,()=>SNAP);
setInterval(refresh,V.POLL_MS);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh()});refresh();

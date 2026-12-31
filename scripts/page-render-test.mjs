/*
 * СТРАНИЦА ЦЕЛИКОМ, без браузера: app.mjs исполняется на простейшей подмене документа и раскладывает синтетический снимок по местам. Проверяется
 * то, чего не видят тесты чистых функций: какое число стоит на карточке, что пропадает на паузе, что делают кнопки, касание и клавиши. Каждый
 * случай — свежая загрузка модуля со своими часами.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DAY, NOW, days, snap } from "./page-fixture.mjs";
const plain=s=>String(s).replaceAll("\u00a0"," ").replaceAll("\u2060",""),bare=s=>plain(s).replace(/<[^>]+>/g," ").replace(/\s+/g," ").replace(/ ([,.])/g,"$1").trim(),html=readFileSync(new URL("../docs/index.html",import.meta.url),"utf8"),IDS=new Set([...html.matchAll(/ id="([\w-]+)"/g)].map(m=>m[1]));
function dom(){
  const made=new Map(),win={},on=(bag,t,f)=>(bag[t]??=[]).push(f);let focused=null;
  const el=id=>{const h={},c=new Set(),e={id,innerHTML:"",textContent:"",hidden:false,value:"",style:{},dataset:{},open:false,childElementCount:0,clientWidth:1104,handlers:h,classList:{add:(...a)=>a.forEach(x=>c.add(x)),remove:(...a)=>a.forEach(x=>c.delete(x)),toggle:(x,v)=>v?c.add(x):c.delete(x),contains:x=>c.has(x)},
    getBoundingClientRect:()=>({width:1104,left:0,top:0}),addEventListener:(t,f)=>on(h,t,f),setAttribute(){},appendChild(){},remove(){},contains:()=>false,focus(){focused=id},querySelectorAll:()=>[],
    querySelector:q=>q.startsWith("[")&&e.innerHTML.includes(q.replace(/^\[([\w-]+)="([^"]*)"\].*$/,'$1="$2"'))?{focus(){focused=q}}:null};let cls="";Object.defineProperty(e,"className",{get:()=>cls,set:v=>{cls=v}});return e};
  const get=id=>{if(!IDS.has(id)&&![...made.values()].some(e=>e.innerHTML.includes(`id="${id}"`))){made.delete(id);return null}if(!made.has(id))made.set(id,el(id));return made.get(id)}; // элемент из разметки раздела живёт, пока раздел его содержит
  const body=el("body"),doc={};globalThis.document={getElementById:get,querySelector:()=>null,querySelectorAll:()=>[],body,documentElement:{dataset:{theme:"light"}},createElement:()=>el("new"),addEventListener:(t,f)=>on(doc,t,f),visibilityState:"visible",title:""};
  Object.assign(globalThis,{window:globalThis,innerWidth:1280,location:{reload(){}},localStorage:{getItem:()=>null,setItem(){},removeItem(){}},addEventListener:(t,f)=>on(win,t,f),setInterval:()=>0});window.__theme={remember(){}};window.__first=null;
  return{$:get,body,fire:(t,e={})=>{for(const f of [...(win[t]??[]),...(doc[t]??[])])f(e)},focused:()=>focused,on:(id,t,e)=>{for(const f of get(id).handlers[t]??[])f(e)}};
}
let N=0,OFF=0;const real=Date.now.bind(Date);Date.now=()=>real()+OFF; // часы вкладки идут, только когда их двигает случай
const settle=()=>new Promise(r=>setTimeout(r,5));
async function open(S,{late=0,fail=false,archive=false}={}){
  const D=dom();window.__shift=Date.now()-NOW-late;let now=S;
  globalThis.fetch=async u=>{if(String(u).includes("archive"))return{ok:!!archive,status:archive?200:404,json:async()=>JSON.parse(readFileSync(new URL("../docs/market-archive-v1.json",import.meta.url),"utf8")),headers:{get:()=>null}};if(fail)throw new Error("нет сети");return{ok:true,status:200,json:async()=>structuredClone(now),headers:{get:()=>null}}};
  await import(`../docs/app.mjs?${++N}`);await settle();const t=id=>bare(D.$(id)?.innerHTML??"");
  const click=(d)=>D.fire("click",{target:{closest:()=>({dataset:d})}});
  return{...D,t,click,shift:h=>{OFF+=h*36e5},next:async s=>{now=s;OFF+=60e3;D.fire("visibilitychange");await settle()}};
}
const base={liquidity:.5,conditions:-.5,stress:0,etf:-.5,stablecoins:-1.5,institutional:-1,network:0,activity:-.5,miners:-1,exchange_supply:0},rows=[...days(60,-1.5),...days(30,-2),...days(40,-1)],log=(...a)=>({health:{operational_status:"healthy"},daily:[],target_change_log:a.map(([d,h,from,to,on=[]])=>({t:new Date(Math.floor(NOW/DAY-d)*DAY+h*36e5).toISOString(),from_pct:from,to_pct:to,price:5e4,overlays_from:[],overlays_to:on,strategic_from:"defensive",strategic_to:"defensive"}))}),make=o=>snap({rows,d:68100,w:70000,...o,live:{...base,...o?.live}});
const errors=[];console.error=(...a)=>errors.push(a.map(String).join(" "));

// Обычный день: доля и балл — свои числа, справка о прошлом — в своём порядке, история — с датами.
{
  const P=await open(make({monitoring:log([20,6.2,45,5])}));assert.match(P.t("strategy"),/^Доля биткоина от вашего лимита 5 % Держать, ничего делать не нужно/);assert.equal(P.$("strategy").className,"card");assert.match(P.t("score"),/^Балл рынка −28 Рынок слабый, но давление спадает/);assert.equal(plain(document.title),"5 % — Держать. Bitcoin");
  assert.match(P.t("go"),/18 раз из 25 с 2018 года балл снова пошёл вниз, 7 раз поднялся выше нуля/);assert.match(P.$("go").innerHTML,/flex:18"><\/i><i style="flex:7"/);assert.match(P.t("go"),/За месяц \+22 лучше, было −50/);
  assert.match(plain(P.$("cap2").textContent),/доля может подняться до 20 %.*поднимет её до 40 %/);assert.match(P.$("leg").innerHTML,/ln-p"[^>]*\/><\/svg>цена</);assert.match(P.$("leg").innerHTML,/ln-w"[^>]*\/><\/svg>средняя за 200.недель/);assert.match(P.$("leg").innerHTML,/ln-d"[^>]*\/><\/svg>средняя за 200.дней/);
  assert.equal(P.$("range").hidden,true,"без архива длинных периодов нет");assert.match(P.t("simCard"),/^Доля сейчас 5 %/);assert.match(P.t("change"),/Остальное остаётся как сейчас/);
  // переключатели: доля, фокус, новый снимок не сбрасывает выбор, возврат
  P.click({if:"cycle",to:"neutral"});assert.match(P.t("simCard"),/^Доля станет 20 % Вниз тянет только спрос\. Нужны два таких дня подряд\.$/);assert.equal(P.$("simBack").style.visibility,"visible");assert.ok(P.focused().includes("cycle"));
  await P.next({...make({monitoring:log([20,6.2,45,5])}),price:51777,generated_at:new Date(NOW+3e4).toISOString()});assert.match(P.t("simCard"),/^Доля станет 20 %/,"новый снимок не сбрасывает переключатели");assert.match(plain(P.$("price").textContent),/^51 777/,"новый снимок пришёл");
  await P.next({...make({live:{liquidity:1,conditions:1,stress:1},monitoring:log([20,6.2,45,5])}),price:51888,generated_at:new Date(NOW+9e4).toISOString()});const on=(k,v)=>new RegExp(`data-if="${k}" data-to="${v}" aria-pressed="true"`);assert.match(P.$("simRows").innerHTML,on("macro","supportive"),"нетронутое — из нового снимка");assert.match(P.$("simRows").innerHTML,on("cycle","neutral"),"нажатое помнится");
  {const X=make({monitoring:log([20,6.2,45,5])}),at=m=>new Date(NOW+m*6e4).toISOString();await P.next({...X,generated_at:at(3),monitoring:{...X.monitoring,health:{operational_status:"degraded"}}});assert.equal(P.$("simCard"),null);await P.next({...X,generated_at:at(4)});assert.match(P.t("simCard"),/^Доля сейчас 5 %/,"после паузы — нынешние условия");P.click({if:"cycle",to:"neutral"})}P.click({act:"if-reset"});assert.match(P.t("simCard"),/^Доля сейчас 5 %/);assert.ok(P.focused().includes("aria-pressed"));
}
// Пол держит долю: на карточке — доля из решения, а не ступень режима. Продажа красит карточку.
{
  const P=await open(make({close:44000,st:{s:"defensive",cf:1},monitoring:log([0,6.2,5,40,["capitulation_floor"]])}));assert.match(P.t("strategy"),/лимита 40 % Начать .*Докупать до 40 %/);assert.equal(P.$("plan").hidden,false);assert.match(P.t("plan"),/1-я часть, \+11,7 %/);assert.match(P.t("simCard"),/^Доля сейчас 40 %/);
  const Q=await open(make({monitoring:log([0,6.2,45,5])}));assert.equal(Q.$("strategy").className,"card act-cut");assert.match(Q.t("strategy"),/5 % Нужно продать Сократить до 5 % Сразу, одной сделкой/);
}
// Куда доля пойдёт завтра — на карточке, а не только внизу страницы.
{
  const at=k=>new Date(Date.parse("2027-01-11T06:00:00Z")+k*DAY).toISOString(),P=await open(make({live:{etf:0},st:{s:"defensive"},monitoring:log([20,6.2,45,5]),target_path:{price_usd:5e4,from_pct:5,until:at(60),near:[],steps:[40,60,80].map((v,k)=>({at:at(k),target_pct:v,base_target_pct:5,strategic:"defensive",overlays:["recovery_floor"]}))}}));assert.match(P.t("strategy"),/лимита 5 % Держать, ничего делать не нужно Завтра доля поднимется до 40 %, затем до 60 и 80 %, если данные не изменятся\./);
}
// ПАУЗА: доли нет нигде — ни числом, ни в условиях, ни в уровнях, ни у выбранного дня. Она же — у вкладки, пролежавшей без снимков.
const silent=P=>{for(const id of ["strategy","plan","cap2","why","change","simCard","cap","gMoney"]){const x=id==="cap2"?plain(P.$(id).textContent):P.t(id);if(P.$(id)?.hidden)continue;assert.doesNotMatch(x.replace(/Доля биткоина от вашего лимита|на \d+ %/g,""),/\d %|дол[яюи] (может|подним|опуст|ниже|по прав)/i,`пауза: ${id} — ${x}`)}assert.equal(P.$("plan").hidden,true)};
{
  const on=make({close:44000,st:{s:"defensive",cf:1},monitoring:log([0,6.2,5,40,["capitulation_floor"]])}),P=await open({...on,monitoring:{...on.monitoring,health:{operational_status:"degraded"}}});assert.match(P.$("strategy").className,/off/);silent(P);P.on("plot","pointerdown",{clientX:300,pointerType:"touch"});silent(P);
  const Q=await open(on);assert.match(Q.t("simCard"),/^Доля сейчас 40 %/);Q.click({if:"cycle",to:"neutral"});Q.shift(5);Q.fire("visibilitychange");await settle();assert.match(Q.$("strategy").className,/off/,"снимок старше трёх часов");silent(Q);
}
// ВЫБРАННЫЙ ДЕНЬ: касание держится, доля — после решения этого дня; касание мимо и Escape убирают; стрелки ходят по дням.
{
  const P=await open(make({monitoring:log([50,6.21,45,40],[30,6.1,40,5])})),plot=P.$("plot"),x=i=>1+i/130*(1104-236-8);
  const tap=(i,inside=true)=>{const e={clientX:x(i),pointerType:"touch",target:{},composedPath:()=>inside?[plot]:[]};if(inside)P.on("plot","pointerdown",e);P.fire("pointerdown",e)};
  assert.match(P.t("cap"),/^Балл по дням/);tap(80);assert.match(P.t("cap"),/^21 ноября, доля по правилам была 40 %$/);tap(79);assert.match(P.t("cap"),/^20 ноября$/,"до первой записи журнала доли нет");tap(100);assert.match(P.t("cap"),/^11 декабря, доля по правилам была 5 %$/);assert.match(P.t("gScore"),/балл в этот день/);
  tap(0,false);assert.match(P.t("cap"),/^Балл по дням/,"касание мимо");const key=k=>P.on("plot","keydown",{key:k,preventDefault(){}});key("ArrowLeft");assert.match(P.t("cap"),/^9 января/);key("PageUp");assert.match(P.t("cap"),/^2 января/);key("Escape");assert.match(P.t("cap"),/^Балл по дням/);
}
// Длинные периоды: подписан день и год, архив назван архивом.
{
  const P=await open(make({monitoring:log([50,6.21,45,40],[30,6.1,40,5])}),{archive:true});await settle();assert.equal(P.$("range").hidden,false);P.click({range:"all"});assert.match(P.t("cap"),/^Балл по неделям\. До \d+ \S+ 2026 года восстановлен по архиву$/);P.on("plot","pointerdown",{clientX:0,pointerType:"touch"});assert.equal(P.t("cap"),"8 мая 2018");
}
// Показатели: стрелка и слово — в одну сторону.
{
  const S=make({live:{etf:-1,stablecoins:-.5}});S.metrics=[["etf_regime","demand","etf",-1],["stablecoin_regime","demand","stablecoins",-.5]].map(([id,block,family,score])=>({id,block,family,score,name:id,value:"—",vote:true,strategic:true,url:"https://example.com",observed_at:S.generated_at}));S.score_days.fam.etf=S.score_days.fam.etf.slice(0,60)+"e".repeat(70);const P=await open(S),r=[...P.$("blocks").innerHTML.matchAll(/<details class="row" data-id="(\w+)".*?<span class="sc">(.*?)<\/span><\/summary>/gs)].map(m=>[m[1],bare(m[2])]);assert.deepEqual(r,[["etf_regime","−1 ↓ хуже"],["stablecoin_regime","−0,5 ↑ лучше"]]);
}
// Нет связи при первом открытии: слова есть, пустых разделов нет.
{const P=await open(null,{fail:true});assert.match(P.t("strategy"),/Снимок недоступен/);assert.ok(P.body.classList.contains("empty"));}
assert.deepEqual(errors,[],"страница не писала ошибок");
console.log("page-render-test: карточка, пауза, переключатели, выбор дня, периоды OK");process.exit(0);

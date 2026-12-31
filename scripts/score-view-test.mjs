/*
 * БАЛЛ РЫНКА НА СТРАНИЦЕ: ряд и его последняя точка, слова первого экрана, «куда идёт», уровни цены и переключатели — против движка,
 * строки «было → стало», графики на всех ширинах. Состояния синтетические: закоммиченный снимок эти проверки не читают.
 */
import assert from "node:assert/strict";
import * as Q from "../docs/score-view.mjs";
import * as C from "../docs/charts.mjs";
import * as V from "../docs/view.mjs";
import * as E from "../docs/policy-v3-candidate.mjs";
import { SCORE_FAMILIES, SCORE_NAMES, blockScore, encodeScore } from "../docs/score-line-v1.mjs";
import { SCORE_REFERENCE_V1 as REF } from "../docs/score-reference-v1.mjs";
import { POLICY_SUITE_V3 } from "../docs/policy-suite-v3.mjs";
const DAY=864e5,eq=(a,b,m="не равно")=>assert.deepEqual(a,b,`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`.slice(0,700)),plain=s=>String(s).replaceAll("\u00a0"," ").replaceAll("\u2060",""),NOW=Date.parse("2027-01-10T09:30:00Z"),mute=E.POLICY_V3_CANDIDATE.scoring.non_voting_families,LAD=E.POLICY_V3_CANDIDATE.ladder,CAP=E.POLICY_V3_CANDIDATE.capitulation_floor_pct;
const NEUTRAL={liquidity:0,conditions:0,stress:0,etf:0,stablecoins:0,institutional:0,valuation:0,network:0,activity:0,miners:0,trend:0},byBlock=f=>Object.fromEntries(Object.entries(SCORE_FAMILIES).map(([b,l])=>[b,Object.fromEntries(l.map(k=>[k,f[k]]))]));
const engine=(f,{rec="calm",shock="calm"}={})=>E.strategicCandidateV1Port({families:byBlock(f),criticalOk:true,macroShockState:shock,distributionState:"calm",recoveryState:rec,exclude:mute});
// rows — баллы по дням от старых к новым (последний — вчера), live — семьи нынешнего снимка.
function snap({rows=[],live=NEUTRAL,price=50000,prices,lines=true,p=40,deep=40,target,trend={close_usd:50000,to_20w_pct:-20,to_200d_pct:-10,to_200w_pct:5},facts=null,rule=45000,...o}={}){
  const n=rows.length,from=new Date(Math.floor(NOW/DAY-n)*DAY).toISOString().slice(0,10),fam=Object.fromEntries(SCORE_NAMES.map(k=>[k,rows.map(r=>r===null?"-":encodeScore(r[k])).join("")])),families=byBlock(live),blocks=E.blockScoresV1Port(families,mute),state=engine(live),R=Object.fromEntries(Object.entries(LAD).map(([k,v])=>[k,v]));
  return{version:"9.9.9",generated_at:new Date(NOW).toISOString(),price,regime:{strategic:state,tactical:"balanced"},regime_meta:{strategic:{state,candidate:state}},
    decision:{policy_id:POLICY_SUITE_V3.id,status:"actionable",target_pct:target??LAD[state],base_target_pct:LAD[state],binding_overlays:[],regime_targets_pct:R,inputs:{mvrv_percentile:p,mvrv_percentile_deep:deep,deep_window_used:true,next_fix_at:"2027-01-11T06:00:00Z"}},
    live_inputs:{families,blocks:Object.fromEntries(Object.entries(blocks).map(([k,v])=>[k,v])),candidate:state,mvrv_percentile:p,mvrv_percentile_deep:deep,deep_window_used:true,cheap:p<=10&&deep<=10,recovery:{state:"calm",anchor:false,supports:1},macro_shock_state:"calm",detectors:{}},
    blocks:{},metrics:[],detectors:[],rule_facts:{trend},valuation_levels:{deep:{used:true},levels:[{key:"capitulation_floor",rule_price_usd:rule}]},
    score_days:{from,price:rows.map((r,i)=>r===null?null:prices?.[i]??60000),fam,facts:facts??[]},price_lines:lines?{from,ma_200w:rows.map((_,i)=>40000+i*10),ma_200d:rows.map(()=>55000),cost:rows.map(()=>48000)}:null,...o};
}
const all=v=>Object.fromEntries(SCORE_NAMES.map(k=>[k,v])),days=(n,v)=>Array.from({length:n},()=>all(v));

// РЯД: последняя точка — нынешний снимок; пропуски не рисуются; без входов правила остаётся запись дня; без истории — одна точка.
{
  const S=snap({rows:[...days(40,-1),null,null,...days(40,-.5)],live:all(0)}),X=Q.scoreOf(S);eq([X.days.length,X.now.s,X.days.at(-2).s,X.live],[81,0,-25,true]);eq([X.now.l,X.days[0].l.w],[{w:40000+81*10,d:55000,c:48000},40000]);
  assert.ok(X.days.every((d,i)=>i===0||d.t>X.days[i-1].t),"время растёт");eq(X.ago(30).s,-25);eq(X.ago(79).s,-50);eq(X.ago(400),null);
  const own=structuredClone(S);own.score_days.price.push(51000);for(const k of SCORE_NAMES)own.score_days.fam[k]+="a";eq(Q.scoreOf(own).days.length,81,"запись сегодняшнего дня уступает нынешнему снимку");
  const dead=Q.scoreOf({...S,live_inputs:null});eq([dead.live,dead.now.s,dead.days.length],[false,-25,80]);eq(Q.scoreOf({...S,score_days:null,price_lines:null}).days.length,1);eq(Q.scoreOf({generated_at:S.generated_at}),null);eq([Q.headOf(null),Q.goOf(null),Q.plotOf(null),Q.dirsOf(S,null),Q.familyRow(null,"etf_regime")],[null,null,null,[],null]);
  for(const bad of [{score_days:"x"},{score_days:{}},{score_days:{from:"?",price:[1],fam:{}}},{price_lines:{}},{price_lines:"x"}])assert.doesNotThrow(()=>{const B={...S,...bad},Y=Q.scoreOf(B);Q.headOf(Y);Q.goOf(Y);Q.plotOf(Y,null,"days");Q.priceSense(B,Y);Q.dirsOf(B,Y)});
}
// СЛОВА ПЕРВОГО ЭКРАНА на границах уровня и хода.
{
  const say=(was30,was7,now)=>{const X={now:{s:now},ago:k=>k===7?was7===null?null:{s:was7}:was30===null?null:{s:was30}};return Q.headOf(X)};
  for(const[a,b,c,t]of [[-46,-28,-27.5,"Рынок слабый, но давление спадает"],[-46,-10,-27.5,"Рынок слабый, но улучшение прервалось"],[0,-20,-27.5,"Рынок слабый, и давление растёт"],[0,-40,-27.5,"Рынок слабый, но ухудшение остановилось"],[-27,-27,-27.5,"Рынок слабый, и за месяц мало что изменилось"],[-10,0,12,"Перевеса на рынке нет, и условия улучшаются"],[40,30,25,"Рынок сильный, но условия ухудшаются"],[40,52,55,"Рынок очень сильный, и условия улучшаются"],[-90,-60,-55,"Рынок очень слабый, но давление спадает"],[null,null,-20,"Рынок слабый"],[null,null,-19.9,"Перевеса на рынке нет"],[null,null,20,"Рынок сильный"]])eq(say(a,b,c).title,t);
  eq([plain(say(-46,-28,-27.5).text),plain(say(0,-10,-27.5).text),plain(say(0,-10,0).text)],["Ниже нуля условия против роста. За последнюю неделю балл почти не сдвинулся.","Ниже нуля условия против роста. За последнюю неделю балл опустился на 18.","Ноль — силы равны. За последнюю неделю балл поднялся на 10."]);
}
// КУДА ИДЁТ: прошлые случаи — только ниже нуля и лучше, чем 28 дней назад.
{
  const g=(rows,live)=>Q.goOf(Q.scoreOf(snap({rows,live})));const up=g([...days(60,-2),...days(40,-1)],all(-1));eq(up.terms.map(t=>[t.title,t.d,t.word,t.line.length]),[["За неделю",0,"почти на месте",8],["За месяц",0,"почти на месте",31],["За три месяца",50,"лучше",91]]);
  const mid=g([...days(80,-2),...days(12,-1)],all(-1));eq(mid.past,{total:REF.improving.total,fell:REF.improving.fell,crossed:REF.improving.crossed});eq(g([...days(80,0),...days(12,-1)],all(-1)).past,null,"хуже, чем раньше, — справки нет");eq(g([...days(80,-2),...days(12,-1)],all(1)).past,null,"выше нуля — справки нет");eq(g(days(4,-1),all(-1)).terms.length,0);
}
// ПЕРЕКЛЮЧАТЕЛИ против движка: все зоны трёх направлений и три состояния оценки.
{
  const Z={adverse:-1,neutral:0,supportive:1};let n=0;
  for(const macro of Q.ZONES)for(const demand of Q.ZONES)for(const cycle of Q.ZONES)for(const val of Q.VALS){
    const v=val==="dear"?-1:0,o=cycle==="adverse"?-2:cycle==="supportive"?2:v===0?0:.25,f={...all(0),liquidity:Z[macro],conditions:Z[macro],stress:Z[macro],etf:Z[demand],stablecoins:Z[demand],institutional:Z[demand],valuation:v,network:o,activity:o,miners:o,trend:o},s=engine(f),want=E.allocationDecisionV3({strategic:s,cheap:val==="cheap"}).target_pct,got=Q.whatIf({macro,demand,cycle,val});
    eq(got.pct,want,`${macro}/${demand}/${cycle}/${val}`);assert.ok(got.text.endsWith(".")&&!/undefined|\.\./.test(got.text));eq(got.floor,val==="cheap"&&LAD[s]<CAP);n++}
  eq(n,81);
  for(const live of [all(0),all(-1),{...all(0),etf:-2,stablecoins:-1},{...all(.5),valuation:0}]){const S=snap({rows:days(10,0),live});eq(Q.whatIf(Q.whatIfNow(S)).pct,S.decision.target_pct,"нынешние условия дают нынешнюю долю")}
  eq([Q.whatIfNow(snap({live:all(0),p:3,deep:5})).val,Q.whatIfNow(snap({live:{...all(0),valuation:-1}})).val,Q.whatIfNow({...snap({live:all(0)}),live_inputs:null}),Q.whatIfNow({...snap({live:all(0)}),regime:{strategic:"emergency"}})],["cheap","dear",null,null]);
}
// УРОВНИ ЦЕНЫ против движка: сколько станет, если тренд перестанет быть минусом, а остальное не изменится.
{
  let lifted=0,total=0;const vals=[-2,-1,-.5,0,.5,1];let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648,pick=()=>vals[Math.floor(rnd()*vals.length)];
  for(let i=0;i<600;i++){const live={...Object.fromEntries(SCORE_NAMES.map(k=>[k,pick()])),trend:-1,valuation:[0,0,1,-1][i%4]},S=snap({live}),M=Q.priceMoves(S),want=LAD[engine({...live,trend:0})],now=S.decision.target_pct;total++;if(want>now){lifted++;eq([M.up?.pct,M.up?.line],[want,"d"],JSON.stringify(live))}else eq(M.up,null,JSON.stringify(live));eq(M.down,now<CAP?{usd:45000,pct:CAP}:null)}
  assert.ok(lifted>20&&lifted<total,`подъём проверен на ${lifted} из ${total}`);
  const S=snap({live:{...all(0),etf:-2,stablecoins:-1,trend:-1,miners:-1,activity:-.5}});eq([S.decision.target_pct,Q.priceMoves(S).up.pct],[5,20]);assert.ok(Math.abs(Q.priceMoves(S).up.usd-50000/.9)<1);eq(Q.priceMoves({...S,rule_facts:{trend:{close_usd:5e4,to_20w_pct:-3,to_200d_pct:-10}}}).up.line,"w20","ближайшая из двух средних");
  eq(Q.priceMoves({...S,rule_facts:{trend:{close_usd:5e4,to_20w_pct:3,to_200d_pct:-10}}}).up,null);eq(Q.priceMoves({...S,rule_facts:null}).up,null);eq(Q.priceMoves({...S,live_inputs:null}),{up:null,down:null});eq(Q.priceMoves({...S,price:44000}).down,null,"цена уже ниже порога");
  const X=Q.scoreOf({...S,score_days:snap({rows:days(40,0)}).score_days,price_lines:{...snap({rows:days(40,0)}).price_lines,ma_200w:Array(40).fill(61000)}});eq(plain(Q.priceSense(S,X)),"Цена ниже обеих длинных средних: рынок слабее своего обычного уровня. Средний владелец биткоина в прибыли всего на 4 %. Если цена удержится выше 55,6 тыс. $, доля может подняться до 20 %. Закрытие дня ниже 45,0 тыс. $ поднимет её до 40 %.");
  assert.doesNotMatch(Q.priceSense(S,X,false),/дол[яю]/,"на паузе о доле ни слова");eq([plain(Q.linesOf(S).names.m),plain(Q.linesOf(S,false).names.m),Q.linesOf(S).mark],["ниже — доля 40 %","порог «дёшево»",45000]);
}
// НАПРАВЛЕНИЯ: «чего не хватает» — наименьшая прибавка, после которой зона перестаёт быть неблагоприятной.
for(const live of [all(-2),all(-1),{...all(0),etf:-1,stablecoins:-1,institutional:-1},{...all(0),trend:-1,miners:-1,activity:-.5},{...all(0),liquidity:-1,conditions:-.5}]){
  const S=snap({rows:days(40,-1),live}),X=Q.scoreOf(S);for(const d of Q.dirsOf(S,X)){eq(d.band,V.bandOf(blockScore(d.id,k=>live[k])));if(d.band!=="adverse"){eq(d.need,null);continue}const n=SCORE_FAMILIES[d.id].length,at=x=>V.bandOf(Math.round((d.v+x*50/n)*1e6)/1e6);assert.ok(at(d.need)!=="adverse"&&at(d.need-.5)==="adverse",`${d.id}: ${d.v}, прибавка ${d.need}`);assert.match(plain(d.text[1]),/прибавят вместе [\d,]+ балл/)}
}
eq([[1,0,0],[1,1,0],[1,1,1],[0,0,2],[0,2,2],[0,0,0]].map(a=>Q.dirsTitle(a.map(x=>({band:["neutral","adverse","supportive"][x]})))),["Одно направление из трёх тянет вниз","Два направления из трёх тянут вниз","Все три направления тянут вниз","Одно направление из трёх поддерживает рост","Два направления из трёх поддерживают рост","Ни одно направление не перевешивает"]);
// БЫЛО → СТАЛО.
{
  const was=[[1.5],[19,1.9],[24],[-96000],[-5.2],[-6],[4.8,17.1],[9.2],[4.3,-17.4],[-21.8],[-16.7]],metrics=[{id:"liquidity_regime",delta:"4н 0.5% · 13н 1.5%"},{id:"financial_conditions",delta:"TIPS 1 б.п. · USD 1.0%"},{id:"system_stress",delta:"HY 0 б.п. · VIX/VIX3M 0.84"},{id:"etf_regime",delta:"5д 7 тыс. BTC · 20д -33 тыс. BTC"},{id:"stablecoin_regime",delta:"30д -0.3% · 90д -8.0%"},{id:"network_activity",delta:"адреса 3.3% · tx -10.9%"},{id:"miner_regime",delta:"revenue/hash 30д -25.2%"}];
  const S=snap({rows:[...days(9,-1),...days(31,-1)],live:{...all(-1),liquidity:.5,etf:-2},metrics,facts:Array(33).fill(was),trend:{close_usd:5e4,to_200d_pct:-26.7,to_20w_pct:-28.7}}),X=Q.scoreOf(S),r=id=>Q.familyRow(X,id),t=id=>plain(r(id).text);
  eq(t("liquidity_regime"),"Растёт медленнее: за 4 недели +0,5 %, месяц назад было +1,5 %.");eq(t("stablecoin_regime"),"Сокращаются медленнее: за 30 дней −0,3 %, месяц назад было −5,2 %.");eq(t("etf_regime"),"За 20 торговых дней −33 тыс. BTC, месяц назад было −96 тыс. BTC.");eq(t("system_stress"),"Надбавка за риск за 4 недели не изменилась, месяц назад +24 б.п.");eq(t("trend_regime"),"К средней за 200 дней −27 %, месяц назад −17 %.");
  eq([r("liquidity_regime").word,r("etf_regime").word,r("miner_regime").word,r("exchange_supply"),r("institutional_quality").text],["лучше","хуже","без перемен",null,null]);
  const bare=Q.scoreOf({...S,score_days:{...S.score_days,facts:[]}});eq(plain(Q.familyRow(bare,"stablecoin_regime").text),"За 30 дней −0,3 %.");eq(Q.familyRow(Q.scoreOf({...S,metrics:[]}),"etf_regime").text,null);
  eq(Q.rowsTitle(X),"Один показатель стал лучше за месяц, один — хуже");eq(Q.rowsTitle(Q.scoreOf(snap({rows:days(40,0),live:all(0)}))),"За месяц показатели не сдвинулись");eq(Q.rowsTitle(Q.scoreOf(snap({rows:days(40,0),live:all(-1)}))),"Одиннадцать показателей стали хуже за месяц, лучше — ни один");eq(Q.rowsTitle(null),"Показатели");
}
// СПРАВКА, ОПЦИОНЫ, ИТОГ.
for(let s=-100;s<=100;s+=.5){const r=Q.levelRows({now:{s}}).rows;eq(r.filter(x=>x.on).length,1,`балл ${s}`)}eq(Q.levelRows(null).rows.some(x=>x.on),false);
{
  const O=(e)=>({outlook:{horizons:[{expiry:"2027-01-29",range68:[43784,59288]}],trail:[{t:"x",e:{"2027-01-29":e}}]}}),D=Q.distOf(O([35000,5000,967,929,806,572,309,133,48,17,7]))[0];eq(Math.round(D.bins.reduce((a,b)=>a+b.p,0)*10),1000);eq([D.bins[0],D.bins.at(-1).lo,D.bins.length],[{lo:null,hi:35000,p:100-96.7},75000,10]);eq(plain(Q.distNote(D,51234)),"Шансы в процентах, цена в тысячах долларов. Выделен столбец с нынешней ценой, 51,2. Две трети исходов — от 44 до 59.");
  for(const bad of [null,[35000,5000,900,950,1,1],[35000,0,9,8,7],[1,2,3],[35000,5000,900,"x",1]])eq(Q.distOf(O(bad)),[]);eq([Q.distOf({}),Q.distOf({outlook:{trail:[]}})],[[],[]]);
}
eq([[1,-5],[-1,-5],[-9,-5],[-1,5],[9,5],[2,5],[null,1]].map(a=>Q.resultTitle(...a)),["Правила сохранили деньги, биткоин подешевел","Правила потеряли меньше, чем биткоин","Правила потеряли больше, чем биткоин","Правила в минусе, биткоин подорожал","Правила заработали больше, чем биткоин","Правила заработали меньше, чем биткоин","Что дали правила"]);

// ГРАФИКИ: ничего за краями, подписи поля справа не слипаются, цвета в разметке нет, кривая не выходит за точки.
{
  const boxes=(svg,phone)=>[...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)" class="([^"]*)" text-anchor="(\w+)">([^<]*)</g)].map(m=>{const L=m[5].replace(/&\w+;/g,"x").length*(/gv/.test(m[3])?phone?8.4:9.4:7.3),x=+m[1];return{t:m[5],y:+m[2],a:m[4]==="end"?x-L:m[4]==="middle"?x-L/2:x,b:m[4]==="end"?x:m[4]==="middle"?x+L/2:x+L}});
  const good=(svg,w,why)=>{assert.doesNotMatch(svg,/NaN|undefined|Infinity|(?:fill|stroke|stop-color)="/,why);const h=+/ height="([\d.]+)"/.exec(svg)?.[1],q=boxes(svg,w<400);for(const x of q)assert.ok(x.a>=-4&&x.b<=w+4&&x.y>=8&&x.y<=h+1,`${why}: «${x.t}» вне графика ${w}: ${Math.round(x.a)}…${Math.round(x.b)}, y ${x.y}`);q.forEach((a,i)=>q.slice(i+1).forEach(b=>assert.ok(Math.abs(a.y-b.y)>=12||a.b<=b.a+3||b.b<=a.a+3,`${why}: «${a.t}» налезает на «${b.t}»`)))};
  const wave=(n,k)=>Array.from({length:n},(_,i)=>all(Math.round(Math.sin(i/k)*3)/2)),names=Q.linesOf(snap()).names,arch={from:"2018-05-08",step_days:7,price:Array.from({length:428},(_,i)=>8000+i*150),score:Array.from({length:428},(_,i)=>Math.sin(i/9)*60),ma_200w:Array.from({length:428},(_,i)=>5000+i*140),ma_200d:Array.from({length:428},(_,i)=>i%50?7000+i*150:null),cost:Array.from({length:428},(_,i)=>6000+i*110)};assert.ok(Q.archiveOk(arch)&&!Q.archiveOk({...arch,cost:[1]})&&!Q.archiveOk(null));
  for(const[n,k]of [[160,9],[160,40],[30,4],[395,20],[9,3]])for(const live of [all(-1),all(1),all(0),{...all(0),etf:.5}])for(const lines of [true,false]){
    const rows=wave(n,k);if(n>100)rows[40]=rows[41]=null;const S=snap({rows,live,lines,prices:rows.map((_,i)=>50000+Math.round(Math.sin(i/7)*9000))}),X=Q.scoreOf(S);
    for(const range of Q.RANGES)for(const[w,phone]of [[1104,false],[700,false],[335,true],[280,true]])for(const at of [null,0,3,Math.floor(n/2)])for(const mark of [null,45000,S.price]){const M=Q.plotOf(X,arch,range);if(!M)continue;const G=C.plot(M,{w,phone,at,names,mark,price:S.price}),why=`${n}/${k} ${range} ${w} ${at} ${mark}`;good(G.score,w,why+" балл");good(G.money,w,why+" цена")}
    for(const[w]of [[340],[250],[100]]){good(C.direction("d",X.days.map(d=>({t:d.t,v:d.b.demand})),-20,{w}),w,"направление");good(C.mini(X.days.map(d=>({t:d.t,v:d.s})),"neg",{w}),w,"ход");good(C.rowLine("r",X.days.map(d=>({t:d.t,v:d.p})),"pos",NOW-30*DAY,{w}),w,"ряд")}
  }
  eq(Q.plotOf(Q.scoreOf(snap({rows:days(30,0)})),null,"all").range,"days","без архива — только по дням");const L=Q.plotOf(Q.scoreOf(snap({rows:days(170,0)})),arch,"all");assert.ok(L.pts.every((p,i)=>i===0||p.t>L.pts[i-1].t)&&L.pts.at(-1).t===NOW,"архив и живой ряд идут встык");
  for(const[now,was]of [[0,null],[-2,2],[.5,1],[1,1],[null,1]])for(const w of [100,178,335]){const g=C.gauge(now,was,{w});if(now!==null)good(g,w,"шкала")}eq([C.gauge(null,1,{w:100}),C.mini([],"nil",{w:90}),C.rowLine("a",[],"nil",0,{w:90}),C.direction("a",[],-20,{w:90})],["","","",""]);eq([-1,0,2,null].map(C.toneOf),["neg","nil","pos","nil"]);
  for(const w of [520,335,280])for(const price of [20000,51000,99000])good(C.outcomes({title:"29 января",step:5000,bins:[{lo:null,hi:35000,p:3.3},...[38,123,234,263,176,85,31,10].map((p,i)=>({lo:35000+i*5000,hi:40000+i*5000,p:p/10})),{lo:75000,hi:null,p:.7}]},price,{w,phone:w<400}),w,`исходы ${w}`);
  const P=[[0,5],[1,9],[2,9],[3,1],[4,4],[5,4.5]],ys=[...C.smooth(P).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m=>+m[2]);assert.ok(Math.min(...ys)>=1&&Math.max(...ys)<=9,"кривая не выдумывает новых пиков");
  const M=Q.plotOf(Q.scoreOf(snap({rows:days(60,0)})),null,"days");eq([C.pick(M,1104,false,-50),C.pick(M,1104,false,5000)],[0,M.pts.length-1]);assert.ok(!C.plot(M,{w:900,names:{...names,p:"<img>"},price:5e4}).money.includes("<img>"),"подписи экранируются");
}
console.log("score-view-test: ряд, слова, уровни и переключатели против движка, строки, графики OK");

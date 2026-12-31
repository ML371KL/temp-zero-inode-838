/*
 * БАЛЛ РЫНКА НА СТРАНИЦЕ: ряд и его последняя точка, слова первого экрана, «куда идёт», уровни цены и переключатели — против движка,
 * строки «было → стало», графики на всех ширинах. Состояния синтетические: закоммиченный снимок эти проверки не читают.
 */
import assert from "node:assert/strict";
import * as Q from "../docs/score-view.mjs";
import * as C from "../docs/charts.mjs";
import * as V from "../docs/view.mjs";
import * as E from "../docs/policy-v3-candidate.mjs";
import { SCORE_FAMILIES, SCORE_NAMES, blockScore, marketScore } from "../docs/score-line-v1.mjs";
import { SCORE_REFERENCE_V1 as REF } from "../docs/score-reference-v1.mjs";
import { CAP, DAY, LAD, NOW, PX, all, days, future, pctOf, readAt, snap, trendOf } from "./page-fixture.mjs";
const eq=(a,b,m="не равно")=>assert.deepEqual(a,b,`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`.slice(0,900)),plain=s=>String(s).replaceAll("\u00a0"," ").replaceAll("\u2060","");
const random=seed=>{const f=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;return{f,pick:a=>a[Math.floor(f()*a.length)]}};

// РЯД: последняя точка — нынешний снимок; пропуски не рисуются; без входов правила остаётся запись дня; без истории — одна точка.
{
  const S=snap({rows:[...days(40,-1),null,null,...days(40,-.5)],live:all(0),raw:true}),X=Q.scoreOf(S);eq([X.days.length,X.now.s,X.days.at(-2).s,X.live],[81,0,-25,true]);eq([X.now.l,X.days[0].l.w],[{w:40000+81*10,d:55000,c:48000},40000]);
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
  const g=(rows,live)=>Q.goOf(Q.scoreOf(snap({rows,live,raw:true})));const up=g([...days(60,-2),...days(40,-1)],all(-1));eq(up.terms.map(t=>[t.title,t.d,t.word,t.line.length]),[["За неделю",0,"почти на месте",8],["За месяц",0,"почти на месте",31],["За три месяца",50,"лучше",91]]);
  const mid=g([...days(80,-2),...days(12,-1)],all(-1));eq(mid.past,{total:REF.improving.total,fell:REF.improving.fell,crossed:REF.improving.crossed,since:"2018"});eq(g([...days(60,-1),...days(30,-2),...days(5,-.5)],all(-.5)).past,null,"улучшение держится меньше недели — случаи считались иначе");eq(g([...days(80,0),...days(12,-1)],all(-1)).past,null,"хуже, чем раньше, — справки нет");eq(g([...days(80,-2),...days(12,-1)],all(1)).past,null,"выше нуля — справки нет");eq(g(days(4,-1),all(-1)).terms.length,0);
}
// Числа сходятся с напечатанными: разница — между округлёнными.
{const X={now:{s:-27.5,day:100,b:{}},days:[],ago:k=>({s:-28.4,day:100-k})},g=Q.goOf(X).terms[0];eq([plain(V.num(X.now.s)),plain(V.num(g.was)),g.d],["−28","−28",0]);eq(Q.headOf(X).d7,0)}

/*
 * ДОЛЯ НА СТРАНИЦЕ ПРОТИВ ДВИЖКА. future() проводит через решения сами баллы семей; страница идёт от зон. Состояния случайные: режим, засчитанный
 * день повышения, ступень пола восстановления, счёт снятия пола капитуляции, шок, признаки разворота.
 */
const REG=["defensive","deteriorating","transition","unconfirmed_positive","constructive"],VAL5=[-2,-1.5,-1,-.5,0,.5,1,1.5];
const randomState=(R,extra={})=>{
  const f=Object.fromEntries(SCORE_NAMES.map(k=>[k,R.pick(VAL5)]));if(R.f()<.2)Object.assign(f,{liquidity:-1,conditions:-1.5,stress:-1});f.exchange_supply=R.pick([-1,0]);
  const close=R.pick([38000,44000,47000,55000,62000,66000,90000,109000,112000,125000]),s=R.pick(REG),i=REG.indexOf(s),st={s,p:i<4&&R.f()<.3?REG[i+1]:null,fl:R.pick([0,0,0,1,2,3]),cf:R.pick([0,0,1])};st.n=st.p?1:0;st.cx=st.cf?R.pick([0,1,2]):0;
  const d=close*(.7+R.f()*.8),w=close*(.7+R.f()*.8),o={live:f,close,price:close*(.97+R.f()*.06),d,w,st,...extra};return{o,S:snap(o),st:{...st},f,close,d,w};
};
// ЦЕНЫ, МЕНЯЮЩИЕ ДОЛЮ: на сетке цен до названной путь кончается там же, сразу за ней — там, где названо.
{
  const R=random(7);let up=0,down=0,quiet=0,lower=0;const grid=Array.from({length:260},(_,i)=>30000+i*500);
  for(let k=0;k<500;k++){
    const{S,st,f,d,w}=randomState(R),known=new Map(),end=p=>{const key=pctOf(p)+"|"+trendOf(p,d,w);if(!known.has(key)){const q=readAt(f,p,d,w);known.set(key,future(st,q.f,q.v))}return known.get(key)},t=S.decision.target_pct,stay=end(S.price),M=Q.priceMoves(S),why=JSON.stringify([st,f,S.price,d,w]);eq(M.stay,Q.movesFor(t,stay),why);
    for(const[side,dir]of [["up",1],["down",-1]]){const m=M[side],near=grid.filter(p=>dir>0?p>S.price&&(!m||p<m.usd):p<S.price&&(!m||p>m.usd));for(const p of near)eq(end(p).at(-1),stay.at(-1),`${side} ${p}: ${why}`);
      if(!m){quiet++;continue}const past=end(m.usd*(1+dir*1e-5));eq([m.pct,m.moves],[past.at(-1),Q.movesFor(t,past)],`${side} ${why}`);assert.notEqual(m.pct,stay.at(-1));side==="up"?up++:down++;if(side==="up"&&m.pct<stay.at(-1))lower++}
  }
  assert.ok(up>60&&down>60&&quiet>60&&lower>15,`случаев: вверх ${up}, вниз ${down}, без смены ${quiet}, рост цены снижает долю ${lower}`);
  // Балл тренда при цене — как у движка на настоящем ряде закрытий.
  const run=v=>{const a=Array.from({length:1500},(_,i)=>({t:NOW-(1500-i)*DAY,v:50000+i*10}));a.at(-1).v=v;const x=E.scoreTrendV3({priceDaily:a,now:NOW});return[x.score,trendOf(v,x.ma_200d,x.ma_20w)]};for(const v of [90000,64200,30000,64000,63990]){const[a,b]=run(v);eq(a,b,`тренд при ${v}`)}
}
// Слова над графиком цены в состояниях, где прежняя версия ошибалась.
{
  const base={liquidity:.5,conditions:-.5,stress:0,stablecoins:-1.5,institutional:-1,network:0,activity:-.5,miners:-1,exchange_supply:0},say=(o,share=true)=>{const S=snap({rows:days(40,0),...o,live:{...base,...o.live}});return plain(Q.priceSense(S,Q.scoreOf(S),share)).split(" % ").at(-1).replace(/^.*?всего на \d+ %\. /,"")},text=o=>{const S=snap({rows:days(40,0),...o,live:{...base,...o.live}});return plain(Q.priceSense(S,Q.scoreOf(S))).replace(/^.*?(?:всего )?на \d+ %\. ?/,"")};
  eq(text({live:{etf:-.5},d:68100,w:70000}),"Если цена удержится выше 68,1 тыс. $, доля может подняться до 20 %. Закрытие дня ниже 45,0 тыс. $ поднимет её до 40 %.");
  eq(text({live:{etf:0},d:68100,w:70000,st:{s:"defensive"}}),"Если цена и данные не изменятся, доля поднимется до 80 %. Если цена удержится выше 63,0 тыс. $, доля останется 5 %.");
  eq(text({live:{etf:0},d:68100,w:70000,st:{s:"defensive",p:"transition",n:1,fl:1}}),"Если цена и данные не изменятся, доля поднимется до 80 %. Закрытие дня выше 63,0 тыс. $ опустит долю до 5 %.");
  eq(text({live:{etf:-.5},close:44000,d:68100,w:70000,st:{s:"defensive",cf:1}}).includes("Если цена удержится выше 45,0 тыс. $, доля может опуститься до 5 %."),true);
  const S=snap({rows:days(40,0),live:{...base,etf:-.5},d:68100,w:70000}),X=Q.scoreOf(S);assert.doesNotMatch(Q.priceSense(S,X,false),/дол[яюи]/,"на паузе о доле ни слова");assert.ok(!say({live:{etf:0}},false).includes("дол"));
  eq([plain(Q.linesOf(S).names.m),plain(Q.linesOf(S,false).names.m),Q.linesOf(S).mark],["ниже — доля 40 %","порог «дёшево»",45000]);eq(plain(Q.linesOf(snap({live:{...base,etf:0},st:{s:"defensive"}})).names.m),"порог «дёшево»","признаки разворота уже ведут выше 40 %");
  eq([plain(Q.linesOf(S).names.w),plain(Q.linesOf(S).names.d)],["средняя за 200 недель","средняя за 200 дней"]);
  {const H=snap({rows:days(40,0),close:60000,d:65000,w:66000,live:{...base,etf:-.5}});for(const[close,word]of [[44000,"в убытке"],[60000,"в прибыли"]]){const Z=snap({rows:days(40,0),close,live:base});assert.ok(plain(Q.priceSense(Z,Q.scoreOf(Z))).includes(`Средний владелец биткоина ${word}`),word)}
    const Z=snap({rows:days(40,0),close:66000,d:64000,w:70000,live:{...base,etf:-.5}}),M=Q.priceMoves(Z);eq([Math.round(M.down.usd),M.down.pct],[64000,5]);eq(plain(Q.linesOf(Z).names.m),"порог «дёшево»","долю меняет другая цена")}
  const none={stay:null,up:null,down:null};for(const bad of [{rule_facts:null},{live_inputs:null},{regime:{strategic:"emergency"}},{valuation_levels:null},{price:null}])eq(Q.priceMoves({...S,...bad}),none,JSON.stringify(bad));
  const odd=structuredClone(S);odd.live_inputs.families.cycle.trend=0;eq(Q.priceMoves(odd).up,null,"модель цены не воспроизводит вчерашнее закрытие — молчит");
}
// ПЕРЕКЛЮЧАТЕЛИ: тронутая зона набирается баллами так, чтобы потоки в ETF, биржи и тренд остались прежними, — и движок даёт тот же путь.
{
  const R=random(11),FREE={macro:["liquidity","conditions","stress"],demand:["stablecoins","institutional"],cycle:["network","activity","miners"]};let n=0,skip=0,moved=0,rise=0;
  const reach=(f,b,z)=>{const free=FREE[b],opts=[-2,-1.5,-1,-.5,0,.5,1,1.5,2];let hit=null;const go=(i,g)=>{if(hit)return;if(i===free.length){if(V.bandOf(blockScore(b,k=>g[k]))===z&&!(b==="macro"&&free.every(k=>g[k]<=-1)))hit=g;return}for(const v of opts)go(i+1,{...g,[free[i]]:v})};go(0,{...f});return hit};
  for(let k=0;k<260;k++){
    const{S,st,close,d,w,f}=randomState(R),own=Q.whatIfNow(S),now=readAt(f,close,d,w);if(!own){skip++;continue}const t=S.decision.target_pct;
    eq(Q.whatIf(S,own).moves,Q.movesFor(t,future(st,now.f,now.v)),"нетронутые условия: "+JSON.stringify([st,now.f]));
    for(const[b,z]of [["macro",R.pick(Q.ZONES)],["demand",R.pick(Q.ZONES)],["cycle",R.pick(Q.ZONES)]]){if(z===own[b])continue;const g=reach(now.f,b,z);if(!g){skip++;continue}
      const want=future(st,g,now.v),got=Q.whatIf(S,{...own,[b]:z});n++;if(want.at(-1)!==t)moved++;if(want.at(-1)>t)rise++;eq([got.pct,got.moves],[want.at(-1),Q.movesFor(t,want)],`${b} → ${z}: ${JSON.stringify([st,now.f])}`);assert.ok(got.text.endsWith(".")&&!/undefined|\.\.|NaN/.test(got.text))}
    for(const val of Q.VALS){if(val===own.val)continue;const v={cheap:{score:1,cheap:true,anchor:true},usual:{score:0,cheap:false,anchor:now.v.anchor},dear:{score:-1,cheap:false,anchor:false}}[val],g=reach({...now.f,valuation:v.score},"cycle",own.cycle);if(!g){skip++;continue}
      const want=future(st,g,v),got=Q.whatIf(S,{...own,val});n++;eq([got.pct,got.moves],[want.at(-1),Q.movesFor(t,want)],`оценка → ${val}: ${JSON.stringify([st,now.f])}`)}
  }
  assert.ok(n>700&&moved>200&&rise>60,`сверено ${n}, доля сменилась ${moved}, выросла ${rise}, пропущено ${skip}`);
  eq([Q.whatIfNow({...snap(),live_inputs:null}),Q.whatIfNow({...snap(),regime:{strategic:"emergency"}})],[null,null]);
}
/*
 * СПИСОК «ЧТО ИЗМЕНИТ ДОЛЮ» ПРОТИВ ДВИЖКА. Строка о режиме обещает долю на своём решении: ухудшение — на ближайшем, улучшение — на втором. Условие
 * строки набирается баллами, и движок обязан дать ту же долю в тот же день; без условия доля в тот день должна быть другой.
 */
{
  const R=random(23),opts=[-2,-1.5,-1,-.5,0,.5,1,1.5,2],FREE={"Мировые условия":["macro",["liquidity","conditions","stress"]],"Спрос":["demand",["stablecoins","institutional"]],"Цикл и сеть":["cycle",["network","activity","miners"]]};let n=0,floors=0;
  for(let k=0;k<700;k++){
    const{S,st,close,d,w,f}=randomState(R),now=readAt(f,close,d,w),W=V.whyOf(S);if(!W.ok)continue;const t=S.decision.target_pct,stay=future(st,now.f,now.v);
    for(const row of V.stepsOf(S,NOW,W)){
      const m=[...plain(row.text).matchAll(/(Мировые условия|Спрос|Цикл и сеть): сейчас ([−+\d]+), нужно (выше|ниже) ([−+]\d+)/g)];if(!m.length||row.weak||row.more)continue;let g={...now.f},ok=true;
      for(const[,name,,side,edge]of m){const[b,free]=FREE[name],lim=+edge.replace("−","-"),up=side==="выше",zone=up?(lim<0?"neutral":"supportive"):(lim>0?"neutral":"adverse");let hit=null;const go=(i,x)=>{if(hit)return;if(i===free.length){if(V.bandOf(blockScore(b,q=>x[q]))===zone&&(b!=="macro"||(E.macroShockStateV1Port(x)==="fired")===(E.macroShockStateV1Port(now.f)==="fired")))hit=x;return}for(const v of opts)go(i+1,{...x,[free[i]]:v})};go(0,g);if(hit)g=hit;else ok=false}
      if(!ok)continue;const day=row.dir==="up"?1:0,want=future(st,g,now.v);n++;if(st.fl||st.cf)floors++;eq(row.pct,want[day],`${row.dir} «${plain(row.title)}»: ${JSON.stringify([st,now.f,t])}`);assert.ok(row.dir==="up"?want[day]>stay[day]:want[day]<t&&want[day]!==stay[day],`строка ничего не меняет: ${JSON.stringify([st,now.f,t,stay,want])}`);
    }
  }
  // Строка под направлениями: улучшение, которое обгонит пол восстановления, не называется, обычное — называется.
  const base={liquidity:.5,conditions:-.5,stress:0,stablecoins:-1.5,institutional:-1,network:0,activity:-.5,miners:-1,exchange_supply:0},note=o=>{const x=V.reasonOf(snap({d:68100,w:70000,...o,live:{...base,...o.live}}),NOW).note;return x&&plain(x)};
  eq(note({live:{etf:0},st:{s:"defensive"}}),null);eq(note({live:{etf:-.5,miners:0,activity:0},st:{s:"defensive"}}),"По свежим данным режим — «ухудшается», это 20 %. Вступит после двух дней подряд.");
  assert.ok(n>300&&floors>60,`строк сверено ${n}, при действующих полах ${floors}`);
}
/*
 * СТРОКИ О ПОЛАХ ПРОТИВ ДВИЖКА: что будет с долей в день, когда пол капитуляции снимется, признаки разворота пропадут или продержатся. Строка есть
 * тогда и только тогда, когда доля в этот день действительно упадёт (вырастет), и называет ту же долю.
 */
{
  const R=random(31),n={exit:0,noExit:0,odd:0,lost:0,oddLost:0,hold:0,far:0,second:0,worse:0,better:0};
  for(let k=0;k<4000;k++){
    let{o,S,st,close,d,w,f}=randomState(R);const c=S.live_inputs.candidate;
    // Каждый третий раз день улучшения уже засчитан — тому режиму, который и сейчас следует из данных.
    if(k%3===0&&REG.indexOf(c)>REG.indexOf(st.s)){st={...st,p:c,n:1};S=snap({...o,st})}
    const now=readAt(f,close,d,w),W=V.whyOf(S);if(!W.ok)continue;const t=S.decision.target_pct,base=S.decision.base_target_pct,b=S.decision.binding_overlays,rows=V.stepsOf(S,NOW,W),row=x=>rows.find(r=>plain(r.title).startsWith(x)),why=JSON.stringify([st,now.f,close,t]);
    if(b.includes("capitulation_floor")){
      // Дорожает до выхода из «дёшево»: оценка больше не даёт балла циклу, признаки разворота прежние.
      const left=3-st.cx-1,want=future(st,{...now.f,valuation:0},{...now.v,score:0,cheap:false,anchor:now.v.anchor})[left],r=row("BTC перестанет");
      if(want<t){n.exit++;if(want!==base)n.odd++;eq(r?.pct,want,"снятие пола капитуляции: "+why)}else{n.noExit++;eq(r,undefined,"доля не упадёт — строки нет: "+why)}
    }
    if(b.includes("recovery_floor")){const want=future(st,now.f,{...now.v,anchor:false})[0],r=row("Признаки разворота пропадут");if(want<t){n.lost++;if(want!==base)n.oddLost++;eq([r?.pct,r?.more],[want,want>LAD.defensive],"признаки пропали: "+why)}else eq(r,undefined,why)}
    // Режим по свежим данным: подтверждение и ухудшение — на ближайшем решении, новое улучшение — на втором.
    {const want=future(st,now.f,now.v);for(const a of rows.filter(r=>r.title.startsWith("Режим ")&&!r.weak)){const day=/подтвердится/.test(a.title)||a.dir==="dn"?0:1;eq(a.pct,want[day],`${plain(a.title)}: ${why}`);n[/подтвердится/.test(a.title)?"second":a.dir==="dn"?"worse":"better"]++}}
    if(now.v.anchor&&!st.fl||st.fl){const r=row("Признаки разворота продержатся");if(r){const day=/ещё день/.test(r.title)?0:Number(/продержатся (\d+)/.exec(plain(r.title))[1])-1,want=future(st,now.f,now.v);eq(r.pct,want[day],"признаки держатся: "+why);n.hold++;if(day)n.far++;assert.ok(rows.indexOf(r)<=rows.findIndex(q=>q.dir==="up"&&q!==r)||rows.findIndex(q=>q.dir==="up"&&q!==r)<0,"ближайшее — раньше дальнего")}}
  }
  assert.ok(n.exit>80&&n.noExit>20&&n.odd>20&&n.lost>80&&n.oddLost>20&&n.hold>40&&n.far>3&&n.second>40&&n.worse>40&&n.better>40,JSON.stringify(n));
}
// Пример проверяющего: пол капитуляции стоит, признаки разворота есть — доля не упадёт до 5 %, и строки об этом нет.
{
  const base={liquidity:.5,conditions:-.5,stress:0,stablecoins:-1.5,institutional:-1,network:0,activity:-.5,miners:-1.5,exchange_supply:0},rows=(o,x={})=>V.stepsOf({...snap({close:44000,d:68100,w:70000,...o,live:{...base,...o.live}}),...x},NOW).map(r=>[r.dir,r.pct,plain(r.title)]);
  assert.ok(!rows({live:{etf:0},st:{s:"defensive",cf:1}}).some(r=>r[2].startsWith("BTC перестанет")));assert.deepEqual(rows({live:{etf:-.5},st:{s:"defensive",cf:1}})[0],["dn",5,"BTC перестанет быть исторически дешёвым"]);
  // Завтра режим сам даёт больше пола: строка — о режиме, «ещё день» с долей пола рядом не стоит. Завтра режим даёт 45, послезавтра его обгонит пол — строка о завтра есть.
  const good={live:{liquidity:1,conditions:1,stress:1,etf:1,stablecoins:1,institutional:1,activity:0,miners:0},close:50000},up=x=>rows({...good,...x}).filter(r=>r[0]==="up").map(r=>r.slice(1));assert.deepEqual(up({st:{s:"transition",p:"constructive",n:1,fl:1}})[0],[100,"Режим «конструктивный» подтвердится второй день подряд"]);assert.ok(!up({st:{s:"transition",p:"constructive",n:1,fl:1}}).some(r=>r[1].includes("ещё день")));
  assert.ok(up({live:{etf:0},st:{s:"defensive",p:"transition",n:1}}).some(r=>r[0]===45&&r[1]==="Режим «переходный» подтвердится второй день подряд"));
  // Срок строки берётся из пути сборщика, только если он ведёт к той же доле.
  const at=k=>new Date(Date.parse("2027-01-11T06:00:00Z")+k*DAY).toISOString(),S=o=>({...snap({close:44000,d:68100,w:70000,live:{...base,etf:-.5},st:{s:"defensive",cf:1}}),target_path:{price_usd:44000,from_pct:40,until:at(60),near:[],steps:[{at:at(9),target_pct:o,base_target_pct:o,strategic:"defensive",overlays:[]}]}}),when=o=>V.stepsOf(S(o),NOW)[0].when;eq([plain(when(5)),when(45)],["20 января, если цена и данные не изменятся",null]);
}
// Слова переключателей: срок и причина — те же случаи, что у проверяющих выпуска.
{
  const base={liquidity:.5,conditions:-.5,stress:0,etf:0,stablecoins:-1.5,institutional:-1,network:0,activity:-.5,miners:-1,exchange_supply:0},card=(o,ch={})=>{const S=snap({rows:days(40,0),d:68100,w:70000,...o,live:{...base,...o.live}}),C=Q.ifCard(S,{...Q.whatIfNow(S),...ch},NOW);return[plain(C.title),C.pct,plain(C.text)]},Y=n=>({st:[{s:"defensive"},{s:"defensive",p:"transition",n:1,fl:1},{s:"transition",fl:2},{s:"transition",fl:3}][n]});
  eq(card(Y(0)),["Доля сейчас",5,"Вниз тянут спрос и «цикл и сеть». Но есть признаки разворота. Если всё так и останется, доля поднимется до 80 % ступенями: 40, 60 и 80."]);
  {const S=snap({rows:days(40,0),d:68100,w:70000,live:{...base,etf:-.5},close:52000,st:{s:"transition"}});eq(plain(Q.ifCard(S,Q.whatIfNow(S),NOW).text),"Вниз тянут спрос и «цикл и сеть». Если всё так и останется, доля опустится до 5 %.")}
  eq(Q.whatIfNow(snap({live:base,close:47000,st:{s:"defensive",cf:1,cx:1}})).val,"usual","пол ещё стоит, а «дёшево» прошло: оценка — обычная");
  eq(card(Y(1),{macro:"supportive"}),["Доля станет",80,"Вниз тянут спрос и «цикл и сеть». Но есть признаки разворота: доля не ниже 80 %. Не сразу: 60 и 80 %, по ступени в день."]);
  eq(card(Y(3),{demand:"neutral"}),["Доля станет",80,"Вниз тянет только «цикл и сеть». Но есть признаки разворота: доля не ниже 80 %. Доля не изменится."]);
  eq(card({st:{s:"defensive",cf:1},close:44000,live:{etf:-.5,miners:-2}},{val:"usual"}).slice(1),[5,"Вниз тянут спрос и «цикл и сеть». Нужны три таких дня подряд."]);
  const shock={live:{liquidity:-1,conditions:-1,stress:-1,etf:-.5,stablecoins:0,institutional:0,activity:0,miners:0,network:.5}};eq(card(shock,{val:"dear"}).slice(1),[20,"Вниз тянут только мировые условия. Но действует мировой шок: доля не выше 20 %. Доля не изменится."]);eq(card(shock,{macro:"neutral"})[1],45);
  eq(card({live:{etf:1,stablecoins:1,institutional:1,liquidity:1,conditions:1,stress:1,network:1,activity:1,miners:1}},{cycle:"supportive",val:"dear"})[2].includes("Но биткоин дорогой: доля не выше 45 %."),true);eq(card({live:{etf:-1,stablecoins:-1,institutional:0,activity:0,miners:0}},{demand:"neutral",cycle:"supportive"})[2].startsWith("«Цикл и сеть» поддерживает рост, одного этого мало."),true,"фраза с большой буквы");
}
// КАРТОЧКА ДОЛИ: число — из решения, а не ступень режима; цвет и метка — по делу; «что дальше» — путь сборщика.
{
  const log=(from,to,hoursAgo,on=[])=>({health:{operational_status:"healthy"},target_change_log:[{t:new Date(NOW-hoursAgo*36e5).toISOString(),from_pct:from,to_pct:to,price:5e4,overlays_from:[],overlays_to:on,strategic_from:"defensive",strategic_to:"defensive"}],daily:[]}),base={liquidity:.5,conditions:-.5,etf:-.5,stablecoins:-1.5,institutional:-1,activity:-.5,miners:-1,exchange_supply:0},at=k=>new Date(Date.parse("2027-01-11T06:00:00Z")+k*DAY).toISOString(),step=(k,pct,ov=[])=>({at:at(k),target_pct:pct,base_target_pct:5,strategic:"defensive",overlays:ov}),path=(from,steps,near=[])=>({price_usd:5e4,from_pct:from,until:at(60),steps,near});
  const cap=Q.cardOf(snap({live:base,close:44000,st:{s:"defensive",cf:1},monitoring:log(5,40,3,["capitulation_floor"])}),NOW);eq([cap.pct,cap.tone,cap.plan.parts.length],[40,null,3],"доля с полом, а не ступень режима");assert.match(plain(cap.lines.join(" ")),/Докупать до 40 %.*не ниже 40 %/);
  const cut=Q.cardOf(snap({live:base,monitoring:log(45,5,3)}),NOW);eq([cut.pct,cut.tone,cut.tag,plain(cut.lines[0])],[5,"cut","Нужно продать","Сократить до 5 %"]);
  const S=snap({live:{...base,etf:0},st:{s:"defensive"},monitoring:log(40,5,300),target_path:path(5,[step(0,40,["recovery_floor"]),step(1,60,["recovery_floor"]),step(2,80,["recovery_floor"])])}),hold=Q.cardOf(S,NOW);eq([hold.pct,hold.tone,plain(hold.lines[0]),plain(hold.next)],[5,null,"Держать, ничего делать не нужно","Завтра доля поднимется до 40 %, затем до 60 и 80 %, если данные не изменятся."]);
  eq(plain(Q.aheadOf({...S,target_path:path(5,[step(3,40),step(9,60)])},NOW)),"14 января доля поднимется до 40 %, если данные не изменятся.","дальняя ступень не выдаётся за следующий день");eq(Q.aheadOf({...S,target_path:path(5,[])},NOW),null);eq(Q.aheadOf({...S,target_path:null},NOW),null);eq(Q.aheadOf({...S,target_path:path(45,[step(0,5)])},NOW),null,"путь не от этой доли");
  eq([[80,[45,100]],[5,[40,60,80]],[45,[20,5]],[5,[40,5]],[40,[60,80,20]]].map(([t,a])=>plain(Q.wayWords(t,a.map(pct=>({pct}))))),["сначала опустится до 45 %, потом поднимется до 100 %","поднимется до 80 %","опустится до 5 %","сначала поднимется до 40 %, потом опустится до 5 %","сначала поднимется до 80 %, потом опустится до 20 %"]);
  {const T=snap({live:{...base,etf:0},st:{s:"transition",fl:3},monitoring:log(5,80,300)});eq(plain(Q.aheadOf({...T,target_path:path(80,[step(0,45),step(1,100)])},NOW)),"Завтра доля опустится до 45 %, а потом поднимется до 100 %, если данные не изменятся.")}
  eq(plain(Q.aheadOf({...snap({live:base,close:44000,st:{s:"defensive",cf:1}}),target_path:path(40,[step(9,5)],[{price_usd:42000,at:at(12),target_pct:5},{price_usd:46000,at:at(5),target_pct:5}])},NOW)),"Между 16 января и 23 января доля опустится до 5 %, если цена останется 42–46 тыс. $.");
}
// ДОЛЯ ВЫБРАННОГО ДНЯ: та, с которой закончились сутки решения, сколько бы минут после часа решения оно ни шло.
{
  const ch=(t,from,to)=>({t,from_pct:from,to_pct:to}),S={monitoring:{target_change_log:[ch("2027-01-05T06:12:05Z",45,40),ch("2027-01-07T09:40:00Z",40,5),ch("2027-01-08T06:05:00Z",5,20)]}},on=d=>Q.shareOn(S,Date.parse(`2027-01-0${d}T06:00:00Z`));eq([4,5,6,7,8,9].map(on),[null,40,40,5,20,20]);
  const edge={monitoring:{target_change_log:[ch("2027-01-06T05:59:00Z",45,0),ch("2027-01-06T06:00:30Z",0,45)]}};eq([5,6].map(d=>Q.shareOn(edge,Date.parse(`2027-01-0${d}T06:00:00Z`))),[0,45],"сутки решения — от часа решения до часа решения");
}
// НАПРАВЛЕНИЯ: «чего не хватает» — наименьшая прибавка, после которой зона перестаёт быть неблагоприятной.
for(const live of [all(-2),all(-1),{...all(0),etf:-1,stablecoins:-1,institutional:-1},{...all(0),trend:-1,miners:-1,activity:-.5},{...all(0),liquidity:-1,conditions:-.5}]){
  const S=snap({rows:days(40,-1),live,raw:true}),X=Q.scoreOf(S);for(const d of Q.dirsOf(S,X)){eq(d.band,V.bandOf(blockScore(d.id,k=>live[k])));if(d.band!=="adverse"){eq(d.need,null);continue}const n=SCORE_FAMILIES[d.id].length,at=x=>V.bandOf(Math.round((d.v+x*50/n)*1e6)/1e6);assert.ok(at(d.need)!=="adverse"&&at(d.need-.5)==="adverse",`${d.id}: ${d.v}, прибавка ${d.need}`);assert.match(plain(d.text[1]),/прибавят вместе [\d,]+ балл/)}
}
eq([[1,0,0],[1,1,0],[1,1,1],[0,0,2],[0,2,2],[0,0,0]].map(a=>Q.dirsTitle(a.map(x=>({band:["neutral","adverse","supportive"][x]})))),["Одно направление из трёх тянет вниз","Два направления из трёх тянут вниз","Все три направления тянут вниз","Одно направление из трёх поддерживает рост","Два направления из трёх поддерживают рост","Ни одно направление не перевешивает"]);
// БЫЛО → СТАЛО.
{
  const was=[[1.5],[19,1.9],[24],[-96000],[-5.2],[-6],[4.8,17.1],[9.2],[4.3,-17.4],[-21.8],[-16.7]],metrics=[{id:"liquidity_regime",delta:"4н 0.5% · 13н 1.5%"},{id:"financial_conditions",delta:"TIPS 1 б.п. · USD 1.0%"},{id:"system_stress",delta:"HY 0 б.п. · VIX/VIX3M 0.84"},{id:"etf_regime",delta:"5д 7 тыс. BTC · 20д -33 тыс. BTC"},{id:"stablecoin_regime",delta:"30д -0.3% · 90д -8.0%"},{id:"network_activity",delta:"адреса 3.3% · tx -10.9%"},{id:"miner_regime",delta:"revenue/hash 30д -25.2%"}];
  const S=snap({rows:[...days(9,-1),...days(31,-1)],live:{...all(-1),liquidity:.5,etf:-2},raw:true,metrics,facts:Array.from({length:33},(_,i)=>i===3?was:null),d:5e4/.733,w:5e4/.713}),X=Q.scoreOf(S),r=id=>Q.familyRow(X,id),t=id=>plain(r(id).text);
  eq(t("liquidity_regime"),"Растёт медленнее: за 4 недели +0,5 %, месяц назад было +1,5 %.");eq(t("stablecoin_regime"),"Сокращаются медленнее: за 30 дней −0,3 %, месяц назад было −5,2 %.");eq(t("etf_regime"),"За 20 торговых дней −33 тыс. BTC, месяц назад было −96 тыс. BTC.");eq(t("system_stress"),"Надбавка за риск за 4 недели не изменилась, месяц назад +24 б.п.");eq(t("trend_regime"),"К средней за 200 дней −27 %, месяц назад −17 %.");
  eq([r("liquidity_regime").word,r("etf_regime").word,r("miner_regime").word,r("exchange_supply"),r("institutional_quality").text],["лучше","хуже","без перемен",null,null]);
  {const M=Q.scoreOf(snap({rows:[...days(20,-1),...days(20,1)],live:all(0),raw:true}));eq([Q.familyRow(M,"etf_regime").was,Q.familyRow(M,"etf_regime").word],[-1,"лучше"],"месяц назад — это тридцать суток")}
  eq([blockScore("macro",()=>null),marketScore({macro:null,demand:0,cycle:0})],[null,null],"нет данных — не ноль");
  const bare=Q.scoreOf({...S,score_days:{...S.score_days,facts:[]}});eq(plain(Q.familyRow(bare,"stablecoin_regime").text),"За 30 дней −0,3 %.");eq(Q.familyRow(Q.scoreOf({...S,metrics:[]}),"etf_regime").text,null);
  eq(Q.rowsTitle(X),"Один показатель стал лучше за месяц, один — хуже");eq(Q.rowsTitle(Q.scoreOf(snap({rows:days(40,0),live:all(0),raw:true}))),"За месяц показатели не сдвинулись");eq(Q.rowsTitle(Q.scoreOf(snap({rows:days(40,0),live:all(-1),raw:true}))),"Одиннадцать показателей стали хуже за месяц, лучше — ни один");eq(Q.rowsTitle(null),"Показатели");
}
// СПРАВКА, ОПЦИОНЫ, ИТОГ.
for(let s=-100;s<=100;s+=.5){const r=Q.levelRows({now:{s}}).rows,i=r.findIndex(x=>x.on);eq(r.filter(x=>x.on).length,1,`балл ${s}`);eq(i,s>20?0:s>0?1:s>-20?2:s>-30?3:4,`строка балла ${s}`)}eq([plain(Q.levelRows(null).since),plain(Q.levelRows(null).until)],["7 июня 2018","2 октября 2026"],"дни, у которых исход уже известен");eq(Q.levelRows(null).rows.some(x=>x.on),false);
{
  const O=(e)=>({outlook:{horizons:[{expiry:"2027-01-29",range68:[43784,59288]}],trail:[{t:"x",e:{"2027-01-29":e}}]}}),D=Q.distOf(O([35000,5000,967,929,806,572,309,133,48,17,7]))[0];eq(Math.round(D.bins.reduce((a,b)=>a+b.p,0)*10),1000);eq([D.bins[0],D.bins.at(-1).lo,D.bins.length],[{lo:null,hi:35000,p:100-96.7},75000,10]);eq(D.bins.slice(1,3).map(b=>[b.lo,b.hi,Math.round(b.p*10)]),[[35000,40000,38],[40000,45000,123]]);
  {const two=O([35000,5000,900,800,700,600]);two.outlook.trail.push({t:"y",e:{"2027-01-29":[35000,5000,800,700,600,500]}});eq(Math.round(Q.distOf(two)[0].bins[0].p),20,"последняя точка следа");two.outlook.curve={"2027-01-29":[35000,5000,500,400,300,200]};eq(Math.round(Q.distOf(two)[0].bins[0].p),50,"ряд этого снимка важнее следа")}eq(plain(Q.distNote(D,51234)),"Шансы в процентах, цена в тысячах долларов. Выделен столбец с нынешней ценой, 51,2. Две трети исходов — от 44 до 59.");
  for(const bad of [null,[35000,5000,900,950,1,1],[35000,0,9,8,7],[1,2,3],[35000,5000,900,"x",1]])eq(Q.distOf(O(bad)),[]);eq([Q.distOf({}),Q.distOf({outlook:{trail:[]}})],[[],[]]);
}
eq([[1,-5],[-1,-5],[-9,-5],[-1,5],[9,5],[2,5],[null,1]].map(a=>Q.resultTitle(...a)),["Правила сохранили деньги, биткоин подешевел","Правила потеряли меньше, чем биткоин","Правила потеряли больше, чем биткоин","Правила в минусе, биткоин подорожал","Правила заработали больше, чем биткоин","Правила заработали меньше, чем биткоин","Что дали правила"]);

// ГРАФИКИ: ничего за краями, подписи поля справа не слипаются, цвета в разметке нет, кривая не выходит за точки.
{
  const boxes=(svg,phone)=>[...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)" class="([^"]*)" text-anchor="(\w+)">([^<]*)</g)].map(m=>{const L=m[5].replace(/&\w+;/g,"x").length*(/gv/.test(m[3])?phone?8.4:9.4:7.3),x=+m[1];return{t:m[5],y:+m[2],a:m[4]==="end"?x-L:m[4]==="middle"?x-L/2:x,b:m[4]==="end"?x:m[4]==="middle"?x+L/2:x+L}});
  const good=(svg,w,why)=>{assert.doesNotMatch(svg,/NaN|undefined|Infinity|(?:fill|stroke|stop-color)="/,why);const h=+/ height="([\d.]+)"/.exec(svg)?.[1],q=boxes(svg,w<400);for(const x of q)assert.ok(x.a>=-4&&x.b<=w+4&&x.y>=8&&x.y<=h+1,`${why}: «${x.t}» вне графика ${w}: ${Math.round(x.a)}…${Math.round(x.b)}, y ${x.y}`);q.forEach((a,i)=>q.slice(i+1).forEach(b=>assert.ok(Math.abs(a.y-b.y)>=12||a.b<=b.a+3||b.b<=a.a+3,`${why}: «${a.t}» налезает на «${b.t}»`)))};
  const wave=(n,k)=>Array.from({length:n},(_,i)=>all(Math.round(Math.sin(i/k)*3)/2)),names=Q.linesOf(snap()).names,arch={from:"2018-05-08",step_days:7,price:Array.from({length:428},(_,i)=>8000+i*150),score:Array.from({length:428},(_,i)=>Math.sin(i/9)*60),ma_200w:Array.from({length:428},(_,i)=>5000+i*140),ma_200d:Array.from({length:428},(_,i)=>i%50?7000+i*150:null),cost:Array.from({length:428},(_,i)=>6000+i*110)};assert.ok(Q.archiveOk(arch)&&!Q.archiveOk({...arch,cost:[1]})&&!Q.archiveOk(null));
  for(const[n,k]of [[160,9],[160,40],[30,4],[395,20],[9,3]])for(const live of [all(-1),all(1),all(0),{...all(0),etf:.5}])for(const lines of [true,false]){
    const rows=wave(n,k);if(n>100)rows[40]=rows[41]=null;const S=snap({rows,live,raw:true,lines,prices:rows.map((_,i)=>50000+Math.round(Math.sin(i/7)*9000))}),X=Q.scoreOf(S);
    for(const range of Q.RANGES){const M=Q.plotOf(X,arch,range);if(M)for(const[w,phone]of [[1104,false],[700,false],[335,true],[280,true]])for(const at of [null,0,3,Math.floor(n/2)]){let first;for(const mark of [null,45000,S.price]){const G=C.plot(M,{w,phone,at,names,mark,price:S.price}),why=`${n}/${k} ${range} ${w} ${at} ${mark}`;if(mark===null)good(G.score,w,why+" балл"),first=G.score;else assert.equal(G.score,first,"порог цены не трогает график балла");good(G.money,w,why+" цена")}}}
    for(const[w]of [[340],[250],[100]]){good(C.direction("d",X.days.map(d=>({t:d.t,v:d.b.demand})),-20,{w}),w,"направление");good(C.mini(X.days.map(d=>({t:d.t,v:d.s})),"neg",{w}),w,"ход");good(C.rowLine("r",X.days.map(d=>({t:d.t,v:d.p})),"pos",NOW-30*DAY,{w}),w,"ряд")}
  }
  // ВЫБРАННЫЙ ДЕНЬ: числа поля — его, порога среди них нет; без выбора — нынешние и порог на месте.
  {const rows=[...days(20,-1),...days(20,.5)],S=snap({rows,live:all(0),raw:true,price:51000,prices:rows.map((_,i)=>60000+i*100)}),M=Q.plotOf(Q.scoreOf(S),null,"days"),gv=svg=>[...svg.matchAll(/class="gv[^"]*"[^>]*>([^<]*)</g)].map(m=>m[1]).sort(),A=C.plot(M,{w:1104,at:7,names,mark:45000,price:S.price}),B=C.plot(M,{w:1104,names,mark:45000,price:S.price});eq([gv(A.score),gv(A.money)],[["−50"],["40,1","48,0","55,0","60,7"]]);eq([gv(B.score),gv(B.money)],[["0"],["40,4","45,0","48,0","51,0","55,0"]]);for(const x of [A,B]){assert.equal((x.money.match(/class="ln-p"/g)||[]).length,1);assert.match(x.money,/class="gv pos"[^>]*>(60,7|51,0)</,"цветом — только цена");assert.equal((x.money.match(/gv (pos|neg)/g)||[]).length,1)}assert.ok(A.score.includes("балл в этот день")&&B.score.includes("балл сейчас")&&!A.money.includes("ln-m")&&B.money.includes("ln-m"))}
  // Шкала показателя: пустая точка — месяц назад, сплошная — сейчас. Столбец с нынешней ценой — один и тот самый.
  {const g=C.gauge(1,-1,{w:178}),x=c=>+new RegExp(`class="${c}[^"]*" cx="([\\d.]+)"`).exec(g)[1];eq([x("open"),x("dot flat")],[49,129])}
  {const o=C.outcomes({title:"x",step:5000,bins:[{lo:null,hi:40000,p:20},{lo:40000,hi:45000,p:20},{lo:45000,hi:50000,p:30},{lo:50000,hi:null,p:30}]},47000,{w:400}),q=[...o.matchAll(/<rect class="oc ([^"]*)"/g)].map(m=>m[1].trim());eq(q,["","","on","up"])}
  eq(Q.plotOf(Q.scoreOf(snap({rows:days(30,0)})),null,"all").range,"days","без архива — только по дням");const L=Q.plotOf(Q.scoreOf(snap({rows:days(395,0),raw:true})),{...arch,from:"2019-01-01"},"all");assert.ok(L.pts.filter(p=>p.t<L.first).every(p=>p.s===arch.score[Math.round((p.t-Date.parse("2019-01-01T06:00:00Z"))/(7*DAY))])&&L.pts.filter(p=>p.t>=L.first).every(p=>p.s===0),"архив не накладывается на живой ряд");assert.ok(L.pts.every((p,i)=>i===0||p.t>L.pts[i-1].t)&&L.pts.at(-1).t===NOW,"архив и живой ряд идут встык");
  for(const[now,was]of [[0,null],[-2,2],[.5,1],[1,1],[null,1]])for(const w of [100,178,335]){const g=C.gauge(now,was,{w});if(now!==null)good(g,w,"шкала")}eq([C.gauge(null,1,{w:100}),C.mini([],"nil",{w:90}),C.rowLine("a",[],"nil",0,{w:90}),C.direction("a",[],-20,{w:90})],["","","",""]);eq([-1,0,2,null].map(C.toneOf),["neg","nil","pos","nil"]);
  for(const w of [520,335,280])for(const price of [20000,51000,99000])good(C.outcomes({title:"29 января",step:5000,bins:[{lo:null,hi:35000,p:3.3},...[38,123,234,263,176,85,31,10].map((p,i)=>({lo:35000+i*5000,hi:40000+i*5000,p:p/10})),{lo:75000,hi:null,p:.7}]},price,{w,phone:w<400}),w,`исходы ${w}`);
  const P=[[0,5],[1,9],[2,9],[3,1],[4,4],[5,4.5]],ys=[...C.smooth(P).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m=>+m[2]);assert.ok(Math.min(...ys)>=1&&Math.max(...ys)<=9,"кривая не выдумывает новых пиков");
  const M=Q.plotOf(Q.scoreOf(snap({rows:days(60,0)})),null,"days");eq([C.pick(M,1104,false,-50),C.pick(M,1104,false,5000)],[0,M.pts.length-1]);assert.ok(!C.plot(M,{w:900,names:{...names,p:"<img>"},price:5e4}).money.includes("<img>"),"подписи экранируются");
}
console.log("score-view-test: ряд, слова, цены и переключатели против движка, карточка, строки, графики OK");

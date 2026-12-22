// Сквозные сценарии сборщика на синтетике (MOCK=1) — правки аудита 10.10.2026, поток «сборщик».
//
// Чистые функции проверяются в unit-test; здесь проверяется ПРОВОДКА: что compute() действительно
// зовёт их с нужными входами и что результат доезжает до снимка. Каждый сценарий — отдельный запуск
// сборщика дочерним процессом с подставленным прошлым состоянием: сборщик читает его один раз при
// загрузке модуля, поэтому в одном процессе два «такта» не проверить.
//
// Сети нет: MOCK=1 строит все наборы данных детерминированным генератором. Набор не зависит от дня
// недели и часа прогона — все метки времени в подставленных состояниях отсчитываются от «сейчас».
// Часть сценариев идёт БЕЗ синтетики (offlineTick): настоящий collect() с загрузчиками, которым вместо
// сети отвечает HTTP 503, на состоянии прошлого такта — так проверяется, что сборщик делает с кэшем.
// Запускается из live-regression-test (входит в npm run check); можно и отдельно:
//   node scripts/collector-e2e-test.mjs
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { optionalSnapshotProblemsV1, optionalSnapshotBytesV1, OPTIONAL_FIELD_MAX_BYTES } from "./public-snapshot-contract.mjs";
import { MODEL_POLICY_V1 } from "../docs/model-policy-v1.mjs";
import { verifyDecisionLogChainV1 } from "./forward-monitor-v1.mjs";

const collector=fileURLToPath(new URL("./fetch-snapshot.mjs",import.meta.url));
const dir=mkdtempSync(join(tmpdir(),"btc21m-collector-e2e-"));
const H=36e5,DAY=864e5;
let seq=0;
// Один такт сборщика на синтетике. `previous` — внутреннее состояние прошлого такта (или null — холодный старт).
function tick({previous=null,env={}}={}){
  const id=String(++seq).padStart(2,"0"),out=join(dir,`${id}.json`),state=join(dir,`${id}.state.json`),prev=join(dir,`${id}.prev.json`),absent=join(dir,"absent.json");
  if(previous)writeFileSync(prev,JSON.stringify(previous));
  const r=spawnSync(process.execPath,[collector],{encoding:"utf8",env:{...process.env,MOCK:"1",OUT:out,STATE:state,PREVIOUS_STATE:previous?prev:absent,PREVIOUS_PUBLIC:absent,...env}});
  if(r.status!==0)throw new Error(`сборщик на синтетике упал (такт ${id}):\n${r.stdout||""}${r.stderr||""}`);
  return{pub:JSON.parse(readFileSync(out,"utf8")),state:JSON.parse(readFileSync(state,"utf8")),stderr:r.stderr||""};
}
const card=(snap,id)=>snap.metrics.find(x=>x.id===id);
// ТАКТ БЕЗ СЕТИ НА СОСТОЯНИИ ПРОШЛОГО ТАКТА. Сборщик запускается главным модулем — настоящие collect(),
// compute() и запись снимка с состоянием, — но не в синтетике: работают загрузчики и loadDataset, а каждое
// обращение к источнику получает HTTP 503. Всё, что попадёт в снимок, берётся из кэша прошлого состояния.
// Следом кандидат проходит ту же проверку, что перед публикацией (REQUIRE_LIVE=1).
const offlineDriver=join(dir,"offline.mjs");
writeFileSync(offlineDriver,`
import { fileURLToPath } from "node:url";
const realSetTimeout=globalThis.setTimeout;globalThis.setTimeout=(fn,_ms,...args)=>realSetTimeout(fn,0,...args);   // паузы между повторами запросов — без ожидания
globalThis.fetch=async()=>new Response("{}",{status:503,headers:{"content-type":"application/json"}});
process.argv[1]=fileURLToPath(process.env.MODULE_URL);   // сборщик исполняет свой главный блок
await import(process.env.MODULE_URL);
`);
function offlineTick(previous){
  const id=String(++seq).padStart(2,"0"),out=join(dir,`${id}.json`),state=join(dir,`${id}.state.json`),prev=join(dir,`${id}.prev.json`),absent=join(dir,"absent.json");
  writeFileSync(prev,JSON.stringify(previous));
  // Ключи провайдеров из окружения в прогон не передаются: сети нет, и в тексты ошибок им попадать незачем.
  const r=spawnSync(process.execPath,[offlineDriver],{encoding:"utf8",env:{...process.env,MOCK:"",FRED_KEY:"",CM_API_KEY:"",SOSO_API_KEY:"",MODULE_URL:new URL("./fetch-snapshot.mjs",import.meta.url).href,OUT:out,STATE:state,PREVIOUS_STATE:prev,PREVIOUS_PUBLIC:absent}});
  if(r.status!==0)throw new Error(`сборщик без сети упал (такт ${id}):\n${r.stdout||""}${r.stderr||""}`);
  const v=spawnSync(process.execPath,[fileURLToPath(new URL("./self-test.mjs",import.meta.url))],{encoding:"utf8",env:{...process.env,REQUIRE_LIVE:"1",REQUIRE_COMPLETE:"",OUT:out,STATE:state}});
  return{pub:JSON.parse(readFileSync(out,"utf8")),state:JSON.parse(readFileSync(state,"utf8")),verify:{status:v.status,text:`${v.stdout||""}${v.stderr||""}`}};
}

try{
  const cold=tick();

  // ---- C7г. «OI · суточный сброс»: цена и OI от одной записи истории, подпись — её возраст ----
  {
    const now=Date.now(),P=cold.pub.price;
    // Выпуск 2.16.0: OI — в монетах. Строки истории новой формы несут oi_btc_by_venue; строка прежней формы
    // (только долларовый oi_by_venue) переводится в монеты делением на цену строки.
    const row=(hoursAgo,price,btc)=>({t:new Date(now-hoursAgo*H).toISOString(),strategic:0,tactical:0,price,phase:"фикстура",raw:{oi_by_venue:Object.fromEntries(Object.entries(btc).map(([k,v])=>[k,v*price])),oi_btc_by_venue:btc}});
    const usdRow=(hoursAgo,price,btc)=>({t:new Date(now-hoursAgo*H).toISOString(),strategic:0,tactical:0,price,phase:"фикстура",raw:{oi_by_venue:Object.fromEntries(Object.entries(btc).map(([k,v])=>[k,v*price]))}});
    // Ровно сутки назад: OI площадок в монетах ниже нынешнего (13 750 / 60 000 / 38 750 BTC в синтетике), цена −3 %;
    // эта строка — прежней формы, в долларах. Ловушки: запись 22 часа назад (прежняя база OI) и запись 2 часа назад.
    const base={Deribit:13000,Hyperliquid:56000,OKX:36500};
    const previous={...cold.state,history:[
      row(26,P*.90,{Deribit:26000,Hyperliquid:112000,OKX:73000}),
      usdRow(24,P*.97,base),
      row(22,P*1.10,{Deribit:6500,Hyperliquid:28000,OKX:18250}),
      row(2,P*1.20,{Deribit:3900,Hyperliquid:16800,OKX:10950}),
    ]};
    const got=tick({previous}),c=card(got.pub,"oi_purge_24h");
    const oiExpected=(13750+60000+38750)/(13000+56000+36500)*100-100,priceExpected=got.pub.price/(P*.97)*100-100;
    assert.ok(Math.abs(c.value_num-oiExpected)<1e-6,`OI обязан сравниваться со снимком сутки назад: ${c.value_num} против ${oiExpected}`);
    assert.equal(c.value,`+${oiExpected.toFixed(1)}% / 24ч`);
    // «Цена × OI» — тоже в монетах: семидневной базы в этой истории нет, карточка называет OI в BTC.
    const q=card(got.pub,"oi_quality");
    assert.deepEqual([q.value,q.delta,/в монетах \(BTC\)/.test(q.note)],["история накапливается",`OI 112.5 тыс. BTC · охват ${q.coverage.share_pct}%`,true],"карточка «цена × OI» пересчитана по OI в монетах");
    assert.ok(got.pub.history.at(-1).raw?.oi_btc_by_venue&&!("oi_by_venue" in got.pub.history.at(-1).raw),"в публикуемой строке истории — OI в монетах");
    assert.equal(c.delta,`цена +${priceExpected.toFixed(1)}% / 24ч`,"цена обязана сравниваться с ТЕМ ЖЕ снимком, а не с закрытием прошлых суток");
    // Пауза публикации: ближайший снимок — 26 часов назад. Подпись называет настоящее окно.
    const gapped=tick({previous:{...previous,history:previous.history.filter(h=>Date.parse(h.t)<now-25*H)}});
    assert.match(card(gapped.pub,"oi_purge_24h").value,/ \/ 26ч$/,"после паузы публикации подпись обязана называть настоящее окно");
    assert.match(card(gapped.pub,"oi_purge_24h").delta,/ \/ 26ч$/);
    // Базы в окне ±3 часа нет — карточка пуста.
    const empty=tick({previous:{...previous,history:previous.history.filter(h=>Date.parse(h.t)>now-3*H)}});
    assert.equal(card(empty.pub,"oi_purge_24h").value,"—");
    assert.equal(card(empty.pub,"oi_purge_24h").delta,"");
  }

  // ---- C4. Новые публикуемые поля: холодный старт ----
  {
    const s=cold.pub;
    assert.equal(s.regime_birth,null,"холодный старт: записи о рождении кандидата нет");
    assert.equal(s.tick_diff,null,"холодный старт: сравнивать не с чем");
    assert.deepEqual(s.diagnostics,[],"ни один необязательный расчёт не отказал");
    assert.deepEqual(optionalSnapshotProblemsV1(s),[],"новые поля проходят контракт публичного снимка");
    // Уровни MVRV согласованы с карточкой: текущее значение лежит по ту сторону каждого уровня,
    // по какую перцентиль карточки лежит от порога. Это и есть «то же окно, что у карточки».
    const levels=s.valuation_levels,percentile=card(s,"mvrv_cycle").value_num;
    assert.deepEqual(levels.levels.map(x=>[x.key,x.percentile]),[["capitulation_floor",10],["recovery_anchor",25],["valuation_gate",82],["euphoria",95]]);
    assert.equal(levels.window_days,1460);
    for(const level of levels.levels){
      assert.ok(Number.isFinite(level.mvrv)&&Number.isFinite(level.price_usd),`уровень ${level.key} посчитан`);
      if(levels.mvrv<level.mvrv-2e-4)assert.ok(percentile<=level.percentile,`MVRV ниже уровня ${level.key} — перцентиль карточки не выше ${level.percentile}: ${percentile}`);
      if(levels.mvrv>level.mvrv+2e-4)assert.ok(percentile>=level.percentile,`MVRV выше уровня ${level.key} — перцентиль карточки не ниже ${level.percentile}: ${percentile}`);
      assert.ok(Math.abs(level.price_usd/(level.mvrv*levels.realized_price_usd)-1)<.002,"цена уровня = уровень × реализованная цена");
    }
    // Выпуск 2.15.1. Окно всей истории объявлено использованным ровно тогда, когда его читает боевое правило;
    // его перцентиль — тот, что записал движок; цена правила у двух «дешёвых» порогов — меньшая из двух цен.
    const live=s.live_inputs,cheapKeys=["capitulation_floor","recovery_anchor"];
    // В синтетике ряда всей истории нет: правило читает одно окно, и поле говорит это прямо. Путь двух окон
    // закрыт unit-тестом (сверка с правилом движка на границе) и строгой проверкой живого снимка.
    assert.deepEqual([live.deep_window_used,levels.deep],[false,{used:false,reason:"single_window"}],"уровни объявляют то же окно, что читает правило");
    for(const level of levels.levels){
      if(!cheapKeys.includes(level.key)){assert.ok(!("rule_price_usd" in level)&&!("mvrv_deep" in level),`${level.key}: полей правила «дёшево» нет`);continue;}
      assert.ok(!("mvrv_deep" in level)&&!("price_usd_deep" in level),`${level.key}: уровня всей истории нет`);
      assert.equal(level.rule_price_usd,level.price_usd,`${level.key}: при одном окне цена правила — цена окна четырёх лет`);
    }
    // «Дёшево» по правилу ⇔ цена дня наблюдения не выше цены правила (на границе — допуск округления).
    {const floor=levels.levels.find(x=>x.key==="capitulation_floor"),close=levels.mvrv*levels.realized_price_usd;
      if(close<floor.rule_price_usd*.998)assert.equal(live.cheap,true,"цена ниже цены правила — правило видит «дёшево»");
      if(close>floor.rule_price_usd*1.002)assert.equal(live.cheap,false,"цена выше цены правила — правило «дёшево» не видит");}
    // Карточки детекторов так, как их читает правило, и разница фиксов: на холодном старте её нет.
    assert.deepEqual(Object.keys(live.detectors),["recovery","macro_shock","distribution","integrity"]);
    // Выпуск 2.16.0: карточка целостности рынка — по правилу набора v3 (подтверждение разброса вторым снимком).
    assert.deepEqual([live.detectors.integrity.state,live.detectors.integrity.pending,s.decision.inputs.integrity.state,s.decision.inputs.integrity.streak],[s.detectors.find(d=>d.id==="integrity").state,false,s.detectors.find(d=>d.id==="integrity").state,null]);
    assert.match(live.detectors.integrity.logic,/на втором снимке подряд/);
    assert.deepEqual([live.detectors.recovery.state,live.detectors.macro_shock.state,live.detectors.distribution.reference],[live.recovery.state,live.macro_shock_state,true]);
    assert.equal(s.regime_meta.strategic.fix_diff,null,"холодный старт: прошлого фикса нет — разницы фиксов нет");
    // Сверка потоков и остатка бирж: в синтетике три ряда — независимые блуждания, разрыв заведомо
    // больше допуска. Предупреждение обязано нести ровно то, что даёт измерение на тех же рядах.
    process.env.PREVIOUS_STATE=join(dir,"absent.json");process.env.PREVIOUS_PUBLIC=join(dir,"absent.json");
    const {exchangeFlowSupplyCheck}=await import("./fetch-snapshot.mjs");
    const check=exchangeFlowSupplyCheck(cold.state.datasets.coinmetrics.data),warning=s.data_warnings.find(x=>x.code==="exchange_flow_supply_mismatch");
    assert.ok(Math.abs(check.gap_btc)>5000,"фикстура обязана давать разрыв больше допуска, иначе проверка пуста");
    assert.deepEqual([warning?.source,warning?.value,warning?.threshold,warning?.affects],["coinmetrics",Math.sign(check.gap_btc)*Math.round(Math.abs(check.gap_btc)),5000,["exchange_supply","exchange_netflow_30d"]]);
    // Потоки синтетики расходятся с остатком, поэтому панель считает их по остатку: месячная карточка —
    // изменение остатка за 30 дней с новой подписью источника, а сырой пакет в состоянии остаётся как был.
    {
      const supply=cold.state.datasets.coinmetrics.data.SplyExNtv,lastS=supply.at(-1),base=supply.find(p=>p.t===lastS.t-30*86400000),card=s.metrics.find(x=>x.id==="exchange_netflow_30d");
      assert.ok(base&&Math.abs(card.value_num-(lastS.v-base.v))<1e-6,`карточка месяца — изменение остатка: ${card.value_num}`);
      assert.equal(card.source,"Coin Metrics · остаток бирж без переезда");
      assert.equal(s.metrics.find(x=>x.id==="exchange_supply").source,"Coin Metrics · без переезда бирж","подпись голосующей карточки семьи — тоже смена метода");
      assert.ok(Math.abs(exchangeFlowSupplyCheck(cold.state.datasets.coinmetrics.data).gap_btc-check.gap_btc)<1e-9,"в состоянии лежит сырой пакет поставщика");
      // Сутки переезда бирж (13.12.2026): предупреждение в снимке — ровно то, что правка даёт на сыром пакете
      // из состояния. Независимые блуждания синтетики дают и односторонние сутки — проводка проверяется на них.
      const {neutralizeExchangeMigrationsV1,exchangeMigrationWarning}=await import("./fetch-snapshot.mjs");
      const want=exchangeMigrationWarning(neutralizeExchangeMigrationsV1(cold.state.datasets.coinmetrics.data).summary,Date.parse(s.generated_at));
      assert.ok(want,"фикстура обязана давать сутки переезда, иначе проверка пуста");
      assert.deepEqual(s.data_warnings.find(x=>x.code==="exchange_migration_days")??null,want,"предупреждение о сутках переезда доезжает до снимка");
    }
    // На качество решения и состояние источника предупреждение не влияет.
    assert.equal(s.sources.coinmetrics.state,"mock");
    assert.equal(s.decision.quality.status,"good","предупреждение о данных не имеет права понижать качество решения");
    assert.equal(s.data_warnings.some(x=>x.code==="redundancy_lost"),false,"в синтетике у источника ETF нет ног — и предупреждения о резерве нет");
    // Прибавка к размеру публичного снимка — в пределах потолков.
    const bytes=optionalSnapshotBytesV1(s);
    assert.ok(bytes.total>0&&bytes.total<Object.values(OPTIONAL_FIELD_MAX_BYTES).reduce((a,b)=>a+b,0));
  }

  // ---- Выпуск 2.17.0. Прогноз, риск, события и покрытие OI — в снимке; решение от них не зависит ----
  {
    const s=cold.pub,o=s.outlook;
    assert.deepEqual([o.reason,o.horizons.map(h=>h.key),o.horizons.every(h=>h.levels.length>0),o.trail.length],[null,["near","far"],true,1],"прогноз посчитан по книге опционов пакета деривативов");
    assert.ok(["above","mixed","below_200d","below_200w"].includes(o.history_state),"состояние тренда для справки — от движка");
    assert.equal(o.risk.target_pct,s.decision.target_pct,"риск — на доле решения");
    // Календарь однажды кончится — тогда в строке останутся экспирации из книги опционов, и проверка обязана это пережить.
    assert.ok(s.events.some(e=>e.key==="options"&&e.oi_btc>0)&&s.events.every(e=>Date.parse(e.at)+DAY>Date.parse(s.generated_at)),"события — впереди");
    assert.deepEqual([s.quality_reasons,s.decision.quality.status],[[],"good"]);
    assert.deepEqual(Object.keys(card(s,"oi_quality").coverage),["tracked_btc","venues","compared_venues","cme_btc","cme_as_of","share_pct"]);
    assert.equal(card(s,"carry_regime").source,card(s,"oi_quality").source,"подпись источника у карточек плеча — одна, по пакету");
    // Книга опционов старше трёх часов или её нет: блок пуст с причиной, след на месте, решение то же до цели.
    const real=()=>({...structuredClone(cold.state),mock:false}),base=offlineTick(real()),drop=change=>{const st=real();change(st.datasets.derivatives);return offlineTick(st);};
    const old=drop(d=>{d.options_view.at=new Date(Date.now()-4*H).toISOString();}),none=drop(d=>{delete d.options_view;});
    for(const [got,reason] of [[base,null],[old,"options_stale"],[none,"no_options"]]){
      assert.deepEqual([got.pub.outlook.reason,got.pub.outlook.trail.length],[reason,1]);
      assert.deepEqual([got.pub.regime,got.pub.decision.target_pct,got.pub.decision.quality.status,got.pub.decision.binding_overlays],[base.pub.regime,base.pub.decision.target_pct,base.pub.decision.quality.status,base.pub.decision.binding_overlays],`решение не зависит от прогноза (${reason})`);
      assert.deepEqual([optionalSnapshotProblemsV1(got.pub),got.pub.diagnostics,got.verify.status],[[],[],0],got.verify.text);
    }
    assert.ok(old.pub.outlook.risk===null&&old.pub.outlook.horizons.length===0);
    // Испорченный след раздул блок сверх бюджета: прогноз пуст и назван в диагностике, снимок проходит проверку, цель та же.
    const spoiled=real();spoiled.outlook.trail=[{t:new Date(Date.now()-H).toISOString(),e:{x:Array.from({length:9000},()=>1)}}];
    const sick=offlineTick(spoiled);
    assert.deepEqual([sick.pub.outlook.reason,sick.pub.outlook.trail,sick.pub.diagnostics.map(x=>x.scope),sick.verify.status,sick.pub.decision.target_pct],["failed",[],["outlook"],0,base.pub.decision.target_pct],sick.verify.text);
    // Пол капитуляции стоит: риск — на цели с полом (40 %), а не на ступени режима (5 %), и назван срок снятия пола.
    const capped=real(),v3=capped.monitoring.variants_state.v3;Object.assign(v3,{s:"defensive",c:"defensive",p:null,n:0,tg:40,cf:1,cx:0,ov:["capitulation_floor"],d:Math.floor(Date.now()/DAY)});
    const held=offlineTick(capped).pub;
    assert.deepEqual([held.decision.target_pct,held.decision.base_target_pct,held.outlook.risk.target_pct],[40,5,40]);
    assert.deepEqual([typeof held.valuation_levels.floor_exit.price_usd,held.valuation_levels.floor_exit.price_usd===Math.round(held.price),base.pub.valuation_levels.floor_exit],["number",true,undefined],"срок снятия — у действующего пола и по нынешней цене");
    // Сутки перекладки бирж в недельной ноге понижают качество и названы словами. Перекладка — вчера.
    const st=real(),cm=st.datasets.coinmetrics.data,t=cm.SplyExNtv.at(-1).t,bump=(id,v)=>{const p=cm[id].find(x=>x.t===t);p.v=v;};
    bump("FlowInExNtv",1_000);bump("FlowOutExNtv",200_000);cm.SplyExNtv.at(-1).v=cm.SplyExNtv.at(-2).v-199_000;
    const moved=offlineTick(st),day=new Date(t).toISOString().slice(0,10);
    assert.deepEqual([moved.pub.decision.quality.degraded_inputs,moved.pub.decision.quality.status],[1,"degraded"]);
    assert.ok(moved.pub.quality_reasons.some(x=>x.code==="exchange_migration"&&x.text.includes(`${day.slice(8,10)}.${day.slice(5,7)}`)),"причина названа словами и датой");
  }

  // ---- C4. Второй такт на том же состоянии: разница снимков описывает только настоящие изменения ----
  {
    const second=tick({previous:cold.state}),diff=second.pub.tick_diff;
    assert.ok(diff&&Array.isArray(diff.families)&&Array.isArray(diff.detectors),"со второго такта разница снимков есть");
    for(const row of diff.families){
      assert.equal(card(cold.pub,row.id).score,row.from,`${row.id}: from — балл прошлого снимка`);
      assert.equal(card(second.pub,row.id).score,row.to,`${row.id}: to — балл этого снимка`);
    }
    const changed=second.pub.metrics.filter(m=>m.vote&&m.score!==card(cold.pub,m.id).score).map(m=>m.id);
    assert.deepEqual(diff.families.map(x=>x.id),changed,"в разнице — все изменившиеся голосующие карточки и только они");
    for(const horizon of ["strategic","tactical"])
      if(second.pub.regime_meta[horizon].candidate===cold.pub.regime_meta[horizon].candidate)assert.equal(second.pub.regime_birth[horizon],null,`${horizon}: кандидат прежний, записи о рождении ещё не было — null`);
    assert.deepEqual(second.pub.diagnostics,[]);
  }

  // ---- C4. Рождение кандидата боевого режима: запись на ФИКСЕ, где он сменился, перенос, отказы ----
  // С выпуска 2.15.0 среднесрочный режим — боевой набор v3: кандидат меняется только на суточном
  // фиксе (первый прогон не раньше 06:00 UTC), а причина — разница с прошлым фиксом. Сценарию нужен
  // прогон, на который фикс приходится, поэтому часы дочернего процесса переводятся на 06:30 UTC
  // суток, следующих за последним фиксом холодного старта (перевод только вперёд).
  {
    const shiftModule=pathToFileURL(fileURLToPath(new URL("./collector-shift-clock.mjs",import.meta.url))).href;
    const lastFixDay=cold.state.monitoring.variants_state.v3.d,nextFix=(lastFixDay+1)*DAY+6.5*H,t0=Date.now();
    // Часы идут: каждый следующий прогон сценария чуть позже предыдущего, но в тех же сутках фикса.
    // Сдвиг — к уже сдвинутым часам набора: под прогоном check со сдвигом (collector-shift-clock) t0 сдвинут,
    // а переменная SHIFT_CLOCK_HOURS у дочернего процесса одна; без суммы его часы уезжали в прошлое
    // относительно холодного старта, и фикс сценария не наступал (13.12.2026: красный check со сдвигом).
    const atFix=()=>({SHIFT_CLOCK_HOURS:String((Number(process.env.SHIFT_CLOCK_HOURS)||0)+(nextFix-t0)/H),NODE_OPTIONS:`${process.env.NODE_OPTIONS||""} --import=${shiftModule}`.trim()});
    assert.ok(nextFix>t0,"фикс сценария — в будущем относительно настоящих часов");
    const now=cold.pub,liveNow=now.regime_meta.strategic,otherCandidate=liveNow.candidate==="defensive"?"transition":"defensive";
    assert.ok(liveNow.fix&&typeof liveNow.fix_at==="string","холодный старт оставляет снимок фикса в состоянии режима");
    const crafted=structuredClone(cold.state),other=score=>score===-1?-2:-1;
    // В «прошлом» фиксе другой кандидат, у двух семей другие баллы, у блока спроса другой балл, у детектора другое состояние.
    const before=crafted.regime_meta.strategic;
    before.candidate=otherCandidate;
    const etfBefore=other(before.fix.families.demand.etf),liquidityBefore=other(before.fix.families.macro.liquidity);
    before.fix.families.demand.etf=etfBefore;before.fix.families.macro.liquidity=liquidityBefore;
    const demandBefore=before.fix.blocks.demand-37.5;before.fix.blocks.demand=demandBefore;
    const recoveryBefore=before.fix.recovery_state==="calm"?"watch":"calm";before.fix.recovery_state=recoveryBefore;
    crafted.detectors.find(x=>x.id==="leverage").state=now.detectors.find(x=>x.id==="leverage").state==="calm"?"watch":"calm";   // детектор краткосрочного контура
    const born=tick({previous:crafted,env:atFix()}),birth=born.pub.regime_birth.strategic,meta=born.pub.regime_meta.strategic,fix=meta.fix;
    assert.equal(meta.fix_at,born.pub.generated_at,"на этом прогоне состоялся фикс");
    assert.ok(born.pub.decision.reason_codes.includes("fix"),`решение принято на фиксе: ${born.pub.decision.reason_codes}`);
    const bands=MODEL_POLICY_V1.regime_bands,band=v=>v>=bands.supportive_min?"supportive":v<=bands.adverse_max?"adverse":"neutral";
    assert.deepEqual([birth.candidate,birth.from_candidate],[meta.candidate,otherCandidate]);
    assert.equal(birth.t,born.pub.generated_at,"запись делается на фиксе, где кандидат сменился");
    assert.equal(birth.t,meta.since,"рождение кандидата совпадает с началом его счёта фиксов");
    assert.equal(meta.count,1);
    assert.equal(birth.price,born.pub.price);
    assert.deepEqual(birth.blocks.demand,{from:demandBefore,to:fix.blocks.demand,band_from:band(demandBefore),band_to:band(fix.blocks.demand)},"блок — с баллами и полосами прошлого и этого фикса");
    // Семьи — все, чей балл на этом фиксе отличается от прошлого, с именами карточек; баллы — как их читает движок v3.
    const expected=[];
    for(const [block,scores] of Object.entries(fix.families))for(const [family,to] of Object.entries(scores)){const from=before.fix.families[block]?.[family];if(typeof from==="number"&&typeof to==="number"&&from!==to){const c=now.metrics.find(m=>m.vote&&m.block===block&&m.family===family&&m.strategic!==false);expected.push([block,family,c?.id??null,c?.name??null,from,to]);}}
    assert.deepEqual(birth.families.map(x=>[x.block,x.family,x.id,x.name,x.from,x.to]),expected.slice(0,8),"семьи — только изменившиеся между фиксами, имена из карточек");
    assert.ok(expected.some(x=>x[2]==="liquidity_regime"&&x[4]===liquidityBefore)&&expected.some(x=>x[2]==="etf_regime"&&x[4]===etfBefore),"обе подменённые семьи попали в причину");
    assert.deepEqual(birth.detectors.filter(x=>x.id==="recovery"),fix.recovery_state===recoveryBefore?[]:[{id:"recovery",from:recoveryBefore,to:fix.recovery_state}],"детектор восстановления — по состоянию движка на фиксах");
    assert.equal(birth.note,null);
    assert.equal(born.pub.regime_birth.tactical,null,"краткосрочный кандидат не менялся");
    assert.ok(born.pub.tick_diff.detectors.some(x=>x.id==="leverage"),"разница соседних снимков по-прежнему несёт изменившиеся детекторы");
    assert.deepEqual(optionalSnapshotProblemsV1(born.pub),[]);
    // Выпуск 2.15.1: разница двух фиксов опубликована в состоянии режима — все изменившиеся семьи с именами
    // карточек (в причине рождения их не больше восьми), детекторы по состоянию движка, срок обоих фиксов.
    const fixDiff=meta.fix_diff;
    assert.deepEqual([fixDiff.at,fixDiff.from_at,fixDiff.source],[meta.fix_at,liveNow.fix_at,"fix"]);
    assert.deepEqual(fixDiff.families.map(x=>[x.block,x.family,x.id,x.name,x.from,x.to]),expected.slice(0,12),"разница фиксов — те же семьи, что в причине рождения, с именами");
    assert.deepEqual(fixDiff.detectors,birth.detectors,"детекторы разницы фиксов — те же, что в причине рождения");
    // Перенос: пока кандидат тот же, запись едет из прогона в прогон без изменений — через внутреннее
    // состояние и через опубликованный снимок (так сборщик стартует после потери состояния).
    const carried=tick({previous:born.state,env:atFix()});
    assert.deepEqual(carried.pub.regime_meta.strategic.fix_diff,fixDiff,"между фиксами разница фиксов переносится без изменений");
    assert.deepEqual(carried.pub.regime_birth.strategic,birth,"запись о рождении переносится, пока кандидат тот же");
    assert.deepEqual([carried.pub.regime_meta.strategic.fix_at,carried.pub.regime_meta.strategic.count],[meta.fix_at,1],"между фиксами фикс и счёт стоят");
    assert.ok(carried.pub.decision.reason_codes.includes("between_fixes"));
    assert.deepEqual(tick({previous:carried.state,env:atFix()}).pub.regime_birth.strategic,birth,"и на третьем прогоне тоже");
    assert.deepEqual(tick({previous:born.pub,env:atFix()}).pub.regime_birth.strategic,birth,"перенос работает и от опубликованного снимка");

    // ОТКАЗ НЕОБЯЗАТЕЛЬНОГО РАСЧЁТА: null, строка диагностики, сбор не падает, качество не понижено.
    const broken=tick({previous:{...crafted,detectors:"мусор"},env:atFix()});
    assert.equal(broken.pub.regime_birth,null);assert.equal(broken.pub.tick_diff,null);
    assert.deepEqual(broken.pub.diagnostics.map(x=>x.scope),["tick_diff","regime_birth"],"отказавшие расчёты названы в диагностике снимка");
    assert.ok(broken.pub.diagnostics.every(x=>typeof x.error==="string"&&x.error.length>0));
    assert.match(broken.stderr,/optional calculation failed: regime_birth/,"и в журнале прогона");
    assert.equal(broken.pub.decision.quality.status,born.pub.decision.quality.status,"отказ необязательного расчёта не имеет права понижать качество решения");
    assert.equal(broken.pub.decision.target_pct,born.pub.decision.target_pct,"и цель от него не зависит");
    assert.ok(broken.pub.valuation_levels&&Array.isArray(broken.pub.data_warnings),"остальные необязательные поля при этом посчитаны");
    assert.deepEqual(optionalSnapshotProblemsV1(broken.pub),[]);
    // Результат, не прошедший контракт снимка, до публикации не доходит: перенесённая запись,
    // раздутая сверх бюджета размера, заменяется на null со строкой диагностики.
    const fat=structuredClone(born.state);
    fat.regime_birth.strategic.families=Array.from({length:300},(_,i)=>({block:"demand",family:"etf",id:`m${i}`,name:"х".repeat(30),from:0,to:1}));
    const trimmed=tick({previous:fat,env:atFix()});
    assert.equal(trimmed.pub.regime_birth,null);
    assert.match(trimmed.pub.diagnostics.find(x=>x.scope==="regime_birth")?.error||"",/не прошло контракт снимка/);
  }

  // ---- C5. Опора v1: гистерезис прежних правил идёт от СВОЕГО прежнего состояния, а не от боевого режима ----
  {
    // Прежнее состояние — не синтетика (иначе гистерезис принимает кандидата сразу). У опоры —
    // «конструктивный», опубликованный боевой режим — как на холодном старте. Кандидат v1 на этом
    // прогоне хуже конструктивного: понижение требует двух снимков подряд, поэтому опора обязана
    // остаться «конструктивной» со счётом встречных снимков 1. Читай сборщик состояние v1 из
    // опубликованного режима — он увидел бы там тот же режим, что и кандидат, и счёта не было бы.
    const since=new Date(Date.parse(cold.pub.generated_at)-H).toISOString();
    const crafted={...structuredClone(cold.state),mock:false,reference_v1:{regime:{strategic:"constructive"},regime_meta:{strategic:{state:"constructive",candidate:"constructive",count:5,since,downStreak:0,anchor:"constructive"}},decision:cold.state.reference_v1.decision}};
    const next=tick({previous:crafted}),ref=next.pub.reference_v1,candidate=ref.regime_meta.strategic.candidate;
    assert.ok(["transition","deteriorating","defensive","unconfirmed_positive"].includes(candidate),`фикстура: кандидат v1 в синтетике хуже конструктивного: ${candidate}`);
    assert.deepEqual([ref.regime.strategic,ref.regime_meta.strategic.state,ref.regime_meta.strategic.downStreak,ref.decision.strategic],["constructive","constructive",1,"constructive"],"опора держит свой режим до второго встречного снимка");
    assert.equal(next.pub.regime.strategic,next.pub.decision.strategic,"опубликованный режим — режим боевого решения");
    assert.notEqual(next.pub.regime.strategic,"constructive","боевой режим от состояния опоры не зависит");
    // Второй встречный снимок подряд — понижение опоры принято.
    const confirmed=tick({previous:{...next.state,mock:false}}).pub.reference_v1;
    assert.deepEqual([confirmed.regime.strategic,confirmed.regime_meta.strategic.downStreak],[candidate,2]);
  }

  // ---- C6. Что compute() передаёт монитору: входы вариантов, значения теневых карточек, рождение, разница ----
  {
    const driver=join(dir,"extras.mjs"),statePath=join(dir,"extras.prev.json");
    writeFileSync(statePath,JSON.stringify(cold.state));
    writeFileSync(driver,`
const m=await import(process.env.MODULE_URL);
await m.collect();
// Основной и резервный ряды MVRV в синтетике совпадают — чтобы видеть, какой из них выбран, резервный
// сдвигается на 1 %; в режиме fallback основной ряд Coin Metrics убирается вовсе.
const reserve=m.collectorDatasets.blockchain_onchain.data;reserve.MVRV=reserve.MVRV.map(p=>({t:p.t,v:p.v*1.01}));
if(process.env.MVRV_SOURCE==="fallback")m.collectorDatasets.coinmetrics.data={...m.collectorDatasets.coinmetrics.data,CapMVRVCur:[]};
const mvrvLast={main:m.collectorDatasets.coinmetrics.data.CapMVRVCur.at(-1)?.v??null,reserve:reserve.MVRV.at(-1).v};
const snap=m.compute(),call=m.monitorCallArguments(),x={variantInputs:call.variantInputs,shadowValues:call.shadowValues,regimeBirth:call.regimeBirth,tickDiff:call.tickDiff};
const brief=a=>a===null?null:{n:a.length,first:a[0],last:a[a.length-1]};
console.log(JSON.stringify({snap:{price:snap.price,regime:snap.regime,regime_meta:snap.regime_meta,reference_v1:snap.reference_v1,live_inputs:snap.live_inputs,decision:snap.decision,blocks:snap.blocks,override:snap.override,detectors:snap.detectors,scores:snap.scores,
  regime_birth:snap.regime_birth,tick_diff:snap.tick_diff,metrics:snap.metrics.map(q=>({id:q.id,vote:q.vote,score:q.score,value_num:q.value_num,observed_at:q.observed_at})),diagnostics:snap.diagnostics},
  parameters:Object.keys(call),mvrvLast,valuation_levels:snap.valuation_levels,mvrvCardSource:snap.metrics.find(q=>q.id==="mvrv_cycle").source,
  extras:{...x,variantInputs:{...x.variantInputs,series:Object.fromEntries(Object.entries(x.variantInputs.series).map(([k,v])=>[k,brief(v)]))}}}));
`);
    const drive=(env={})=>{
      const r=spawnSync(process.execPath,[driver],{encoding:"utf8",maxBuffer:1<<26,env:{...process.env,MOCK:"1",MODULE_URL:new URL("./fetch-snapshot.mjs",import.meta.url).href,PREVIOUS_STATE:statePath,PREVIOUS_PUBLIC:join(dir,"absent.json"),...env}});
      if(r.status!==0)throw new Error(`проводка монитора: сборщик упал\n${r.stdout||""}${r.stderr||""}`);
      return JSON.parse(r.stdout.trim().split("\n").at(-1));
    };
    const main=drive(),{snap,extras,parameters}=main,v=extras.variantInputs,det=id=>snap.detectors.find(x=>x.id===id).state,mvrv=snap.metrics.find(x=>x.id==="mvrv_cycle");
    // Имена параметров вызова — граница потоков «сборщик» ↔ «монитор» (SPEC 1.3): прежние четырнадцать и четыре новых.
    assert.deepEqual(parameters,["previousMonitor","referenceDecision","referenceRegimeMeta","variantRun","now","price","decision","inputSummary","sourceVintages","revisionAlerts","cashQuotePct","cashQuoteBasis","priceSeries","previousSnapshotPresent","regimeMeta","shadowHysteresis","v2Inputs","variantInputs","shadowValues","regimeBirth","tickDiff"],"параметры вызова монитора: с выпуска 2.15.0 — опора v1 и готовый прогон движка вариантов");
    // Выпуск 2.16.0: плюс признак аварии линии v3 (правило ревизии 3) — булево, рядом с признаком v1.
    assert.deepEqual(Object.keys(v),["price","hard_override","hard_override_v3","v1","families","series","observed_at"],"входы вариантов — ключи SPEC 1.4 и признак аварии v3");
    assert.equal(v.hard_override_v3,snap.decision.strategic==="emergency","признак аварии v3 — тот, по которому принято решение");
    // critical_ok — покрытие среднесрочного контура; в снимке публикуется только общее (оба горизонта),
    // поэтому сверяется следствие: общее покрытие в порядке — значит, и среднесрочное тоже.
    assert.equal(typeof v.v1.critical_ok,"boolean");
    if(snap.scores.critical_coverage_ok)assert.equal(v.v1.critical_ok,true,"при полном покрытии среднесрочный контур не может быть «insufficient»");
    if(snap.scores.critical_missing.strategic.length)assert.equal(v.v1.critical_ok,false,"нет обязательной среднесрочной семьи — покрытия нет");
    // Состояние v1 во входах движка — опора (reference_v1), а не опубликованные режим и решение: те — боевого набора v3.
    const ref=snap.reference_v1;
    assert.deepEqual(v.v1,{state:ref.regime.strategic,candidate:ref.regime_meta.strategic.candidate,critical_ok:v.v1.critical_ok,target_pct:ref.decision.target_pct,
      recovery_state:det("recovery"),macro_shock_state:det("macro_shock"),distribution_state:det("distribution"),mvrv_percentile:mvrv.value_num,valuation_score:mvrv.score},"состояние v1 — опора, опубликованная в этом же снимке");
    assert.deepEqual([v.price,v.hard_override],[snap.price,!!snap.override]);
    assert.equal(v.v1.mvrv_percentile,ref.decision.inputs.mvrv_percentile,"перцентиль MVRV — тот же, по которому собрано решение v1");
    for(const block of ["macro","demand","cycle"]){
      const s=snap.blocks[block].strategic;
      assert.deepEqual(v.families[block],Object.fromEntries(s.expected.map(f=>[f,s.families[f]??null])),`${block}: баллы семей — из блока, отсутствующая семья — null`);
    }
    assert.deepEqual([Object.keys(v.families.macro),Object.keys(v.families.demand),Object.keys(v.families.cycle)],[["liquidity","conditions","stress"],["etf","stablecoins","exchange_supply","institutional"],["valuation","network","activity","miners","trend"]],"двенадцать среднесрочных семей по трём блокам");
    assert.deepEqual(Object.keys(v.series),["hashrate","difficulty","exchange_supply","exchange_netflow","price_daily","mvrv","mvrv_deep"]);
    for(const [name,min] of [["hashrate",300],["difficulty",60],["exchange_supply",180],["exchange_netflow",180],["price_daily",1200],["mvrv",180]]){
      assert.ok(v.series[name].n>=min,`ряд ${name}: ${v.series[name].n} точек`);
      assert.ok(Number.isFinite(v.series[name].last.t)&&Number.isFinite(v.series[name].last.v),`ряд ${name}: точки {t,v}`);
    }
    assert.equal(v.series.mvrv_deep,null,"в синтетике глубокого ряда нет — честный null, а не пустой массив");
    assert.deepEqual(Object.keys(v.observed_at),["mvrv","coinmetrics","etf","network","market","mvrv_deep","macro_liquidity","macro_conditions","macro_stress"]);
    assert.ok(["mvrv","coinmetrics","etf","network","market"].every(k=>Number.isFinite(Date.parse(v.observed_at[k]))));
    // Даты макровходов — те, что стоят на голосующих карточках этого же снимка (суточный фикс кандидата публикует их возраст).
    for(const [key,id] of [["macro_liquidity","liquidity_regime"],["macro_conditions","financial_conditions"],["macro_stress","system_stress"]])assert.equal(v.observed_at[key],snap.metrics.find(x=>x.id===id).observed_at??null,`${key} — дата карточки ${id}`);
    const shadowIds=["tga_daily","g3_liquidity","gold_axis","sth_pricing","realized_pnl","options_structure","oi_purge_24h","hash_ribbons"];
    assert.deepEqual(Object.keys(extras.shadowValues),shadowIds,"значения восьми теневых карточек");
    for(const id of shadowIds)assert.equal(extras.shadowValues[id],snap.metrics.find(x=>x.id===id).value_num,`${id}: value_num карточки`);
    assert.ok(Number.isFinite(extras.shadowValues.hash_ribbons),"хотя бы одна теневая карточка в синтетике несёт число");
    assert.deepEqual(extras.regimeBirth,snap.regime_birth,"монитору уходит та же запись о рождении, что публикуется");
    assert.deepEqual(extras.tickDiff,snap.tick_diff,"и та же разница снимков");
    assert.deepEqual(snap.diagnostics,[]);
    // РЯД MVRV — ТОТ, ПО КОТОРОМУ СЧИТАЕТ v1. Пока жив Coin Metrics, вариантам и уровням оценки идёт его
    // ряд; когда его нет, карточка v1 переходит на резерв целиком — и вместе с ней обязаны перейти они.
    const round4=x=>Math.round(x*1e4)/1e4;
    assert.notEqual(main.mvrvLast.main,main.mvrvLast.reserve,"фикстура обязана различать основной и резервный ряды");
    assert.equal(v.series.mvrv.last.v,main.mvrvLast.main,"вариантам идёт основной ряд Coin Metrics");
    assert.equal(main.valuation_levels.mvrv,round4(main.mvrvLast.main),"уровни оценки считаются по нему же");
    assert.equal(main.mvrvCardSource,"Coin Metrics");
    const fallback=drive({MVRV_SOURCE:"fallback"});
    assert.notEqual(fallback.mvrvCardSource,"Coin Metrics","без основного ряда карточка v1 переходит на резерв");
    assert.equal(fallback.extras.variantInputs.series.mvrv.last.v,fallback.mvrvLast.reserve,"и вариантам идёт тот же резервный ряд");
    assert.equal(fallback.valuation_levels.mvrv,round4(fallback.mvrvLast.reserve),"и уровни оценки считаются по нему");
    assert.equal(fallback.extras.variantInputs.v1.mvrv_percentile,fallback.snap.metrics.find(x=>x.id==="mvrv_cycle").value_num);
  }

  // СЦЕНАРИИ БЕЗ СЕТИ. Состояние прошлого такта — такт на синтетике, признанный боевым (mock:false): его
  // наборы годятся в кэш. Сети нет, поэтому каждый набор либо приходит из кэша, либо честно отсутствует.
  const live=()=>{const s=structuredClone(cold.state);s.mock=false;return s;};
  const base=offlineTick(live());
  assert.equal(base.verify.status,0,`такт без сети на исправном состоянии обязан проходить гейт публикации:\n${base.verify.text}`);

  // ---- П5 (выпуск 2.16.0). Сверка дневных свечей: закрытие дня, расходящееся с Bitstamp и Kraken, — медианой ----
  {
    const st=live(),price=st.datasets.market.data.price,day=price.at(-10),refs=price.filter(p=>p.t+DAY<=Date.now()).map(p=>({t:p.t,v:p.t===day.t?p.v*1.06:p.v*1.001}));
    st.datasets.candle_refs={data:{bitstamp:refs,kraken:refs.map(p=>({t:p.t,v:p.t===day.t?p.v*1.0004:p.v/1.001}))},observed_at:new Date(refs.at(-1).t).toISOString(),fetched_at:new Date().toISOString(),source:"Bitstamp · Kraken",source_url:"https://www.bitstamp.net/api/",source_urls:["https://www.bitstamp.net/api/"]};
    const got=offlineTick(st),w=(got.pub.data_warnings||[]).find(x=>x.code==="daily_close_repaired");
    assert.equal(got.verify.status,0,got.verify.text);
    assert.ok(w&&w.value===1&&w.text.includes(new Date(day.t).toISOString().slice(8,10)),`испорченная свеча восстановлена и названа: ${JSON.stringify(w)}`);
    // Ряд цены, который читают карточки, — восстановленный: закрытие дня — медиана трёх площадок (Bitstamp).
    const ser=card(got.pub,"drawdown").series,fixed=ser.find(p=>p.t===day.t);
    assert.ok(fixed&&Math.abs(fixed.v/(day.v*1.06)-1)<1e-9,`ряд цены после сверки: ${fixed?.v} против ${day.v*1.06}`);
    assert.equal(base.pub.data_warnings?.some(x=>x.code==="daily_close_repaired")??false,false,"без данных сверки ряд как есть");
  }

  // ---- П2 (выпуск 2.16.0). Аварийный режим по разбросу площадок — только вторым снимком подряд ----
  // Кэш спота с разбросом в группе USD (Coinbase на 5 % ниже остальных, ≈ 526 б.п.; депега нет): замок v1
  // видит аварию, правило набора v3 — «ждёт подтверждения»; второй снимок через 15 минут — авария; разброс
  // ушёл — прежняя цель сразу. Депег — авария сразу, на первом же снимке.
  {
    const spread=st=>{const x=structuredClone(st);x.datasets.spot.data.coinbase=x.datasets.spot.data.kraken*0.95;return x;};
    const baseTarget=base.pub.decision.target_pct;
    const first=offlineTick(spread(live())),d1=first.pub.decision,card1=first.pub.detectors.find(x=>x.id==="integrity");
    assert.equal(first.verify.status,0,`ожидание подтверждения проходит гейт публикации:\n${first.verify.text}`);
    assert.equal(first.pub.reference_v1.decision.strategic,"emergency","опора v1 — по замку как есть: авария сразу");
    assert.deepEqual([d1.strategic==="emergency",d1.target_pct,d1.inputs.integrity.state,d1.inputs.integrity.by,d1.inputs.integrity.streak],[false,baseTarget,"pending",null,{since:first.pub.generated_at,snapshots:1}],"первый снимок с разбросом цель не меняет");
    assert.ok(d1.reason_codes.includes("integrity_unconfirmed"),"причина названа в записи решения");
    assert.deepEqual([card1.state,card1.pending,/ждёт подтверждения следующим снимком/.test(card1.inputs),first.pub.live_inputs.detectors.integrity.state,first.pub.live_inputs.detectors.integrity.pending],["watch",true,true,"watch",true]);
    assert.deepEqual([first.pub.regime.tactical==="emergency",first.pub.override,/Аварийная/.test(first.pub.phase)],[false,null,false],"краткосрочный режим, баннер и фаза — по боевому правилу");
    // Следующий снимок с тем же разбросом через 15 минут (счёт снимков — из записи прошлого решения).
    const prev2=structuredClone(first.state);prev2.decision.inputs.integrity.streak.since=new Date(Date.parse(first.pub.generated_at)-15*60_000).toISOString();
    const second=offlineTick(prev2),d2=second.pub.decision;
    assert.equal(second.verify.status,0,`подтверждённая авария проходит гейт публикации:\n${second.verify.text}`);
    assert.deepEqual([d2.strategic,d2.target_pct,d2.binding_overlays,d2.inputs.integrity.state,d2.inputs.integrity.by,d2.inputs.integrity.streak.snapshots],["emergency",0,["emergency_override"],"fired","dispersion",2]);
    assert.deepEqual([second.pub.regime.tactical,second.pub.override,second.pub.detectors.find(x=>x.id==="integrity").state,second.pub.live_inputs.detectors.integrity.state],["emergency","НАРУШЕНИЕ ЦЕЛОСТНОСТИ РЫНКА","fired","fired"]);
    // Разброс ушёл: прежняя цель сразу, счёт снимков обнулён.
    const prev3=structuredClone(second.state);prev3.datasets.spot.data=structuredClone(live().datasets.spot.data);
    const third=offlineTick(prev3),d3=third.pub.decision;
    assert.equal(third.verify.status,0,third.verify.text);
    assert.deepEqual([d3.strategic==="emergency",d3.target_pct,d3.inputs.integrity.streak,third.pub.override],[false,baseTarget,null,null],"выход из аварии — первый снимок без условия");
    // Депег — сразу.
    const depeg=st=>{const x=structuredClone(st);x.datasets.pegs.data.USDT=0.88;return x;};
    const dp=offlineTick(depeg(live())),dd=dp.pub.decision;
    assert.deepEqual([dd.strategic,dd.target_pct,dd.inputs.integrity.state,dd.inputs.integrity.by,dp.pub.reference_v1.decision.strategic],["emergency",0,"fired","depeg","emergency"],"депег — авария на первом снимке");
  }

  // ---- Н7а. Отказали все три ноги потоков ETF, кэша канона нет: состав источника по ногам опубликован ----
  // Прошлый пакет ETF каноном служить не может (его источник — не The Block), резерв тоже молчит: загрузчик
  // отказывает целиком и уносит состояние ног с собой. Ряд при этом остаётся из прошлого пакета (stale), а
  // кто из резервов жив сейчас, обязано быть видно: ноги — из самого отказа, а не из кэша.
  {
    assert.equal(String(live().datasets.etf.source).startsWith("The Block"),false,"фикстура: прошлый пакет ETF — не канон The Block");
    const etf=base.pub.sources.etf;
    assert.equal(etf.state,"stale");
    assert.match(etf.error,/^ETF flows unavailable: /,"источник отказал целиком: ни зеркал, ни кэша канона, ни резерва");
    assert.deepEqual(etf.legs?.map(l=>[l.name,l.state]),[["The Block","fail"],["The Block (tbstat)","fail"],["SosoValue","fail"],["Эмитенты (btcetfdata)","fail"]],"ноги публикуются и тогда, когда источник отказал целиком");
    assert.ok(etf.legs.every(l=>/HTTP 503/.test(l.error)),"у каждой отказавшей ноги названа причина");
    assert.ok(etf.legs.every(l=>l.since===base.pub.generated_at),"и начало серии отказов — этот такт");
    assert.deepEqual(optionalSnapshotProblemsV1(base.pub),[],"ноги отказавшего источника проходят контракт снимка");
    assert.deepEqual(base.pub.diagnostics,[]);
  }

  // ---- Н6. Испорченный кэш теневого набора: сборщик его не берёт, кандидат проходит гейт публикации ----
  {
    const now=Date.now(),day0=Math.floor(now/DAY)*DAY,at=t=>new Date(t).toISOString(),doc="https://example.org/doc";
    const daily=(n,value)=>Array.from({length:n},(_,i)=>({t:day0-(n-i)*DAY,v:value(i)}));
    // Пакет набора в той форме, в какой его кладёт в состояние loadDataset; загружен два часа назад.
    const packet=(data,over={})=>({data,observed_at:at(day0-DAY),fetched_at:at(now-2*H),source:"фикстура",source_url:doc,source_urls:[doc],...over});
    const swapTwo=rows=>{const a=rows.slice();[a[50],a[51]]=[a[51],a[50]];return a;};

    const state=live(),recently=at(now-10*60_000);
    // Исправные теневые наборы — контроль обоих путей кэша: «рано опрашивать» (квота) и «источник не ответил».
    state.datasets.sth_onchain=packet({sth_rp:daily(200,i=>60000+i),sopr:daily(200,()=>1.001),lth_sopr:daily(200,()=>1.2)});
    state.datasets.fred_JPNASSETS=packet(daily(60,i=>7e6+i));
    // Испорченные: каждый — своим способом, и каждый до правки либо ронял сбор, либо отвергал кандидата.
    state.datasets.mvrv_deep=packet(daily(2200,i=>1+i%7/10).map((p,i)=>i%9?p:{t:p.t,v:"мусор"}));   // порядок верен, значения — не числа
    state.datasets.gold=packet(swapTwo(daily(300,i=>2000+i)));                                          // две точки переставлены
    state.datasets.tga_daily=packet(daily(200,i=>800+i),{source_urls:doc});                              // список ссылок — строка
    state.datasets.fred_DEXUSEU=packet(daily(60,()=>1.1),{fetched_at:at(now+3*DAY)});                    // загрузка «из будущего»
    state.attempts={...state.attempts,sth_onchain:recently,mvrv_deep:recently};
    const got=offlineTick(state),src=k=>got.pub.sources[k];
    assert.equal(got.verify.status,0,`испорченный кэш теневого набора не имеет права отвергнуть кандидата:\n${got.verify.text}`);
    assert.equal(src("sth_onchain").state,"ok","исправный кэш теневого набора по-прежнему переиспользуется, пока опрашивать рано");
    assert.deepEqual(got.state.datasets.sth_onchain.data,state.datasets.sth_onchain.data);
    assert.equal(src("fred_JPNASSETS").state,"stale","исправный кэш теневого набора по-прежнему выручает при отказе источника");
    assert.deepEqual(got.state.datasets.fred_JPNASSETS.data,state.datasets.fred_JPNASSETS.data);
    for(const [key,why] of [["mvrv_deep","нечисловые значения"],["gold","переставленные точки"],["tga_daily","негодный список ссылок"],["fred_DEXUSEU","метка загрузки из будущего"]]){
      assert.equal(src(key).state,"fail",`${key} (${why}): испорченный кэш не берётся — источник честно отсутствует`);
      assert.equal(key in got.state.datasets,false,`${key}: испорченный пакет не переезжает в новое состояние`);
      assert.equal(src(key).decision_relevant,false);
    }
    assert.match(src("mvrv_deep").error,/source quota/,"mvrv_deep: опрашивать рано, а кэш негоден — причина названа, запроса не было");
    // Решение от теневых наборов не зависит: режим, цель и качество — как в такте без них.
    const decisive=s=>[s.regime,s.decision.target_pct,s.decision.base_target_pct,s.decision.binding_overlays,s.decision.quality];
    assert.deepEqual(decisive(got.pub),decisive(base.pub),"порча теневых наборов не меняет ни решения, ни его качества");

    // РЕШАЮЩИЙ НАБОР — КАК РАНЬШЕ. Его кэш этой проверкой не фильтруется: при отказе источника испорченный
    // пакет возвращается как stale, и останавливает его гейт публикации — кандидат отвергается, на витрине
    // остаётся прошлый снимок. Считать решение без набора молча нельзя.
    const broken=live();broken.datasets.stablecoins.data=swapTwo(broken.datasets.stablecoins.data);
    const held=offlineTick(broken);
    assert.equal(held.pub.sources.stablecoins.state,"stale","решающий набор: кэш берётся как раньше");
    assert.deepEqual(held.state.datasets.stablecoins.data,broken.datasets.stablecoins.data);
    assert.notEqual(held.verify.status,0,"кандидат с испорченным решающим набором обязан быть отвергнут");
    assert.match(held.verify.text,/unsorted dataset:stablecoins/);
  }

  // ---- Н7б. Монитор бросает исключение на новых параметрах: живая линия v1 и журнал решений не встают ----
  // Сборщик исполняется из копии модулей, где на месте монитора стоит обёртка: настоящий монитор лежит рядом
  // под другим именем, а обёртка отказывает, если получила хоть один из четырёх новых параметров (SPEC 1.3).
  // Контроль — тот же такт настоящим монитором. Часы в обоих прогонах заморожены на одном моменте, поэтому
  // решение, хэши и NAV сравниваются дословно.
  {
    const here=fileURLToPath(new URL(".",import.meta.url)),tree=join(dir,"tree"),modules=src=>["",".mjs"].includes(extname(src));   // каталоги и модули
    // Копия — содержимым файлов, без переноса прав каталога: рабочий каталог на сервере несёт setgid, а боевой
    // юнит запрещает его выставлять (cpSync падал на chmod и останавливал сбор — первый такт выкладки 13.10.2026).
    const copyFiles=(from,to,keep)=>{mkdirSync(to,{recursive:true});for(const entry of readdirSync(from,{withFileTypes:true}))if(entry.isFile()&&keep(entry.name))writeFileSync(join(to,entry.name),readFileSync(join(from,entry.name)));};
    copyFiles(here,join(tree,"scripts"),name=>extname(name)===".mjs");
    copyFiles(join(here,"..","docs"),join(tree,"docs"),name=>extname(name)===".mjs"||name==="monitor-graft-v1.json");
    renameSync(join(tree,"scripts","forward-monitor-v1.mjs"),join(tree,"scripts","forward-monitor-v1.real.mjs"));
    writeFileSync(join(tree,"scripts","forward-monitor-v1.mjs"),`export * from "./forward-monitor-v1.real.mjs";
import { updateForwardMonitorV1 as realMonitor } from "./forward-monitor-v1.real.mjs";
export function updateForwardMonitorV1(args){
  const extras=["variantInputs","shadowValues","regimeBirth","tickDiff"].filter(name=>args[name]!=null);
  if(extras.length)throw new Error("монитор не принял новые параметры: "+extras.join(", "));
  return realMonitor(args);
}
`);
    const driver=join(dir,"frozen.mjs"),statePath=join(dir,"frozen.prev.json"),frozenNow=Date.parse(cold.pub.generated_at)+15*60_000;
    writeFileSync(statePath,JSON.stringify(cold.state));
    writeFileSync(driver,`
const now=Number(process.env.FAKE_NOW),RealDate=Date;
globalThis.Date=class extends RealDate{constructor(...args){if(!args.length)super(now);else super(...args);}static now(){return now;}};
const m=await import(process.env.MODULE_URL);
await m.collect();
const s=m.compute(),call=m.monitorCallArguments();
console.log(JSON.stringify({decision:s.decision,regime:s.regime,diagnostics:s.diagnostics,extras:["variantInputs","shadowValues","regimeBirth","tickDiff"].filter(name=>call[name]!=null),
  monitoring:{updated_at:s.monitoring.updated_at,policy_v1:s.monitoring.strategies.policy_v1,performance_v1:s.monitoring.performance.policy_v1,decision_log:s.monitoring.decision_log,
    target_changes:s.monitoring.target_changes,state_changes:s.monitoring.state_changes,started_at:s.monitoring.started_at,reset_events:s.monitoring.reset_events||[]}}));
`);
    const drive=moduleUrl=>{
      const r=spawnSync(process.execPath,[driver],{encoding:"utf8",maxBuffer:1<<26,env:{...process.env,MOCK:"1",FAKE_NOW:String(frozenNow),MODULE_URL:moduleUrl,PREVIOUS_STATE:statePath,PREVIOUS_PUBLIC:join(dir,"absent.json")}});
      if(r.status!==0)throw new Error(`отказ монитора на новых параметрах уронил сбор:\n${r.stdout||""}${r.stderr||""}`);
      return{...JSON.parse(r.stdout.trim().split("\n").at(-1)),stderr:r.stderr||""};
    };
    const control=drive(new URL("./fetch-snapshot.mjs",import.meta.url).href),broken=drive(pathToFileURL(join(tree,"scripts","fetch-snapshot.mjs")).href);
    assert.deepEqual(control.extras,["variantInputs","shadowValues","regimeBirth","tickDiff"],"фикстура: на втором такте монитор получает все четыре новых параметра");
    assert.deepEqual(control.diagnostics,[],"контроль: настоящий монитор новые параметры принимает");
    assert.deepEqual(broken.diagnostics.map(x=>x.scope),["monitor_extras"],"отказ монитора на новых параметрах назван в диагностике снимка");
    assert.match(broken.diagnostics[0].error,/монитор не принял новые параметры: variantInputs, shadowValues, regimeBirth, tickDiff/);
    assert.match(broken.stderr,/optional calculation failed: monitor_extras/,"и в журнале прогона");
    assert.deepEqual(broken.decision,control.decision,"решение — то же до последнего хэша");
    assert.deepEqual(broken.regime,control.regime);
    assert.deepEqual(broken.monitoring.policy_v1,control.monitoring.policy_v1,"линия policy_v1 (NAV, экспозиция, издержки) — та же");
    assert.deepEqual(broken.monitoring.performance_v1,control.monitoring.performance_v1);
    // Журнал решений не рвётся: новая запись — про это решение и ссылается на запись прошлого такта. Всё, что
    // в ней есть, совпадает с записью настоящего монитора; нет в ней только того, что монитор пишет о теневых
    // линиях, — в этом такте они не считались (поэтому и собственный хэш записи другой).
    const before=cold.state.monitoring.decision_log,entry=broken.monitoring.decision_log.at(-1),reference=control.monitoring.decision_log.at(-1);
    assert.equal(entry.previous_log_hash,before.at(-1).log_hash,"запись журнала ссылается на прошлый такт");
    assert.equal(entry.decision_hash,broken.decision.decision_hash);
    for(const key of Object.keys(entry))if(key!=="log_hash")assert.deepEqual(entry[key],reference[key],`запись журнала, поле ${key}: как у настоящего монитора`);
    assert.equal(broken.monitoring.decision_log.length,before.length+1);
    assert.deepEqual(verifyDecisionLogChainV1(broken.monitoring.decision_log),{ok:true,issues:[],records:before.length+1},"цепочка хэшей журнала цела");
    assert.deepEqual([broken.monitoring.started_at,broken.monitoring.reset_events,broken.monitoring.target_changes,broken.monitoring.state_changes],[control.monitoring.started_at,control.monitoring.reset_events,control.monitoring.target_changes,control.monitoring.state_changes],"монитор не сброшен, счётчики те же");
    assert.equal(broken.monitoring.updated_at,new Date(frozenNow).toISOString(),"монитор отработал этот такт");
  }

  console.log("Collector end-to-end scenarios OK");
}finally{rmSync(dir,{recursive:true,force:true});}

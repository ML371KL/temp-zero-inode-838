import { readFileSync, statSync, existsSync } from "node:fs";
import { allocationDecisionV1, policyMetadataV1 } from "../docs/policy-v1.mjs";
import { policySuiteMetadataV1, POLICY_SUITE_V1 } from "../docs/policy-suite-v1.mjs";
import { POLICY_SUITE_V3, policySuiteMetadataV3 } from "../docs/policy-suite-v3.mjs";
import { monitorRetentionLimitsV1, policySuiteDigestV1, sha256 } from "./forward-monitor-v1.mjs";
import { acceptsSupersededSuiteV3, liveAllocationMetadataV3, policySuiteDigestV3, reproduceDecisionV3, supersededMetadataV3 } from "./live-decision-v3.mjs";
import { calendarGapsV1 } from "./outlook-v1.mjs";
import { PUBLIC_SNAPSHOT_MAX_BYTES, optionalSnapshotProblemsV1, optionalSnapshotBytesV1, publicSnapshotAtLimitsV1, publicSnapshotAtLimitsWarningV1 } from "./public-snapshot-contract.mjs";

const path=process.env.OUT||"docs/snapshot.json";
const statePath=process.env.STATE||".state/cache.json";
const s=JSON.parse(readFileSync(path,"utf8"));
const pkg=JSON.parse(readFileSync("package.json","utf8"));
const internalRaw=existsSync(statePath)?JSON.parse(readFileSync(statePath,"utf8")):null;
// A state cache written by ANOTHER engine version is stale by definition: right after a version
// bump the first CI run restores the previous release's cache while docs/snapshot.json already
// carries the new release. Deep cross-checks between artifacts of two different engines are
// meaningless — treat this exactly like an absent cache (skip deep checks, warn), instead of
// failing "out of sync" and making every release un-shippable on its first run. The candidate
// verification step (step 5 of the workflow) is unaffected: there OUT and STATE always come from
// the same build.
const snapshotForSync=JSON.parse(readFileSync(path,"utf8"));
// Any version/timestamp desync between the state cache and the snapshot means the pair is not from
// one build (interrupted commit step, cache re-save from a failed run, manual release). Deep
// cross-checks between mismatched builds are meaningless AND must not brick the hourly pipeline:
// treat the cache as stale (skip deep checks, warn). Under REQUIRE_LIVE the candidate pair is
// always written by the same build, so a desync there still fails hard below.
const staleInternal=internalRaw&&(String(internalRaw.version||"")!==String(pkg.version||"")||internalRaw.generated_at!==snapshotForSync.generated_at)&&process.env.REQUIRE_LIVE!=="1";
const hasInternal=!!internalRaw&&!staleInternal;
const internal=hasInternal?internalRaw:null;
const fail=[],warn=[];
const strictFinite=x=>x!==null&&x!==undefined&&x!==""&&Number.isFinite(Number(x));
const isDate=x=>typeof x==="string"&&!Number.isNaN(Date.parse(x));
const ageHours=x=>(Date.now()-Date.parse(x))/36e5;
const sorted=a=>(a||[]).every((x,i)=>i===0||Number(x.t)>=Number(a[i-1].t));
const last=a=>a?.length?a[a.length-1]:null;
const requiredBlocks=["macro","demand","cycle","leverage","market"];
const allowedSourceStates=new Set(["ok","partial","stale","fail","mock"]);
// БОЕВОЙ НАБОР — v3 (выпуск 2.15.0). Снимок с решением прежнего набора v1 допустим в одном случае:
// это снимок, с которого выпуск стартует, — он лежит в репозитории до первого сбора новым кодом, а
// эта проверка идёт ПЕРЕД сбором. Отвергни она его, сбор не начался бы вовсе, и снимок набора v3
// не появился бы никогда. Кандидат на публикацию (REQUIRE_LIVE=1) обязан нести решение набора v3.
// Выпуск 2.16.0: так же — снимок с решением прежней ревизии набора v3 (тот же id, хэш из superseded_revisions);
// его метаданные сверяются с опубликованными той ревизией (SUPERSEDED_PUBLISHED_V3).
const supersededSuite=acceptsSupersededSuiteV3(s.decision,{strict:process.env.REQUIRE_LIVE==="1"});
const supersededRevision=supersededSuite?supersededMetadataV3(s.decision):null;
const liveSuite=supersededRevision?supersededRevision.suite:supersededSuite?POLICY_SUITE_V1:POLICY_SUITE_V3;
const expectedPolicy=supersededRevision?supersededRevision.policy:supersededSuite?policyMetadataV1():liveAllocationMetadataV3();
const expectedSuite=supersededRevision?supersededRevision.policy_suite:supersededSuite?policySuiteMetadataV1():policySuiteMetadataV3();
// ВНИМАНИЕ: пороги обязаны совпадать с FRED_SERIES[*].ttl в коллекторе — unit-test это проверяет.
// Рассинхрон не «мягкая» ошибка: коллектор примет наблюдение, self-test под REQUIRE_LIVE отвергнет
// кандидата, и сайт замрёт на прошлом снимке до конца недели.
const sourceMaxAgeH={
  fred_WALCL:24*14,fred_WTREGEN:24*14,fred_RRPONTSYD:24*7,fred_DFII10:24*7,
  fred_DGS2:24*7,fred_DGS10:24*7,fred_DTWEXBGS:24*14,fred_BAMLH0A0HYM2:24*7,
  fred_VIXCLS:24*7,fred_VXVCLS:24*7,fred_NASDAQ100:24*7,fred_DTB3:24*7,
  coinmetrics:24*4,blockchain_onchain:24*4,market:24*4,network:24*4,etf:24*7,stablecoins:24*4,pegs:18,cftc:24*15,derivatives:18,spot:18,
  // Теневой слой (vote:false): свежесть проверяется так же строго, но отказ не деградирует решение.
  fred_ECBASSETSW:24*14,fred_JPNASSETS:24*70,fred_DEXUSEU:24*14,fred_DEXJPUS:24*14,
  tga_daily:24*6,sth_onchain:24*5,gold:24*5,
  // Вся история MVRV для теневого кандидата v3: ряд дневной, обновляется раз в сутки.
  mvrv_deep:24*5,
  // Закрытия Bitstamp и Kraken для сверки дневных свечей Coinbase (выпуск 2.16.0); отказ решение не деградирует.
  candle_refs:24*5,
};

if(s.schema!==3)fail.push("schema must be 3");
if(String(s.version||"")!==String(pkg.version||""))fail.push(`snapshot/package version mismatch:${s.version}/${pkg.version}`);
if(s.policy===undefined){
  if(process.env.REQUIRE_LIVE==="1")fail.push("live snapshot missing frozen policy-v1 metadata");
  else warn.push("published snapshot predates policy-v1 metadata; next successful live run will add it");
}else if(JSON.stringify(s.policy)!==JSON.stringify(expectedPolicy))fail.push(`snapshot policy mismatch:${JSON.stringify(s.policy)}`);
if(JSON.stringify(s.policy_suite)!==JSON.stringify(expectedSuite))fail.push(`snapshot policy suite mismatch:${JSON.stringify(s.policy_suite)}`);
if(POLICY_SUITE_V1.contract_sha256!==policySuiteDigestV1()||POLICY_SUITE_V3.contract_sha256!==policySuiteDigestV3())fail.push("local policy suite digest mismatch");
if(supersededSuite)warn.push(supersededRevision?"snapshot carries a decision of the superseded revision of suite v3 ("+s.decision.policy_hash.slice(0,12)+"); the next collection installs revision "+POLICY_SUITE_V3.revision:"snapshot carries a decision of the superseded suite v1; the next collection installs suite v3");
if(!s.decision||s.decision.policy_id!==liveSuite.id||s.decision.policy_hash!==liveSuite.contract_sha256)fail.push("server decision/policy hash missing or mismatched");
else{
  const copy={...s.decision};delete copy.decision_hash;
  if(s.decision.decision_hash!==sha256(copy))fail.push("server decision hash mismatch");
  // Запись проверяется правилом набора, названного в ней самой (scripts/live-decision-v3.mjs).
  const reproduced=reproduceDecisionV3(s.decision);
  if(!reproduced.ok)fail.push(`server decision cannot be reproduced from recorded inputs (${reproduced.reason})`);
  if(s.decision.status==="actionable"&&!strictFinite(s.decision.target_pct))fail.push("actionable decision has no target");
}
if(s.source_vintages?.mode!=="as_collected"||!s.source_vintages?.sources||s.source_vintages.contract_sha256!==sha256(s.source_vintages.sources))fail.push("point-in-time source vintage contract invalid");
if(!s.monitoring||!Array.isArray(s.monitoring.daily)||!Array.isArray(s.monitoring.decision_log)||!s.monitoring.health)fail.push("forward/OOS monitor missing");
else{
  for(const name of ["policy_v1","previous_policy_shadow","buy_and_hold","fixed_50","cash","trend_vol_25"])if(!s.monitoring.performance?.[name])fail.push(`shadow performance missing:${name}`);
  const log=s.monitoring.decision_log.at(-1),copy=log?{...log}:null;if(copy)delete copy.log_hash;
  if(!log||log.decision_hash!==s.decision?.decision_hash||log.log_hash!==sha256(copy))fail.push("decision audit log missing, stale or corrupt");
  if(s.monitoring.health.automatic_recalibration!==false)fail.push("forward monitor must never recalibrate policy automatically");
  if(s.monitoring.counter_semantics_version!==2)fail.push("forward monitor target-change counter semantics are obsolete");
  if(!Number.isInteger(s.monitoring.target_changes)||s.monitoring.target_changes<0||!Number.isInteger(s.monitoring.state_changes)||s.monitoring.state_changes<s.monitoring.target_changes)fail.push("forward monitor change counters invalid");
  if(!String(s.monitoring.assumptions?.cash_yield_source||"").includes("converted to effective annual yield"))fail.push("cash benchmark basis/conversion is not declared");
  // Правки аудита 10.10.2026. Необязательные расчёты монитора дают только предупреждения и только за
  // текущий прогон: их отказ не должен останавливать публикацию. Снимок прежней формы (без этих
  // полей) обязан проходить без единого нового сообщения.
  const mon=s.monitoring,ofThisRun=list=>(Array.isArray(list)?list:[]).filter(x=>x?.t===mon.updated_at);
  for(const key of ["optional_errors","variant_errors"]){const now=ofThisRun(mon[key]);if(now.length)warn.push(`monitor ${key}: ${now.map(x=>[x.part,x.error].filter(Boolean).join(" — ")).join("; ").slice(0,300)}`);}
  if(ofThisRun(mon.line_restarts).length)warn.push("monitor restarted shadow lines: the previous run was made without line accounting");
  if(mon.strategy_meta!==undefined){
    const noStart=Object.keys(mon.strategies||{}).filter(name=>!isDate(mon.strategy_meta?.[name]?.started_at));
    if(noStart.length)warn.push(`monitor strategy_meta has no start for: ${noStart.join(", ")}`);
    if(!Array.isArray(mon.target_change_log)||!mon.target_change_log.length)warn.push("monitor target_change_log is empty");
    else if(mon.target_change_log.some((x,i,a)=>i>0&&!(Date.parse(x.t)>=Date.parse(a[i-1].t))))warn.push("monitor target_change_log is not sorted by time");
    const unconfirmed=mon.backfill?.target_changes?.table_rows_unconfirmed;
    if(Array.isArray(unconfirmed)&&unconfirmed.length)warn.push(`monitor backfill: ${unconfirmed.length} table rows are not confirmed by decision_events`);
  }
}
if(!isDate(s.generated_at))fail.push("generated_at invalid");
if(!isDate(s.price_observed_at))fail.push("price_observed_at invalid");
if(process.env.REQUIRE_LIVE==="1"&&s.mock)fail.push("workflow produced mock snapshot");
if(process.env.REQUIRE_LIVE==="1"&&!strictFinite(s.price))fail.push("live snapshot has no valid BTC price");
if(process.env.REQUIRE_LIVE==="1"&&s.regime?.strategic==="insufficient"&&s.regime?.tactical==="insufficient")fail.push("both live regimes are insufficient; preserve previous published snapshot");
if(process.env.REQUIRE_COMPLETE==="1"&&[s.regime?.strategic,s.regime?.tactical].includes("insufficient"))fail.push("live candidate has an insufficient regime; preserve previous published snapshot");
if(!s.thesis||String(s.thesis).length<40)fail.push("thesis missing");
if(!s.verdict||!s.behavior)fail.push("verdict/behavior missing");
if(!s.regime?.strategic||!s.regime?.tactical)fail.push("regime missing");
if(!s.scores||!(strictFinite(s.scores.strategic)||s.regime?.strategic==="insufficient")||!(strictFinite(s.scores.tactical)||s.regime?.tactical==="insufficient"))fail.push("scores invalid/inconsistent");
if(!strictFinite(s.scores?.onchain_coverage)||Number(s.scores.onchain_coverage)<0||Number(s.scores.onchain_coverage)>1)fail.push("onchain coverage invalid");
if(!["full","partial","minimal"].includes(s.scores?.onchain_status))fail.push("onchain status invalid");
if(!Array.isArray(s.metrics)||s.metrics.length<25)fail.push("metrics<25");
if(!Array.isArray(s.detectors)||s.detectors.length<6)fail.push("detectors<6");
if(!s.blocks||Object.keys(s.blocks).length!==5)fail.push("five blocks required");
if(!s.sources||!Object.keys(s.sources).length)fail.push("source states missing");
if(s.datasets!==undefined)fail.push("public snapshot must not contain raw datasets");
if(hasInternal&&(!internal.datasets||typeof internal.datasets!=="object"))fail.push("internal datasets missing");
if(hasInternal&&(internal.generated_at!==s.generated_at||internal.version!==s.version))fail.push("public snapshot and internal state are out of sync");
if(!Array.isArray(s.history))fail.push("history missing");
else {
  const ht=s.history.map(h=>Date.parse(h?.t));
  if(ht.some(t=>!Number.isFinite(t)||t>Date.now()+3600000))fail.push("history contains invalid/future timestamp");
  if(ht.some((t,i)=>i>0&&t<ht[i-1]))fail.push("history is not chronological");
  if(s.history.length>5000)fail.push("history unexpectedly large");
}

for(const b of requiredBlocks){
  const block=s.blocks?.[b];
  if(!block){fail.push(`block missing:${b}`);continue;}
  for(const h of ["strategic","tactical"]){
    const x=block[h],weight=Number(block[`${h}Weight`]||0);
    if(!x||!strictFinite(x.coverage)){fail.push(`bad block coverage:${b}.${h}`);continue;}
    if(Number(x.coverage)<0||Number(x.coverage)>1)fail.push(`coverage range:${b}.${h}`);
    if(weight>0&&Number(x.coverage)>0&&!strictFinite(x.score))fail.push(`missing weighted block score:${b}.${h}`);
    if(weight===0&&x.score!==null&&!strictFinite(x.score))fail.push(`bad unweighted score:${b}.${h}`);
  }
}

const forbidden=/\b(NUPL|SOPR|STH|LTH|GEX|max pain|liquidation heatmap|CVD|Fear\s*&\s*Greed|Google Trends|Pi Cycle|Stock-to-Flow|Fibonacci|CME gap)\b/i;
const ids=new Set(),families=new Set();
for(const m of s.metrics||[]){
  if(!m||typeof m!=="object"){fail.push("non-object metric");continue;}
  const mot=Date.parse(m.observed_at||"");
  if(Number.isFinite(mot)&&mot>Date.now()+3600000)fail.push(`metric observed_at in future:${m.id}`);
  if(!m.id||ids.has(m.id))fail.push(`duplicate/bad id:${m.id}`);else ids.add(m.id);
  if(!requiredBlocks.includes(m.block))fail.push(`bad block:${m.id}`);
  if(!m.family||!m.name||!m.source)fail.push(`metadata missing:${m.id}`);
  if(!["dynamic","mechanical","derived","mixed"].includes(m.method))fail.push(`bad method:${m.id}`);
  if(m.vote){
    families.add(`${m.block}:${m.family}`);
    if(m.score!==null&&(!strictFinite(m.score)||Number(m.score)<-2||Number(m.score)>2))fail.push(`bad vote score:${m.id}`);
    if(m.score===null)warn.push(`voting metric unavailable:${m.id}`);
    if(m.stale===true)warn.push(`voting metric stale/partial:${m.id}`);
  }
  // Исследовательские метрики запрещены В РЕШАЮЩЕМ КОНТУРЕ. Решением владельца (2026-07-21,
  // «бери в работу все пункты» по предложениям аудита) STH/SOPR допущены в ТЕНЕВОЙ слой:
  // строго vote:false и score:null — карточка-контекст, копящая форвард-доказательства для policy v2.
  if(forbidden.test(`${m.id} ${m.name}`)&&(m.vote||m.score!=null))fail.push(`forbidden/research metric in the decision path:${m.id}`);
  if(m.observed_at&&!isDate(m.observed_at))fail.push(`bad observed_at:${m.id}`);
  if(m.source_url&&!/^https:\/\//.test(m.source_url))fail.push(`non-https source:${m.id}`);
  if(!Array.isArray(m.source_urls)||!m.source_urls.length||m.source_urls.some(u=>!/^https:\/\//.test(u)))fail.push(`bad source_urls:${m.id}`);
  else if(m.source_url&&!m.source_urls.includes(m.source_url))fail.push(`primary source missing from source_urls:${m.id}`);
  if(Array.isArray(m.series)&&!sorted(m.series))fail.push(`unsorted metric series:${m.id}`);
}
if(families.size!==20)fail.push(`voting families must be 20:${families.size}`);

for(const d of s.detectors||[]){
  if(!d.id||!d.name||!["calm","watch","fired","good"].includes(d.state))fail.push(`bad detector:${d.id}`);
}

for(const [k,state] of Object.entries(s.sources||{})){
  const sot=Date.parse(state?.observed_at||"");
  const sft=Date.parse(state?.fetched_at||"");
  if(Number.isFinite(sot)&&sot>Date.now()+3600000)fail.push(`source observed_at in future:${k}`);
  if(Number.isFinite(sft)&&sft>Date.now()+3600000)fail.push(`source fetched_at in future:${k}`);
  if(!allowedSourceStates.has(state?.state))fail.push(`bad source state:${k}`);
  if(state?.url&&!/^https:\/\//.test(state.url))fail.push(`bad source url:${k}`);
  if(!Array.isArray(state?.urls)||!state.urls.length||state.urls.some(u=>!/^https:\/\//.test(u)))fail.push(`bad source urls:${k}`);
  else if(state?.url&&!state.urls.includes(state.url))fail.push(`primary source absent from urls:${k}`);
  if(/docs\.coinmetrics\.io\/api\/v4/i.test(state?.url||""))fail.push(`obsolete Coin Metrics documentation url:${k}`);
  if(/coinmetrics-io\/data/i.test(state?.url||""))fail.push(`legacy Coin Metrics repository url:${k}`);
  if(state?.observed_at&&!isDate(state.observed_at))fail.push(`bad source observed_at:${k}`);
  if(!s.mock&&["ok","partial","stale"].includes(state?.state)){
    const limit=sourceMaxAgeH[k];
    if(limit&&(!state.observed_at||ageHours(state.observed_at)>limit+1)){
      // Freshness is a hard gate only for the live candidate. For the previously published snapshot
      // it is a warning: a publishing gap must heal on the next successful collection, not brick
      // every subsequent run before it can even collect.
      if(process.env.REQUIRE_LIVE==="1")fail.push(`source observation too old:${k}:${state.observed_at}`);
      else warn.push(`published source aged beyond limit (heals on next collection):${k}:${state.observed_at}`);
    }
  }
}

// КАЛЕНДАРЬ СОБЫТИЙ (выпуск 2.17.0) кончается сам собой: ряд, у которого впереди меньше 45 суток, — предупреждение
// «допишите даты», а не отказ. Проверка стоит перед сбором: 09.12.2026 тест с календарной датой остановил публикацию.
try{
  const gaps=calendarGapsV1(JSON.parse(readFileSync(new URL("./market-events-v1.json",import.meta.url),"utf8")),Date.now());
  for(const g of gaps)warn.push(`event calendar is running out: ${g.key} (${g.title}) — last date ${g.last??"none"}; extend scripts/market-events-v1.json`);
}catch(error){warn.push(`event calendar unreadable: ${String(error?.message||error).slice(0,120)}`);}

// НЕОБЯЗАТЕЛЬНЫЕ ПОЛЯ (правки аудита 10.10.2026): regime_birth, tick_diff, valuation_levels,
// data_warnings, diagnostics, sources.etf.legs. Их может не быть вовсе — снимок прежней формы обязан
// проходить, — но если поле есть, оно обязано иметь форму контракта (optionalFieldProblemsV1).
// Жёсткий отказ — только для живого кандидата: его писал этот же код и этим же контрактом уже
// проверил каждое поле перед записью. Для ранее опубликованного снимка это предупреждение: его мог
// писать код другой версии, а проверка закоммиченного снимка стоит ПЕРЕД сбором и не имеет права
// остановить конвейер из-за справочного поля (та же логика, что у свежести источников выше).
{
  const strict=process.env.REQUIRE_LIVE==="1",report=text=>strict?fail.push(text):warn.push(`${text} (heals on next collection)`);
  for(const problem of optionalSnapshotProblemsV1(s))report(`optional field invalid: ${problem}`);
  // Согласованность с остальным снимком.
  for(const horizon of ["strategic","tactical"]){
    const birth=s.regime_birth?.[horizon];
    if(!birth||typeof birth!=="object")continue;
    if(birth.candidate!==s.regime_meta?.[horizon]?.candidate)report(`regime_birth.${horizon} describes candidate ${birth.candidate}, current candidate is ${s.regime_meta?.[horizon]?.candidate}`);
    if(Date.parse(birth.t)>Date.parse(s.generated_at))report(`regime_birth.${horizon} is dated after the snapshot`);
  }
  for(const warning of Array.isArray(s.data_warnings)?s.data_warnings:[])for(const id of Array.isArray(warning?.affects)?warning.affects:[])if(!ids.has(id))report(`data warning ${warning.code} points at an unknown metric:${id}`);
  // Уровни MVRV и карточка считаются по одному окну: текущее значение лежит по ту сторону уровня,
  // по какую перцентиль карточки лежит от порога. Допуск — на округление уровня до 0,0001.
  const levels=s.valuation_levels,percentile=(s.metrics||[]).find(x=>x.id==="mvrv_cycle")?.value_num;
  if(levels&&Array.isArray(levels.levels)&&strictFinite(percentile)&&strictFinite(levels.mvrv))for(const level of levels.levels){
    if(!strictFinite(level?.mvrv)||!strictFinite(level?.percentile))continue;
    if((levels.mvrv<level.mvrv-2e-4&&percentile>level.percentile)||(levels.mvrv>level.mvrv+2e-4&&percentile<level.percentile))report(`valuation level ${level.key} contradicts the MVRV card: MVRV ${levels.mvrv} vs level ${level.mvrv}, percentile ${percentile} vs ${level.percentile}`);
  }
  // Выпуск 2.15.1 — то же для окна всей истории: значение ряда лежит по ту сторону своего уровня, по какую
  // перцентиль, который прочитало боевое правило (live_inputs), лежит от порога. Цена правила при «дёшево»
  // не может быть ниже цены дня наблюдения: условие уже выполнено.
  const deepPercentile=s.live_inputs?.mvrv_percentile_deep;
  if(levels?.deep?.used===true&&Array.isArray(levels.levels)&&strictFinite(deepPercentile)&&strictFinite(levels.deep.mvrv))for(const level of levels.levels){
    if(!strictFinite(level?.mvrv_deep)||!strictFinite(level?.percentile))continue;
    if((levels.deep.mvrv<level.mvrv_deep-2e-4&&deepPercentile>level.percentile+.01)||(levels.deep.mvrv>level.mvrv_deep+2e-4&&deepPercentile<level.percentile-.01))report(`valuation level ${level.key} contradicts the full-history MVRV window: MVRV ${levels.deep.mvrv} vs level ${level.mvrv_deep}, percentile ${deepPercentile} vs ${level.percentile}`);
  }
  if(levels&&s.live_inputs?.deep_window_used===true&&levels.deep&&levels.deep.used!==true)warn.push(`valuation levels for the full-history window are withheld: ${levels.deep.reason}`);
  if(Array.isArray(s.diagnostics)&&s.diagnostics.length)warn.push(`optional calculations failed: ${s.diagnostics.map(x=>`${x?.scope}: ${x?.error}`).join("; ").slice(0,400)}`);
}

if((s.sources?.derivatives?.urls||[]).length<3)fail.push("derivatives source state must expose three documentation links");
if((s.sources?.spot?.urls||[]).length<5)fail.push("spot source state must expose five documentation links");

const requiredSourceKeys=["fred_WALCL","fred_WTREGEN","fred_RRPONTSYD","fred_DFII10","fred_DTB3","market","network","etf","stablecoins","pegs","cftc","derivatives","spot"];
for(const k of requiredSourceKeys)if(!s.sources?.[k])fail.push(`critical source state absent:${k}`);

if(!hasInternal){
  warn.push(staleInternal?`internal cache is from engine v${internalRaw.version} (current v${pkg.version}); deep dataset checks skipped until the next collector run`:"internal cache absent; deep dataset checks skipped");
}else{
  for(const [k,d] of Object.entries(internal.datasets||{})){
    // ТЕНЕВОЙ НАБОР НЕ ИМЕЕТ ПРАВА ОСТАНОВИТЬ ПАНЕЛЬ (ревью 13.10.2026, находка Н6). Эта проверка стоит и
    // ПЕРЕД сбором — npm run check читает уже принятое состояние, — и испорченный пакет теневого набора
    // держал её красной, пока файл не починят руками: до сбора, который такой кэш отбросит и перекачает
    // (shadowCacheUsable в сборщике), дело не доходило. Поэтому у набора с decision_relevant:false вне
    // REQUIRE_LIVE порча пакета — предупреждение. Для живого кандидата и для решающих наборов — отказ, как был.
    const heals=process.env.REQUIRE_LIVE!=="1"&&s.sources?.[k]?.decision_relevant===false;
    const flag=what=>heals?warn.push(`${what.replace("dataset","shadow dataset")} (heals on next collection):${k}`):fail.push(`${what}:${k}`);
    const dot=Date.parse(d?.observed_at||"");
    const dft=Date.parse(d?.fetched_at||"");
    if(Number.isFinite(dot)&&dot>Date.now()+3600000)flag("dataset observed_at in future");
    if(Number.isFinite(dft)&&dft>Date.now()+3600000)flag("dataset fetched_at in future");
    if(!d||!isDate(d.observed_at)||!isDate(d.fetched_at))flag("bad dataset metadata");
    if(d?.source_url&&!/^https:\/\//.test(d.source_url))flag("bad dataset source_url");
    if(!Array.isArray(d?.source_urls)||!d.source_urls.length||d.source_urls.some(u=>!/^https:\/\//.test(u)))flag("bad dataset source_urls");
    // Порядок сверяется без опоры на форму точки: мусорный элемент ряда — это «не упорядочен», а не падение проверки.
    if(Array.isArray(d?.data)&&d.data.length&&d.data[0]?.t!==undefined&&!d.data.every((x,i,a)=>i===0||Number(x?.t)>=Number(a[i-1]?.t)))flag("unsorted dataset");
  }

  for(const id of ["WALCL","WTREGEN","RRPONTSYD","DFII10","DGS2","DGS10","DTB3","DTWEXBGS","BAMLH0A0HYM2","VIXCLS","VXVCLS","NASDAQ100"]){
    const d=internal.datasets?.[`fred_${id}`];
    if(d?.data?.length){
      const latest=d.data[d.data.length-1]?.t;
      if(!strictFinite(latest)||Math.abs(Date.parse(d.observed_at)-Number(latest))>36e5)fail.push(`FRED observed/latest mismatch:${id}`);
    }
  }

  const cm=internal.datasets?.coinmetrics?.data;
  // Coin Metrics is an enrichment layer: no series is required. Anything present must still be
  // fresh and sorted — a stale series silently kept alive is worse than an absent one.
  const cmRequired=[];
  const cmOptional=["CapMVRVCur","FlowInExNtv","FlowOutExNtv","SplyExNtv","IssTotUSD","FeeTotNtv","AdrActCnt","TxCnt","TxTfrCnt"];
  for(const k of cmRequired){
    if(!Array.isArray(cm?.[k])||cm[k].length<500)fail.push(`Coin Metrics critical series missing:${k}`);
    else {if(!sorted(cm[k]))fail.push(`Coin Metrics series unsorted:${k}`);const age=Date.now()-Number(cm[k][cm[k].length-1]?.t);if(age>4*864e5+36e5)fail.push(`Coin Metrics critical series stale:${k}`);}
  }
  for(const k of cmOptional){
    if(Array.isArray(cm?.[k])&&cm[k].length){if(cm[k].length<180)fail.push(`Coin Metrics optional series too short:${k}`);if(!sorted(cm[k]))fail.push(`Coin Metrics optional series unsorted:${k}`);const age=Date.now()-Number(cm[k][cm[k].length-1]?.t);if(age>4*864e5+36e5)fail.push(`Coin Metrics optional series retained while stale:${k}`);}
  }

  // The two vendor-independent legs must always be real.
  const mkt=internal.datasets?.market?.data;
  if(!Array.isArray(mkt?.price)||mkt.price.length<1200)fail.push("market price history missing or too short");
  else{if(!sorted(mkt.price))fail.push("market price series unsorted");const age=Date.now()-Number(last(mkt.price)?.t);if(age>4*864e5+36e5)fail.push("market price series stale");}
  if(mkt&&!["coingecko","blockchain","window"].includes(mkt.athSource))fail.push("ATH provenance must be declared");
  const nw=internal.datasets?.network?.data;
  if(!Array.isArray(nw?.hashrate)||nw.hashrate.length<300)fail.push("network hashrate history missing or too short");
  else if(!sorted(nw.hashrate))fail.push("network hashrate series unsorted");
  // A constructive verdict without valuation data is exactly the reflexive trap the model exists to
  // avoid: trend and flows alone must never produce optimism.
  if(s.scores?.valuation_available===false&&["constructive","unconfirmed_positive"].includes(s.regime?.strategic))fail.push("optimistic verdict issued without valuation data");

  const pegData=internal.datasets?.pegs?.data||{},pegMetric=(s.metrics||[]).find(x=>x.id==="stablecoin_peg");
  const completePeg=["USDT","USDC"].every(k=>strictFinite(pegData[k])&&Number(pegData[k])>.01&&Number(pegData[k])<5);
  if(!completePeg&&pegMetric?.score!==null)fail.push("incomplete peg coverage must not receive a score");
  for(const k of ["USDT","USDC"])if(strictFinite(pegData[k])&&(Number(pegData[k])<=.01||Number(pegData[k])>=5))fail.push(`invalid peg value:${k}`);
  const spotData=internal.datasets?.spot?.data||{};
  for(const [venue,value] of Object.entries(spotData))if(strictFinite(value)&&(Number(value)<=1_000||Number(value)>=10_000_000))fail.push(`invalid spot value:${venue}`);
  const spotObserved=Date.parse(internal.datasets?.spot?.observed_at||"");
  // The headline price must be the median of the live USD quote group — never a stale daily close
  // and never a USD/USDT blend.
  const usdGroup=["coinbase","kraken","bitstamp","gemini"].map(k=>spotData[k]).filter(strictFinite).map(Number).sort((a,b)=>a-b);
  if(usdGroup.length>=2){const mid=Math.floor(usdGroup.length/2),med=usdGroup.length%2?usdGroup[mid]:(usdGroup[mid-1]+usdGroup[mid])/2;
    if(!strictFinite(s.price)||Math.abs(Number(s.price)/med-1)>.02)fail.push("headline price must use the live USD quote group median");
    if(Number.isFinite(spotObserved)&&Date.now()-spotObserved<=6*36e5&&Math.abs(Date.parse(s.price_observed_at)-spotObserved)>1000)fail.push("price_observed_at must follow fresh spot packet");}
  const spotMetric=(s.metrics||[]).find(x=>x.id==="spot_integrity");
  const quoteGroups={USD:["coinbase","kraken","bitstamp","gemini"],USDT:["okx","kraken_usdt","coinbase_usdt"]};
  const aliveInGroup=g=>quoteGroups[g].filter(k=>strictFinite(spotData[k])).length;
  const bothSpotPairs=["USD","USDT"].every(g=>aliveInGroup(g)>=2);
  if(!bothSpotPairs&&Number(spotMetric?.score)>0)fail.push("incomplete spot quote groups must not receive a positive integrity score");

  const etf=internal.datasets?.etf?.data;
  if(Array.isArray(etf)){
    if(!sorted(etf))fail.push("ETF series unsorted");
    if(!s.mock){
      if(etf.some(x=>[0,6].includes(new Date(Number(x.t)).getUTCDay())))fail.push("ETF series contains weekend row");
      if(etf.some(x=>!strictFinite(x?.v)||Math.abs(Number(x.v))>10_000_000_000))fail.push("ETF series contains implausible flow");
      const latest=Number(etf[etf.length-1]?.t);if(!strictFinite(latest)||Date.now()-latest>7*864e5+36e5)fail.push("ETF series stale");
    }
  }

  if(s.regime?.strategic==="insufficient"&&!/НЕДОСТАТОЧНО ДАННЫХ/i.test(s.verdict||""))fail.push("strategic insufficiency not visible in verdict");
  if(s.regime?.tactical==="insufficient"&&!/НЕДОСТАТОЧНО ДАННЫХ/i.test(s.verdict||""))fail.push("tactical insufficiency not visible in verdict");
  if(s.scores?.critical_coverage_ok===false&&!/недостаточ|данн|покрыт/i.test(`${s.verdict} ${s.behavior?.short} ${s.behavior?.medium}`))fail.push("verdict ignores critical coverage");


  const latestHistory=Array.isArray(internal.history)&&internal.history.length?internal.history[internal.history.length-1]:null;
  if(s.sources?.derivatives&&["ok","partial","stale","mock"].includes(s.sources.derivatives.state)){
    const by=latestHistory?.raw?.oi_by_venue;
    if(!by||Object.values(by).filter(strictFinite).length<2)warn.push("latest history has fewer than two venue-specific OI values");
  }

}

if(Array.isArray(s.history)){
  if(s.history.length>5000)fail.push("history too large");
  if(!s.history.every((x,i)=>isDate(x.t)&&(i===0||Date.parse(x.t)>=Date.parse(s.history[i-1].t))))fail.push("history not chronological");
}

if(!s.mock){
  const age=ageHours(s.generated_at);
  if(age>3)warn.push(`snapshot age ${age.toFixed(1)}h`);
  if(Object.values(s.sources).every(x=>x.state==="fail"))fail.push("all live sources failed");
}
const bytes=statSync(path).size;
if(bytes>PUBLIC_SNAPSHOT_MAX_BYTES)warn.push(`snapshot is large: ${(bytes/1e6).toFixed(2)} MB`);
// Предупреждение заранее, а не отказ: наибольший файл, который разрешают все пределы хранения разом
// (дневные строки, журнал, история, события решения и остальные списки монитора, потолки блоков),
// обязан помещаться в кап с запасом стража. Отказ остаётся за стражем размера в unit-test — он
// срабатывает, когда к капу подходит настоящий файл. Сбой самого расчёта проверку не роняет.
try{const atLimits=publicSnapshotAtLimitsWarningV1(publicSnapshotAtLimitsV1({snapshot:s,snapshotBytes:bytes,...monitorRetentionLimitsV1()}));if(atLimits)warn.push(atLimits);}
catch(error){warn.push(`size projection at all limits failed: ${String(error?.message||error).slice(0,160)}`);}

if(fail.length){console.error("Snapshot validation failed:\n- "+fail.join("\n- "));process.exit(1);}
const optionalBytes=optionalSnapshotBytesV1(s).total;
console.log(`Snapshot OK: ${s.metrics.length} metrics, ${families.size} voting families, ${s.detectors.length} detectors, ${Object.keys(s.sources||{}).length} source states, ${(bytes/1e6).toFixed(2)} MB${optionalBytes?`, optional fields ${(optionalBytes/1e3).toFixed(1)} KB`:""}`);
if(warn.length)console.warn("Warnings:\n- "+warn.join("\n- "));

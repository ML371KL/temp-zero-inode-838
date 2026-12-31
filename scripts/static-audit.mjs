import { PAGE_FILES, pageFile, pageSource } from "./page-source.mjs";
import { readFileSync, writeFileSync, unlinkSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { POLICY_V1 } from "../docs/policy-v1.mjs";
import { MODEL_POLICY_V1 } from "../docs/model-policy-v1.mjs";
import { compactHistoryEntryV1, HISTORY_MAX_ROWS, jsonBytesV1, optionalFieldProblemsV1, projectedPublicSnapshotBytesV1, PUBLIC_SNAPSHOT_MAX_BYTES } from "./public-snapshot-contract.mjs";

const root=new URL("../",import.meta.url);
const markup=pageFile("index.html"),guideMarkup=pageFile("guide.html"),css=pageFile("page.css"),view=pageFile("view.mjs"),charts=pageFile("charts.mjs"),app=pageFile("app.mjs"),ai=pageFile("ai.mjs"),guide=pageFile("guide.mjs"),html=pageSource();
const collector=readFileSync(new URL("./fetch-snapshot.mjs",import.meta.url),"utf8");
const workflow=readFileSync(new URL("../.github/workflows/snapshot.yml",import.meta.url),"utf8");
const pkg=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
const snap=JSON.parse(readFileSync(new URL("../docs/snapshot.json",import.meta.url),"utf8"));
const readme=readFileSync(new URL("../README.md",import.meta.url),"utf8");

// DOM: id не повторяются, каждому $("id") есть куда попасть. Часть элементов страница рисует сама (app.mjs).
const drawn=[...app.matchAll(/\bid="([^"${}]+)"/g)].map(x=>x[1]),ids=[...markup.matchAll(/\bid=["']([^"']+)["']/g)].map(x=>x[1]),lookups=[...`${app}\n${ai}`.matchAll(/\$\(["']([^"']+)["']\)/g)].map(x=>x[1]);
for(const [name,list] of [["index.html",[...ids,...drawn]],["guide.html",[...guideMarkup.matchAll(/\bid=["']([^"']+)["']/g)].map(x=>x[1])]])assert.deepEqual([...new Set(list.filter((x,i)=>list.indexOf(x)!==i))],[],`повторяются id: ${name}`);
assert.deepEqual([...new Set(lookups.filter(x=>!ids.includes(x)&&!drawn.includes(x)))],[],"обращение к элементу, которого нет");
for(const h of [...markup.matchAll(/href="#([^"]+)"/g)].map(x=>x[1]))assert.ok(ids.includes(h),`ссылка на раздел, которого нет: #${h}`);

// Всё своё: сценарии, стили и шрифты — соседние файлы docs/, без чужих сайтов. Наружу ходит только ИИ-разбор.
{
  const {existsSync}=await import("node:fs"),local=x=>/^[\w./-]+$/.test(x)&&!x.startsWith("/")&&existsSync(new URL(`../docs/${x.replace(/^\.\//,"")}`,import.meta.url));
  for(const [name,text] of [["index.html",markup],["guide.html",guideMarkup]]){
    for(const m of text.matchAll(/<(?:script|link|img)[^>]+(?:src|href)=["']([^"']+)["']/gi))assert.ok(m[1].startsWith("data:")||local(m[1]),`${name}: чужой или отсутствующий файл ${m[1]}`);
    assert.match(text,/Content-Security-Policy/i,`${name}: CSP missing`);assert.match(text,/<meta[^>]+name=["']referrer["'][^>]+content=["'](?:no-referrer|strict-origin-when-cross-origin)["']/i,`${name}: referrer policy missing`);
  }
  for(const m of css.matchAll(/url\(([^)]+)\)/g))assert.ok(local(m[1].replace(/["']/g,"")),`page.css: чужой или отсутствующий файл ${m[1]}`);assert.doesNotMatch(css,/@import/,"page.css: чужие стили не подключаются");
  assert.ok(existsSync(new URL("../docs/fonts/OFL.txt",import.meta.url)),"лицензия шрифта лежит рядом с ним");
  for(const [name,text] of Object.entries({view,charts,app,ai,guide}))for(const m of text.matchAll(/^\s*import\b[^;]*?from\s+["']([^"']+)["']/gm))assert.ok(m[1].startsWith("./")&&local(m[1]),`${name}.mjs: импорт не из соседнего модуля docs/ — ${m[1]}`);
  const outside=[...new Set([...`${app}\n${ai}\n${view}\n${charts}\n${guide}`.matchAll(/https:\/\/([\w.-]+)/g)].map(x=>x[1]))];assert.deepEqual(outside,["openrouter.ai"],"страница обращается к чужому сайту");
}
assert.doesNotMatch(html,/\b(?:src|href)=["']http:\/\//i,"mixed-content link found");
assert.match(app,/rel=["'][^"']*noopener/i,"noopener missing from generated external links");
// Синтаксис сценариев в разметке и модулей — без браузера.
for(const [name,text] of [["index.html",markup],["guide.html",guideMarkup]]){
  const scripts=[...text.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(x=>x[1]).filter(x=>x.trim());assert.ok(scripts.length>=1,`${name}: inline script missing`);
  const temp=join(tmpdir(),`btc21m-frontend-${process.pid}.mjs`);try{writeFileSync(temp,scripts.join("\n"));const syntax=spawnSync(process.execPath,["--check",temp],{encoding:"utf8"});assert.equal(syntax.status,0,`${name}: frontend JS syntax error:\n${syntax.stderr}`)}finally{try{unlinkSync(temp)}catch{}}
}
for(const f of PAGE_FILES.filter(x=>x.endsWith(".mjs"))){const r=spawnSync(process.execPath,["--check",new URL(`../docs/${f}`,import.meta.url).pathname],{encoding:"utf8"});assert.equal(r.status,0,`${f}: ${r.stderr}`)}
// Тема ставится до первой отрисовки: сценарий правила стоит раньше стилей, одной и той же копией на обеих страницах.
{
  const rule=text=>/<script>\s*(\/\* Тема ставится[\s\S]*?)<\/script>/.exec(text)?.[1],own=rule(markup);assert.ok(own&&own===rule(guideMarkup),"правило темы на страницах разошлось");
  assert.ok(markup.indexOf("Тема ставится")<markup.indexOf("page.css"),"тема обязана ставиться до стилей");assert.match(own,/NIGHT_FROM = 20, NIGHT_TO = 7/);assert.match(own,/KEY = "nexus-theme"/);assert.match(app,/window\.__theme\.remember\(/,"переключатель берёт правило из window.__theme, а не повторяет его");assert.doesNotMatch(app+view+charts,/getHours\(\)\s*>=\s*20/);
}

// Public payload and source metadata.
assert.equal(snap.version,pkg.version,"snapshot/package version mismatch");
assert.match(readme,new RegExp(`v${pkg.version.replaceAll(".","\\.")}`),"README version mismatch");
assert.equal("datasets" in snap,false,"raw datasets leaked into public snapshot");
const publicSnapshotBytes=statSync(new URL("../docs/snapshot.json",import.meta.url)).size;
assert.ok(publicSnapshotBytes<PUBLIC_SNAPSHOT_MAX_BYTES,"public snapshot too large");
if(snap.monitoring?.daily?.length&&snap.monitoring?.decision_log?.length&&snap.history?.length){
  const cfg=MODEL_POLICY_V1.forward_monitoring;
  const compactedHistory=snap.history.map(compactHistoryEntryV1);
  const compactedSnapshotBytes=publicSnapshotBytes-jsonBytesV1(snap.history)+jsonBytesV1(compactedHistory);
  const projected=projectedPublicSnapshotBytesV1({
    snapshotBytes:compactedSnapshotBytes,
    snapshot:{...snap,history:compactedHistory},
    dailyLimit:cfg.daily_history_days,
    decisionLogLimit:cfg.observation_log_limit,
    historyMaxRows:HISTORY_MAX_ROWS,
  });
  assert.ok(projected<PUBLIC_SNAPSHOT_MAX_BYTES,`retention policy would eventually grow the public snapshot to ${(projected/1e6).toFixed(2)} MB`);
}
for(const m of snap.metrics||[])for(const u of m.source_urls||[])assert.equal(new URL(u).protocol,"https:",`non-HTTPS metric URL ${m.id}`);
for(const [key,state] of Object.entries(snap.sources||{}))for(const u of state.urls||[])assert.equal(new URL(u).protocol,"https:",`non-HTTPS source URL ${key}`);

// Forward-monitor graft pack: if present, it must be intact — a corrupted pack silently disables
// the P0 chain restoration (fetch-snapshot loads it inside try/catch). Absence is legitimate ONLY
// after a deliberate future monitor genesis (delete the pack in the same commit — see README).
{
  const packUrl=new URL("../docs/monitor-graft-v1.json",import.meta.url);
  const {existsSync}=await import("node:fs");
  if(existsSync(packUrl)){
    const pack=JSON.parse(readFileSync(packUrl,"utf8"));
    assert.ok(pack?.archive?.monitor?.decision_log?.length>0,"graft pack: archive chain missing");
    assert.ok(pack?.era?.started_at&&pack?.era?.strategies,"graft pack: era boot record missing");
    const {verifyDecisionLogChainV1}=await import("./forward-monitor-v1.mjs");
    assert.equal(verifyDecisionLogChainV1(pack.archive.monitor.decision_log).ok,true,"graft pack: archive hash chain invalid");
  }
}
// Governance contract must ship with the repo (РАЗВЁРТЫВАНИЕ.md lists it as required).
assert.ok((await import("node:fs")).existsSync(new URL("../POLICY.md",import.meta.url)),"POLICY.md missing");

// Workflow/state separation and operational invariants.
assert.match(workflow,/actions\/cache@v5/,"Actions cache missing");
assert.match(workflow,/path:\s*\.state\/cache\.json/,"internal state cache path missing");
assert.doesNotMatch(workflow,/git add[^\n]*\.state\/cache\.json/,"raw state is committed");
assert.match(workflow,/^\s*REQUIRE_LIVE:\s*["']1["']\s*$/m,"strict live validation missing (anchored: a commented-out gate must not satisfy this)");

// Secret scan: common token shapes and accidental literal FRED secret assignment.
const files={html,collector,workflow,readme};
const secretPatterns=[
  /sk-or-v1-[A-Za-z0-9_-]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /gh[pousr]_[A-Za-z0-9]{30,}/,
  /AIza[0-9A-Za-z_-]{30,}/,
  /FRED_KEY\s*=\s*["'][^"']{8,}["']/,
];
for(const [name,text] of Object.entries(files))for(const re of secretPatterns)assert.doesNotMatch(text,re,`possible secret in ${name}`);

// Every production endpoint host has a corresponding official documentation link.
const requiredDocs=[
  "fred.stlouisfed.org","farside.co.uk","defillama.com","docs.coinmetrics.io",
  "publicreporting.cftc.gov","docs.deribit.com","bybit-exchange.github.io",
  "okx.com","docs.cdp.coinbase.com","docs.kraken.com",
  "docs.coingecko.com","mempool.space","bitstamp.net","blockchain.com","blockstream","gemini.com",
  "theblock.co","bitview.space","hyperliquid","fiscaldata.treasury.gov"
];
for(const host of requiredDocs)assert.ok(collector.includes(host),`documentation/source host missing: ${host}`);


// РЕШЕНИЕ СЧИТАЕТ СЕРВЕР. Страница показывает подписанное решение через общий предохранитель и доли не пересчитывает. Что именно
// она говорит — в page-view-test.mjs.
assert.equal(POLICY_V1.id,"btc-allocation-policy-v1");
assert.match(view,/import \{ POLICY_V1, applyStrategicDetectorPolicyV1 \} from "\.\/policy-v1\.mjs"/,"frontend policy-v1 metadata import missing");
assert.match(view,/import \{ EXECUTION_POLICY_V1 \} from "\.\/execution-policy-v1\.mjs"/,"frontend execution-policy-v1 import missing");
assert.match(app,/import \{ evaluateActionGateV1 \} from "\.\/action-gate-v1\.mjs"/,"frontend fail-closed action gate import missing");
assert.match(view,/import \{ POLICY_SUITE_V3 \} from "\.\/policy-suite-v3\.mjs"/,"страница обязана знать боевой набор правил v3");
assert.match(view,/import \{ POLICY_V3_CANDIDATE \} from "\.\/policy-v3-candidate\.mjs"/,"числа правил v3 обязаны приходить из контракта движка, а не из литералов");
// История баллов: отказ расчёта не роняет такт и не стирает накопленное, дописывается настоящая цена этого такта.
assert.match(collector,/const scoreDays=optional\("score_days",\(\)=>scoreDaysV1\(\{previous:previous\?\.mock\?null:previous\?\.score_days,seed:MOCK\?null:SCORE_DAYS_SEED_V1,live:liveInputs,metrics,ruleFacts,price,now:NOW\}\)\)\?\?\(previous\?\.mock\?null:optional\("score_days",\(\)=>previous\?\.score_days\?\?null\)\);/);assert.match(collector,/const priceLines=scoreDays\?optional\("price_lines"/);
// Главный график: цветом — только цена, порог и средние с ней не спорят (просьба владельца 31.12.2026).
for(const[name,want]of [["ln-p","stroke:var(--pos)"],["pdot","fill:var(--pos)"],["ln-m","stroke:var(--ink)"],["ln-w","stroke:var(--mut)"],["ln-d","stroke:var(--gray)"],["ln-c","stroke:var(--mut)"]])assert.ok(new RegExp(`\\.${name}\\{[^}]*`).exec(css)?.[0].includes(want),`цвет линии ${name}`);
// Доля — только из решения. Шагами движка страница считает одно: к чему приведут условия на следующих решениях (stepsAhead, pathFor).
const STEPPERS=/allocationDecisionV3|dailyHysteresisStepV3|capitulationFloorStepV3/g,viewCode=pageFile("score-view.mjs"),outside=(text,name)=>{const a=text.indexOf(`export function ${name}(`),b=text.indexOf("\n}\n",a);assert.ok(a>0&&b>a,name);return text.slice(0,a)+text.slice(b)},others=PAGE_FILES.filter(f=>!["view.mjs","score-view.mjs"].includes(f)).map(pageFile).join("\n");
{assert.equal((outside(viewCode,"pathFor").match(STEPPERS)||[]).length,1,"шаги движка — только в импорте и в pathFor");assert.equal((outside(view,"stepsAhead").match(STEPPERS)||[]).length,2,"шаги движка — только в импорте и в stepsAhead");assert.match(viewCode,/const target=Number\.isFinite\(D\.target_pct\)\?D\.target_pct:null/);assert.match(viewCode,/return\{pct:target,/,"главное число — доля из решения сервера")}
assert.doesNotMatch(others,STEPPERS,"frontend must not calculate allocation");assert.doesNotMatch(html,/allocationTargetV1|allocationDecisionV1|fixClockV3|evaluateV3Inputs|evaluateShadowVariantsV1|scoreValuationV3|buildLiveDecisionV3|targetPathV1/,"frontend must not calculate allocation");
const cut=(text,from,to)=>{const a=text.indexOf(from),b=text.indexOf(to,a+1);assert.ok(a>=0&&b>a,`«${from}» переехала: проверка смотрела бы не тот текст`);return text.slice(a,b)};
const strategyBody=cut(app,"function renderStrategy","function renderScore");
assert.match(strategyBody,/const A=Q\.cardOf\(SNAP,now\);/);assert.match(strategyBody,/<b>\$\{A\.pct===null\?"—":pc\(A\.pct\)\}<\/b>/,"главное число — доля из решения сервера");
assert.match(strategyBody,/evaluateActionGateV1\(\{/,"strategy strip must use the shared fail-closed action gate");assert.match(strategyBody,/decision:SNAP\.decision,/,"strategy strip must gate the signed server decision");assert.match(strategyBody,/operationalStatus:SNAP\.monitoring\?\.health\?\.operational_status/,"strategy strip must fail closed when operational health is not healthy");assert.match(strategyBody,/operational_pause\.snapshot_stale_hours/,"contractual snapshot age gate missing from the strip");
assert.ok(strategyBody.indexOf("if(!gate.actionable)")>0&&strategyBody.indexOf("if(!gate.actionable)")<strategyBody.indexOf("Q.cardOf("),"предохранитель стоит раньше числа");
// Единица главного числа — рядом с ним и при доле, и на паузе; на паузе доли нет ни числом, ни на ленте, ни в условиях.
assert.ok(strategyBody.includes("<span>Доля биткоина от вашего лимита</span>")&&strategyBody.split("${eye}").length-1>=2,"подпись «Доля биткоина … от вашего лимита» обязана стоять у числа во всех состояниях");
{const f=cut(app,"function renderPlot","/* НАПРАВЛЕНИЯ");assert.match(f,/priceSense\(SNAP,X,!PAUSE\)/);assert.equal(f.split("linesOf(SNAP,!PAUSE)").length-1,2,"подпись порога на паузе — без доли");assert.match(f,/share===null\|\|PAUSE\?""/,"доля выбранного дня на паузе скрыта")}assert.match(cut(app,"function renderWhy","const CARDS"),/R=pause\?null:V\.reasonOf\(SNAP,now\),chain=pause\?\[\]:/,"на паузе нет расклада доли");{const f=cut(app,"function renderChange","function renderAhead");assert.match(f,/const rows=pause\?\[\]:/);assert.match(f,/facts=pause\?\[\]:/);assert.match(f,/can=!pause&&/,"на паузе переключателей доли нет")}
assert.match(app,/executionSentence\(SNAP\.monitoring\?\.assumptions\?\.tranched_execution\)/,"execution guidance must be rendered from the execution contract");assert.match(view,/X\.off_cycle_rebalance_drift_pp/,"execution drift threshold must come from the execution contract");assert.doesNotMatch(html,/больше чем на 15/,"execution drift threshold is duplicated as a UI literal");
assert.match(collector,/applyStrategicDetectorPolicyV1\(/,"snapshot engine must delegate detector overlays to policy-v1");assert.match(collector,/buildDecisionRecordV1\(/,"snapshot engine must create a server decision record");
// Служебное — в руководстве, а не у решения.
assert.doesNotMatch(strategyBody,/decision_hash|перекалибровк|форвард/i,"service metadata must not clutter the action strip");for(const re of [/Историческая перекалибровка отключена/,/отдельной версией policy/,/Решение \$\{hash\}/,/пересмотры старых точек временного ряда сохраняются в журнале аудита/,/ступень модельной аллокации, а не вероятность/,/лимита B: вашего собственного потолка позиции/])assert.match(guide,re,"объяснение пропало из руководства");
assert.ok((markup.match(/href="guide\.html"/g)||[]).length>=2,"на руководство ведёт ссылка");
// Указание владельца: на витрине нет оговорок и дисклеймеров — они живут в документах.
assert.doesNotMatch(html,/не персональная рекомендация|Дисклеймер/i,"дисклеймер вернулся на витрину");
// Чужой текст экранируется раньше, чем становится разметкой: ответ ИИ и всё, что приходит из снимка.
{const md=cut(ai,"function mdRender","const AI_LS");assert.ok(md.indexOf("esc(")>=0&&md.indexOf("esc(")<md.indexOf("<b>"),"mdRender must escape before markdown substitution");}
for(const m of app.replace(/document\.title=`[^`]*`/g,"").matchAll(/\$\{(?:[a-zA-Z]\w*\.)(?:title|text|name|label|value|fact|what|note|cause|detail|error|logic|role|inputs|word|when)\}/g))assert.fail(`app.mjs: текст снимка идёт в разметку без esc — ${m[0]}`);
// Вкладка ПЕРЕЧИТЫВАЕТ снимок по таймеру и при возврате на неё, а не перерисовывает загруженный однажды (аудит 10.10.2026, 2.5).
assert.match(app,/setInterval\(refresh,V\.POLL_MS\)/,"периодическая перезагрузка снимка пропала");assert.match(app,/addEventListener\("visibilitychange",\(\)=>\{if\(document\.visibilityState==="visible"\)refresh\(\)\}\)/,"перезагрузка снимка при возврате на вкладку пропала");assert.doesNotMatch(app,/setInterval\(\(\)=>\{if\(SNAP\)render\(\)\}/,"интервал снова перерисовывает старый снимок вместо загрузки");
// Слова и графики — чистые функции: время, DOM и хранилище — снаружи.
for(const [name,text] of Object.entries({view,charts,guide}))assert.doesNotMatch(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm,""),/\bdocument\b|\bwindow\b|(?<!\\)\$\(|Date\.now\(|localStorage|\bSNAP\b/,`${name}.mjs обязан оставаться чистым`);
// Формулировки, которые расходились с расчётом (аудит 10.10.2026 и выпуски 2.15), не возвращаются.
for(const [re,why] of [
  [/капитуляция позади|восстановление подтверждено/i,"формулировка пола сильнее расчёта"],[/~2 часа|примерно раз в час/,"такт снова зашит в текст числом"],[/Math\.random/,"страница снова рисует случайное"],
  [/euphoria_cap_pct|euphoria_min_mvrv_percentile|euphoria_safety_cap|[Пп]отолок эйфории/,"потолка эйфории в боевых правилах нет"],[/дистрибуция (?:не да[её]т|ограничива)|distributionState:det\(/,"у «Дистрибуции» нет права на режим и долю"],[/ЗАМОРОЖЕННОЙ policy v1|живое решение задаёт v1/,"боевой политикой снова названа v1"],
  [/DET_FIX|не низкая|хотя бы в одном окне MVRV|ограничение вердикта сверху|<25-го перцентиля/,"страница снова сама пишет текст карточек боевого правила"],
])assert.doesNotMatch(html,re,why);
// Текст сигнала доходит до экрана как пришёл; цену правила страница берёт готовой.
{
  const dv=cut(view,"export function detView","export const alarms");assert.doesNotMatch(dv,/\.replace(?:All)?\(/,"замена подстроки в тексте карточки сигнала");assert.match(dv,/L\?\.detectors/,"карточки боевого правила читаются из live_inputs.detectors");
  const rp=/^export const rulePx=.*$/m.exec(view)?.[0];assert.ok(rp&&rp.includes("rule_price_usd"),"цена правила читается из valuation_levels.levels[].rule_price_usd");assert.doesNotMatch(rp,/Math\.min|price_usd_deep|[^_]price_usd/,"страница не выводит цену правила из цен окон");assert.doesNotMatch(view,/Math\.min\([^)]*price_usd(?!\))/,"страница не считает цену правила сама");
}
// Цвет живёт в page.css: графики красятся классами, иначе смена темы оставила бы их прежними. У обеих тем одни и те же переменные.
assert.doesNotMatch(charts,/#[0-9a-fA-F]{3,8}\b|rgba?\(|(?:fill|stroke)="/,"цвет в разметке графика");
{const vars=re=>[...(re.exec(css)?.[1]??"").matchAll(/--([\w-]+):/g)].map(x=>x[1]).sort(),light=vars(/:root\{([^}]*)\}/),dark=vars(/html\[data-theme=dark\]\{([^}]*)\}/);assert.ok(light.length>10);assert.deepEqual(light,dark,"тёмная тема обязана задавать каждый цвет светлой");}

// ТЕСТ НЕ ЧИТАЕТ БОЕВОЕ СОСТОЯНИЕ. Сборщик загружает прошлый такт при импорте, а `npm run check` на сервере идёт перед сбором, с
// рабочим кэшем. Тест, который грузит сборщик, обязан до этого назвать прошлое состояние пустым: первым импортом isolated-state.mjs
// либо, при динамическом импорте, присваиванием PREVIOUS_STATE и PREVIOUS_PUBLIC выше по тексту.
{
  const {readdirSync,existsSync}=await import("node:fs"),dir=new URL("./",import.meta.url),loaders=[];
  for(const f of readdirSync(dir).filter(x=>/-test\.mjs$/.test(x))){
    const text=readFileSync(new URL(f,dir),"utf8"),fixed=/^import\s[^;]*?from\s+"\.\/fetch-snapshot\.mjs"/m.exec(text),late=/\bimport\("\.\/fetch-snapshot\.mjs"\)/.exec(text);if(!fixed&&!late)continue;loaders.push(f);
    const first=/^import\b[^;]*;/m.exec(text)?.[0]==='import "./isolated-state.mjs";',named=["PREVIOUS_STATE","PREVIOUS_PUBLIC"].every(k=>{const i=text.indexOf(`process.env.${k}=`);return i>=0&&late&&i<late.index});
    assert.ok(first||(!fixed&&named),`${f} загружает сборщик с рабочим прошлым состоянием: первым импортом нужен "./isolated-state.mjs"`);
  }
  assert.ok(loaders.length>=8,"ни один тест не загружает сборщик — проверка прошла бы впустую");
  const isolated=readFileSync(new URL("isolated-state.mjs",dir),"utf8");for(const k of ["PREVIOUS_STATE","PREVIOUS_PUBLIC"]){const path=new RegExp(`process\\.env\\.${k}="([^"]+)"`).exec(isolated)?.[1];assert.ok(path&&!existsSync(new URL(`../${path}`,import.meta.url)),`isolated-state.mjs: ${k} обязан указывать на файл, которого нет`)}
}

// Загрузчик, переданный в loadDataset по имени, вызывается БЕЗ аргументов — если он сам
// не попросил кэш через cacheAware. Проверка появилась после того, как обратное стоило
// суток источнику золота: `loader(cached)` отдавал кэш всем подряд первым позиционным
// аргументом, а `fetchPaxgHistory(days=420)` ждёт там число. Он получил объект,
// `NOW - {}*DAY` дал NaN, цикл не выполнился ни разу — и вместо внятного отказа вышло
// «PAXG history too short: 0» при полностью живом источнике. Отказ был тихим: снимок
// продолжал публиковаться на кэше.
//
// Проверяется СИГНАТУРА, а не намерение: любой будущий загрузчик с параметром по
// умолчанию попадёт в ту же ловушку, и покраснеет здесь, а не через сутки на витрине.
{
  // Механизм обязан оставаться ЯВНЫМ. Пока вызов был безусловным, кэш доставался всем.
  assert.match(collector,/await\s*\(\s*cacheAware\s*\?\s*loader\(cached\)\s*:\s*loader\(\)\s*\)/,
    "кэш обязан передаваться загрузчику только по явному cacheAware, а не всем подряд");
  // А тот, кто его просит, обязан ждать его первым аргументом — иначе кэш снова займёт
  // чужое место, только теперь в одном загрузчике вместо всех.
  // Окно не имеет права перепрыгнуть в соседний вызов, иначе сообщение назовёт чужой
  // источник и отправит читателя чинить не то место.
  const optedIn=[...collector.matchAll(/loadDataset\(\s*"([a-z_]+)"((?:(?!loadDataset\()[\s\S]){0,600}?)cacheAware:\s*true/g)];
  assert.ok(optedIn.length>=1,"ни один источник не просит кэш — проверка ниже прошла бы впустую");
  for(const [call,key] of optedIn){
    const loader=/,\s*(fetch[A-Za-z0-9]+)\s*,/.exec(call);
    assert.ok(loader,`"${key}": загрузчик не разобран`);
    const signature=new RegExp(`async function ${loader[1]}\\(([^)]*)\\)`).exec(collector);
    assert.ok(signature,`"${key}": загрузчик ${loader[1]} объявлен не здесь`);
    assert.match(signature[1].trim(),/^cached\b/,
      `"${key}" просит cacheAware, но ${loader[1]}(${signature[1].trim()}) ждёт первым аргументом не кэш`);
  }
}

// Интервал между обращениями к источнику с квотой обязан отсчитываться от СЫРОГО прошлого
// пакета, а не от `cached`. `cached` — это результат `oldDataset`, то есть null, как только
// пакет старше ttl; отсчёт от него отключает защиту ровно в том случае, ради которого она
// написана: источник не отвечает дольше ttl, и в него начинают ломиться каждый такт.
// Ошибка тихая — снимок продолжает публиковаться, а квота кончается за один вечер.
// Вторая половина той же защиты: метка обязана переживать НЕУДАЧУ. Пока она жила только внутри
// пакета и ставилась при успехе, отказ её не обновлял — интервал переставал действовать ровно
// тогда, когда источник отвечал отказом, и в него уходил запрос каждый такт. На такте в 15 минут
// это 4 обращения в час против часовой квоты в 10: один 429 выжигал окно и продлевал сам себя
// (bitcoin-data.com завис на двое суток, 10–12.08).
{
  const guard=/if\(minFetchInterval>0&&!legNeedsRefetch\((\w+)\(key\),minFetchInterval\)\)/.exec(collector);
  assert.ok(guard,"порог между обращениями к источнику с квотой не найден");
  assert.equal(guard[1],"lastAttemptFor",
    `интервал отсчитывается от "${guard[1]}"; годен только реестр попыток — он один переживает и ttl, и отказ`);
  assert.match(collector,/const lastAttemptFor=key=>attempts\[key\]\?\?previous\?\.attempts\?\.\[key\]\?\?lastAttemptAt\(previous\?\.datasets\?\.\[key\]\|\|null\)/,
    "реестр попыток обязан читаться из прошлого снимка напрямую, без фильтра по ttl");
  // Метка ставится ДО обращения — иначе провалившаяся попытка её не поставит.
  const mark=collector.indexOf("attempts[key]=iso(NOW);"),tryStart=collector.indexOf("try{",mark);
  assert.ok(mark>0,"метка попытки не ставится вовсе");
  assert.ok(tryStart>mark&&/^\s*$/.test(collector.slice(mark+"attempts[key]=iso(NOW);".length,tryStart).replace(/\/\/[^\n]*\n/g,"").replace(/\n/g,"")),
    "между меткой попытки и try не должно быть кода: метка обязана фиксировать ПОПЫТКУ, а не её исход");
  assert.match(collector,/attempts:\{\.\.\.\(previous\?\.attempts\|\|\{\}\),\.\.\.attempts\}/,
    "реестр попыток обязан публиковаться в снимке и переноситься вперёд — иначе метка теряется между прогонами");
}
{
  // ДИАГНОСТИКА НЕ КАЧАЕТ ИСТОРИЮ. У bitview.space ограничен «вес» запроса, а проба ходит каждый
  // такт: только последняя точка (/latest), пакетные и диапазонные запросы в пробе запрещены.
  const probe=readFileSync(new URL("./probe.mjs",import.meta.url),"utf8");
  const bitview=[...probe.matchAll(/https:\/\/bitview\.space\/api\/[^"'`\s]+/g)].map(m=>m[0]);
  assert.equal(bitview.length,2,"probe.mjs: ожидались две строки bitview.space (MVRV и STH-RP)");
  for(const u of bitview)assert.ok(u.endsWith("/latest"),`probe.mjs: история ряда в диагностике запрещена (${u})`);
  assert.doesNotMatch(probe,/bitcoin-data\.com\/v1/,"probe.mjs: bitcoin-data.com больше не источник — его строки не нужны");
}
{
  // РЕЗЕРВ MVRV КОРОЧЕ COIN METRICS — ИНВАРИАНТ ГЛУБОКОГО ОКНА v2. mvrvDeepSeries берёт БОЛЕЕ
  // ДЛИННЫЙ из двух рядов, а у bitview.space история с 2010 года. Резерв длиннее Coin Metrics молча
  // перевёл бы теневой кандидат v2 на другого поставщика и другое окно при исправном основном.
  const fallbackDays=/const MVRV_FALLBACK_DAYS = (\d+)\*365;/.exec(collector);
  const cmYears=/const start=new Date\(NOW-(\d+)\*365\*DAY\)/.exec(collector);
  assert.ok(fallbackDays&&cmYears,"глубина резерва MVRV или окна Coin Metrics не найдена");
  assert.ok(Number(fallbackDays[1])<Number(cmYears[1]),`резерв MVRV (${fallbackDays[1]} г.) обязан быть короче Coin Metrics (${cmYears[1]} г.)`);
  assert.match(collector,/const mvrvDeepSeries=\[cmSeries\("CapMVRVCur"\),bcSeries\("MVRV"\)\]\.sort\(\(a,b\)=>b\.length-a\.length\)/,
    "выбор глубокого окна изменился — пересмотри инвариант глубины резерва");
  // Ряды bitview.space — только поимённо с общим абсолютным диапазоном: в ответе нет имени ряда, и
  // пакетный /bulk при смене порядка молча поменял бы местами sopr_24h и lth_sopr_24h.
  assert.doesNotMatch(collector,/bitview\.space\/api\/series\/bulk|\$\{BITVIEW_API\}\/series\/bulk/,"пакетный /bulk для bitview.space запрещён");
}
console.log(`Static audit OK: ${ids.length} DOM ids, ${lookups.length} DOM lookups, ${snap.metrics.length} metrics, ${Object.keys(snap.sources||{}).length} sources`);

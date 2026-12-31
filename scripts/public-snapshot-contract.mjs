// Storage contract for the public snapshot. This is deliberately separate from the
// allocation/model policies: changing the representation must never change a decision.
import { SCORE_DAYS_MAX, scoreDaysOkV1 } from "./score-days-v1.mjs";
export const PUBLIC_SNAPSHOT_MAX_BYTES = 3_000_000;
export const HISTORY_RETENTION_DAYS = 730;
export const HISTORY_HOURLY_DAYS = 14;
export const HISTORY_MAX_ROWS = HISTORY_RETENTION_DAYS + HISTORY_HOURLY_DAYS * 24;

const HISTORY_DECISION_FIELDS = [
  "state_hash",
  "decision_hash",
  "status",
  "base_target_pct",
  "target_pct",
  "binding_overlays",
  "quality",
];

// history[].decision used to repeat policy_id, policy_hash and the whole target ladder
// on every hourly row. Those immutable values live at snapshot.policy/policy_components;
// the exact forward record and its hash chain live in monitoring.decision_log. Keep only
// the fields needed to explain and verify the historical decision shown by the dashboard.
export function compactHistoryEntryV1(entry) {
  if (!entry || typeof entry !== "object" || !entry.decision || typeof entry.decision !== "object") return entry;
  const decision = {};
  for (const key of HISTORY_DECISION_FIELDS) {
    if (entry.decision[key] !== undefined) decision[key] = entry.decision[key];
  }
  // Из качества строке нужен только статус (выпуск 2.17.0): счётчики источников и пересмотров — 150 байт на
  // строку — никто из истории не читает, полная запись лежит в monitoring.decision_log. Место отдано OI площадок.
  if (decision.quality && typeof decision.quality === "object") decision.quality = { status: decision.quality.status ?? null };
  return { ...entry, decision };
}

export const jsonBytesV1 = value => Buffer.byteLength(JSON.stringify(value));

// Форма ПУБЛИКУЕМОЙ строки истории. Одна функция и для байтового учёта, и для самой
// публикации — иначе они разъедутся, как уже разъезжались дважды в этом файле.
//
// `raw` — внутренние входы прогона, и целиком он в разы больше самой строки; поэтому
// публикация его резала. Но вместе с ним резался `oi_by_venue` — почасовой открытый
// интерес по площадкам, единственный ряд, который проект копит САМ и не может
// перекачать у провайдера. Он жил ровно в одном месте: в `.state/cache.json`, который
// лежит в .gitignore и между прогонами переносился кэшем Actions.
//
// 7 августа сбор переехал на VPS, кэш Actions на другую машину не поехал, сборщик
// честно откатился на опубликованный снимок — а там этого поля нет. Семидневная база
// исчезла, и карточка «Качество движения · цена × OI» ушла в «история накапливается»,
// забрав с собой одну из двадцати голосующих карточек и тактическое покрытие с 1.0 до
// 0.92. Записи удалось достать из ещё живого кэша Actions, но второй раз доставать
// будет неоткуда.
//
// Поэтому OI теперь публикуется — и ряд лечится сам из опубликованного артефакта на
// любой машине, без переноса состояния и без чьего-либо участия. Платим за это только
// внутри почасового окна: дальше него строки прорежены до одной в сутки, а базы, которые
// из них считаются, — семидневная и суточная — целиком лежат внутри окна. Цена замерена
// на живом снимке: 118 байт на строку, ~41 КБ на 14 суток при бюджете истории в 1 МБ.
// Выпуск 2.16.0: OI считается в монетах. Строка, которая несёт OI в BTC (oi_btc_by_venue), публикует только
// его — размер строки не растёт; строка прежней формы — долларовый OI, как раньше (сборщик переводит её в
// монеты при чтении делением на цену строки).
export function publicHistoryEntryV1(entry, { hourlyCut = null } = {}) {
  if (!entry || typeof entry !== "object") return entry;
  const { raw, ...rest } = entry;
  const byVenue = raw?.oi_btc_by_venue ? { oi_btc_by_venue: raw.oi_btc_by_venue } : raw?.oi_by_venue ? { oi_by_venue: raw.oi_by_venue } : null;
  if (!byVenue) return rest;
  const t = Date.parse(entry.t);
  if (hourlyCut !== null && Number.isFinite(t) && t < hourlyCut) return rest;
  return { ...rest, raw: byVenue };
}

// Детальные входы решения (`daily[].input_summary`, ~2.3 КБ) нужны для аудита СВЕЖИХ решений;
// на 370-дневном окне они дают ~0.87 МБ и в одиночку пробивают кап файла. NAV-серия обязана
// покрывать 365 дней (окна R1/R2/R3 и отставки), а подробные входы — нет: их долгосрочный якорь —
// git-история снимков, а проверяемость каждой строки сохраняет остающийся `input_hash`.
// Ни фронтенд, ни монитор, ни тесты старые input_summary не читают (проверено grep'ом).
export const DAILY_INPUT_SUMMARY_DAYS = 30;

// Форма прореженной дневной строки. Одна функция для прореживания и для проекции размера —
// иначе они разъедутся (тот же класс дрейфа, что зашитый в двух местах порог).
export function prunedDailyRowV1(row) {
  if (!row || typeof row !== "object" || row.input_summary === undefined) return row;
  const { input_summary, ...rest } = row;
  return { ...rest, input_summary_pruned: true };
}

export function pruneDailyInputSummaryV1(daily, { now = Date.now(), keepDays = DAILY_INPUT_SUMMARY_DAYS } = {}) {
  const cut = now - keepDays * 86_400_000;
  return (daily || []).map(row => {
    const t = Date.parse(row?.t || "");
    return Number.isFinite(t) && t < cut ? prunedDailyRowV1(row) : row;
  });
}

// Byte budget for the published history array. The row COUNT retention (days) cannot bound the
// file alone: individual rows grow as the schema evolves, and the steady-state projection then
// breaches the hard cap and deadlocks publication (the 02:50–04:50 2026-07-21 failures, same class
// c913472 fixed). The collector drops the OLDEST rows first — they are the least decision-relevant —
// until the published form fits, so retention becomes «N days OR the byte budget, whichever is smaller».
// Budget derivation against PUBLIC_SNAPSHOT_MAX_BYTES (3.0 MB), measured on the live snapshot
// 2026-07-21: monitoring.daily at limit 370×~3.1KB ≈ 1.15 MB + decision_log 400×~1.06KB ≈ 0.42 MB
// + non-history base ≈ 0.31 MB → ~1.88 MB steady-state without history. 1.0 MB history budget keeps
// ~0.1 MB of slack at every limit simultaneously; a larger budget re-opens the deadlock dead zone.
//
// ПЕРЕСЧЁТ 14.10.2026 (ревью, Н8). Бюджет истории — остаток: кап файла минус запас стража минус всё
// остальное на своих пределах. Выпуск 2.14.0 добавил в монитор линии, путь, блок v3 в записи журнала
// и новые блоки, а список событий решения (предел 1 000) в прежний вывод не входил вовсе. На боевом
// состоянии 13.10.2026 (созревший снимок новой формы, publicSnapshotAtLimitsV1): всё, кроме истории,
// на пределах — 2,056 МБ (сейчас 1,080 МБ; дневные строки +472 КБ, события решения +372 КБ, журнал
// смен цели +46 КБ, необязательные поля на потолках +33 КБ, служебные списки и блоки линий +49 КБ).
// Остаток 3,000 − 0,150 − 2,056 = 0,794 МБ; бюджет 0,770 МБ оставляет 24 КБ сверх запаса стража.
// Цена: история при такте 15 минут — 9,6 суток вместо 12,4 (918 строк по 837 байт). Сборщику нужна
// строка семидневной давности (недельная база OI, допуск три дня) и сутки для сброса OI; витрина
// по истории считает только такт. Прежний бюджет в 1,0 МБ при всех пределах разом давал файл
// 3,06 МБ, и страж остановил бы сбор примерно на 600-м событии решения.
//
// ПЕРЕСЧЁТ 20.11.2026 (теневые трендовые линии). На боевом состоянии 20.11.2026 04:09 UTC проекция
// «все лимиты разом» — 2,833 МБ, запас 166,8 КБ: сверх запаса стража оставалось 16,8 КБ. Две новые
// линии монитора (trend_ma3, trend_demand_b1) добавляют в каждую дневную строку цель и NAV: 70 Б при
// рождении и около 105 Б, когда NAV перестаёт быть ровной единицей, — на 370 строках это 26–39 КБ,
// плюс 0,9 КБ блока и состояния. Без пересчёта запас падал до 140 КБ и проверка перед публикацией
// выводила постоянное предупреждение. Бюджет истории снижен на 45 КБ: запас на пределах 172–185 КБ,
// сверх запаса стража остаётся 22 КБ — столько же, сколько закладывал вывод 14.10.2026.
// Цена: история при такте 15 минут — около 9,7 суток вместо 10,3 (примерно 930 строк по 778 байт);
// семидневная база OI с допуском три дня по-прежнему помещается.
//
// ПЕРЕСЧЁТ ВЫПУСКА 2.15.0 (боевой набор v3). Линия прежних правил policy_v1_frozen добавляет в дневную
// строку цель и NAV (около 85 Б на строку, 31 КБ на 370 строках), снимок несёт опору reference_v1, то,
// что читает боевое правило (live_inputs), и снимок фикса в состоянии режима — ещё около 2 КБ. Сухой
// прогон на боевом состоянии 20.11.2026 дал проекцию 2,863 МБ, запас 137 КБ — ниже запаса стража.
// Бюджет истории снижен ещё на 25 КБ: проекция 2,838 МБ, запас 162 КБ, а после того как NAV новой линии
// перестанет быть ровной единицей — около 156 КБ. История при такте 15 минут — около 9,4 суток
// (примерно 900 строк по 778 байт); семидневная база OI с допуском три дня помещается.
//
// ПЕРЕСЧЁТ ВЫПУСКА 2.17.0. Строка истории несёт OI восьми площадок вместо четырёх (+100 Б) и только статус
// качества вместо счётчиков (−150 Б): около 700 Б. Новые поля (прогноз, события, причины качества) добавляют к
// потолкам 16 КБ. К 22.12 запас на пределах уже был 140 КБ — ниже запаса стража. Бюджет снижен на 45 КБ: запас
// около 180 КБ, история при такте 15 минут — те же 9,5 суток (примерно 920 строк).
//
// ПЕРЕСЧЁТ ВЫПУСКА 2.20.0. История баллов и опорные линии цены (score_days, price_lines) добавляют к потолкам 18 КБ: запас на пределах
// опускался до 154 КБ при запасе стража 150. Бюджет снижен на 20 КБ: запас 174 КБ, как до выпуска; история при такте 15 минут — около
// 9,2 суток вместо 9,5, семидневная база OI по-прежнему помещается.
export const HISTORY_BYTE_BUDGET = 635_000;
export function boundedPublicHistoryV1(history, { budget = HISTORY_BYTE_BUDGET, minRows = 48, hourlyCut = null } = {}) {
  const rows = [...(history || [])];
  // Мерить обязано ровно ту форму, которая уедет в файл, — см. publicHistoryEntryV1.
  // Раньше здесь стояло `const {raw,...p}=h`, и это совпадало с публикацией; теперь
  // публикация оставляет OI внутри почасового окна, и повтор правила здесь означал бы
  // бюджет, считающий не то, что публикуется.
  const rowBytes = rows.map(h => jsonBytesV1(publicHistoryEntryV1(h, { hourlyCut })) + 1);
  let total = rowBytes.reduce((a, b) => a + b, 1);
  let drop = 0;
  while (rows.length - drop > minRows && total > budget) { total -= rowBytes[drop]; drop++; }
  return { history: rows.slice(drop), trimmed: drop };
}

// Forecast the largest public file allowed by all retention settings, using the most
// recent row of each log as a conservative size sample. Static audit calls this on the
// compacted representation, including while migrating an older un-compacted snapshot.
export function projectedPublicSnapshotBytesV1({ snapshotBytes, snapshot, dailyLimit, decisionLogLimit, historyMaxRows = HISTORY_MAX_ROWS, dailyInputSummaryDays = DAILY_INPUT_SUMMARY_DAYS }) {
  const daily = snapshot?.monitoring?.daily || [];
  const decisions = snapshot?.monitoring?.decision_log || [];
  const history = snapshot?.history || [];
  const addedBytes = (rows, limit) => rows.length ? Math.max(0, limit - rows.length) * jsonBytesV1(rows.at(-1)) : 0;
  // Daily at the limit: only the freshest `dailyInputSummaryDays` rows carry input_summary, the
  // rest are pruned — projecting the full row size across all 370 days overstates the steady
  // state by ~0.8 MB and would demand a budget the storage policy never actually needs.
  let dailyGrowth = 0;
  if (daily.length) {
    const sample = daily.at(-1);
    const fresh = Math.min(dailyLimit, dailyInputSummaryDays), old = Math.max(0, dailyLimit - dailyInputSummaryDays);
    // Точный размер JSON-массива: элементы + запятые между ними + квадратные скобки.
    const projected = fresh * jsonBytesV1(sample) + old * jsonBytesV1(prunedDailyRowV1(sample)) + (fresh + old) + 1;
    dailyGrowth = Math.max(0, projected - jsonBytesV1(daily));
  }
  // History growth is bounded by the collector's byte budget, not by row count alone: future rows
  // beyond the remaining budget will be evicted oldest-first, so they cannot enlarge the file.
  const historyGrowth = Math.min(addedBytes(history, historyMaxRows), Math.max(0, HISTORY_BYTE_BUDGET - jsonBytesV1(history)));
  return snapshotBytes + dailyGrowth + addedBytes(decisions, decisionLogLimit) + historyGrowth;
}

// ВСЕ ЛИМИТЫ РАЗОМ. Проекция выше знает три ряда — дневные строки, журнал решений и историю — и
// молчит обо всём остальном, что растёт до своего предела. Список событий решения (до 1 000 записей
// по 360–380 байт) в ней не участвовал: при 22 событиях это 8 КБ, на пределе — 380 КБ, и страж
// узнал бы о них, только когда настоящий файл подойдёт к капу, то есть остановкой сбора
// (ревью 13.10.2026, Н8). Эта функция считает наибольший файл, который разрешают ВСЕ объявленные
// пределы сразу:
//  — дневные строки на пределе (свежие с входами, остальные прорежены) — как у стража;
//  — журнал решений на пределе, все записи — формы самой свежей (после смены формы журнал
//    заполняется новыми записями за сто часов, а не сразу);
//  — история на своём байтовом бюджете (больше бюджета она не бывает: сборщик срезает старое);
//  — каждый список с пределом длины (`lists`) — на пределе, запись — наибольшая из хранимых, а у
//    пустого списка — номинал из его описания;
//  — каждый блок с байтовым потолком (`ceilings`) — на потолке; необязательные поля снимка — на
//    своих потолках OPTIONAL_FIELD_MAX_BYTES.
// Пределы списков объявляет тот, кто их ведёт (монитор: monitorRetentionLimitsV1). Результат — не
// прогноз, а верхняя граница: по ней выдаётся предупреждение заранее, отказ остаётся за стражем.
export const PUBLIC_SNAPSHOT_GUARD_MARGIN_BYTES = 150_000;
const valueAt = (root, path) => String(path).split(".").reduce((node, key) => (node && typeof node === "object" ? node[key] : undefined), root);
// Сколько байт добавит значение, которого в снимке ещё нет: ключ в кавычках, двоеточие и запятая.
const keyOverhead = (path, present) => (present ? 0 : String(path).split(".").at(-1).length + 4);
const arrayBytes = (count, itemBytes) => (count > 0 ? count * itemBytes + (count - 1) + 2 : 2);
export function publicSnapshotAtLimitsV1({ snapshot, snapshotBytes = jsonBytesV1(snapshot), dailyLimit, decisionLogLimit, dailyInputSummaryDays = DAILY_INPUT_SUMMARY_DAYS, historyBudget = HISTORY_BYTE_BUDGET, lists = [], ceilings = [] } = {}) {
  const parts = [], add = (name, growth, note) => parts.push({ name, growth: Math.round(growth), note });
  const daily = snapshot?.monitoring?.daily || [], decisions = snapshot?.monitoring?.decision_log || [], history = snapshot?.history || [];
  if (daily.length) {
    const sample = daily.at(-1), fresh = Math.min(dailyLimit, dailyInputSummaryDays), old = Math.max(0, dailyLimit - dailyInputSummaryDays);
    const full = jsonBytesV1(sample), pruned = jsonBytesV1(prunedDailyRowV1(sample));
    add("monitoring.daily", Math.max(0, fresh * full + old * pruned + (fresh + old) + 1 - jsonBytesV1(daily)), `${daily.length} → ${dailyLimit} строк: ${fresh} по ${full} Б и ${old} по ${pruned} Б`);
  }
  if (decisions.length) {
    const record = jsonBytesV1(decisions.at(-1));
    add("monitoring.decision_log", Math.max(0, arrayBytes(decisionLogLimit, record) - jsonBytesV1(decisions)), `${decisions.length} → ${decisionLogLimit} записей по ${record} Б (форма самой свежей)`);
  }
  // История выше бюджета — это снимок, записанный при прежнем бюджете: следующий сбор срежет её до нового.
  if (history.length) add("history", historyBudget - jsonBytesV1(history), `${jsonBytesV1(history)} Б → бюджет ${historyBudget} Б`);
  for (const spec of lists) {
    const items = valueAt(snapshot, spec.path), present = Array.isArray(items);
    const item = present && items.length ? Math.max(...items.map(jsonBytesV1)) : Number(spec.item_bytes) || 0;
    add(spec.path, Math.max(0, arrayBytes(spec.limit, item) - (present ? jsonBytesV1(items) : 0)) + keyOverhead(spec.path, present), `${present ? items.length : 0} → ${spec.limit} записей по ${item} Б${present && items.length ? "" : " (номинал)"}`);
  }
  const blocks = [...ceilings, ...OPTIONAL_SNAPSHOT_FIELDS.map(name => ({ path: name, max_bytes: OPTIONAL_FIELD_MAX_BYTES[name] })), { path: "sources.etf.legs", max_bytes: OPTIONAL_FIELD_MAX_BYTES.etf_legs }];
  for (const spec of blocks) {
    const value = valueAt(snapshot, spec.path), present = value !== undefined, now = present ? jsonBytesV1(value) : 0;
    add(spec.path, Math.max(0, spec.max_bytes - now) + keyOverhead(spec.path, present), `${now} Б → потолок ${spec.max_bytes} Б`);
  }
  const total = snapshotBytes + parts.reduce((sum, part) => sum + part.growth, 0), margin = PUBLIC_SNAPSHOT_MAX_BYTES - total;
  return { total, margin, fits: margin > PUBLIC_SNAPSHOT_GUARD_MARGIN_BYTES, parts };
}
// Строка предупреждения для проверки перед публикацией: что не помещается и на чём набегает больше всего.
export function publicSnapshotAtLimitsWarningV1(projection) {
  if (!projection || projection.fits) return null;
  const top = [...projection.parts].sort((a, b) => b.growth - a.growth).slice(0, 3).filter(part => part.growth > 0).map(part => `${part.name} +${(part.growth / 1e3).toFixed(0)} КБ (${part.note})`).join("; ");
  return `snapshot at all retention limits would be ${(projection.total / 1e6).toFixed(3)} MB: margin ${(projection.margin / 1e3).toFixed(0)} KB is below ${PUBLIC_SNAPSHOT_GUARD_MARGIN_BYTES / 1e3} KB — ${top}`;
}

// ---------------------------------------------------------------------------------------------
// Необязательные поля снимка (правки аудита 10.10.2026): regime_birth, tick_diff, valuation_levels,
// data_warnings, diagnostics и sources.etf.legs.
//
// Правило одно для сборщика и для проверки перед публикацией: поля может не быть вовсе (снимок
// прежней формы, холодный старт, отказ расчёта — null), но если оно есть, оно обязано иметь форму,
// на которую рассчитывают витрина и уведомления. Сборщик прогоняет каждое поле через эту же функцию
// ДО записи снимка и негодное заменяет на null со строкой диагностики, поэтому на живом кандидате
// проверка self-test краснеть не может; она ловит порчу файла и расхождение версий кода.
//
// Бюджет размера — на каждое поле отдельно: строки растут по мере эволюции схемы, а жёсткий кап
// файла однажды уже останавливал публикацию. Обычный снимок несёт во всех этих полях около 1,5 КБ.
// Худший случай на живых именах карточек (все 20 голосующих семей и все семь детекторов сменились в
// одном снимке): tick_diff 3,3 КБ, regime_birth 4,8 КБ, два предупреждения 0,5 КБ, ноги 0,3 КБ.
// Потолки — с запасом в два с половиной раза и больше; их сумма с полями страницы — 77 КБ при капе файла в 3 МБ.
export const OPTIONAL_FIELD_MAX_BYTES = {
  regime_birth: 12_000,
  tick_diff: 8_000,
  valuation_levels: 2_000,
  data_warnings: 4_000,
  quality_reasons: 1_500,
  outlook: 12_000,
  events: 2_500,
  target_path: 2_500,
  cycle_chart: 4_600,
  score_days: 12_000,
  price_lines: 8_600,
  rule_facts: 600,
  diagnostics: 6_000,
  etf_legs: 2_000,
};
export const OPTIONAL_SNAPSHOT_FIELDS = ["regime_birth", "tick_diff", "valuation_levels", "data_warnings", "quality_reasons", "outlook", "events", "target_path", "cycle_chart", "score_days", "price_lines", "rule_facts", "diagnostics"];

const REGIME_LABELS = new Set(["constructive", "unconfirmed_positive", "transition", "deteriorating", "defensive", "insufficient", "emergency",
  "spot_led", "balanced", "overheated_supported", "fragile", "demand_break", "deleveraging", "short_squeeze"]);
const DETECTOR_STATES = new Set(["calm", "watch", "fired", "good"]);
const BLOCK_BANDS = new Set(["supportive", "neutral", "adverse", "unknown"]);
const isObject = x => !!x && typeof x === "object" && !Array.isArray(x);
const isText = x => typeof x === "string" && x.length > 0;
const isIsoTime = x => typeof x === "string" && Number.isFinite(Date.parse(x));
const isNumber = x => typeof x === "number" && Number.isFinite(x);
const numberOrNull = x => x === null || isNumber(x);

function familyRowProblems(rows, path) {
  if (!Array.isArray(rows)) return [`${path}: ожидался массив`];
  const out = [];
  rows.forEach((row, i) => {
    if (!isObject(row) || ![row.block, row.family, row.id, row.name].every(isText)) out.push(`${path}[${i}]: нужны block, family, id и name`);
    else if (!numberOrNull(row.from) || !numberOrNull(row.to) || row.from === row.to) out.push(`${path}[${i}] (${row.id}): from и to — разные баллы либо null`);
  });
  return out;
}
function detectorRowProblems(rows, path) {
  if (!Array.isArray(rows)) return [`${path}: ожидался массив`];
  const out = [];
  rows.forEach((row, i) => {
    if (!isObject(row) || !isText(row.id) || !DETECTOR_STATES.has(row.from) || !DETECTOR_STATES.has(row.to) || row.from === row.to) out.push(`${path}[${i}]: нужны id и два разных состояния детектора`);
  });
  return out;
}
function regimeBirthProblems(value) {
  if (!isObject(value)) return ["regime_birth: ожидался объект"];
  const out = [];
  for (const horizon of ["strategic", "tactical"]) {
    const record = value[horizon], path = `regime_birth.${horizon}`;
    if (record === null || record === undefined) continue;
    if (!isObject(record)) { out.push(`${path}: ожидался объект или null`); continue; }
    if (!isIsoTime(record.t)) out.push(`${path}.t: нужна метка времени`);
    if (!REGIME_LABELS.has(record.candidate) || !REGIME_LABELS.has(record.from_candidate) || record.candidate === record.from_candidate) out.push(`${path}: candidate и from_candidate — две разные известные метки режима`);
    if (!numberOrNull(record.price ?? null)) out.push(`${path}.price: число или null`);
    if (!(record.note === null || record.note === undefined || ["coverage", "rules", "no_previous_fix"].includes(record.note))) out.push(`${path}.note: null, "coverage", "rules" или "no_previous_fix"`);
    out.push(...familyRowProblems(record.families, `${path}.families`), ...detectorRowProblems(record.detectors, `${path}.detectors`));
    if (horizon === "strategic") {
      if (!isObject(record.blocks)) out.push(`${path}.blocks: ожидался объект`);
      else for (const [key, change] of Object.entries(record.blocks)) {
        if (!["macro", "demand", "cycle"].includes(key) || !isObject(change) || !numberOrNull(change.from) || !numberOrNull(change.to) || !BLOCK_BANDS.has(change.band_from) || !BLOCK_BANDS.has(change.band_to)) out.push(`${path}.blocks.${key}: нужны from, to, band_from и band_to`);
      }
    }
  }
  return out;
}
function tickDiffProblems(value) {
  if (!isObject(value)) return ["tick_diff: ожидался объект"];
  const out = [...familyRowProblems(value.families, "tick_diff.families"), ...detectorRowProblems(value.detectors, "tick_diff.detectors")];
  if (value.mvrv_percentile !== undefined) {
    const m = value.mvrv_percentile;
    if (!isObject(m) || !numberOrNull(m.from) || !numberOrNull(m.to) || m.from === m.to) out.push("tick_diff.mvrv_percentile: from и to — разные числа либо null");
  }
  return out;
}
function valuationLevelsProblems(value) {
  if (!isObject(value)) return ["valuation_levels: ожидался объект"];
  const out = [];
  if (!isIsoTime(value.as_of)) out.push("valuation_levels.as_of: нужна метка времени");
  if (!isNumber(value.mvrv) || value.mvrv <= 0) out.push("valuation_levels.mvrv: положительное число");
  if (!(value.realized_price_usd === null || (isNumber(value.realized_price_usd) && value.realized_price_usd > 0))) out.push("valuation_levels.realized_price_usd: положительное число или null");
  if (!Number.isInteger(value.window_days) || value.window_days <= 0) out.push("valuation_levels.window_days: целое число дней");
  if (!Array.isArray(value.levels) || !value.levels.length) return [...out, "valuation_levels.levels: ожидался непустой массив"];
  let previousPercentile = -Infinity, previousMvrv = -Infinity;
  const keys = new Set();
  value.levels.forEach((level, i) => {
    const path = `valuation_levels.levels[${i}]`;
    if (!isObject(level) || !isText(level.key) || keys.has(level.key)) { out.push(`${path}: нужен уникальный key`); return; }
    keys.add(level.key);
    if (!isNumber(level.percentile) || level.percentile <= previousPercentile || level.percentile <= 0 || level.percentile >= 100) out.push(`${path}.percentile: перцентили обязаны возрастать внутри 0…100`);
    else previousPercentile = level.percentile;
    if (!numberOrNull(level.mvrv) || (isNumber(level.mvrv) && level.mvrv <= 0)) out.push(`${path}.mvrv: положительное число или null`);
    else if (isNumber(level.mvrv)) {
      // Уровень на большем перцентиле не может быть ниже уровня на меньшем.
      if (level.mvrv < previousMvrv) out.push(`${path}.mvrv: уровни обязаны не убывать с перцентилем`);
      previousMvrv = level.mvrv;
    }
    if (!numberOrNull(level.price_usd) || (isNumber(level.price_usd) && level.price_usd <= 0)) out.push(`${path}.price_usd: положительное число или null`);
    // Цена уровня — уровень MVRV, умноженный на реализованную цену; допуск — на округление обоих чисел.
    else if (isNumber(level.price_usd) && isNumber(level.mvrv) && isNumber(value.realized_price_usd) && Math.abs(level.price_usd / (level.mvrv * value.realized_price_usd) - 1) > 0.002) out.push(`${path}.price_usd: не равна уровню MVRV × реализованная цена`);
    // Выпуск 2.15.1: уровень по окну всей истории и цена правила. Поля необязательны; если есть — согласованы.
    const deep = isObject(value.deep) ? value.deep : null, positiveOrNull = x => x === null || (isNumber(x) && x > 0);
    for (const key of ["mvrv_deep", "price_usd_deep", "rule_price_usd"]) if (level[key] !== undefined && !positiveOrNull(level[key])) out.push(`${path}.${key}: положительное число или null`);
    if ((level.mvrv_deep !== undefined || level.price_usd_deep !== undefined) && deep?.used !== true) out.push(`${path}: уровень по всей истории опубликован, а окно всей истории не объявлено использованным`);
    if (isNumber(level.price_usd_deep) && isNumber(level.mvrv_deep) && isNumber(deep?.realized_price_usd) && Math.abs(level.price_usd_deep / (level.mvrv_deep * deep.realized_price_usd) - 1) > 0.002) out.push(`${path}.price_usd_deep: не равна уровню MVRV по всей истории × реализованная цена`);
    // Цена правила: при двух окнах — меньшая из двух цен (условие «дёшево» выполнено в обоих окнах), при одном — цена окна четырёх лет.
    if (isNumber(level.rule_price_usd)) {
      const expected = deep?.used === true ? (isNumber(level.price_usd) && isNumber(level.price_usd_deep) ? Math.min(level.price_usd, level.price_usd_deep) : null) : deep?.used === false && deep.reason === "single_window" ? level.price_usd : null;
      if (expected !== level.rule_price_usd) out.push(`${path}.rule_price_usd: не равна цене, ниже которой условие выполнено в окнах правила`);
    }
  });
  if (value.deep !== undefined) {
    const d = value.deep;
    if (!isObject(d) || typeof d.used !== "boolean") out.push("valuation_levels.deep: нужен признак used");
    else if (!d.used) { if (!isText(d.reason)) out.push("valuation_levels.deep.reason: нужна причина, по которой окно всей истории не использовано"); }
    else {
      if (!isIsoTime(d.as_of)) out.push("valuation_levels.deep.as_of: нужна метка времени");
      if (!isNumber(d.mvrv) || d.mvrv <= 0) out.push("valuation_levels.deep.mvrv: положительное число");
      if (!(d.realized_price_usd === null || (isNumber(d.realized_price_usd) && d.realized_price_usd > 0))) out.push("valuation_levels.deep.realized_price_usd: положительное число или null");
      if (!Number.isInteger(d.points) || d.points < 30) out.push("valuation_levels.deep.points: целое число точек ряда");
      if (!isNumber(d.percentile) || d.percentile < 0 || d.percentile > 100) out.push("valuation_levels.deep.percentile: число 0…100");
    }
  }
  // Выпуск 2.17.0: когда пол капитуляции снимется, если цена останется на месте.
  if (value.floor_exit !== undefined) {
    const x = value.floor_exit;
    if (!isObject(x) || !isNumber(x.price_usd) || x.price_usd <= 0 || !isNumber(x.drift_week_pct)) out.push("valuation_levels.floor_exit: нужны цена и темп порога");
    else {
      for (const key of ["first_clear_fix", "exit_fix"]) if (!(x[key] === null || isIsoTime(x[key]))) out.push(`valuation_levels.floor_exit.${key}: момент фикса или null`);
      if (x.exit_fix !== null && !(x.first_clear_fix !== null && Date.parse(x.exit_fix) >= Date.parse(x.first_clear_fix))) out.push("valuation_levels.floor_exit: снятие раньше первого фикса без «дёшево»");
    }
  }
  return out;
}
// Причины сниженного качества — словами (выпуск 2.17.0).
function qualityReasonsProblems(value) {
  if (!Array.isArray(value)) return ["quality_reasons: ожидался массив"];
  return value.flatMap((x, i) => isObject(x) && isText(x.code) && isText(x.text) ? [] : [`quality_reasons[${i}]: нужны code и text`]);
}
// Блок «Куда может пойти цена» (выпуск 2.17.0). Пустой блок законен, но называет причину.
const OUTLOOK_REASONS = new Set(["no_options", "options_stale", "no_price", "no_expiry", "failed"]), HISTORY_STATES = new Set(["above", "mixed", "below_200d", "below_200w"]);
function outlookProblems(value) {
  if (!isObject(value) || !isIsoTime(value.at) || !Array.isArray(value.horizons) || !Array.isArray(value.trail)) return ["outlook: нужны at, horizons и trail"];
  const out = [], pctOk = x => isNumber(x) && x >= 0 && x <= 100;
  if (value.horizons.length ? value.reason !== null : !OUTLOOK_REASONS.has(value.reason)) out.push("outlook.reason: у пустого блока — причина, у полного — null");
  if (!(value.history_state === null || HISTORY_STATES.has(value.history_state))) out.push("outlook.history_state: неизвестное состояние тренда");
  value.horizons.forEach((h, i) => {
    const path = `outlook.horizons[${i}]`, pair = x => Array.isArray(x) && x.length === 2 && x.every(v => isNumber(v) && v > 0) && x[0] < x[1];
    if (!isObject(h) || !isText(h.expiry) || !/^\d{4}-\d\d-\d\d$/.test(h.expiry) || !isNumber(h.days) || !(h.days > 0)) { out.push(`${path}: нужны expiry и days`); return; }
    if (!pair(h.range68) || !pair(h.range90) || !isNumber(h.median) || h.range90[0] > h.range68[0] || h.range90[1] < h.range68[1] || h.median < h.range68[0] || h.median > h.range68[1]) out.push(`${path}: границы обязаны вкладываться одна в другую`);
    if (!isNumber(h.oi_btc) || !isNumber(h.iv_pct) || !(h.iv_pct > 0)) out.push(`${path}: нужны oi_btc и iv_pct`);
    if (!Array.isArray(h.levels) || !h.levels.every(l => isObject(l) && isNumber(l.usd) && ["above", "below"].includes(l.side) && pctOk(l.p) && numberOrNull(l.day) && numberOrNull(l.week))) out.push(`${path}.levels: нужны usd, side, p, day и week`);
  });
  if (value.risk !== null) {
    const r = value.risk;
    if (!isObject(r) || !pctOk(r.target_pct) || !isNumber(r.month_move_pct) || r.month_move_pct < 0 || !Array.isArray(r.losses) || !r.losses.every(l => isObject(l) && isText(l.expiry) && isNumber(l.low68_pct) && isNumber(l.low90_pct) && l.low90_pct <= l.low68_pct) || (r.levels !== undefined && !(Array.isArray(r.levels) && r.levels.every(l => isObject(l) && isNumber(l.usd) && isNumber(l.pct))))) out.push("outlook.risk: нужны доля, месячное колебание и потери на нижних границах");
  }
  if (value.curve !== undefined && !(isObject(value.curve) && Object.values(value.curve).every(v => Array.isArray(v) && v.length > 4 && v.every(isNumber)))) out.push("outlook.curve: по экспирациям — уровень, шаг и вероятности");
  if (!value.trail.every((p, i) => isObject(p) && isIsoTime(p.t) && isObject(p.e) && (i === 0 || Date.parse(p.t) >= Date.parse(value.trail[i - 1].t)))) out.push("outlook.trail: точки по возрастанию времени");
  return out;
}
function eventsProblems(value) {
  if (!Array.isArray(value)) return ["events: ожидался массив"];
  return value.flatMap((e, i) => isObject(e) && isText(e.key) && isText(e.title) && isIsoTime(e.at) && /^https:\/\//.test(String(e.url || "")) && (e.oi_btc === undefined || isNumber(e.oi_btc)) && (i === 0 || Date.parse(e.at) >= Date.parse(value[i - 1]?.at)) ? [] : [`events[${i}]: нужны key, title, at по возрастанию и ссылка`]);
}
// Путь доли «если цена и данные не изменятся» — только для страницы: шаги по возрастанию времени, доли — из лестницы.
const PATH_REGIMES = new Set(["defensive", "deteriorating", "transition", "unconfirmed_positive", "constructive"]);
function targetPathProblems(value) {
  if (!isObject(value) || !isNumber(value.price_usd) || !(value.price_usd > 0) || !isNumber(value.from_pct) || !isIsoTime(value.until) || !Array.isArray(value.steps)) return ["target_path: нужны price_usd, from_pct, until и steps"];
  if (value.near !== undefined && !(Array.isArray(value.near) && value.near.every(x => isObject(x) && isNumber(x.price_usd) && (x.at === null ? x.target_pct === null : isIsoTime(x.at) && isNumber(x.target_pct))))) return ["target_path.near: нужны цена, срок и доля"];
  return value.steps.flatMap((x, i) => isObject(x) && isIsoTime(x.at) && [x.target_pct, x.base_target_pct].every(v => isNumber(v) && v >= 0 && v <= 100) && PATH_REGIMES.has(x.strategic) && Array.isArray(x.overlays) && x.overlays.every(isText) && Date.parse(x.at) <= Date.parse(value.until) && (i === 0 || Date.parse(x.at) > Date.parse(value.steps[i - 1]?.at)) ? [] : [`target_path.steps[${i}]: нужны at по возрастанию, доли, режим и полы`]);
}
// График цикла: недельные точки, ряды одной длины, последняя — с ценой.
function cycleChartProblems(value) {
  if (!isObject(value) || !isIsoTime(value.as_of) || value.step_days !== 7) return ["cycle_chart: нужны as_of и step_days"];
  const rows = [value.price, value.ma_200w, value.cost];
  if (!rows.every(r => Array.isArray(r) && r.length > 8 && r.length === value.price?.length && r.every(v => v === null || (isNumber(v) && v > 0)))) return ["cycle_chart: price, ma_200w и cost — ряды одной длины"];
  return isNumber(value.price.at(-1)) ? [] : ["cycle_chart: последняя точка обязана быть с ценой"];
}
// Числа правила у показателей, где карточка печатает другое: семья — null или плоский набор чисел, у сети и тренда — с баллом.
const RULE_FACTS = { network: ["score", "hashrate_pct", "difficulty_pct"], trend: ["score", "close_usd", "to_20w_pct", "to_200d_pct", "to_200w_pct"], institutional: ["managers_4w_pp", "hedge_shorts_4w_pp"] };
function ruleFactsProblems(value) {
  if (!isObject(value)) return ["rule_facts: ожидался объект"];
  return Object.entries(value).flatMap(([k, v]) => v === null || (Object.hasOwn(RULE_FACTS, k) && isObject(v) && Object.entries(v).every(([f, x]) => RULE_FACTS[k].includes(f) && (x === null || isNumber(x))) && (!RULE_FACTS[k].includes("score") || isNumber(v.score))) ? [] : [`rule_facts.${k}: ожидались числа семьи`]);
}
// История баллов и опорные линии цены — только для страницы. Форму ряда знает тот, кто его пишет (score-days-v1.mjs).
function scoreDaysProblems(value) {
  return scoreDaysOkV1(value) && value.price.length <= SCORE_DAYS_MAX ? [] : ["score_days: ряд суток от from — цена, знаки одиннадцати семей одной длины и строки facts"];
}
function priceLinesProblems(value) {
  const rows = isObject(value) && isText(value.from) ? [value.ma_200w, value.ma_200d, value.cost] : [];
  return rows.length && rows.every(r => Array.isArray(r) && r.length > 0 && r.length === rows[0].length && r.length <= SCORE_DAYS_MAX && r.every(v => v === null || (isNumber(v) && v > 0))) ? [] : ["price_lines: from и три ряда одной длины"];
}
function dataWarningsProblems(value) {
  if (!Array.isArray(value)) return ["data_warnings: ожидался массив"];
  const out = [];
  value.forEach((w, i) => {
    const path = `data_warnings[${i}]`;
    if (!isObject(w) || ![w.source, w.code, w.text].every(isText)) { out.push(`${path}: нужны source, code и text`); return; }
    if (!Array.isArray(w.affects) || !w.affects.every(isText)) out.push(`${path}.affects: список id карточек`);
    for (const key of ["value", "threshold", "alive", "total"]) if (w[key] !== undefined && !isNumber(w[key])) out.push(`${path}.${key}: число`);
    if (w.since !== undefined && !(isText(w.since) && Number.isFinite(Date.parse(w.since)))) out.push(`${path}.since: момент, с которого условие выполняется`);
  });
  return out;
}
function diagnosticsProblems(value) {
  if (!Array.isArray(value)) return ["diagnostics: ожидался массив"];
  return value.flatMap((d, i) => isObject(d) && isText(d.scope) && isText(d.error) ? [] : [`diagnostics[${i}]: нужны scope и error`]);
}
function etfLegsProblems(value) {
  if (!Array.isArray(value) || !value.length || value.length > 8) return ["sources.etf.legs: ожидался список ног источника"];
  const out = [], names = new Set();
  value.forEach((leg, i) => {
    const path = `sources.etf.legs[${i}]`;
    if (!isObject(leg) || !isText(leg.name) || names.has(leg.name)) { out.push(`${path}: нужно уникальное name`); return; }
    names.add(leg.name);
    if (leg.state === "ok") { if (leg.error !== undefined && leg.error !== null) out.push(`${path}: у живой ноги не бывает error`); if (leg.since !== undefined) out.push(`${path}: у живой ноги не бывает since`); }
    else if (leg.state === "fail") { if (!isText(leg.error)) out.push(`${path}: у отказавшей ноги обязана быть причина`); if (leg.since !== undefined && !(isText(leg.since) && Number.isFinite(Date.parse(leg.since)))) out.push(`${path}.since: момент первого отказа серии`); }
    else out.push(`${path}.state: ok или fail`);
  });
  return out;
}
const OPTIONAL_FIELD_CHECKS = {
  regime_birth: regimeBirthProblems,
  tick_diff: tickDiffProblems,
  valuation_levels: valuationLevelsProblems,
  data_warnings: dataWarningsProblems,
  quality_reasons: qualityReasonsProblems,
  outlook: outlookProblems,
  events: eventsProblems,
  target_path: targetPathProblems,
  cycle_chart: cycleChartProblems,
  score_days: scoreDaysProblems,
  price_lines: priceLinesProblems,
  rule_facts: ruleFactsProblems,
  diagnostics: diagnosticsProblems,
  etf_legs: etfLegsProblems,
};
// Претензии к одному необязательному полю. Отсутствующее поле (null/undefined) и поле без контракта
// претензий не имеют: первое — законное «нет данных», второе — не публикуется.
export function optionalFieldProblemsV1(name, value) {
  if (value === null || value === undefined) return [];
  const check = OPTIONAL_FIELD_CHECKS[name];
  if (!check) return [];
  const out = check(value), limit = OPTIONAL_FIELD_MAX_BYTES[name], bytes = jsonBytesV1(value);
  if (limit && bytes > limit) out.push(`${name}: ${bytes} байт при бюджете ${limit}`);
  return out;
}
// Претензии ко всем необязательным полям снимка разом — для проверки перед публикацией.
export function optionalSnapshotProblemsV1(snapshot) {
  const out = [];
  for (const name of OPTIONAL_SNAPSHOT_FIELDS) out.push(...optionalFieldProblemsV1(name, snapshot?.[name]));
  out.push(...optionalFieldProblemsV1("etf_legs", snapshot?.sources?.etf?.legs));
  return out;
}
// Сколько байт необязательные поля занимают в публичном снимке — вместе с ключами и запятыми.
export function optionalSnapshotBytesV1(snapshot) {
  const sizes = {};
  for (const name of OPTIONAL_SNAPSHOT_FIELDS) if (snapshot?.[name] !== undefined) sizes[name] = jsonBytesV1(snapshot[name]) + name.length + 4;
  if (snapshot?.sources?.etf?.legs !== undefined) sizes.etf_legs = jsonBytesV1(snapshot.sources.etf.legs) + 8;
  return { ...sizes, total: Object.values(sizes).reduce((a, b) => a + b, 0) };
}

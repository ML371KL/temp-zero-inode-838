// Выпуск 2.17.0: прогноз из опционов, риск позиции, срок снятия пола, события, Binance и Bybit, причины качества и
// причина смены пола. Чистые функции; проводку в снимке проверяет collector-e2e-test. Подключается из unit-test.mjs.
import "./isolated-state.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { OUTLOOK_V1, EVENTS_V1, aboveAt, advanceTrail, buildImpliedV1, buildOutlookV1, buildRiskV1, calendarGapsV1, expiryInterest, failedOutlookV1, floorExitProjectionV1, historyStateV1, impliedDistribution, parseOptionName, pickHorizons, roundLevels, roundStep, trailPoint, upcomingEventsV1 } from "./outlook-v1.mjs";
import { DERIVATIVES_SOURCE, EXTRA_OI_VENUES, OI_HISTORY_REQUESTS, backfillVenueOiV1, collectorDatasets, collectorSourceStates, markIdleReserveV1, migrationDaysInFlowLegV1, parseExtraVenuesV1, percentileRank, qualityReasonsV1, venuesWithoutBaseV1 } from "./fetch-snapshot.mjs";
import { optionalFieldProblemsV1 } from "./public-snapshot-contract.mjs";
import { capitulationFloorStepV3, scoreTrendV3 } from "../docs/policy-v3-candidate.mjs";
import { targetChangeCauseV1 } from "./monitor-changes-v1.mjs";

const DAY = 86_400_000, HOUR = 3_600_000;
let checks = 0;
const eq = (a, b, msg = "") => { checks++; assert.deepEqual(a, b, msg); };
const ok = (x, msg = "") => { checks++; assert.ok(x, msg); };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}: ${a} против ${b}`);

// ---------- Распределение цены из опционов ----------
const FX = JSON.parse(readFileSync(new URL("./outlook-fixture.json", import.meta.url), "utf8")), NOW = Date.parse("2026-12-22T08:15:00Z");
const bookOf = (names = ["1JAN27", "29JAN27", "26MAR27"]) => names.flatMap(e => FX[e].rows.flatMap(([k, pIv, cIv, pOi, cOi]) => [["P", pIv, pOi], ["C", cIv, cOi]].filter(x => x[1] !== null).map(([t, iv, oi]) => ({ instrument_name: `BTC-${e}-${k}-${t}`, mark_iv: iv, underlying_price: FX[e].forward, open_interest: oi }))));
{
  eq(parseOptionName("BTC-26MAR27-82000-C"), { expiry: Date.UTC(2027, 2, 26, 8), strike: 82000, type: "C" });
  eq([parseOptionName("ETH-26MAR27-82000-C"), parseOptionName("BTC-26XXX27-82000-C"), parseOptionName(null)], [null, null, null]);
  const rows = buildImpliedV1(bookOf(), NOW);
  eq(rows.map(r => r.expiry), ["2027-01-29", "2027-03-26"], "экспирация через 10 дней в прогноз не идёт");
  // Эталон разбора 22.12.2026 (work/tools/implied.mjs на той же книге): границы и вероятности.
  const [jan, mar] = rows, audit = [[jan, 45327, [36373, 53106], [29712, 59061], { 50000: 28.2, 55000: 11.8, 60000: 3.9, 40000: 73, 35000: 87.6 }], [mar, 45117, [31578, 58144], [21795, 68198], { 50000: 35.6, 55000: 22.8, 60000: 13, 40000: 65, 35000: 77.5 }]];
  for (const [r, med, r68, r90, p] of audit) {
    for (const [a, b] of [[r.median, med], [r.range68[0], r68[0]], [r.range68[1], r68[1]], [r.range90[0], r90[0]], [r.range90[1], r90[1]]]) near(a / b, 1, .003, `${r.expiry}: граница`);
    for (const [k, v] of Object.entries(p)) near(aboveAt(r, Number(k)), v, 1, `${r.expiry}: выше ${k}`);
    ok(r.above.every((v, i) => i === 0 || v <= r.above[i - 1]), "вероятность «выше» не растёт с уровнем");
  }
  eq([jan.oi_btc, mar.oi_btc, Math.round(jan.iv_pct), Math.round(mar.iv_pct)], [75056, 81980, 62, 62]);
  // Плоская улыбка — логнормальное распределение: сверка с точной формулой.
  const T = 38 / 365, sd = .6 * Math.sqrt(T), flat = impliedDistribution(Array.from({ length: 41 }, (_, i) => ({ strike: 20000 + i * 2000, type: i % 2 ? "P" : "C", iv: 60, forward: 50000, oi: 1 })), { expiry: NOW + 38 * DAY, now: NOW });
  near(flat.median, 50000 * Math.exp(-sd * sd / 2), 40, "медиана логнормального");
  near(flat.range68[0], 50000 * Math.exp(-sd * sd / 2 - .994458 * sd), 60, "нижняя граница двух третей");
  near(flat.range90[1], 50000 * Math.exp(-sd * sd / 2 + 1.644854 * sd), 90, "верхняя граница девяти из десяти");
  // Читаются опционы вне денег: ниже форварда — путы, выше — коллы. Котировки в деньгах (здесь — мусор 95 %) не участвуют.
  const otm = impliedDistribution(Array.from({ length: 41 }, (_, i) => 20000 + i * 2000).flatMap(strike => ["P", "C"].map(type => ({ strike, type, iv: (type === "P") === (strike < 50000) ? 60 : 95, forward: 50000, oi: 1 }))), { expiry: NOW + 38 * DAY, now: NOW });
  eq([otm.median, ...otm.range68, ...otm.range90].map(x => Math.round(x)), [flat.median, ...flat.range68, ...flat.range90].map(x => Math.round(x)));
  // Без улыбки прогноза нет: мало страйков, узкая книга, нет IV, прошедшая экспирация.
  const many = Array.from({ length: 20 }, (_, i) => ({ strike: 30000 + i * 2000, type: "C", iv: 60, forward: 50000, oi: 1 }));
  eq([impliedDistribution(many.slice(0, 9).map((x, i) => ({ ...x, strike: 30000 + i * 5000 })), { expiry: NOW + 30 * DAY, now: NOW }), impliedDistribution(many.map(x => ({ ...x, strike: 45000 + (x.strike - 30000) / 4 })), { expiry: NOW + 30 * DAY, now: NOW }), impliedDistribution(many.map(x => ({ ...x, iv: null })), { expiry: NOW + 30 * DAY, now: NOW }), impliedDistribution(many, { expiry: NOW, now: NOW })], [null, null, null, null]);
  eq([buildImpliedV1(null, NOW), buildImpliedV1([{ instrument_name: "мусор" }, null], NOW)], [[], []]);
  // Открытый интерес меньше порога — экспирация не «заметная».
  const thin = bookOf(["29JAN27"]).map(o => ({ ...o, open_interest: o.open_interest * 4999 / 75056.1 })), enough = bookOf(["29JAN27"]).map(o => ({ ...o, open_interest: o.open_interest * 5001 / 75056.1 }));
  eq([buildImpliedV1(thin, NOW).length, buildImpliedV1(enough, NOW).length], [0, 1], "порог открытого интереса — 5 000 BTC");
}
// ---------- Уровни, сроки, след ----------
{
  eq(roundLevels(44900).map(l => [l.usd, l.side]), [[60000, "above"], [55000, "above"], [50000, "above"], [40000, "below"], [35000, "below"], [30000, "below"]]);
  eq(roundLevels(47700).filter(l => l.side === "above").map(l => l.usd), [65000, 60000, 55000], "уровень ближе 5 % к цене не берётся");
  eq([roundStep(3000), roundStep(20000), roundStep(44900), roundStep(80000), roundStep(400000)], [250, 2500, 5000, 10000, 25000]);
  eq([roundLevels(null), roundLevels(0)], [[], []]);
  const e = (days, name = String(days)) => ({ expiry: name, days });
  eq(pickHorizons([e(10), e(20), e(38), e(66), e(94), e(180)]).map(x => [x.key, x.row.days]), [["near", 38], ["far", 94]]);
  eq(pickHorizons([e(31), e(55), e(75), e(95)]).map(x => x.row.days), [31, 95], "ближайшие к 30 и к 90 дням");
  eq(pickHorizons([e(20), e(38)]).map(x => x.key), ["near"], "дальней экспирации нет — один срок");
  eq(pickHorizons([e(60)]).map(x => x.key), ["near"], "одна экспирация двумя сроками не показывается");
  eq(pickHorizons(null), []);
  const row = { from: 20000, step: 5000, above: [950, 900, 800] };
  eq([aboveAt(row, 25000), aboveAt(row, 19000), aboveAt(row, 31000), aboveAt(null, 1)], [90, null, null, null]);
  ok(aboveAt(row, 27000) < 90 && aboveAt(row, 27000) > 80, "между точками — между их вероятностями");
  // След: точка раз в 6 часов за полтора суток, дальше — одна в сутки, не дольше 8,5 суток.
  const ex = [{ expiry: "2027-01-29", from: 20000, step: 5000, above: [950, 900, 800, 700, 600] }];
  let trail = [], t = Date.parse("2026-12-01T00:00:00Z");
  for (let i = 0; i < 15 * 96; i++) { trail = advanceTrail(trail, ex, t); t += 15 * 60e3; }
  const last = t - 15 * 60e3, ages = trail.map(p => (last - Date.parse(p.t)) / HOUR);
  ok(ages[0] <= 8.5 * 24 && ages[0] > 7 * 24, `след хранит неделю: ${ages[0]} ч`);
  ok(trail.length <= 17 && ages.filter(a => a <= 36).length >= 6, `точек ${trail.length}`);
  ok(trailPoint(trail, last, OUTLOOK_V1.trail.day_hours) && trailPoint(trail, last, OUTLOOK_V1.trail.week_hours), "есть точки и сутки, и неделю назад");
  eq(advanceTrail(trail, [], last), trail, "книги нет — след переносится как есть");
  eq(advanceTrail([{ t: "мусор", e: {} }, { t: new Date(last + DAY).toISOString(), e: {} }, null], [], last), [], "мусор и точки из будущего отбрасываются");
  eq(trailPoint([], last, [18, 30]), null);
}
// ---------- Блок целиком ----------
{
  const expiries = buildImpliedV1(bookOf(), NOW), trend = { close: 45000, ma_200d: 68715, ma_20w: 71067, ma_200w: 68721 }, base = { implied: { at: "2026-12-22T08:14:00Z", expiries }, price: 44900, targetPct: 40, trend, now: NOW };
  const o = buildOutlookV1(base);
  eq(optionalFieldProblemsV1("outlook", o), [], "блок проходит контракт снимка");
  eq([o.reason, o.horizons.map(h => [h.key, h.expiry, h.days]), o.history_state, o.price_to_200w], [null, [["near", "2027-01-29", 38], ["far", "2027-03-26", 94]], "below_200w", .655]);
  eq(o.horizons[0].levels.map(l => [l.usd, Math.round(l.p), l.day, l.week]), [[60000, 4, null, null], [55000, 12, null, null], [50000, 28, null, null], [40000, 27, null, null], [35000, 12, null, null], [30000, 6, null, null]], "ниже уровня — вероятность «ниже»; изменения без следа нет");
  // Изменение за сутки и за неделю — к той же экспирации и тому же уровню.
  const was = (hours, shift) => ({ t: new Date(NOW - hours * HOUR).toISOString(), e: Object.fromEntries(expiries.map(x => [x.expiry, [x.from, x.step, ...x.above.map(v => Math.max(0, v - shift))]])) });
  const moved = buildOutlookV1({ ...base, previousTrail: [was(168, 60), was(24, 20)] }).horizons[0].levels;
  eq([moved[2].day, moved[2].week, moved[3].day, moved[3].week], [2, 6, -2, -6], "«выше» выросло — «ниже» упало");
  eq(buildOutlookV1({ ...base, previousTrail: [{ t: new Date(NOW - 24 * HOUR).toISOString(), e: { "2026-12-25": [20000, 5000, 900, 800, 700, 600] } }] }).horizons[0].levels[0].day, null, "другой экспирации в следе — изменения нет");
  // Пустой блок называет причину, след при этом не теряется.
  const kept = [was(24, 20)];
  const empty = x => { const r = buildOutlookV1({ ...base, previousTrail: kept, ...x }); eq(optionalFieldProblemsV1("outlook", r), []); return [r.reason, r.horizons.length, r.risk, r.trail.length]; };
  eq([empty({ implied: null }), empty({ implied: { at: "2026-12-22T08:14:00Z", expiries: [] } }), empty({ implied: { at: new Date(NOW - 3 * HOUR - 1).toISOString(), expiries } }), empty({ price: null }), empty({ implied: { at: "2026-12-22T08:14:00Z", expiries: [{ ...expiries[0], days: 5 }] } })],
    [["no_options", 0, null, 1], ["no_options", 0, null, 1], ["options_stale", 0, null, 1], ["no_price", 0, null, 1], ["no_expiry", 0, null, 2]]);
  eq(buildOutlookV1({ ...base, implied: { at: new Date(NOW - 3 * HOUR).toISOString(), expiries } }).reason, null, "ровно три часа — ещё прогноз");
  // Размер: след на пределе (неделя, пять экспираций) помещается в потолок поля при любой цене.
  for (const forward of [17000, 29000, 44900, 74000, 76000, 119000, 240000, 600000]) {
    const step = roundStep(forward), from = Math.floor(forward * .45 / step) * step, five = [20, 38, 66, 94, 120].map(d => ({ expiry: new Date(NOW + d * DAY).toISOString().slice(0, 10), days: d, oi_btc: 81980, iv_pct: 61.9, forward, median: forward, range68: [forward * .7, forward * 1.3].map(Math.round), range90: [forward * .5, forward * 1.6].map(Math.round), from, step, above: Array.from({ length: Math.ceil(forward * 1.3 / step) + 2 }, (_, i) => Math.max(0, 999 - i * 7)) }));
    let tr = [], big = null;
    for (let h = 9 * 24; h >= 0; h--) { big = buildOutlookV1({ implied: { at: new Date(NOW - h * HOUR).toISOString(), expiries: five }, price: forward, targetPct: 40, trend, previousTrail: tr, now: NOW - h * HOUR }); tr = big.trail; }
    eq(optionalFieldProblemsV1("outlook", big), [], `след при цене ${forward}`);
    // Ряд этого такта: только сроки прогноза, и вероятности уровней — из него же.
    eq(Object.keys(big.curve).sort(), big.horizons.map(h => h.expiry).sort());
    for (const h of big.horizons) { const [a, st, ...above] = big.curve[h.expiry]; for (const l of h.levels) { const v = aboveAt({ from: a, step: st, above }, l.usd); ok(v === null || Math.abs((l.side === "above" ? v : 100 - v) - l.p) < .06, `${h.expiry} ${l.usd} при цене ${forward}`); } }
    ok(big.horizons[0].levels.every(l => l.day === 0 && l.week === 0), `изменение за сутки и неделю посчитано на всех уровнях при цене ${forward}`);
  }
  // Расчёт отказал: пустой блок с причиной; негодный след не переносится и публикацию не остановит.
  const problems = x => optionalFieldProblemsV1("outlook", x), failed = failedOutlookV1(kept, NOW, problems), fat = [{ t: new Date(NOW - HOUR).toISOString(), e: { x: Array.from({ length: 9000 }, () => 1) } }];
  eq([failed.reason, failed.trail.length, problems(failed), failedOutlookV1(fat, NOW, problems).trail, failedOutlookV1("мусор", NOW, problems).trail], ["failed", 1, [], [], []]);
  // Риск: 40 % лимита при IV 62 % — ±7 % в месяц; 35 тыс. $ — −9 %.
  eq([o.risk.target_pct, o.risk.month_move_pct, o.risk.losses.map(l => [l.low68_pct, l.low90_pct])], [40, 7.2, [[-7.6, -13.5], [-11.9, -20.6]]]);
  eq(buildRiskV1({ targetPct: 40, price: 44900, horizons: [{ expiry: "x", iv_pct: 62, range68: [35000, 1], range90: [30000, 1] }] }).losses[0].low68_pct, -8.8);
  eq([buildRiskV1({ targetPct: null, price: 1, horizons: [{}] }), buildRiskV1({ targetPct: 40, price: 44900, horizons: [] }), buildOutlookV1({ ...base, targetPct: 0 }).risk.month_move_pct], [null, null, 0], "пауза и пустой прогноз — риска нет; нулевая доля — ноль");
  // Состояние тренда совпадает с баллом движка на тех же рядах.
  const series = last => Array.from({ length: 1500 }, (_, i) => ({ t: Date.parse("2026-12-21T00:00:00Z") - (1499 - i) * DAY, v: i === 1499 ? last : 100 + i * .02 }));
  for (const [close, state, score] of [[200, "above", 2], [128.2, "mixed", 0], [120, "below_200d", -1], [90, "below_200w", -1]]) { const tr = scoreTrendV3({ priceDaily: series(close), now: NOW }); eq([historyStateV1(tr), tr.score], [state, score], `цена ${close}`); }
  eq([historyStateV1(null), historyStateV1({ close: 1, ma_200d: null, ma_20w: 2 }), historyStateV1({ close: 1, ma_200d: 2, ma_20w: 2, ma_200w: null })], [null, null, "below_200d"]);
}
// ---------- Когда снимется пол капитуляции при цене на месте ----------
{
  // Независимый перебор: окна и перцентиль карточки, правило выхода — движка.
  const N = 2200, end = Date.parse("2026-12-21T00:00:00Z"), T = i => end - (N - 1 - i) * DAY, R = i => 60000 * Math.exp(-.0031 * Math.max(0, i - (N - 60))), M = i => i === N - 1 ? .9 : (i < N - 1461 ? .84 : .88) + ((i * 7919) % N) / N * 1.2;
  const mvrv = Array.from({ length: 1461 }, (_, k) => ({ t: T(N - 1461 + k), v: M(N - 1461 + k) })), deep = Array.from({ length: N }, (_, i) => ({ t: T(i), v: M(i) })), priceDaily = Array.from({ length: N }, (_, i) => ({ t: T(i), v: M(i) * R(i) }));
  const nextFixAt = "2026-12-23T06:00:00.000Z", brute = (price, clearFixes) => {
    let st = { cf: 1, cx: clearFixes }, first = null; const w = mvrv.map(p => ({ ...p })), all = deep.map(p => p.v);
    for (let k = 0; k < 60; k++) {
      const t = end + (k + 1) * DAY, v = price / (R(N - 1) * Math.exp(-.0031 * (k + 1))); w.push({ t, v }); all.push(v);
      const cheap = percentileRank(w.filter(p => p.t > t - 1460 * DAY).map(p => p.v), v) <= 10 && percentileRank(all, v) <= 10;
      if (cheap) first = null; else first ??= k;
      st = capitulationFloorStepV3(st, cheap);
      if (st.cf === 0) return [first, k];
    }
    return [first, null];
  };
  let differs = 0;
  for (const price of [40000, 47000, 48500, 50000, 50300, 50500, 52000]) for (const clearFixes of [0, 2]) {
    const x = floorExitProjectionV1({ mvrv, mvrvDeep: deep, priceDaily, price, nextFixAt, clearFixes }), [first, exit] = brute(price, clearFixes), day = s => s === null ? null : (Date.parse(s) - Date.parse(nextFixAt)) / DAY;
    eq([day(x.exit_fix), x.price_usd], [exit, price], `цена ${price}, фиксов без «дёшево» ${clearFixes}`); if (exit !== null) differs = Math.max(differs, exit);
    if (exit !== null && first <= exit) eq(day(x.first_clear_fix) <= day(x.exit_fix), true);
    near(x.drift_week_pct, (Math.exp(-.0031 * 7) - 1) * 100, .06, "темп порога за неделю");
  }
  ok(differs > 3, `фикстура: срок зависит от цены (наибольший — ${differs} суток)`);
  eq([floorExitProjectionV1({ mvrv: mvrv.slice(-20), priceDaily, price: 1, nextFixAt }), floorExitProjectionV1({ mvrv, priceDaily: [], price: 1, nextFixAt }), floorExitProjectionV1({ mvrv, priceDaily, price: null, nextFixAt }), floorExitProjectionV1({ mvrv, priceDaily, price: 1, nextFixAt: null })], [null, null, null, null], "без ряда, цены или срока фикса прогноза снятия нет");
}
// ---------- События ----------
{
  const calendar = JSON.parse(readFileSync(new URL("./market-events-v1.json", import.meta.url), "utf8"));
  // Время каждого ряда — по Нью-Йорку: решение ФРС в 14:00, CPI и PCE в 8:30; летнее время учтено.
  const ny = at => new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
  for (const s of calendar.series) {
    ok(/^https:\/\//.test(s.url) && s.events.length > 0 && s.title.length > 3, `${s.key}: ссылка, название и даты`);
    ok(s.events.every((x, i) => Number.isFinite(Date.parse(x.at)) && (i === 0 || Date.parse(x.at) > Date.parse(s.events[i - 1].at))), `${s.key}: даты по возрастанию`);
    if (s.key === "fomc") ok(s.events.every(x => ny(x.at) === "14:00"), "решение ФРС — 14:00 по Нью-Йорку");
    if (s.key === "cpi" || s.key === "pce") ok(s.events.every(x => ny(x.at) === "08:30"), `${s.key} — 8:30 по Нью-Йорку`);
  }
  eq(calendar.series.filter(s => !s.once).map(s => [s.key, s.events.filter(x => x.at.startsWith("2027")).length]), [["fomc", 8], ["cpi", 12], ["pce", 12]], "2027 год полон");
  const interest = expiryInterest(bookOf(), NOW);
  eq(interest.map(x => [new Date(x.t).toISOString().slice(0, 10), x.oi_btc]), [["2027-01-01", 12076], ["2027-01-29", 75056], ["2027-03-26", 81980]]);
  const list = upcomingEventsV1({ calendar, expiries: interest, now: NOW });
  eq(optionalFieldProblemsV1("events", list), []);
  eq(list.map(x => [x.key, x.at.slice(0, 10)]), [["pce", "2026-12-23"], ["cpi", "2027-01-13"], ["coinbase_migration", "2027-01-19"], ["fomc", "2027-01-27"], ["pce", "2027-01-28"], ["options", "2027-01-29"], ["bitcoin_pq", "2027-01-31"], ["cpi", "2027-02-11"]], "мелкая экспирация 01.01 не названа");
  eq(list.find(x => x.key === "options").oi_btc, 75056);
  const at = (iso, extra = {}) => upcomingEventsV1({ calendar: { series: [{ key: "k", title: "т", url: "https://x.y", events: [{ at: iso, ...extra }] }] }, now: NOW }).length;
  eq([at("2026-12-22T08:15:00Z"), at("2026-12-22T08:15:01Z"), at("2026-12-22T00:00:00Z", { date_only: true }), at("2026-12-21T00:00:00Z", { date_only: true })], [0, 1, 1, 0], "прошедшее снимается; дата без часа стоит до конца суток");
  eq([upcomingEventsV1({ calendar: null, expiries: null, now: NOW }), upcomingEventsV1({ calendar: { series: [null, { events: [{ at: "мусор" }] }] }, now: NOW })], [[], []]);
  // Календарь кончается — предупреждение, а не отказ.
  const end = Math.max(...calendar.series.find(s => s.key === "cpi").events.map(x => Date.parse(x.at)));
  eq([calendarGapsV1(calendar, NOW), calendarGapsV1(calendar, end - EVENTS_V1.ahead_warn_days * DAY + 1).map(x => x.key), calendarGapsV1(null, NOW)], [[], ["cpi"], []]);
  eq([calendarGapsV1(calendar, end - 46 * DAY).length, calendarGapsV1(calendar, end - 44 * DAY).length], [0, 1], "предупреждение — за 45 суток до конца ряда");
  ok(calendarGapsV1(calendar, end + 400 * DAY).length === 3, "разовые события предупреждения не дают");
}
// ---------- Binance и Bybit ----------
{
  // Ответы площадок 22.12.2026.
  const by = () => ({
    "binance linear oi": { symbol: "BTCUSDT", openInterest: "115249.986" }, "binance linear mark": { markPrice: "45564.32", lastFundingRate: "0.00006523" },
    "binance inverse oi": { symbol: "BTCUSD_PERP", openInterest: "7331636" }, "binance inverse mark": [{ symbol: "BTCUSD_PERP", markPrice: "45511.2", lastFundingRate: "0.00003520" }],
    "bybit linear": { retCode: 0, result: { list: [{ markPrice: "45565", openInterest: "66483.184", singleOpenInterest: "33241.592", fundingRate: "0.0001", fundingIntervalHour: "8" }] } },
    "bybit inverse": { retCode: 0, result: { list: [{ markPrice: "45517.4", openInterest: "406381658", singleOpenInterest: "203190829", fundingRate: "0.0000764", fundingIntervalHour: "4" }] } } });
  const rows = Object.fromEntries(parseExtraVenuesV1(by()).map(x => [x.venue, x]));
  eq(Object.keys(rows), EXTRA_OI_VENUES);
  eq(EXTRA_OI_VENUES.map(v => Math.round(rows[v].oiBtc)), [115250, 16110, 33242, 4464], "инверсный Binance — контракты по 100 $; Bybit — одна сторона из двух");
  near(rows.Bybit.oiUsd / 1e9, 1.5147, .001, "OI в долларах"); near(rows["Bybit inverse"].rate8h, .0001528, 1e-9, "funding приведён к 8 часам");
  const half = by(); delete half["bybit linear"].result.list[0].singleOpenInterest; near(parseExtraVenuesV1(half)[2].oiBtc, 33241.592, 1e-6, "без поля одной стороны — половина");
  // Отказ одной площадки остальные не снимает.
  const errors = [], broken = by(); broken["bybit linear"] = { retCode: 10006, retMsg: "Too many visits" }; delete broken["binance linear mark"];
  const left = parseExtraVenuesV1(broken, errors);
  eq([left.map(x => [x.venue, x.rate8h === null]), errors], [[["Binance", true], ["Binance inverse", false], ["Bybit inverse", false]], ["bybit linear: Bybit 10006 Too many visits"]]);
  eq(parseExtraVenuesV1({}), []);
  // База новой площадки: нужна, пока в строке недельной давности её нет.
  const now = Date.parse("2026-12-22T09:00:00Z"), h = (hours, raw, price = 45000) => ({ t: new Date(now - hours * HOUR).toISOString(), price, raw });
  const hist = [h(200, { oi_btc_by_venue: { Deribit: 1 } }), h(168.2, { oi_btc_by_venue: { Deribit: 1, OKX: 2 } }), h(1, { oi_btc_by_venue: { Deribit: 1, OKX: 2 } })];
  eq([venuesWithoutBaseV1(hist, ["OKX", "Binance"], now), venuesWithoutBaseV1([h(1, { oi_btc_by_venue: {} })], ["Binance"], now), venuesWithoutBaseV1(null, ["Binance"], now)], [["Binance"], [], []], "без строки недельной давности достраивать нечего");
  const points = hoursAgo => hoursAgo.map(x => ({ t: now - x * HOUR, btc: 100 + x }));
  const filled = backfillVenueOiV1([...hist, h(2, { oi_by_venue: { OKX: 1 } }), { t: "мусор" }], { Binance: points([201, 170, 169, 1.5, .5]), "Bybit inverse": [{ t: now - 169 * HOUR, usd: 9e6 }] });
  eq(filled.map(x => x.raw?.oi_btc_by_venue ?? null), [{ Deribit: 1, Binance: 301 }, { Deribit: 1, OKX: 2, Binance: 269, "Bybit inverse": 200 }, { Deribit: 1, OKX: 2, Binance: 101.5 }, null, null], "берётся последняя точка до строки; доллары — по цене строки");
  eq([backfillVenueOiV1(hist, { Binance: points([172.3]) })[1].raw.oi_btc_by_venue.Binance, hist[1].raw.oi_btc_by_venue.Binance], [undefined, undefined], "точка старше трёх часов не берётся; вход не меняется");
  eq(backfillVenueOiV1(filled, { Binance: points([170]) })[1].raw.oi_btc_by_venue.Binance, 269, "своё значение строки не переписывается");
  const parse = { "Binance": [{ timestamp: 5, sumOpenInterest: "7", sumOpenInterestValue: "9" }], "Binance inverse": [{ timestamp: 5, sumOpenInterest: "7", sumOpenInterestValue: "9" }], "Bybit": { retCode: 0, result: { list: [{ timestamp: "5", openInterest: "14", singleOpenInterest: "7" }] } }, "Bybit inverse": { retCode: 0, result: { list: [{ timestamp: "5", openInterest: "14" }] } } };
  eq(EXTRA_OI_VENUES.map(v => OI_HISTORY_REQUESTS[v][1](parse[v])), [[{ t: 5, btc: 7 }], [{ t: 5, btc: 9 }], [{ t: 5, btc: 7 }], [{ t: 5, usd: 7 }]]);
  ok(/Binance/.test(DERIVATIVES_SOURCE) && /Bybit/.test(DERIVATIVES_SOURCE));
}
// ---------- Качество данных: запас, который не читают; сутки перекладки; причины словами ----------
{
  const saved = { cm: collectorDatasets.coinmetrics, s: { ...collectorSourceStates } }, day0 = Date.parse("2026-01-01T00:00:00Z"), rows = Array.from({ length: 200 }, (_, i) => ({ t: day0 + i * DAY, v: 1 + i }));
  const run = (cmState, drop, reserve = { state: "partial" }) => {
    collectorDatasets.coinmetrics = { data: Object.fromEntries(["CapMVRVCur", "AdrActCnt", "TxCnt", "IssTotUSD", "FeeTotNtv"].filter(k => k !== drop).map(k => [k, rows])) };
    collectorSourceStates.coinmetrics = { state: cmState }; collectorSourceStates.blockchain_onchain = { ...reserve };
    return [markIdleReserveV1(), collectorSourceStates.blockchain_onchain.decision_relevant ?? null];
  };
  try {
    eq([run("ok", null), run("ok", null, { state: "fail" }), run("ok", null, { state: "ok" }), run("stale", null), run("ok", "FeeTotNtv"), run("ok", "CapMVRVCur")], [[true, false], [true, false], [false, null], [false, null], [false, null], [false, null]], "запас не понижает качество, только пока основной жив и все его ряды на месте");
  } finally { collectorDatasets.coinmetrics = saved.cm; for (const k of Object.keys(collectorSourceStates)) delete collectorSourceStates[k]; Object.assign(collectorSourceStates, saved.s); }
  const sum = { days: ["2026-12-12", "2026-12-14", "2026-12-15", "2026-12-18", "2026-12-21"].map(day => ({ day })) }, last = Date.parse("2026-12-21T00:00:00Z");
  eq([migrationDaysInFlowLegV1(sum, last), migrationDaysInFlowLegV1(sum, last + 7 * DAY), migrationDaysInFlowLegV1(null, last), migrationDaysInFlowLegV1(sum, null)], [["2026-12-15", "2026-12-18", "2026-12-21"], [], [], []], "семь суток недельной ноги, включая последние");
  const reasons = qualityReasonsV1({ sources: { etf: { state: "partial" }, fred_DGS2: { state: "stale" }, blockchain_onchain: { state: "fail", decision_relevant: false }, market: { state: "ok" } }, revisionAlerts: [{ source: "derivatives", quality_impact: "degraded" }, { source: "etf", quality_impact: "audit" }], migrationDays: ["2026-12-21"] });
  eq(reasons.map(x => x.text), ["перекладка монет между кошельками бирж (21.12) лежит в недельном потоке «Биржевого предложения»", "не полностью свежи: потоки ETF, FRED DGS2", "поставщик переписал данные или сменил их формат: деривативы"]);
  eq([optionalFieldProblemsV1("quality_reasons", reasons), qualityReasonsV1()], [[], []]);
}
// ---------- Причина смены пола — окно MVRV, которое пересекло порог ----------
{
  const cause = (from, to, inputs, diff) => targetChangeCauseV1({ kind: "overlay", overlaysFrom: from, overlaysTo: to, tickDiff: { families: [], detectors: [], ...diff }, decision: { inputs } }).text, C = ["capitulation_floor"], R = ["recovery_floor"], two = (p, d, extra = {}) => ({ mvrv_percentile: p, mvrv_percentile_deep: d, deep_window_used: true, ...extra });
  // 11.12.2026: журнал назвал окно четырёх лет (2,7 → 2,4), а порог 10 пересекла вся история.
  eq(cause([], C, two(2.4, 9.8), { mvrv_percentile: { from: 2.7, to: 2.4 }, mvrv_percentile_deep: { from: 10.3, to: 9.8 } }), "пол капитуляции включён: перцентиль MVRV по всей истории 10,3 → 9,8 (порог 10)");
  // Снятие — на третьем фиксе подряд: порог пересечён раньше, названо окно выше порога.
  eq(cause(C, [], two(2.7, 11.2, { capitulation_floor: { need: 3 } }), { mvrv_percentile: { from: 2.6, to: 2.7 }, mvrv_percentile_deep: { from: 10.8, to: 11.2 } }), "пол капитуляции снят: перцентиль MVRV по всей истории 10,8 → 11,2 — выше порога 10 третий фикс подряд");
  eq(cause(C, [], two(2.7, 11.2, { capitulation_floor: { need: 3 } }), {}), "пол капитуляции снят: перцентиль MVRV по всей истории 11,2 — выше порога 10 третий фикс подряд", "перцентиль не менялся — одно число");
  eq(cause(C, [], { mvrv_percentile: 12, deep_window_used: false, capitulation_floor: { need: 3 } }, { mvrv_percentile: { from: 9, to: 12 } }), "пол капитуляции снят: перцентиль MVRV 9 → 12 — выше порога 10 третий фикс подряд", "одно окно — без подписи окна");
  eq(cause([], C, two(8, 9), {}), "пол капитуляции включён: перцентиль MVRV за 4 года 8, перцентиль MVRV по всей истории 9 (порог 10)");
  eq(cause(R, [], two(24, 26), { mvrv_percentile_deep: { from: 24, to: 26 } }), "пол восстановления снят: перцентиль MVRV по всей истории 24 → 26 — не ниже порога 25");
  // Семьи-подтверждения главнее; у решения прежнего набора текст прежний.
  eq(cause(R, [], two(24, 26), { families: [{ block: "demand", family: "etf", id: "etf_regime", name: "x", from: 0, to: -1 }] }), "пол восстановления снят: потоки спотовых ETF 0 → −1");
  eq(cause([], C, { mvrv_percentile: 9 }, { mvrv_percentile: { from: 12, to: 9 } }), "пол капитуляции включён: перцентиль MVRV 12 → 9");
}
console.log(`Release 2.17.0 tests OK: ${checks} checks — implied distribution, trail, risk, floor exit, events, Binance and Bybit, data quality, floor cause`);

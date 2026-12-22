// Выпуск 2.16.0: чистые функции новых слоёв данных сборщика — сверка дневных свечей (П5), OI в монетах в
// строках истории (П4). Правила набора v3 (подтверждение аварии, выход пола капитуляции, порог OI) проверяет
// policy-v3-candidate-test, проводку в сборщике — collector-e2e-test. Подключается из unit-test.mjs.
import "./isolated-state.mjs";
import assert from "node:assert/strict";
import { reconcileDailyClosesV1, parseKrakenOhlc, validateCandleRefs, dailyCloseRepairWarning, withOiInCoinsV3, DAILY_CLOSE_TOLERANCE, buildDataWarningsV1,
  parseIssuerHoldings, issuerFlowDaysV1, etfIssuerCheckV1, etfIssuerWarningV1, issuerReserveSeriesV1, ETF_ISSUER_FUNDS, ETF_ISSUER_LEG, ETF_ISSUER_TOLERANCE_BTC, ETF_LEG_NAMES, cftcBranchV3 } from "./fetch-snapshot.mjs";

const DAY = 86_400_000, d = s => Date.parse(`${s}T00:00:00Z`);
let checks = 0;
const eq = (a, b, msg = "") => { checks++; assert.deepEqual(a, b, msg); };
const ok = (x, msg = "") => { checks++; assert.ok(x, msg); };

// ---------- П5. Сверка дневных свечей Coinbase с Bitstamp и Kraken ----------
{
  eq(DAILY_CLOSE_TOLERANCE, 0.005, "порог расхождения — 0,5 %");
  const now = Date.parse("2026-12-05T02:39:38Z");
  // 13.11.2026: испорченная свеча Coinbase (close = low = 64 113,26 $), Bitstamp 68 225,90, Kraken 68 235,90.
  const price = [
    { t: d("2026-11-12"), v: 68000 }, { t: d("2026-11-13"), v: 64113.26 }, { t: d("2026-11-14"), v: 69000 },
    { t: d("2026-12-04"), v: 45442.63 }, { t: d("2026-12-05"), v: 43669.59 },
  ];
  const refs = {
    bitstamp: [{ t: d("2026-11-12"), v: 68010 }, { t: d("2026-11-13"), v: 68225.9 }, { t: d("2026-11-14"), v: 69300 }, { t: d("2026-12-04"), v: 45413.76 }, { t: d("2026-12-05"), v: 40000 }],
    kraken: [{ t: d("2026-11-13"), v: 68235.9 }, { t: d("2026-11-14"), v: 69400 }, { t: d("2026-12-04"), v: 45432.7 }],
  };
  const input = JSON.stringify(price), r = reconcileDailyClosesV1(price, refs, now);
  eq(JSON.stringify(price), input, "вход не мутируется");
  eq(r.series.map(p => p.v), [68000, 68225.9, 69300, 45442.63, 43669.59], "13.11 — медиана трёх площадок; 14.11 (+0,58 % к медиане Bitstamp и Kraken) — тоже; открытые сутки не трогаются");
  eq(r.repaired.map(x => x.day), ["2026-11-13", "2026-11-14"]);
  eq(r.repaired[0], { day: "2026-11-13", from: 64113.26, to: 68225.9, bitstamp: 68225.9, kraken: 68235.9 });
  // Граница: ровно 0,5 % — не восстанавливается; чуть больше — да.
  const edge = v => reconcileDailyClosesV1([{ t: d("2026-11-20"), v }], { bitstamp: [{ t: d("2026-11-20"), v: 100000 }] }, now);
  eq(edge(100500).repaired.length, 0, "ровно 0,5 % — в допуске");
  eq(edge(99500).repaired.length, 0);
  eq(edge(100501).series[0].v, 100250.5, "с одной площадкой сверки — среднее двух");
  // Свеча Bitstamp/Kraken из будущего или за незакрытые сутки не принимается.
  const future = reconcileDailyClosesV1([{ t: d("2026-12-04"), v: 45442.63 }], { bitstamp: [{ t: d("2026-12-04"), v: 40000 }] }, Date.parse("2026-12-04T23:00:00Z"));
  eq(future.repaired.length, 0, "сутки 04.12 ещё открыты — их свеча сверке не годится");
  eq(reconcileDailyClosesV1([{ t: d("2026-11-13"), v: 64113.26 }], { bitstamp: [{ t: d("2026-11-13"), v: 68225.9 }] }, d("2026-11-13") + DAY - 1).repaired.length, 0, "свеча не закрыта на момент сбора");
  // Нет данных сверки — ряд как есть; мусор в рядах сверки отбрасывается.
  eq(reconcileDailyClosesV1(price, null, now).series, price.map(p => ({ t: p.t, v: p.v })));
  eq(reconcileDailyClosesV1(price, { bitstamp: [null, { t: "x", v: 1 }, { t: d("2026-11-13"), v: -5 }, { t: d("2026-11-13"), v: "68225.9" }] }, now).repaired.length, 1, "строка из числа в строке читается, мусор — нет");
  // Kraken OHLC: [time, open, high, low, close, vwap, volume, count], ключ пары — любой, кроме "last".
  eq(parseKrakenOhlc({ error: [], result: { XXBTZUSD: [[1763078400, "1", "2", "0.5", "68235.9", "1", "10", 5], [1763164800, "1", "2", "0.5", "бред", "1", "1", 1]], last: 1763164800 } }), [{ t: d("2025-11-14"), v: 68235.9 }]);
  eq(parseKrakenOhlc(null), []);
  ok(validateCandleRefs({ bitstamp: Array.from({ length: 300 }, (_, i) => ({ t: d("2025-01-01") + i * DAY, v: 90000 })) }), "300 закрытий Bitstamp — годный пакет");
  ok(!validateCandleRefs({ bitstamp: Array.from({ length: 299 }, (_, i) => ({ t: d("2025-01-01") + i * DAY, v: 90000 })) }), "короче 300 — нет");
  ok(!validateCandleRefs({ bitstamp: [...Array.from({ length: 300 }, (_, i) => ({ t: d("2025-01-01") + i * DAY, v: 90000 })), { t: 0, v: 5 }] }), "цена вне полосы — пакет негоден");
  // Предупреждение данных: окно 400 суток, три последних дня, контракт data_warnings.
  const w = dailyCloseRepairWarning(r.repaired, now);
  eq([w.source, w.code, w.value, w.threshold], ["market", "daily_close_repaired", 2, 0.5]);
  eq(w.text, "Дневная свеча Coinbase расходится с Bitstamp и Kraken больше чем на 0,5 % — взята медиана площадок: 13.11.2026 (64 113 → 68 226 $), 14.11.2026 (69 000 → 69 300 $)");
  eq(dailyCloseRepairWarning([{ day: "2024-01-01", from: 1, to: 2 }], now), null, "старше 400 суток — без предупреждения");
  const many = Array.from({ length: 5 }, (_, i) => ({ day: `2026-11-0${i + 1}`, from: 70000, to: 71000 }));
  ok(dailyCloseRepairWarning(many, now).text.endsWith("и ещё 2"), "называются три последних дня и счёт остальных");
  const warnings = buildDataWarningsV1({ closeRepairs: r.repaired, now });
  eq(warnings.map(x => x.code), ["daily_close_repaired"], "предупреждение доезжает до data_warnings");
}

// ---------- П4. Строки истории прежней формы — в монетах ----------
{
  const row = { t: "2026-11-28T00:00:00.000Z", price: 50000, raw: { oi_by_venue: { Deribit: 931086210, Hyperliquid: 2118489835.08, OKX: "x", "Kraken Futures PF": -1 } } };
  const out = withOiInCoinsV3(row);
  eq(out.raw.oi_btc_by_venue, { Deribit: 18621.7, Hyperliquid: 42369.8 }, "доллары / цена строки, до 0,1 BTC; мусор и отрицательные отброшены");
  eq(out.raw.oi_by_venue, row.raw.oi_by_venue, "долларовый OI в строке остаётся");
  ok(!("oi_btc_by_venue" in row.raw), "вход не мутируется");
  const fresh = { ...row, raw: { oi_by_venue: { Deribit: 1 }, oi_btc_by_venue: { Deribit: 20814.1 } } };
  ok(withOiInCoinsV3(fresh) === fresh, "строка новой формы не пересчитывается");
  for (const bad of [{ ...row, price: null }, { ...row, price: 0 }, { t: row.t, price: 50000 }, null, { ...row, raw: { oi_by_venue: { OKX: "x" } } }]) ok(withOiInCoinsV3(bad) === bad, `без цены или OI строка остаётся как есть: ${JSON.stringify(bad)?.slice(0, 60)}`);
}


// ---------- П6. Нога «Эмитенты»: запасы фондов в BTC ----------
{
  eq(ETF_LEG_NAMES, ["The Block", "The Block (tbstat)", "SosoValue", ETF_ISSUER_LEG], "четвёртая нога — эмитенты");
  eq(ETF_ISSUER_FUNDS, { IBIT: 0, FBTC: 0, BITB: 0, GBTC: 1, BTC: 1, ARKB: 1, HODL: 1 }, "семь фондов; GBTC, BTC, ARKB, HODL публикуют запас на T+1");
  const now = Date.parse("2026-12-05T02:39:38Z"), sec = s => d(s) / 1000 + 3600;
  eq(parseIssuerHoldings([[sec("2026-12-02"), 728740.64], [sec("2026-12-03") - 3000, 1], [sec("2026-12-03"), 720683.53], ["x", 5], [sec("2026-12-04"), -1], [Math.floor(Date.now() / 1000) + 2 * 86400, 700000], null]),
    [{ t: d("2026-12-02"), v: 728740.64 }, { t: d("2026-12-03"), v: 720683.53 }], "день UTC, последняя запись за день; отрицательное, мусор и будущее — вон");
  eq(parseIssuerHoldings({}), []);
  // Синтетика: потоки 01–03.12 (пн 30.11 … чт 03.12); у фондов T+1 запас на дату следующего торгового дня.
  const days = ["2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
  const flow = { "2026-11-30": -100, "2026-12-01": -50, "2026-12-02": 70, "2026-12-03": -150 }; // на фонд, BTC
  const fund = shift => { let h = 10000; return days.map((day, i) => { const flowDay = shift ? days[i - 1] : day; h += flow[flowDay] ?? 0; return { t: d(day), v: h }; }).filter(p => shift || p.t < d("2026-12-04")); };
  const funds = Object.fromEntries(Object.entries(ETF_ISSUER_FUNDS).map(([name, shift]) => [name, fund(shift)]));
  funds.HODL = funds.HODL.slice(0, -1); // HODL ещё не отчитался за 03.12
  const flows = issuerFlowDaysV1(funds);
  eq(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"].map(day => [flows.get(day)?.btc, flows.get(day)?.n, flows.get(day)?.complete]), [[-700, 7, true], [-350, 7, true], [490, 7, true], [-900, 6, false]], "поток дня — по дате потока; день полон, когда отчитались все семь");
  ok(![...flows.keys()].some(day => [0, 6].includes(new Date(d(day)).getUTCDay())), "выходных дней потока нет");
  // Сверка: канон в долларах всех фондов → BTC по закрытию дня; последний полный общий день.
  const price = days.map(day => ({ t: d(day), v: 50000 }));
  const canon = [{ t: d("2026-12-01"), v: -350 * 50000 - 200 * 50000 }, { t: d("2026-12-02"), v: 490 * 50000 + 100 * 50000 }, { t: d("2026-12-03"), v: -1e9 }];
  eq(etfIssuerCheckV1({ canon, funds, price, now }), { day: "2026-12-02", canon_btc: 590, issuer_btc: 490, diff_btc: 100, tolerance_btc: 1500, ok: true }, "03.12 неполон у эмитентов — сверяется 02.12");
  const off = etfIssuerCheckV1({ canon: [{ t: d("2026-12-02"), v: (490 + 2000) * 50000 }], funds, price, now });
  eq([off.ok, off.diff_btc, off.tolerance_btc], [false, 2000, 1500], "разница больше допуска");
  const big = etfIssuerCheckV1({ canon: [{ t: d("2026-12-02"), v: 10000 * 50000 }], funds, price, now });
  eq([big.tolerance_btc, big.ok], [2500, false], "в большой день допуск — 25 % потока канона");
  eq(etfIssuerCheckV1({ canon, funds, price, now: d("2026-12-13") }), null, "сверка старше 10 суток не публикуется");
  eq(etfIssuerCheckV1({ canon, funds: {}, price, now }), null);
  eq(etfIssuerCheckV1({ canon, funds, price: [], now }), null, "без цены закрытия сверки нет");
  eq(etfIssuerWarningV1(off), { source: "etf", code: "etf_issuer_mismatch", value: 2000, threshold: 1500, text: "Потоки ETF за 02.12 расходятся с запасами эмитентов: канон +2 490 BTC, эмитенты +490 BTC (семь фондов) — разница больше допуска", affects: ["etf_regime", "etf_20d"] });
  eq(etfIssuerWarningV1({ ...off, ok: true }), null);
  eq(buildDataWarningsV1({ etfIssuerCheck: off, now }).map(x => x.code), ["etf_issuer_mismatch"], "расхождение доезжает до data_warnings");
  ok(ETF_ISSUER_TOLERANCE_BTC === 1500);
  // Резерв третьей ступени: полные дни × закрытие дня, доллары; незакрытые сутки цены не берутся.
  eq(issuerReserveSeriesV1(funds, price, now), [{ t: d("2026-11-30"), v: -700 * 50000 }, { t: d("2026-12-01"), v: -350 * 50000 }, { t: d("2026-12-02"), v: 490 * 50000 }]);
  eq(issuerReserveSeriesV1(funds, price, d("2026-12-02") + 12 * 3_600_000).map(p => p.t), [d("2026-11-30"), d("2026-12-01")], "закрытие 02.12 ещё не наступило");
}


// ---------- П7. Ветка балла −1 семьи CFTC ----------
{
  // Отчёт на 01.12.2026: управляющие 5,86 % OI (−3 п.п. за 4 недели), фонды с плечом нетто-шорт 5,28 % (сворачивались).
  const row = (assetNet, levShort) => ({ oi: 1000, assetLong: 500 + assetNet * 5, assetShort: 500 - assetNet * 5, levLong: 500 - levShort * 5, levShort: 500 + levShort * 5 });
  const cot = (from, to) => [row(...from), row(0, 0), row(0, 0), row(0, 0), row(...to)];
  eq(cftcBranchV3(cot([8.9, 20], [5.9, 5.3]), -6.6e9).branch, "managers", "управляющие сократили нетто-лонг, ETF в оттоке — своя ветка");
  eq(cftcBranchV3(cot([5, 2], [5, 6]), 5e8).branch, "basis", "шорты фондов с плечом +4 п.п. при притоке в ETF — basis trade");
  eq(cftcBranchV3(cot([8.9, 2], [5.9, 6]), 5e8).branch, "basis", "обе причины — подпись basis trade, как у секции (её ветка первая)");
  eq(cftcBranchV3(cot([5, 2], [5, 6]), -1e8), null, "рост шортов при оттоке из ETF — не basis trade и не управляющие");
  eq(cftcBranchV3(cot([5, 2], [4, 2]), 5e8), null, "−1 п.п. у управляющих — в пределах шума");
  eq(cftcBranchV3(cot([5, 2], [3.5, 2]), 5e8), null, "−1,5 п.п. — ещё не ветка управляющих (порог секции — −2)");
  eq(cftcBranchV3(cot([5, 2], [2.9, 2]), 5e8).branch, "managers", "−2,1 п.п. — ветка управляющих");
  eq(cftcBranchV3([row(5, 2)], 5e8), null, "меньше пяти отчётов — ветки нет");
}

console.log(`Release 2.16.0 data-layer tests OK: ${checks} checks — daily close reconciliation, OI in coins, ETF issuer leg, CFTC branch label`);

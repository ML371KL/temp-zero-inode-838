/*
 * ЧТО БЫВАЛО ДАЛЬШЕ — неизменяемая справка по баллу рынка: решение её не читает, страница показывает как есть. Собрана
 * scripts/score-history-build.mjs, правила — ревизия 4. На истории, по которой правила и калибровались; отдельных эпизодов мало.
 * improving — балл ниже нуля, но лучше, чем 28 дней назад (среднее за неделю): fell — снова пошёл вниз, crossed — поднялся выше нуля.
 * levels — в каком проценте дней цена через 90 дней была выше; above < балл ≤ upto.
 */
export const SCORE_REFERENCE_V1=Object.freeze({
 computed_at: "2026-12-31",
 since: "2018-05-08",
 horizon_days: 90,
 improving: {
  total: 25,
  fell: 18,
  crossed: 7,
  smooth_days: 7,
  lag_days: 28,
  hold_days: 7,
  up_pct: 48
 },
 levels: [
  {
   above: 20,
   upto: null,
   days: 267,
   up: 66,
   episodes: 6
  },
  {
   above: 0,
   upto: 20,
   days: 966,
   up: 61,
   episodes: 5
  },
  {
   above: -20,
   upto: 0,
   days: 1086,
   up: 54,
   episodes: 7
  },
  {
   above: -30,
   upto: -20,
   days: 364,
   up: 56,
   episodes: 7
  },
  {
   above: null,
   upto: -30,
   days: 357,
   up: 33,
   episodes: 9
  }
 ],
 all: 55
});

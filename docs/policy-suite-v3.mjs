/*
 * BTC decision suite v3 — боевой набор правил с выпуска 2.15.0.
 *
 * Набор ничего не считает сам. Он называет, чем принимается боевое решение:
 *   - баллы семей и блоков — запертые разделы модели v1 (docs/model-policy-v1.mjs, locked_sections);
 *   - режим, полы и доля — движок docs/policy-v3-candidate.mjs (суточный фикс, хешрейт по 30-дневным
 *     средним, «дёшево» по согласию двух окон MVRV, тренд по закрытому дню, пол восстановления 40/60/80,
 *     без потолка эйфории и «Дистрибуции»); с ревизии 2 набора (движок ревизии 3) — авария по разбросу
 *     площадок только с подтверждением, выход пола капитуляции по трём фиксам, OI в монетах;
 *   - исполнение — docs/execution-policy-v1.mjs.
 *
 * Прежний набор btc-decision-suite-v1 не изменён и продолжает считаться: он даёт баллы семей и
 * ведётся в мониторе отдельной линией. Любая правка движка или этого файла меняет contract_sha256.
 * Правило, меняющее цель при тех же входах, вводится только записью решения владельца: ревизией этого
 * набора (ревизия 2 — 05.12.2026) либо новым набором. Хэш прежней ревизии остаётся известным
 * (superseded_revisions): её решения лежат в журнале и в снимке, с которого стартует выпуск.
 */

import { POLICY_V3_CANDIDATE, allocationDecisionV3, blockScoresV1Port, capitulationFloorStepV3, dailyHysteresisStepV3, fixClockV3, integrityConfirmStepV3, integrityPartsV3, macroShockStateV1Port, mvrvDeepPercentileV3, recoveryStateV1Port, scoreExchangeSupplyV3, scoreNetworkV3, scoreOiQualityV3, scoreTrendV3, scoreValuationV3, strategicCandidateV1Port, strategicCriticalV1Port } from "./policy-v3-candidate.mjs";
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
import { EXECUTION_POLICY_V1 } from "./execution-policy-v1.mjs";

const deepFreeze=value=>{if(value&&typeof value==="object"&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))deepFreeze(child);}return value;};

// Запись решения (POLICY.md: смена правила требует письменной записи и явного согласия владельца).
export const POLICY_SUITE_V3_DECISION_RECORD=deepFreeze({
  approved_by:"owner",
  approved_at:"2026-11-20",
  objective:"Убрать из боевого решения измерительные артефакты v1: счёт гистерезиса в снимках при дневных данных, переключение полов на одном снимке, пороги «дёшево» по одному скользящему окну.",
  basis:"Аудит 2026-11-20. Порог пола капитуляции v1 (10-й перцентиль MVRV за четыре года) вырос с 0,95 в январе 2026 до 1,20 в ноябре: из окна вышло дно 2022 года. Все прежние срабатывания пола приходились на MVRV 0,77–0,98; 2026-11-19 он включился при 1,18. За 124 суток форварда 9 смен цели из 20 — включение и выключение полов.",
  what_is_installed:"Кандидат v3 ревизии 2 как объявлен 2026-10-10 и пересмотрен 2026-11-09. Ничего сверх него.",
  waived_criteria:[
    {criterion:"shadow_days >= 180",state_at_decision:"37 суток",reason:"Дефекты v1 логические и видны без статистики. Разброс разницы «политика минус постоянная доля» за 124 суток на реконструкции — от −14,7 до +16,0 п.п. (5-й и 95-й перцентили): форвард такой длины версии не различает."},
  ],
  not_installed:[
    "зазор пола капитуляции (вход на 10-м перцентиле, выход на 15–20-м): в кандидате его нет, в тени правило не жило",
    "удержание пола восстановления после ухода якоря оценки: проверено 2026-10-10, на истории без результата; ведётся линией v1_floor_handoff",
  ],
  expectation:"На истории кандидат не обгоняет правила v1: на одних часах отдаёт около 2 п.п. годовых и берёт просадку мельче на 5–6 п.п. Ожидаемый эффект — меньше смен цели без экономической причины, а не рост доходности.",
  review:"Прежний набор ведётся линией policy_v1_frozen; результат боевой линии сравнивается с ней, с «тремя средними» и с постоянной долей.",
});

// Ревизия 2 набора (выпуск 2.16.0). Запись решения — по POLICY.md: цель, основание, что меняется и
// что нет, ожидание и как проверяется. Числа — в changes движка ревизии 3 (docs/policy-v3-candidate.mjs).
export const POLICY_SUITE_V3_REVISION_2_RECORD=deepFreeze({
  revision:2,
  approved_by:"owner",
  approved_at:"2026-12-05",
  objective:"Убрать из боевого решения два эффекта исполнения и одну ошибку измерения, найденные разбором 05.12.2026: аварийный режим по одному снимку с разбросом цен площадок, пол капитуляции, который снимается первым же отскоком, и открытый интерес в долларах.",
  basis:"Разбор 05.12.2026 (audit-838-2026-12-05, разделы 6.2–6.4 и 8). 04.12.2026 в 23:09 UTC разброс площадок на одном снимке (USD 497 б.п., USDT 264 б.п., депега нет) включил аварийный режим и обнулил цель на минимуме обвала; через 15 минут режим снят. Пол капитуляции без зазора в 2018–19 и 2022–23 годах включался и снимался 18 раз за 134 дня пола, а панель исполняет повышение траншами, понижение сразу. OI линейных площадок в долларах — монеты × цена: 03–05.12 позиции в монетах выросли на 23 %, панель писала «OI стабилен».",
  what_changes:[
    "integrity_dispersion_confirmed: разброс площадок без депега включает аварийный режим на втором снимке сборщика подряд (не раньше чем через 10 минут после первого); на первом — «наблюдение, ждёт подтверждения», решение не меняется; депег — сразу; выход — как был",
    "capitulation_floor_exit: пол капитуляции снимается на третьем фиксе подряд без «дёшево»; фикс с «дёшево» и пропущенные сутки обнуляют счёт; включение — как было",
    "oi_in_coins: семья «цена × OI» (тактика) и суточный сброс OI считают изменение открытого интереса в монетах; пороги прежние; на цель не влияет",
  ],
  unchanged:"Лестница, баллы и пороги всех семей, полосы блоков, дерево гейтов, суточный фикс, пол восстановления, порог «дёшево», условие целостности рынка (замок market_integrity_v1), исполнение. Запертые секции модели v1 не тронуты; линия policy_v1_frozen и линии атрибуции v1_* считаются по правилам v1.",
  expectation:"Меньше смен цели без экономической причины: аварийный режим остаётся на депег и устойчивый разброс, пол капитуляции переживает отскок на 7–8 % у порога. На истории выход по трём фиксам не хуже и не лучше прежнего правила в пределах шума двух циклов (числа — changes[capitulation_floor_exit].numbers движка); довод — исполнимость при исполнении траншами.",
  review:"Форвард: аварийные эпизоды и «ожидания подтверждения» видны в журнале решений (decision.inputs.integrity) и в журнале смен цели; дни пола капитуляции и его снятия — в журнале смен цели; монитор сравнивает боевую линию с policy_v1_frozen, «тремя средними» и постоянной долей, как и раньше.",
});

export const POLICY_SUITE_V3=Object.freeze({
  id:"btc-decision-suite-v3",
  version:3,
  revision:POLICY_SUITE_V3_REVISION_2_RECORD.revision,
  revised_at:POLICY_SUITE_V3_REVISION_2_RECORD.approved_at,
  status:"live",
  approved_at:POLICY_SUITE_V3_DECISION_RECORD.approved_at,
  historical_recalibration:"disabled",
  supersedes:"btc-decision-suite-v1",
  decision_engine_id:POLICY_V3_CANDIDATE.id,
  decision_engine_revision:POLICY_V3_CANDIDATE.revision,
  // SHA-256 текста docs/policy-v3-candidate.mjs (переводы строк LF). Сверяется замок-тестом: движок
  // целиком, включая неэкспортируемый шаг линии, входит в обязательство набора.
  engine_module_sha256:"ae798b38687df30eabcd4c2aa5872f4216d9c8df932630d8bee6ee8a0075eaac",
  model_policy_id:MODEL_POLICY_V1.id,
  execution_policy_id:EXECUTION_POLICY_V1.id,
  contract_sha256:"ba35a89352b7e2d903b9c0cdc89c9fa2534fe077b325502e1682a2c93824fb28",
  // Прежние ревизии набора: их решения лежат в журнале и в снимке, с которого стартует выпуск. Правило
  // доли у них то же (allocationDecisionV3 от режима, ступени пола и пола капитуляции), поэтому запись
  // прежней ревизии воспроизводится нынешним кодом; принимается она только как стартовый снимок выпуска.
  superseded_revisions:Object.freeze([
    Object.freeze({revision:1,approved_at:"2026-11-20",engine_revision:2,engine_module_sha256:"8a3f1aec058428a65065fff7b59bd2637c788bbf1cdc1434623040ac71ddd3c0",contract_sha256:"8bee895487aece7561e2aa347f205b36b3800bf13fa82987b6ea29b084e422ab",last_commit:"ed5784d45c86b19109f65f77622fe93687545e1f"}),
  ]),
});

const source=fn=>fn.toString().replace(/\r\n/g,"\n");

export function policySuiteContractV3(){
  const{id,version,revision,supersedes,decision_engine_id,decision_engine_revision,engine_module_sha256,superseded_revisions}=POLICY_SUITE_V3;
  return{
    suite:{id,version,revision,supersedes,decision_engine_id,decision_engine_revision,engine_module_sha256,superseded_revisions},
    engine:POLICY_V3_CANDIDATE,
    engine_code:{
      allocationDecisionV3:source(allocationDecisionV3),
      dailyHysteresisStepV3:source(dailyHysteresisStepV3),
      fixClockV3:source(fixClockV3),
      scoreValuationV3:source(scoreValuationV3),
      mvrvDeepPercentileV3:source(mvrvDeepPercentileV3),
      scoreTrendV3:source(scoreTrendV3),
      scoreNetworkV3:source(scoreNetworkV3),
      scoreExchangeSupplyV3:source(scoreExchangeSupplyV3),
      strategicCandidateV1Port:source(strategicCandidateV1Port),
      strategicCriticalV1Port:source(strategicCriticalV1Port),
      blockScoresV1Port:source(blockScoresV1Port),
      recoveryStateV1Port:source(recoveryStateV1Port),
      macroShockStateV1Port:source(macroShockStateV1Port),
      capitulationFloorStepV3:source(capitulationFloorStepV3),
      integrityPartsV3:source(integrityPartsV3),
      integrityConfirmStepV3:source(integrityConfirmStepV3),
      scoreOiQualityV3:source(scoreOiQualityV3),
    },
    model:MODEL_POLICY_V1,
    execution:EXECUTION_POLICY_V1,
    decision_record:POLICY_SUITE_V3_DECISION_RECORD,
    revision_records:[POLICY_SUITE_V3_REVISION_2_RECORD],
  };
}

export function policySuiteMetadataV3(){return{...POLICY_SUITE_V3};}

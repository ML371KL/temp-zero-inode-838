/*
 * ИИ-РАЗБОР: промпт из снимка и потоковый ответ прямо из OpenRouter. Грузится отдельным модулем: странице он не нужен, пока
 * его не открыли. Слой правил в промпте обязателен: без него модель придумывала бы свою долю и спорила с панелью (аудит
 * 21.07.2026). Правила — боевого набора v3; live_inputs — то, что правило читает на этом прогоне; из уровней цены уходят только
 * пороги, которые читает правило.
 */
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
import { POLICY_SUITE_V3 } from "./policy-suite-v3.mjs";
import { V3, FL, FIXR, VAL, CAP, RB, HY, NB, fin, legacy, liveIn, blockRows, changeLog, detView, outlookOf, executionSentence, ruDate, num } from "./view.mjs";
import { esc } from "./charts.mjs";

const arr=x=>Array.isArray(x)?x:[],objs=x=>arr(x).filter(o=>o&&typeof o==="object"),p2=x=>String(x).padStart(2,"0"),gatePct=VAL.expensive_min_percentile;
export const RULE_LEVELS=["capitulation_floor","recovery_anchor","valuation_gate"];
const aiLevels=S=>{const v=S.valuation_levels;return v&&typeof v==="object"&&Array.isArray(v.levels)&&!legacy(S)?{...v,levels:v.levels.filter(l=>l&&RULE_LEVELS.includes(l.key))}:v??null};
export function aiPolicy(S){
  const mon=S.monitoring||{},D=S.decision||{},old=legacy(S),REC=VAL.recovery_anchor_below_percentile,CH=VAL.cheap_max_percentile,ref=S.reference_v1?.decision;
  return{id:D.policy_id??null,status:`боевой набор правил v3, утверждён ${POLICY_SUITE_V3.approved_at}; историческая перекалибровка отключена${old?"; ЭТОТ снимок ещё принят прежним набором v1: режим по снимкам (понижение — 2 снимка, повышение — 48 часов), пол восстановления 80 % одним снимком, «дёшево» по одному окну четырёх лет":""}`,
    target_pct:D.target_pct??null,base_target_pct:D.base_target_pct??null,binding_overlays:D.binding_overlays??[],reason_codes:D.reason_codes??[],quality:D.quality?.status??null,ladder_pct:D.regime_targets_pct??null,decision_inputs:D.inputs??null,
    rules:{ladder:V3.ladder,block_bands:RB,daily_fix:FIXR,recovery_floor_ladder_pct:FL,capitulation_floor_pct:CAP,valuation_percentiles:{expensive_min:VAL.expensive_min_percentile,cheap_max:CH,recovery_anchor_below:REC},tactical_hysteresis:HY,
      regime_tree:"два и более неблагоприятных блока → defensive; неблагоприятен demand → deteriorating; неблагоприятен только macro или только cycle → transition; благоприятны demand и cycle либо demand и macro → constructive; благоприятны macro и cycle при нейтральном demand → unconfirmed_positive; иначе transition",
      valuation_gate:`без MVRV или при его перцентиле от ${gatePct} режим не выше transition`,
      regime_change:`среднесрочный режим, полы и цель решаются раз в сутки, на фиксе — первом снимке не раньше ${p2(FIXR.hour_utc)}:00 UTC; понижение — на этом фиксе, повышение — на втором фиксе подряд с тем же кандидатом; пропущенные сутки обнуляют счёт; emergency — на любом снимке: депег стейблкоина — сразу, разброс цен площадок без депега — на втором снимке подряд (decision.inputs.integrity)`,
      exchange_supply:"семья exchange_supply в блоке demand не голосует (ревизия 3 набора): балл публикуется и служит одним из трёх подтверждений детектора recovery; в краткосрочном гейте участвует как прежде",
      recovery_floor:`${FL.join(" / ")} % по 1 / 2 / 3 фиксам подряд с подтверждённым детектором recovery: якорь (MVRV-перцентиль ниже ${REC}) и не меньше двух из трёх баллов (trend, etf, exchange_supply) не ниже нуля; блокируется сработавшим macro_shock; снимается на фиксе, где детектор не подтверждён`,
      capitulation_floor:`${CAP} % при MVRV-перцентиле не выше ${CH}; снимается на третьем фиксе подряд без «дёшево», пропущенные сутки обнуляют счёт (decision.inputs.capitulation_floor)`,
      cheap_two_windows:"якорь recovery и пол капитуляции требуют согласия двух окон MVRV: четырёх лет (mvrv_percentile) и всей истории (mvrv_percentile_deep); цена BTC, ниже которой условие выполнено во всех окнах правила, — valuation_levels.levels[].rule_price_usd",
      no_cap:"верхнего ограничения цели по оценке нет; детектор distribution справочный — на режим и цель не влияет",
      execution:executionSentence(mon.assumptions?.tranched_execution)},
    live_inputs:liveIn(S),valuation_levels:aiLevels(S),target_changes:changeLog(S).slice(-10).map(({t,from,to,price,cause,detail})=>({t,from,to,price,cause:detail||cause})),
    forward_monitor:{started_at:mon.started_at??null,days_elapsed:mon.days_elapsed??null,target_changes:mon.target_changes??null,net_return_pct:Object.fromEntries(Object.entries(mon.performance&&typeof mon.performance==="object"?mon.performance:{}).map(([k,p])=>[k,fin(p?.net_return_pct)?Number(p.net_return_pct.toFixed(2)):null])),timing_null:mon.timing_null?.since_start??null,lines:"policy_v1 — боевая политика (правила v1 до выпуска 2.15.0, затем v3); policy_v1_frozen — прежние правила v1 после выпуска"},
    reference_v1:ref&&typeof ref==="object"?{strategic:ref.strategic??null,target_pct:ref.target_pct??null,binding_overlays:ref.binding_overlays??[],note:"прежний набор v1 считается дальше как опора; на боевую цель не влияет"}:null,
    v2_shadow:{target_pct:mon.v2_candidate?.target_pct??null,recovery_closes:mon.v2_candidate?.recovery_closes??null,note:"теневой кандидат v2; на боевую цель не влияет"}};
}
export function aiHead(){
  const REC=VAL.recovery_anchor_below_percentile,CH=VAL.cheap_max_percentile;
  return`Ты — опытный аналитик крипторынка с макро-подготовкой. Ниже — текущий снимок ключевых полей режимного дашборда Bitcoin «Монитор Bitcoin» и дневная история цели и цены. Методология панели: среднесрочный режим = макроликвидность × маржинальный спрос × цикл (вердикт задают гейты, а не среднее); краткосрочная структура = быстрый спрос × целостность рынка × волатильность; плечо и волатильность голосуют только штрафом; детекторы — нелинейные события: макрошок ограничивает среднесрочный вердикт сверху и запрещает пол восстановления, восстановление поднимает защитный/ухудшающийся до переходного и включает пол ступенями ${FL.join("/")} %; дистрибуция — справочный детектор без права на режим и цель; слом спроса, делеверидж и сквиз задают сам тактический вердикт; целостность рынка держит аварийный override. Целевая доля BTC (поле policy) задаётся боевым набором правил v3 (утверждён ${ruDate(POLICY_SUITE_V3.approved_at)}; до него решал набор v1) — лестница по среднесрочному режиму плюс полы восстановления и капитуляции; верхнего ограничения по оценке нет. Цель считает сервер, она под форвард-наблюдением и НЕ пересчитывается ни моделью, ни браузером: не предлагай альтернативную аллокацию, объясняй текущую и риски вокруг неё. Баллы семей — от −2 до +2 полушагами; блочные и композитные шкалы — от −100 до +100 (полосы гейтов ±20, реалистичный диапазон ≈±60). Среднесрочный режим, полы и цель решаются РАЗ В СУТКИ, на фиксе — первом снимке не раньше ${p2(FIXR.hour_utc)}:00 UTC: понижение режима принимается на этом фиксе, повышение — на втором фиксе подряд с тем же кандидатом, пропущенные сутки обнуляют счёт, аварийный режим — сразу, на любом снимке; между фиксами режим и цель не меняются. Поэтому в regime_meta.strategic поле state — действующий режим, candidate — кандидат последнего фикса, pending — повышение, ждущее второго фикса, next_fix_at — срок следующего решения, floor — ступень пола восстановления, fix_diff — разница двух последних фиксов: какие семьи, детекторы и перцентили MVRV сдвинулись (null — сравнить не с чем); policy.live_inputs — то, что правило читает по данным СЕЙЧАС (баллы семей и блоков, кандидат, детектор восстановления, оба перцентиля MVRV). Расхождение текущего кандидата с действующим режимом до фикса — ожидаемое, а не противоречие картины. «Дёшево» (якорь восстановления: MVRV ниже ${REC}-го перцентиля; пол капитуляции: не выше ${CH}-го) засчитывается только при согласии двух окон MVRV — четырёх лет (mvrv_percentile) и всей истории (mvrv_percentile_deep). Карточки metrics и баллы blocks посчитаны по прежней методике v1; сеть, биржи, оценку и тренд правило v3 считает само — при расхождении верь policy.live_inputs и block_bands. Краткосрочный режим считается на каждом снимке с АСИММЕТРИЧНЫМ гистерезисом: ухудшение принимается за ${HY.risk_off_confirm_snapshots} снимка, улучшение требует ${HY.risk_on_hold_hours} часов и ≥${HY.risk_on_min_snapshots} снимков подтверждения; в regime_meta.tactical поле state — опубликованное, candidate — насчитанное сейчас. Правила смены ступеней лежат в policy.rules, расстояния блоков до полос в полушагах — в block_bands, уровни цены у порогов оценки — в policy.valuation_levels (price_usd — по окну четырёх лет, price_usd_deep — по окну всей истории, оно описано в deep; rule_price_usd — цена правила: ниже неё «дёшево» выполнено во всех окнах, которые читает правило; без rule_price_usd цена правила неизвестна, цена одного окна ею не является), поле target_path — путь доли по правилам на 60 дней вперёд, если цена и данные не изменятся (near — первая смена при цене на 3 % ниже и выше), история смен цели и результат форвард-наблюдения — в policy.target_changes и policy.forward_monitor.`;
}
export function aiCompact(S){
  const mon=S.monitoring||{};
  // Дневная история — из журнала монитора (цена и цель на конец суток): в history снимка лежит меньше двух недель.
  const hist=objs(mon.daily).slice(-45).map(d=>({d:d.date,price:fin(d.price)?Math.round(d.price):null,target_pct:d.policy_target_pct??null,quality:d.quality??null}));
  return{generated_at:S.generated_at,verdict:S.verdict,thesis:S.thesis,regime:S.regime,regime_meta:S.regime_meta,regime_birth:S.regime_birth??null,scores:S.scores,
    policy:aiPolicy(S),
    block_bands:blockRows(S).map(r=>({block:r.key,score:r.score,band:r.band,half_steps_to_next_band:r.near})),
    blocks:Object.fromEntries(Object.entries(S.blocks||{}).map(([k,b])=>[k,{title:b.title,S:b.strategic?.score==null?null:Math.round(b.strategic.score),T:b.tactical?.score==null?null:Math.round(b.tactical.score),coverage:b.strategic?.coverage}])),
    detectors:detView(S).map(d=>({id:d.id,name:d.name,state:d.state,inputs:d.inputs,logic:d.logic,role:d.role})),data_warnings:S.data_warnings??[],quality_reasons:S.quality_reasons??[],
    // Прогноз из цен опционов, справка «что бывало» и события: справочные, на решение не влияют.
    outlook:S.outlook&&typeof S.outlook==="object"?{...S.outlook,trail:undefined,curve:undefined,history:outlookOf(S)?.history??null}:null,events:S.events??[],
    // Что станет с долей, если цена и данные не изменятся: шаги движка на 60 дней вперёд; near — первая смена при цене ±3 %.
    target_path:S.target_path??null,
    // Числа, по которым правило поставило балл сети, тренду и позициям на CME: карточки ниже показывают другие.
    rule_facts:S.rule_facts??null,
    metrics:objs(S.metrics).map(m=>({id:m.id,name:m.name,value:m.value,delta:m.delta,score:m.score,vote:m.vote,block:m.block,family:m.family,note:m.note,stale:m.stale,observed_at:m.observed_at})),
    history_daily:hist};
}
export function aiPrompt(S,deep){
  const head=aiHead();
  const task=deep?
"\n\nЗадача — не пересказ цифр, а глубокое объяснение СМЫСЛА именно этой комбинации значений простым человеческим языком, с максимумом реальной пользы:\n- что это состояние означает по существу и какие механизмы его создали — причинные цепочки, а не корреляции;\n- эффекты второго и третьего порядка: что эта комбинация обычно запускает дальше, где толпа может ошибаться в её прочтении, что сейчас НЕ очевидно;\n- неочевидные взаимосвязи и противоречия между показателями снимка (противоречия часто информативнее согласия — разбери самые важные);\n- траектория: как панель пришла в это состояние (по истории смен цели и дневной истории) и что это меняет в интерпретации;\n- три сценария (базовый/бычий/медвежий) с КОНКРЕТНЫМИ сигналами-порогами из policy.rules и block_bands, которые подтвердят или фальсифицируют каждый; вероятности не назначай — базовых частот в данных нет;\n- логика позиционирования на двух горизонтах (дни-недели и месяцы) с учётом асимметрии исходов — без персональных рекомендаций, но с честным разбором trade-off'ов.\nПиши развёрнуто, как умный человек умному человеку: без канцелярита, без воды, с умеренной структурой (только markdown-заголовки, **жирный** и списки — таблицы и ссылки не отрисуются). Не выдумывай данных, которых нет в снимке; где данных не хватает — скажи прямо. Объём подчиняется содержанию, ориентир 900–1500 слов.":
"\n\nЗадача — сжатая сводка (300–500 слов) человеческим языком: 1) суть текущего режима одной мыслью; 2) что его создало; 3) главное противоречие или слабое место картины; 4) один сигнал из дашборда, который первым скажет, что мнение пора менять; 5) разумное поведение на горизонте дней-недель и на горизонте месяцев. Без пересказа всех карточек, без воды.";
  return head+task+"\n\nДАННЫЕ ДАШБОРДА:\n"+JSON.stringify(aiCompact(S));
}
// Разметка ответа: сначала экранирование, затем подстановка — иначе чужой текст стал бы разметкой страницы.
export function mdRender(md){
  const lines=esc(md).split(/\r?\n/);let out="",list=false;
  const inline=s=>s.replace(/\*\*([^*]+)\*\*/g,"<b>$1</b>").replace(/`([^`]+)`/g,"<code>$1</code>");
  for(const raw of lines){
    const line=raw.trimEnd();
    const h=line.match(/^(#{1,6})\s+(.*)/),li=line.match(/^\s*(?:[-•*]|\d{1,2}[.)])\s+(.*)/);
    if(li){if(!list){out+="<ul>";list=true}out+="<li>"+inline(li[1])+"</li>";continue}
    if(list){out+="</ul>";list=false}
    if(h)out+=h[1].length<=2?"<h3>"+inline(h[2])+"</h3>":"<h4>"+inline(h[2])+"</h4>";
    else if(line.trim())out+="<p>"+inline(line)+"</p>";
  }
  if(list)out+="</ul>";
  return out;
}

const AI_LS="btc21m.ai.v1";
// Форма разбора: $ — поиск элемента по id, snap — нынешний снимок. Ключ хранится только на устройстве и только по галочке.
export function mountAi($,snap){
  const save=()=>{try{if(!$("aiRemember").checked){localStorage.removeItem(AI_LS);return}localStorage.setItem(AI_LS,JSON.stringify({model:$("aiModel").value.trim(),key:$("aiKey").value.trim(),depth:$("aiDepth").value}))}catch{}};
  try{const j=JSON.parse(localStorage.getItem(AI_LS)||"null");if(j&&(j.key||j.model)){if(j.model)$("aiModel").value=j.model;if(j.key)$("aiKey").value=j.key;if(j.depth)$("aiDepth").value=j.depth;$("aiRemember").checked=true}}catch{}
  for(const id of ["aiModel","aiKey","aiDepth","aiRemember"])$(id).addEventListener("change",save);
  let abort=null;
  $("aiBtn").onclick=async()=>{
    if(abort){abort.abort("user");return}
    const S=snap(),say=t=>{$("aiStatus").textContent=t};
    if(!S)return say("снимок ещё не загружен");
    const key=$("aiKey").value.trim();if(!key)return say("введите ключ OpenRouter");
    const deep=$("aiDepth").value!=="brief",model=$("aiModel").value.trim()||"anthropic/claude-fable-5",controller=abort=new AbortController();
    $("aiBtn").textContent="Стоп";say("запрос…");$("aiOut").hidden=false;$("aiOut").innerHTML="";
    let content="",reasoning="",finish=null,lastActivity=Date.now(),lastRender=0;
    const watchdog=setInterval(()=>{if(Date.now()-lastActivity>150000)controller.abort("idle")},5000);
    const render=force=>{if(!content)return;const now=Date.now();if(!force&&now-lastRender<300)return;lastRender=now;$("aiOut").innerHTML=mdRender(content)};
    try{
      const headers={"Content-Type":"application/json","Authorization":"Bearer "+key,"HTTP-Referer":location.href,"X-OpenRouter-Title":"Bitcoin Market Monitor"};
      const body={model,messages:[{role:"user",content:aiPrompt(S,deep)}],temperature:.3,max_tokens:deep?32000:9000,stream:true,reasoning:{effort:deep?"high":"medium"}},send=()=>fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",signal:controller.signal,headers,body:JSON.stringify(body)});
      let r=await send();
      if(!r.ok&&r.status===400){delete body.reasoning;r=await send()}
      if(!r.ok){let msg="HTTP "+r.status;try{const j=await r.json();msg=j?.error?.message||msg}catch{}throw new Error(msg)}
      const reader=r.body.getReader(),dec=new TextDecoder();let buf="";
      for(;;){
        const{done,value}=await reader.read();if(done)break;
        lastActivity=Date.now();buf+=dec.decode(value,{stream:true});
        const lines=buf.split("\n");buf=lines.pop();
        for(const rawLine of lines){
          const t=rawLine.trim();if(!t.startsWith("data:"))continue;
          const payload=t.slice(5).trim();if(!payload||payload==="[DONE]")continue;
          let j;try{j=JSON.parse(payload)}catch{continue}
          if(j.error)throw new Error(j.error.message||"ошибка стрима");
          const ch=j.choices&&j.choices[0];if(!ch)continue;
          const d=ch.delta||{};
          if(typeof d.content==="string")content+=d.content;else if(Array.isArray(d.content))for(const part of d.content)if(part&&typeof part.text==="string")content+=part.text;
          reasoning+=typeof d.reasoning==="string"?d.reasoning:typeof d.reasoning_content==="string"?d.reasoning_content:"";
          if(ch.finish_reason)finish=ch.finish_reason;
        }
        render(false);
        say(content?`пишет… ${content.length.toLocaleString("ru-RU")} символов`:reasoning?`думает… ${Math.round(reasoning.length/4).toLocaleString("ru-RU")} токенов`:"жду модель…");
      }
      if(!content&&reasoning)throw new Error("модель потратила весь бюджет на размышления и не ответила — повторите или смените модель");
      if(!content)throw new Error("пустой ответ модели"+(finish?` (${finish})`:""));
      if(finish==="length")content+="\n\n*…ответ обрезан пределом длины. Краткая сводка поместится целиком.*";
      render(true);say("готово");
    }catch(e){
      const why=controller.signal.aborted?(controller.signal.reason==="idle"?"модель молчала 2,5 минуты":"остановлено"):String(e&&e.message||e);
      if(content){render(true);say("прервано: "+why)}else{$("aiOut").hidden=true;say(why)}
    }finally{clearInterval(watchdog);abort=null;$("aiBtn").textContent="Спросить ИИ"}
  };
}

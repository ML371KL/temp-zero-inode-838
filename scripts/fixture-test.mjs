import assert from "node:assert/strict";
// Сборщик читает прошлое состояние при загрузке модуля. На сервере это боевой кэш: 22.12.2026 тест нашёл в нём книгу
// опционов предыдущего такта, упал и на 45 минут остановил публикацию. Поэтому состояние — заведомо пустое.
process.env.PREVIOUS_STATE=".state/__test_absent__.json";process.env.PREVIOUS_PUBLIC=".state/__test_absent__.json";
const { fetchCftc, fetchDerivatives, fetchSpot, fetchPegs, parseFred, quoteDispersion, quoteGroupPrices } = await import("./fetch-snapshot.mjs");

const now=Date.now();
const mon=["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
function expiryName(days){const d=new Date(now+days*864e5);return `${String(d.getUTCDate()).padStart(2,"0")}${mon[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(-2)}`;}
const e30=expiryName(30),e35=expiryName(35);
const KRAKEN_PF_URL="https://futures.kraken.com/derivatives/api/v3/tickers/PF_XBTUSD",KRAKEN_DATED_URL="https://futures.kraken.com/derivatives/api/v3/tickers?contractType=flexible_futures";
// Символ датированного линейного контракта Kraken с экспирацией через N дней — от текущего момента.
function krakenDatedSymbol(days){const d=new Date(now+days*864e5),p=n=>String(n).padStart(2,"0");return `FF_XBTUSD_${p(d.getUTCFullYear()%100)}${p(d.getUTCMonth()+1)}${p(d.getUTCDate())}`;}

function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}})}
const fixtures=new Map([
  ["https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=future",{result:[{instrument_name:`BTC-${e30}`,open_interest:100_000_000,volume_usd:2_000_000,mark_price:102_000,estimated_delivery_price:100_000}]}],
  ["https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=option",{result:[
    {instrument_name:`BTC-${e35}-90000-P`,mark_iv:62,underlying_price:100_000,open_interest:20},
    {instrument_name:`BTC-${e35}-110000-C`,mark_iv:55,underlying_price:100_000,open_interest:20},
  ]}],
  [null,{result:{data:[[now-864e5,49,52,48,51],[now,50,53,49,52]]}}],
  ["https://www.deribit.com/api/v2/public/ticker?instrument_name=BTC-PERPETUAL",{result:{funding_8h:0.0001,open_interest:1_200_000_000,index_price:100_000,timestamp:now-500}}],
  ["https://api.hyperliquid.xyz/info",[{universe:[{name:"BTC"}]},[{funding:"0.0000125",openInterest:"30000",markPx:"100000"}]]],
  ["https://www.okx.com/api/v5/public/funding-rate?instId=BTC-USDT-SWAP",{data:[{fundingRate:"0.00008",fundingTime:String(now-8*3600e3),nextFundingTime:String(now),ts:String(now-300)}]}],
  ["https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=BTC-USDT-SWAP",{data:[{oiUsd:"3000000000",ts:String(now-250)}]}],
  // Линейный PF_XBTUSD: OI в BTC, fundingRate — USD на 1 BTC за час, relativeFundingRate — доля цены за час.
  // Списка датированных контрактов Kraken в наборе НЕТ намеренно: пока основной basis жив, сборщик
  // обязан за ним не ходить, и лишний запрос покраснеет здесь как «unexpected URL».
  [KRAKEN_PF_URL,{result:"success",serverTime:new Date(now-350).toISOString(),ticker:{symbol:"PF_XBTUSD",fundingRate:"1.25",relativeFundingRate:"0.0000125",markPrice:"100000",openInterest:"15000",suspended:false}}],
  ["https://api.exchange.coinbase.com/products/BTC-USD/ticker",{price:"100050",time:new Date(now-200).toISOString()}],
  ["https://api.kraken.com/0/public/Ticker?pair=XBTUSD",{result:{XXBTZUSD:{c:["100000","1"]}}}],
  ["https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT",{data:[{last:"100020",ts:String(now-150)}]}],
  ["https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT",{time:now-100,result:{list:[{lastPrice:"100010"}]}}],
  ["https://api.kraken.com/0/public/Ticker?pair=XBTUSDT",{result:{XBTUSDT:{c:["100030","1"]}}}],
  ["https://www.bitstamp.net/api/v2/ticker/btcusd/",{last:"100060"}],
  ["https://api.gemini.com/v1/pubticker/BTCUSD",{last:"100055",timestampms:now-175}],
  ["https://api.exchange.coinbase.com/products/BTC-USDT/ticker",{price:"100040",time:new Date(now-120).toISOString()}],
  ["https://stablecoins.llama.fi/stablecoins?includePrices=true",{peggedAssets:[{symbol:"USDT",price:0.9998},{symbol:"USDC",price:1.0001},{symbol:"OTHER",price:0.5}]}],
]);

const originalFetch=globalThis.fetch,originalSetTimeout=globalThis.setTimeout;
let forcedFailure=null;
globalThis.fetch=async url=>{
  const u=String(url);
  if(forcedFailure&&u.includes(forcedFailure))return json({error:"fixture failure"},503);
  if(u.startsWith("https://www.deribit.com/api/v2/public/get_volatility_index_data?"))return json(fixtures.get(null));
  if(u.startsWith("https://publicreporting.cftc.gov/resource/gpe5-46if.json?")){
    const qp=new URL(u).searchParams;
    assert.equal(qp.get("$order"),"report_date_as_yyyy_mm_dd desc","CFTC must request latest reports before applying limit");
    assert.match(qp.get("$select")||"",/asset_mgr_positions_long/,"CFTC query must request required fields explicitly");
    return json(Array.from({length:24},(_,i)=>{
      const t=Date.UTC(2026,6,7)-i*7*864e5;
      return {report_date_as_yyyy_mm_dd:new Date(t).toISOString(),open_interest_all:String(30000-i*100),asset_mgr_positions_long:String(8000-i*20),asset_mgr_positions_short:String(2000-i*5),lev_money_positions_long:String(3000-i*10),lev_money_positions_short:String(12000-i*25)};
    }));
  }
  if(!fixtures.has(u))throw new Error(`unexpected URL ${u}`);
  return json(fixtures.get(u));
};

try{
  const cftc=await fetchCftc();
  assert.equal(cftc.data.length,24,"CFTC rows parsed");
  assert.ok(cftc.data[0].t<cftc.data[1].t,"CFTC parser restores chronological order");
  assert.equal(cftc.data[cftc.data.length-1].assetLong,8000,"CFTC current field names parsed");

  const d=await fetchDerivatives();
  assert.equal(d.partial,false);
  assert.equal(d.source_urls.length,6,"all derivative source links exposed");
  assert.equal(d.data.funding.length,4);
  // Binance и Bybit не ответили: четыре площадки живы, пакет полный, отказ назван в тексте источника.
  assert.match(d.errors.join(" "),/binance linear oi: .*bybit inverse: /,"отказ Binance и Bybit назван, но пакет не понижает");
  assert.equal(d.data.funding.find(x=>x.venue==="Hyperliquid").rate8h,0.0001,"hourly Hyperliquid funding normalized to 8h");
  assert.equal(d.data.funding.find(x=>x.venue==="Hyperliquid").oiUsd,3_000_000_000,"Hyperliquid OI = openInterest(BTC) × markPx (USD)");
  assert.equal(d.data.funding.find(x=>x.venue==="Deribit").oiUsd,1_200_000_000,"Deribit OI remains USD, no price multiplication");
  const krakenRow=d.data.funding.find(x=>x.venue==="Kraken Futures PF");
  assert.ok(krakenRow,"Kraken Futures обязан входить в площадки под ключом линейного контракта PF");
  assert.equal(d.data.funding.some(x=>x.venue==="Kraken Futures"),false,"прежний ключ инверсного контракта не должен появляться: под ним в истории OI лежит другой масштаб");
  assert.equal(krakenRow.rate8h,0.0001,"часовая относительная ставка PF приводится к 8 часам");
  assert.equal(krakenRow.oiUsd,1_500_000_000,"OI PF задан в BTC и переводится в USD по markPrice");
  assert.equal(d.data.components.some(x=>x.name==="kraken dated futures"),false,"пока основной basis жив, за резервным ходить не нужно");
  assert.ok(d.data.basis>20&&d.data.basis<30,"annualized dated-future basis");
  assert.equal(d.data.skew,7,"OTM put-call IV proxy");
  assert.ok(Date.parse(d.observed_at)<=now&&Date.parse(d.observed_at)>=now-1000,"exchange observation time propagated");
  assert.equal(d.options_view,null,"три опциона — не улыбка: вида книги нет, пакет от этого не страдает");
  {
    const perp=[["https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT",{openInterest:"110000"}],["https://fapi.binance.com/fapi/v1/premiumIndex?symbol=BTCUSDT",{markPrice:"100000",lastFundingRate:"0.0001"}],
      ["https://dapi.binance.com/dapi/v1/openInterest?symbol=BTCUSD_PERP",{openInterest:"15000000"}],["https://dapi.binance.com/dapi/v1/premiumIndex?symbol=BTCUSD_PERP",[{symbol:"BTCUSD_PERP",markPrice:"100000",lastFundingRate:"0.0001"}]],
      ["https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT",{retCode:0,result:{list:[{markPrice:"100000",openInterest:"70000",singleOpenInterest:"35000",fundingRate:"0.0001",fundingIntervalHour:"8"}]}}],
      ["https://api.bybit.com/v5/market/tickers?category=inverse&symbol=BTCUSD",{retCode:10001,retMsg:"params error"}]];
    for(const [u,body] of perp)fixtures.set(u,body);
    const all=await fetchDerivatives(),row=v=>all.data.funding.find(x=>x.venue===v);
    assert.deepEqual([all.partial,all.data.funding.length,row("Binance").oiBtc,row("Binance inverse").oiBtc,row("Bybit").oiBtc,row("Bybit inverse")],[false,7,110000,15000,35000,undefined],"каждая площадка — своя нога: деловая ошибка одной остальных не снимает");
    assert.match(all.errors.join(" "),/Bybit 10001 params error/);
    for(const [u] of perp)fixtures.delete(u);
  }

  const spot=await fetchSpot();
  assert.equal(spot.partial,false);
  assert.equal(spot.source_urls.length,5,"all spot source links exposed");
  assert.deepEqual(spot.data,{coinbase:100050,kraken:100000,bitstamp:100060,gemini:100055,okx:100020,kraken_usdt:100030,coinbase_usdt:100040});
  assert.ok(Date.parse(spot.observed_at)<=now&&Date.parse(spot.observed_at)>=now-1000,"spot timestamp propagated");

  const pegs=await fetchPegs();
  assert.deepEqual(pegs.data,{USDT:0.9998,USDC:1.0001});
  assert.equal(pegs.partial,false,"complete peg packet is healthy");

  // One missing major stablecoin must be visible as partial and must not be mistaken for healthy coverage.
  const pegUrl="https://stablecoins.llama.fi/stablecoins?includePrices=true";
  const pegFixture=fixtures.get(pegUrl);
  fixtures.set(pegUrl,{peggedAssets:[{symbol:"USDT",price:0.9998}]});
  const partialPegs=await fetchPegs();
  assert.equal(partialPegs.partial,true,"missing USDC marks peg packet partial");
  assert.deepEqual(partialPegs.data,{USDT:0.9998});
  assert.match(partialPegs.errors.join(" "),/USDC/);
  fixtures.set(pegUrl,pegFixture);

  // A non-critical derivative endpoint may fail without discarding funding/OI.
  globalThis.setTimeout=(fn,_ms,...args)=>originalSetTimeout(fn,0,...args);
  forcedFailure="kind=option";
  const partial=await fetchDerivatives();
  assert.equal(partial.partial,true,"partial derivative packet is marked");
  assert.equal(partial.data.funding.length,4,"funding/OI survives an options failure");
  forcedFailure="bitstamp.net/api";
  const partialSpot=await fetchSpot();
  assert.equal(partialSpot.partial,true,"partial spot packet is marked");
  assert.equal(partialSpot.data.coinbase,100050,"other USD venues survive a single spot venue failure");
  forcedFailure=null;

  // HTTP 200 with an impossible secondary quote is rejected before dispersion/override logic.
  const okxUrl="https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT";
  const okxFixture=fixtures.get(okxUrl);
  fixtures.set(okxUrl,{data:[{last:"100",ts:String(now-150)}]});
  const sanitizedSpot=await fetchSpot();
  assert.equal(sanitizedSpot.partial,true,"invalid quote marks spot packet partial");
  assert.equal(sanitizedSpot.data.okx,null,"invalid quote is removed");
  assert.equal(sanitizedSpot.data.coinbase,100050,"valid comparable pair is retained");
  assert.match(sanitizedSpot.errors.join(" "),/okx: invalid price/);
  fixtures.set(okxUrl,okxFixture);

  // HTTP 200 with venue-level error codes must be treated as a failed component.
  const okxFundingUrl="https://www.okx.com/api/v5/public/funding-rate?instId=BTC-USDT-SWAP";
  const okxFundingFixture=fixtures.get(okxFundingUrl);
  fixtures.set(okxFundingUrl,{code:"51000",msg:"parameter error",data:[]});
  const okxBusinessError=await fetchDerivatives();
  assert.equal(okxBusinessError.partial,true,"OKX business error marks derivatives partial");
  assert.equal(okxBusinessError.data.funding.some(x=>x.venue==="OKX"),false,"OKX business error cannot leak a component");
  fixtures.set(okxFundingUrl,okxFundingFixture);

  const deribitTickerUrl="https://www.deribit.com/api/v2/public/ticker?instrument_name=BTC-PERPETUAL";
  const deribitTickerFixture=fixtures.get(deribitTickerUrl);
  fixtures.set(deribitTickerUrl,{error:{code:10004,message:"not_found"}});
  const deribitBusinessError=await fetchDerivatives();
  assert.equal(deribitBusinessError.partial,true,"Deribit JSON-RPC error marks derivatives partial");
  assert.equal(deribitBusinessError.data.funding.some(x=>x.venue==="Deribit"),false,"Deribit JSON-RPC error cannot leak a component");
  fixtures.set(deribitTickerUrl,deribitTickerFixture);

  const krakenUrl="https://api.kraken.com/0/public/Ticker?pair=XBTUSD";
  const krakenFixture=fixtures.get(krakenUrl);
  fixtures.set(krakenUrl,{error:["EGeneral:Invalid arguments"],result:{}});
  const businessErrorSpot=await fetchSpot();
  assert.equal(businessErrorSpot.partial,true,"Kraken business error marks spot packet partial");
  assert.equal(businessErrorSpot.data.kraken,null,"Kraken business error cannot create a quote");
  fixtures.set(krakenUrl,krakenFixture);
  globalThis.setTimeout=originalSetTimeout;

  // ---- Kraken Futures: линейный PF и резервный basis только с ликвидного контракта (аудит 10.10.2026, 5-Б) ----
  globalThis.setTimeout=(fn,_ms,...args)=>originalSetTimeout(fn,0,...args);
  {
    const pfFixture=fixtures.get(KRAKEN_PF_URL);
    // Относительной ставки в ответе нет — берётся абсолютная, делённая на цену: 1,25 $ на BTC за час при 100 000 $.
    fixtures.set(KRAKEN_PF_URL,{result:"success",serverTime:new Date(now-350).toISOString(),ticker:{symbol:"PF_XBTUSD",fundingRate:"1.25",markPrice:"100000",openInterest:"15000"}});
    assert.equal((await fetchDerivatives()).data.funding.find(x=>x.venue==="Kraken Futures PF").rate8h,0.0001,"абсолютная ставка PF делится на markPrice, а не умножается, как у инверсного контракта");
    // Приостановленный контракт не голосует ни ставкой, ни OI.
    fixtures.set(KRAKEN_PF_URL,{result:"success",serverTime:new Date(now-350).toISOString(),ticker:{...pfFixture.ticker,suspended:true}});
    const suspended=await fetchDerivatives();
    assert.equal(suspended.data.funding.some(x=>/Kraken/.test(x.venue)),false,"приостановленный контракт не имеет права входить в площадки");
    assert.equal(suspended.data.funding.length,3);
    fixtures.set(KRAKEN_PF_URL,pfFixture);

    // Deribit не отдал датированные фьючерсы — включается резерв Kraken. Мёртвый контракт (OI 0,
    // оборот 0, mark = index) раньше давал basis РОВНО 0,0 % и голос «спокойно»; теперь это null.
    forcedFailure="kind=future";
    const dated=(over={})=>({result:"success",tickers:[
      {symbol:krakenDatedSymbol(45),tag:"month",markPrice:"100000",indexPrice:"100000",openInterest:"0",vol24h:"0",volumeQuote:"0",suspended:false,...over},
      {symbol:"FI_XBTUSD_991231",tag:"quarter",markPrice:"100000",indexPrice:"100000",openInterest:"0"},
    ]});
    fixtures.set(KRAKEN_DATED_URL,dated());
    const dead=await fetchDerivatives();
    assert.equal(dead.data.basis,null,"ноль мёртвого контракта не имеет права стать basis: нога обязана остаться без голоса");
    assert.equal(dead.data.basisSource,null);
    assert.match(dead.errors.join(" "),/нет ликвидного датированного контракта/,"причина отсутствия basis обязана быть названа");
    assert.equal(dead.data.components.find(x=>x.name==="kraken dated futures")?.ok,true,"обращение к резерву обязано быть видно в компонентах пакета");
    assert.equal(dead.data.funding.length,4,"funding и OI площадок от отказа датированных фьючерсов не страдают");
    // Тонкий контракт (как квартальный FF на 10.10.2026: OI 3,6 млн $, оборот 46 тыс. $) порог не проходит.
    fixtures.set(KRAKEN_DATED_URL,dated({markPrice:"100800",openInterest:"36",volumeQuote:"46000"}));
    assert.equal((await fetchDerivatives()).data.basis,null,"неликвидный контракт резервной площадки не голосует");
    // Ликвидный по OI: 600 BTC × 101 000 $ = 60,6 млн $. Basis = 1 % за 45 дней ≈ 8,1 % годовых.
    fixtures.set(KRAKEN_DATED_URL,dated({markPrice:"101000",openInterest:"600"}));
    const live=await fetchDerivatives();
    assert.equal(live.data.basisSource,"Kraken Futures");
    assert.ok(live.data.basis>7.9&&live.data.basis<8.4,`резервный basis с ликвидного контракта: ${live.data.basis}`);
    // Ликвидный по обороту при малом OI.
    fixtures.set(KRAKEN_DATED_URL,dated({markPrice:"101000",openInterest:"10",volumeQuote:"2500000"}));
    assert.equal((await fetchDerivatives()).data.basisSource,"Kraken Futures","оборот от 1 млн $ за сутки тоже делает контракт ликвидным");
    // Отказ самого резерва — basis null и строка диагностики, сбор не падает.
    fixtures.delete(KRAKEN_DATED_URL);forcedFailure=null;
    const savedFutures=fixtures.get("https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=future");
    fixtures.set("https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=future",{result:[]});
    forcedFailure="contractType=flexible_futures";
    const noReserve=await fetchDerivatives();
    assert.equal(noReserve.data.basis,null);
    assert.match(noReserve.errors.join(" "),/kraken dated futures: HTTP 503/);
    fixtures.set("https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=future",savedFutures);
    forcedFailure=null;
  }
  globalThis.setTimeout=originalSetTimeout;

  // US-runner geo-block: the offshore venue (OKX) disappears. The USDT quote group must survive on the
  // two US-reachable venues, otherwise spot_integrity loses its vote and the tactical verdict dies.
  globalThis.setTimeout=(fn,_ms,...args)=>originalSetTimeout(fn,0,...args);
  forcedFailure="okx.com";
  const geo=await fetchSpot();
  assert.equal(geo.partial,true,"geo-blocked venue marks the spot packet partial");
  assert.equal(geo.data.okx,null,"OKX unavailable");
  assert.equal(quoteGroupPrices(geo.data,"USD").length,4,"USD group intact (Coinbase/Kraken/Bitstamp/Gemini)");
  assert.equal(quoteGroupPrices(geo.data,"USDT").length,2,"USDT group keeps both US venues (kraken_usdt, coinbase_usdt)");
  assert.ok(Number.isFinite(quoteDispersion(geo.data,"USDT")),"USDT dispersion still computable without OKX");
  forcedFailure=null;
  globalThis.setTimeout=originalSetTimeout;

  const fred=parseFred({observations:[{date:"2026-01-02",value:"2"},{date:"2026-01-01",value:"1"},{date:"2026-01-03",value:"."}]});
  assert.deepEqual(fred.map(x=>x.v),[1,2],"FRED parser filters missing values and sorts ascending");
} finally {
  globalThis.fetch=originalFetch;
  globalThis.setTimeout=originalSetTimeout;
}
console.log("Fixture integration tests OK");

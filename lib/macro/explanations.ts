import type { MacroRow } from "./types";
const n = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 3 });
function weekly(row: MacroRow, subject = "The reading") {
  const change = row.changes.W;
  if (!change) return "There is no comparable weekly reading available.";
  const amount = Math.abs(change.value);
  const unit =
    row.config.change === "bp"
      ? "percentage points"
      : row.config.change === "return"
        ? "%"
        : row.config.change === "points"
          ? "index points"
          : row.config.unit;
  return `${subject} ${change.value > 0 ? "rose" : change.value < 0 ? "fell" : "was unchanged"}${change.value === 0 ? "" : ` by ${n(row.config.change === "bp" ? amount / 100 : amount)} ${unit}`} between ${change.from} and ${change.to}.`;
}
/** Plain explanations of supplied facts only. No model, causal claims or extra data fetch. */
export function explainMacro(row: MacroRow): {
  observed: string;
  meaning: string;
  watch: string;
  flag: string;
} {
  if (!row.latest || row.latest.value === null)
    return {
      observed: "No published reading is available.",
      meaning: "There is not enough data to explain the current position.",
      watch:
        "Check the source and observation date before drawing a conclusion.",
      flag: "Unavailable does not mean normal conditions.",
    };
  const v = row.latest.value,
    id = row.config.id,
    date = row.latest.date;
  let observed = `${row.config.name} was ${n(v)} ${row.config.unit} on ${date}. ${weekly(row)}`;
  let meaning =
    "This reading provides context; its direction alone does not establish whether conditions are safe or risky.";
  let watch =
    "Look for a continuing trend and confirmation in other indicators.";
  if (row.config.group === "Curve") {
    const short = id === "T10Y3M" ? "3-month" : "2-year";
    observed = `On ${date}, the 10-year US Treasury yield was ${n(Math.abs(v))} percentage points ${v > 0 ? "above" : v < 0 ? "below" : "different from"} the ${short} yield.${row.changes.W ? ` The gap ${row.changes.W.value < 0 ? "narrowed" : row.changes.W.value > 0 ? "widened" : "was unchanged"}${row.changes.W.value === 0 ? "" : ` by ${n(Math.abs(row.changes.W.value) / 100)} percentage points`} between ${row.changes.W.from} and ${row.changes.W.to}.` : ""}`;
    meaning =
      v < 0
        ? "Long-term government debt pays less than short-term debt: the curve is inverted. This has often been a warning about slower growth, but it does not tell us when—or whether—a recession will occur."
        : v === 0
          ? "Short- and long-term government borrowing rates are the same: the curve is flat. That describes the shape of rates, not a forecast of a recession."
          : `Long-term government borrowing rates are still higher than short-term rates, so this part of the curve is not inverted.${row.changes.W && row.changes.W.value < 0 ? " A shrinking gap means the curve is becoming flatter; it can reflect a more cautious growth outlook or changing expectations for interest rates." : ""}`;
    watch =
      "Watch whether the gap keeps narrowing or moves below zero, and what changes in rates would mean for bank earnings and bond holdings.";
  } else if (id === "VIXCLS") {
    observed = `The VIX closed at ${n(v)} on ${date}. ${weekly(row, "The VIX")}`;
    meaning = `The VIX reflects the size of S&P 500 price swings implied by options over the next 30 days.${row.changes.W && row.changes.W.value > 0 ? " Its rise means options are pricing larger swings and more uncertainty." : row.changes.W && row.changes.W.value < 0 ? " Its fall means options are pricing smaller swings." : ""} It does not predict whether stocks will rise or fall, or give the probability of a crash.`;
    watch =
      "Watch whether larger price swings coincide with trading losses, extra cash collateral requirements, or more expensive borrowing for riskier companies.";
  } else if (id === "NFCI" || id === "STLFSI4") {
    observed = `${row.config.name} was ${n(v)} on ${date}. ${weekly(row)}`;
    const financial = id === "NFCI";
    meaning =
      v < 0
        ? `${financial ? "Financial conditions are looser" : "Financial stress is lower"} than this index’s long-run average because the reading is below zero.`
        : v > 0
          ? `${financial ? "Financial conditions are tighter" : "Financial stress is higher"} than this index’s long-run average because the reading is above zero.`
          : "The index is at its long-run average.";
    if (row.changes.W && row.changes.W.value !== 0)
      meaning +=
        row.changes.W.value > 0
          ? " The move higher is toward tighter or more stressed conditions."
          : " The move lower is toward looser or less stressed conditions.";
    if (v < 0 && row.changes.W && row.changes.W.value > 0)
      meaning +=
        " A rise while still below zero does not mean conditions are already tight.";
    watch =
      "Watch whether borrowing becomes harder or more expensive, and whether other stress measures show the same trend.";
  } else if (row.config.group === "Credit") {
    meaning =
      "This spread is the extra yield on a corporate bond index compared with a Treasury benchmark. A wider spread can mean investors want more compensation for risk; it can raise refinancing costs and reduce existing bond values. It does not by itself prove that defaults are rising.";
    watch =
      "Watch whether spreads keep widening and whether weaker borrowers face more difficult refinancing.";
  } else if (row.config.group === "Rates") {
    meaning =
      "This is a US government borrowing rate. Higher yields can increase borrowing costs and reduce the market value of existing fixed-rate bonds; falling yields can have the opposite effect. The bank’s actual impact depends on its assets, funding and hedges.";
    watch =
      "Watch the size of rate moves and whether short- and long-term rates move together.";
  } else if (id === "SOFR" || id === "EFFR") {
    meaning =
      id === "SOFR"
        ? "SOFR measures overnight borrowing costs when US Treasury securities are used as collateral. A move can reflect policy rates or funding conditions; it is not automatically a funding problem."
        : "This is the effective overnight federal funds rate. Compare it with SOFR to see whether different overnight funding markets are moving apart.";
    watch =
      "Watch the SOFR–Fed Funds gap and whether a widening persists beyond a single day.";
  } else if (id === "DTWEXBGS") {
    meaning = `This tracks the dollar against a broad group of trading-partner currencies.${row.changes.W && row.changes.W.value > 0 ? " The weekly rise means the dollar strengthened." : row.changes.W && row.changes.W.value < 0 ? " The weekly fall means the dollar weakened." : ""} A stronger dollar can make dollar debt harder to service for borrowers earning other currencies, but the effect depends on their hedges.`;
    watch =
      "Watch borrowers with dollar debt, currency mismatches and changing cash collateral needs.";
  } else if (row.config.group === "Liquidity") {
    meaning =
      id === "WALCL"
        ? "This is the size of the Federal Reserve’s balance sheet. It helps describe the policy and liquidity backdrop; a rise or fall alone does not tell us how much cash a particular bank has."
        : id === "WRESBAL"
          ? "These are reserve balances banks hold at the Federal Reserve. Falling reserves can matter for funding conditions, but the level alone does not prove a shortage."
          : "This shows cash placed in the Fed’s overnight reverse-repo facility. Changes may reflect where investors park cash, not simply an increase or decrease in bank liquidity.";
    watch =
      "Read this alongside bank reserves, overnight funding rates and the needs of individual banks.";
  } else if (id === "T10YIE") {
    meaning =
      "This is the gap between nominal and inflation-protected Treasury yields. It is a market-based inflation-compensation measure, influenced by expected inflation, risk premiums and liquidity—not a pure inflation forecast.";
    watch =
      "Watch whether inflation compensation and nominal yields move together, and compare with published inflation.";
  } else if (id === "CPIAUCSL" || id === "PCEPILFE") {
    meaning = `This is a price-index level, not the annual inflation rate.${id === "PCEPILFE" ? " Core PCE excludes food and energy." : ""} Percentage changes between months describe how the index changed; they are not automatically annualised.`;
    watch =
      "Check the monthly and annual changes and the reference month; this data is published with a lag and can be revised.";
  } else if (id === "UNRATE") {
    meaning =
      "This is the share of the labour force that is unemployed. A sustained rise can point to a weakening jobs market and pressure on household borrowers, but one reading does not establish the cause or prove a recession.";
    watch =
      "Watch the trend alongside jobless claims and consumer credit performance.";
  } else if (id === "ICSA") {
    meaning =
      "This counts new applications for unemployment benefits. A sustained rise can be an early sign of more layoffs; holidays and seasonal effects can make a single week noisy.";
    watch = "Watch several weeks together and whether unemployment also rises.";
  } else if (id === "SP500") {
    meaning =
      "This tracks large US company share prices, excluding dividends. A decline can affect trading positions and collateral values, but does not establish why prices fell.";
    watch =
      "Compare the move with expected volatility and borrowing costs for companies.";
  }
  const percentile = row.signal.percentile;
  const comparison =
    percentile !== null && row.config.direction !== "context"
      ? ` Its level is ${row.config.direction === "low" ? `lower than roughly ${n(100 - percentile)}` : `higher than roughly ${n(percentile)}`} out of 100 prior readings in the comparison window.`
      : "";
  const flag =
    row.signal.state === "Unavailable"
      ? "There is not enough comparable history for a statistical flag."
      : row.signal.state === "Normal"
        ? "No configured warning threshold was crossed. This is not a guarantee of low risk."
        : `${row.signal.state} is a flag for this indicator, not a statement that the whole market or bank is in distress.${comparison}`;
  return {
    observed,
    meaning,
    watch,
    flag: row.stale
      ? "This observation is stale; it should not be treated as today’s conditions. " +
        flag
      : flag,
  };
}

/** One-sentence definitions and purpose; separate from interpretations of current values. */
export const INDICATOR_NOTES: Record<string, string> = {
  DGS2: "The US government’s 2-year borrowing rate helps track near-term interest-rate expectations and funding costs.",
  DGS5: "The US government’s 5-year borrowing rate helps track medium-term borrowing costs and changes in bond values.",
  DGS10:
    "The US government’s 10-year borrowing rate is a benchmark for longer-term loans and bond prices.",
  DGS30:
    "The US government’s 30-year borrowing rate helps track rate risk in long-term investments and obligations.",
  T10Y2Y:
    "The gap between 10-year and 2-year government rates helps show changing rate expectations and possible concerns about growth.",
  T10Y3M:
    "The gap between 10-year and 3-month government rates helps flag growth concerns when long-term rates fall below short-term rates.",
  BAMLC0A0CM:
    "The extra yield demanded on higher-rated company bonds helps track corporate borrowing costs and credit stress.",
  BAMLH0A0HYM2:
    "The extra yield demanded on riskier company bonds helps track borrower stress and the cost of raising money.",
  BAMLH0A3HYC:
    "The extra yield demanded on very low-rated company bonds helps track pressure on the most vulnerable borrowers.",
  VIXCLS:
    "Expected US stock-price swings help gauge market uncertainty and trading risk.",
  SP500:
    "The share prices of large US companies help track stock-market direction and the value of stock holdings.",
  DTWEXBGS:
    "The dollar’s value against trading-partner currencies helps track currency risk and pressure on borrowers with dollar debt.",
  SOFR: "Overnight borrowing costs backed by US government bonds help track whether short-term funding is becoming more expensive.",
  EFFR: "Overnight borrowing costs in the federal funds market help track how central-bank rate decisions feed into short-term funding.",
  RRPONTSYD:
    "Cash parked overnight with the Fed helps track where investors keep short-term money and how funding conditions may change.",
  WALCL:
    "The size of the Fed’s balance sheet helps track central-bank actions that can affect market funding.",
  WRESBAL:
    "Money banks hold at the Fed helps gauge the banking system’s immediate cash resources.",
  T10YIE:
    "Inflation compensation priced into bonds helps track market concerns about future inflation and borrowing costs.",
  CPIAUCSL:
    "A measure of consumer prices helps track the cost of living and inflation pressure.",
  PCEPILFE:
    "Consumer prices excluding food and energy help track underlying inflation and the outlook for central-bank rates.",
  NFCI: "A broad measure of US financial conditions helps show whether borrowing and funding are becoming easier or harder to obtain.",
  STLFSI4:
    "A broad market-stress measure helps spot pressure building across several financial markets.",
  UNRATE:
    "The share of the labour force without jobs helps track economic weakness and pressure on household loan repayments.",
  ICSA: "New requests for unemployment benefits help flag rising layoffs and early weakness in the job market.",
};

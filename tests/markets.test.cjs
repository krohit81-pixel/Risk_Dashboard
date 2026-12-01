const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const exportsObject = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("lib/marketWorkspace.ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  { exports: exportsObject, Date, Map, Number },
);
const { parseYahoo, parseFred, comparison, isStale, MARKET_UNIVERSE } =
  exportsObject;
const instrument = MARKET_UNIVERSE[0];
function yahoo(closes, dates = [1735689600, 1735776000, 1735862400]) {
  return {
    chart: {
      result: [
        {
          timestamp: dates,
          meta: { currency: "USD" },
          indicators: { quote: [{ close: closes }] },
        },
      ],
    },
  };
}
test("unchanged latest price remains a zero move, not an older baseline", () => {
  const row = parseYahoo(instrument, yahoo([90, 100, 100]));
  assert.equal(row.change, 0);
  assert.equal(row.value, 100);
  assert.equal(row.observed, "2025-01-03");
});
test("invalid and missing observations never become invented prices", () => {
  for (const body of [
    null,
    {},
    yahoo([null, NaN, Infinity]),
    yahoo([0, -1, null]),
  ])
    assert.equal(parseYahoo(instrument, body).value, null);
  const row = parseYahoo(instrument, yahoo([100, null, 110]));
  assert.equal(row.points.length, 2);
  assert.ok(Math.abs(row.change - 10) < 1e-8);
});
test("FRED gaps are removed and differences converted from percentage points to basis points", () => {
  const row = parseFred(
    { ...instrument, source: "FRED" },
    {
      observations: [
        { date: "2025-01-03", value: "4.20" },
        { date: "2025-01-02", value: "." },
        { date: "2025-01-01", value: "4.10" },
      ],
    },
  );
  assert.ok(Math.abs(row.change - 10) < 1e-8);
  assert.equal(row.observed, "2025-01-03");
  assert.equal(parseFred(instrument, {}).value, null);
});
test("comparisons use shared dates, never array-position alignment or holiday forward filling", () => {
  const a = parseYahoo(instrument, yahoo([100, 110, 120]));
  const b = {
    ...a,
    symbol: "B",
    points: [
      { date: "2025-01-02", value: 200 },
      { date: "2025-01-04", value: 220 },
    ],
  };
  const lines = comparison([a, b]);
  assert.equal(lines[0].points[0].date, "2025-01-02");
  assert.equal(lines[0].points[0].value, 0);
  assert.equal(lines[1].points.length, 2);
  assert.equal(lines[1].points[1].date, "2025-01-04");
  assert.equal(comparison([]).length, 0);
});
test("stale detection allows weekends but flags old observations", () => {
  const r = { observed: "2025-01-03" };
  assert.equal(isStale(r, Date.parse("2025-01-06")), false);
  assert.equal(isStale(r, Date.parse("2025-01-09")), true);
  assert.equal(isStale({ observed: null }), false);
});
test("universe has unique allowlisted symbols", () =>
  assert.equal(
    new Set(MARKET_UNIVERSE.map((r) => r.symbol)).size,
    MARKET_UNIVERSE.length,
  ));

test('intraday parsing preserves multiple bars on the same day',()=>{
 const row=parseYahoo(instrument,yahoo([100,101,102],[1735722000,1735722300,1735722600]),true);
 assert.equal(row.points.length,3);assert.match(row.points[0].date,/T/);assert.equal(row.observed,'2025-01-01');
});
test('short comparisons normalize independent sessions without requiring overlapping exchange hours',()=>{
 const a=parseYahoo(instrument,yahoo([100,101,102],[1735722000,1735722300,1735722600]),true);
 const b=parseYahoo({...instrument,symbol:'NIKKEI'},yahoo([200,202,204],[1735690000,1735690300,1735690600]),true);
 const lines=exportsObject.sessionComparison([a,b]);assert.equal(lines.length,2);for(const line of lines){assert.equal(line.points[0].value,0);assert.ok(Math.abs(line.points.at(-1).value-2)<1e-8);}
});

test('YTD includes the first trading-day move from the prior-year close',()=>{const row={...instrument,points:[{date:'2024-12-31',value:100},{date:'2025-01-02',value:110},{date:'2025-01-03',value:115}]};const result=exportsObject.yearToDateComparison([row],2025);assert.equal(result.length,1);assert.ok(Math.abs(result[0].points[0].value-10)<1e-8);assert.equal(exportsObject.yearToDateComparison([{...row,points:row.points.slice(1)}],2025).length,0);});
test('requested global bank listings are all present once',()=>{for(const symbol of ['UBS','BCS','MUFG','SMFG','NMR'])assert.equal(MARKET_UNIVERSE.filter(r=>r.symbol===symbol&&r.group==='Bank watch').length,1);});

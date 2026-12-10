const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  ts = require("typescript");
function load(file) {
  const e = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    { exports: e, Date, Map, Set, Number, console },
  );
  return e;
}
const a = load("lib/macro/analytics.ts"),
  { MACRO_CATALOG } = load("lib/macro/catalog.ts");
const config = (id) => MACRO_CATALOG.find((r) => r.id === id);
const p = (date, value) => ({ date, value });
const series = (id, observations) => ({
  config: config(id),
  observations,
  state: null,
});
test("rate/spread deltas are bp, indices are percentage returns, liquidity keeps source units", () => {
  assert.ok(Math.abs(a.delta(config("DGS10"), 4.1, 4) - 10) < 1e-8);
  assert.equal(a.delta(config("WALCL"), 100, 90), 10);
  assert.ok(Math.abs(a.delta(config("DTWEXBGS"), 110, 100) - 10) < 1e-8);
  assert.equal(a.delta(config("DTWEXBGS"), 10, 0), null);
});
test("monthly series have no fabricated daily movement and use dated monthly/YTD baselines", () => {
  const r = a.summarize(
    series("CPIAUCSL", [
      p("2025-12-01", 100),
      p("2026-01-01", 101),
      p("2026-02-01", 102),
    ]),
  );
  assert.equal(r.changes.D, null);
  assert.equal(r.changes.W, null);
  assert.equal(r.changes.M.from, "2026-01-01");
  assert.equal(r.changes.YTD.from, "2025-12-01");
});
test("month-end and leap-year references clamp to valid calendar dates", () => {
  assert.equal(a.curveReference("2026-03-31", "1M"), "2026-02-28");
  assert.equal(a.curveReference("2024-02-29", "1Y"), "2023-02-28");
});
test("missing observations are excluded; sparse comparison targets return unavailable", () => {
  const r = a.summarize(
    series("DGS10", [
      p("2020-01-01", 2),
      p("2026-11-01", null),
      p("2026-12-01", 4),
    ]),
  );
  assert.equal(r.changes.M, null);
  assert.equal(r.historyCount, 2);
  assert.equal(a.atOrBefore([p("2026-01-01", 2)], "2026-12-01"), null);
});
test("stale monthly/daily series are explicit, not silently converted to fresh prices", () => {
  assert.equal(
    a.summarize(
      series("DGS10", [p("2025-01-01", 4)]),
      a.DEFAULT_THRESHOLDS,
      Date.parse("2026-12-01"),
    ).stale,
    true,
  );
});
function sample(id, latest) {
  const points = Array.from({ length: 100 }, (_, i) =>
    p(
      new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
      10 + i / 10,
    ),
  );
  points.push(p("2026-06-01", latest));
  return { config: config(id), points };
}
test("percentile/Z reference excludes current observation and respects stress direction", () => {
  const x = sample("VIXCLS", 100),
    r = a.signal(x.config, x.points);
  assert.equal(r.sample, 100);
  assert.equal(r.percentile, 100);
  assert.equal(r.state, "Stressed");
  assert.equal(
    a.signal(config("DGS10"), x.points).state,
    "Elevated",
  ); /* large rate move flags despite contextual level */
});
test("constant samples have undefined Z, and limited samples have no statistical classification", () => {
  assert.equal(
    a.signal(
      config("VIXCLS"),
      Array.from({ length: 80 }, (_, i) =>
        p(new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), 10),
      ),
    ).z,
    null,
  );
  assert.equal(
    a.signal(config("VIXCLS"), [p("2026-01-01", 20)]).state,
    "Unavailable",
  );
});
test("exact alignment uses only common observed dates; weekly pairing records both true dates", () => {
  const left = [p("2026-12-02", 1), p("2026-12-09", 2)],
    right = [p("2026-12-04", 3), p("2026-12-11", 4)];
  assert.equal(a.align(left, right).length, 0);
  const paired = a.alignWeekly(left, right);
  assert.equal(paired.length, 2);
  assert.equal(paired[0].aDate, "2026-12-02");
  assert.equal(paired[0].bDate, "2026-12-04");
});
test("correlation is undefined for zero variance and correct for matched changes", () => {
  assert.equal(
    a.correlation([
      { a: 1, b: 2 },
      { a: 2, b: 4 },
      { a: 3, b: 6 },
    ]),
    1,
  );
  assert.equal(
    a.correlation([
      { a: 1, b: 2 },
      { a: 1, b: 3 },
      { a: 1, b: 4 },
    ]),
    null,
  );
});
function curves(before, after) {
  return Object.fromEntries(
    ["DGS2", "DGS5", "DGS10", "DGS30"].map((id, i) => [
      id,
      [p("2026-12-03", before[i]), p("2026-12-04", after[i])],
    ]),
  );
}
test("curve classifies bull/bear steepening, flattening, parallel and inversion normalisation", () => {
  assert.match(
    a.curve(curves([4, 4.2, 4.4, 4.6], [3.6, 3.9, 4.2, 4.5]), "2026-12-03")
      .classification,
    /Bull steepening/,
  );
  assert.match(
    a.curve(curves([4, 4.2, 4.4, 4.6], [4.4, 4.5, 4.6, 4.7]), "2026-12-03")
      .classification,
    /Bear flattening/,
  );
  assert.match(
    a.curve(curves([4, 4.2, 4.4, 4.6], [4.1, 4.3, 4.5, 4.7]), "2026-12-03")
      .classification,
    /parallel/,
  );
  assert.ok(
    a
      .curve(curves([5, 4.8, 4.5, 4.6], [4, 4.1, 4.2, 4.3]), "2026-12-03")
      .notes.some((n) => n.includes("Normalised")),
  );
});
test("curve refuses incomplete tenor dates and distant reference dates", () => {
  const h = curves([4, 4, 4, 4], [5, 5, 5, 5]);
  h.DGS5 = h.DGS5.slice(0, 1);
  assert.equal(a.curve(h, "2026-12-03").points.length, 0);
  assert.equal(
    a.curve(curves([4, 4, 4, 4], [5, 5, 5, 5]), "2026-11-01").points.length,
    0,
  );
});

test('decimal rate boundaries include exactly 10/20 bp rather than dropping below thresholds in binary float arithmetic',()=>{assert.equal(a.delta(config('SOFR'),4.1,4),10);assert.equal(a.delta(config('DGS10'),4.2,4),20);const points=Array.from({length:80},(_,i)=>p(new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),4));points.push(p('2026-03-22',4.2));assert.equal(a.signal(config('DGS10'),points).state,'Elevated');});

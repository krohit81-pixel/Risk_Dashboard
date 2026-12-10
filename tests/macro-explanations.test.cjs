const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  ts = require("typescript");
function load(path) {
  const e = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports: e,
      Number,
      fetch() {
        throw Error("No network calls allowed");
      },
    },
  );
  return e;
}
const { MACRO_CATALOG } = load("lib/macro/catalog.ts"),
  { explainMacro, INDICATOR_NOTES } = load("lib/macro/explanations.ts");
function row(id, value, week) {
  return {
    config: MACRO_CATALOG.find((c) => c.id === id),
    latest: { date: "2026-12-09", value },
    changes: {
      W:
        week === null
          ? null
          : { value: week, from: "2026-12-02", to: "2026-12-09" },
    },
    signal: { state: "Watch", percentile: 85 },
    stale: false,
  };
}
test("positive narrowing curve explains percentage points and never calls it inverted", () => {
  const e = explainMacro(row("T10Y2Y", 0.14, -7));
  assert.match(e.observed, /0.14 percentage points above/);
  assert.match(e.observed, /narrowed by 0.07 percentage points/);
  assert.match(e.meaning, /not inverted/);
  assert.match(e.flag, /not a statement that the whole market or bank/);
});
test("inversion is distinct from a positive/flat curve and not a certain recession forecast", () => {
  const e = explainMacro(row("T10Y3M", -0.1, 1));
  assert.match(e.observed, /below the 3-month/);
  assert.match(e.meaning, /curve is inverted/);
  assert.match(e.meaning, /when—or whether/);
  assert.match(explainMacro(row("T10Y2Y", 0, 0)).meaning, /curve is flat/);
});
test("negative NFCI remains loose versus long-run average despite a small weekly rise", () => {
  const e = explainMacro(row("NFCI", -0.422, 0.001));
  assert.match(e.meaning, /looser/);
  assert.match(
    e.meaning,
    /still below zero does not mean conditions are already tight/,
  );
  assert.match(e.observed, /0.001 index points/);
});
test("VIX explains expected swings, not a directional stock prediction", () => {
  const e = explainMacro(row("VIXCLS", 21.83, 2.75));
  assert.match(e.observed, /2.75 index points/);
  assert.match(e.meaning, /next 30 days/);
  assert.match(e.meaning, /does not predict whether stocks will rise or fall/);
});
test("missing weekly readings are not reported as zero and stale/missing facts remain explicit", () => {
  assert.match(
    explainMacro(row("UNRATE", 4.5, null)).observed,
    /no comparable weekly reading/,
  );
  const r = row("DGS10", 4.1, 10);
  r.stale = true;
  assert.match(explainMacro(r).flag, /stale/);
  r.latest = null;
  assert.match(explainMacro(r).observed, /No published reading/);
});
test("all catalogue indicators get nonempty plain explanations without provider calls", () => {
  for (const c of MACRO_CATALOG) {
    const e = explainMacro(row(c.id, 10, 1));
    assert.ok(e.observed && e.meaning && e.watch && e.flag, c.id);
    assert.ok(INDICATOR_NOTES[c.id], `Missing one-line note for ${c.id}`);
    assert.doesNotMatch(e.meaning, /configured screen flagged/);
  }
});

const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  ts = require("typescript");
const compile = (p) =>
  ts.transpileModule(fs.readFileSync(p, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
test("history storage paginates beyond the Supabase 1000-row cap", async () => {
  const e = {},
    ranges = [],
    rows = Array.from({ length: 1501 }, (_, i) => ({
      observation_date: new Date(Date.UTC(2020, 0, i + 1))
        .toISOString()
        .slice(0, 10),
      value: i,
    }));
  const chain = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    order() {
      return this;
    },
    maybeSingle: async () => ({ data: { id: "DGS10" }, error: null }),
    range: async (start, end) => {
      ranges.push([start, end]);
      return { data: rows.slice(start, end + 1), error: null };
    },
  };
  vm.runInNewContext(compile("lib/macro/store.ts"), {
    exports: e,
    require: (n) =>
      n === "@/lib/supabase"
        ? { getSupabase: () => ({ schema: () => ({ from: () => chain }) }) }
        : { MACRO_CATALOG: [{ id: "DGS10" }] },
  });
  const h = await e.loadSeries("DGS10");
  assert.equal(h.observations.length, 1501);
  assert.equal(ranges.length, 2);
  assert.equal(h.observations[1500].value, 1500);
});
function transport(statuses, env = { FRED_API_KEY: "do-not-expose" }) {
  const e = {};
  let calls = 0;
  vm.runInNewContext(compile("lib/fred.ts"), {
    exports: e,
    process: { env },
    URLSearchParams,
    AbortSignal,
    setTimeout: (fn) => {
      fn();
      return 1;
    },
    console: { warn() {} },
    fetch: async () => {
      calls++;
      return new Response(JSON.stringify({ observations: [] }), {
        status: statuses.shift() ?? 503,
      });
    },
  });
  return { e, calls: () => calls };
}
test("FRED transport retries transient errors once but never retries permanent errors or missing keys", async () => {
  let t = transport([503, 200]);
  await t.e.fredRequest("series/observations", {});
  assert.equal(t.calls(), 2);
  t = transport([400]);
  await assert.rejects(t.e.fredRequest("series/observations", {}), /HTTP 400/);
  assert.equal(t.calls(), 1);
  t = transport([], {});
  await assert.rejects(
    t.e.fredRequest("series/observations", {}),
    /not configured/,
  );
  assert.equal(t.calls(), 0);
  t = transport([503, 503]);
  await assert.rejects(
    t.e.fredRequest("series/observations", {}),
    (error) => !error.message.includes("do-not-expose"),
  );
  assert.equal(t.calls(), 2);
});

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
function parseApi() {
  const e = {};
  vm.runInNewContext(compile("lib/macro/sync.ts"), {
    exports: e,
    require: (n) => (n === "node:crypto" ? require(n) : {}),
    Date,
    Map,
    Number,
    process: { env: {} },
  });
  return e;
}
test("FRED observations preserve missing markers, reject nonfinite/future dates and deduplicate revisions", () => {
  const { parseObservations } = parseApi();
  const rows = parseObservations({
    observations: [
      { date: "2026-01-01", value: "4" },
      { date: "2026-01-01", value: "4.1" },
      { date: "2026-01-02", value: "." },
      { date: "2026-01-03", value: "Infinity" },
      { date: "2099-01-01", value: "1" },
      { date: "2026-02-30", value: "1" },
    ],
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].value, 4.1);
  assert.equal(rows[1].value, null);
});
test("cron fails closed without secret and requires exact bearer authentication", async () => {
  for (const secret of [undefined, "test-secret"]) {
    const e = {};
    let called = 0;
    vm.runInNewContext(compile("app/api/cron/fred/route.ts"), {
      exports: e,
      process: { env: { CRON_SECRET: secret } },
      Buffer,
      require: (n) =>
        n === "node:crypto"
          ? require(n)
          : n === "next/server"
            ? { NextResponse: { json: (b, i) => Response.json(b, i) } }
            : {
                syncMacro: async () => {
                  called++;
                  return { ok: true };
                },
              },
    });
    assert.equal(
      (await e.GET(new Request("https://example.com/api/cron/fred"))).status,
      401,
    );
    assert.equal(called, 0);
    if (secret) {
      assert.equal(
        (
          await e.GET(
            new Request("https://example.com/api/cron/fred", {
              headers: { Authorization: "Bearer " + secret },
            }),
          )
        ).status,
        200,
      );
      assert.equal(called, 1);
    }
  }
});
test("history endpoint rejects unknown identifiers and licence-gated history before storage access", async () => {
  const e = {};
  let calls = 0;
  vm.runInNewContext(compile("app/api/markets/macro/history/route.ts"), {
    exports: e,
    URL,
    process: { env: {} },
    require: (n) =>
      n === "next/server"
        ? { NextResponse: { json: (b, i) => Response.json(b, i) } }
        : n === "next/cache"
          ? { unstable_cache: (fn) => fn }
          : n.includes("catalog")
            ? { MACRO_CATALOG: [{ id: "SP500", restricted: true }] }
            : {
                loadSeries: async () => {
                  calls++;
                },
              },
  });
  assert.equal(
    (await e.GET(new Request("https://example.com/?id=OTHER"))).status,
    400,
  );
  assert.equal(
    (await e.GET(new Request("https://example.com/?id=SP500"))).status,
    403,
  );
  assert.equal(calls, 0);
});

test("a provider units change fails the series, keeps observations and releases its lease", async () => {
  const e = {},
    updates = [];
  let writes = 0;
  const state = {
    id: "DGS2",
    metadata: {},
    last_success_at: null,
    next_check_at: null,
  };
  const db = {
    schema: () => ({
      from(table) {
        let updateValue = null,
          columns = "";
        const q = {
          select(c) {
            columns = c;
            return this;
          },
          eq() {
            return this;
          },
          or() {
            return this;
          },
          single: async () => ({ data: state, error: null }),
          insert: async () => ({ error: null }),
          upsert: async () => {
            if (table === "fred_observations") writes++;
            return { error: null };
          },
          update(value) {
            updateValue = value;
            updates.push({ table, value });
            return this;
          },
          then(resolve) {
            resolve({
              data: columns === "id" && updateValue ? [{ id: "DGS2" }] : [],
              error: null,
            });
          },
        };
        return q;
      },
    }),
  };
  vm.runInNewContext(compile("lib/macro/sync.ts"), {
    exports: e,
    Date,
    Map,
    Number,
    console: { warn() {} },
    process: { env: { FRED_API_KEY: "test" } },
    require: (n) =>
      n === "node:crypto"
        ? require(n)
        : n === "@/lib/supabase"
          ? { getSupabase: () => db }
          : n === "@/lib/fred"
            ? {
                fredRequest: async () => ({
                  seriess: [
                    { id: "DGS2", units: "Dollars", frequency_short: "D" },
                  ],
                }),
              }
            : n === "./catalog"
              ? {
                  MACRO_CATALOG: [
                    {
                      id: "DGS2",
                      restricted: false,
                      frequency: "daily",
                      sourceUnits: "Percent",
                      historyYears: 10,
                    },
                  ],
                }
              : { loadSeries: async () => ({ observations: [] }) },
  });
  const result = await e.syncMacro();
  assert.equal(result.ok, false);
  assert.equal(writes, 0);
  assert.ok(updates.some((u) => u.value.error));
  assert.ok(updates.some((u) => u.value.lease_token === null));
});

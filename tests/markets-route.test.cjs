const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const compile = (p) =>
  ts.transpileModule(fs.readFileSync(p, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
const market = {};
vm.runInNewContext(compile("lib/marketWorkspace.ts"), { exports: market });
function route(fetch, env = {}) {
  const api = {};
  vm.runInNewContext(compile("app/api/markets/route.ts"), {
    exports: api,
    process: { env },
    AbortSignal,
    console: { warn() {} },
    fetch,
    require(name) {
      if (name === "@/lib/marketWorkspace") return market;
      if (name === "@/lib/macro/store") return {storedMarketRow:async()=>null};
      if (name === "next/server")
        return {
          NextResponse: { json: (body, init) => Response.json(body, init) },
        };
      if (name === "next/cache")
        return {
          unstable_cache: (fn, keys, config) => {
            assert.equal(config.revalidate, 60);
            return fn;
          },
        };
      throw Error(name);
    },
  });
  return api;
}
test("provider failures retain every allowlisted instrument as unavailable without samples", async () => {
  let calls = 0;
  const api = route(async () => {
    calls++;
    throw Error("network");
  });
  const r = await api.GET();
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(calls, 44);
  assert.equal(d.rows.length, 50);
  assert.ok(d.rows.every((r) => r.value === null && r.points.length === 0));
});
test("feed bounds provider concurrency and supports mixed source success", async () => {
  let active = 0,
    max = 0;
  const api = route(
    async (url) => {
      active++;
      max = Math.max(max, active);
      await new Promise((r) => setTimeout(r, 1));
      active--;
      if (url.includes("stlouisfed"))
        return Response.json({
          observations: [
            { date: "2025-01-02", value: "4.2" },
            { date: "2025-01-01", value: "4.1" },
          ],
        });
      return Response.json({
        chart: {
          result: [
            {
              timestamp: [1735689600, 1735776000],
              indicators: { quote: [{ close: [100, 101] }] },
            },
          ],
        },
      });
    },
    { FRED_API_KEY: "test" },
  );
  const d = await (await api.GET()).json();
  assert.ok(max <= 8);
  assert.equal(d.rows.filter((r) => r.value !== null).length, 50);
});

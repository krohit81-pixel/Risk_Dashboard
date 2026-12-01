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
function route(fail = false) {
  const api = {},
    calls = [];
  vm.runInNewContext(compile("app/api/markets/chart/route.ts"), {
    exports: api,
    URL,
    AbortSignal,
    console: { warn() {} },
    fetch: async (url) => {
      calls.push(url);
      return fail
        ? new Response("", { status: 429 })
        : Response.json({
            chart: {
              result: [
                {
                  timestamp: url.endsWith("interval=1d")
                    ? [1735689600, 1735776000]
                    : [1735722000, 1735722300],
                  indicators: { quote: [{ close: [100, 101] }] },
                },
              ],
            },
          });
    },
    require(name) {
      if (name === "@/lib/marketWorkspace") return market;
      if (name === "next/server")
        return { NextResponse: { json: (b, i) => Response.json(b, i) } };
      if (name === "next/cache")
        return {
          unstable_cache: (fn, k, config) => {
            assert.equal(config.revalidate, 60);
            return fn;
          },
        };
      throw Error(name);
    },
  });
  return { api, calls };
}
test("chart validates periods before any provider request", async () => {
  const { api, calls } = route();
  for (const period of ["", "1Y", "invalid"])
    assert.equal(
      (
        await api.GET(
          new Request("https://example.com/api/markets/chart?period=" + period),
        )
      ).status,
      400,
    );
  assert.equal(calls.length, 0);
});
test("1D and 1W use allowlisted intraday queries and preserve timed bars", async () => {
  for (const [p, range, interval] of [
    ["1D", "1d", "5m"],
    ["1W", "5d", "30m"],
  ]) {
    const { api, calls } = route();
    const d = await (
      await api.GET(
        new Request("https://example.com/api/markets/chart?period=" + p),
      )
    ).json();
    assert.equal(calls.length, 4);
    assert.ok(
      calls.every((u) => u.endsWith(`range=${range}&interval=${interval}`)),
    );
    assert.equal(d.period, p);
    assert.equal(d.rows[0].points.length, 2);
  }
});
test("provider limits never become fake chart points", async () => {
  const { api } = route(true);
  const d = await (
    await api.GET(
      new Request("https://example.com/api/markets/chart?period=1D"),
    )
  ).json();
  assert.ok(d.rows.every((r) => r.value === null && r.points.length === 0));
});

test("long periods request daily bars, retaining dates rather than intraday timestamps", async () => {
  for (const [period, range] of [
    ["3M", "3mo"],
    ["6M", "6mo"],
    ["YTD", "1y"],
  ]) {
    const { api, calls } = route();
    const d = await (
      await api.GET(
        new Request("https://example.com/api/markets/chart?period=" + period),
      )
    ).json();
    assert.equal(d.period, period);
    assert.equal(calls.length, 4);
    assert.ok(calls.every((url) => url.endsWith(`range=${range}&interval=1d`)));
    assert.ok(
      d.rows.every(
        (r) =>
          r.points.length === 2 && r.points.every((p) => !p.date.includes("T")),
      ),
    );
  }
});

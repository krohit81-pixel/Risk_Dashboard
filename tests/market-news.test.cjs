const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const e = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("lib/marketNews.ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  { exports: e, require, URL, Date },
);
const now = Date.parse("2026-12-01T12:00:00Z");
const item = (
  title = "Bank stocks rise",
  link = "https://example.com/news",
  date = "Tue, 01 Dec 2026 10:00:00 GMT",
) =>
  `<rss><channel><item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item></channel></rss>`;
test("RSS yields dated linked source headlines without invented dates", () => {
  const r = e.parseMarketNews(item(), "Test", now);
  assert.equal(r.length, 1);
  assert.equal(r[0].source, "Test");
  assert.equal(r[0].publishedISO, "2026-12-01T10:00:00.000Z");
});
test("RSS rejects unsafe links, DTDs, invalid or old dates and malformed XML", () => {
  for (const xml of [
    item("X", "javascript:alert(1)"),
    item("X", "https://example.com", "bad"),
    item("X", "https://example.com", "Tue, 01 Dec 2020 10:00:00 GMT"),
    "<!DOCTYPE rss>" + item(),
    "<rss>",
  ])
    assert.equal(e.parseMarketNews(xml, "Test", now).length, 0);
});
test("news selection deduplicates and limits to five recent-first headlines", () => {
  const stories = Array.from({ length: 8 }, (_, i) => ({
    title: `Stock ${i}`,
    url: `https://example.com/${i}`,
    source: "Test",
    publishedISO: new Date(now - i * 60000).toISOString(),
  }));
  const r = e.selectMarketNews([...stories, stories[0]]);
  assert.equal(r.length, 5);
  assert.equal(r[0].title, "Stock 0");
});

import { XMLParser, XMLValidator } from "fast-xml-parser";
export interface MarketHeadline {
  title: string;
  url: string;
  source: string;
  publishedISO: string;
}
/** RSS is untrusted: reject entities/DTDs, unsafe links and missing dates. No invented news. */
export function parseMarketNews(
  xml: string,
  source: string,
  now = Date.now(),
): MarketHeadline[] {
  if (
    xml.length > 1000000 ||
    /<!DOCTYPE|<!ENTITY/i.test(xml) ||
    XMLValidator.validate(xml) !== true
  )
    return [];
  const doc = new XMLParser({
    ignoreAttributes: true,
    processEntities: true,
  }).parse(xml);
  const items = doc?.rss?.channel?.item;
  const rows = Array.isArray(items) ? items : items ? [items] : [];
  return rows.flatMap(
    (item: { title?: unknown; link?: unknown; pubDate?: unknown }) => {
      if (
        !item || typeof item.title !== "string" ||
        typeof item.link !== "string" ||
        typeof item.pubDate !== "string"
      )
        return [];
      const time = Date.parse(item.pubDate);
      if (
        !Number.isFinite(time) ||
        time > now + 300000 ||
        now - time > 72 * 3600000
      )
        return [];
      try {
        const url = new URL(item.link);
        if (
          !["https:", "http:"].includes(url.protocol) ||
          url.username ||
          url.password
        )
          return [];
        url.hash = "";
        const title = item.title
          .replace(/<[^>]*>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#39;|&apos;/g, "'")
          .trim()
          .slice(0, 250);
        return title
          ? [
              {
                title,
                url: url.toString(),
                source,
                publishedISO: new Date(time).toISOString(),
              },
            ]
          : [];
      } catch {
        return [];
      }
    },
  );
}
export function selectMarketNews(stories: MarketHeadline[]): MarketHeadline[] {
  const seen = new Set<string>();
  const urls = new Set<string>();
  return stories
    .filter(s => /\b(stock|stocks|shares?|equities|markets?|nasdaq|dow|nifty|sensex|kospi|earnings|ipo|merger|acquisition|banks?|banking|fed|treasury|bonds?|nvidia|apple|microsoft|amazon|oil|gold|yen)\b|s&p/i.test(s.title))
    .sort((a, b) => Date.parse(b.publishedISO) - Date.parse(a.publishedISO))
    .filter((s) => {
      const key = s.title.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (seen.has(key) || urls.has(s.url)) return false;
      urls.add(s.url);
      seen.add(key);
      return true;
    })
    .slice(0, 5);
}

"use client";
import { useEffect, useState } from "react";
import type { MarketHeadline } from "@/lib/marketNews";
export function MarketNews({
  refreshKey = 0,
  onLoadingChange,
}: {
  refreshKey?: number;
  onLoadingChange?: (loading: boolean) => void;
}) {
  const [stories, setStories] = useState<MarketHeadline[] | null>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    const desktop = window.matchMedia("(min-width: 1280px)");
    const load = () => {
      if (!desktop.matches) return;
      setFailed(false);
      onLoadingChange?.(true);
      fetch("/api/markets/news", { signal: c.signal, cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then((d) => setStories(d.stories))
        .catch((e) => {
          if (e.name !== "AbortError") setFailed(true);
        })
        .finally(() => {
          if (!c.signal.aborted) onLoadingChange?.(false);
        });
    };
    load();
    desktop.addEventListener("change", load);
    return () => {
      c.abort();
      onLoadingChange?.(false);
      desktop.removeEventListener("change", load);
    };
  }, [refreshKey, onLoadingChange]);
  return (
    <section className="rounded-xl border border-line bg-ink-800 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-fg">
          Latest market & stock news
        </h3>
        <span className="text-[10px] text-steel">RSS</span>
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-fg-muted">
        Up to 5 recent headlines · CNBC / Yahoo Finance · cached 1 min · source
        reporting, separate from AI briefing
      </p>
      {failed || stories?.length === 0 ? (
        <p role="status" className="mt-4 text-xs text-fg-muted">
          Recent headlines unavailable. No sample news shown.
        </p>
      ) : stories === null ? (
        <p role="status" className="mt-4 text-xs text-fg-muted">
          Loading headlines…
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {stories.map((s) => (
            <li key={s.url} className="py-3">
              <a
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium leading-relaxed text-fg hover:text-steel hover:underline"
              >
                {s.title} ↗
              </a>
              <p className="mt-1.5 text-[10px] text-fg-muted">
                {s.source} ·{" "}
                <time dateTime={s.publishedISO}>
                  {new Date(s.publishedISO).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
                {Date.now() - Date.parse(s.publishedISO) > 86400000
                  ? " · over 24h old"
                  : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

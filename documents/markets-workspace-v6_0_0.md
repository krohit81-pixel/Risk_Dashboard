# v6.0.0 — Desktop Markets workspace

First v6 increment. At 1280px and above, Markets widens to 1600px and adds a terminal-inspired three-column workspace. Smaller screens retain the existing compact Markets sections and do not fetch the new desktop feed. Other tabs retain their widths. No production deployment is part of this change.

## Data and calculations

`GET /api/markets` is separate from `/api/dashboard`; it never runs editorial/AI generation. Fixed allowlist: 14 global indices, 11 US sector ETFs, 6 US-listed bank shares/ADRs, 8 FX/commodity/volatility instruments, and 6 FRED rate/credit series. Yahoo chart daily bars over `range=1mo`; a current-session bar may be incomplete. Latest vs preceding valid daily observation is a percentage change, including legitimate zero moves. This new parser does not change the legacy quote helper or its callers.

FRED: DGS2, DGS10, DGS30, SOFR, BAMLC0A0CM, BAMLH0A0HYM2. Levels are percentages; changes are basis points (percentage-point difference ×100). Only existing `FRED_API_KEY` is needed; Yahoo needs no app API key. No new environment variables or database migrations.

The fixed 1M SVG compares S&P 500, Nasdaq, FTSE and Nikkei where available, normalizing to their earliest common dated observation. UTC bar dates, local-currency price returns, no FX conversion, no dividend adjustment, no forward filling. Final observations can differ by exchange; this is not a synchronized portfolio return. Source links and row observation dates accompany quotes. Futures are futures, ADRs are ADRs, ETFs are sector proxies. Positive/negative colours indicate direction, not risk judgement.

Server cache: Next `unstable_cache`, 60-second revalidation; route forced dynamic to prevent build-time freezing. At most 8 concurrent requests, 7-second provider deadline, maximum 7 batches. Missing/invalid/nonfinite data becomes unavailable, never a sample or a zero price. Observations over 4 calendar days old are flagged stale (simple heuristic, not an exchange calendar). Provider errors log symbol/status without URLs/keys. No persistent per-instrument last-good store: a successful refresh can replace formerly available rows with unavailable rows. Existing Next cache may serve its previous response during background revalidation; fetched time remains visible.

CRO prompts are standing discussion questions, explicitly not generated findings. Existing qualitative heat map and weekly editorial context remain below the workspace; the new sector performance map is separate. Existing detailed sections can still use labelled sample fallbacks.

## Verification and limitations

Meaningful parser tests cover zero changes, null/NaN/infinite/nonpositive prices, missing data, FRED gaps and basis points, common-date comparisons and staleness. TypeScript, existing provider tests and Python newsletter tests are included in validation. Browser checks cover desktop dark/light, mobile compact layout, and provider/error/unavailable states.

The local environment has no FRED key, and Yahoo returned HTTP 429 from its public chart endpoint. Consequently live market success is not established here; populated layout verification uses clearly separate browser test fixtures, never application fallback prices. Provider availability on Vercel must be checked before production approval. Free Yahoo endpoints can change or rate-limit; a supported provider may eventually be needed. This iteration adds no authentication or rate-limiting layer; the feed is read-only and allowlisted, with server caching, and contains no portfolio or personal data.

## Expanded watchlist and headline panel

Adds India Sensex (alongside Nifty 50), Korea KOSPI, Shanghai Composite, Singapore STI, Australia ASX 200 and Euro Stoxx 50. 45 allowlisted instruments in total. A right-column headline panel calls a separate `/api/markets/news` endpoint: CNBC Markets and Yahoo Finance watchlist RSS fetched concurrently, 6-second deadlines and a 1-minute cache. Filters for stock/market/banking-related headline keywords and selects up to five deduplicated headlines, newest first, restricted to the previous 72 hours. These are recent source headlines, not AI-ranked materiality judgements. Publications older than 24 hours are labelled. No summaries, AI calls, invented news, credentials or database changes. RSS parsing rejects DTDs, unsafe links and missing/invalid/future dates. CNBC returned HTTP 403 in this Cloud environment, so live RSS availability remains a preview verification item.

## Manual refresh

Refresh Markets reloads both quote and headline endpoints without LLM calls. The quote refresh button is disabled during its request and the last data remains visible. Both endpoints use a 60-second revalidation cache to limit upstream traffic; cached responses may be returned while Next refreshes them in the background. Opening Markets or reloading the page also requests the feeds; no automatic polling is enabled. Editorial regeneration and scheduled editorial jobs remain separate.

## v6.0.1 — Chart periods

Adds 1D (latest available local exchange session, 5-minute bars) and 1W (last five trading sessions, 30-minute bars) alongside the default 1M daily-bar comparison. The two short views call a separate allowlisted `/api/markets/chart?period=1D|1W` endpoint for four indices, with 60-second caching, concurrent provider fetches and 7-second deadlines. Switching period fetches only chart data; Refresh Markets also refreshes the selected short chart. No LLM calls or changes to watchlist return periods.

Intraday bar timestamps are retained rather than collapsed to a day. Short comparisons normalize each index from its own first available bar because Tokyo, London and US sessions need not overlap. Axis times are UTC; final session dates appear in the legend. This is not a synchronized cross-market return or previous-close daily return. 1M retains the common-date baseline. Missing observations are unavailable, not sampled or forward-filled; a closed exchange can show its last available session. Rapid period changes abort obsolete requests and pending data is not relabelled as the new period.

## v6.0.2 — Mobile Markets

The market workspace now loads at every screen width. Phones and tablets show the chart/sector performance first, then global indices, FX/headlines and rates/banks/CRO prompts in a single column. Desktop retains its three-column arrangement. Watchlists initially show five instruments below desktop width with an explicit View all / Show fewer control; desktop shows every row. Chart geometry adapts below 640px, using a 360-unit view box and compact UTC time labels; the legend wraps prices and session dates. Period, refresh and expansion buttons have 44px minimum touch height. Both price and news endpoints load on mobile, while existing caching, provenance and zero-LLM refresh behaviour are unchanged.

## v6.0.3 — Longer chart periods and global banks

Adds 3M and 6M with daily bars, and YTD using each index’s final valid closing observation before January 1 as its return baseline (including the first trading day’s move). YTD requests one year of daily history to obtain that baseline; a missing baseline makes that series unavailable. Monthly comparisons retain the common-date baseline. These are local-currency price returns, not total returns or FX-adjusted returns. Only the four chart indices are fetched, on selection and refresh, with period-specific 60-second caching. Six period buttons wrap into a mobile grid.

Adds UBS (UBS), Barclays (BCS ADR), MUFG (MUFG ADR), SMBC Group (SMFG ADR), and Nomura (NMR ADR) to the US-listings bank watch. The full feed now has 50 instruments, of which 44 are Yahoo symbols. Each refresh adds only five Yahoo requests compared with v6.0.2. No LLM calls, database changes or new API keys.

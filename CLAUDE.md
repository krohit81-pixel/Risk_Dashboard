# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A mobile-first (iPhone Safari, add-to-homescreen) morning risk briefing for a global-bank CRO,
personalized to Mizuho. Next.js 14 App Router, TypeScript, Tailwind, single client page
(`app/page.tsx`) driving four tabs (Home / Markets / Research / Learn) plus a Settings panel
reached from a header hamburger button. Focused provider tests — see Verification below.

**Starting a fresh session? Read this file top to bottom, then skim the two reference docs in
`documents/` (currently `engineering-reference-v5_17_1.md` = file-by-file/technical map, env
vars, gotchas, backlog; `risk-dashboard-master-context-v5_17_1.md` = product, principles, working
relationship). `README.md` has the per-version changelog. Older `documents/*_v5_5_2` / `_v5_10_2`
/ `_v5_14_2` pairs are superseded history — kept, not deleted. `documents/knowledge cards/` is
source material for the Mizuho Knowledge Repository, unrelated to app docs.** Hosting/repo:
GitHub `krohit81-pixel/Risk_Dashboard` (public) → Vercel project `global-risk-dashboard`, live at
https://global-risk-dashboard.vercel.app.

**v5.17.2 addendum:** `documents/gemini-migration-v5_17_2.md` updates the v5.17.1
reference pair for Gemini 3.5 Flash-Lite and deployment requirements. Older model names
in historical release notes describe their release, not the current default.

## Working agreement with the owner (Rohit)
- Rohit architects and directs; he does not write code. **Recommend → approve → build**: for
  anything large/invasive/ambiguous (new feature, restructuring, placement decisions), explore the
  code first, propose a plan (EnterPlanMode + AskUserQuestion for genuine forks), get sign-off,
  then build. Small, unambiguous fixes just get done.
- **Diagnose before fixing** — state the root cause, verified against actual code/logs, not memory.
  `vercel logs <url> --since 2h --query <term> -x` reads production function logs; that is how
  the Stock Health bug was found. Claims like "is X static/dynamic" get checked in code.
- Say plainly what was NOT verified (e.g. no local `GEMINI_API_KEY`, so live LLM paths can only be
  checked against production after deploy; the browser-preview pane can't drive a native file
  picker; `computer` clicks in that pane sometimes time out — use `javascript_tool` to click).
- Honest labelling over polish: derived/approximate data says so in its own copy (Indian metals
  aren't MCX prints; uranium has no Indian market; "as of" = analysis date, not a live quote).
- Parked ≠ deleted: prefer a reversible env-var gate (Daily Risk Brief) over ripping code out.

## Ship pipeline (used for every change-set)
`git checkout -b <type>/<name>` → edit → `rm -rf .next && npx tsc --noEmit` → bump
`lib/version.ts` + `package.json` (must match) → CLAUDE.md note if architecture/gotchas changed →
commit (multi-paragraph message, trailer `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`)
→ `git checkout main && git merge --no-ff <branch>` → `tsc` again → `git push origin main` →
`git branch -d <branch>` → `vercel --prod --yes`. Never `git add` the untracked scratch files.
Temporary verification routes must NOT start with `_` (Next.js private folders silently 404) —
name them e.g. `app/testfoo/page.tsx` and delete before committing.

## Commands

```bash
npm install
npm run dev      # http://localhost:3000 — runs with zero API keys (sample/curated fallbacks)
npm run build    # production build
npm test         # mocked Gemini text/vision requests and Anthropic fallback (no keys/network)
python3 -m unittest discover -s tests -p 'test_*.py'  # newsletter model/request tests
npm run lint     # next lint (not auto-run; ESLint isn't configured with a preset yet — first
                  # run prompts an interactive setup, so it's not CI-safe as-is)
```

Focused provider regression tests now cover the v5.17.2 migration. Run them alongside
TypeScript validation. **Verification in this repo includes `npx tsc --noEmit`** —
run it after any change and treat a clean pass as the bar before calling work done. A full
`npm run build` also works but requires live env vars (Supabase, FRED, etc.) or it can hang on
data-fetching steps in a sandboxed/offline environment — prefer `tsc --noEmit` for iteration.

## Versioning convention (do this on every change)

The repo bumps a version on essentially every change-set, in two places kept in sync:
- `lib/version.ts` → `APP_VERSION` (renders in the header — current: see that file; last documented release is 5.17.2, Gemini migration)
- `package.json` → `"version"` (must match `APP_VERSION` exactly — these have drifted before; double-check both when bumping)

Follow semver-ish judgment: bug fixes / visual tweaks bump the patch (5.6.3 → 5.6.4), a
restructure or new feature bumps the minor (5.6.5 → 5.7.0). Check `git log --oneline` for the
existing cadence and commit-message style before picking the next number.

## Architecture

### The two-clock model
This is the single most important thing to understand before changing data flow:

- **Live data spine** (indicators, market quotes, FRED macro series) refreshes on every request
  — `app/api/dashboard/route.ts` calls `fetchIndicators()` fresh each time (`revalidate = 0`).
- **Editorial layer** (CRO Conversation themes, Editorial Intelligence, Japan & Asia Watch,
  weekly summary) is generated **on a schedule** (Vercel Cron, see `vercel.json`), frozen for
  the day, and read from storage (`lib/snapshotStore.ts` / `lib/snapshotEngine.ts`) — it is
  **not** regenerated on page load. A manual "Regenerate" action exists (`/api/regenerate`,
  surfaced in Settings → Generation History) for on-demand re-runs.

Don't wire new editorial-style content into the live per-request path; it belongs in the
generation pipeline (`lib/intelligence.ts`, `lib/snapshotEngine.ts`) so it stays frozen/cheap.

### Daily Risk Brief email (V5.13, ON HOLD as of V5.13.2)
After the daily cron (`app/api/cron/editorial/route.ts`) saves a snapshot successfully, it
best-effort-builds a PDF covering the same content as the Home tab (Daily Risk Brief, What
Changed, Top Developments, CRO Conversation, Editorial Intelligence, Japan & Asia Watch, Radar)
and emails it to `DAILY_BRIEF_RECIPIENT_EMAIL`.

**V5.13.2 — parked, not deleted.** All of the code below is still fully built and working (it
shipped and was verified sending real emails), but the feature is switched off by default —
explicit request to hold it before deciding whether to keep it. Gated by a single check at the
top of `sendDailyBriefBestEffort()` in `app/api/cron/editorial/route.ts`:
`process.env.DAILY_BRIEF_ENABLED !== "true"` short-circuits with `{attempted:false, ok:false,
note:"on hold..."}` before building the PDF or touching email at all — the daily snapshot
generation itself is completely unaffected either way. To resume (even just to test): set
`DAILY_BRIEF_ENABLED=true` in Vercel env vars (alongside the existing
`DAILY_BRIEF_RECIPIENT_EMAIL`/`IMAP_*` vars, which don't need to change) and redeploy — no code
edits needed. If this is ever confirmed as permanently unwanted, the deletable surface is:
`lib/dailyBriefPdf.tsx`, `lib/dailyBriefEmail.ts`, the `sendDailyBriefBestEffort` helper + its
call site in `app/api/cron/editorial/route.ts`, the `nodemailer`/`@react-pdf/renderer`
dependencies, and the `DAILY_BRIEF_*`/`SMTP_*`/`IMAP_*` env vars (the latter only if
`api/cron-bloomberg.py` no longer needs them either — check that first, it's a shared mailbox).

Two deliberate design choices worth knowing about the parked implementation itself:

- **PDF engine is `@react-pdf/renderer`, not headless Chromium.** A real browser printing an
  actual app page would have matched the app's Tailwind styling exactly, but adds a ~50MB
  Chromium dependency and a browser-launch step to a serverless cron function — explicitly
  traded away for a smaller/faster/more reliable deploy. `lib/dailyBriefPdf.tsx` is therefore a
  **separate** layout in react-pdf's own styling API (`StyleSheet.create`, not Tailwind), hand-
  matched to the same light-theme color tokens `app/globals.css`'s `.light` block uses (so it
  reads as the same visual family, not a re-skin) — any future palette change there should be
  mirrored here by hand, there's no shared source.
- **Content depth (V5.13.1):** the first version matched a card's default-open state only
  (lenses/questions/talking-points omitted, to keep the email short) — reverted after explicit
  feedback that the omission wasn't wanted. `GoDeeperBlock` in `lib/dailyBriefPdf.tsx` now renders
  the full "Go deeper" layer (lenses, signals-to-watch chips, questions leadership may ask, the
  talking-point/follow-up pair, and "what I should understand") for both CRO Conversation
  (`ThemeCardPdf`) and Japan & Asia Watch (`JapanSection`), styled with the same left-accent-border
  treatment as the print/PDF convention elsewhere in the app — always fully expanded, nothing
  behind a toggle, matching the rest of this codebase's collapsed-in-app/expanded-in-print rule.
  Also V5.13.1: "Also on the Radar" items (`RadarSectionPdf`) hyperlink out to `RadarItem.url`
  via `@react-pdf/renderer`'s `Link` component when a URL exists, falling back to plain text when
  it doesn't — matching the in-app radar chip behavior, previously plain unlinked text in the PDF
  regardless. Note `curatedSnapshot()` (the no-network/offline seed) never populates `radar` —
  that array only fills from the live news pipeline (`buildRadar` in `lib/snapshotEngine.ts`) — so
  section 06 legitimately doesn't appear when previewing against curated fallback data; that's not
  a bug in the link logic.

**Gotcha hit once already:** `lib/overnight.ts`'s `fmtDelta()` uses the proper Unicode minus
sign (`−`, U+2212) for negative deltas — correct and intentional for the live app (renders fine
in the Inter webfont), but `@react-pdf/renderer`'s standard Helvetica silently drops that glyph
entirely, so every negative "What Changed" mover rendered with **no sign at all** ("6 bps"
instead of "−6 bps") until caught. `dailyBriefPdf.tsx`'s `pdfSafeText()` swaps it for a plain
ASCII hyphen, scoped to this PDF path only — don't "fix" it in `lib/overnight.ts` itself, that
would be the wrong direction (the live app is the one rendering correctly). If a future
generated field ever contains other non-WinAnsi Unicode (rare symbols, unusual dashes), expect
the same silent-drop failure mode and route it through `pdfSafeText()` too.

**Sender identity**: reuses `IMAP_EMAIL`/`IMAP_PASSWORD` — the SAME mailbox
`api/cron-bloomberg.py` already fetches newsletters from via IMAP — for SMTP send instead of
provisioning separate credentials (AOL accepts the same email + app-password for both). Vercel
env vars are shared across the Python and Next.js functions in one project, so no duplication
needed. `lib/dailyBriefEmail.ts` fails soft — returns `{ok:false, reason}`, never throws — a
PDF/email problem must never turn an already-successful snapshot save into a failed cron run.
Manual "Regenerate" (`/api/regenerate`, Settings → Generation History) is a **separate** route
that does NOT send this email — only the actual scheduled cron does — so testing/re-running the
editorial generation from the UI can't accidentally spam the recipient.

### LLM provider chain
`lib/llm.ts` tries **Gemini first** (`GEMINI_API_KEY`), and only falls back to
Anthropic (`ANTHROPIC_API_KEY`) if Gemini errors or returns nothing. Neither key present →
curated fallback content, not a broken UI. Any new LLM-generated field should follow the same
pattern: grounded (model may only use supplied source material, never invent), schema-validated
before persistence, and must degrade to curated/static content on failure — generation failures
must never overwrite a last-good snapshot.

### Storage layers
- **Supabase** (`lib/supabase.ts`) is primary for anything that must persist across deploys:
  saved items (`lib/savedStore.ts`), user-added concepts (`lib/userConcepts.ts`).
- **Vercel KV** holds the frozen daily snapshot, run history, theme-seen tracking, regenerate
  status. Falls back to an in-memory store when KV isn't provisioned (fine for `npm run dev`,
  not durable on serverless).
- **localStorage** (client-only) holds UI state: `CollapsibleSection` open/closed per `id`,
  pinned concepts (`learn:pins`), theme preference (via `next-themes`).
- Everything degrades gracefully with **no env vars at all** — see `.env.local.example` for the
  full progressive-enablement list (FRED → live macro, Marketaux/Finnhub/NewsData → live news,
  Gemini/Anthropic → live editorial writing).

### Navigation structure (`app/page.tsx`)
Single `tab` state: `"today" | "markets" | "research" | "learn" | "settings"`. The bottom nav
bar only lists the first four (labelled Home/Markets/Research/Learn); `"settings"` is reached
only via the header's hamburger button and isn't in the nav bar — that's intentional, not a bug.
Executive/Learning view toggle lives in the sticky header itself (not page content) so it's
"fixed at the top," and only applies to the Home tab's editorial sections (CRO Conversation incl. its "Also today"
editorial cards, Japan & Asia Watch) — the header toggle itself doesn't render outside Home at all.
Markets/Research/Learn each own a **local** Executive/Learning toggle instead where they need
one (`MarketsRiskThemes`, `ResearchWorkspace`, `SavedList`), independent of the header state.

**`CollapsibleSection` id gotcha:** open/closed state persists in `localStorage` keyed by the
`id` prop (`collapse:<id>`). If you relocate a section between tabs, give it a **new** id — reusing
the old one carries over its old open/closed state, which can make a section render pre-expanded
(or collapsed-and-seemingly-missing) for existing users. This bit us once (v5.6.3); Settings
section ids are now prefixed `settings-*` specifically to avoid colliding with their old
Learn-tab ids.

**Responsive shell (v5.10.4+):** despite "mobile-first," the app was single-width (`max-w-app`,
560px) at *every* viewport, including iPad/macOS Safari windows — there were zero `md:`/`lg:`/
`xl:` classes anywhere in the codebase before this. `SHELL_WIDTH` in `app/page.tsx`
(`"max-w-app md:max-w-2xl lg:max-w-4xl xl:max-w-5xl"`) now widens progressively at standard
Tailwind breakpoints. Three places must all use this exact string or they'll visually
misalign/look narrower than the shell: `<main>` and `<nav>` in `app/page.tsx` (nav is `fixed`,
positioned independently of main), and the full-screen overlay in
`components/learn/ConceptLibrary.tsx` (duplicated as a literal since it's a separate
client component). Any new full-screen fixed overlay needs the same treatment.

**iOS safe-area padding (v5.10.4+):** `.safe-bottom-nav` / `.safe-bottom-content` in
`globals.css` are deliberately separate classes, not one shared `.safe-bottom`. They used to be
the same class applied to both the fixed tab bar and the scrollable content wrapper, which
stacked an extra 1.5rem onto the nav's own padding on top of the home-indicator inset it already
gets from `env(safe-area-inset-bottom)` — a visibly oversized gap below the tab labels on
notched iPhones in standalone/add-to-homescreen mode. `-nav` gets exactly the inset; `-content`
gets the inset plus enough to clear the fixed nav's rendered height, folded into one `calc()`
instead of stacking two paddings.

**Logo assets (v5.10.8, supersedes v5.10.5–7):** the header (top-left of `app/page.tsx`) is
**intentionally logo-free** — just the "Risk Intelligence" title text, no icon/wordmark image.
This was a deliberate visual-cleanup request; don't reintroduce a header logo without checking
first. `public/icons/logo-header.png` was deleted as part of that (it had no other consumer).

**OS-level icons (v5.11.5, supersedes v5.10.7):** `app/icon.png`, `app/apple-icon.png`,
`public/icons/icon-192.png`, `public/icons/icon-512.png` (browser tab / home-screen / PWA
manifest) are now the "RisK Intel" radar/magnifying-glass mark, sourced from
`public/icons/risk intel app icon.png` (note the space in the filename — quote/escape it in any
shell command). That source is a **combined lockup**: the icon glyph sits in the top ~78% with a
"RisK Intel" wordmark stacked below it, on a pre-rounded white "squircle" card baked into the
pixels. None of that is usable as-is for an OS icon — text is illegible at icon sizes, and a
pre-baked rounded-corner card would double up oddly against the corner-mask iOS/Android already
apply themselves — so the glyph was cropped out on its own (bbox-detected by scanning row-density
of non-white pixels for the gap between glyph and text, `y≈975` in the source), re-padded onto a
fresh plain white square, and only *that* gets OS-mask-rounded. Background is white, not black —
a deliberate reversal of the v5.10.7 "black by default" call, because this asset's dark-navy/red
mark is designed for a light backdrop and would go low-contrast on black; the black-default
reasoning was specific to that *previous* asset's own light-on-dark styling, not a fixed rule.

Historical note, kept in case a future logo swap hits the same failure mode: the very first
brand-mark attempt was a soft glow-on-black illustration whose own alpha channel was unusable
(pixels of identical visible brightness randomly read alpha 0 or ~253 right next to each other —
not a real cutout mask), AND whose visual style (letterform shading at similar brightness to its
own ambient glow falloff) made luminance-based key reconstruction structurally unable to produce
a crisp result on white, no matter how the threshold/gamma curve was tuned. Always check a
supplied logo's actual alpha data before trusting it (`numpy` histogram + brightness/alpha
correlation), and don't assume "transparent" or "sharp" without verifying — both were wrong on
the first attempt. (The v5.11.5 asset sidesteps this entirely — it's opaque-on-white, no alpha
channel involved, so the only real work was cropping the glyph away from the wordmark.)

### Risk color semantics (repo-wide convention)
Color always encodes the **direction of risk**, never the raw sign of the number. A falling
S&P is red (risk-off); a falling VIX is green (risk-on). This logic lives per-indicator in
`RISK_ON_RISE` (`lib/overnight.ts`) and `riskUpIsBad` on `Indicator` (`lib/types.ts`) — reuse
these rather than re-deriving color from `trend` directly.

### Content areas and where they live
- `lib/riskEngine.ts` — composite score/status/brief generation from live deltas.
- `lib/intelligence.ts` — the single theme engine (`THEMES`); the radar and CRO Conversation
  both draw from this one set so they can't drift apart.
- `lib/mizuhoTopRisks.ts` / `lib/mizuhoKnowledgeData.ts` — versioned-locally reference data
  (Mizuho's own published positions/top-risk framework), never fetched at runtime; the
  "Mizuho lens" interpretation and Settings → Mizuho Reference both read from here.
- `lib/concepts.ts` (curated glossary) vs `lib/userConcepts.ts` (user-added, Supabase-backed) are
  deliberately separate — Concept Library (Learn tab) renders both together but they're different
  data sources with different CRUD paths (`/api/concepts` is user-concepts only).
- `app/api/cron/editorial/route.ts` / `app/api/cron/weekly/route.ts` — the scheduled generation
  entrypoints; protected by `CRON_SECRET`.
- `api/cron-bloomberg.py` (repo root, **not** under `app/`) — a separate Python cron job for
  newsletter ingestion, deployed as its own Vercel function (see `vercel.json` `functions`);
  `requirements.txt` at repo root is for this script, not the Next.js app.

### Research workspace export — Full vs Share (v5.11, entry point fixed in v5.11.1)
`analyzeContent()` (`lib/analyze.ts`) persists the full original source content (pasted text /
fetched URL text / image transcript, untruncated) as `ResearchAnalysis.originalText` →
`SavedItem.originalText` (`lib/savedMappers.ts`). This, plus the already-existing
`layman.whatHappened` and `detail.whatToUnderstand`, feed a "Simple explanation" + "Original
text" pair — collapsed by default wherever an analysis renders live (the Research result card
in `components/research/ResearchWorkspace.tsx`, **and** a re-opened saved analysis in
`components/saved/SavedList.tsx`'s `SavedCard` — both import the identical `CollapsibleNote`
component from ResearchWorkspace rather than each rolling their own, specifically so Learn can't
drift out of sync with Research the way it initially did), but always fully expanded in
print/PDF, matching the existing collapsed-in-app/expanded-in-print convention.

`components/print/PrintItem.tsx` takes a `mode: "full" | "share"` prop: `"full"` is the
established always-everything render (now with those two sections appended); `"share"` is
deliberately minimal — title/date/source, Simple explanation, Original text, **nothing else**
(no category/severity chips, no bank risk, no Mizuho alignment, no Mizuho lens, no focus) — for
sharing an analysis outside the bank without exposing Mizuho-specific framing.

**v5.11.1 lesson:** the mode choice first shipped as a toggle discovered only after already
landing on the print page (defaulting to `"full"`) — which in practice meant nobody ever saw a
choice at all; they just always got Full, indistinguishable from the toggle not existing. Fixed
by moving the decision to where the user actually acts: both export entry points (the Research
result card and the Learn saved-card action row) are now two explicit links,
`/print/item?id=…&mode=full` and `&mode=share`, which `app/print/item/page.tsx` reads to set the
print page's initial mode. The on-page toggle still exists as a way to change your mind once
there, but it's no longer the *only* place the choice is offered. General lesson: a default that
silently wins whenever a control goes unnoticed is indistinguishable from that control not
existing — for a real choice, decide at the point of action, not after.

**v5.11.2 polish pass** (same feature, next round of feedback): `CollapsibleNote` dropped its
parenthetical `hint` text — at phone width, label + hint together wrapped the header onto two
lines, which read as broken rather than descriptive; the label alone ("Simple explanation",
"Original text") is self-explanatory. `stripLeadingUrl()` (`lib/format.ts`) strips a leading
URL-only line from Original Text's display — pasted content very often starts with the URL
itself (iOS share-sheet paste pattern), which is redundant with the source line above; render-
time only, the stored `originalText` stays a verbatim, untouched copy. `PrintItem.tsx`'s
`Section` label style bumped from a faint 10px/neutral-500 to a bolder 11px/bold/neutral-700
(`LABEL_CLASS`), and its footer swapped `AppFooterText` (the live app's data-provider credits —
meaningless for a single-article export) for a print-specific one: "Prepared by Rohit Kohli" +
a one-line note that source articles may be paywalled and the publisher's own terms govern
re-sharing. `SavedList.tsx`'s action row (Read/Export Full/Export Share) compacted to fit one
line at phone width — shorter labels, no emoji, tighter padding.

**v5.11.3 — Share PDF visual redesign, and the "vercel.com footer" non-fix.** Two more rounds
of feedback on the same export:
- The reported "footer with the vercel link" is the *browser's own* print header/footer (URL +
  date + "Page X of Y"), injected into its own reserved margin by Chrome/Safari's print engine
  — not this app. Confirmed by checking: no `@page` rule exists anywhere in this codebase, and
  `PrintFooterText` never includes a URL. It cannot be suppressed from page CSS; it's a
  print-dialog toggle ("Headers and footers") on the browser/OS side, off by the user for future
  exports if unwanted. Don't waste time hunting for an app-side fix if this comes up again.
- Share mode's flat/textual look WAS a real, fixable thing, and got its own visual treatment in
  `PrintItemShare` (`components/print/PrintItem.tsx`) — separate from `PrintItemFull`, which is
  untouched and keeps its plain-document styling on purpose (different job: internal reference,
  not something forwarded). Hierarchy now: "Simple Explanation" is a large colored card (the
  actual value — dominant), "The Mechanics" nests inside it with its own accent border, "Original
  Article Text" deliberately recedes below (bold label, muted/gray body — reference material,
  not the main event). **Gotcha for any future colored print element:** Chrome/Safari print
  dialogs often default "Background graphics" off, which silently drops bg-colors/gradients with
  no error — set `print-color-adjust: exact` (+ `-webkit-` prefix) to force them. Applied once on
  each article root (inheritable) rather than repeated per colored element.

**v5.11.4 — Share PDF type scale, sized for how it's actually read.** These PDFs are opened on
a phone, almost always fit-to-page-width — which shrinks a print-point font size much more than
it looks reviewing the same PDF on a laptop. A "bump it a little" pass would have undersold the
fix; Share mode's sizes went up meaningfully across the board (body copy in the Simple
Explanation card to 19px, Original Article Text body to 16px — was 12px, the smallest thing on
the page despite usually being the longest block anyone reads — headers scaled up to match).
`PrintItemFull` untouched, still the original compact size (internal reference document, not
optimized for phone reading the same way). `PrintFooterText` took a `large` prop rather than a
second component, so Share and Full can each get the right size from one shared source of the
actual copy. General note for this print surface: when sizing anything meant to be read on a
phone from a fit-to-width PDF, size for that shrink — verifying by eye on a laptop-width preview
undersells how small it'll actually read.

**v5.12.0 — source-name derivation fixed at both write and read time.** `savedFromAnalysis()`
used to store `sourceLabel || originalUrl || "Pasted text"` in `SavedItem.sources` — when the
optional manual source-name field (Research paste form) was left blank for a URL-mode analysis,
the raw URL landed in `sources` verbatim, surfacing as an unbroken URL string filling the Share
PDF's source pill (and the equivalent line in Full mode / SavedList). The in-app source *chip*
(`sourceChip()` in `components/saved/SavedList.tsx`) never had this bug — it always derived a
friendly site name (`cnbc.com` → "CNBC") via its own `siteName()` helper — so the fix was to
extract that helper to `lib/format.ts` as `siteNameFromUrl()` and use it everywhere `sources` is
read or written, not just in the one place that already worked. Fixed at the mapper (new saves
get a clean `sources` value) AND at every display site (`PrintItem.tsx`'s `SourceLine` and Share
header, `SavedList.tsx`'s "Source:" line) — the display-site fix matters because it also rescues
*already-saved* items whose `sources` still has the old raw-URL value baked into their stored
JSONB payload; the mapper fix alone wouldn't have touched those.

### Markets tab — Emerging Risks & Implications, merged (v5.12.0)
Used to be two separately-scrolled sections, `EmergingRisks.tsx` (id `"emerging"`) and
`BankImplications.tsx` (id `"implications"`), that always covered the exact same 5 themes —
`BankImplication.riskId` is a documented 1:1 link to `EmergingRisk.id`, guaranteed by
`lib/weeklyEngine.ts`'s `mergeMarkets()`, which builds `implications` FROM the emerging-risks
list (`EMERGING_RISKS.map(...)`) rather than as an independent array. Reading them meant
cross-referencing "Persistent Inflation" in one list against "Persistent Inflation" again in the
other. Both retired; `components/MarketsRiskThemes.tsx` renders one card per theme (risk read up
top, its five bank-implication lenses underneath), wired in under a **new** `CollapsibleSection`
id (`"riskthemes"`, neither of the two old ones — see the id gotcha above).

This also added the section's first-ever Learning path: `EmergingRisk.noteLayman` and
`BankImplication.layman.*` already existed on the type (unused — `lib/weeklyEngine.ts`'s
generation prompt never asked for them, and no UI read them), so the actual work was (1)
prompting for `noteLayman` + a `layman` twin of all five implication areas in the weekly re-rate
call, with every field falling back through model → curated base's own layman → executive text
if even that's missing, so a cell is never blank; (2) rewriting `IMPLICATIONS_BASE`
(`lib/fallbackData.ts`) — previously 3 generic market-scenario entries with no `riskId` at all,
usable only before the first weekly job had ever run — into the same 5-entry, risk-keyed shape
`mergeMarkets()` produces, each with a full layman twin; (3) giving `MarketsRiskThemes` its own
local Executive/Learning toggle, matching the established pattern (`ResearchWorkspace`,
`SavedList` each own their state rather than reaching for the header's) rather than wiring into
the header toggle, which per the Navigation structure note above deliberately doesn't reach
Markets at all.

### Home tab simplification + Markets absorbs data-heavy sections (v5.17.0)
Home had grown to 6 top-level sections (one nesting a 7th) and felt dense. Explicit request to
simplify, plus a direct question worth answering precisely rather than assuming: **why separate
sections for Today's CRO Conversation and Editorial Intelligence — what's the difference in
article type?**

**Answer, read from `lib/snapshotEngine.ts`'s generation prompt, not assumed:** there isn't a
topical/category split (not macro-vs-company, not US-vs-international). Each day's up-to-5
story clusters each become **either** a full theme **or** a leaner editorial card, never both —
one story, one treatment. Editorial cards are explicit overflow, only generated when there are
more qualifying clusters than themes that day. Typical day: 3-5 CRO Conversation cards (always
present, full "Go deeper" — lenses/signals/questions/talking-points, Mizuho alignment), 0-2
Editorial cards (only on busier news days, leaner — first-order/second-order/key-takeaway, no
Go-deeper). Same generation pass, same "today's coverage," just full-depth vs. supplementary-
breadth for the same kind of story — no principled reason for a second section header.

**What changed, all in `app/page.tsx` (no data/generation-logic changes at all):**
- **Merged** — the standalone "Editorial Intelligence" `CollapsibleSection` is gone; any
  editorial cards now render directly inside "Today's CRO Conversation," below a light "Also
  today" divider, after the ranked theme cards. Renders nothing extra on the (typical) days with
  zero editorial cards. Neither `CroConversation.tsx` nor `EditorialIntelligence.tsx` changed —
  same props, same components, just re-wired to share one section.
- **Removed from Home, not replaced** — the nested "Show all indicators" sub-section (16-of-18
  indicators, plain tone-tile grid, `components/WhatChanged.tsx`) was a plainer duplicate of
  content Markets' "Key CRO Dashboard" (`CroDashboard.tsx`) already covers in full (all 18,
  across Market Indicators/Economic Releases/Japan Watch) with sparklines and trend arrows.
  `components/WhatChanged.tsx` deleted outright — no other consumer. Home's "What Changed" is
  now just the top-5-movers grid (`WhatChangedOvernight`), unchanged itself.
- **Moved to Markets** — "Top Developments" (`components/TopDevelopments.tsx`, fed by
  `lib/riskEngine.ts`'s `buildDevelopments`) is data/quant-flavored (live indicator deltas + 2
  curated risk items), same spirit as "Emerging Risks & Implications" already there — now
  Markets section 02, right after Key CRO Dashboard. New `CollapsibleSection` id
  (`"topdevelopments"`, not the old Home `"developments"` id) per the established
  `CollapsibleSection` id-relocation gotcha. `buildDevelopments()` itself and its other call site
  (the on-hold Daily Risk Brief PDF, `app/api/cron/editorial/route.ts`) are completely
  untouched — this was purely a UI-placement move.

**Resulting Home**: Morning Brief (always visible) → 01 What Changed (movers only) → 02 Today's
CRO Conversation (themes + any editorial cards) → 03 Japan & Asia Watch (collapsed, unchanged)
→ 04 Also on the Radar (collapsed, unchanged, still conditional on `radar.length`).

**Resulting Markets**: 01 Key CRO Dashboard → 02 Top Developments (new) → 03 Japan Watch → 04
Global Risk Heat Map → 05 Emerging Risks & Implications → 06 Indian Market — Metals.

### Markets tab — Indian Market: Metals (v5.14.0)
New section 05, `components/IndianMetals.tsx`, rendering gold/silver/copper in the exact same
card/grid format as section 01's "Market Indicators" (`components/CroDashboard.tsx`'s `Grid`,
now exported specifically so this section could reuse it instead of duplicating card markup).

**Data source, and why it's an approximation, not an exact quote:** there's no free/no-key
Indian commodity-exchange (MCX) feed available to this app. `lib/indianMetals.ts` instead reuses
the same no-key Yahoo Finance `quote()` (`lib/markets.ts`) the rest of the app already relies on
— COMEX Gold (`GC=F`, USD/troy oz), COMEX Silver (`SI=F`, USD/troy oz), COMEX Copper (`HG=F`,
USD/lb), plus a live USD/INR quote (`INR=X`) — and converts to the units India's metal market
actually quotes in: gold ₹/10g, silver & copper ₹/kg. A single latest FX rate is applied
uniformly across value/previous/history (isolates the metal's own price move rather than
compounding day-by-day FX drift; a constant multiplier doesn't change % deltas or trend
direction either). This tracks the same international benchmark MCX prices are set off of, but
is **not** the literal MCX print — real domestic prices run higher once import duty, GST and
dealer premium stack on top. Said plainly in the section's own copy rather than presented as an
exact quote.

Kept deliberately **out of** the main `Indicator[]` (`fetchIndicators()`/`data.indicators`) —
these aren't risk-engine inputs (`computeScore`, the Mizuho CRO framing, etc. never touch them),
just a standalone price ticker, so they travel as their own `DashboardData.indianMetals` field
and render in their own section rather than folding into (and re-sorting) the general Market
Indicators grid. `riskUpIsBad` still follows this app's usual risk-color convention even though
the section itself isn't risk-framed: gold/silver `true` (rising precious metals = flight to
safety, matching the existing `gold` indicator's own convention), copper `false` ("Dr. Copper" —
rising copper reads as industrial-demand/risk-on).

Added a new `Indicator.unit` value, `"inr"` (₹ prefix in `lib/format.ts`'s `fmtValue`) —
alongside the existing `"usd"`/`"yen"`, not replacing them; the original `gold` indicator (global
USD spot, Commodities group, section 01) is untouched.

**V5.14.1 — overflow fix + aluminium/uranium, tin skipped.** Six-figure INR values (gold/silver,
₹100,000+) overflowed past the card's own rounded border in the 2-column grid: `IndicatorCard`'s
top row (`components/CroDashboard.tsx`) packed the value + a fixed-width 56px sparkline + trend
arrow onto one unwrapped flex line via `justify-between`, sized fine for shorter US-market values
(`"7,674"`, `"$4,691"`) but not six-digit rupee figures. Fixed generically (benefits every
section using this shared card, not just this one) by adding `flex-wrap` to both rows and
`shrink-0` to the sparkline/arrow group — a value that doesn't fit now drops that group to its
own line at full size instead of spilling outside the card.

Also added while fixing that: **aluminium** (COMEX `ALI=F`, USD/tonne → ₹/kg, same treatment as
copper — reliable daily data) and **uranium**, which needed its own, stronger caveat rather than
the standard "approximation of MCX" one above — India has **no open retail/commodity market for
uranium at all** (government-controlled, Dept. of Atomic Energy; never traded on MCX like the
other four), so its row is labelled "(global, ₹/kg equiv.)" rather than "(India, …)" specifically
to avoid implying a real domestic price exists. The only working Yahoo ticker (`UX=F`, the
CME/UxC U3O8 assessment) is thin — `regularMarketVolume` was 1 on inspection and it carries no
daily close history, only a single `meta.chartPreviousClose` fallback — so its sparkline is
absent even when the row is live; not a bug if it looks static for days, the underlying price is
a periodic industry assessment, not a continuously-traded print.

**Tin was requested too but has no working free ticker** — neither `SN=F` nor `TIN=F` resolve on
Yahoo's chart endpoint (tin has no COMEX/CME futures contract; it's LME-only, which this no-key
source doesn't carry). Left out rather than faked with a synthetic value; would need a paid
metals-data provider to add for real.

### Bank Earnings suite (Settings → 05, 06, 07)
Grown across V5.7.0–V5.10.1 into several files that each have a distinct, non-overlapping job.
Read this before touching any of them — it's easy to update the wrong layer.

| File | Role |
|---|---|
| `lib/bankEarnings.ts` | **Curated fallback baseline** — 15 banks (5 US/5 Europe/5 Asia), hand-maintained. `AS_OF` records how current it is. `plainEnglish` field per bank (jargon-free summary). Update by hand to move the baseline itself forward. |
| `lib/bankEarningsStore.ts` | KV **overlay** on top of the baseline, keyed per bank id (`refreshedISO`, `sourceNote`). `getMergedBankEarnings()` combines baseline+overlay. `clearEarningsOverlay(id?)` reverts one bank (or all) back to baseline — the Reset Earnings recovery path. |
| `lib/bankEarningsRefresh.ts` | The **refresh engine**. Fetches real news per bank via the existing Marketaux/NewsData/Finnhub adapters (no new keys), filters for genuine newer-quarter evidence (`qualifyCandidates`, `isIndexLevelNoise` — see lesson below), then ONE batched grounded LLM call (`interpretWithProvider`) extracts updated figures + a `plainEnglish` twin for every qualifying bank at once. Schema-validated (`isValidResult`) before anything reaches the overlay. |
| `lib/bankEarningsMetrics.ts` | **Separate, hand-maintained** structured/USD-converted numeric layer (profit, YoY growth, CET1, stock reaction) feeding the Compare Banks charts. Traces every figure back to `lib/bankEarnings.ts` plus documented FX rates. **Not** auto-derived from the refresh overlay — update it by hand alongside the baseline, or Compare Banks will visually lag a bank whose text card was just refreshed. |
| `lib/mizuhoQ1Earnings.ts` + `components/learn/MizuhoQ1Earnings.tsx` | Single-bank **deep-dive companion** for Mizuho (Settings → 07), built from the primary results deck rather than news — resolves gaps (credit costs, NPL ratio) that the 05 card flags as unconfirmed. Static, one-off. Established the hand-drawn inline-SVG chart pattern (`rgb(var(--x))` colors, no chart library) — extend it rather than adding a chart dependency. |
| `components/learn/BankEarnings.tsx` | The 05 list UI. Fetches merged data from `app/api/bank-earnings` (not the static file directly, so a refresh shows up without a redeploy). Houses `ReactionPill`'s defensive short-text guard (see lesson below) and the "📊 Compare Banks" entry point. |
| `components/learn/BankEarningsCompare.tsx` | The **Compare Banks** screen (opened via a button atop 05, not a separate Settings section) — ranked/diverging hand-drawn SVG bar charts across all 15 banks in USD, reading `lib/bankEarningsMetrics.ts`. |
| `app/api/bank-earnings/route.ts` | `GET` — merged baseline+overlay, read fresh every request. |
| `app/api/bank-earnings/refresh/route.ts` | `POST` — runs the refresh engine (KV busy-flag guarded, same last-good-kept pattern as `/api/regenerate`). `GET` — status. `DELETE` (`?id=` optional) — Reset Earnings; clears the overlay back to baseline. |

Settings → 06 Generation History has four buttons total: **Refresh** (reload current briefing),
**Regenerate** (re-run today's editorial), **Refresh Earnings** (the engine above), **Reset
Earnings** (the DELETE recovery path). All four record to `lib/runStore.ts`'s `RunRecord` (the
`job` field distinguishes `"editorial" | "weekly" | "earnings"`; `note` carries a short free-text
summary for jobs whose result isn't just ok/fail, e.g. "15 checked · 1 updated").

**V5.10.1 lesson — keep this in mind for any future refresh-style LLM extraction on this repo:**
a live run once let an unrelated general-market headline ("FTSE 100 lifted by miners rally…")
leak into one bank's `stockReaction.changeText`, because a general index wrap-up incidentally
named the bank as a passing gainer — enough to pass the news filter as it stood. Fixed at three
layers, not just the symptom, and any new grounded-extraction field that renders in a small
fixed UI element (a pill, a chip, a badge) should get the same treatment rather than trusting
the prompt alone:
1. **Filtering** — `isIndexLevelNoise` in `lib/bankEarningsRefresh.ts` drops index-wrap-up
   stories (FTSE 100, Nikkei 225, Dow Jones, S&P 500, STOXX 600, Hang Seng, Nasdaq Composite,
   TOPIX) as candidate evidence for a bank unless that bank is actually named in the article's
   own title, not just its body.
2. **Validation** — `changeText` over 24 characters or containing `.`/`;` is rejected outright;
   that bank's update is dropped (last-good kept) rather than accepted into the overlay.
3. **Display** — `ReactionPill` in `components/learn/BankEarnings.tsx` never trusts its input to
   already be short: anything sentence-shaped falls back to a plain Up/Down/Mixed label (full
   text still reachable via a hover tooltip and always visible in the "Market reaction" detail
   box below).

**V5.10.3 lesson — a "0 updated" refresh used to be a black box.** A run could find real,
qualifying news for several banks and still update none of them, with no way to tell whether the
LLM legitimately couldn't confirm hard figures from thin snippets, or a genuine extraction
returned but failed validation — because the prompt told the model to **omit** any bank it
couldn't confirm from `results` entirely, so the reason (if the model even had one) was never
captured. Fixed by making the model return every qualified bank either way (`hasNewQuarter` +
a short `notConfirmedNote` when false), and giving the validation-rejection path its own
`explainInvalid()` reason instead of a bare drop. Both reasons now flow into `RefreshSummary.skipped`
→ `RunRecord.detail` → a secondary line under the run row in `RunHistory` (truncated with a hover
tooltip, same guard shape as `ReactionPill`). Apply the same shape to any future engine in this
repo that can silently accept-or-drop per-item: always capture *why* a drop happened, not just
that it happened.

### Research — Stock Health mode (v5.15.0)
A screenshot-only sub-mode of Research's existing `image` mode, not a new tab or Settings
section (a deliberate placement decision — see the plan this shipped from). Once an image is
attached, a small toggle asks "What is this a screenshot of?" (News/Article vs. Stock
Statistics); Stock Statistics routes the submit to a separate endpoint and result renderer
rather than reusing `analyzeContent()`'s prose-editorial shape, which doesn't fit a benchmarked
metrics table.

**Pipeline (`lib/stockHealth.ts`, `analyzeStockHealth()`), two grounded calls, mirroring the
existing image-analysis two-step shape:**
1. `extractStockMetrics()` (`lib/llm.ts`) — a Gemini-vision call in JSON mode (sibling to
   `extractFromImage`, which only does verbatim transcription) that extracts every visible
   `{label, value}` pair verbatim — no interpretation happens here, and the model is told to use
   `"Unclear"` for illegible values and never invent a metric not shown.
2. A text-only `interpretWithProvider()` call (Gemini-first/Anthropic-fallback, same as every
   other analysis in this app) takes ONLY the extracted pairs — never the image again — and
   produces the full assessment: per-metric meaning/why-it-matters/assessment/benchmark/caveat,
   category bucketing (`valuation | profitability | financialRisk | shareholderReturns | other`),
   key positives/risks/things-to-investigate, and an overall rating.
3. Validated with a `bankEarningsRefresh.ts`-style hand-rolled `isValidResult()`/`explainInvalid()`
   pair before anything renders — this app never renders an LLM result it hasn't shape-checked.
No curated/no-key fallback exists (there's no sensible static fallback for "an arbitrary
user-supplied screenshot") — absent `GEMINI_API_KEY`, the mode returns a clear disabled-state
error rather than fabricating data.

**Display**: `components/research/StockHealthCard.tsx` — `StockHealthCard` (pure content: an
Overall Risk Signal band, the four category sections as compact tap-to-expand tables, an "Other"
bucket for anything uncategorized, then Key Positives/Risks/Things-to-Investigate/Data
Limitations) is reused as-is by both the live Research result (`StockHealthResultView`, which
adds the header + Save/Export chrome) and a re-opened saved item in `SavedList.tsx` — same
one-content-component-two-wrappers pattern already established for `CollapsibleNote`. Tap-to-
expand keeps a 15+ metric page scannable rather than dumping every explanation inline
unconditionally. New `AssessmentPill` (`components/ui.tsx`) reuses `SeverityPill`'s exact color-
token mapping (calm/steel/elevated/stress) for a different label set (positive/neutral/
caution/negative) — no new colors invented.

**Save/Export**: `SavedItem.kind` gained `"stockHealth"` and a nested `stockHealth?:
StockHealthAssessment` field (`lib/savedStore.ts`) — one typed blob, not flattened, since the
shape doesn't map onto the prose fields the rest of `SavedItem` is built around.
`savedFromStockHealth()` (`lib/savedMappers.ts`) follows the same convention as the three
existing mappers. `components/print/PrintItem.tsx` gained a `PrintStockHealth` branch (checked
before the `mode` switch) with a real `<table>`-based `MetricsTable` — the first table-rendering
component in that file. **Full and Share render identically for this feature** — unlike a
Research analysis, there's no Mizuho/risk-lens content to strip for an external audience, so the
usual Full-vs-Share split doesn't apply here.

**v5.15.1 — real bug, hit in production on first real use.** A live extraction on an actual
stock screenshot (8411:JP — Mizuho itself, as it happens) failed validation with "extraction
was malformed" — the initial `explainInvalid()` only checked a handful of top-level fields and
fell through to that generic message for anything else, which is exactly the "always capture
why, not just that it happened" gap CLAUDE.md already flagged once for `bankEarningsRefresh.ts`
and then repeated here. Fixed in two parts:
1. **Diagnosability**: `explainInvalid()` now mirrors `isValidResult()`'s checks field-by-field
   (including which `metrics[i]` row and label failed), so a future failure is diagnosable from
   the server log line alone rather than needing a temporary debugging pass.
2. **The actual bug, found via that improved logging**: the interpretation call's JSON output
   put a purely-numeric-looking value (`15.59`) as a JSON **number** rather than a string, even
   though the prompt asked for a string — because this call re-writes `value` fresh from the raw
   extracted pairs rather than passing the original string through untouched, and a model
   producing new JSON will often type a numeric-looking field as a number regardless of the
   schema hint. `extractStockMetrics()` (`lib/llm.ts`, step 1) had the identical latent bug in
   its own filter. Both now coerce `string | number → string` rather than rejecting the metric
   outright — the value was perfectly good, only its JSON type was "wrong." **General lesson for
   any future LLM-JSON field that looks numeric**: validate leniently (accept and coerce) rather
   than strictly (reject on JSON-type mismatch) — a model asked for `"value": "<string>"` will
   still sometimes emit a bare number for something that reads as a number, and rejecting good
   data over its JSON type instead of its content is the wrong failure mode. `parseLlmJson`'s own
   fence-strip/extraction recovery in `lib/llm.ts` is the same philosophy applied one layer up
   (recover instead of reject), worth reusing again anywhere a new grounded-JSON field is added.

**v5.16.0 — name/date at the top, per-metric update cadence.**
- **Ticker/company name + "as of" date now render at the top of every Stock Health view**
  (`StockHealthCard.tsx` itself, not its wrappers — so it's identical across the live Research
  result, a re-opened saved item, and the print/PDF export). "As of" is `analyzedISO` — when the
  screenshot was analyzed, not a live market timestamp, since the screenshot itself carries no
  visible data-freshness marker; said that way rather than implying real-time.
- **Name reliability fix**: the interpretation call often left `ticker`/`companyName` blank even
  when the screenshot's own page header clearly had one (e.g. "8411:JP") — because that header
  text isn't part of the Key Statistics table the interpretation call actually sees, only the
  extraction call sees the full image. Fixed by having `extractStockMetrics()` (`lib/llm.ts`)
  also report a `title` field (any ticker/company text visible ANYWHERE in the screenshot, not
  just inside the stats table) alongside the metrics, which `analyzeStockHealth()`
  (`lib/stockHealth.ts`) now falls back to whenever the interpretation call's own ticker/
  companyName comes back empty.
- **New `StockMetric.updateFrequency` field** (required, free text — "Daily", "Quarterly (with
  earnings)", "Real-time (intraday)", "As of last declared dividend", etc.; not a fixed enum,
  since the right cadence varies too much by metric type for a small closed set) — shown as an
  "Updates: …" line inside each metric's tap-to-expand detail (`StockHealthCard.tsx`) and folded
  into the per-row explanation text in the PDF export (`PrintItem.tsx`'s `MetricsTable`).
- Verified end-to-end against production, not just locally: redeployed, re-ran the user's actual
  8411:JP screenshot through the live endpoint via curl, confirmed `ticker` now resolves to
  "8411:JP" and every metric carries a sensible `updateFrequency` (e.g. P/E "Daily", EPS
  "Quarterly (with earnings)") before shipping the change as final.

**v5.16.1 — a saved item can still legitimately have no name (both extraction steps come up
empty on a tricky/cropped screenshot), and Learn's Saved list showed those as an indistinguishable
bare "Stock — Stock Health" — reported after two such saves both looked identical there.** Two
fixes, not a retrofix of the already-saved rows (their `stockHealth.ticker`/`companyName` are
genuinely empty — there's no name hiding in already-persisted data to recover):
1. **A third, manual fallback.** ResearchWorkspace.tsx's existing "Source name" text field
   (already there for regular Research analyses, to label a share export) is relabeled to "Stock
   name or ticker" when Stock Statistics mode is active, and now also flows into
   `analyzeStockHealth()`'s ticker fallback chain (`data.ticker || extractedTitle ||
   sourceLabel`) as the last resort — so a user who notices a screenshot has no visible
   header/ticker can just type it in before analyzing, rather than the save being permanently
   nameless.
2. **Honest fallback wording for when even that's skipped.** `savedFromStockHealth()`
   (`lib/savedMappers.ts`) no longer titles a nameless save literally "Stock" (indistinguishable
   from any other nameless save) — falls back to `"Stock Health — <analysis date>"` instead, so
   multiple such saves are at least tellable apart in the Learn list.
Already-saved items from before this fix keep their old "Stock — Stock Health" title permanently
(nothing to derive it from) — re-save with the manual field filled in if a real name is wanted
for those specific ones.

### Hosting, crons and Vercel plan (verified Sep 2026)
`vercel.json` crons (UTC): `/api/cron/editorial?slot=morning` `30 22 * * *` (04:00 IST — the ONLY
editorial run; `slotForNow()`/"two slots/day" wording in `lib/snapshotStore.ts` and the route header
is stale, no evening trigger exists), `/api/cron/weekly` `30 0 * * 6`, `/api/cron-bloomberg`
`0 0 * * *` and `30 13 * * *`. `api/cron-bloomberg.py` has `maxDuration: 300`; editorial/weekly/
regenerate/bank-earnings refresh routes declare 180s; research/briefing/migrate 60s; concepts 30s.
**Vercel Pro is NOT required** for this app as of Sep 2026 (checked against Vercel's docs): with
Fluid Compute Hobby's function limit is 300s default AND max (covers every route above); Hobby
allows 100 crons/project but each expression may fire only once/day (all ours do) — the cost of
Hobby is cron timing precision (±59 min window, not exact minute). Confirm Fluid Compute is
enabled in Vercel → Settings → Functions if ever downgrading; personal/non-commercial use fits
Hobby terms. Owner originally upgraded because old Hobby capped duration at 60s.

### Environment variables (all optional; app degrades to sample/curated content without them)
LLM: `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `GEMINI_RETRY_MS`, `DISABLE_GEMINI`,
`ANTHROPIC_API_KEY`, `ANTHROPIC_TIMEOUT_MS`, `LLM_MODEL`. Data: `FRED_API_KEY`, `FINNHUB_API_KEY`,
`MARKETAUX_API_KEY`, `NEWSDATA_API_KEY`, `ALPHAVANTAGE_API_KEY` (Yahoo Finance needs none — also
powers Indian Metals). Storage: `KV_REST_API_URL`/`KV_REST_API_TOKEN`, `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`. Security: `CRON_SECRET`, `MIGRATION_SECRET`. Behaviour:
`RESEARCH_DAILY_CAP` (default 20; Stock Health shares this counter), `ONBOARDING_PHASE`. Mailbox
(newsletter ingest + Daily Risk Brief sender): `IMAP_HOST`, `IMAP_EMAIL`/`AOL_EMAIL`,
`IMAP_PASSWORD`/`AOL_APP_PASSWORD`, `INGEST_SENDERS`, `EXTRA_NEWSLETTERS`, `LOOKBACK_HOURS`.
Daily Risk Brief: `DAILY_BRIEF_ENABLED` (must be exactly `true`), `DAILY_BRIEF_RECIPIENT_EMAIL`,
`SMTP_HOST`, `SMTP_PORT`. **Stock Health requires `GEMINI_API_KEY`** (vision); no fallback.

### Open items / backlog (as of v5.17.1)
- Daily Risk Brief email: parked behind `DAILY_BRIEF_ENABLED`; owner to decide resume vs delete.
  Its PDF (`lib/dailyBriefPdf.tsx`) still mirrors the OLD Home layout (Top Developments and
  Editorial Intelligence as separate sections) — intentionally untouched by v5.17.0; align it if
  the feature is resumed.
- Stale "two slots/day" comments (see hosting note) — cosmetic cleanup offered, not done.
- Tin has no free data path (Indian Metals); Mizuho Knowledge Repository lens still not in the
  daily CRO Conversation; 2 curated Top Developments filler items still hardcoded; Concept
  auto-link (`detectConcepts`) still curated-only; Compare Banks metrics not wired to the
  Refresh Earnings overlay; the two Mizuho top-risk systems not reconciled.
- Stock Health: two Learn saves from before v5.16.1 are titled "Stock — Stock Health" (no name
  data exists to recover); live extraction quality only verifiable in production (no local key).

## Style conventions to match

- Tailwind only, via CSS-variable-backed theme colors (`bg-ink-800`, `text-fg-muted`, `text-steel`,
  `text-calm`/`text-stress`/`text-elevated`, …) defined in `app/globals.css` under `.dark`/`.light`
  — never hardcode hex colors in components, use the existing token names so dark/light both work.
- Text sizes bottom out at `text-2xs` (11px) / `text-[10px]` for dense chip/badge rows; there's a
  `dense` prop pattern on `Chip`/`SeverityPill`/`HorizonPill` (`components/ui.tsx`,
  `components/intel/intelUi.tsx`) for tight card headers — extend that rather than inventing a
  new size scale.
- No icon library is installed; the app deliberately uses either plain unicode/emoji or small
  inline `currentColor` SVGs (`components/shared/NavIcons.tsx`) so nav/badge colors stay
  monochrome and theme-aware without a dependency.

## v6.1.0 — FRED macro history

See `documents/fred-macro-risk-v6_1_0.md` for the Dec 10 assessment, series/licence catalogue, schema, sync and analytics methodology. Macro UI loads only within Markets via a dynamic chunk. New history lives in the existing `risk_dashboard` Supabase schema. Browser reads and Refresh Markets never call FRED or LLMs for this module; the fail-closed bearer-authenticated `/api/cron/fred` handles bounded, frequency-aware syncs. Restricted ICE/S&P history is disabled by default. Scheduled editorial receives dated stored macro facts in its existing LLM call, without extra per-refresh generation.

## v6.1.2 — Newsletter read status

Newsletter ingestion searches Inbox for configured senders regardless of read/unread status.
The precise `LOOKBACK_HOURS` date-header cutoff (production: 24 hours), BODY.PEEK fetches,
and existing 30-day Message-ID deduplication remain in place. Opening mail before cron no
longer excludes it. Successfully processed mail is still marked read.

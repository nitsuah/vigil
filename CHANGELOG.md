# Changelog

## Unreleased

- Feature: queue agent runs of the `/journeys` review, adopt and fix modes; the agent task queue is now stored in the database (new `agent_tasks` table). (#716)
- Change: agent tasks are no longer reported as completed by simulated execution. Without a runtime (`MOTOR_POOL_URL`, which no longer defaults to localhost) they stay queued.
- Security: patched the `ws` (high) and `glob` (moderate) advisories reported by `npm audit` (`ws` 8.23.4, `glob` 15.0.20).
- Security: patched a moderate `minimatch` advisory in a development dependency (GHSA-p9q2-3w37-w9wr).
- CI: the journeys now run on pull requests that change the UI, so a stale screenshot baseline is caught before the nightly run. (#335, #336)
- Feature: click a repo on the PMO relationship map to see its details, what it uses and what uses it; nodes have depth shading and work from the keyboard. (#782, #783)
- Feature: delete stale branches from the dashboard (badge, checklist, confirmation; default, protected and open-PR branches excluded) and clean up hidden repos in one step. (#766, #773, #780)
- Fix: Fix All no longer writes placeholder FEATURES/METRICS files, deploy badges for workflows that do not exist (or `YOUR_SITE_ID` Netlify badges), or a LICENSE nobody asked for; skipped items are listed with the reason. (#668)
- Fix: README screenshots wait for every row's details before capture, so the Docs column is never caught half loaded.

- Ops: hourly uptime check goes red when `/`, `/pmo` or `/test-health` answer with a server error or Cloudflare 1102. (#576)
- Chore: Dependabot skips TypeScript major bumps until `typescript-eslint` and `eslint-config-next` accept 7.x.
- Chore: clear Semgrep SAST findings: pin workflow actions to commit SHAs, add a Dependabot cooldown, pass console format values as arguments, read fix-route templates through `readTemplate`, pass an explicit GCM auth tag length, and build the promo page URL with `pathToFileURL`.
- Refactor: `useRepoActions` is now a thin hook over `hooks/repo-actions/` modules (repo management, template fixes, sync); same return value.
- Refactor: extract EmptyRepoState and DashboardTableHead from app/HomeDashboard.tsx. (#688)
- Light theme with a header toggle: follows the system on a first visit, remembers your choice, no flash on load; contrast fixes apply to both themes. (#763)
- Refactor: theme colour tokens (page background and text, hairline borders, relationship map) ahead of light mode; no visual change. (#763)
- Scoring: the nightly `journeys` practice now counts in the health score; repos with no journeys and no root `package.json` are not marked down. (#716)
- Fix: visitors no longer see AI summaries with no generation date; a stale or cut-off one is regenerated when a signed-in user opens the repo, and summaries get more room to finish. (#574)
- Refactor: extract the logo and title cluster from components/Header.tsx into components/header/HeaderBrand.tsx. (#687)
- Refactor: extract DocStatusDisplay from components/dashboard/RepoTableRow.tsx into repo-row/DocStatusDisplay.tsx. (#683)
- Refactor: split lib/showcase.ts (503 lines) into lib/showcase-yaml.ts (YAML comment stripping and job block parsing utilities) and lib/showcase.ts re-exports them. (#699)
- Refactor: split lib/best-practices.ts — extract branch protection utilities to lib/best-practices-protection.ts (mergeProtection, mergeRequiredFlag, mergeAllowFlag, ProtectionRules, RulesetRule, rulesetRulesToDetails). (#701)
- Feature: "Enable nightly journeys" PR from the Journeys practice, and a "Run journeys now" button on repo details.
- Security: reject non-string file content in the PR helpers and fix-doc route before any allocation or GitHub call (GHSA-rggq-65h6-x3wx). Bugbash 2026-12-13 re-validated the other open advisories as already fixed on main.
- Add unit tests for the OAuth config text helpers and MCP JSON-RPC helpers. (#674)
- Harden visual-docs generation with read-only capture, trusted patch validation, and deterministic screenshot review evidence.
- Add direct unit tests for the weekly-rollup portfolio helpers.
- Refactor: split lib/best-practices.ts (770 lines) into focused modules under lib/best-practices/ (branch-protection, ruleset-matching, badge-detection, workflow-reader, actions-pr-permission). (#680)
- Refactor: split lib/sync.ts (763 lines) into focused modules under lib/sync/ (repo-metadata, metrics-collector, doc-syncer, practice-checker, health-scorer). (#681)
- Refactor: split hooks/useRepoActions.ts into hooks/repo-actions/ modules (PR creation, practice file helpers). (#682)

> 🧭 [vigil](./README.md) · [Features](./FEATURES.md) · [Roadmap](./ROADMAP.md) · [Tasks](./TASKS.md) · **Changelog** · [Metrics](./METRICS.md) <!-- nav -->

All notable changes to Vigil (formerly Overseer) will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- CI: match the Playwright image to the locked package version, so the nightly journeys can find their browsers.

- CI: the daily metrics sync warns instead of failing when the app's GitHub token has no access to a few repos, and the secret scan skips one reviewed test key.
- Fix: Fix All and its previews detect the repo stack from the repo root and no longer emit Node, Docker, vitest, eslint, pre-commit, CI or `.env` templates for a repo without a package.json, never a Dockerfile without a `start` script, and drop the npm block from the Dependabot template; skipped practices are returned with the reason.
- Pages: pin the showcase `expand.js` script to an immutable commit with a subresource integrity hash.
- Refactor: split `app/api/mcp/route.ts` into `lib/mcp/` (tool definitions, handlers, scopes, helpers) and `lib/github.test.ts` into four files by area; no behaviour change, pinned by `tests/mcp-characterization.test.ts`.
- Fix: bundle scripts/visual-docs-readme.mjs into the template store, so the visual-docs best-practice fix reads it with readTemplate() and works on Cloudflare Workers (#658, #644).
- Fix: add templates/.env.example (un-ignored in .gitignore) and point every env_template caller at it, so the Fix All preview, single fix and generation include an environment template (#655).
- Fix: on Cloudflare Workers, the Fix All dialog again shows previews for template-backed practices; preview-templates reads templates from the bundled store (#651, #644).
- Fix: single best-practice fixes, Fix All PR creation and best-practice generation read templates from the bundled store, so they work on Cloudflare Workers; fix-best-practice also points at the real docker/, gitignore/ and pre-commit/ template paths (#652, #644).
- Fix: bundle templates/ into lib/templates.generated.json with a readTemplate() store so template reads work on Cloudflare Workers (#650, part of #644).
- Fix: branch-protection "Fix in Settings" links include the repo owner (#645).
- Fix: the individual best-practice Fix button sends the full owner/repo name to generate-best-practice, so it no longer fails with "Invalid repository owner or name" (#646).
- CI: add PR and weekly full-history Semgrep/Gitleaks scans through the pinned shared security workflow.

- Dependencies: minor and patch updates (14 packages, including `@anthropic-ai/sdk`, `openai`, `vitest` and the Cloudflare and Netlify adapters), with `package-lock.json` resynced (#636).
- Security: override ws to ^8.23.0 (pinned older by the Cloudflare deploy tooling, GHSA-37g9-w4hg-h9qr).
- CI: nightly journeys pin moved to nitsuah/.github#472: if the report upload fails, no issues are filed or closed.

- Showcase audit: `--features-changed YYYY-MM-DD` overrides the git lookup, so spot staleness can be checked against a mounted worktree with no history (#604).
- Showcase audit: each row is labelled from `promo/spots.json` `product`, falling back to the directory name (#603).
- Showcase audit: the features column shows features with a visual over features that need one, plus the exempt count (#602).
- CI: nightly journeys use the shared kit revision that runs tests and issue filing in separate jobs (nitsuah/.github#466). The bot publishing step fails on real git errors and refuses executable files.
- Fix: sync and repo-details failures on Cloudflare Workers. Schema migrations run once per schema version behind a database lock instead of on every new isolate (concurrent requests deadlocked); the GitHub throttling plugin, whose queues were shared across requests, is removed, so a rate-limited request now fails instead of waiting up to 60s and retrying once; single-repo syncs run one at a time and report the failed step when the server returns an HTML error page.
- Logging: logged errors now include their message and code, sync and repo-details failures name the repo, expected GitHub 304/403/404 probes and per-request sign-in lines are debug-only.

- CI: nightly journeys call a pinned shared workflow, and pull request runs use a read-only job. Also, visual docs are generated by a read-only job; a separate job opens the bot PR with a SHA-pinned action.

- CI: add a gated Cloudflare Workers deploy workflow (skipped unless `CLOUDFLARE_API_TOKEN` is set). YAML lives at `docs/github-workflows/deploy.yml` until a `workflow`-scoped token can install it under `.github/workflows/` (#581).

- CI: run the risk guard from the trusted base-branch workflow after bootstrap.

- CI: pull requests now run the shared risk guard check (`.github/workflows/risk-guard.yml`) (#527).

### Added

- Tests for the read-only open-issue snapshot collector, and `docs/ISSUE-COUNT-VERIFICATION.md` with the command to run it (#567).
- Unit tests for `lib/ai-failover.ts`.
- Unit tests for `lib/language-colors.ts`.
- Unit tests for `lib/expandable-row-utils.ts`.
- Unit tests for `lib/doc-health.ts`.
- Unit tests for `lib/github-errors.ts`.
- Unit tests for `lib/health-profiles.ts`.
- Unit tests for the guided-tour step list.

### Fixed

- Journeys: refresh the phone and repo-detail screenshot baselines after the document-state labels changed.
- The showcase audit no longer counts tech stack, deployment, community-standard files, tracked docs, market notes or "last updated" stamps as features; `promo/spots.json` drops 54 such entries and gains Priority-First Tasks Card and Nightly Journeys (#578).
- A cut-off AI summary keeps a complete sentence that ends in an abbreviation such as "U.S." or "etc." (#574).
- AI summaries show when they were generated, a failed generation no longer overwrites the saved summary, and an older cut-off summary is shown up to its last whole sentence (#574).
- Signed-out visitors at an unknown address see the styled not-found page instead of the sign-in page (#575).

- Dashboard sync (full and single-repo) no longer stalls on health checks. One repo's check needed more outbound requests than a Cloudflare Workers invocation allows, so these two flows now run it as three requests, reading files in bulk and batching database writes. Adding a repo, the GitHub webhook and loading the default repos still run every step in one request and can still hit that limit. Stale-branch counts work again.

- Hidden repos can be restored again: push access confirmed by your GitHub token now grants it, since hidden repos are skipped by the sync that used to be the only source of grants.

- Hidden repos have a Delete button that permanently removes them and their stored data from Vigil. It needs push access (or ownership of a repo GitHub no longer has). GitHub is untouched. The next sync adds back a repo that still exists on GitHub, is not archived and matches the current sync filters.

- Report card titles and counters no longer split mid-word on laptop-width screens; header controls wrap to a second line when space runs out (#536).

- Restored the visitor intro and short tour, the row expand button and other dead-end fixes, the mobile install-command wrap and the single security chip, which an out-of-date merge had removed (#536, #537).

- The guided tour skips steps whose target is missing or hidden, finds the sync-all button and the mobile card's actions, and its security step points at the Security card (#569).

- The health strip labels each value and shows one security chip; roadmap and task items render inline code and links; an AI summary cut off mid-sentence is no longer saved as finished (#536).
- Desktop rows have a keyboard expand button; the empty dashboard includes its own sync control; the app has a styled not-found page; reports use fewer columns below 1280 px and larger touch targets on phones (#536).

- Signed-out visitors get a dismissible intro with a legend and a tour button; the tour defaults to 5 manual steps, ignores backdrop clicks, can be resumed, and highlights the copy of a control that is on screen (#536).

- Health strip chips explain themselves on tap or keyboard; document status shows each name and state in words, on phones too; the Metrics card says its values are self-reported from METRICS.md, counts them as values, and keeps full dates instead of the year (full dates appear after each repo's next sync) (#570, #571, #572, #573).
- Cloudflare branch builds no longer fail at the preview step: `wrangler.jsonc` has an empty `previews` block.

- The daily metrics sync now reaches every tracked repo on Workers Free, where it used to stop with "Too many subrequests" after a few. `POST /api/metrics/sync` syncs one batch within a counted budget of 40 subrequests (GitHub requests and Neon queries) and returns a repo-id cursor that `metrics-sync.yml` follows until `done`. A first backfill too large for one call resumes from the newest update it read. The workflow fails if any repo fails; because its log is public, private or unverified repos are shown by id and errors as categories (full detail stays in the Worker logs). Temporary `-ghsa-` advisory forks are no longer synced by this job or queued by the dashboard sync (#456).
- Signed out, the header logo is a home link and AI summaries have no clear button; the sign-in page links back to the public demo; the Tasks counter keeps one total when done items are shown (#536).

- Showcase page: stills recaptured with repo tiers; new stills for tier filtering, the AI before/after preview and the health trend; the videos' lack of speech and the vertical cut's burned-in captions are stated (#577, #579, #580).
- Showcase page quick start lists the required settings and the local OAuth callback, splits configure from run, wraps long commands, embeds the visual-practices clip, and has readable small grey text (#537).
- `FEATURES.md` matches the current guided-tour length and the sign-in rules for `/api/context` and `/api/mcp` (#536, #543).
- The repo health-trend lookup works again for both short and full repository names.
- API routes return a short, fixed message when a request fails; details go to the server log.
- Signed-out demo views now show a sign-in note in place of the Security and Best Practices panels.

- Bound large-repository health-sync pagination: PR review-thread follow-ups share a five-request budget, zombie branches stop at three pages, issue labels at two pages, and contributor scans at 100 results (#494).

- Repository sync no longer sticks at "Step 1 of 2" on Cloudflare Workers: it is client-driven and chunked. `POST /api/sync-repos` lists and queues the repos, `POST /api/sync-repos/batch` does the awaited work (3 repos per metadata call, 1 per health call, inside the 50-subrequest cap), and the dashboard drives the loop with one retry per batch, skip-and-record on a second failure, cancel on unmount and resume after a reload. Runs left in `metadata` by the old background sync are restartable (#305).
- The nightly PMO journeys mock `/api/pmo/journeys` in the demo fixture, so the Nightly Journeys section renders fixed rows instead of a load error; PMO and relationship-map baselines refreshed (#335, #336).

### Security

- CI/deploy badge URL patterns (GitHub Actions, GitLab, CircleCI, Travis) are now linear, segment-based expressions instead of lazy wildcards.

- Badge detection in README content now uses a linear-time scanner with input and tag-length caps (`lib/badge-scan.ts`) instead of backtracking regular expressions.
- Anonymous context and repo-detail reads now match default repos by full name (owner-qualified), and agent task reads and receipts are scoped to the signed-in user's stable GitHub id instead of email. Sessions created before the stable id was captured must sign in again to use agent tasks; legacy receipts are claimed by matching email the first time their owner lists receipts.
- `/api/mcp` rate limiting now keys on the platform-provided client address (`x-nf-client-connection-ip`, override with `MCP_CLIENT_IP_HEADER`), authenticates before counting successful requests, throttles failed authentication separately, and bounds its in-memory table.
- `/api/mcp` rate limiting now keys on the platform-provided client address (`x-nf-client-connection-ip`, override with `MCP_CLIENT_IP_HEADER`, which must be a platform-set header; `cf-connecting-ip` is the fallback, and callers with neither share a stricter bucket), authenticates before counting successful requests, throttles failed authentication separately, and bounds its in-memory table.
- `npm run showcase` no longer disables git's repository-ownership check or runs signature verification when reading a checkout's origin and commit dates; a foreign-owned checkout is inspected only with `SHOWCASE_TRUST_REPO=1` (that directory only), and pager/fsmonitor helpers are off.
- Saved chat threads are keyed on the signed-in account's stable GitHub id instead of email; a session that is still loading or has no stable id keeps threads in memory only. Existing email-keyed threads migrate once.
- Saved chat threads are keyed on the signed-in account's stable GitHub id instead of email; a session that is still loading or has no stable id keeps threads in memory only. Existing email-keyed threads migrate once, bound to the first account id that claims the email.
- `/api/seed-defaults` now requires a signed-in session (no longer exempt from the login check) and no longer returns upstream error text.
- `/api/seed-defaults` now requires a signed-in session (no longer exempt from the login check) and no longer returns upstream error text; each user may trigger a run once every five minutes.
- Markdown previews only load images from an allowlist of hosts (`lib/safe-image.ts`); other images render as their alt text. An `img-src` Content-Security-Policy header (netlify.toml) enforces the same list.
- Markdown previews only load images from an allowlist of hosts (`lib/safe-image.ts`); other images (including badges from hosts not on the list) now render as their alt text. An `img-src` Content-Security-Policy header (netlify.toml) enforces the same list; the policy must be mirrored in the Cloudflare config if the Cloudflare Workers move (#452) lands.
- Repo grants now lapse after an hour unless re-verified against GitHub with the user's own token: due grants are re-checked (a bounded number, oldest first) when the dashboard lists repos, renewed on success and removed when GitHub no longer shows the repo.
- Repo grants now lapse after an hour unless re-verified against GitHub with the user's own token: due grants are re-checked (a bounded number, oldest first) when the dashboard lists repos, renewed on success and removed only when GitHub answers not found (rate limits, abuse, SAML and retry-after responses are inconclusive). The pass runs after the response is sent, at most once every five minutes per user.

- Changing shared repo settings (hide, unhide, type, summary, roadmap links) now requires a repo grant and targets the single granted repo by id; adding a repo updates settings by its full name.

- **Fixed (critical):** the roadmap, tasks, features and metrics parsers no longer let a repository document run JavaScript on the server through a `---js` front-matter fence. Front matter is now parsed as YAML/JSON only (`lib/parsers/front-matter.ts`); other languages are treated as no front matter.

- Per-tool authorization on `/api/mcp` and `/api/context` (#345): optional least-privilege keys via `MCP_SCOPED_KEYS` (scopes `repo:read`, `portfolio:read`, `security:read`, `relationships:read`, `relationships:write`); `MCP_API_KEY` stays the all-scope admin key; keys compared in constant time; an authenticated key lacking a tool's scope gets 403, unknown tools are denied; ACL matrix in docs/MCP.md.

### Added

- Unit tests for `resolveDocTargetPath` (#498).
- Unit tests for `detectTemplateLanguage` (#496).
- Pure rollup logic for the Metrics tab (vigil#456, slice 1): `lib/metrics-rollup.ts` with `classifyAuthor`, `parseParentNumber`, `isoWeekOf`, `isoWeekRange`, and `computeWeeklyRollup`, plus unit tests in `lib/metrics-rollup.test.ts`. No I/O, so later slices (sync, API, UI) build on tested numbers. Parent numbers must be positive safe integers and `isoWeekRange` rejects nonexistent week labels (W00, W53 in 52-week years).

- Delivery metrics tables for the Metrics tab (vigil#456): `gh_issues`, `gh_prs`, `weekly_rollups`, and `metrics_sync_state` in `database/schema.sql` with foreign keys to `repos`, check constraints on state/author_type, and indexes for time-series queries.

- Daily delivery-metrics sync for the Metrics tab (vigil#456, slice 3): `lib/metrics-sync.ts` maps GitHub issues and PRs to rows, upserts them idempotently, rebuilds the weekly rollups from the earliest touched week, and keeps a per-repo `since=` cursor (advanced only after a successful run) with `lib/github-cache.ts` ETags. `POST /api/metrics/sync` (bearer `METRICS_SYNC_SECRET`, system `GITHUB_TOKEN`) is called daily by `.github/workflows/metrics-sync.yml`; the four metrics tables are now also in the runtime migrations (`lib/schema-migrations.ts`).

- Metrics scorecard and overview API (vigil#456, slice 4): `lib/metrics-scorecard.ts` (`buildScorecard`: this week against the mean of the previous 4 weeks, good/bad direction per metric, bug inflow vs fix flag; `sumWeekly` for the portfolio series) and `GET /api/metrics/overview` returning `{ scorecard, series, repos, weeks, filters }` with `repos`, `label`, `authorType` and `weeks` filters. It lists only repos the viewer can open, like `/api/pmo/overview`.

- `/metrics` page (vigil#456, slice 5): weekly scorecard, burn-up, opened-vs-closed and lead-time charts (inline SVG, no new dependency), a per-repo table, and repo / label / author-type / range filters kept in the URL for shareable links. `GET /api/metrics/overview` also returns `available` (the repos the viewer may filter on). A Metrics link sits next to PMO in the header.

- Weekly metrics digest (vigil#456, slice 6): the portfolio `GET /api/context` now returns `metrics` (`week`, `scorecard`, and a markdown `digest` from `lib/metrics-digest.ts`) for the repos the caller can see, so the weekly state-of-the-union shows the same numbers as `/metrics`. If the metrics tables cannot be read, `metrics` is `null` and the rest of the context is unaffected.

- Journeys health on repo details (last nightly run, flaky count, `@feature` coverage, open `bot:journey` / `bot:review` issues from the `bot/journeys` branch) and a PMO rollup that flags repos whose nightly journeys are red. Read server-side through the signed-in user's token (`/api/repos/[name]/journeys`, `/api/pmo/journeys`).

- Security health badge ("Sec NN%") in the repo health row, scored with the same inputs as the Health Breakdown popup; "Sec —" when the repo has not been security-checked yet (vigil-340).

- Link-preview tags completed for the live app and GitHub Pages showcase: canonical URL, `og:url`, and Twitter title/description/image on Pages; app home/login page-specific `alternates.canonical` (not inherited from the root layout) plus a shared 1200×630 Open Graph image (`public/og-1200x630.jpg`, `site/assets/og-1200x630.jpg`) center-cropped from the existing poster. Live app `metadataBase` / README / Pages “live demo” / `promo/spots.json` `live` point at `https://vigil.nitsuah.io` (custom domain live 2026-10-25).
- Showcase rollout completed: Pages and `/brag` spots are live for vhs, skyview and nitsuah-io, and Actions PRs are enabled for vigil, fire and motor-pool (2026-10-15).
- Showcase board: rendered and published `visual-17s` (17 s, Visual Docs check from the Best Practices card, then the fix PR) to `site/assets/`, via a new `visual` extra scene in the `brag-30s` composition. Its copy says Visual Docs is scored. Videos 5/7 → 6/6.
- Showcase board: `promo/spots.json` now mirrors `visual-17s` on `visual-docs-signal` and marks `metrics-tracking` `visual: none` (a sub-item of documentation tracking, which already covers METRICS.md). Linked 38/59 → 38/58; the remaining visible gaps need captures.
- An `actions_pr_permission` check ("Allow GitHub Actions to create and approve pull requests"), scored only when a visual-docs workflow needs it, with the `gh api` command as its handoff; an informational `journeys` practice; and `visual_setup` per repo in `/api/context`.
- Six DB-free Playwright journeys in `e2e/journeys/` (dashboard sort, repo details, chat proposal, PMO open work, relationship map, phone card) with 12 Linux baselines, `npm run test:journeys`, and `.github/workflows/journeys.yml`, which runs them nightly through nitsuah/.github's reusable workflow and files deduplicated `bot:journey` issues.
- Sort repos by tier — T1 Critical → T2 Important → T3 Standard → T4 Low → Untiered (null) always last; direction toggle (↑/↓); tie-break by repo name (A→Z) for stable ordering. Controls apply to both desktop table and mobile card list, with a compact "Sort" select in the header and a Tier sort button in the desktop table's Repository header.

### Changed

- **Changed:** skip all Netlify builds (site kept as rollback only; Cloudflare is primary) (#565).
- **Changed:** dependencies refreshed (2026-11-13): the Dependabot minor/patch group (#441), then `next` and `eslint-config-next` 16.4.6 plus in-range minor/patch lockfile updates (`@anthropic-ai/sdk` 1.8, `openai` 7.56, `lucide-react` 1.72, `@playwright/test` 1.65 (journeys image moved to `playwright:v1.65.0-jammy` to match), Tailwind 4.3.5 and others). `npm audit` reports 0 vulnerabilities. Major bumps (ESLint 10, TypeScript 7, jsdom 31) are deferred.
- Tests lock in that the visual-docs recipe PR is diagrams-only safe for repos with no UI.
- **Changed:** `.nvmrc` is now `22`, matching `engines.node` (22.x), CI and the Dockerfile. Netlify builds read `.nvmrc`, so the production server handler was still being built and run on Node 20, which is end-of-life.
- **Changed:** `netlify.toml` gains a production-only `ignore` command, so a push to `main` deploys only when something outside docs, tests, CI config or promo assets changed. Each production deploy costs 15 Netlify credits, and docs/test-only merges no longer spend them. Deploy previews are unaffected, and a missing `CACHED_COMMIT_REF` makes the check fail open so the build still runs.
- `visual_docs` is now scored. Healthy means CI regenerates the screenshots and diagrams and the README embeds them. Each row (screenshots, diagrams, videos, Pages) shows its own grade. A row offers the recipe PR (which now includes `docs/VISUAL_DOCS_HOWTO.md`) when CI alone can fix it; otherwise it shows a `/promo` handoff with the repo path and inputs.
- The demo portfolio and API mocks moved from `e2e/visual-docs/screenshots.spec.ts` to `e2e/fixtures/demo-portfolio.ts`, shared by the screenshots and the journeys.

### Fixed

- `/api/version` reports the real commit on Cloudflare Workers: the build falls back to `git rev-parse HEAD` when no CI commit variable is set, so a hand-run `npm run cf:deploy` no longer stamps the Worker `dev`. The post-deploy smoke workflow now polls `https://vigil.nitsuah.io` (it was still polling the retired Netlify site, which answers 503) and explains a `dev` timeout; `netlify.toml` is marked rollback-only (#353).
- The link-preview image (`/og-1200x630.jpg`) and app icon (`/icon.svg`) no longer redirect to `/login`. The proxy matcher's asset exclusions use escaped dots, so look-alike paths still go through the login check. The MCP docs point at the current host (#454, #455).
- Repository sync now reports `partial` for the detailed-health phase and overall completion when a non-fatal step (best practices, community standards, health score) fails for a repo, instead of `success` (#437). `syncRepo()` returns a `partialSteps` count; the repo-level failed count is unchanged and no error text is added to telemetry.
- Unit tests no longer call the live Gemini API: `tests/gemini-health.test.ts` exercises the health-check logic (now `scripts/gemini-health-check.mjs`) through a fake client, and CI's unit-test step no longer receives `GEMINI_API_KEY`. The 10 s live probe was flaking main CI on slow or rate-limited responses; the live check is still `npm run test-gemini-health` in the Netlify build.
- **Fixed:** a refused front-matter fence that sits behind a UTF-8 BOM is now dropped like any other (`lib/parsers/front-matter.ts`), and the parser tests assert that YAML/JSON bodies exclude their fence.
- **Fixed:** `extractBadges` uses bounded character classes and caps its input at 100,000 characters, so a malformed README can no longer cause super-linear regex backtracking.

- **Fixed:** the diff preview bounds its LCS matrix (about 4 million cells); larger inputs match only the identical leading and trailing lines instead of freezing the browser tab (`lib/diff-lcs.ts`).
- **Fixed:** the showcase script's atomic write now creates its temp file exclusively with an unpredictable name (`lib/atomic-write.ts`), so a symlink planted at the temp path is refused instead of followed and truncated.
- **Fixed:** `createPrForFile` and `createPrForFiles` reject file content over 1 MiB (the Contents API limit) before making any GitHub call, so an oversized file can no longer leave a half-created branch.
- **Fixed:** the pre-commit hook's Docker fallback (used in git worktrees, where there is no local `node_modules`) installs its lint dependencies from the lockfile (`npm ci`) and runs the repo's `postinstall` patch (which makes `gray-matter` work with `js-yaml` 5), so parser changes no longer fail there with `Cannot read properties of undefined (reading 'bind')`. A local checkout that installed with scripts disabled still needs `npm run postinstall`.
- **Fixed:** the README HTML-badge scan in `checkBestPractices` finds each `<img>` tag in one linear pass, reads `src`/`alt` from that tag only, and scans at most 200,000 characters, so a malformed README can no longer cause super-linear regex backtracking.

- Pre-commit hook runs lint-staged from git worktrees too: it uses `node_modules/.bin/lint-staged` when present, otherwise lints in a `node:22` Docker container when Docker is running, and otherwise warns and skips (CI still runs lint). Dependencies install into a named volume, so later commits skip the install.
- Metrics and Testing cards put a space between a value and its label (e.g. "2.4992 functions", "151 🟢 Pass") (#313).
- PMO relationships: confirmed links get their own "Confirmed (n)" heading instead of sitting under "Needs review" (#276).
- Visual Docs: "Open visual-docs CI recipe PR" now opens the PR instead of failing with `Unknown practice type: visual_docs`. The `visual_docs` practice is template-driven; `handleFixPractice` now skips the AI prompt chain and POSTs directly to `fix-best-practice` (#315).
- Journeys: refreshed the `open-pmo`, `include-p2-work`, `open-the-relationship-map`, `expand-vigil`, `read-the-repository-stats` and `check-the-roadmap-and-tasks` baselines, which still showed the pre-#320 Tasks card order (P3 before P2) and the pre-#323 relationship-graph edges (2026-10-22).
- **Fixed:** the production `ignore` command now returns 1 (build) when `CACHED_COMMIT_REF` or `COMMIT_REF` is empty, and quotes both. Unquoted, an empty `CACHED_COMMIT_REF` made the shell drop the argument, so `git diff --quiet` compared a commit to the working tree and could exit 0, skipping a production deploy instead of failing open.
- Relationship map: repo-name labels now have a backdrop so edges no longer draw through the text (#277).
- Nightly journeys: the Playwright image is now `v1.64.0`, matching `@playwright/test` 1.64. The 1.63 image had no browser for 1.64, so every journey failed at launch (#300–#304). The journeys workflow also runs on `package-lock.json` changes, so the next bump fails its own PR instead of the nightly.
- Visual Docs: the dashboard sync now reads the visual-named workflows, so a screenshot capture their file names miss (fire's capture from the journeys) grades `ci` instead of `static`. A template step for a missing `playwright.visual-docs.config.*` still doesn't count. The dormant hint now gives the actual reason (no embed, a missing screenshot or diagram embed, or a row CI doesn't regenerate) instead of always saying the README embeds nothing.
- Repo details: the Tasks card opens the highest-priority available group (P0 → P3) and keeps lower-priority groups collapsed (#275).
- `promo/capture.spec.ts` no longer marks `visual_docs` informational (it is scored; only `journeys` is informational), so promo captures stop showing a false "(not scored)" label; `site/assets/card-practices.webp` re-shot. The e2e fixture had the same stale flag, so demo screenshots and journey baselines showed "Visual Docs (not scored)"; it now marks only `journeys` informational and includes a `journeys` row (fixes #292).
- `.env.example` now uses the variable names the app reads (`GITHUB_ID` / `GITHUB_SECRET`, not `GITHUB_CLIENT_*`), drops unused Supabase and `GITHUB_APP_ID` entries, and documents `BYOK_ENCRYPTION_KEY`, `MCP_API_KEY`, `NETLIFY_DATABASE_URL` precedence, and the OAuth callback URL. CI falls back to named dummy OAuth values when the repo secrets are unset.
- Site: the Pages site links the live dashboard from the hero and the install section (#279).
- The visual-docs workflow re-ran on its own merged bot PR (the rendered `.svg` matched its `docs/diagrams/**` trigger), and screenshots captured mid-load differed run to run, so a new "regenerate diagrams and screenshots" PR opened after every merge (#285). The trigger now matches diagram sources only, the template ignores output-only pushes, and every shot waits for loading placeholders to clear.
- The trend mock in the visual-docs and mocked UI suites now matches `?fullName=` (#253 added it), so those runs no longer hit the real route and log 500s (Fixes #278).
- The dashboard's background details prefetch is rescheduled whenever the repo list changes. Before, a repo-list refresh within ~240 ms of load (always in `next dev`, where StrictMode fetches twice) cancelled the pending fetches for good, and those rows kept "synced 12h ago" instead of their docs icon (Fixes #281).

### Removed

- The unpublished `brag-30s` spot entry in `promo/spots.json` (superseded by `hero-37s`; its composition stays as the base for every cut).

### Docs

- **Docs:** FEATURES.md documents chat-driven task operations (`parseTaskOperationProposal`, `POST /api/repos/[name]/tasks`): the five operations, how proposals are parsed and applied, auth and validation, and that every change lands as a PR (#261). `promo/spots.json` maps the new entry to the chat screenshot. The generated `promo/spots.json` is now in `.prettierignore`, so the pre-commit hook no longer reflows it away from `showcase apply`'s output.

### Post-deploy smoke

- **Fixed:** the smoke workflow's wait step fails within a minute when `SITE_URL` has no Netlify site (three site-not-found 404s in a row) and logs each attempt's HTTP status. Before, `curl -f` hid the 404 as "unreachable" and the job timed out after 20 minutes with "deploy timed out". That is how the Netlify rename `ghoverseer` → `gh-vigil` read as a failing deploy on every `main` push from 2026-09-30 until #272 updated the host. The README deploy badge now links the renamed project.

### Netlify host move

- **Changed:** the live site moved from `ghoverseer.netlify.app` to `gh-vigil.netlify.app` (the old host now 404s). The README link, MCP endpoint docs, post-deploy smoke workflow and `playwright.smoke.config.ts` default point at the new host.

### Visual showcase

- **Changed:** the feature spots no longer share an intro and outro. The three 21 s spots each opened on the same 7 s hook and reveal and closed on the same outro, so about half of every spot was identical, and the page gallery read as one video three times. Each spot now plays only its own scenes: `health-17s` (dashboard → inspect → fix), `work-16s` (hook → open work → relationships), `ai-14s` (MCP → per-repo chat). The hero is one 37 s cut (`hero-37s`) through every scene with a single hook, reveal and outro, instead of the spots joined end to end. The vertical short is now `health-17s-vert`.
- **Added:** a `chat` scene (the per-repo chat panel proposing a doc edit; the cursor clicks Apply) captured from the real app with a seeded thread, as an `extraScenes` entry the 30 s base doesn't play. Spots that open on a feature scene show the Vigil wordmark in the corner from frame 0, and their groove starts at once instead of after a hook.

- **Added:** three 21s feature spots (`health-21s` grade and fix, `work-21s` prioritize and connect, `agents-21s` MCP), a narrated 9:16 short (`health-21s-vert`, Kokoro TTS via Hyperframes in Docker, burned-in captions) and a hero reel joined from the spots (`promo/reel.sh hero`). Spots reuse brag-30s's scenes with `"base"` in `spot.json`; each scene's choreography and sound cues are time-mapped into its slot, so a new cut is a scene list, not a new composition.
- **Changed:** the landing page hero is the hero reel; a spots gallery and a per-repo chat section were added. `promo/build.sh <spot> --publish` writes `site/assets/<spot>.mp4`; only `reel.sh --publish` replaces the hero. The spot hook shows the Vigil wordmark from frame 0.
- **Added:** visual-docs screenshots of the per-repo chat (with a doc-edit proposal) and the mobile layout, named after their feature ids so the audit links them.
- **Changed:** `promo/spots.json` marks 144 of 201 FEATURES.md entries `"visual": "none"` (implementation details, check enumerations, tech stack, duplicates), maps the other 57 to screenshots, the architecture diagram and spots, drops the 6 Planned entries, and fills `brand`. The architecture diagram shows the push webhook and the MCP server's 10 tools.
- **Fixed:** the screenshot content check needs its runner and its target in the same workflow job, and ignores trailing `# ...` comments. The audit reports, as info, workflows it couldn't read (a screenshot-/visual-named one keeps its file-name signal), `${{ }}` Pages upload paths it can't resolve, and when no git history is available to check spots for staleness.
- **Added:** `npm run showcase -- audit|apply` checks screenshots, diagrams, videos and Pages against FEATURES.md and `promo/spots.json`. The dashboard shows per-element state, and the landing page uses the shared expand kit with larger screenshots.
- **Fixed:** screenshots made by an in-house pipeline inside a generically named workflow (ats-fill's `ci.yml` screenshot-gallery job) are now `ci`, not `static`. The CLI checks workflow contents for a Playwright/capture step aimed at a screenshots spec, script, folder, visual-docs config or `npm run …screenshots` script; the dashboard infers it from a screenshot-named spec/script plus a Playwright config plus a workflow. In the CLI, jobs that only upload Playwright failure screenshots don't count, and a screenshot- or visual-named workflow file no longer counts on its name alone.
- **Fixed:** FEATURES.md parsing accepts a status tag before the name (``- `[shipped]` **Name** — …``, `- [x] **Name**`), which vhs uses on 42 of its 51 bullets. `[planned]`-tagged items, unchecked `[ ]` boxes and bullets under Planned/Roadmap/Future/In-progress sections (including their subsections) are skipped: there's nothing to show yet.
- **Added:** the audit reports `brand automation: <workflow>` (info, not scored) when a workflow generates store/brand assets such as `store-assets/`, promo tiles or icons.
- **Fixed:** the CLI finds a Pages site in any folder a workflow uploads with `actions/upload-pages-artifact` (nitsuah-io's `github-pages-blog/`, or a build folder such as `out/`), and `apply` uses the same detection, including nested pages, instead of its own folder list.
- **Fixed:** `apply` names the product after the git remote instead of the directory (which was `app`/`target` in Docker), with a `--product <name>` override that also fixes a Pages URL derived from the old name. `apply` sets `pagesDir` to the uploaded Pages folder itself when there is one.

### Repo tiers and Claude Code skill

- **Added:** repository tiers. Each repo can be tagged T1 (Critical), T2 (Important), T3 (Standard) or T4 (Low) from a badge next to its type icon, on desktop rows and mobile cards. Stored in a new nullable `repos.tier` column (self-applied by `ensureSchema`), set via `PATCH /api/repos/[name]/update-tier` (write grant required, `null` clears), filterable in the dashboard filter bar including "Untiered".
- **Added:** MCP `list_repos` accepts a `tier` filter and returns `tier`; `get_repo_health` and `GET /api/context` include it too.
- **Added:** `skills/vigil/` Claude Code skill (`SKILL.md` + `reference.md`): when to use Vigil, which MCP tool answers which question, triage / cross-repo / close-tracked-work workflows, the doc formats the parsers read, and common failure modes. Install steps in the README.
- **Docs:** README documents tiers, the skill, and previously undocumented routes (`update-type`, `update-health-profile`, `fix-security`, `improve-doc`, `suggest-*`, `chat`, `tasks`, `roadmap-items`, `settings/ai-key`, `health`, trend). The project page (`site/`) gains tier, chat/AI, and skill sections.
- **Tests:** `update-tier` route (401, valid tier, clear with null, 400 on unknown, 404 without a grant, 409 on ambiguous name) and `lib/repo-tier` helpers.

### Project page and launch video

- **Added:** GitHub Pages landing page in `site/` (hero video, real UI captures, MCP tool list, install steps), deployed by `.github/workflows/pages.yml` on pushes to `main` that touch `site/`.
- **Added:** `promo/`, a reproducible 30s launch video. It captures the real app against a fictional demo portfolio (`promo/demo-seed.ts`) with mocked APIs, renders frames in Chromium, synthesizes the score and encodes with ffmpeg, all in Docker (`promo/build.sh`).

### PMO: combined repo/work grid and relationship map

- **Changed:** the PMO page's separate "Open work" list and per-repo cards are one "Repos & open work" grid. Each card lists the repo's open TASKS.md items, most urgent first; cards are ordered by the urgency of their work; repos with nothing at the selected priorities collapse into one row.
- **Added:** cross-repo relationship map. Directed edges with a kind, context and evidence (`repo_relationships` table, `/api/relationships`), added and confirmed on the PMO page. MCP tools `get_relationships` and `propose_relationship` (agents propose with evidence, people confirm); edges also appear in `GET /api/context`. MCP server version 0.4.0.
- **Removed:** `GET /api/dependencies` and `DependencyGraph`, which linked repos by shared topics and primary language.

### MCP auth and error codes

- **Fixed:** an MCP client with a missing or empty key (e.g. `Bearer $VIGIL_MCP_KEY` run from PowerShell, where it expands to nothing) was redirected to `/login` and reported "Unexpected content type: text/html". `/api/mcp` and `/api/context` now return a JSON `401` to non-browser clients; browsers still redirect.
- **Fixed:** missing or invalid tool arguments returned `-32603` (internal error). They now return `-32602` (invalid params).
- **Fixed:** an unknown repo on `get_repo_health`, `get_repo_details`, or `get_security_summary` came back as a normal result. It is now flagged `isError: true`.
- **Docs:** PowerShell variant of the `claude mcp add` command in `docs/MCP.md`.

### Sync progress accuracy

- **Fixed:** "Sync All" counted the default repos (vigil, nitsuah-io) twice when the user already owns them. The total overshot (13 counted, 11 synced), so the bar finished at 85%, and both repos got a full second detailed sync. Defaults already in the user's list are now synced once (`defaultReposNotIn` in `lib/sync-filters.ts`).
- **Fixed:** the progress count only advanced during the seconds-long metadata phase, then sat still through the minutes-long health phase, so the bar looked frozen. `completedRepos` now counts repos whose detailed sync has finished (success or final failure).

### Dashboard fixes

- **Fixed:** one grade scale everywhere. The dashboard (`lib/dashboard-utils.ts`) graded 60–69 as "C" and 80–89 as "A", while MCP and `/api/context` (`lib/health-grade.ts`) graded 60–69 as "D". The dashboard now takes its letter from `healthGrade()` (A+ ≥ 95, A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, F), and the grade distribution gains an `A+` bucket. A test asserts the two letters agree for every score from 0 to 100.
- **Fixed:** the header was wider than the viewport, adding a horizontal scrollbar. The collapsed status pills were invisible but still laid out past the right edge; they now collapse to zero width. Hovering the avatar no longer changes anything. Sign-out moved into the expanded profile panel (click the avatar), where it no longer overlaps the avatar or floats detached below the header.
- **Fixed:** a repo whose TASKS.md exists but has no checklist items (e.g. ats-fill) lost its Tasks card entirely, as if the file were missing. It now shows an explicit empty state.
- **Tests:** route test for `update-health-profile` (write grant keyed by `session.userId`, 404 without a grant, 400 on an unknown profile); Tasks empty states; grade-scale parity.

### Session identity fix

- **Fixed:** `session.userId` was a random per-login UUID, not the GitHub numeric id. Without a database adapter, Auth.js v5 sets `token.sub` to a UUID and ignores `profile().id`. So `/api/sync-progress` always 404'd (frozen "Sync All" bar), repo-access checks never matched the grants that Sync All writes under the GitHub id (private repos hidden from the dashboard, PMO, `/api/context` and chat), and single-repo sync and add wrote grants under a throwaway UUID. The GitHub id now comes from `account.providerAccountId` at sign-in (`lib/auth-session.ts`). Sessions from before this fix have no `userId` until the next sign-in.
- **Fixed:** the sync progress poll stopped silently on any non-OK response. It now retries through transient failures and, after ten failures in a row, drops the bar with a "still running in the background" toast.

### Visual docs signal + CI recipe

- **Added:** `visual_docs` best practice: diagrams + screenshots detected from the repo tree, healthy only when the README embeds them; Best Practices panel links to the recipe when missing/dormant. It is scored now (see Unreleased, Changed).
- **Added:** reusable recipe — `templates/.github/workflows/visual-docs.yml`, `scripts/visual-docs-readme.mjs` (rewrites the README's `<!-- visual-docs:start/end -->` block, `--check` for CI), [docs/VISUAL_DOCS.md](./docs/VISUAL_DOCS.md).
- **Added:** dogfood — `.github/workflows/visual-docs.yml` regenerates `docs/screenshots/*.png` from a DB-free Playwright spec (`e2e/visual-docs`, frozen clock) and `docs/diagrams/architecture.svg` from Mermaid, then opens a PR on `bot/visual-docs`; README gains a "Screenshots & diagrams" section.

### Cross-repo task rollup + Claude Code MCP connection

- **Added:** `get_open_tasks` MCP tool (8th tool) — open TASKS.md work across every tracked repo, sorted P0 first, filterable by repos/priority/status/owner, with counts by priority and repo.
- **Added:** `open_work` block (P0/P1 slice + counts) in `GET /api/context`; "Open work" panel on the PMO page backed by session-scoped `GET /api/pmo/tasks`.
- **Added:** TASKS parser captures `priority` (sub-bullet > inline tag > heading) and `owner`; new nullable `tasks.priority` / `tasks.owner` columns (additive migration). Unchecked items under `## In Progress` now count as in-progress.
- **Fixed:** the MCP endpoint was unreachable from any agent in production — `proxy.ts` redirected every session-less request, bearer or not, to `/login`. Bearer requests now pass through to `/api/mcp` and `/api/context`, which validate the key themselves.
- **Fixed:** MCP Streamable HTTP compatibility for `claude mcp add --transport http`: notifications return 202, `ping` is answered, `initialize` negotiates 2024-11-05 → 2025-06-18, and SSE `GET` probes get 405.
- **Docs:** [docs/MCP.md](./docs/MCP.md) — key generation, `claude mcp add` / `.mcp.json` setup, tool guide, TASKS.md priority/owner conventions.

### Health scoring profiles

- **Added:** Repository health maturity profiles: Starter, Production, and Enterprise, with persisted per-repo selection and profile-specific component weights.
- **Changed:** Security scoring now measures both security-control coverage and open findings, so zero reported alerts no longer implies a fully enabled security posture.
- **Added:** Health breakdown profile picker with immediate score recalculation.

### 2026-09-18 → 2026-09-24 (PRs #221–#233)

- **Fixed (P0):** expanding any repo row crashed the dashboard — Postgres NUMERIC fields (`token_density`, `comment_to_code_ratio`) reached the client as strings; coerced via `toFiniteNumber()` with a regression test (#225).
- **Added (P0):** `RowErrorBoundary` around expanded row details (desktop + mobile) so a render error degrades one row instead of the page; `lib/numeric.ts` normalizes every NUMERIC-backed field at the API boundary (#226).
- **Security (P0, CWE-639):** `GET /api/repos` and every by-name route are scoped by repo access (default, verified-public, or `repo_access` grant); a `visibility_verified` column fails closed for repos synced before #221 until re-synced (#226). Repo chat requires auth (#221).
- **Added (P1):** DB-free mocked Playwright suite (`e2e/mocked/ui.spec.ts`) runs in CI; `.github/workflows/smoke.yml` smoke-tests production after each merge once `/api/version` reports the merged commit (#226).
- **Changed (P1):** Overseer → Vigil rebrand finished and the GitHub repo renamed to `nitsuah/vigil` with an idempotent DB row migration (#221, #226); Netlify site intentionally kept at `ghoverseer.netlify.app`.
- **Fixed (P2):** agent task receipts are awaited and failures surfaced instead of fire-and-forget; `reviewThreads`/`refs` GraphQL connections paginate (refs capped at 20 pages) and fail closed on incomplete fetches; mobile repo card no longer nests links inside a `role="button"` wrapper; shared-key rate limiter moved to a Neon table and quota reserved before personal-key fallback calls (#204, #216).
- **Added:** `docs/` folder support for core docs and community standards, incl. `docs/.github/` (#229, #230); navbar refactor — single sync, DependencyGraph moved to PMO, Hidden filter toggle (#228); user-feedback improvements (#232).
- **Removed:** stale `docs/` copies of TASKS/ROADMAP/METRICS/FEATURES (#233) and, in the 2027 planning reset (`pmo-ff`), `docs/CHANGELOG.md` after merging its two root-missing entries (AI failover integration, test model candidates) into this file.
- **Docs:** planning docs reset for 2027 (`pmo-ff`) — completed ROADMAP/TASKS items condensed into FEATURES/CHANGELOG, open 2026 Q3/Q4 items carried into 2027 Q1, breadcrumb navigation + README docs index added.

### Added

- **MCP Server expansion (7 tools):** `list_repos`, `get_repo_details`, `get_portfolio_overview`, `search_repos`, `get_security_summary` added alongside existing `get_repo_health` and `list_tasks`; LIKE metacharacter escaping on `search_repos`; `repos_at_risk` label replaces misleading `repos_with_critical`; `doc_type, "exists"` quoting fix for PostgreSQL reserved keyword; `LIMIT 100` on roadmap sub-query (PR #181)
- **LLM Context Endpoint:** `GET /api/context` provides LLM-optimized JSON for the full portfolio or a single repo; Bearer token or NextAuth session for full access, unauthenticated for default repos only (PR #181)
- **Shared health-grade module:** `lib/health-grade.ts` extracted (`healthGrade`, `buildGradeDist`, `buildCiDist`); `/api/mcp` and `/api/context` now import from it, removing ~40 lines of duplicated grade logic (PR #181)
- **Mobile card layout:** `MobileRepoCard` component renders a compact swipeable card list at `md:hidden`; includes keyboard accessibility (`role=button`, `aria-expanded`, `aria-controls`, Enter/Space handlers); homepage link `aria-label`; native `type="button"` on action buttons (PR #180)
- **Non-disruptive background sync:** Single-repo sync triggers in the background without blocking the UI; `useEffect` timer cleanup prevents memory leaks on unmount (PR #180)
- **Request-version tracking in `useRepoDetails`:** Per-repo version counter discards stale forced-refresh responses; ref updated synchronously to prevent dedup race; timer array collected and cleared on unmount (PR #181)
- **PMO Mode dashboard:** Portfolio-wide roadmap progress at `/pmo`; 4-stage pipeline summary, per-repo health/CI cards, DEV-flow handoff to agent task queue (PR #136)
- **DEV-flow handoff:** One-click handoff button on in-progress roadmap items POSTs to `/api/agent/tasks` and links the returned `agent_task_id` back to the roadmap item (PR #136)
- **Roadmap-to-DEV-flow handoff linkage:** Roadmap items can now be linked to a tracked PR and/or Agent Task Queue entry via `PATCH /api/repos/[name]/roadmap-items/[id]`. Linked PRs and agent tasks are shown as badges; `lib/sync.ts` merges rather than delete+inserts `roadmap_items` so DB-only links survive re-syncs
- **Centralized Gemini Model Discovery:** New `gemini-model-discovery.ts` module provides single source of truth for model configuration
- **Auto-Discovery Fallback:** Automatically searches for working models when configured model fails (tries version 3, 2.5, 2.0, then pro models)
- **Model Caching:** Discovered working models are cached for 1 hour to reduce API calls
- **Unified Environment Variables:** Aligned all code to use `GEMINI_MODEL_NAME` (or `GEMINI_MODEL` as fallback) consistently

### Changed

- Agent instructions (`.github/copilot-instructions.md` and `AGENTS.md`) now require closing tracked work in the same PR: update `TASKS.md`, `ROADMAP.md` and this changelog before the last push, and confirm `git diff origin/main...HEAD --stat` includes them before merge; added `.github/pull_request_template.md` with a "Closes TASKS item(s)" checklist.
- **Health score weights rebalanced:** Best Practices 30% (was 25%), Security 30% (was 10%), Documentation 15% (was 20%), Testing 15% (was 25%), Community Standards 5% (was 10%), Activity 5% (was 10%) — reflects the primacy of security and engineering hygiene (PR #181)
- **E2E tests moved to `e2e/`:** `tests/dashboard.spec.ts` → `e2e/dashboard.spec.ts`; `playwright.config.ts` now uses `testDir: './e2e'` (PR #181)
- **`HealthBreakdown` accessibility:** Native `<button>` replaces `<span role="button">`; `onFocus`/`onBlur` handlers; `aria-describedby` on button and `role="tooltip"` + id on popup; `id` attribute added to popup portal (PR #181)
- **Header mobile input `aria-label`:** Added `aria-label="Repository URL (owner/repo)"` to the mobile add-repo input (PR #181)
- **Repo-detail query batching:** `GET /api/repo-details/[name]` fetches all seven per-repo detail tables in a single `db.transaction([...])` call instead of seven sequential round trips
- **Default Model Updated:** Changed from deprecated `models/gemini-2.0-flash-exp` to `models/gemini-2.5-flash`
- **AI Failover Integration:** Integrated the model discovery system with the existing failover logic (merged from the retired `docs/CHANGELOG.md`)
- **Test Model Candidates:** Updated `test-model-names.mjs` with future-proof version 3 model names (merged from the retired `docs/CHANGELOG.md`)
- **Model Configuration:** All files now import from centralized `gemini-model-discovery` instead of hardcoding strings

### Fixed

- **Test assertion determinism:** `lib/health-score.test.ts` replaced range assertions with exact `toBe(31)` (PR #181)
- **`exists` reserved keyword:** Both `/api/mcp` and `/api/context` now quote `"exists"` in PostgreSQL SELECT to avoid reserved-word parse error (PR #181)
- **Auth variable shadowing in `/api/context`:** `auth` → `authHeader` to stop shadowing the NextAuth import (PR #181)
- **Model String Duplication:** Eliminated hardcoded model strings across multiple files
- **Environment Variable Inconsistency:** Fixed discrepancy between `GEMINI_MODEL` and `GEMINI_MODEL_NAME` usage
- **Health Check Accuracy:** Health endpoint now uses same model as actual generation code

## [1.7.0] - 2025-12-05

### Added

- **Guided Tour System:** 16-step interactive onboarding with spotlight overlay highlighting key features
- **Auto-Advance Tour:** 3-second timer between steps with manual navigation override
- **Smart Row Expansion:** Automatic expand/collapse during tour for Features, Roadmap, Tasks, Documentation, Best Practices, Testing, Community sections
- **Spotlight Effect:** CSS clip-path polygon creating visual cutout with 75% dark overlay
- **Data-Tour Attributes:** Comprehensive element targeting system for tour step positioning
- **Tour Navigation Controls:** Skip tour, manual next/previous with pause on interaction

### Changed

- **Section Highlighting:** Moved data-tour attributes from header divs to wrapper divs for full card highlighting
- **Deploy Badge Prompt:** Updated AI prompt from Netlify-specific to platform-agnostic badge format
- **Tour Flow:** Organized steps into logical groups (columns → expanded sections → controls → status)

### Fixed

- **ESLint Warnings:** Added eslint-disable comments for intentional setState in useEffect
- **Hook Declaration Order:** Converted functions to useCallback to prevent "variable before declaration" errors
- **Email Link in SECURITY.md:** Fixed malformed link to use proper mailto: syntax
- **HealthBreakdown Formatting:** Removed unnecessary blank line at end of metrics array

## [1.6.0] - 2025-12-01

### Added

- **Profile Section Redesign:** Compass rose pill layout (NW, W, SW positions) with rotating glow animation on profile picture
- **Pill Text Expansion:** Right-to-left text expansion (icon first, text appears left) with origin-right scaling
- **Profile Card Width Optimization:** Dynamic padding (`pr-2` collapsed, `pr-16` on hover) for compact default state
- **Filter Dropdown Enhancement:** Colored borders with subtle glows (purple Type, blue Language, fuchsia Fork) for better visual hierarchy
- **Filter Visibility Improvements:** Lighter backgrounds (`bg-slate-700/60`) and increased opacity for better contrast
- **Repository Table Reorganization:** Optimized button placement across Health, Actions columns
- **Clickable Repository Names:** Repository names now link directly to GitHub with hover underline
- **GitHub Link in Stats Section:** Added purple-themed GitHub button to Repository Stats header
- **Play Button in Health Column:** Homepage/demo links now appear as green play button after health shields
- **Refresh Button in Actions:** Moved from Links column to Actions column for better organization
- **Authenticated Sync Button:** Sync all button now only appears when user is authenticated
- **Table Column Cleanup:** Removed redundant Links column header while preserving status icons

### Changed

- **Markdown Rendering Security:** Replaced custom `dangerouslySetInnerHTML` implementation with battle-tested `react-markdown` library
- **HTML Sanitization:** Integrated `rehype-sanitize` plugin for XSS protection in markdown preview
- **GitHub Flavored Markdown:** Added `remark-gfm` support for tables, task lists, strikethrough, and autolinks
- **Dependency Cleanup:** Removed unused `baseline-browser-mapping` package from devDependencies
- **Filter Styling:** Dropdowns now use colored borders at 60% opacity with softer shadows on hover
- **Card Padding:** Profile card optimized from `pr-16` → `pr-4` → `pr-2` when collapsed for space reclamation
- **Button Distribution:** Health column now hosts play button, Actions column hosts refresh/remove buttons
- **ColSpan Adjustment:** Updated table colspan from 8 → 7 → 5 to match actual visible column count

### Fixed

- **XSS Vulnerability:** Eliminated unsafe HTML injection risk in markdown preview component
- **Build Errors:** Resolved multiple missing JSX closing tags in Actions column flex containers
- **Duplicate Buttons:** Removed duplicate play button instances during button reorganization
- **TypeScript Errors:** Fixed className prop issue in ReactMarkdown component by wrapping in div
- **Baseline Browser Mapping Warning:** Eliminated deprecation warnings by removing unused dependency

### Security

- **Markdown Content Safety:** All user-generated markdown now passes through `rehype-sanitize` before rendering
- **Link Security:** All external links include `rel="noopener noreferrer"` for security
- **Event Propagation:** Added `stopPropagation` to prevent unintended row expansion on button clicks

## [1.5.0] - 2025-11-30

### Added

- **PR Preview Modal:** Interactive file selection and preview before PR creation with pick-and-choose functionality
- **AI Template Enrichment:** Context-aware documentation generation using Gemini 2.0 with repo-specific knowledge extraction
- **Diff View Component:** LCS-based Myers diff algorithm for accurate line-by-line change detection between original and AI-generated content
- **Inline Edit/Generate Toggle:** Switch between manual template editing and AI-powered generation in preview modal
- **Gemini Health Monitoring:** Automated CI/CD integration with health check script to detect model deprecations
- **Model Auto-Discovery:** Scripts to find working Gemini models when API changes occur (test-gemini-health, test-model-names)
- **Enrich Template Endpoint:** New /api/enrich-template route supporting doc-type-specific AI prompts (TASKS, CODE_OF_CONDUCT, etc.)

### Changed

- **Gemini API Model:** Migrated from deprecated gemini-pro to gemini-2.0-flash-exp (experimental 2.0 model)
- **Netlify Build Process:** Added npm run test-gemini-health to build command for early failure detection
- **PR Creation Flow:** Now shows preview modal with diff view instead of immediate PR creation
- **Template Prompts:** Enhanced with structure preservation rules (e.g., TASKS headers, CODE_OF_CONDUCT template compliance)

### Fixed

- **Diff Algorithm:** Replaced buggy lookahead matching with proper LCS-based diff (eliminates false positives for identical lines)
- **Production OAuth:** Verified and confirmed working authentication flow on Netlify deployment
- **API Error Rate:** Reduced 500 errors during startup by improving error handling in /api/repos endpoint

## [1.4.0] - 2025-11-30

### Added

- **Detail Panel Redesign:** Complete UI overhaul with three-row layout architecture
- **Left Sidebar Layout:** AI Summary and Repository Stats consolidated in dedicated sidebar
- **Synchronized Expand/Collapse:** Row-level state management for project sections (Row 1), quality sections (Row 2), and standards sections (Row 3)
- **Gradient Backgrounds:** Unique color-coded gradients for all sections (purple AI/Roadmap, orange Features, blue Tasks/Testing, green Standards/Metrics, cyan Repo Stats, amber Documentation, red Issues)
- **Enhanced Health Shields:** Detailed tooltips showing component breakdowns for Community Standards, Best Practices, Testing, Coverage, and Documentation
- **Subsection Support:** Added subsection column to tasks table with migration script and parser support
- **AI Summary Component:** Extracted into dedicated component (AISummarySection) with generate button and dismissible state
- **Repository Stats Static Component:** Created RepositoryStatsSectionStatic with inline metrics and always-visible refresh button
- **Bold Text Parsing:** Created lib/markdown-utils.tsx for rendering **bold** markdown syntax in titles
- **Show More/Less Controls:** Granular controls for showing all quarters/subsections or completed items
- **Language Icon Mapping:** Created getLanguageIcon() helper with compact 2-3 letter labels
- **Health Shield Badges:** Coverage percentage and documentation health badges added to row displays

### Changed

- **Testing Section Header:** Moved coverage progress bar inline with section title for better space utilization
- **Refresh Button Location:** Moved from bottom of detail panel to Repository Stats header (always visible)
- **Type & Language Display:** Split type icon to Repository column (with name), language label to Description column (at end)
- **Features/Roadmap/Tasks Display:** Reversed order to show newest first with expandable card-based layout
- **Default Expansion States:** Row 1 (project) expanded by default, Rows 2-3 (quality/standards) collapsed
- **Section Organization:** Row 1 = Features/Roadmap/Tasks, Row 2 = Documentation/Best Practices/Testing, Row 3 = Standards/Metrics/Issues
- **Dashboard Table:** Removed Type and Language columns (moved to inline displays), enhanced row gradients
- **API Endpoint:** Added subsection field to tasks sync logic in sync-repos and repo sync

### Fixed

- **Array Mutation Warning:** Changed features .reverse() to .slice().reverse()
- **Doc Health Calculation:** Added bot and research repo types to getExpectedDocs()
- **Tasks Table Schema:** Added subsection column with proper index
- **Migration Endpoint:** Created /api/migrate/add_tasks_subsection for database updates

## [1.3.0] - 2025-11-27

### Added

- **OAuth Error Handling System:** Comprehensive error detection for organization access restrictions (lib/github-errors.ts)
- **GitHub Error Parsing:** Detects 5 error types (OAuth restrictions, permissions, not found, rate limits, unknown) with user-friendly messages
- **Auto-Redirect to GitHub:** Automatically opens GitHub OAuth settings when org access restrictions detected
- **Enhanced Error Responses:** API endpoints return detailed error types, instructions, and help URLs
- **OAuth Documentation:** Created GITHUB_OAUTH_ORG_ACCESS.md and OAUTH_ORG_FIX_SUMMARY.md user guides
- **Frontend Error Handling:** Enhanced useRepoActions hook with OAuth detection, toast notifications, and console logging
- **Template Path Debugging:** Added comprehensive logging to fix-doc endpoint for troubleshooting template resolution issues
- **Best Practices Fix Buttons:** Auto-fix for 4 best practices (Dependabot, Env Template, Docker, Netlify Badge) with one-click PR creation
- **Rate Limit Status Endpoint:** New /api/github-rate-limit endpoint to check current GitHub API rate limit status
- **Debug Endpoint:** New /api/repos/[name]/debug endpoint to inspect database records for troubleshooting
- **FUNDING.yml Community Standard:** 10th community standard check with template and auto-fix support
- **Refresh Button in Detail Panel:** Force re-sync individual repos with animated RefreshCw icon

### Changed

- **Error Messages:** Replaced raw GitHub API errors with actionable, user-friendly messages
- **Fix Button UX:** Now shows toast notifications with authorization instructions instead of generic errors
- **API Error Handling:** All fix endpoints now parse and classify GitHub errors before responding
- **Metrics Parser:** Enhanced to normalize percentage formats (both 0.8666 and 86.66% now correctly display as 86.66)
- **Testing Section Display:** Separated metric values from long descriptions with detail text display
- **Features Display Order:** Reversed to show newest features first (most recent at top)
- **Doc Health Calculation:** Removed LICENSE, CONTRIBUTING, and ROUTES.md from health scoring (focus on core docs)
- **Doc Health Tooltips:** Added comprehensive breakdown showing individual document states on hover
- **Doc Counter Badge:** Removed redundant 5/5 badge from Docs column (health states now in tooltip)

### Fixed

- **OAuth Organization Restrictions:** Users now get clear instructions when org blocks OAuth app access instead of cryptic errors
- **Error Context:** Console logs now show detailed error information for debugging template and authorization issues
- **Coverage Score Sync:** Always updates coverage_score in repos table (sets to NULL when no coverage found) to prevent stale values bleeding across repos
- **Batch Sync Coverage:** Sync-repos endpoint now properly extracts and updates coverage_score (was missing this logic)
- **Metrics Duplication:** Removed duplicate metrics that were accumulating from template instructions being parsed
- **Template Content Pollution:** Identified that markdown templates with example data can pollute parsing results
- **Duplicate Metrics Display:** Fixed DELETE before INSERT in metrics sync to prevent accumulation
- **Refresh Not Refetching:** Added force=true parameter to bypass cache when using refresh button
- **Array Mutation Warning:** Changed .reverse() to .slice().reverse() in FeaturesSection component
- **Duplicate Repo Type Detection:** Centralized detection logic to prevent multiple calls per render
- **TypeScript Build Error:** Extended Session interface with accessToken property via module augmentation
- **Windows Line Endings Bug:** Changed markdown parsers to use split(/\r?\n/) instead of split('\n') to handle CRLF line endings
- **GraphQL Rate Limit Type Error:** Added null safety check for data.resources.graphql before accessing properties

## [1.2.0] - 2025-11-27

### Added

- **Smart Links Column:** Issues and Dependabot alerts now show as badge buttons with counts (only when > 0)
- **Dependabot Alerts Button:** New shield icon button linking to /security/dependabot when alerts exist
- **Security Configuration Tracking:** Added Security Detail section to ROADMAP.md tracking 6 GitHub security settings
- **Activity Badge in Health Column:** Moved activity indicator to Health shields as 5th badge with time formatting
- **Health Breakdown Hover:** Interactive tooltip showing all 5 health components on grade letter hover
- **Community Standards Templates:** Expanded Fix buttons to 6 standards (CODE_OF_CONDUCT, SECURITY, LICENSE, CHANGELOG, ISSUE_TEMPLATE, PR_TEMPLATE)
- **Template Health Detection (Phase 4):** Content hashing to detect unchanged/stale templates marked as "dormant"
- **Template Version Tracking (Phase 4):** Track which template version docs are based on with template_version column
- **Malformed Detection (Phase 4):** Detect docs with template markers like "TODO:" or <50 characters
- **Contributor Analytics (Phase 5):** Track contributor count, commit frequency, bus factor, PR merge time
- **Bus Factor Analysis (Phase 5):** Calculate contributor concentration risk using 80/20 rule
- **Commit Frequency Tracking (Phase 5):** Average commits/week from last 12 weeks
- **PR Merge Time Tracking (Phase 5):** Average hours from PR creation to merge for last 30 PRs
- **Contributor Metrics Display (Phase 5):** Show contributor count, commits/week, bus factor, PR merge time in Repository Stats
- Database migrations: 006_add_template_version.sql, 007_add_contributor_metrics.sql
- Lines of Code (LOC) metrics with language breakdown from GitHub API
- LOC display in Repository Stats section with K suffix formatting (e.g., "12.5K")
- Test case counting parser (detects it(), test(), describe() calls in test files)
- Test case count display in Testing section with prominent badge
- CI/CD build status integration via GitHub Actions API
- CI/CD status badge in Best Practices section (passing/failing with workflow name and last run date)
- Vulnerability alerts integration via GitHub Security/Dependabot API
- Vulnerability count display in Repository Stats with severity-based color coding
- Critical vulnerability count highlighted in parentheses
- Database migrations: 002_add_loc_metrics.sql, 003_add_test_counts.sql, 004_add_ci_status.sql, 005_add_vulnerability_alerts.sql
- Health score component breakdown display with progress bars (Documentation 30%, Testing 20%, Best Practices 20%, Community 15%)
- README freshness tracking with color-coded staleness indicators (Fresh/Recent/Aging/Stale)
- Coverage score sync from METRICS.md to database during repository sync
- Docker as 10th best practice check (detects Dockerfile, docker-compose files, .dockerignore)
- PR Template correctly categorized under Community Standards (now 9 checks total: added CODEOWNERS and Copilot Instructions)
- Toast notification system replacing browser alerts
- Testing section enhancement with framework detection and test file counting
- Comprehensive feature audit and documentation accuracy review (November 2025)
- Feature detection matrix tracking 60+ items with detection/health/fix status
- AUDIT.md documenting critical gaps, strengths, and opportunities
- Repository stats (stars, forks, branches) in detail panel
- LICENSE.md tracking as a document type
- Comprehensive FEATURES.md documentation
- Code coverage visualization with progress bars
- AI summary display in expandable rows
- Activity tracking (last commit, PRs, issues)
- Default repositories feature
- Dynamic OAuth URL support for Netlify deployments
- 2-column layout for detail panels
- Repository type detection and badges

### Changed

- **Table Structure:** Removed Activity column (now 8 columns: Links, Repository, Type, Description, Language, Health, Docs, Actions)
- **Column Order:** Links moved to first position, Activity badge integrated into Health shields
- **AI Summary Display:** Changed condition from `includes('unavailable')` to `startsWith('Summary unavailable')` for better accuracy
- **Health Breakdown Positioning:** Moved hover group to grade span only (not entire Health column)
- **Doc Tooltips:** Enhanced with multiline status showing individual doc health states
- Reordered dashboard columns: Health, Activity, Links, Docs (previously Health, Docs, Activity, Links)
- GitHub link icon changed to purple Github icon, homepage link to green ExternalLink icon
- Hide button changed to red X icon with toast notification (removed confirmation dialog)
- Login redirect from header now correctly redirects to homepage instead of /api/auth/signin
- Moved Stats column from main table to detail panel
- Description column now hidden on smaller screens (xl+ only)
- Updated Gemini API model to `gemini-1.5-flash`
- Reorganized ExpandableRow component for better space utilization

### Removed

- **Activity Column:** Removed redundant Activity column from main table (functionality moved to Health shields)

### Fixed

- Coverage score from METRICS.md now properly stored in database and displayed in UI
- Health score breakdown now visible to users (previously calculated but not shown)
- Login redirect loop when signing in from header
- React key warnings in metrics mapping
- Null safety checks for metric names
- OAuth callback URL configuration for Netlify

## [0.1.0] - 2025-11-24

### Implemented

- Initial release
- GitHub OAuth authentication
- Repository dashboard with health scores
- Documentation tracking (ROADMAP, TASKS, METRICS)
- AI-powered repository summaries with Google Gemini
- Auto-fix missing documentation feature
- Batch "Fix All Docs" functionality
- Custom repository support
- Netlify deployment with Neon PostgreSQL
- Repository filtering and sorting
- Expandable detail rows

### Technical

- Next.js 16 with App Router
- TypeScript
- Tailwind CSS
- NextAuth v5
- Neon (PostgreSQL) database
- Netlify Functions

---

_This changelog is maintained manually. For detailed commit history, see the Git log._

<!--
AGENT INSTRUCTIONS:
This file tracks all notable changes using Keep a Changelog format.

CRITICAL FORMAT REQUIREMENTS:
1. Use ## [Version] - YYYY-MM-DD for releases
2. Use ## [Unreleased] for upcoming changes
3. Group changes under: Added, Changed, Deprecated, Removed, Fixed, Security
4. Keep entries concise and user-focused
5. Link to issues/PRs where relevant

When updating:
1. Add new changes to [Unreleased] section
2. When releasing, rename [Unreleased] to version number with date
3. Create new empty [Unreleased] section
4. Follow semantic versioning (MAJOR.MINOR.PATCH)
-->

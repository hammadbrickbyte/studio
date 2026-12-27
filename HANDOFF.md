# Aurelium Studio handoff

Verified locally on 27 December 2026 with Node 24.24.0. Continue on Studio main. The upstream [Aurelium revision](https://github.com/hammadbrickbyte/aurelium/commit/1a40578a94f4c4ed811052852eec9c71df9f162c) is read-only. The private review edition is separate from the Node service. No DNS, production data, provider accounts or public website changes were made. See the [verification map](docs/REQUIREMENTS.md) for coverage by requirement.

## Reproduce

```sh
npm ci && npm run build && npm run check && npm test
npm --prefix .site test
npx playwright install chromium --only-shell
npm run test:browser
npm run build:review
npm start
```

When Chromium is already available, set CHROMIUM_PATH to its executable instead of installing it. The runner's default browser launcher was incomplete and the browser CDN download failed. Verification used Playwright with a separate locally installed Chromium headless executable. The production build emitted dependency-level use-client directive notices. There are no configured TypeScript or ESLint checks. No final test failures were observed.

## What was exercised

- Clean install, reviewed source bootstrap, Vite build, formatting checks, loopback startup and health endpoints. The website returned 404 for the admin pages API.
- Fourteen Studio tests plus 26 upstream tests. All 510 original HTTP responses matched the renderer before edits. Every route exposed text fields, 85 in each language. Home, service, contact, pricing, policy, guide and case study edits were checked in six languages, including canonical URLs, alternates, JSON-LD, markup escaping and form preservation.
- Private draft isolation, scheduling, stale saves, publication and fallback, localized URLs and sitemap inclusion, persistence after reopening SQLite, legacy revisions, translation review, redirects, image transforms, backup and restore, and single-item transfer from demo.
- Local MCP discovery, registration, denial, approval, code exchange, an actual SDK client, tools, invalid verifier and resource, token replay, rotation, expiry and revocation.
- Mocked Google reports and AI responses, missing permissions, partial failures, caching, AI limits and manual fallback. Fake email provider with retry, duplicate requests and events, signed delivery and bounce, unsubscribe, sequence exit and cancellation. Clarity script intercepted in a French consent, withdrawal and contact-page exclusion test.
- Chromium at 1440, 1280, 1024, 768, 390 and 360 px. Navigation, keyboard save, reload, preview, publish, French creation, SEO review, archive, manual writing and test campaign controls. See [screenshots](docs/screens/).

- In the owner-only review build, the managed browser opened Overview and the page list, edited a home page heading, reloaded the saved draft, rendered it in the Aurelium layout and confirmed browser-only publication. Test data stayed in the test profile. Browser SQLite increases the size of the on-demand review bundle. Its build emits chunk size and Node compatibility warnings. The normal Studio build excludes this implementation.
- A new import test initially assumed database row ordering. It now compares the full set of removed paths independent of ordering. All suites passed on the clean run.

## Boundaries and pending launch work

- This is a single-owner, single-worker implementation. The production Node service has not been deployed or load-tested. No public domain, remote client, Google property, Clarity project, live sender or paid model was connected. Follow [operations](docs/OPERATIONS.md) for credentials, DNS, policies, provider validation and launch decisions.
- Source sync requires an operator-reviewed pin and restart. The page list refreshes the local index only. The current checkout and a simulated revision change were tested, including duplicate detection, interruption, rollback and sibling alignment. Rehearse a real upstream revision change with inserted, reordered and removed content on a private staging copy before adopting a new pin. Repeated sibling blocks can be ambiguous. Inspect original, upstream and local text manually. The rollback point is the prior checkout and database snapshot.
- Duplication copies body text and Studio sections into the localized template. Original animation, form and layout structures stay under Git control. The editor exposes individual text nodes, so a styled heading can occupy multiple fields. New rich text saves create a constrained JSON tree and a deterministic HTML rendering. Legacy HTML remains readable. Additional sections use typed JSON. The picker operates on reviewed website WebP assets. Preview intentionally disables site scripts and does not exercise animations, forms or analytics. Verify those on the integrated website.
- Search checks inspect local paths and basic JSON-LD structure, without full external link or schema validation. Analytics comparisons in the graph apply to daily GA4 metrics. Per-page and query tables cover the selected range. The GA4 reporting zone must be configured to match the property. Provider exports and API limits need live verification.
- Opt-in evidence is attested by the owner. No enquiry triggers marketing. Test delivery records simulated outcomes locally. Independently verify sender DNS, webhook retries, suppression reconciliation and consent disclosures before enabling delivery or tracking. Do not send customer information to an AI provider.
- Remaining QA includes keyboard and screen reader review with the owner, external integrations in a private staging account, a real reverse-proxy restart and restore rehearsal, and approved publication review. No claim of WCAG certification or production readiness is made.

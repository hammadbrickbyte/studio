# Operating Studio

This is a pre-launch guide. Keep the public website and DNS unchanged until the owner approves a separate release. Keep real email and recording off during development.

## Environment and trust boundaries

Use a private secret manager or a mode 0600 .env outside the public web root. Start from [.env.example](../.env.example). Never commit the filled file, private SQLite databases, contact exports, logs or OAuth tokens.

| Setting | Purpose |
| --- | --- |
| ADMIN_PASSWORD | Unique owner password of at least 14 characters. Use a password manager. A blank value selects loopback demo only. |
| APP_SECRET | Independent random secret of at least 32 characters. Generate privately with a password manager. Back up separately. |
| BASE_URL | Exact admin origin with no path, for example https://studio.example.org. Match the Host and Origin seen by Express. |
| SITE_URL | Website address for release review. Use http://localhost:3100 for development and https://aureliumstudio.com at launch. |
| HOST, PORT, SITE_PORT | Bind both processes to loopback behind the proxy. Default ports are 3000 and 3100. Keep them distinct. |
| NODE_ENV, PUBLIC_SITE | Production requires private credentials, HTTPS and persistent storage. Leave PUBLIC_SITE=0 during review. |
| STUDIO_DATA, DATA_DIRECTORY | Absolute private persistent directories for Studio SQLite and Aurelium enquiries. Preserve existing enquiry storage when migrating. Demo enquiries have a separate directory. |
| ENQUIRY_WEBHOOK | Optional, approved HTTPS destination for enquiries. Leave empty during testing. Never import enquiries automatically into marketing. |
| DEMO_DATA | Directory of the demo database for individual reviewed transfers. Defaults to data. |

Studio uses one owner account. No team access is implied. Owner sessions last 12 hours. Browser writes require an exact Origin. Encrypted account and grant material uses APP_SECRET. Drafts, releases, email addresses, proof of consent, queues and enquiry records require encrypted storage, restricted file permissions and an approved retention policy. Do not share the admin origin with untrusted applications.

## Source import and rollback

1. Compare the public Aurelium changes against the reviewed pin in server/sync.js. Inspect executable JavaScript, tests, media and dependencies. Review changes to navigation, translations, policy text, route names and form processing. Use a credential-free build worker. Runtime imports execute trusted website modules in the Studio process.
2. Commit the exact reviewed pin to Studio. Stop the worker and take backups before switching. Run `npm run site:sync`, then `npm run build && npm test`. The sync command stages a detached checkout, verifies the remote, revision and working tree, runs website tests and keeps the old checkout under .site-backup-*. The first build can bootstrap an absent checkout. Use one checkout per release directory.
3. On startup Studio validates the language counts, titles and editable fields before committing the index and its added, changed and removed paths in one SQLite transaction. Refresh local index never pulls Git. Conflicts require a human decision. A removed path has an archived source snapshot. Review outstanding overrides on removed routes separately.
4. If the process crashes during sync, verify no other sync is active before removing an empty .sync-lock directory. Retain failed stage directories for diagnosis. With the worker stopped, move the failed checkout aside, restore the matching backup as .site, switch to the corresponding Studio revision and rebuild. Never reset or clean a dirty source checkout. Restart and inspect Source sync, previous releases and unpublished edits.

## Optional providers

### Google

Create a Google Cloud project and enable the Analytics Data API and Search Console API. Configure the consent screen and approved test users. Create a web OAuth client and register the exact BASE_URL followed by /api/google/callback. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Grant the owner read access to the intended properties.

Set GA4_PROPERTY_ID to a numeric property ID and GA4_TIME_ZONE to its IANA time zone. Use GSC_SITE_URL=sc-domain:aureliumstudio.com or the exact verified HTTPS URL prefix with a trailing slash. Open Integrations and connect Google. Verify the account, client and both analytics.readonly and webmasters.readonly scopes. State, session binding and S256 PKCE protect the callback. Reconnect if the refresh token is invalid. Disconnect clears the stored local grant. Revoke the app in the Google account to remove provider-side access.

Compare a closed period with provider reports before trusting totals. The dashboard presents average daily users, fills missing dates with zero and shows separate errors for partial reports. Search Console dates use Pacific time. Data can lag. Successful reports cache for 15 minutes by connection, properties, dates and filters. Paginated pulls stop at 25,000 rows per report with a partial-data warning. The query view shows the top 100 retrieved rows and exports the retrieved set.

### AI editor

Create a restricted project API key and set OPENAI_API_KEY and OPENAI_MODEL. Choose an approved model with Responses API access. Set AI_DAILY_REQUESTS and configure a provider project budget. To reserve an estimated cost before each request, set AI_DAILY_USD, AI_INPUT_USD_PER_MILLION and AI_OUTPUT_USD_PER_MILLION to the approved budget and current model rates. Reservations include a conservative input estimate and up to 2,000 output tokens. They expire by UTC day and include cancelled attempts. They do not reconcile provider invoices.

The editor sends the instruction and selected text, or the current document if the selection is empty. Review the disclosure, remove private information and verify facts, pricing, translated meaning, rights and claims before applying. Cancel stops waiting and aborts the request where possible. The provider may already have processed it. Manual editing remains available.

### MCP

Use the Studio HTTPS origin followed by /mcp. The authorization server metadata is at /.well-known/oauth-authorization-server and the resource metadata is at /.well-known/oauth-protected-resource/mcp. Use a native OAuth client supporting dynamic registration, authorization code, S256 and the exact resource URL at authorization, exchange and refresh. Register exact HTTPS redirects or loopback HTTP redirects. Browser cross-origin calls are rejected.

Sign in as the owner and compare client name, redirect URI and studio:read before granting access. This scope includes all unpublished editorial content and aggregate Google reports. Never approve an unknown application. Tools are limited to list_pages, read_page, list_drafts, read_draft and google_report. Access expires in one hour. Refresh rotates for up to 30 days per token. Revoke individual clients or all access in Remote MCP. Revoke immediately if an approval is unexpected.

### Campaigns

Verify a sending domain in Resend. Review the provider's exact DNS records with the domain owner, including SPF and DKIM, and arrange DMARC monitoring. This procedure makes no DNS changes. Set RESEND_API_KEY, MAIL_FROM as a bare verified address, and MAIL_ADDRESS as the genuine postal address. Configure the signed webhook at BASE_URL/webhooks/resend for delivered, failed, bounced and complained events. Set RESEND_WEBHOOK_SECRET to its signing secret.

Keep MAIL_VERIFIED and MAIL_LIVE at zero. After independent verification and written launch approval, the operator can enable both. Even then each campaign defaults to the test sink. Review included and excluded contacts, opt-in source, copy, sender, reply-to, local delivery time and time zone. Explicitly select and confirm live delivery only when authorized. Import accepts up to 1,000 addresses separated by whitespace, commas or semicolons. Enter evidence including the original opt-in date. Previously suppressed addresses stay suppressed. Legacy entries without consent evidence are ineligible.

The queue takes one recipient per second with an atomic claim and a stable idempotency key. Failed requests retry with exponential backoff for up to four attempts. Review Activity and the provider before retrying manually. Acceptance does not establish delivery. Pause or cancel affects unclaimed recipients. Unsubscribe links require browser confirmation or a one-click POST. The automation stores both reviewed template copies, triggers on new owner-verified opt-ins and exits on suppression or disabling. Do not enable live automation before testing its exit conditions.

### Clarity

Create a project for the actual public host. Set CLARITY_PROJECT_ID for the project link and CLARITY_API_TOKEN for server-side export. Keep CLARITY_ENABLED=0. The integration needs both PUBLIC_SITE=1 and CLARITY_ENABLED=1 to display a localized consent choice. No Clarity code runs in Studio, demo or editor previews. Contact pages are excluded, form elements are masked, and analytics consent is separate from video settings. The choice expires after 180 days. Withdrawal denies storage and reloads the page. Global Privacy Control and Do Not Track disable the prompt and script.

Review every language of the privacy and cookie notices first. The upstream policies describe a website without analytics. Approve updated disclosures, masking, retention and applicable consent practices before activation. Verify the project link, recordings, heatmaps, withdrawal and any dynamic content with the vendor. Three-day exports cache for four hours, with a local limit of nine attempts in 24 hours per token.

## Backup, restore and key rotation

Schedule daily and pre-release snapshots under a restricted system service. Keep encrypted off-host copies with the approved retention period. Snapshot each existing SQLite database separately. The snapshot command refuses an existing destination and checks integrity and foreign keys. Never copy an open SQLite file alone while WAL is active.

```sh
npm run snapshot -- /srv/studio/data/studio.sqlite /secure/backup/studio-YYYYMMDD.sqlite
npm run snapshot -- /srv/studio/enquiries/enquiries.sqlite /secure/backup/enquiries-YYYYMMDD.sqlite
npm run snapshot -- /secure/backup/studio-YYYYMMDD.sqlite /secure/restore/studio.sqlite
```

Use fresh dated filenames. Rehearse in an isolated environment, disable outbound providers, preserve the corresponding secrets, check counts and open selected drafts. Before a real restore, stop the worker, snapshot current data and move the complete old directory including WAL and SHM files aside. Restore to a fresh directory. Review stale releases, approvals, queued mail and unsubscribes since the backup before enabling any worker. Keep the original directory for rollback. Never restore an older suppression list over newer decisions.

Rotate provider keys individually, restart and verify each provider before retiring its old credential. Revoke MCP clients and disconnect Google before changing APP_SECRET. Encrypted records written with an old secret cannot be decrypted by a replacement key. Use a backed-up maintenance window to invalidate old secret rows, require fresh logins and reconnect accounts. Restore the matching secret with an archived database. A password change invalidates existing owner sessions.

## Reviewed demo transfer

Stop both workers, back up the destination and use a private folder outside Git. Export one chosen editorial item, inspect the JSON and remove any private material. Set the private workspace credentials before importing. No audiences, releases, schedules, grants or analytics transfer. Page import refuses a destination with revision history.

```sh
npm run transfer -- export page /about /secure/review/about.json
npm run transfer -- import /secure/review/about.json --reviewed
npm run transfer -- export draft 1 /secure/review/copy.json
npm run transfer -- import /secure/review/copy.json --reviewed
```

## Deployment checklist for a separately approved launch

- [ ] Review upstream code and policy copy. Verify permissions, accessibility, legal disclosures, all six languages, claims, media attribution, templates and staging screenshots.
- [ ] Provision one Node 24 worker with a persistent volume and restrictive Unix permissions. Keep the working directory at the Studio repository. Use a service manager with automatic restart on failure. Never run multiple queue workers against this configuration.
- [ ] Finish both TLS certificates and validate DNS targets separately. Keep staging private and noindex. Only after approval, proxy the admin origin to 127.0.0.1:3000 and the website origin to 127.0.0.1:3100. Preserve the exact Host header. Reject unknown hosts and direct port access. Redirect HTTP to HTTPS. Allow streaming, media ranges and the required callback and unsubscribe routes. Never forward website /api paths to Studio.
- [ ] Keep proxy logs free of cookies, bearer tokens, query strings, unsubscribe identifiers, form bodies and personal data. Disable caching on admin, contact and OAuth endpoints. Set request limits and monitor TLS renewal, disk use, database health and failed jobs.
- [ ] Check /healthz and /readyz on the admin origin, sign in, verify unauthorized rejection, inspect Source sync and Activity. Check the public hostname independently for six localized pages, robots, canonical tags, redirects, sitemap, a video range, contact validation and 404 behavior. Confirm the private login and Cal.com destinations still work.
- [ ] Rehearse a draft, preview, approved staged release and rollback on a disposable copy. Review provider evidence separately. Enable indexing, recording and delivery as independent owner decisions. Keep a last-known-good proxy target and paired release directory.
- [ ] For scale-out, first migrate private tables to a transactional database such as PostgreSQL, use shared media storage, replace local locks with database leases and add a dedicated idempotent scheduler. Verify migration counts, concurrent editing, worker recovery and rollback before adding a second instance.

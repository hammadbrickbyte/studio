# Aurelium Studio

Work in progress. Read [the implementation brief](STUDIO-PROMPT.md) for the intended product. It includes future requirements.

## Run locally

Use Node 24.12+ and Git. From a clean checkout run the following commands.

```sh
npm ci
npm run build
npm test
npm start
```

Build and test fetch the public Aurelium checkout into .site on first use. This imports executable JavaScript from that repo. Review and pin a trusted Aurelium revision before using private credentials. The tested revision is 1a40578a94f4c4ed811052852eec9c71df9f162c. For later updates review upstream, run `npm run site:sync` and restart. Refresh in the page list reloads the local index only.

Open http://localhost:3000 for the admin and http://localhost:3100 for the integrated website. Without ADMIN_PASSWORD the admin is a loopback demo with no login, real local website templates, sample reports and simulated email delivery. Do not expose it publicly. The website retains Aurelium's original contact service. Leave ENQUIRY_WEBHOOK unset for testing. Publishing updates the local website process, never the original Git repository or an independent deployment. Drafts and published overrides live in data/demo.sqlite. Configuring an admin starts a separate data/studio.sqlite workspace. Back up private data before changes.

## Handoff

- Production build succeeded. A browser smoke check opened Overview, the home editor, the preview frame and the 510-page index at phone width. The Node integration test exercises local publishing, stale writes, markup filtering, a new French URL and sitemap behavior. These checks cover only part of the brief.
- Existing pages expose main text nodes, SEO title and description, plus an appended rich-text area. New pages use a localized template. Revisions and releases are separate. A published snapshot stays fixed until republished or unpublished. Advanced layout editing, scheduled pages, translation management, sync UI and conflict merging remain open.
- Google, AI, email, MCP and Clarity service code needs end-to-end verification. No external service credentials were configured. Email supports scheduled campaigns and opt-outs. Triggered sequences and provider webhooks remain open. Review demo isolation, authentication, data retention, token expiry, preview fidelity, accessibility and consent localization before launch. There is no production deployment.
- Next session should read STUDIO-PROMPT.md and start with `npm ci && npm run build && npm test`. Add the remaining tests and deployment documentation as each workflow is finished.

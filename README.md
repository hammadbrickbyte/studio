# Aurelium Studio

Studio edits the [Aurelium website](https://github.com/hammadbrickbyte/aurelium) from a separate owner workspace. The full Node workspace is a pre-launch build. A separate private browser edition is available for review. A publication changes only the integrated website process. A separately hosted website cannot see this database.

![Overview with sample data](docs/screens/overview.jpg)

[Page index](docs/screens/pages.jpg) · [Page editor](docs/screens/editor.jpg) · [Mobile navigation](docs/screens/navigation.jpg) · [Phone editor](docs/screens/phone.jpg) · [Website preview](docs/screens/preview.jpg)

## Review the workspace

See the [brief and verification map](docs/REQUIREMENTS.md) for coverage, provider boundaries and browser storage. The optional `npm run build:review` command creates an owner-only static preview bundle in review-dist. Its simulated releases and test emails stay in the current browser. To retain work, use **Export for Studio** on a saved draft or in page History.

## Run on a workstation

Use Git and Node 24.12 or newer in the Node 24 series. Start without provider credentials. The first build retrieves the reviewed public Aurelium commit into the ignored .site directory. Allow disk space for the media and Git checkout.

```sh
npm ci
npm run build
npm run check
npm test
npx playwright install chromium --only-shell
npm run test:browser
npm start
```

Use [Studio](http://localhost:3000) and the [integrated website](http://localhost:3100). Match BASE_URL exactly. Without an admin password the loopback demo uses data/demo.sqlite, local sample analytics and simulated mail. Never proxy this mode. The private owner workspace uses data/studio.sqlite. Contact submissions remain separate from mailing lists.

The browser suite starts isolated servers on ephemeral ports, uses in-memory databases and intercepts Clarity. Set CHROMIUM_PATH for an existing Chromium executable. CAPTURE=1 updates the six screenshot files. Run the upstream suite separately with `npm --prefix .site test`. The check script verifies formatting. This JavaScript project has no separate type-check configuration.

## Work with pages

1. Open Website pages. Search body copy or paths and filter by language, page type and state. Source sync shows the reviewed commit, counts, diff, conflicts and queue.
2. Open an editor or create a page. Choose a locale before entering the slug. Use a shared translation group for related Studio pages. Review translated drafts against the English reference where present. New pages require their first manual save.
3. Save with Ctrl/Cmd+S. Saved pages autosave after a pause unless scheduled, archived, conflicted or invalid. The preview uses local website styles and disables scripts, form actions and navigation. Check SEO and review all copy, claims, links, headings and alt text before publication.
4. Publish the saved version or choose a local date and time. Changing a scheduled draft marks the job failed for explicit review. The single worker polls every second. A release is a snapshot and remains unchanged until republished or unpublished. The public sitemap includes published indexable Studio URLs. Local staging still sends noindex.
5. Restore a revision into a draft and publish after review, or unpublish to return to the original page. Unpublishing a new Studio URL removes it from the sitemap. To move a Studio URL, duplicate the body, check the new page, publish it, unpublish the old Studio URL and explicitly approve a same-language redirect from the old editor. Remove inbound redirects before retiring their destination. Original Aurelium URLs remain owned by Git.

## Further reading

- [Operations and provider setup](docs/OPERATIONS.md)
- [Verification, constraints and next steps](HANDOFF.md)
- [Configuration example](.env.example) and [product brief](STUDIO-PROMPT.md)

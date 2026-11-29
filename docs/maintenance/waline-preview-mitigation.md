# Waline edit-preview XSS mitigation

Advisory: [GHSA-crj3-q72p-ggqm / CVE-2026-64670](https://github.com/advisories/GHSA-crj3-q72p-ggqm).

## Impact and scope

The lockfile contains `@waline/client` 3.16.2. It is a devDependency but is imported by `components/WalineComponent.js` and the theme's recent-comment component and can ship to browsers. The comment UI is conditional on `COMMENT_WALINE_SERVER_URL`, including its Notion aliases. The repository default is empty; absence of visible comments on the homepage alone does not prove the deployed feature is disabled on every article.

An administrator editing an attacker's stored comment can execute HTML from the raw `orig` field in a hidden live preview. Ordinary server-sanitized comment display is a separate path. The documented immediate consequence is theft of the Waline browser token and takeover of the Waline account, not automatic access to GitHub Actions secrets or the Notion backend.

The advisory lists no patched version. npm 3.16.3 was also inspected: its published source map still returns raw `getMarked(...).parse(...)` without a sanitizer. Do not treat a version outside the advisory's current range as proof that the vulnerability is fixed.

## Local patch

The postinstall patch adds DOMPurify 3.5.0 to the Markdown return path in all four rendering entries: slim, component, full ESM and full UMD. ESM imports the pinned dependency; UMD embeds the same verified CommonJS distribution so it needs no remote script or global sanitizer. SHA-256 checks pin the original files, patched files and sanitizer distribution. Version/source changes stop installation for review. Repeated installation is idempotent.

The sanitizer uses the advisory's `FORBID_TAGS: ['form', 'input', 'style']` and `FORBID_ATTR: ['autoplay', 'style']` options. This intentionally removes these constructs from comment previews. Normal Markdown, links, images, emoji and highlighted code are regression-tested. Body articles, layout, AJV 6/8 resolutions and existing deepmerge/minimatch patches are not modified.

## Validation and release limitation

Run `yarn install --frozen-lockfile`, `node scripts/maintenance/waline-security-smoke.cjs`, `yarn lint`, `yarn type-check`, the existing unit and Lighthouse checks, and the full site export/artifact scan. The smoke test imports the actual patched package files and checks 32 attack/format cases across the four entries, plus digest, idempotence and fail-closed checks. It is also in CI.

The complete lockfile audit still reports this critical advisory because the package version remains 3.16.2. The existing Security audit gate is deliberately unchanged. A successful local mitigation test does not make that gate green, close Dependabot #4, or authorize a bypass. Keep this change unmerged while required checks fail. No Pages deployment has been performed.

## Manual operation

1. Review the maintenance PR's Files changed tab. Do not edit node_modules in GitHub or dismiss #4.
2. Review Checks. Do not use an override/bypass to merge while Security audit gate or Site validation gate is red.
3. To release while preserving the current gates, use an upstream fix that passes source review, vulnerability scans and full validation; or separately review removal/replacement of Waline if the feature is confirmed unnecessary. Removing Waline is not part of this patch.
4. Once a fully validated change is merged, open Actions → Deploy NotionNext to GitHub Pages → Run workflow → main. Wait for success, then verify representative articles and comments.

If Waline is currently enabled, setting its server URL to empty (and removing Notion aliases that could restore it) temporarily disables the blog's Waline UI. This is containment only: it does not remove the dependency alert or fix a separately hosted Waline client. Do not edit untrusted comments in an unpatched client. Separate Waline applications need their own patch/redeployment.

Reverting the maintenance PR restores the previous dependency files but also restores the vulnerable preview; keep Waline disabled when rolling back a deployed mitigation.

# Production hosting

The release is a static `out/` directory. No Next.js server, API, database service, or secrets are required. `npm run dev` is for local development only.

## Build and verify

Use Node.js 24 or newer (`.nvmrc` selects Node 24):

```sh
npm ci
npm run check
npm run build
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
npm audit --audit-level=high
```

`next typegen` runs before TypeScript checks so clean checkouts do not depend on generated development files. CI runs these checks on pushes, pull requests, manual runs, and every Monday. It uploads a deployable static artifact only after checks pass. Dependabot checks npm dependencies and GitHub Actions weekly. Workflow actions are pinned to verified commit SHAs.

CI becomes active when this repository is pushed to GitHub. There is no remote configured automatically. The local baseline and hardening changes are recorded in Git.

## Keep one stable HTTPS origin

Choose the production hostname before distributing the app. IndexedDB is isolated by scheme, hostname, and port. Moving from `http://localhost:3002` to a hosted address, or between subdomains, does not move experiments. Export JSON on the old address and import every backup part on the new one.

## Option A: a static host with `_headers` support

Deploy the complete `out/` directory to a static host that supports Netlify/Cloudflare-style `_headers` files. Enable HTTPS and its HTTP-to-HTTPS redirect in that host's settings. Set the custom domain once and retain it across releases. No SPA catch-all rewrite is necessary: the export includes `index.html` and `404.html`.

If a host ignores `_headers`, configure the same headers at its edge before publishing. Upload the header file produced by the same build as the HTML; CSP script hashes change between builds. Do not cache the HTML immutably or transform/minify it after building, because that changes the inline scripts covered by CSP.

## Option B: Caddy with automatic HTTPS

The supplied Caddy configuration serves the static export and obtains/renews certificates automatically for a public hostname. Point that hostname's DNS at the server and allow inbound TCP ports 80 and 443 (UDP 443 is optional for HTTP/3). Keep Caddy's certificate data across container replacements.

```sh
docker build -t promptdiff-studio .
docker run -d --name promptdiff \
  -p 80:80 -p 443:443 -p 443:443/udp \
  -e PROMPTDIFF_HOST=prompts.your-domain.com \
  -v promptdiff-caddy-data:/data \
  -v promptdiff-caddy-config:/config \
  promptdiff-studio
```

Replace `prompts.your-domain.com` with the actual hostname; it is an example, not a configured domain. The image builds with Node 24, then serves only static assets from Caddy. A host Caddy installation can use `deployment/Caddyfile` after placing `out/` at `/srv/promptdiff/out`.

The default `localhost` hostname uses Caddy's local CA for local testing, not a publicly trusted certificate. Public deployment needs the real hostname, DNS, and reachable ports. Validate the final server configuration with `caddy validate --config /etc/caddy/Caddyfile` in its environment.

## Headers and caching

`scripts/prepare-hosting.mjs` runs after every production build and generates:

- `out/_headers` for supported static hosts.
- `out/serve.json` for `npm start`, including the same response headers.
- `out/security-headers.caddy` for Caddy.

The Content Security Policy permits only bundled scripts and build-specific hashes of Next.js inline scripts. It does not permit script `unsafe-inline` or `unsafe-eval`. Inline styles are permitted for editor heights, score bars, and React styles. The policy disables frames, plugins, external connections, and external fonts/images. The build also supplies MIME sniffing protection, frame denial, no-referrer policy, feature restrictions, and one-year HSTS. HSTS applies when served over HTTPS; it does not create TLS on a plain HTTP server.

HTML and other unversioned files use `Cache-Control: no-cache` for revalidation. Content-addressed `/_next/static/` assets use a one-year immutable cache. Deploy the complete export atomically and retain the previous release for rollback.

Before public launch, verify the real HTTPS origin, redirects, CSP, caching, and 404 response with your host. Local browser tests verify the production HTTP responses and hydration; they cannot verify public DNS, certificate renewal, or hosting-account settings.

## Release and rollback

1. Run the checks, or download the passing CI artifact.
2. Keep an external JSON backup of any experiments used during release testing.
3. Deploy `out/` to the same HTTPS origin, including its generated headers.
4. Verify the home page, saved-edit reload, archive import/export, response headers, and unknown-path 404.
5. For an application rollback, restore the complete previous static artifact and its headers together.

Database schema version 2 adds revision tokens to existing experiments without changing their text. Independent edits merge in one write transaction; competing edits retain a recoverable draft. Future schema changes must preserve backward compatibility or include a data migration and restore test. Reverting static assets does not revert IndexedDB data or its schema, so do not deploy an older schema-1 build onto an upgraded workspace.

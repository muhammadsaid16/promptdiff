# Production hosting

The release is a static `out/` directory. Cloudflare Workers Static Assets is the configured production target. No Next.js server, API, database service, or runtime secrets are required. `npm run dev` is for local development only.

## Build and verify

Use Node.js 24 or newer (`.nvmrc` selects Node 24):

```sh
npm ci
npm run check
npm run build
npm run deploy:check
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
npm audit --audit-level=high
```

Browser tests use a temporary HTTPS certificate generated with OpenSSL (required locally and present on the Ubuntu CI runner). The certificate is trusted only by the test browser, is removed when the test server exits, and does not change the production CSP or system trust store.

`next typegen` runs before TypeScript checks so clean checkouts do not depend on generated development files. CI runs these checks on pushes, pull requests, manual runs, and every Monday. It uploads a deployable static artifact only after checks pass. Dependabot checks npm dependencies and GitHub Actions weekly. Workflow actions are pinned to verified commit SHAs.

The source repository is [muhammadsaid16/promptdiff](https://github.com/muhammadsaid16/promptdiff). Pushing commits runs the release checks. Production deployment uses the manual GitHub workflow or the Cloudflare Workers Builds connection.

## Keep one stable HTTPS origin

Choose the production hostname before distributing the app. IndexedDB is isolated by scheme, hostname, and port. Moving from `http://localhost:3002` to a hosted address, or between subdomains, does not move experiments. Export JSON on the old address and import every backup part on the new one.

## Cloudflare Workers deployment

`wrangler.jsonc` deploys `out/` as static assets under the Worker name `promptdiff`. There is no Worker application script: comparison and storage run in the browser. The configuration enables the stable `workers.dev` route, disables version preview URLs and Worker observability, and returns the exported 404 page for missing paths. Cloudflare still serves ordinary HTTP asset requests; local-first storage does not hide those requests from the hosting provider.

Authenticate locally, inspect the account, and deploy:

```sh
npx wrangler login
npx wrangler whoami
npm run check
npm run build
npm run deploy:check
npm run test:e2e
npx wrangler deploy
```

Wrangler prints the real HTTPS address, shaped like `https://promptdiff.<your-workers-subdomain>.workers.dev`. The account subdomain is assigned in Cloudflare; this repository does not assume one. Confirm the selected account and that the Worker name is available or belongs to this project before deploying. Keep that Worker name and account unchanged across releases. `npm run deploy` runs formatting, TypeScript, unit/storage tests, a fresh build, asset validation, and a Wrangler dry run before deploying. Run the browser suite as part of release verification. `npm run deploy:artifact` validates and deploys an already built artifact without rebuilding it. `npm run preview:workers` serves an existing build through Wrangler over local HTTPS using a development certificate.

For non-interactive deployment, provide `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` through your CI secret store. Scope the API token to the intended account with **Workers Scripts: Edit** and **Account Settings: Read**. Authentication is a deployment credential, never a runtime app requirement. Do not commit credentials to this repository.

The manual **Deploy Cloudflare Workers** GitHub Actions workflow first runs the complete reusable release checks. It then downloads and deploys that same passing artifact without rebuilding it. Add those two secrets to the repository's `production` environment (or repository secrets), push to GitHub, and run the workflow against the intended release ref. There is no automatic production deployment on push. The release artifact includes `.assetsignore`, which excludes local server/Caddy configuration files from Cloudflare uploads. `_headers` is interpreted by Cloudflare and is not served as an asset.

### Connect the repository in Cloudflare

In **Workers & Pages**, open the existing `promptdiff` Worker and select **Settings → Builds**. Connect `muhammadsaid16/promptdiff` if it is not already connected. Use these Workers Builds settings:

| Setting                                    | Value                                                     |
| ------------------------------------------ | --------------------------------------------------------- |
| Worker name                                | `promptdiff`                                              |
| Production branch                          | `main`                                                    |
| Root directory                             | `/`                                                       |
| Build command                              | `npm ci --include=dev && npm run build:cloudflare`        |
| Deploy command                             | `npm run deploy:artifact`                                 |
| Build variable                             | `SKIP_DEPENDENCY_INSTALL=1`                               |
| Node version                               | `24`, selected by `.nvmrc`                                |
| npm version                                | `11.19.0`, selected by `packageManager` in `package.json` |
| Non-production branch builds               | Disable initially                                         |
| Application runtime variables and bindings | None                                                      |

The build variable disables Cloudflare's automatic install so the explicit `npm ci` installs the lockfile once. Keep development dependencies available during the build: TypeScript, Tailwind, and Wrangler are build tools. `out/` is selected by Wrangler's `assets.directory`; there is no Worker script entry point or Next.js server to configure. Do not use an OpenNext adapter or the older Workers Sites/KV setup for this static export.

Workers Builds settings live in the Cloudflare account and cannot be set in `wrangler.jsonc`. The repository is prepared, but connecting it requires your Git host and Cloudflare account. This workspace uses `https://github.com/muhammadsaid16/promptdiff.git` as its `origin` remote. Ensure the connected repository contains the `main` branch before retrying a build. Run browser checks before promoting a release, or use the supplied GitHub deployment workflow, which requires them.

See Cloudflare's [Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) and [build image settings](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/).

A custom domain can be added later under the Worker's **Settings → Domains & Routes**. Choose it before inviting users if possible: moving experiments from `workers.dev` requires JSON export/import because the origin changes. Once a custom domain is the only supported origin, set `workers_dev` to `false` and keep the domain configured in Cloudflare.

For platform details, see Cloudflare's [Static Assets guide](https://developers.cloudflare.com/workers/static-assets/), [header rules](https://developers.cloudflare.com/workers/static-assets/headers/), and [version rollback documentation](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

## Alternative: another static host with `_headers` support

Deploy the complete `out/` directory to a static host that supports Netlify/Cloudflare-style `_headers` files. Enable HTTPS and its HTTP-to-HTTPS redirect in that host's settings. Set the custom domain once and retain it across releases. No SPA catch-all rewrite is necessary: the export includes `index.html` and `404.html`.

If a host ignores `_headers`, configure the same headers at its edge before publishing. Upload the header file produced by the same build as the HTML; CSP script hashes change between builds. Do not cache the HTML immutably or transform/minify it after building, because that changes the inline scripts covered by CSP.

## Alternative: Caddy with automatic HTTPS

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

- `out/_headers` for Cloudflare Workers and compatible static hosts. Narrow cache rules first remove the broader `Cache-Control` header, preventing Cloudflare from joining conflicting values.
- `out/.assetsignore` to exclude local hosting helper files from Worker uploads.
- `out/serve.json` for `npm start`, including the same response headers.
- `out/security-headers.caddy` for Caddy.

The Content Security Policy permits only bundled scripts and build-specific hashes of Next.js inline scripts. It does not permit script `unsafe-inline` or `unsafe-eval`. Inline styles are permitted for editor heights, score bars, and React styles. The policy disables frames, plugins, external connections, and external fonts/images. The build also supplies MIME sniffing protection, frame denial, no-referrer policy, feature restrictions, and one-year HSTS. HSTS applies when served over HTTPS; it does not create TLS on a plain HTTP server.

HTML and other unversioned files use `Cache-Control: no-cache` for revalidation. Content-addressed `/_next/static/` assets use a one-year immutable cache. Deploy the complete export atomically and retain the previous release for rollback.

The deployment preflight rejects missing entry pages, symlinks, files over 25 MiB, exports over the free plan file count, missing helper exclusions, and CSP hashes that do not match the HTML. File count validation conservatively includes hosting metadata. The same check runs before CI and local uploads.

Before public launch, verify the real HTTPS origin, redirects, CSP, caching, and 404 response with your host. Local browser tests verify production headers and hydration over temporary HTTPS; they cannot verify public DNS, certificate renewal, or hosting-account settings.

## Release and rollback

1. Run the checks, or download the passing CI artifact.
2. Keep an external JSON backup of any experiments used during release testing.
3. Deploy `out/` to the same HTTPS origin, including its generated headers.
4. Verify the home page, saved-edit reload, archive import/export, response headers, and unknown-path 404.
5. For a Workers rollback, select the previous version in Cloudflare Deployments or run `npx wrangler rollback <version-id>`. For other hosts, restore the complete previous static artifact and its headers together. Check open tabs after release changes; a tab loaded before a deployment may request chunks from the previous build. Reload if those chunks are unavailable, after safeguarding any pending drafts.

Database schema version 2 adds revision tokens to existing experiments without changing their text. Independent edits merge in one write transaction; competing edits retain a recoverable draft. Future schema changes must preserve backward compatibility or include a data migration and restore test. Reverting static assets does not revert IndexedDB data or its schema, so do not deploy an older schema-1 build onto an upgraded workspace.

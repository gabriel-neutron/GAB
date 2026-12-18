# Deploy: the files for crawlers and readers

This document tells what a release site holds besides its pages, and what the operator sets. It
is a how-to guide: it names the variables and the files that the operator types or reads.

## What a release writes

The release command writes the site in a hidden folder and renames it at the end. This section
tells what a release build writes; a staging build differs (see `SITE_RELEASE` below). At the root
of the site folder it writes:

- `robots.txt`. It allows each page and each file. It names the known AI crawlers with the policy
  of the operator. It points to the sitemap.
- `sitemap.xml`, and `sitemap-N.xml` files when the list is longer than one file of the standard
  (50,000 addresses or 50 MB). `sitemap.xml` is then the index. Each address is absolute, and the
  last-modified date is the date of the release. The sitemap lists the pages that a search result
  may hold. It does not list a page with no data (the graph and the search), a relation page or
  a merged entity (both send the reader to another page).
- `llms.txt`: what the site is, the main pages, the files of the release and how to cite them.
- The icons, the web manifest and the preview image, which the application build copies from
  `public/`.

Each page also holds its title, description, canonical address, preview tags and structured data
in the HTML, with no script. The home page and the downloads page hold a schema.org `Dataset`.

## What the edge worker adds

The host runs the worker `tools/edge/worker.ts` in front of the static files (`wrangler.jsonc`
names it). The static build answers every unknown address with the shell of the application, so
the worker serves what the files lack:

- `robots.txt`, `sitemap.xml`, `llms.txt` and the section files of `llms.txt`. They use the same
  functions as the release command, so the policy for AI systems stays in `ai-policy.ts`.
- A markdown twin of each page (`/index.md`, `/about.md`), and markdown for a request with
  `Accept: text/markdown` or the user agent of a known AI crawler.
- The files for agents under `/.well-known/` (AI catalog, skills index, API catalog) and
  `/openapi.json`, which describes the open files of the release.
- The static pages of `STATIC_PAGES` in `tools/edge/pages.ts` (About, Contact, Corrections,
  Privacy and the pages for developers and agents), as HTML and markdown. The contact address
  comes from the manifest of the release at the time of the request. The Corrections page holds
  the version log of the report (`REPORT_VERSIONS`): add a line for each new version of the report.
- A limit of 120 requests a minute for each address on `/mcp` and `/api/v1/files` (the binding `RATE_LIMIT` in `wrangler.jsonc`). The interface needs no key and no sign-up, because the data is public. The limit answers 429 with a `Retry-After` header. The release files have no limit.
- A Link header, the canonical address, the preview image and the structured data in the head, and
  a true 404 for an address that is no page and no file.

`APP_SEGMENTS` in `tools/edge/pages.ts` lists the pages of the application. A test compares the
list with `src/routes/`, so add a route and the test tells you to change the list.

## The memory of the build

The build reads the whole release to write the claim shards. The default memory limit of
Node.js is too small for this, so the `build` script of `package.json` raises it.

## What the operator sets

- The two contacts of the release manifest. `contacts.reportError` is the address that receives
  error reports and requests for a correction. `contacts.rightOfReply` is the address of the
  Corrections page of the site, as `https://<host>/corrections`: the disclaimer of the dataset
  links to it. The key keeps its old name, because the published releases have it.
- The public address: the `iriBase` of the release manifest. The origin of the address starts
  each absolute address. A release with no usable `iriBase` writes no sitemap, no `llms.txt`, no
  canonical address and no preview tag, and the command prints why. `robots.txt` is still written.
- `SITE_BASE`: the folder of the host where the site stands, as `/gab/`. The addresses then
  start with the origin and this folder. A search engine reads `robots.txt` only at the root of
  a host, so copy that file there when the site is in a folder.
- `SITE_RELEASE`: set it to `1` only for the build of a release that goes to `main`. A build on
  the host of the branch `main` (Cloudflare Workers Builds sets `WORKERS_CI_BRANCH`) is a release
  build too. Every other build is a staging build: each page holds a noindex tag, the sitemap
  lists no page, and a `_headers` file tells the host to send `X-Robots-Tag: noindex` on each
  response. So a staging site never goes into a search result. `robots.txt` still allows
  crawling, because a crawler must read a page to see its noindex.

## Release checklist

A pull request into `main` refers to this list, and each item must be done before the merge. The
contract of the report holds these blockers:

- [ ] A short methods memo for the funder: the evidence standard, and how the report marks an
      uncertain or unverified claim.
- [ ] A written legal review of the report and of each data layer that the release shows. A layer
      that the review does not cover stays off.
- [ ] The Corrections page shows the contact, the policy and a line in the version log for the
      version that the release delivers. The report offers no right of reply: a party that the
      report names can ask for a correction there.

Then build the site with `SITE_RELEASE=1`, and check that a page holds no noindex tag.

## How to change the policy for AI systems

Open `packages/release/src/ai-policy.ts` and change the value of `AI_CRAWLER_POLICY`:

- `allow` (default): an AI system may read the site and must cite the claim that it uses.
- `disallow`: `robots.txt` disallows the known AI crawlers.

The same value writes `robots.txt`, `llms.txt` and the words of the page "AI use", so they agree.
`robots.txt` is a request: a crawler can ignore it. To add a crawler, add its user agent to the
list in the same file.

## How to check a release

Open `robots.txt`, `sitemap.xml` and `llms.txt` on the built site. Check a page with a public
validator for the structured data of a `Dataset`, and check the manifest with a validator of web
manifests. The unit tests of the site writer check the same files on a rendered release.

## A report names its data release

`public/report/stamp.json` holds a `record` key: the tag and the SHA-256 of the data release that
`REPORT_RELEASE` in `tools/critical-nodes-replay.ts` pins. The count script and the stamp read this
one pin. The site deploys the release that `tools/data-release.ts`
pins, and that release can be newer than the release of the report. The release is the public record (PU1) on its date, with the entities,
the relations and the claims with their source documents and dates, and it lists a checksum for each
file. To publish a report:

1. Run `pnpm read:check` in the checkout of the record. It reads each public view as the
   public read role, and of the acts the waiting ones only. Correct each read that it fails.
   Then continue.
2. Write the release with `pnpm worker release`, then its site with
   `pnpm worker site --release <release folder>`. Make `release.tar.gz` with GNU tar and
   `--owner=0 --group=0 --numeric-owner`, or the archive publishes the user name of the machine.
   `tar -tvzf release.tar.gz` must show `0/0` on each line. Then upload it as a GitHub release.
3. Pin its tag and checksum in `tools/data-release.ts` for the site, and in `REPORT_RELEASE` for a
   new report.
4. Run `pnpm report:pdf`, and commit the PDF files and the stamp together.

A test fails when the stamp and `REPORT_RELEASE` differ. The release holds the public record only, so a count
of the whole record, such as the number of entities in the report, is larger than the count of the
release. The report must say which count it gives.

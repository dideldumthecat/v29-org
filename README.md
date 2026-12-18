# V29 Theme

A WordPress CMS project for the V29 architectural collective. Built on a custom Timber/Twig theme with Secure Custom Fields. DDEV handles the local environment.

## Prerequisites

- [DDEV](https://ddev.readthedocs.io/en/stable/) installed on your machine
- Docker installed and running

## Setup

1. Clone the repository:

    ```sh
    git clone git@github.com:dideldumthecat/v29-org.git
    cd v29-org
    ```

2. Copy the env file and fill in the values (DDEV handles DB credentials automatically):

    ```sh
    cp .env.example .env
    ```

3. Start the DDEV environment:

    ```sh
    ddev start
    ```

4. Install WordPress, plugins, and activate the theme:

    ```sh
    ddev exec bash install.sh
    ```

5. Import the database dump:

    ```sh
    ddev import-db --src=v29.sql.gz
    ```

6. Open the site:

    ```sh
    ddev launch
    ```

    The local dev site runs at `https://v29.ddev.site/`.

## End-to-end tests

Playwright tests (Chromium, Firefox, WebKit) check the desktop timeline's scroll and sticky behavior against the local DDEV site. They run on the host, not in the container, so DDEV has to be running and `https://v29.ddev.site` has to be trusted by the host (mkcert).

```sh
npm install
npx playwright install
npm run test:e2e
```

`npm install` also builds PhotoSwipe: its `postinstall` step copies the files from `node_modules/photoswipe` to `wp-content/themes/V29/assets/vendor/photoswipe/`. Those files are not in Git and must not be edited by hand; change the version in `package.json` instead.

`npm run test:e2e` runs all three browsers, in parallel on half of the CPU cores. For quick runs during development, `npm run test:e2e:quick` runs Chromium only. Another single browser: `npm run test:e2e -- --project=webkit`.

The tests are in `tests/e2e/`, split by area; shared helpers are in `helpers.ts`. Anything after `--` is a file-name filter, so one area runs on its own:

```sh
npm run test:e2e:quick -- gallery              # gallery-layout + gallery-interaction
npm run test:e2e:quick -- timeline-mobile      # a single file
npm run test:e2e:quick -- -g "Zoom-Viewer"     # by test title
```

Video requests from `wp-content/uploads` (`.mp4`, `.mov`, `.webm`) are aborted in every test, which takes a lot of load off DDEV. A test that needs real videos opts out with `test.use({ blockVideos: false })`, on a `describe` block or at file level. Specs import `test` and `expect` from `helpers.ts` for this, not from `@playwright/test`.

| File | Area |
| --- | --- |
| `timeline-desktop` | Desktop timeline: band, controls, title column |
| `timeline-mobile` | Mobile timeline, row snapping, landscape and safe areas, font size |
| `timeline-grid` | Sticky month names, periods and text width |
| `media` | Media placeholders |
| `gallery-layout` | Gallery dimensions, media and captions, vertical alignment, fixed size before loading |
| `gallery-interaction` | Swiping, history, zoom viewer and controls, zoom button on touch |
| `legal` | Legal texts as page slide, imprint without JavaScript |

## Sync from live

`ddev sync` mirrors the live site into the local environment: it imports the live database, rewrites the site URL to the local one, and mirrors `wp-content/uploads`. It also installs the same WordPress core and plugin versions locally as on live, even with `--skip-db` and `--skip-files`.

Prerequisites:

- An SSH key authorized on the live server, with a host alias in your `~/.ssh/config`
- `SYNC_SSH_HOST` and `SYNC_REMOTE_PATH` set in `.env` (see `.env.example`)

```sh
ddev sync               # full mirror: database + uploads
ddev sync --skip-files  # database only
ddev sync --skip-db     # uploads only
```

The command snapshots the local database first; roll back with `ddev snapshot restore <snapshot-name>` (the name is printed on completion). After the sync, the local admin login is reset to the `INSTALL_ADMIN_*` credentials from `.env`.

# Card Inventory Tracker

Phone-first, offline PWA for tracking Pokémon card inventory at card shows.
Data is stored only on the device (IndexedDB). There is no backend.

```sh
npm install
npm run dev       # development server
npm test          # unit tests
npm run build     # type-check and build to dist/
npm run preview   # serve the build, including the offline service worker
```

## Features

- [x] 1. Quick add, remembering the last set and type
- [x] 2. Bulk purchase with cost split
- [x] 3. Search and filter, edit and delete
- [x] 4. Record a sale
- [x] 5. Record a trade
- [x] 6. Profit summary
- [x] 7. CSV export and import
- [x] 8. Rules page in the app

## Rules

How the app behaves is written in [src/rules.md](src/rules.md), which the app's
Rules tab displays. Update it whenever behavior changes.

## Deploying

Hosted as a Cloudflare Worker that serves the static build (`wrangler.jsonc`).
There is no server code or database.

The GitHub Actions workflow in `.github/workflows/deploy.yml` tests and builds
every pull request, and deploys each push to `main`. It needs two repository
secrets, each set with `gh secret set NAME`:

- `CLOUDFLARE_API_TOKEN`: an API token made from the "Edit Cloudflare Workers"
  template.
- `CLOUDFLARE_ACCOUNT_ID`: the account ID shown by `npx wrangler whoami`.

To deploy by hand instead: `npx wrangler login` once, then `npm run deploy`.

The phone stores data per web address. Before changing the address, export a
backup from the old one and import it into the new one.

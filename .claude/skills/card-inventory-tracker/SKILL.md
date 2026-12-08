---
name: card-inventory-tracker
description: Read before any work in this repo. Covers how the card inventory app works, its data rules and code traps, how to build, test and deploy it, how the owner likes to work, and what is left to do (cloud backup and sync).
---

# Card inventory tracker

A phone-first, installable, offline PWA for tracking Pokémon card inventory at
card shows. One user, who uses an iPhone, a Mac and a Windows machine.

- Repo: https://github.com/jdanthdavis/card-inventory-tracker (private)
- Live: https://card-inventory-tracker.swap-meet.workers.dev (public address;
  each visitor's data stays in their own browser)

This describes the project as of 2026-12-08, after PR #3. Check `git log` for
anything newer, and update this file when things change.

## How the owner works

- Propose a design and wait for approval before building anything substantial.
- Build one feature or step at a time, then stop for feedback.
- Work goes on a branch with a pull request. The owner reviews and merges.
- Ask before committing, pushing, opening a PR or deploying.
- Secrets are set by the owner (`gh secret set`, `wrangler secret put`). Never
  ask for a token or code to be pasted into chat, and never commit one.
- Say plainly what was and wasn't tested.

## Stack and commands

React 19, TypeScript 7, Vite 8, Dexie 4 (IndexedDB), vite-plugin-pwa, Vitest.
No router and no UI library. Node 24 (`.nvmrc`).

```sh
npm ci
npm run dev       # development server (no service worker)
npm test          # unit tests, 98 at the time of writing
npm run build     # type-check, then build to dist/
npm run preview   # serve the build, including offline support
```

### On Windows

The project has only been developed on a Mac; **nothing has been run on
Windows yet.** Run `npm ci`, `npm test` and `npm run build` first and report
any failure. nvm-windows does not read `.nvmrc` by itself, so select Node 24
explicitly. `gh` needs its own login there (with the `workflow` scope to push
workflow files), and so does Wrangler (`npx wrangler login`) if used by hand.

## Deploying

`.github/workflows/deploy.yml` tests and builds every pull request, and deploys
every push to `main`. **Merging is deploying.** It uses the repo secrets
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

It is a Cloudflare Worker serving static assets only (`wrangler.jsonc` has no
`main`). Cloudflare's dashboard Git builds did not deploy; the workflow
replaced them. The service worker uses `prompt` mode, so an installed app shows
"A new version is ready" and the user taps Reload.

The phone stores data per web address. Changing the address means export from
the old one and import into the new one.

## Layout

- `src/domain/`: pure logic, no database or React. Types, money, splits, stock,
  trade math, search, summary, CSV.
- `src/db/`: Dexie schema and every write, each in one transaction.
- `src/components/`: screens. Tabs: Add, Bulk, Inventory, Sell, Trade,
  Summary, Backup, Rules. All stay mounted so switching tabs keeps typed input.
- `src/rules.md`: user-facing rules, shown on the Rules tab. Only `## ` headings
  and `- ` bullets (a test enforces this). **Update it when behavior changes.**

## Data model

`src/domain/types.ts` is the source of truth.

- `Item`: a lot of identical units (`single`, `slab` or `sealed`). Stores the
  lot's `totalCostCents`, not unit cost. `askingPriceCents` is per unit.
- `Acquisition`: items that arrived together (`bulk` or `trade`).
- `Transaction`: `sale` or `trade`, with `linesOut` (and `linesIn` for trades).
  Lines copy the item's name and details. Voided ones have `voidedAt`.
- `Show` (first and last day) and `Expense` (`table_fee` or `other`).
- `tombstones`, `drafts` (unfinished bulk and trade), `settings` (last type and
  set). Drafts and settings belong to one device and will not sync.

## Rules the code depends on

- Money is integer cents (USD). Use `parseMoney`, `formatMoney` and `allocate`
  (largest remainder, so parts always add to the total).
- Payment methods are exactly: Cash, Venmo, PayPal, Zelle, Cash App.
- Quantity on hand is derived from non-voided transactions, never stored.
- Each sale freezes the cost of the units sold. Selling the last unit takes all
  remaining cost.
- A trade sells outgoing items at an agreed value (revenue). Incoming cost =
  value out + cash paid - cash received, split by market value x quantity.
- Once sold or traded, or if received in a trade, an item's type, quantity and
  cost are locked and it can't be deleted until that record is voided.
- Voiding a trade deletes the received items; refused if any has moved on.
- Net profit = revenue - cost of goods sold - table fees - other expenses.
- CSV export is one file with a `record_type` column. Import validates
  everything first, then replaces all data. Text that looks like a spreadsheet
  formula is escaped with an apostrophe.

## Traps

- **Never edit a released `db.version(n)`.** Add the next one (currently 5) and
  test the upgrade from existing data.
- **Delete synced data only through `remove()`** (`src/db/remove.ts`), so the
  deletion is remembered. Include `db.tombstones` in the transaction.
- A Dexie transaction must list every table it touches, including those used by
  helpers such as `assertNewCert`, `lockReason` and `takeOut`.
- `src/db/stamp.ts` hooks set `writtenAt` and `editedAt` on every write to
  `items`, `acquisitions`, `transactions`, `shows` and `expenses`. A changed
  field is stamped with the local time even if the caller passes `editedAt`, so
  **applying changes from another device will need a way around this.**
- A new field must also be added to CSV export, import and the backup tests.
- `stockOf` never returns negative stock; excess is reported as `oversold`.
- Duplicate slab certs are blocked when created, but existing duplicates (from
  future sync) must stay editable.
- Inputs need a font size of 16px or more, or iOS zooms on focus.

## Testing

Unit tests use `fake-indexeddb`. Browser checks so far were throwaway
Playwright scripts at phone size that are **not in the repo**, so UI changes
need to be driven in a real browser again.

## Done

1. Quick add, remembering last set and type
2. Bulk purchase with cost split
3. Search, filter, edit, delete
4. Sales
5. Trades
6. Profit summary, shows and expenses
7. CSV export and import
8. In-app Rules page
- Cloudflare hosting and deploy workflow
- Sync step 1 (below)

## TODO

### Cloud backup and sync (plan approved by the owner)

Both automatic backup and sync across devices are wanted. The phone stays the
working copy and everything must still work offline. Syncing happens while the
app is open and online; don't rely on background sync, especially on iOS. Show
when it last synced. Use Cloudflare D1 behind the same Worker and address.

1. **Done:** change tracking, tombstones, tolerating oversold and duplicate
   certs.
2. **Next, not started or yet approved to start:** D1 database and device
   sign-in. A secret code, set by the owner as a Cloudflare secret, entered once
   per device; a lost device can be cut off. No inventory is uploaded yet.
3. Automatic backup and restore, including going back to an earlier day, since
   sync also copies mistakes.
4. Two-way sync.
5. A screen to review flagged conflicts.

Agreed conflict rules:

| Situation | Rule |
|---|---|
| Both devices sell the last copy | Keep both sales and flag it |
| Both edit the same field of an item | Later edit wins |
| One deletes an item the other sold | Sale wins; the item comes back |
| Both add the same slab cert | Keep both and flag it |
| One voids a trade, the other sells a card received in it | Keep the sale and flag it |

A CSV import must replace data on **every** device, with a stronger warning.
The Rules tab's "stored only on this phone" text must change.

Things to handle in step 2:
- Check current D1 free-plan limits first (promised to the owner, not yet done).
- `wrangler.jsonc` needs a Worker script and routing for the API paths.
- Keep the service worker from answering API paths with the cached app.
- The deploy token may need D1 permission, and the workflow may need to run
  database migrations. Tell the owner before they merge.
- The API is on a public address, so every route needs the sign-in check.
- There is no upload queue yet; decide how to track unsent changes.
- Edit times come from each device's clock.

### Not yet verified

- iPhone, Safari (iOS or Mac) and Windows browsers. Testing so far was desktop
  Chrome on a Mac at phone size.
- The share sheet used by CSV export on phones, and an export and import on a
  real device.

### Known limits (not requested; raise before doing)

- Shows and expenses can't be edited, only removed and re-added.
- A sale not yet recorded is lost if the app closes.
- No price-range filter.
- An oversold item counts that unit's cost twice until one sale is voided.
- Browser checks are not part of the repo or CI.
- `npm audit` reports moderate advisories in build tooling only.
